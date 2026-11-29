import { rmSync } from 'node:fs'
import type { AppContext } from '../context'
import { transaction, type Db } from '../db/database'
import type {
  QmsDocumentAcknowledgementRecord,
  QmsDocumentCategory,
  QmsDocumentDetail,
  QmsDocumentRevisionRecord,
  QmsDocumentSummary,
  QmsDistributionScope,
  QmsRevisionStatus
} from '@shared/qms'
import type { SessionUser } from '@shared/types'
import {
  qmsDocAckSchema,
  qmsDocCreateSchema,
  qmsDocListSchema,
  qmsDocRevisionCreateSchema,
  qmsDocTransitionSchema
} from '@shared/schemas-qms'
import type { z } from 'zod'
import { AppError } from './errors'
import { mapDbError } from './access'
import { audit } from './audit'
import { hasPermission } from './permissions'
import { readQmsPdfPreviewBase64, resolveQmsFile, storeQmsFile } from './qmsFiles'

interface DocRow {
  id: number
  document_number: string
  title: string
  category: QmsDocumentCategory
  department: string
  owner_user_id: number | null
  owner_name: string | null
  distribution_scope: QmsDistributionScope
  related_test_types: string
  related_requirement_ids: string
  is_active: number
  created_at: string
  updated_at: string
}

interface RevRow {
  id: number
  document_id: number
  revision_no: number
  version_label: string
  status: QmsRevisionStatus
  effective_date: string | null
  review_date: string | null
  change_description: string
  file_name: string | null
  stored_name: string | null
  mime_type: string | null
  size_bytes: number | null
  sha256: string | null
  prepared_by_name: string | null
  prepared_at: string
  reviewed_by_name: string | null
  reviewed_at: string | null
  approved_by_name: string | null
  approved_at: string | null
  published_by_name: string | null
  published_at: string | null
  withdrawn_by_name: string | null
  withdrawn_at: string | null
}

const REV_SQL = `SELECT r.*,
  u1.full_name AS prepared_by_name,
  u2.full_name AS reviewed_by_name,
  u3.full_name AS approved_by_name,
  u4.full_name AS published_by_name,
  u5.full_name AS withdrawn_by_name
  FROM qms_document_revisions r
  LEFT JOIN users u1 ON u1.id = r.prepared_by
  LEFT JOIN users u2 ON u2.id = r.reviewed_by
  LEFT JOIN users u3 ON u3.id = r.approved_by
  LEFT JOIN users u4 ON u4.id = r.published_by
  LEFT JOIN users u5 ON u5.id = r.withdrawn_by`

const toRev = (r: RevRow): QmsDocumentRevisionRecord => ({
  id: r.id,
  documentId: r.document_id,
  revisionNo: r.revision_no,
  versionLabel: r.version_label,
  status: r.status,
  effectiveDate: r.effective_date,
  reviewDate: r.review_date,
  changeDescription: r.change_description,
  fileName: r.file_name,
  mimeType: r.mime_type,
  sizeBytes: r.size_bytes,
  sha256: r.sha256,
  preparedByName: r.prepared_by_name,
  preparedAt: r.prepared_at,
  reviewedByName: r.reviewed_by_name,
  reviewedAt: r.reviewed_at,
  approvedByName: r.approved_by_name,
  approvedAt: r.approved_at,
  publishedByName: r.published_by_name,
  publishedAt: r.published_at,
  withdrawnByName: r.withdrawn_by_name,
  withdrawnAt: r.withdrawn_at
})

function buildDocSummary(db: Db, doc: DocRow, currentUserId: number): QmsDocumentSummary {
  const latest = db
    .prepare(
      `SELECT id, revision_no, version_label, status, effective_date, review_date, file_name
       FROM qms_document_revisions WHERE document_id = ? ORDER BY revision_no DESC LIMIT 1`
    )
    .get(doc.id) as
    | {
        id: number
        revision_no: number
        version_label: string
        status: QmsRevisionStatus
        effective_date: string | null
        review_date: string | null
        file_name: string | null
      }
    | undefined
  const published = db
    .prepare(
      `SELECT id, version_label FROM qms_document_revisions
       WHERE document_id = ? AND status = 'PUBLISHED' ORDER BY revision_no DESC LIMIT 1`
    )
    .get(doc.id) as { id: number; version_label: string } | undefined

  const ackRevId = published?.id ?? latest?.id ?? null
  const ackCount = ackRevId
    ? (db.prepare('SELECT COUNT(*) AS c FROM qms_document_acknowledgements WHERE revision_id = ?').get(ackRevId) as { c: number }).c
    : 0
  const ackByUser = ackRevId
    ? Boolean(
        db
          .prepare('SELECT 1 FROM qms_document_acknowledgements WHERE revision_id = ? AND user_id = ?')
          .get(ackRevId, currentUserId)
      )
    : false

  return {
    id: doc.id,
    documentNumber: doc.document_number,
    title: doc.title,
    category: doc.category,
    department: doc.department,
    ownerUserId: doc.owner_user_id,
    ownerName: doc.owner_name,
    distributionScope: doc.distribution_scope,
    relatedTestTypes: JSON.parse(doc.related_test_types || '[]') as string[],
    relatedRequirementIds: JSON.parse(doc.related_requirement_ids || '[]') as number[],
    isActive: doc.is_active === 1,
    latestRevisionId: latest?.id ?? null,
    latestRevisionNo: latest?.revision_no ?? null,
    latestVersionLabel: latest?.version_label ?? null,
    latestStatus: latest?.status ?? null,
    effectiveDate: latest?.effective_date ?? null,
    reviewDate: latest?.review_date ?? null,
    publishedRevisionId: published?.id ?? null,
    publishedVersionLabel: published?.version_label ?? null,
    fileName: latest?.file_name ?? null,
    acknowledgementCount: ackCount,
    acknowledgedByCurrentUser: ackByUser,
    createdAt: doc.created_at,
    updatedAt: doc.updated_at
  }
}

export function listQmsDocuments(
  db: Db,
  user: SessionUser,
  input: z.input<typeof qmsDocListSchema> = {}
): QmsDocumentSummary[] {
  const f = qmsDocListSchema.parse(input)
  const like = f.search ? `%${f.search.replace(/[%_]/g, (c) => '\\' + c)}%` : null
  const docs = db
    .prepare(
      `SELECT d.*, u.full_name AS owner_name
       FROM qms_documents d
       LEFT JOIN users u ON u.id = d.owner_user_id
       WHERE (?1 IS NULL OR d.category = ?1)
         AND (?2 IS NULL OR d.document_number LIKE ?2 ESCAPE '\\' OR d.title LIKE ?2 ESCAPE '\\' OR d.department LIKE ?2 ESCAPE '\\')
       ORDER BY d.document_number`
    )
    .all(f.category ?? null, like) as unknown as DocRow[]
  let summaries = docs.map((d) => buildDocSummary(db, d, user.id))
  if (f.status) summaries = summaries.filter((s) => s.latestStatus === f.status)
  return summaries
}

export function getQmsDocument(db: Db, user: SessionUser, id: number): QmsDocumentDetail {
  const doc = db
    .prepare('SELECT d.*, u.full_name AS owner_name FROM qms_documents d LEFT JOIN users u ON u.id = d.owner_user_id WHERE d.id = ?')
    .get(id) as unknown as DocRow | undefined
  if (!doc) throw new AppError('NOT_FOUND', 'Controlled document not found')
  const summary = buildDocSummary(db, doc, user.id)
  const revisions = (
    db.prepare(`${REV_SQL} WHERE r.document_id = ? ORDER BY r.revision_no DESC`).all(id) as unknown as RevRow[]
  ).map(toRev)
  const acknowledgements = db
    .prepare(
      `SELECT a.id, a.revision_id, a.user_id, u.full_name, u.username, ro.name AS role, a.acknowledged_at, a.notes
       FROM qms_document_acknowledgements a
       JOIN qms_document_revisions dr ON dr.id = a.revision_id
       JOIN users u ON u.id = a.user_id
       JOIN roles ro ON ro.id = u.role_id
       WHERE dr.document_id = ?
       ORDER BY a.acknowledged_at DESC`
    )
    .all(id) as unknown as {
    id: number
    revision_id: number
    user_id: number
    full_name: string
    username: string
    role: string
    acknowledged_at: string
    notes: string
  }[]

  return {
    ...summary,
    revisions,
    acknowledgements: acknowledgements.map((a): QmsDocumentAcknowledgementRecord => ({
      id: a.id,
      revisionId: a.revision_id,
      userId: a.user_id,
      fullName: a.full_name,
      username: a.username,
      role: a.role,
      acknowledgedAt: a.acknowledged_at,
      notes: a.notes
    }))
  }
}

export function createQmsDocument(db: Db, actor: SessionUser, input: z.input<typeof qmsDocCreateSchema>): QmsDocumentDetail {
  const d = qmsDocCreateSchema.parse(input)
  try {
    const docId = transaction(db, () => {
      const res = db
        .prepare(
          `INSERT INTO qms_documents
           (document_number, title, category, department, owner_user_id, distribution_scope, related_test_types, related_requirement_ids, created_by)
           VALUES (?,?,?,?,?,?,?,?,?)`
        )
        .run(
          d.documentNumber,
          d.title,
          d.category,
          d.department,
          d.ownerUserId ?? actor.id,
          d.distributionScope,
          JSON.stringify(d.relatedTestTypes),
          JSON.stringify(d.relatedRequirementIds),
          actor.id
        )
      const id = Number(res.lastInsertRowid)
      db.prepare(
        `INSERT INTO qms_document_revisions
         (document_id, revision_no, version_label, status, effective_date, review_date, change_description, prepared_by)
         VALUES (?, 1, ?, 'DRAFT', ?, ?, ?, ?)`
      ).run(id, d.versionLabel, d.effectiveDate, d.reviewDate, d.changeDescription, actor.id)

      audit(db, {
        userId: actor.id,
        username: actor.username,
        action: 'QMS_DOCUMENT_CREATED',
        entityType: 'qms_documents',
        entityId: id,
        newValue: { documentNumber: d.documentNumber, title: d.title, category: d.category, versionLabel: d.versionLabel }
      })
      return id
    })
    return getQmsDocument(db, actor, docId)
  } catch (e) {
    mapDbError(e, { 'UNIQUE constraint failed': 'Controlled document number already exists' })
  }
}

export function createQmsDocumentRevision(
  db: Db,
  actor: SessionUser,
  input: z.input<typeof qmsDocRevisionCreateSchema>
): QmsDocumentDetail {
  const d = qmsDocRevisionCreateSchema.parse(input)
  const doc = db.prepare('SELECT id, document_number FROM qms_documents WHERE id = ?').get(d.documentId) as
    | { id: number; document_number: string }
    | undefined
  if (!doc) throw new AppError('NOT_FOUND', 'Controlled document not found')

  const openDraft = db
    .prepare(
      "SELECT id, revision_no FROM qms_document_revisions WHERE document_id = ? AND status IN ('DRAFT','SUBMITTED_FOR_REVIEW','REVIEWED','APPROVED')"
    )
    .get(d.documentId) as { id: number; revision_no: number } | undefined
  if (openDraft) {
    throw new AppError(
      'CONFLICT',
      `Revision #${openDraft.revision_no} is already in progress; publish or withdraw it before starting another revision`
    )
  }

  const nextNo =
    ((db.prepare('SELECT MAX(revision_no) AS m FROM qms_document_revisions WHERE document_id = ?').get(d.documentId) as { m: number | null }).m ??
      0) + 1

  transaction(db, () => {
    db.prepare(
      `INSERT INTO qms_document_revisions
       (document_id, revision_no, version_label, status, effective_date, review_date, change_description, prepared_by)
       VALUES (?, ?, ?, 'DRAFT', ?, ?, ?, ?)`
    ).run(d.documentId, nextNo, d.versionLabel, d.effectiveDate, d.reviewDate, d.changeDescription, actor.id)
    db.prepare("UPDATE qms_documents SET updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id = ?").run(d.documentId)
    audit(db, {
      userId: actor.id,
      username: actor.username,
      action: 'QMS_DOCUMENT_REVISION_CREATED',
      entityType: 'qms_documents',
      entityId: d.documentId,
      newValue: { revisionNo: nextNo, versionLabel: d.versionLabel },
      reason: d.changeDescription
    })
  })
  return getQmsDocument(db, actor, d.documentId)
}

export async function attachFileToQmsRevision(
  ctx: AppContext,
  actor: SessionUser,
  revisionId: number,
  sourcePath: string
): Promise<QmsDocumentDetail> {
  const rev = ctx.db
    .prepare('SELECT id, document_id, revision_no, status, stored_name FROM qms_document_revisions WHERE id = ?')
    .get(revisionId) as
    | { id: number; document_id: number; revision_no: number; status: QmsRevisionStatus; stored_name: string | null }
    | undefined
  if (!rev) throw new AppError('NOT_FOUND', 'Document revision not found')
  if (rev.status !== 'DRAFT') {
    throw new AppError('CONFLICT', `Cannot modify files on a ${rev.status} revision; create a new revision instead`)
  }
  const stored = await storeQmsFile(ctx, 'documents', sourcePath)
  try {
    transaction(ctx.db, () => {
      const current = ctx.db
        .prepare('SELECT status, stored_name FROM qms_document_revisions WHERE id = ?')
        .get(revisionId) as { status: QmsRevisionStatus; stored_name: string | null }
      if (current.status !== 'DRAFT') {
        throw new AppError('CONFLICT', 'Revision is no longer in DRAFT status')
      }
      ctx.db
        .prepare(
          'UPDATE qms_document_revisions SET file_name=?, stored_name=?, mime_type=?, size_bytes=?, sha256=? WHERE id=?'
        )
        .run(stored.fileName, stored.storedName, stored.mimeType, stored.sizeBytes, stored.sha256, revisionId)
      ctx.db.prepare("UPDATE qms_documents SET updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id = ?").run(rev.document_id)
      audit(ctx.db, {
        userId: actor.id,
        username: actor.username,
        action: 'QMS_DOCUMENT_FILE_ATTACHED',
        entityType: 'qms_document_revisions',
        entityId: revisionId,
        newValue: { documentId: rev.document_id, revisionNo: rev.revision_no, fileName: stored.fileName, sha256: stored.sha256 }
      })
    })
  } catch (e) {
    rmSync(stored.destPath, { force: true })
    throw e
  }
  return getQmsDocument(ctx.db, actor, rev.document_id)
}

export function transitionQmsDocumentRevision(
  db: Db,
  actor: SessionUser,
  input: z.input<typeof qmsDocTransitionSchema>
): QmsDocumentDetail {
  const d = qmsDocTransitionSchema.parse(input)
  const rev = db
    .prepare('SELECT id, document_id, revision_no, status, effective_date, review_date FROM qms_document_revisions WHERE id = ?')
    .get(d.revisionId) as
    | {
        id: number
        document_id: number
        revision_no: number
        status: QmsRevisionStatus
        effective_date: string | null
        review_date: string | null
      }
    | undefined
  if (!rev) throw new AppError('NOT_FOUND', 'Document revision not found')

  if ((d.action === 'APPROVE' || d.action === 'PUBLISH' || d.action === 'WITHDRAW') && !hasPermission(actor, 'qms.documents.approve')) {
    throw new AppError('FORBIDDEN', 'You do not have permission to approve, publish or withdraw controlled documents')
  }

  let nextStatus: QmsRevisionStatus
  if (d.action === 'SUBMIT_FOR_REVIEW') {
    if (rev.status !== 'DRAFT') throw new AppError('CONFLICT', 'Only Draft revisions can be submitted for review')
    nextStatus = 'SUBMITTED_FOR_REVIEW'
  } else if (d.action === 'MARK_REVIEWED') {
    if (rev.status !== 'SUBMITTED_FOR_REVIEW') throw new AppError('CONFLICT', 'Revision must be Submitted for Review first')
    nextStatus = 'REVIEWED'
  } else if (d.action === 'APPROVE') {
    if (rev.status !== 'REVIEWED' && rev.status !== 'SUBMITTED_FOR_REVIEW') {
      throw new AppError('CONFLICT', 'Revision must be submitted or reviewed before approval')
    }
    nextStatus = 'APPROVED'
  } else if (d.action === 'PUBLISH') {
    if (rev.status !== 'APPROVED') throw new AppError('CONFLICT', 'Revision must be Approved before publishing')
    nextStatus = 'PUBLISHED'
  } else {
    if (rev.status === 'WITHDRAWN' || rev.status === 'SUPERSEDED') {
      throw new AppError('CONFLICT', `Revision is already ${rev.status}`)
    }
    nextStatus = 'WITHDRAWN'
  }

  transaction(db, () => {
    const now = new Date().toISOString()
    const today = now.slice(0, 10)
    if (nextStatus === 'SUBMITTED_FOR_REVIEW') {
      db.prepare("UPDATE qms_document_revisions SET status = 'SUBMITTED_FOR_REVIEW' WHERE id = ?").run(rev.id)
    } else if (nextStatus === 'REVIEWED') {
      db.prepare("UPDATE qms_document_revisions SET status = 'REVIEWED', reviewed_by = ?, reviewed_at = ? WHERE id = ?").run(
        actor.id,
        now,
        rev.id
      )
    } else if (nextStatus === 'APPROVED') {
      db.prepare("UPDATE qms_document_revisions SET status = 'APPROVED', approved_by = ?, approved_at = ? WHERE id = ?").run(
        actor.id,
        now,
        rev.id
      )
    } else if (nextStatus === 'PUBLISHED') {
      db.prepare("UPDATE qms_document_revisions SET status = 'SUPERSEDED' WHERE document_id = ? AND status = 'PUBLISHED' AND id <> ?").run(
        rev.document_id,
        rev.id
      )
      db.prepare(
        `UPDATE qms_document_revisions
         SET status = 'PUBLISHED', published_by = ?, published_at = ?,
             effective_date = COALESCE(?, effective_date, ?),
             review_date = COALESCE(?, review_date)
         WHERE id = ?`
      ).run(actor.id, now, d.effectiveDate, today, d.reviewDate, rev.id)
    } else {
      db.prepare("UPDATE qms_document_revisions SET status = 'WITHDRAWN', withdrawn_by = ?, withdrawn_at = ? WHERE id = ?").run(
        actor.id,
        now,
        rev.id
      )
    }

    db.prepare("UPDATE qms_documents SET updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id = ?").run(rev.document_id)
    audit(db, {
      userId: actor.id,
      username: actor.username,
      action: `QMS_DOCUMENT_${nextStatus}`,
      entityType: 'qms_document_revisions',
      entityId: rev.id,
      previousValue: { status: rev.status },
      newValue: { status: nextStatus, documentId: rev.document_id, revisionNo: rev.revision_no },
      reason: d.notes || undefined
    })
  })

  return getQmsDocument(db, actor, rev.document_id)
}

export async function openQmsRevisionFile(ctx: AppContext, revisionId: number): Promise<{ path: string; fileName: string }> {
  const r = ctx.db
    .prepare('SELECT stored_name, sha256, file_name FROM qms_document_revisions WHERE id = ?')
    .get(revisionId) as { stored_name: string | null; sha256: string | null; file_name: string | null } | undefined
  if (!r) throw new AppError('NOT_FOUND', 'Document revision not found')
  return resolveQmsFile(ctx, 'documents', r.stored_name, r.sha256, r.file_name)
}

export async function previewQmsRevisionPdf(ctx: AppContext, revisionId: number): Promise<{ fileName: string; base64: string }> {
  const r = ctx.db
    .prepare('SELECT stored_name, sha256, mime_type, file_name FROM qms_document_revisions WHERE id = ?')
    .get(revisionId) as
    | { stored_name: string | null; sha256: string | null; mime_type: string | null; file_name: string | null }
    | undefined
  if (!r) throw new AppError('NOT_FOUND', 'Document revision not found')
  return readQmsPdfPreviewBase64(ctx, 'documents', r.stored_name, r.sha256, r.mime_type, r.file_name)
}

export function acknowledgeQmsRevision(
  db: Db,
  actor: SessionUser,
  input: z.input<typeof qmsDocAckSchema>
): QmsDocumentDetail {
  const d = qmsDocAckSchema.parse(input)
  const rev = db
    .prepare('SELECT id, document_id, revision_no, status FROM qms_document_revisions WHERE id = ?')
    .get(d.revisionId) as { id: number; document_id: number; revision_no: number; status: QmsRevisionStatus } | undefined
  if (!rev) throw new AppError('NOT_FOUND', 'Document revision not found')
  if (rev.status !== 'PUBLISHED') {
    throw new AppError('CONFLICT', 'Only Published document revisions require personnel acknowledgement')
  }
  const existing = db
    .prepare('SELECT id FROM qms_document_acknowledgements WHERE revision_id = ? AND user_id = ?')
    .get(d.revisionId, actor.id)
  if (!existing) {
    transaction(db, () => {
      db.prepare('INSERT INTO qms_document_acknowledgements (revision_id, user_id, notes) VALUES (?,?,?)').run(
        d.revisionId,
        actor.id,
        d.notes
      )
      audit(db, {
        userId: actor.id,
        username: actor.username,
        action: 'QMS_DOCUMENT_ACKNOWLEDGED',
        entityType: 'qms_document_acknowledgements',
        entityId: d.revisionId,
        newValue: { documentId: rev.document_id, revisionNo: rev.revision_no },
        reason: d.notes || undefined
      })
    })
  }
  return getQmsDocument(db, actor, rev.document_id)
}
