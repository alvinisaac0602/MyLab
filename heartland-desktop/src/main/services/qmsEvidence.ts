import { rmSync } from 'node:fs'
import type { AppContext } from '../context'
import { transaction, type Db } from '../db/database'
import type {
  QmsEvidenceCategory,
  QmsEvidenceLinkRecord,
  QmsEvidenceRecord,
  QmsEvidenceStatus
} from '@shared/qms'
import type { SessionUser } from '@shared/types'
import {
  qmsEvidenceCreateSchema,
  qmsEvidenceLinkSchema,
  qmsEvidenceListSchema,
  qmsEvidenceUnlinkSchema,
  qmsEvidenceUpdateSchema
} from '@shared/schemas-qms'
import type { z } from 'zod'
import { AppError } from './errors'
import { mapDbError } from './access'
import { audit } from './audit'
import { resolveQmsFile, storeQmsFile } from './qmsFiles'

interface EvidenceRow {
  id: number
  evidence_code: string
  title: string
  category: QmsEvidenceCategory
  owner_user_id: number | null
  owner_name: string | null
  approval_status: QmsEvidenceStatus
  effective_date: string | null
  review_date: string | null
  version_label: string
  notes: string
  linked_document_id: number | null
  linked_document_no: string | null
  linked_calibration_id: number | null
  file_name: string | null
  stored_name: string | null
  mime_type: string | null
  size_bytes: number | null
  sha256: string | null
  uploaded_by_name: string | null
  created_at: string
}

const EV_SQL = `SELECT e.*, u1.full_name AS owner_name, u2.full_name AS uploaded_by_name,
  d.document_number AS linked_document_no
  FROM qms_evidence e
  LEFT JOIN users u1 ON u1.id = e.owner_user_id
  LEFT JOIN users u2 ON u2.id = e.uploaded_by
  LEFT JOIN qms_documents d ON d.id = e.linked_document_id`

function hydrateEvidence(db: Db, r: EvidenceRow): QmsEvidenceRecord {
  const linkRows = db
    .prepare(
      `SELECT el.id, el.evidence_id, el.target_type, el.target_id, el.target_code, el.linked_at,
              cr.requirement_code AS req_code, cr.title AS req_title,
              eq.equipment_code AS eq_code, eq.name AS eq_name
       FROM qms_evidence_links el
       LEFT JOIN compliance_requirements cr ON el.target_type = 'REQUIREMENT' AND el.target_id = cr.id
       LEFT JOIN equipment eq ON el.target_type = 'EQUIPMENT' AND el.target_id = eq.id
       WHERE el.evidence_id = ?
       ORDER BY el.target_type, el.id`
    )
    .all(r.id) as unknown as {
    id: number
    evidence_id: number
    target_type: 'REQUIREMENT' | 'EQUIPMENT' | 'TEST_TYPE'
    target_id: number | null
    target_code: string
    linked_at: string
    req_code: string | null
    req_title: string | null
    eq_code: string | null
    eq_name: string | null
  }[]

  const links: QmsEvidenceLinkRecord[] = linkRows.map((l) => {
    let targetLabel = l.target_code
    let targetCode = l.target_code
    if (l.target_type === 'REQUIREMENT' && l.req_code) {
      targetCode = l.req_code
      targetLabel = `${l.req_code} — ${l.req_title ?? ''}`
    } else if (l.target_type === 'EQUIPMENT' && l.eq_code) {
      targetCode = l.eq_code
      targetLabel = `${l.eq_code} — ${l.eq_name ?? ''}`
    }
    return {
      id: l.id,
      evidenceId: l.evidence_id,
      targetType: l.target_type,
      targetId: l.target_id,
      targetCode,
      targetLabel,
      linkedAt: l.linked_at
    }
  })

  return {
    id: r.id,
    evidenceCode: r.evidence_code,
    title: r.title,
    category: r.category,
    ownerUserId: r.owner_user_id,
    ownerName: r.owner_name,
    approvalStatus: r.approval_status,
    effectiveDate: r.effective_date,
    reviewDate: r.review_date,
    versionLabel: r.version_label,
    notes: r.notes,
    linkedDocumentId: r.linked_document_id,
    linkedDocumentNo: r.linked_document_no,
    linkedCalibrationId: r.linked_calibration_id,
    fileName: r.file_name,
    mimeType: r.mime_type,
    sizeBytes: r.size_bytes,
    sha256: r.sha256,
    uploadedByName: r.uploaded_by_name,
    createdAt: r.created_at,
    links
  }
}

export function listQmsEvidence(db: Db, input: z.input<typeof qmsEvidenceListSchema> = {}): QmsEvidenceRecord[] {
  const f = qmsEvidenceListSchema.parse(input)
  const like = f.search ? `%${f.search.replace(/[%_]/g, (c) => '\\' + c)}%` : null
  const rows = db
    .prepare(
      `${EV_SQL}
       WHERE (?1 IS NULL OR e.category = ?1)
         AND (?2 IS NULL OR EXISTS (SELECT 1 FROM qms_evidence_links el WHERE el.evidence_id = e.id AND el.target_type = 'REQUIREMENT' AND el.target_id = ?2))
         AND (?3 IS NULL OR EXISTS (SELECT 1 FROM qms_evidence_links el WHERE el.evidence_id = e.id AND el.target_type = 'EQUIPMENT' AND el.target_id = ?3))
         AND (?4 IS NULL OR e.evidence_code LIKE ?4 ESCAPE '\\' OR e.title LIKE ?4 ESCAPE '\\' OR e.notes LIKE ?4 ESCAPE '\\')
       ORDER BY e.id DESC`
    )
    .all(f.category ?? null, f.requirementId ?? null, f.equipmentId ?? null, like) as unknown as EvidenceRow[]
  return rows.map((r) => hydrateEvidence(db, r))
}

function insertLink(
  db: Db,
  evidenceId: number,
  targetType: 'REQUIREMENT' | 'EQUIPMENT' | 'TEST_TYPE',
  targetId: number | null,
  targetCode: string,
  userId: number
): void {
  let resolvedCode = targetCode
  if (targetType === 'REQUIREMENT') {
    if (!targetId) throw new AppError('VALIDATION', 'Requirement ID is required')
    const r = db.prepare('SELECT requirement_code FROM compliance_requirements WHERE id = ?').get(targetId) as
      | { requirement_code: string }
      | undefined
    if (!r) throw new AppError('NOT_FOUND', 'Linked compliance requirement not found')
    resolvedCode = r.requirement_code
  } else if (targetType === 'EQUIPMENT') {
    if (!targetId) throw new AppError('VALIDATION', 'Equipment ID is required')
    const e = db.prepare('SELECT equipment_code FROM equipment WHERE id = ?').get(targetId) as
      | { equipment_code: string }
      | undefined
    if (!e) throw new AppError('NOT_FOUND', 'Linked equipment record not found')
    resolvedCode = e.equipment_code
  } else {
    if (!targetCode) throw new AppError('VALIDATION', 'Test type code is required')
  }

  db.prepare(
    `INSERT OR IGNORE INTO qms_evidence_links (evidence_id, target_type, target_id, target_code, linked_by)
     VALUES (?,?,?,?,?)`
  ).run(evidenceId, targetType, targetId, resolvedCode, userId)
}

export async function createQmsEvidence(
  ctx: AppContext,
  actor: SessionUser,
  input: z.input<typeof qmsEvidenceCreateSchema>,
  sourcePath?: string
): Promise<QmsEvidenceRecord> {
  const d = qmsEvidenceCreateSchema.parse(input)
  const stored = sourcePath ? await storeQmsFile(ctx, 'evidence', sourcePath) : null
  try {
    const id = transaction(ctx.db, () => {
      const res = ctx.db
        .prepare(
          `INSERT INTO qms_evidence
           (evidence_code, title, category, owner_user_id, approval_status, effective_date, review_date,
            version_label, notes, linked_document_id, linked_calibration_id,
            file_name, stored_name, mime_type, size_bytes, sha256, uploaded_by)
           VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`
        )
        .run(
          d.evidenceCode,
          d.title,
          d.category,
          d.ownerUserId ?? actor.id,
          d.approvalStatus,
          d.effectiveDate,
          d.reviewDate,
          d.versionLabel,
          d.notes,
          d.linkedDocumentId,
          d.linkedCalibrationId,
          stored?.fileName ?? null,
          stored?.storedName ?? null,
          stored?.mimeType ?? null,
          stored?.sizeBytes ?? null,
          stored?.sha256 ?? null,
          actor.id
        )
      const eid = Number(res.lastInsertRowid)
      for (const reqId of d.requirementIds) insertLink(ctx.db, eid, 'REQUIREMENT', reqId, '', actor.id)
      for (const eqId of d.equipmentIds) insertLink(ctx.db, eid, 'EQUIPMENT', eqId, '', actor.id)
      for (const tt of d.testTypeCodes) insertLink(ctx.db, eid, 'TEST_TYPE', null, tt, actor.id)

      audit(ctx.db, {
        userId: actor.id,
        username: actor.username,
        action: 'QMS_EVIDENCE_CREATED',
        entityType: 'qms_evidence',
        entityId: eid,
        newValue: {
          evidenceCode: d.evidenceCode,
          title: d.title,
          category: d.category,
          requirementCount: d.requirementIds.length,
          equipmentCount: d.equipmentIds.length,
          hasFile: Boolean(stored)
        }
      })
      return eid
    })
    return hydrateEvidence(ctx.db, ctx.db.prepare(`${EV_SQL} WHERE e.id = ?`).get(id) as unknown as EvidenceRow)
  } catch (e) {
    if (stored) rmSync(stored.destPath, { force: true })
    mapDbError(e, { 'UNIQUE constraint failed': 'Evidence code already exists' })
  }
}

export function updateQmsEvidence(
  db: Db,
  actor: SessionUser,
  input: z.input<typeof qmsEvidenceUpdateSchema>
): QmsEvidenceRecord {
  const d = qmsEvidenceUpdateSchema.parse(input)
  const existing = db.prepare('SELECT id, evidence_code, title, approval_status FROM qms_evidence WHERE id = ?').get(d.id)
  if (!existing) throw new AppError('NOT_FOUND', 'Evidence record not found')
  transaction(db, () => {
    db.prepare(
      `UPDATE qms_evidence SET title=?, category=?, approval_status=?, effective_date=?, review_date=?,
       version_label=?, notes=?, updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=?`
    ).run(d.title, d.category, d.approvalStatus, d.effectiveDate, d.reviewDate, d.versionLabel, d.notes, d.id)
    audit(db, {
      userId: actor.id,
      username: actor.username,
      action: 'QMS_EVIDENCE_UPDATED',
      entityType: 'qms_evidence',
      entityId: d.id,
      previousValue: existing,
      newValue: { title: d.title, category: d.category, approvalStatus: d.approvalStatus }
    })
  })
  return hydrateEvidence(db, db.prepare(`${EV_SQL} WHERE e.id = ?`).get(d.id) as unknown as EvidenceRow)
}

export function linkQmsEvidence(
  db: Db,
  actor: SessionUser,
  input: z.input<typeof qmsEvidenceLinkSchema>
): QmsEvidenceRecord {
  const d = qmsEvidenceLinkSchema.parse(input)
  const ev = db.prepare('SELECT id, evidence_code FROM qms_evidence WHERE id = ?').get(d.evidenceId) as
    | { id: number; evidence_code: string }
    | undefined
  if (!ev) throw new AppError('NOT_FOUND', 'Evidence record not found')
  transaction(db, () => {
    insertLink(db, d.evidenceId, d.targetType, d.targetId, d.targetCode, actor.id)
    audit(db, {
      userId: actor.id,
      username: actor.username,
      action: 'QMS_EVIDENCE_LINKED',
      entityType: 'qms_evidence_links',
      entityId: d.evidenceId,
      newValue: { evidenceCode: ev.evidence_code, targetType: d.targetType, targetId: d.targetId, targetCode: d.targetCode }
    })
  })
  return hydrateEvidence(db, db.prepare(`${EV_SQL} WHERE e.id = ?`).get(d.evidenceId) as unknown as EvidenceRow)
}

export function unlinkQmsEvidence(
  db: Db,
  actor: SessionUser,
  input: z.input<typeof qmsEvidenceUnlinkSchema>
): void {
  const d = qmsEvidenceUnlinkSchema.parse(input)
  const row = db
    .prepare('SELECT id, evidence_id, target_type, target_id, target_code FROM qms_evidence_links WHERE id = ?')
    .get(d.linkId) as
    | { id: number; evidence_id: number; target_type: string; target_id: number | null; target_code: string }
    | undefined
  if (!row) throw new AppError('NOT_FOUND', 'Evidence link not found')
  transaction(db, () => {
    db.prepare('DELETE FROM qms_evidence_links WHERE id = ?').run(d.linkId)
    audit(db, {
      userId: actor.id,
      username: actor.username,
      action: 'QMS_EVIDENCE_UNLINKED',
      entityType: 'qms_evidence_links',
      entityId: d.linkId,
      previousValue: row
    })
  })
}

export async function openQmsEvidenceFile(ctx: AppContext, evidenceId: number): Promise<{ path: string; fileName: string }> {
  const row = ctx.db
    .prepare('SELECT stored_name, sha256, file_name, linked_document_id, linked_calibration_id FROM qms_evidence WHERE id = ?')
    .get(evidenceId) as
    | {
        stored_name: string | null
        sha256: string | null
        file_name: string | null
        linked_document_id: number | null
        linked_calibration_id: number | null
      }
    | undefined
  if (!row) throw new AppError('NOT_FOUND', 'Evidence record not found')
  if (row.stored_name && row.sha256) {
    return resolveQmsFile(ctx, 'evidence', row.stored_name, row.sha256, row.file_name)
  }
  if (row.linked_document_id) {
    const rev = ctx.db
      .prepare(
        `SELECT stored_name, sha256, file_name FROM qms_document_revisions
         WHERE document_id = ? AND stored_name IS NOT NULL ORDER BY (status = 'PUBLISHED') DESC, revision_no DESC LIMIT 1`
      )
      .get(row.linked_document_id) as { stored_name: string | null; sha256: string | null; file_name: string | null } | undefined
    if (rev?.stored_name) return resolveQmsFile(ctx, 'documents', rev.stored_name, rev.sha256, rev.file_name)
  }
  if (row.linked_calibration_id) {
    const cal = ctx.db
      .prepare('SELECT stored_name, sha256, file_name FROM equipment_calibrations WHERE id = ?')
      .get(row.linked_calibration_id) as { stored_name: string | null; sha256: string | null; file_name: string | null } | undefined
    if (cal?.stored_name) return resolveQmsFile(ctx, 'equipment', cal.stored_name, cal.sha256, cal.file_name)
  }
  throw new AppError('NOT_FOUND', 'No file attached to this evidence record')
}
