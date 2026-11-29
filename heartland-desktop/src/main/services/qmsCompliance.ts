import { transaction, type Db } from '../db/database'
import type {
  ComplianceFrameworkRecord,
  ComplianceRequirementRecord,
  EffectivenessStatus,
  FormalAssessmentOutcome,
  FrameworkKind,
  ImplementationStatus,
  LinkedEvidenceRef,
  QmsClauseGroupMetric,
  QmsDashboardSummary,
  QmsEvidenceCategory,
  QmsEvidenceStatus
} from '@shared/qms'
import type { SessionUser } from '@shared/types'
import {
  frameworkCreateSchema,
  frameworkUpdateSchema,
  qmsDashboardQuerySchema,
  requirementAssessSchema,
  requirementCreateSchema,
  requirementListSchema,
  requirementUpdateSchema
} from '@shared/schemas-qms'
import type { z } from 'zod'
import { AppError } from './errors'
import { mapDbError } from './access'
import { audit } from './audit'

interface FrameworkRow {
  id: number
  code: string
  name: string
  edition: string
  kind: FrameworkKind
  authority: string
  description: string
  scope_notes: string
  is_applicable: number
  is_system: number
  created_at: string
  updated_at: string
}

interface RequirementRow {
  id: number
  framework_id: number
  framework_code: string
  framework_name: string
  framework_edition: string
  requirement_code: string
  clause_group: string
  clause_ref: string
  title: string
  description: string
  applicable_scope: string
  applicable_test_categories: string
  required_evidence: string
  responsible_department: string
  responsible_user_id: number | null
  responsible_user_name: string | null
  implementation_status: ImplementationStatus
  effectiveness_status: EffectivenessStatus
  formal_assessment_outcome: FormalAssessmentOutcome
  assessment_notes: string
  identified_gaps: string
  corrective_action_summary: string
  last_assessment_date: string | null
  review_date: string | null
  updated_at: string
}

function addDays(dateStr: string, days: number): string {
  const dt = new Date(`${dateStr}T00:00:00Z`)
  dt.setUTCDate(dt.getUTCDate() + days)
  return dt.toISOString().slice(0, 10)
}

export function listFrameworks(db: Db): ComplianceFrameworkRecord[] {
  const rows = db
    .prepare('SELECT * FROM compliance_frameworks ORDER BY is_applicable DESC, code')
    .all() as unknown as FrameworkRow[]
  const countStmt = db.prepare(
    `SELECT
       COUNT(*) AS total,
       SUM(CASE WHEN implementation_status NOT IN ('NOT_ASSESSED','NOT_APPLICABLE') THEN 1 ELSE 0 END) AS assessed,
       SUM(CASE WHEN implementation_status = 'COMPLIANT' THEN 1 ELSE 0 END) AS compliant,
       SUM(CASE WHEN EXISTS (
         SELECT 1 FROM qms_evidence_links el
         JOIN qms_evidence ev ON ev.id = el.evidence_id
         WHERE el.target_type = 'REQUIREMENT' AND el.target_id = r.id AND ev.approval_status IN ('APPROVED','DRAFT')
       ) THEN 1 ELSE 0 END) AS backed
     FROM compliance_requirements r
     WHERE r.framework_id = ?`
  )
  return rows.map((f) => {
    const c = countStmt.get(f.id) as {
      total: number
      assessed: number | null
      compliant: number | null
      backed: number | null
    }
    return {
      id: f.id,
      code: f.code,
      name: f.name,
      edition: f.edition,
      kind: f.kind,
      authority: f.authority,
      description: f.description,
      scopeNotes: f.scope_notes,
      isApplicable: f.is_applicable === 1,
      isSystem: f.is_system === 1,
      requirementCount: c.total ?? 0,
      assessedCount: c.assessed ?? 0,
      compliantCount: c.compliant ?? 0,
      evidenceBackedCount: c.backed ?? 0,
      createdAt: f.created_at,
      updatedAt: f.updated_at
    }
  })
}

export function createFramework(
  db: Db,
  actor: SessionUser,
  input: z.input<typeof frameworkCreateSchema>
): ComplianceFrameworkRecord {
  const d = frameworkCreateSchema.parse(input)
  try {
    const id = transaction(db, () => {
      const res = db
        .prepare(
          `INSERT INTO compliance_frameworks (code, name, edition, kind, authority, description, scope_notes, is_applicable, is_system, created_by)
           VALUES (?,?,?,?,?,?,?,?,0,?)`
        )
        .run(d.code, d.name, d.edition, d.kind, d.authority, d.description, d.scopeNotes, d.isApplicable ? 1 : 0, actor.id)
      const fid = Number(res.lastInsertRowid)
      audit(db, {
        userId: actor.id,
        username: actor.username,
        action: 'QMS_FRAMEWORK_CREATED',
        entityType: 'compliance_frameworks',
        entityId: fid,
        newValue: { code: d.code, name: d.name, kind: d.kind, isApplicable: d.isApplicable }
      })
      return fid
    })
    return listFrameworks(db).find((x) => x.id === id)!
  } catch (e) {
    mapDbError(e, { 'UNIQUE constraint failed': 'A framework with this code already exists' })
  }
}

export function updateFramework(
  db: Db,
  actor: SessionUser,
  input: z.input<typeof frameworkUpdateSchema>
): ComplianceFrameworkRecord {
  const d = frameworkUpdateSchema.parse(input)
  const existing = db.prepare('SELECT id, code, name, is_applicable FROM compliance_frameworks WHERE id = ?').get(d.id) as
    | { id: number; code: string; name: string; is_applicable: number }
    | undefined
  if (!existing) throw new AppError('NOT_FOUND', 'Compliance framework not found')

  transaction(db, () => {
    db.prepare(
      `UPDATE compliance_frameworks
       SET name=?, edition=?, kind=?, authority=?, description=?, scope_notes=?, is_applicable=?,
           updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now')
       WHERE id=?`
    ).run(d.name, d.edition, d.kind, d.authority, d.description, d.scopeNotes, d.isApplicable ? 1 : 0, d.id)
    audit(db, {
      userId: actor.id,
      username: actor.username,
      action: 'QMS_FRAMEWORK_UPDATED',
      entityType: 'compliance_frameworks',
      entityId: d.id,
      previousValue: existing,
      newValue: { name: d.name, edition: d.edition, kind: d.kind, isApplicable: d.isApplicable }
    })
  })
  return listFrameworks(db).find((x) => x.id === d.id)!
}

const REQ_SQL = `SELECT r.*, f.code AS framework_code, f.name AS framework_name, f.edition AS framework_edition,
  u.full_name AS responsible_user_name
  FROM compliance_requirements r
  JOIN compliance_frameworks f ON f.id = r.framework_id
  LEFT JOIN users u ON u.id = r.responsible_user_id`

function hydrateRequirement(db: Db, r: RequirementRow): ComplianceRequirementRecord {
  const evRows = db
    .prepare(
      `SELECT ev.id, ev.evidence_code, ev.title, ev.category, ev.approval_status, ev.file_name, ev.review_date
       FROM qms_evidence_links el
       JOIN qms_evidence ev ON ev.id = el.evidence_id
       WHERE el.target_type = 'REQUIREMENT' AND el.target_id = ?
       ORDER BY ev.evidence_code`
    )
    .all(r.id) as unknown as {
    id: number
    evidence_code: string
    title: string
    category: QmsEvidenceCategory
    approval_status: QmsEvidenceStatus
    file_name: string | null
    review_date: string | null
  }[]

  const linkedEvidence: LinkedEvidenceRef[] = evRows.map((e) => ({
    id: e.id,
    evidenceCode: e.evidence_code,
    title: e.title,
    category: e.category,
    approvalStatus: e.approval_status,
    fileName: e.file_name,
    reviewDate: e.review_date
  }))

  return {
    id: r.id,
    frameworkId: r.framework_id,
    frameworkCode: r.framework_code,
    frameworkName: r.framework_name,
    frameworkEdition: r.framework_edition,
    requirementCode: r.requirement_code,
    clauseGroup: r.clause_group,
    clauseRef: r.clause_ref,
    title: r.title,
    description: r.description,
    applicableScope: r.applicable_scope,
    applicableTestCategories: JSON.parse(r.applicable_test_categories || '[]') as string[],
    requiredEvidence: r.required_evidence,
    responsibleDepartment: r.responsible_department,
    responsibleUserId: r.responsible_user_id,
    responsibleUserName: r.responsible_user_name,
    implementationStatus: r.implementation_status,
    effectivenessStatus: r.effectiveness_status,
    formalAssessmentOutcome: r.formal_assessment_outcome,
    assessmentNotes: r.assessment_notes,
    identifiedGaps: r.identified_gaps,
    correctiveActionSummary: r.corrective_action_summary,
    lastAssessmentDate: r.last_assessment_date,
    reviewDate: r.review_date,
    linkedEvidenceCount: linkedEvidence.filter((e) => e.approvalStatus !== 'ARCHIVED').length,
    linkedEvidence,
    updatedAt: r.updated_at
  }
}

export function listRequirements(
  db: Db,
  input: z.input<typeof requirementListSchema> = {}
): ComplianceRequirementRecord[] {
  const f = requirementListSchema.parse(input)
  const like = f.search ? `%${f.search.replace(/[%_]/g, (c) => '\\' + c)}%` : null
  const rows = db
    .prepare(
      `${REQ_SQL}
       WHERE (?1 IS NULL OR r.framework_id = ?1)
         AND (?2 IS NULL OR r.clause_group = ?2)
         AND (?3 IS NULL OR r.implementation_status = ?3)
         AND (?4 IS NULL OR r.requirement_code LIKE ?4 ESCAPE '\\' OR r.clause_ref LIKE ?4 ESCAPE '\\' OR r.title LIKE ?4 ESCAPE '\\' OR r.description LIKE ?4 ESCAPE '\\')
       ORDER BY r.framework_id, r.id`
    )
    .all(f.frameworkId ?? null, f.clauseGroup || null, f.implementationStatus ?? null, like) as unknown as RequirementRow[]
  return rows.map((r) => hydrateRequirement(db, r))
}

export function createRequirement(
  db: Db,
  actor: SessionUser,
  input: z.input<typeof requirementCreateSchema>
): ComplianceRequirementRecord {
  const d = requirementCreateSchema.parse(input)
  const fw = db.prepare('SELECT id FROM compliance_frameworks WHERE id = ?').get(d.frameworkId)
  if (!fw) throw new AppError('NOT_FOUND', 'Compliance framework not found')
  try {
    const id = transaction(db, () => {
      const res = db
        .prepare(
          `INSERT INTO compliance_requirements
           (framework_id, requirement_code, clause_group, clause_ref, title, description,
            applicable_scope, applicable_test_categories, required_evidence, responsible_department,
            responsible_user_id, review_date, updated_by)
           VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`
        )
        .run(
          d.frameworkId,
          d.requirementCode,
          d.clauseGroup,
          d.clauseRef,
          d.title,
          d.description,
          d.applicableScope,
          JSON.stringify(d.applicableTestCategories),
          d.requiredEvidence,
          d.responsibleDepartment,
          d.responsibleUserId,
          d.reviewDate,
          actor.id
        )
      const rid = Number(res.lastInsertRowid)
      audit(db, {
        userId: actor.id,
        username: actor.username,
        action: 'QMS_REQUIREMENT_CREATED',
        entityType: 'compliance_requirements',
        entityId: rid,
        newValue: { requirementCode: d.requirementCode, clauseRef: d.clauseRef, title: d.title }
      })
      return rid
    })
    return hydrateRequirement(db, db.prepare(`${REQ_SQL} WHERE r.id = ?`).get(id) as unknown as RequirementRow)
  } catch (e) {
    mapDbError(e, { 'UNIQUE constraint failed': 'Requirement code already exists in this framework' })
  }
}

export function updateRequirement(
  db: Db,
  actor: SessionUser,
  input: z.input<typeof requirementUpdateSchema>
): ComplianceRequirementRecord {
  const d = requirementUpdateSchema.parse(input)
  const existing = db.prepare('SELECT id, requirement_code, title FROM compliance_requirements WHERE id = ?').get(d.id)
  if (!existing) throw new AppError('NOT_FOUND', 'Compliance requirement not found')
  try {
    transaction(db, () => {
      db.prepare(
        `UPDATE compliance_requirements
         SET framework_id=?, requirement_code=?, clause_group=?, clause_ref=?, title=?, description=?,
             applicable_scope=?, applicable_test_categories=?, required_evidence=?, responsible_department=?,
             responsible_user_id=?, review_date=?, updated_by=?, updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now')
         WHERE id=?`
      ).run(
        d.frameworkId,
        d.requirementCode,
        d.clauseGroup,
        d.clauseRef,
        d.title,
        d.description,
        d.applicableScope,
        JSON.stringify(d.applicableTestCategories),
        d.requiredEvidence,
        d.responsibleDepartment,
        d.responsibleUserId,
        d.reviewDate,
        actor.id,
        d.id
      )
      audit(db, {
        userId: actor.id,
        username: actor.username,
        action: 'QMS_REQUIREMENT_UPDATED',
        entityType: 'compliance_requirements',
        entityId: d.id,
        previousValue: existing,
        newValue: { requirementCode: d.requirementCode, clauseRef: d.clauseRef, title: d.title }
      })
    })
    return hydrateRequirement(db, db.prepare(`${REQ_SQL} WHERE r.id = ?`).get(d.id) as unknown as RequirementRow)
  } catch (e) {
    mapDbError(e, { 'UNIQUE constraint failed': 'Requirement code already exists in this framework' })
  }
}

export function assessRequirement(
  db: Db,
  actor: SessionUser,
  input: z.input<typeof requirementAssessSchema>
): ComplianceRequirementRecord {
  const d = requirementAssessSchema.parse(input)
  const prev = db
    .prepare(
      'SELECT requirement_code, implementation_status, effectiveness_status, formal_assessment_outcome FROM compliance_requirements WHERE id = ?'
    )
    .get(d.id) as
    | {
        requirement_code: string
        implementation_status: ImplementationStatus
        effectiveness_status: EffectivenessStatus
        formal_assessment_outcome: FormalAssessmentOutcome
      }
    | undefined
  if (!prev) throw new AppError('NOT_FOUND', 'Compliance requirement not found')

  const assessmentDate = d.lastAssessmentDate ?? new Date().toISOString().slice(0, 10)
  transaction(db, () => {
    db.prepare(
      `UPDATE compliance_requirements
       SET implementation_status=?, effectiveness_status=?, formal_assessment_outcome=?,
           responsible_department=?, responsible_user_id=?, assessment_notes=?,
           identified_gaps=?, corrective_action_summary=?, last_assessment_date=?, review_date=?,
           updated_by=?, updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now')
       WHERE id=?`
    ).run(
      d.implementationStatus,
      d.effectivenessStatus,
      d.formalAssessmentOutcome,
      d.responsibleDepartment,
      d.responsibleUserId,
      d.assessmentNotes,
      d.identifiedGaps,
      d.correctiveActionSummary,
      assessmentDate,
      d.reviewDate,
      actor.id,
      d.id
    )
    audit(db, {
      userId: actor.id,
      username: actor.username,
      action: 'QMS_REQUIREMENT_ASSESSED',
      entityType: 'compliance_requirements',
      entityId: d.id,
      previousValue: prev,
      newValue: {
        requirementCode: prev.requirement_code,
        implementationStatus: d.implementationStatus,
        effectivenessStatus: d.effectivenessStatus,
        formalAssessmentOutcome: d.formalAssessmentOutcome
      }
    })
  })
  return hydrateRequirement(db, db.prepare(`${REQ_SQL} WHERE r.id = ?`).get(d.id) as unknown as RequirementRow)
}

export function getQmsDashboard(
  db: Db,
  user: SessionUser,
  input: z.input<typeof qmsDashboardQuerySchema> = {}
): QmsDashboardSummary {
  const q = qmsDashboardQuerySchema.parse(input)
  const todayIso = new Date().toISOString().slice(0, 10)
  const in30Days = addDays(todayIso, 30)

  let frameworkName = 'All Applicable Frameworks'
  if (q.frameworkId != null) {
    const fw = db.prepare('SELECT name FROM compliance_frameworks WHERE id = ?').get(q.frameworkId) as
      | { name: string }
      | undefined
    if (!fw) throw new AppError('NOT_FOUND', 'Compliance framework not found')
    frameworkName = fw.name
  }

  const reqs = db
    .prepare(
      `SELECT r.id, r.clause_group, r.implementation_status, r.effectiveness_status, r.formal_assessment_outcome,
              EXISTS (
                SELECT 1 FROM qms_evidence_links el
                JOIN qms_evidence ev ON ev.id = el.evidence_id
                WHERE el.target_type = 'REQUIREMENT' AND el.target_id = r.id AND ev.approval_status IN ('APPROVED','DRAFT')
              ) AS has_evidence
       FROM compliance_requirements r
       JOIN compliance_frameworks f ON f.id = r.framework_id
       WHERE (?1 IS NULL AND f.is_applicable = 1) OR (r.framework_id = ?1)
       ORDER BY r.framework_id, r.id`
    )
    .all(q.frameworkId ?? null) as unknown as {
    id: number
    clause_group: string
    implementation_status: ImplementationStatus
    effectiveness_status: EffectivenessStatus
    formal_assessment_outcome: FormalAssessmentOutcome
    has_evidence: number
  }[]

  const implementationCounts: Record<ImplementationStatus, number> = {
    NOT_ASSESSED: 0,
    NONCOMPLIANT: 0,
    PARTIALLY_COMPLIANT: 0,
    COMPLIANT: 0,
    NOT_APPLICABLE: 0
  }
  const effectivenessCounts: Record<EffectivenessStatus, number> = {
    UNVERIFIED: 0,
    INTERNALLY_VERIFIED: 0,
    EXTERNALLY_VERIFIED: 0
  }
  const formalOutcomeCounts: Record<FormalAssessmentOutcome, number> = {
    NOT_ASSESSED: 0,
    CONFORMING: 0,
    OBSERVATION: 0,
    MINOR_NC: 0,
    MAJOR_NC: 0
  }

  let applicableRequirements = 0
  let requirementsWithEvidence = 0
  const groupMap = new Map<string, QmsClauseGroupMetric>()

  for (const r of reqs) {
    implementationCounts[r.implementation_status]++
    effectivenessCounts[r.effectiveness_status]++
    formalOutcomeCounts[r.formal_assessment_outcome]++
    if (r.implementation_status === 'NOT_APPLICABLE') continue

    applicableRequirements++
    if (r.has_evidence === 1) requirementsWithEvidence++

    let g = groupMap.get(r.clause_group)
    if (!g) {
      g = {
        clauseGroup: r.clause_group,
        totalApplicable: 0,
        withEvidence: 0,
        compliant: 0,
        partiallyCompliant: 0,
        noncompliant: 0,
        notAssessed: 0
      }
      groupMap.set(r.clause_group, g)
    }
    g.totalApplicable++
    if (r.has_evidence === 1) g.withEvidence++
    if (r.implementation_status === 'COMPLIANT') g.compliant++
    else if (r.implementation_status === 'PARTIALLY_COMPLIANT') g.partiallyCompliant++
    else if (r.implementation_status === 'NONCOMPLIANT') g.noncompliant++
    else g.notAssessed++
  }

  const evidenceCompletenessPct =
    applicableRequirements > 0 ? Math.round((requirementsWithEvidence / applicableRequirements) * 100) : 0

  // Documents metrics
  const docTotals = db
    .prepare('SELECT COUNT(*) AS c FROM qms_documents WHERE is_active = 1')
    .get() as { c: number }
  const publishedDocs = db
    .prepare(
      `SELECT COUNT(DISTINCT r.document_id) AS c
       FROM qms_document_revisions r JOIN qms_documents d ON d.id = r.document_id
       WHERE d.is_active = 1 AND r.status = 'PUBLISHED'`
    )
    .get() as { c: number }
  const awaitingDocs = db
    .prepare(
      `SELECT COUNT(*) AS c
       FROM qms_document_revisions r JOIN qms_documents d ON d.id = r.document_id
       WHERE d.is_active = 1 AND r.status IN ('SUBMITTED_FOR_REVIEW','REVIEWED','APPROVED')`
    )
    .get() as { c: number }
  const dueSoonDocs = db
    .prepare(
      `SELECT COUNT(*) AS c
       FROM qms_document_revisions r JOIN qms_documents d ON d.id = r.document_id
       WHERE d.is_active = 1 AND r.status = 'PUBLISHED'
         AND r.review_date IS NOT NULL AND r.review_date >= ? AND r.review_date <= ?`
    )
    .get(todayIso, in30Days) as { c: number }
  const overdueDocs = db
    .prepare(
      `SELECT COUNT(*) AS c
       FROM qms_document_revisions r JOIN qms_documents d ON d.id = r.document_id
       WHERE d.is_active = 1 AND r.status = 'PUBLISHED'
         AND r.review_date IS NOT NULL AND r.review_date < ?`
    )
    .get(todayIso) as { c: number }
  const pendingAck = db
    .prepare(
      `SELECT COUNT(*) AS c
       FROM qms_document_revisions r JOIN qms_documents d ON d.id = r.document_id
       WHERE d.is_active = 1 AND r.status = 'PUBLISHED'
         AND NOT EXISTS (
           SELECT 1 FROM qms_document_acknowledgements a WHERE a.revision_id = r.id AND a.user_id = ?
         )`
    )
    .get(user.id) as { c: number }

  // Equipment metrics
  const eqRows = db
    .prepare(
      `SELECT id, status, next_calibration_date, next_verification_date, calibration_interval_days,
              EXISTS (
                SELECT 1 FROM equipment_calibrations ec
                WHERE ec.equipment_id = equipment.id AND ec.result IN ('PASS','PASS_WITH_ADJUSTMENT')
              ) AS has_cert
       FROM equipment`
    )
    .all() as unknown as {
    id: number
    status: string
    next_calibration_date: string | null
    next_verification_date: string | null
    calibration_interval_days: number | null
    has_cert: number
  }[]

  let inService = 0
  let outOfService = 0
  let calibrationDueSoon = 0
  let calibrationExpired = 0
  let verificationExpired = 0
  let missingCertificate = 0
  for (const e of eqRows) {
    if (e.status === 'RETIRED') continue
    if (e.status === 'IN_SERVICE') inService++
    if (e.status === 'OUT_OF_SERVICE' || e.status === 'UNDER_MAINTENANCE') outOfService++
    if (e.next_calibration_date) {
      if (e.next_calibration_date < todayIso) calibrationExpired++
      else if (e.next_calibration_date <= in30Days) calibrationDueSoon++
    } else if (e.calibration_interval_days && e.has_cert === 0) {
      missingCertificate++
    }
    if (e.next_verification_date && e.next_verification_date < todayIso) verificationExpired++
  }

  const pendingIncidents = (
    db
      .prepare("SELECT COUNT(*) AS c FROM equipment_incidents WHERE impact_review_status = 'PENDING_REVIEW'")
      .get() as { c: number }
  ).c

  // Evidence metrics
  const evTotals = db
    .prepare(
      `SELECT
         COUNT(*) AS total,
         SUM(CASE WHEN approval_status = 'APPROVED' THEN 1 ELSE 0 END) AS approved,
         SUM(CASE WHEN approval_status = 'EXPIRED' OR (review_date IS NOT NULL AND review_date < ?) THEN 1 ELSE 0 END) AS due_exp
       FROM qms_evidence WHERE approval_status <> 'ARCHIVED'`
    )
    .get(todayIso) as { total: number; approved: number | null; due_exp: number | null }

  return {
    frameworkId: q.frameworkId ?? null,
    frameworkName,
    applicableRequirements,
    requirementsWithEvidence,
    evidenceCompletenessPct,
    implementationCounts,
    effectivenessCounts,
    formalOutcomeCounts,
    clauseGroupBreakdown: [...groupMap.values()],
    documents: {
      totalActive: docTotals.c,
      published: publishedDocs.c,
      awaitingReviewOrApproval: awaitingDocs.c,
      dueForReviewWithin30Days: dueSoonDocs.c,
      overdueReview: overdueDocs.c,
      pendingAcknowledgementsForUser: pendingAck.c
    },
    equipment: {
      total: eqRows.length,
      inService,
      outOfService,
      calibrationDueSoon,
      calibrationExpired,
      verificationExpired,
      missingCertificate,
      pendingIncidentImpactReviews: pendingIncidents
    },
    evidence: {
      totalRecords: evTotals.total ?? 0,
      approvedRecords: evTotals.approved ?? 0,
      dueOrExpiredRecords: evTotals.due_exp ?? 0
    },
    disclaimer:
      'Heartland LIMS helps organize compliance evidence, records and internal assessments. Using Heartland does not confer ISO/IEC 17025 accreditation, UGANAS accreditation, or UNBS Laboratory Recognition Scheme (LRS) recognition. Official accreditation or recognition is granted solely by competent authorities following formal assessment.'
  }
}
