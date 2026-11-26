import { copyFileSync, createReadStream, existsSync, mkdirSync, rmSync, statSync } from 'node:fs'
import { createHash, randomBytes } from 'node:crypto'
import { basename, extname, join } from 'node:path'
import type { AppContext } from '../context'
import { transaction, type Db } from '../db/database'
import type { AttachmentRecord, SessionUser } from '@shared/types'
import { ATTACHMENT_EXTENSIONS, MAX_ATTACHMENT_BYTES, type AttachmentEntity } from '@shared/projects'
import { attachmentListSchema, attachmentRemoveSchema, attachmentAddSchema } from '@shared/schemas-projects'
import type { z } from 'zod'
import { AppError } from './errors'
import { assertReadProject, assertWriteProject, log, projectTouch } from './access'

const MIME: Record<string, string> = {
  '.pdf': 'application/pdf', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.tif': 'image/tiff',
  '.tiff': 'image/tiff', '.csv': 'text/csv', '.txt': 'text/plain', '.doc': 'application/msword',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', '.xls': 'application/vnd.ms-excel',
  '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', '.dwg': 'application/acad', '.zip': 'application/zip'
}

interface Row {
  id: number
  project_id: number
  entity_type: AttachmentEntity
  entity_id: number
  file_name: string
  stored_name: string
  mime_type: string
  size_bytes: number
  sha256: string
  description: string
  uploaded_at: string
  uploaded_by_name: string | null
  entity_label: string | null
}

const SELECT = `SELECT a.*, u.full_name AS uploaded_by_name,
  CASE a.entity_type
    WHEN 'PROJECT'  THEN 'Project'
    WHEN 'LOCATION' THEN 'Location ' || (SELECT name FROM locations WHERE id = a.entity_id)
    WHEN 'BOREHOLE' THEN 'Borehole ' || (SELECT reference FROM boreholes WHERE id = a.entity_id)
    WHEN 'SAMPLE'   THEN 'Sample ' || (SELECT reference FROM samples WHERE id = a.entity_id)
  END AS entity_label
  FROM attachments a LEFT JOIN users u ON u.id = a.uploaded_by`

const toRecord = (r: Row): AttachmentRecord => ({
  id: r.id,
  projectId: r.project_id,
  entityType: r.entity_type,
  entityId: r.entity_id,
  entityLabel: r.entity_label ?? r.entity_type,
  fileName: r.file_name,
  mimeType: r.mime_type,
  sizeBytes: r.size_bytes,
  sha256: r.sha256,
  description: r.description,
  uploadedByName: r.uploaded_by_name,
  uploadedAt: r.uploaded_at
})

export function listAttachments(db: Db, user: SessionUser, input: z.input<typeof attachmentListSchema>): AttachmentRecord[] {
  const { projectId } = attachmentListSchema.parse(input)
  assertReadProject(db, user, projectId)
  return (db.prepare(`${SELECT} WHERE a.project_id = ? AND a.deleted_at IS NULL ORDER BY a.id DESC`).all(projectId) as unknown as Row[]).map(toRecord)
}

function sha256File(path: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const h = createHash('sha256')
    createReadStream(path).on('data', (c) => h.update(c)).on('end', () => resolve(h.digest('hex'))).on('error', reject)
  })
}

const ENTITY_TABLE: Record<Exclude<AttachmentEntity, 'PROJECT'>, string> = { LOCATION: 'locations', BOREHOLE: 'boreholes', SAMPLE: 'samples' }

function projectDir(ctx: AppContext, projectId: number): string {
  const dir = join(ctx.attachmentsDir, `project-${projectId}`)
  mkdirSync(dir, { recursive: true })
  return dir
}

/** Copies a source file into managed storage and records it. The renderer never supplies source paths. */
export async function addAttachment(
  ctx: AppContext,
  actor: SessionUser,
  input: z.input<typeof attachmentAddSchema>,
  sourcePath: string
): Promise<AttachmentRecord> {
  const d = attachmentAddSchema.parse(input)
  const db = ctx.db
  assertWriteProject(db, actor, d.projectId, 'attachments.upload')
  if (d.entityType === 'PROJECT' ? d.entityId !== d.projectId : !db.prepare(`SELECT 1 FROM ${ENTITY_TABLE[d.entityType]} WHERE id = ? AND project_id = ?`).get(d.entityId, d.projectId))
    throw new AppError('VALIDATION', 'The attachment target does not belong to this project')

  const fileName = basename(sourcePath)
  const ext = extname(fileName).toLowerCase()
  if (!(ATTACHMENT_EXTENSIONS as readonly string[]).includes(ext)) throw new AppError('VALIDATION', `File type ${ext || '(none)'} is not allowed`)
  if (!existsSync(sourcePath) || !statSync(sourcePath).isFile()) throw new AppError('VALIDATION', 'Source file not found')
  const size = statSync(sourcePath).size
  if (size === 0) throw new AppError('VALIDATION', 'The file is empty')
  if (size > MAX_ATTACHMENT_BYTES) throw new AppError('VALIDATION', 'File exceeds the 50 MB limit')

  const storedName = `${randomBytes(8).toString('hex')}${ext}`
  const dest = join(projectDir(ctx, d.projectId), storedName)
  copyFileSync(sourcePath, dest)
  try {
    const sha = await sha256File(dest)
    const id = transaction(db, () => {
      // re-check inside the transaction: the project may have been archived while hashing
      assertWriteProject(db, actor, d.projectId, 'attachments.upload')
      const res = db
        .prepare(
          `INSERT INTO attachments (project_id, entity_type, entity_id, file_name, stored_name, mime_type, size_bytes, sha256, description, uploaded_by)
           VALUES (?,?,?,?,?,?,?,?,?,?)`
        )
        .run(d.projectId, d.entityType, d.entityId, fileName, storedName, MIME[ext] ?? 'application/octet-stream', size, sha, d.description, actor.id)
      const aid = Number(res.lastInsertRowid)
      projectTouch(db, d.projectId)
      log(db, actor, 'ATTACHMENT_ADDED', 'attachments', aid, d.projectId, undefined, { fileName, entityType: d.entityType, entityId: d.entityId, sizeBytes: size, sha256: sha })
      return aid
    })
    return toRecord(db.prepare(`${SELECT} WHERE a.id = ?`).get(id) as unknown as Row)
  } catch (e) {
    rmSync(dest, { force: true })
    throw e
  }
}

/** Soft removal: the file and row are retained for traceability but hidden from the project. */
export function removeAttachment(db: Db, actor: SessionUser, input: z.input<typeof attachmentRemoveSchema>): void {
  const d = attachmentRemoveSchema.parse(input)
  transaction(db, () => {
    const a = db.prepare('SELECT project_id, file_name, uploaded_by, deleted_at FROM attachments WHERE id = ?').get(d.id) as unknown as
      | { project_id: number; file_name: string; uploaded_by: number | null; deleted_at: string | null }
      | undefined
    if (!a || a.deleted_at) throw new AppError('NOT_FOUND', 'Attachment not found')
    assertWriteProject(db, actor, a.project_id, 'attachments.upload')
    if (a.uploaded_by !== actor.id && !actor.permissions.includes('projects.edit'))
      throw new AppError('FORBIDDEN', 'Only the uploader or a project editor can remove an attachment')
    db.prepare("UPDATE attachments SET deleted_at=strftime('%Y-%m-%dT%H:%M:%fZ','now'), deleted_by=?, delete_reason=? WHERE id=?").run(actor.id, d.reason, d.id)
    projectTouch(db, a.project_id)
    log(db, actor, 'ATTACHMENT_REMOVED', 'attachments', d.id, a.project_id, { fileName: a.file_name }, undefined, d.reason)
  })
}

/** Resolves and integrity-checks the stored file before it is opened. */
export async function resolveAttachmentFile(ctx: AppContext, actor: SessionUser, id: number): Promise<{ path: string; fileName: string }> {
  const a = ctx.db.prepare('SELECT project_id, stored_name, sha256, file_name, deleted_at FROM attachments WHERE id = ?').get(id) as unknown as
    | { project_id: number; stored_name: string; sha256: string; file_name: string; deleted_at: string | null }
    | undefined
  if (!a || a.deleted_at) throw new AppError('NOT_FOUND', 'Attachment not found')
  assertReadProject(ctx.db, actor, a.project_id)
  const path = join(ctx.attachmentsDir, `project-${a.project_id}`, a.stored_name)
  if (!existsSync(path)) throw new AppError('NOT_FOUND', 'The stored file is missing from disk')
  if ((await sha256File(path)) !== a.sha256) throw new AppError('INTERNAL', 'Integrity check failed: the stored file has been modified')
  return { path, fileName: a.file_name }
}
