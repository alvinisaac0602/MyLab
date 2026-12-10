import type { Db } from '../db/database'
import { transaction } from '../db/database'
import {
  ANALYSIS_MATERIAL_CATALOG,
  type AnalysisMaterialCategory,
  type AssessmentAction,
  type AssessmentStatus,
  type DataQualityFlag,
  type EngineeringAnalysisReportPayload,
  type EngineeringAnalysisWorkspaceData,
  type EngineeringAssessmentRecord,
  type EngineeringAssessmentReviewRecord,
  type GradingEnvelopePointRecord,
  type ProjectLocationGroup,
  type ProjectSampleGroup,
  type SpecificationSetRecord
} from '@shared/engineeringAnalysis'
import {
  analysisReportPayloadSchema,
  analysisWorkspaceQuerySchema,
  assessmentGetSchema,
  assessmentListSchema,
  assessmentSaveSchema,
  assessmentTransitionSchema,
  gradingEnvelopeDeleteSchema,
  gradingEnvelopeUpsertSchema,
  specSetCloneSchema,
  specSetCreateSchema,
  specSetDeleteSchema,
  specSetListSchema,
  specSetUpdateSchema
} from '@shared/schemas-engineeringAnalysis'
import type { SpecificationLimitRecord } from '@shared/analysis'
import type { TestWorkflowStatus } from '@shared/lab'
import type { SessionUser } from '@shared/types'
import type { z } from 'zod'
import { AppError } from './errors'
import { assertReadProject, assertWriteProject, projectTouch } from './access'
import { audit } from './audit'
import { listAllStandards, listSpecLimits, toSpecRecord } from './analysis'
import { hasPermission, requirePermission } from './permissions'
import { buildProjectWideAssessment } from '../engineering/analysis/projectAssessment'
import { runAllCategoryAnalyzers } from '../engineering/analysis/registry'
import type { LoadedBoreholeContext, LoadedProjectTest, LoadedSampleContext } from '../engineering/analysis/types'
import { syncWorkflowOnInterpretationSavedInTx } from './workflow'

interface SpecSetRow {
  id: number
  project_id: number | null
  name: string
  material_category: string
  standard_code: string
  edition_year: string
  description: string
  is_active: number
  created_by_name: string | null
  created_at: string
  updated_at: string
}

interface EnvelopeRow {
  id: number
  specification_set_id: number
  test_type_code: string
  sieve_size_mm: number
  min_passing_pct: number | null
  max_passing_pct: number | null
  notes: string
}

const toEnvelope = (r: EnvelopeRow): GradingEnvelopePointRecord => ({
  id: r.id,
  specificationSetId: r.specification_set_id,
  testTypeCode: r.test_type_code,
  sieveSizeMm: r.sieve_size_mm,
  minPassingPct: r.min_passing_pct,
  maxPassingPct: r.max_passing_pct,
  notes: r.notes
})

function assertCanWriteSpecs(db: Db, actor: SessionUser, projectId: number | null): void {
  if (projectId == null) {
    requirePermission(actor, 'standards.manage')
    return
  }
  const p = assertReadProject(db, actor, projectId)
  if (p.status === 'ARCHIVED') throw new AppError('CONFLICT', 'This project is archived and read-only.')
  if (!hasPermission(actor, 'results.review') && !hasPermission(actor, 'standards.manage')) {
    throw new AppError('FORBIDDEN', 'You do not have permission to define project specifications')
  }
}

function hydrateSpecSets(db: Db, setRows: SpecSetRow[]): SpecificationSetRecord[] {
  if (setRows.length === 0) return []
  const ids = setRows.map((s) => s.id)
  const placeholders = ids.map(() => '?').join(',')

  const limitRows = db
    .prepare(
      `SELECT sl.*, tt.name AS test_type_name, u.full_name AS created_by_name
       FROM specification_limits sl
       JOIN test_types tt ON tt.code = sl.test_type_code
       LEFT JOIN users u ON u.id = sl.created_by
       WHERE sl.specification_set_id IN (${placeholders})
       ORDER BY sl.test_type_code, sl.name`
    )
    .all(...ids)

  const limitsBySet = new Map<number, SpecificationLimitRecord[]>()
  for (const row of limitRows as unknown as Parameters<typeof toSpecRecord>[0][]) {
    const rec = toSpecRecord(row)
    const setId = rec.specificationSetId
    if (setId != null) {
      const list = limitsBySet.get(setId) ?? []
      list.push(rec)
      limitsBySet.set(setId, list)
    }
  }

  const envRows = db
    .prepare(
      `SELECT * FROM specification_grading_envelopes
       WHERE specification_set_id IN (${placeholders})
       ORDER BY test_type_code, sieve_size_mm DESC`
    )
    .all(...ids) as unknown as EnvelopeRow[]

  const envBySet = new Map<number, GradingEnvelopePointRecord[]>()
  for (const r of envRows) {
    const list = envBySet.get(r.specification_set_id) ?? []
    list.push(toEnvelope(r))
    envBySet.set(r.specification_set_id, list)
  }

  return setRows.map((r) => {
    const limits = limitsBySet.get(r.id) ?? []
    const gradingEnvelopes = envBySet.get(r.id) ?? []
    return {
      id: r.id,
      projectId: r.project_id,
      name: r.name,
      materialCategory: r.material_category,
      standardCode: r.standard_code,
      editionYear: r.edition_year,
      description: r.description,
      isActive: r.is_active === 1,
      createdByName: r.created_by_name,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
      limitCount: limits.length,
      envelopeCount: gradingEnvelopes.length,
      limits,
      gradingEnvelopes
    }
  })
}

export function listSpecSets(
  db: Db,
  user: SessionUser,
  input: z.input<typeof specSetListSchema> = {}
): SpecificationSetRecord[] {
  const { projectId, materialCategory } = specSetListSchema.parse(input)
  const where: string[] = []
  const params: (string | number)[] = []

  if (projectId != null) {
    assertReadProject(db, user, projectId)
    where.push('(ss.project_id IS NULL OR ss.project_id = ?)')
    params.push(projectId)
  } else {
    where.push('ss.project_id IS NULL')
  }

  if (materialCategory) {
    where.push('(ss.material_category = ? OR ss.material_category = \'GENERAL\')')
    params.push(materialCategory)
  }

  const rows = db
    .prepare(
      `SELECT ss.*, u.full_name AS created_by_name
       FROM specification_sets ss
       LEFT JOIN users u ON u.id = ss.created_by
       WHERE ${where.join(' AND ')}
       ORDER BY ss.project_id NULLS FIRST, ss.material_category, ss.name`
    )
    .all(...params) as unknown as SpecSetRow[]

  return hydrateSpecSets(db, rows)
}

export function createSpecSet(
  db: Db,
  actor: SessionUser,
  input: z.input<typeof specSetCreateSchema>
): SpecificationSetRecord {
  const d = specSetCreateSchema.parse(input)
  const id = transaction(db, () => {
    assertCanWriteSpecs(db, actor, d.projectId ?? null)
    const res = db
      .prepare(
        `INSERT INTO specification_sets
         (project_id, name, material_category, standard_code, edition_year, description, created_by)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        d.projectId ?? null,
        d.name,
        d.materialCategory,
        d.standardCode,
        d.editionYear,
        d.description,
        actor.id
      )
    const sid = Number(res.lastInsertRowid)
    if (d.projectId != null) projectTouch(db, d.projectId)
    audit(db, {
      userId: actor.id,
      username: actor.username,
      action: 'SPEC_SET_CREATED',
      entityType: 'specification_sets',
      entityId: sid,
      projectId: d.projectId ?? undefined,
      newValue: d
    })
    return sid
  })

  const row = db
    .prepare(
      `SELECT ss.*, u.full_name AS created_by_name
       FROM specification_sets ss LEFT JOIN users u ON u.id = ss.created_by WHERE ss.id = ?`
    )
    .get(id) as unknown as SpecSetRow
  return hydrateSpecSets(db, [row])[0]
}

export function updateSpecSet(
  db: Db,
  actor: SessionUser,
  input: z.input<typeof specSetUpdateSchema>
): SpecificationSetRecord {
  const d = specSetUpdateSchema.parse(input)
  transaction(db, () => {
    const existing = db.prepare('SELECT id, project_id, name FROM specification_sets WHERE id = ?').get(d.id) as
      | { id: number; project_id: number | null; name: string }
      | undefined
    if (!existing) throw new AppError('NOT_FOUND', 'Specification set not found')
    assertCanWriteSpecs(db, actor, existing.project_id)

    db.prepare(
      `UPDATE specification_sets
       SET name = ?, material_category = ?, standard_code = ?, edition_year = ?, description = ?, is_active = ?,
           updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')
       WHERE id = ?`
    ).run(d.name, d.materialCategory, d.standardCode, d.editionYear, d.description, d.isActive ? 1 : 0, d.id)

    if (existing.project_id != null) projectTouch(db, existing.project_id)
    audit(db, {
      userId: actor.id,
      username: actor.username,
      action: 'SPEC_SET_UPDATED',
      entityType: 'specification_sets',
      entityId: d.id,
      projectId: existing.project_id ?? undefined,
      previousValue: { name: existing.name },
      newValue: d
    })
  })

  const row = db
    .prepare(
      `SELECT ss.*, u.full_name AS created_by_name
       FROM specification_sets ss LEFT JOIN users u ON u.id = ss.created_by WHERE ss.id = ?`
    )
    .get(d.id) as unknown as SpecSetRow
  return hydrateSpecSets(db, [row])[0]
}

export function deleteSpecSet(db: Db, actor: SessionUser, input: z.input<typeof specSetDeleteSchema>): void {
  const { id } = specSetDeleteSchema.parse(input)
  transaction(db, () => {
    const row = db.prepare('SELECT id, project_id, name FROM specification_sets WHERE id = ?').get(id) as
      | { id: number; project_id: number | null; name: string }
      | undefined
    if (!row) throw new AppError('NOT_FOUND', 'Specification set not found')
    assertCanWriteSpecs(db, actor, row.project_id)

    db.prepare('DELETE FROM specification_limits WHERE specification_set_id = ?').run(id)
    db.prepare('DELETE FROM specification_sets WHERE id = ?').run(id)
    if (row.project_id != null) projectTouch(db, row.project_id)
    audit(db, {
      userId: actor.id,
      username: actor.username,
      action: 'SPEC_SET_DELETED',
      entityType: 'specification_sets',
      entityId: id,
      projectId: row.project_id ?? undefined,
      previousValue: { name: row.name }
    })
  })
}

export function cloneSpecSet(
  db: Db,
  actor: SessionUser,
  input: z.input<typeof specSetCloneSchema>
): SpecificationSetRecord {
  const d = specSetCloneSchema.parse(input)
  const newId = transaction(db, () => {
    const src = db.prepare('SELECT * FROM specification_sets WHERE id = ?').get(d.sourceSetId) as
      | {
          id: number
          project_id: number | null
          name: string
          material_category: string
          standard_code: string
          edition_year: string
          description: string
        }
      | undefined
    if (!src) throw new AppError('NOT_FOUND', 'Source specification set not found')
    if (src.project_id != null) assertReadProject(db, actor, src.project_id)

    assertCanWriteSpecs(db, actor, d.targetProjectId ?? null)
    const targetName = d.newName?.trim() || `${src.name} (Project Copy)`

    const insSet = db
      .prepare(
        `INSERT INTO specification_sets
         (project_id, name, material_category, standard_code, edition_year, description, created_by)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        d.targetProjectId ?? null,
        targetName,
        src.material_category,
        src.standard_code,
        src.edition_year,
        src.description,
        actor.id
      )
    const clonedSetId = Number(insSet.lastInsertRowid)

    const srcLimits = db
      .prepare('SELECT * FROM specification_limits WHERE specification_set_id = ?')
      .all(src.id) as unknown as {
      name: string
      test_type_code: string
      parameter_key: string
      min_value: number | null
      max_value: number | null
      units: string
      standard_reference: string
      notes: string
      material_category: string
      standard_edition_id: number | null
      comparison_mode: string
      allowed_values_json: string
    }[]

    const insLimit = db.prepare(
      `INSERT INTO specification_limits
       (project_id, specification_set_id, material_category, standard_edition_id, comparison_mode, allowed_values_json,
        name, test_type_code, parameter_key, min_value, max_value, units, standard_reference, notes, created_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    for (const l of srcLimits) {
      insLimit.run(
        d.targetProjectId ?? null,
        clonedSetId,
        l.material_category,
        l.standard_edition_id,
        l.comparison_mode,
        l.allowed_values_json,
        l.name,
        l.test_type_code,
        l.parameter_key,
        l.min_value,
        l.max_value,
        l.units,
        l.standard_reference,
        l.notes,
        actor.id
      )
    }

    const srcEnv = db
      .prepare('SELECT * FROM specification_grading_envelopes WHERE specification_set_id = ?')
      .all(src.id) as unknown as EnvelopeRow[]
    const insEnv = db.prepare(
      `INSERT INTO specification_grading_envelopes
       (specification_set_id, test_type_code, sieve_size_mm, min_passing_pct, max_passing_pct, notes)
       VALUES (?, ?, ?, ?, ?, ?)`
    )
    for (const e of srcEnv) {
      insEnv.run(clonedSetId, e.test_type_code, e.sieve_size_mm, e.min_passing_pct, e.max_passing_pct, e.notes)
    }

    if (d.targetProjectId != null) projectTouch(db, d.targetProjectId)
    audit(db, {
      userId: actor.id,
      username: actor.username,
      action: 'SPEC_SET_CLONED',
      entityType: 'specification_sets',
      entityId: clonedSetId,
      projectId: d.targetProjectId ?? undefined,
      newValue: { sourceSetId: src.id, targetProjectId: d.targetProjectId ?? null, name: targetName }
    })

    return clonedSetId
  })

  const row = db
    .prepare(
      `SELECT ss.*, u.full_name AS created_by_name
       FROM specification_sets ss LEFT JOIN users u ON u.id = ss.created_by WHERE ss.id = ?`
    )
    .get(newId) as unknown as SpecSetRow
  return hydrateSpecSets(db, [row])[0]
}

export function upsertGradingEnvelopePoint(
  db: Db,
  actor: SessionUser,
  input: z.input<typeof gradingEnvelopeUpsertSchema>
): GradingEnvelopePointRecord {
  const d = gradingEnvelopeUpsertSchema.parse(input)
  const id = transaction(db, () => {
    const setRow = db.prepare('SELECT id, project_id FROM specification_sets WHERE id = ?').get(d.specificationSetId) as
      | { id: number; project_id: number | null }
      | undefined
    if (!setRow) throw new AppError('NOT_FOUND', 'Specification set not found')
    assertCanWriteSpecs(db, actor, setRow.project_id)

    db.prepare(
      `INSERT INTO specification_grading_envelopes
       (specification_set_id, test_type_code, sieve_size_mm, min_passing_pct, max_passing_pct, notes)
       VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT(specification_set_id, test_type_code, sieve_size_mm) DO UPDATE SET
         min_passing_pct = excluded.min_passing_pct,
         max_passing_pct = excluded.max_passing_pct,
         notes = excluded.notes`
    ).run(
      d.specificationSetId,
      d.testTypeCode,
      d.sieveSizeMm,
      d.minPassingPct ?? null,
      d.maxPassingPct ?? null,
      d.notes
    )

    const saved = db
      .prepare(
        `SELECT id FROM specification_grading_envelopes
         WHERE specification_set_id = ? AND test_type_code = ? AND sieve_size_mm = ?`
      )
      .get(d.specificationSetId, d.testTypeCode, d.sieveSizeMm) as { id: number }

    if (setRow.project_id != null) projectTouch(db, setRow.project_id)
    audit(db, {
      userId: actor.id,
      username: actor.username,
      action: 'SPEC_GRADING_ENVELOPE_SAVED',
      entityType: 'specification_grading_envelopes',
      entityId: saved.id,
      projectId: setRow.project_id ?? undefined,
      newValue: d
    })
    return saved.id
  })

  return toEnvelope(db.prepare('SELECT * FROM specification_grading_envelopes WHERE id = ?').get(id) as unknown as EnvelopeRow)
}

export function deleteGradingEnvelopePoint(
  db: Db,
  actor: SessionUser,
  input: z.input<typeof gradingEnvelopeDeleteSchema>
): void {
  const { id } = gradingEnvelopeDeleteSchema.parse(input)
  transaction(db, () => {
    const row = db
      .prepare(
        `SELECT sge.id, ss.project_id, sge.sieve_size_mm, sge.test_type_code
         FROM specification_grading_envelopes sge
         JOIN specification_sets ss ON ss.id = sge.specification_set_id
         WHERE sge.id = ?`
      )
      .get(id) as { id: number; project_id: number | null; sieve_size_mm: number; test_type_code: string } | undefined
    if (!row) throw new AppError('NOT_FOUND', 'Grading envelope point not found')
    assertCanWriteSpecs(db, actor, row.project_id)

    db.prepare('DELETE FROM specification_grading_envelopes WHERE id = ?').run(id)
    if (row.project_id != null) projectTouch(db, row.project_id)
    audit(db, {
      userId: actor.id,
      username: actor.username,
      action: 'SPEC_GRADING_ENVELOPE_DELETED',
      entityType: 'specification_grading_envelopes',
      entityId: id,
      projectId: row.project_id ?? undefined,
      previousValue: { testTypeCode: row.test_type_code, sieveSizeMm: row.sieve_size_mm }
    })
  })
}

/* ----------------------------- Assessments & Reviews ----------------------------- */

interface AssessmentRow {
  id: number
  project_id: number
  scope: 'MATERIAL' | 'PROJECT_WIDE'
  material_category: string
  specification_set_id: number | null
  specification_set_name: string | null
  title: string
  status: AssessmentStatus
  observations: string
  findings: string
  recommendations: string
  limitations: string
  unsuitable_materials_note: string
  source_snapshot_json: string
  calculation_versions_json: string
  prepared_by_name: string | null
  reviewed_by_name: string | null
  approved_by_name: string | null
  created_at: string
  updated_at: string
  submitted_at: string | null
  reviewed_at: string | null
  approved_at: string | null
}

interface ReviewRow {
  id: number
  assessment_id: number
  project_id: number
  action: AssessmentAction
  from_status: string
  to_status: string
  comments: string
  acted_by_name: string | null
  acted_at: string
}

const ASSESSMENT_SELECT = `
SELECT ea.*,
       ss.name AS specification_set_name,
       up.full_name AS prepared_by_name,
       ur.full_name AS reviewed_by_name,
       ua.full_name AS approved_by_name
FROM engineering_assessments ea
LEFT JOIN specification_sets ss ON ss.id = ea.specification_set_id
LEFT JOIN users up ON up.id = ea.prepared_by
LEFT JOIN users ur ON ur.id = ea.reviewed_by
LEFT JOIN users ua ON ua.id = ea.approved_by`

function parseJsonObject<T>(raw: string, fallback: T): T {
  try {
    const parsed = JSON.parse(raw || '{}')
    return parsed && typeof parsed === 'object' ? (parsed as T) : fallback
  } catch {
    return fallback
  }
}

const toAssessment = (r: AssessmentRow, reviews?: EngineeringAssessmentReviewRecord[]): EngineeringAssessmentRecord => ({
  id: r.id,
  projectId: r.project_id,
  scope: r.scope,
  materialCategory: r.material_category,
  specificationSetId: r.specification_set_id,
  specificationSetName: r.specification_set_name,
  title: r.title,
  status: r.status,
  observations: r.observations,
  findings: r.findings,
  recommendations: r.recommendations,
  limitations: r.limitations,
  unsuitableMaterialsNote: r.unsuitable_materials_note,
  sourceSnapshot: parseJsonObject<Record<string, unknown>>(r.source_snapshot_json, {}),
  calculationVersions: parseJsonObject<Record<string, string>>(r.calculation_versions_json, {}),
  preparedByName: r.prepared_by_name,
  reviewedByName: r.reviewed_by_name,
  approvedByName: r.approved_by_name,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
  submittedAt: r.submitted_at,
  reviewedAt: r.reviewed_at,
  approvedAt: r.approved_at,
  reviews
})

export function listAssessments(
  db: Db,
  user: SessionUser,
  input: z.input<typeof assessmentListSchema>
): EngineeringAssessmentRecord[] {
  const { projectId, materialCategory } = assessmentListSchema.parse(input)
  assertReadProject(db, user, projectId)
  const where = ['ea.project_id = ?']
  const params: (string | number)[] = [projectId]
  if (materialCategory) {
    where.push('ea.material_category = ?')
    params.push(materialCategory)
  }
  const rows = db
    .prepare(`${ASSESSMENT_SELECT} WHERE ${where.join(' AND ')} ORDER BY ea.updated_at DESC, ea.id DESC`)
    .all(...params) as unknown as AssessmentRow[]
  return rows.map((r) => toAssessment(r))
}

export function getAssessment(
  db: Db,
  user: SessionUser,
  input: z.input<typeof assessmentGetSchema>
): EngineeringAssessmentRecord {
  const { id } = assessmentGetSchema.parse(input)
  const row = db.prepare(`${ASSESSMENT_SELECT} WHERE ea.id = ?`).get(id) as unknown as AssessmentRow | undefined
  if (!row) throw new AppError('NOT_FOUND', 'Engineering assessment not found')
  assertReadProject(db, user, row.project_id)

  const reviews = (
    db
      .prepare(
        `SELECT ear.*, u.full_name AS acted_by_name
         FROM engineering_assessment_reviews ear
         LEFT JOIN users u ON u.id = ear.acted_by
         WHERE ear.assessment_id = ?
         ORDER BY ear.id ASC`
      )
      .all(id) as unknown as ReviewRow[]
  ).map((rv) => ({
    id: rv.id,
    assessmentId: rv.assessment_id,
    projectId: rv.project_id,
    action: rv.action,
    fromStatus: rv.from_status,
    toStatus: rv.to_status,
    comments: rv.comments,
    actedByName: rv.acted_by_name,
    actedAt: rv.acted_at
  }))

  return toAssessment(row, reviews)
}

export function saveAssessment(
  db: Db,
  actor: SessionUser,
  input: z.input<typeof assessmentSaveSchema>
): EngineeringAssessmentRecord {
  const d = assessmentSaveSchema.parse(input)
  const savedId = transaction(db, () => {
    assertWriteProject(db, actor, d.projectId, 'results.review')

    if (d.specificationSetId != null) {
      const ss = db.prepare('SELECT id, project_id FROM specification_sets WHERE id = ?').get(d.specificationSetId) as
        | { id: number; project_id: number | null }
        | undefined
      if (!ss) throw new AppError('NOT_FOUND', 'Specification set not found')
      if (ss.project_id != null && ss.project_id !== d.projectId) {
        throw new AppError('FORBIDDEN', 'Specification set belongs to another project')
      }
    }

    if (d.id != null) {
      const cur = db
        .prepare('SELECT id, project_id, status, title FROM engineering_assessments WHERE id = ?')
        .get(d.id) as { id: number; project_id: number; status: AssessmentStatus; title: string } | undefined
      if (!cur) throw new AppError('NOT_FOUND', 'Engineering assessment not found')
      if (cur.project_id !== d.projectId) throw new AppError('VALIDATION', 'Assessment does not belong to this project')
      if (cur.status !== 'DRAFT' && cur.status !== 'REVISION_REQUESTED') {
        throw new AppError('CONFLICT', `Cannot edit assessment while status is ${cur.status}; request revision or reopen first.`)
      }

      db.prepare(
        `UPDATE engineering_assessments
         SET scope = ?, material_category = ?, specification_set_id = ?, title = ?,
             observations = ?, findings = ?, recommendations = ?, limitations = ?, unsuitable_materials_note = ?,
             source_snapshot_json = ?, calculation_versions_json = ?,
             updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')
         WHERE id = ?`
      ).run(
        d.scope,
        d.materialCategory,
        d.specificationSetId ?? null,
        d.title,
        d.observations,
        d.findings,
        d.recommendations,
        d.limitations,
        d.unsuitableMaterialsNote,
        JSON.stringify(d.sourceSnapshot ?? {}),
        JSON.stringify(d.calculationVersions ?? {}),
        d.id
      )

      db.prepare(
        `INSERT INTO engineering_assessment_reviews
         (assessment_id, project_id, action, from_status, to_status, comments, acted_by)
         VALUES (?, ?, 'UPDATED', ?, ?, '', ?)`
      ).run(d.id, d.projectId, cur.status, cur.status, actor.id)

      syncWorkflowOnInterpretationSavedInTx(db, actor, d.projectId)
      projectTouch(db, d.projectId)
      audit(db, {
        userId: actor.id,
        username: actor.username,
        action: 'ENGINEERING_ASSESSMENT_UPDATED',
        entityType: 'engineering_assessments',
        entityId: d.id,
        projectId: d.projectId,
        previousValue: { title: cur.title, status: cur.status },
        newValue: { title: d.title, scope: d.scope, materialCategory: d.materialCategory }
      })
      return d.id
    }

    const res = db
      .prepare(
        `INSERT INTO engineering_assessments
         (project_id, scope, material_category, specification_set_id, title, status,
          observations, findings, recommendations, limitations, unsuitable_materials_note,
          source_snapshot_json, calculation_versions_json, prepared_by)
         VALUES (?, ?, ?, ?, ?, 'DRAFT', ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        d.projectId,
        d.scope,
        d.materialCategory,
        d.specificationSetId ?? null,
        d.title,
        d.observations,
        d.findings,
        d.recommendations,
        d.limitations,
        d.unsuitableMaterialsNote,
        JSON.stringify(d.sourceSnapshot ?? {}),
        JSON.stringify(d.calculationVersions ?? {}),
        actor.id
      )
    const aid = Number(res.lastInsertRowid)
    db.prepare(
      `INSERT INTO engineering_assessment_reviews
       (assessment_id, project_id, action, from_status, to_status, comments, acted_by)
       VALUES (?, ?, 'CREATED', 'NEW', 'DRAFT', '', ?)`
    ).run(aid, d.projectId, actor.id)

    syncWorkflowOnInterpretationSavedInTx(db, actor, d.projectId)
    projectTouch(db, d.projectId)
    audit(db, {
      userId: actor.id,
      username: actor.username,
      action: 'ENGINEERING_ASSESSMENT_CREATED',
      entityType: 'engineering_assessments',
      entityId: aid,
      projectId: d.projectId,
      newValue: { title: d.title, scope: d.scope, materialCategory: d.materialCategory }
    })
    return aid
  })

  return getAssessment(db, actor, { id: savedId })
}

export function transitionAssessment(
  db: Db,
  actor: SessionUser,
  input: z.input<typeof assessmentTransitionSchema>
): EngineeringAssessmentRecord {
  const d = assessmentTransitionSchema.parse(input)
  transaction(db, () => {
    const cur = db
      .prepare('SELECT id, project_id, status, title FROM engineering_assessments WHERE id = ?')
      .get(d.id) as { id: number; project_id: number; status: AssessmentStatus; title: string } | undefined
    if (!cur) throw new AppError('NOT_FOUND', 'Engineering assessment not found')

    let nextStatus: AssessmentStatus = cur.status
    if (d.action === 'SUBMITTED') {
      assertWriteProject(db, actor, cur.project_id, 'results.review')
      if (cur.status !== 'DRAFT' && cur.status !== 'REVISION_REQUESTED') {
        throw new AppError('CONFLICT', `Cannot submit assessment from status ${cur.status}`)
      }
      nextStatus = 'UNDER_REVIEW'
      db.prepare(
        `UPDATE engineering_assessments
         SET status = ?, submitted_at = strftime('%Y-%m-%dT%H:%M:%fZ','now'),
             updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')
         WHERE id = ?`
      ).run(nextStatus, cur.id)
    } else if (d.action === 'REVIEW_STARTED') {
      assertWriteProject(db, actor, cur.project_id, 'results.review')
      if (cur.status !== 'UNDER_REVIEW') {
        throw new AppError('CONFLICT', `Assessment must be UNDER_REVIEW to log review start (current: ${cur.status})`)
      }
      nextStatus = 'UNDER_REVIEW'
      db.prepare(
        `UPDATE engineering_assessments
         SET reviewed_by = ?, reviewed_at = strftime('%Y-%m-%dT%H:%M:%fZ','now'),
             updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')
         WHERE id = ?`
      ).run(actor.id, cur.id)
    } else if (d.action === 'REVISION_REQUESTED') {
      assertWriteProject(db, actor, cur.project_id, 'results.review')
      if (cur.status !== 'UNDER_REVIEW') {
        throw new AppError('CONFLICT', `Can only request revision when status is UNDER_REVIEW (current: ${cur.status})`)
      }
      nextStatus = 'REVISION_REQUESTED'
      db.prepare(
        `UPDATE engineering_assessments
         SET status = ?, reviewed_by = ?, reviewed_at = strftime('%Y-%m-%dT%H:%M:%fZ','now'),
             updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')
         WHERE id = ?`
      ).run(nextStatus, actor.id, cur.id)
    } else if (d.action === 'APPROVED') {
      assertWriteProject(db, actor, cur.project_id, 'results.approve')
      if (cur.status !== 'UNDER_REVIEW') {
        throw new AppError('CONFLICT', `Assessment must be UNDER_REVIEW before final approval (current: ${cur.status})`)
      }
      nextStatus = 'APPROVED'
      db.prepare(
        `UPDATE engineering_assessments
         SET status = ?,
             reviewed_by = COALESCE(reviewed_by, ?),
             reviewed_at = COALESCE(reviewed_at, strftime('%Y-%m-%dT%H:%M:%fZ','now')),
             approved_by = ?,
             approved_at = strftime('%Y-%m-%dT%H:%M:%fZ','now'),
             updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')
         WHERE id = ?`
      ).run(nextStatus, actor.id, actor.id, cur.id)
    } else if (d.action === 'REOPENED') {
      assertWriteProject(db, actor, cur.project_id, 'results.approve')
      if (cur.status !== 'APPROVED') {
        throw new AppError('CONFLICT', `Only APPROVED assessments can be reopened (current: ${cur.status})`)
      }
      nextStatus = 'DRAFT'
      db.prepare(
        `UPDATE engineering_assessments
         SET status = ?, approved_by = NULL, approved_at = NULL,
             updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')
         WHERE id = ?`
      ).run(nextStatus, cur.id)
    }

    db.prepare(
      `INSERT INTO engineering_assessment_reviews
       (assessment_id, project_id, action, from_status, to_status, comments, acted_by)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    ).run(cur.id, cur.project_id, d.action, cur.status, nextStatus, d.comments, actor.id)

    projectTouch(db, cur.project_id)
    audit(db, {
      userId: actor.id,
      username: actor.username,
      action: `ENGINEERING_ASSESSMENT_${d.action}`,
      entityType: 'engineering_assessments',
      entityId: cur.id,
      projectId: cur.project_id,
      previousValue: { status: cur.status },
      newValue: { status: nextStatus },
      reason: d.comments || undefined
    })
  })

  return getAssessment(db, actor, { id: d.id })
}

/* ----------------------------- Workspace Aggregation ----------------------------- */

export function getEngineeringAnalysisWorkspace(
  db: Db,
  user: SessionUser,
  input: z.input<typeof analysisWorkspaceQuerySchema>
): EngineeringAnalysisWorkspaceData {
  const q = analysisWorkspaceQuerySchema.parse(input)
  assertReadProject(db, user, q.projectId)

  const projectRow = db
    .prepare('SELECT id, reference, name, project_type FROM projects WHERE id = ?')
    .get(q.projectId) as { id: number; reference: string; name: string; project_type: string } | undefined
  if (!projectRow) throw new AppError('NOT_FOUND', 'Project not found')

  const isApproved = (s: string) => s === 'APPROVED' || s === 'RELEASED'

  const labRows = db
    .prepare(
      `SELECT lt.id, lt.sample_id, lt.test_type_code, tt.name AS test_type_name,
              lt.test_reference, lt.test_date, lt.status,
              s.reference AS sample_reference, s.sample_type, s.depth_from_m, s.depth_to_m,
              s.location_id, l.name AS location_name, s.borehole_id, b.reference AS borehole_reference,
              st.code AS standard_code, se.edition_year, se.test_method,
              tr.run_no, tr.calculation_version, tr.results_json, tm.raw_json
       FROM laboratory_tests lt
       JOIN test_types tt ON tt.code = lt.test_type_code
       JOIN samples s ON s.id = lt.sample_id
       LEFT JOIN locations l ON l.id = s.location_id
       LEFT JOIN boreholes b ON b.id = s.borehole_id
       JOIN standard_editions se ON se.id = lt.standard_edition_id
       JOIN standards st ON st.id = se.standard_id
       LEFT JOIN test_results tr ON tr.lab_test_id = lt.id AND tr.is_current = 1
       LEFT JOIN test_measurements tm ON tm.id = tr.measurement_id
       WHERE lt.project_id = ?
       ORDER BY l.name NULLS LAST, s.reference, lt.test_reference`
    )
    .all(q.projectId) as unknown as {
    id: number
    sample_id: number
    test_type_code: string
    test_type_name: string
    test_reference: string
    test_date: string | null
    status: TestWorkflowStatus
    sample_reference: string
    sample_type: string
    depth_from_m: number | null
    depth_to_m: number | null
    location_id: number | null
    location_name: string | null
    borehole_id: number | null
    borehole_reference: string | null
    standard_code: string
    edition_year: string
    test_method: string
    run_no: number | null
    calculation_version: string | null
    results_json: string | null
    raw_json: string | null
  }[]

  const fieldRows = db
    .prepare(
      `SELECT ft.id, ft.test_type_code, tt.name AS test_type_name,
              ft.test_reference, ft.test_date, ft.status,
              ft.location_id, l.name AS location_name, ft.borehole_id, b.reference AS borehole_reference,
              st.code AS standard_code, se.edition_year, se.test_method,
              ftr.run_no, ftr.calculation_version, ftr.results_json, ftm.raw_json
       FROM field_tests ft
       JOIN test_types tt ON tt.code = ft.test_type_code
       JOIN locations l ON l.id = ft.location_id
       LEFT JOIN boreholes b ON b.id = ft.borehole_id
       JOIN standard_editions se ON se.id = ft.standard_edition_id
       JOIN standards st ON st.id = se.standard_id
       LEFT JOIN field_test_results ftr ON ftr.field_test_id = ft.id AND ftr.is_current = 1
       LEFT JOIN field_test_measurements ftm ON ftm.id = ftr.measurement_id
       WHERE ft.project_id = ?
       ORDER BY l.name, ft.test_reference`
    )
    .all(q.projectId) as unknown as {
    id: number
    test_type_code: string
    test_type_name: string
    test_reference: string
    test_date: string | null
    status: TestWorkflowStatus
    location_id: number
    location_name: string
    borehole_id: number | null
    borehole_reference: string | null
    standard_code: string
    edition_year: string
    test_method: string
    run_no: number | null
    calculation_version: string | null
    results_json: string | null
    raw_json: string | null
  }[]

  const approvedLabTests = labRows.filter((r) => isApproved(r.status)).length
  const approvedFieldTests = fieldRows.filter((r) => isApproved(r.status)).length

  const loadedAll: LoadedProjectTest[] = [
    ...labRows.map((r) => ({
      source: {
        testCategory: 'LAB' as const,
        testId: r.id,
        testReference: r.test_reference,
        testTypeCode: r.test_type_code,
        testTypeName: r.test_type_name,
        testStatus: r.status,
        hasCurrentResult: r.results_json != null,
        sampleId: r.sample_id,
        sampleReference: r.sample_reference,
        sampleType: r.sample_type,
        locationId: r.location_id,
        locationName: r.location_name,
        boreholeId: r.borehole_id,
        boreholeReference: r.borehole_reference,
        depthFromM: r.depth_from_m,
        depthToM: r.depth_to_m,
        standardCode: r.standard_code,
        editionYear: r.edition_year,
        testMethod: r.test_method,
        resultRunNo: r.run_no,
        calculationVersion: r.calculation_version,
        testDate: r.test_date
      },
      rawInput: r.raw_json ? parseJsonObject<Record<string, unknown>>(r.raw_json, {}) : null,
      results: r.results_json ? parseJsonObject<Record<string, unknown>>(r.results_json, {}) : null
    })),
    ...fieldRows.map((r) => ({
      source: {
        testCategory: 'FIELD' as const,
        testId: r.id,
        testReference: r.test_reference,
        testTypeCode: r.test_type_code,
        testTypeName: r.test_type_name,
        testStatus: r.status,
        hasCurrentResult: r.results_json != null,
        sampleId: null,
        sampleReference: null,
        sampleType: null,
        locationId: r.location_id,
        locationName: r.location_name,
        boreholeId: r.borehole_id,
        boreholeReference: r.borehole_reference,
        depthFromM: null,
        depthToM: null,
        standardCode: r.standard_code,
        editionYear: r.edition_year,
        testMethod: r.test_method,
        resultRunNo: r.run_no,
        calculationVersion: r.calculation_version,
        testDate: r.test_date
      },
      rawInput: r.raw_json ? parseJsonObject<Record<string, unknown>>(r.raw_json, {}) : null,
      results: r.results_json ? parseJsonObject<Record<string, unknown>>(r.results_json, {}) : null
    }))
  ]

  const filteredTests = loadedAll.filter((t) => {
    if (q.approvedOnly && !isApproved(t.source.testStatus)) return false
    if (q.locationId != null && t.source.locationId !== q.locationId) return false
    if (q.sampleId != null && t.source.sampleId !== q.sampleId) return false
    return true
  })

  // Grouping: Locations & Samples
  const sampleMap = new Map<number, ProjectSampleGroup>()
  const locationMap = new Map<string, ProjectLocationGroup>()
  const locBoreholes = new Map<string, Set<string>>()
  const locSamples = new Map<string, Set<number>>()

  for (const t of filteredTests) {
    const src = t.source
    if (src.sampleId != null && src.sampleReference) {
      let sg = sampleMap.get(src.sampleId)
      if (!sg) {
        sg = {
          sampleId: src.sampleId,
          sampleReference: src.sampleReference,
          sampleType: src.sampleType || 'OTHER',
          locationId: src.locationId,
          locationName: src.locationName,
          boreholeId: src.boreholeId,
          boreholeReference: src.boreholeReference,
          depthFromM: src.depthFromM,
          depthToM: src.depthToM,
          tests: []
        }
        sampleMap.set(src.sampleId, sg)
      }
      sg.tests.push(src)
    }

    const locKey = src.locationId != null ? String(src.locationId) : '__UNASSIGNED__'
    let lg = locationMap.get(locKey)
    if (!lg) {
      lg = {
        locationId: src.locationId,
        locationName: src.locationName || 'Unassigned Location',
        boreholeReferences: [],
        sampleCount: 0,
        testCount: 0,
        tests: []
      }
      locationMap.set(locKey, lg)
      locBoreholes.set(locKey, new Set())
      locSamples.set(locKey, new Set())
    }
    lg.tests.push(src)
    lg.testCount++
    if (src.boreholeReference) locBoreholes.get(locKey)!.add(src.boreholeReference)
    if (src.sampleId != null) locSamples.get(locKey)!.add(src.sampleId)
  }

  for (const [locKey, lg] of locationMap.entries()) {
    lg.boreholeReferences = [...locBoreholes.get(locKey)!].sort()
    lg.sampleCount = locSamples.get(locKey)!.size
  }

  const samples = [...sampleMap.values()].sort((a, b) => a.sampleReference.localeCompare(b.sampleReference))
  const locations = [...locationMap.values()].sort((a, b) => a.locationName.localeCompare(b.locationName))

  // Load specification sets + standalone limits
  const availableSpecificationSets = listSpecSets(db, user, { projectId: q.projectId })
  const selectedSet =
    q.specificationSetId != null
      ? availableSpecificationSets.find((s) => s.id === q.specificationSetId) ?? null
      : null

  const allSpecLimits = listSpecLimits(db, user, { projectId: q.projectId })
  const activeLimits = selectedSet ? selectedSet.limits : allSpecLimits
  const activeEnvelopes = selectedSet ? selectedSet.gradingEnvelopes : []

  const stdInfo = listAllStandards(db)
  const coreVer = stdInfo.calculationVersions.find((v) => v.moduleCode === 'engineering-analysis-core')?.version ?? '1.0.0'

  const sampleContextRows = (
    db
      .prepare(
        `SELECT s.id, s.reference, s.sample_type, s.description,
                s.location_id, l.name AS location_name,
                s.borehole_id, b.reference AS borehole_reference,
                s.depth_from_m, s.depth_to_m
         FROM samples s
         LEFT JOIN locations l ON l.id = s.location_id
         LEFT JOIN boreholes b ON b.id = s.borehole_id
         WHERE s.project_id = ?
         ORDER BY s.reference`
      )
      .all(q.projectId) as unknown as {
      id: number
      reference: string
      sample_type: string
      description: string
      location_id: number | null
      location_name: string | null
      borehole_id: number | null
      borehole_reference: string | null
      depth_from_m: number | null
      depth_to_m: number | null
    }[]
  )
    .filter((r) => (q.locationId == null || r.location_id === q.locationId) && (q.sampleId == null || r.id === q.sampleId))
    .map<LoadedSampleContext>((r) => ({
      id: r.id,
      reference: r.reference,
      sampleType: r.sample_type,
      description: r.description,
      locationId: r.location_id,
      locationName: r.location_name,
      boreholeId: r.borehole_id,
      boreholeReference: r.borehole_reference,
      depthFromM: r.depth_from_m,
      depthToM: r.depth_to_m
    }))

  const boreholeContextRows = (
    db
      .prepare(
        `SELECT b.id, b.reference, b.location_id, l.name AS location_name,
                b.depth_m, b.drilling_method, b.ground_level_m, b.groundwater_depth_m, b.notes
         FROM boreholes b
         JOIN locations l ON l.id = b.location_id
         WHERE b.project_id = ?
         ORDER BY l.name, b.reference`
      )
      .all(q.projectId) as unknown as {
      id: number
      reference: string
      location_id: number
      location_name: string
      depth_m: number
      drilling_method: string
      ground_level_m: number | null
      groundwater_depth_m: number | null
      notes: string
    }[]
  )
    .filter((r) => q.locationId == null || r.location_id === q.locationId)
    .map<LoadedBoreholeContext>((r) => ({
      id: r.id,
      reference: r.reference,
      locationId: r.location_id,
      locationName: r.location_name,
      depthM: r.depth_m,
      drillingMethod: r.drilling_method,
      groundLevelM: r.ground_level_m,
      groundwaterDepthM: r.groundwater_depth_m,
      notes: r.notes
    }))

  const categoriesAll = runAllCategoryAnalyzers((meta) => ({
    projectId: q.projectId,
    meta,
    tests: filteredTests,
    samples: sampleContextRows,
    boreholes: boreholeContextRows,
    limits: activeLimits,
    gradingEnvelopes: activeEnvelopes,
    selectedSpecificationSetId: selectedSet?.id ?? null,
    selectedSpecificationSetName: selectedSet?.name ?? null,
    engineVersion: coreVer
  }))

  const categories = q.materialCategory
    ? categoriesAll.filter((c) => c.category === q.materialCategory)
    : categoriesAll

  // Deduplicate cross-category flags while preserving material flags
  const flagMap = new Map<string, DataQualityFlag>()
  for (const c of categories) {
    for (const f of c.flags) flagMap.set(f.id, f)
  }

  const assessments = listAssessments(db, user, { projectId: q.projectId })

  const projectAssessment = buildProjectWideAssessment({
    categories: categoriesAll,
    samples: sampleContextRows,
    boreholes: boreholeContextRows,
    tests: filteredTests,
    assessments
  })

  return {
    projectId: projectRow.id,
    projectReference: projectRow.reference,
    projectName: projectRow.name,
    projectType: projectRow.project_type,
    approvedOnly: q.approvedOnly,
    selectedSpecificationSetId: selectedSet?.id ?? null,
    filters: {
      locationId: q.locationId ?? null,
      sampleId: q.sampleId ?? null,
      materialCategory: (q.materialCategory as AnalysisMaterialCategory | null) ?? null
    },
    availableSpecificationSets,
    counts: {
      totalLabTests: labRows.length,
      approvedLabTests,
      unapprovedLabTests: labRows.length - approvedLabTests,
      totalFieldTests: fieldRows.length,
      approvedFieldTests,
      unapprovedFieldTests: fieldRows.length - approvedFieldTests,
      totalSamples: samples.length,
      totalLocations: locations.length
    },
    locations,
    samples,
    categories,
    allFlags: [...flagMap.values()],
    assessments,
    calculationVersions: stdInfo.calculationVersions,
    projectAssessment
  }
}

export function getEngineeringAnalysisReportData(
  db: Db,
  user: SessionUser,
  input: z.input<typeof analysisReportPayloadSchema>
): EngineeringAnalysisReportPayload {
  const q = analysisReportPayloadSchema.parse(input)
  const ws = getEngineeringAnalysisWorkspace(db, user, {
    projectId: q.projectId,
    approvedOnly: q.approvedOnly,
    specificationSetId: q.specificationSetId ?? null
  })

  const selectedSet =
    ws.selectedSpecificationSetId != null
      ? ws.availableSpecificationSets.find((s) => s.id === ws.selectedSpecificationSetId) ?? null
      : null

  let selectedAssessment: EngineeringAssessmentRecord | null = null
  if (q.assessmentId != null) {
    selectedAssessment = getAssessment(db, user, { id: q.assessmentId })
    if (selectedAssessment.projectId !== q.projectId) {
      throw new AppError('VALIDATION', 'Selected assessment does not belong to this project')
    }
  } else {
    const preferred =
      ws.assessments.find((a) => a.scope === 'PROJECT_WIDE' && a.status === 'APPROVED') ??
      ws.assessments.find((a) => a.status === 'APPROVED') ??
      ws.assessments.find((a) => a.scope === 'PROJECT_WIDE') ??
      ws.assessments[0]
    if (preferred) selectedAssessment = getAssessment(db, user, { id: preferred.id })
  }

  return {
    generatedAt: new Date().toISOString(),
    projectId: ws.projectId,
    projectReference: ws.projectReference,
    projectName: ws.projectName,
    projectType: ws.projectType,
    approvedOnly: ws.approvedOnly,
    selectedSpecificationSetName: selectedSet?.name ?? null,
    calculationVersions: ws.calculationVersions,
    materialSummaries: ws.categories,
    projectAssessment: ws.projectAssessment,
    selectedAssessment,
    nonCertificationDisclaimer: ws.projectAssessment.nonCertificationDisclaimer
  }
}

export { ANALYSIS_MATERIAL_CATALOG }
