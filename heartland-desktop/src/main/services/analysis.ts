import type { Db } from '../db/database'
import { transaction } from '../db/database'
import type {
  CalculationVersionRecord,
  InterpretationRecord,
  ProjectAnalysisSummary,
  SampleUscsClassification,
  SpecEvaluationRow,
  SpecificationLimitRecord
} from '@shared/analysis'
import { SPEC_PARAMETER_CATALOG } from '@shared/analysis'
import type { AtterbergResult, SieveResult, StandardEditionRecord, TestWorkflowStatus } from '@shared/lab'
import type { DcpPointResult, DcpRawInput, DcpResult } from '@shared/field'
import {
  createStandardEditionSchema,
  saveInterpretationSchema,
  specLimitCreateSchema,
  specLimitDeleteSchema,
  specLimitListSchema,
  verifyStandardEditionSchema
} from '@shared/schemas-analysis'
import type { SessionUser } from '@shared/types'
import type { z } from 'zod'
import { AppError } from './errors'
import { assertReadProject, assertWriteProject, mapDbError, projectTouch } from './access'
import { audit } from './audit'
import { requirePermission, hasPermission } from './permissions'
import { classifyUscs } from '../engineering/analysis/uscs'
import { evaluateSpecLimit, extractParameterValue } from '../engineering/analysis/specs'
import { syncWorkflowOnInterpretationSavedInTx } from './workflow'

export function listAllStandards(db: Db): {
  editions: StandardEditionRecord[]
  calculationVersions: CalculationVersionRecord[]
} {
  const edRows = db
    .prepare(
      `SELECT se.*, s.code AS standard_code, s.body, s.title AS standard_title
       FROM standard_editions se
       JOIN standards s ON s.id = se.standard_id
       WHERE se.is_active = 1
       ORDER BY se.test_type_code, s.code, se.edition_year`
    )
    .all() as unknown as {
      id: number
      standard_id: number
      standard_code: string
      body: StandardEditionRecord['body']
      standard_title: string
      test_type_code: string
      edition_year: string
      test_method: string
      units_system: string
      verification_status: StandardEditionRecord['verificationStatus']
      reference_notes: string
      apparatus_notes?: string
      specimen_prep_notes?: string
    }[]

  const cvRows = db
    .prepare('SELECT id, module_code, version, description, verified_at FROM calculation_versions ORDER BY module_code')
    .all() as unknown as {
      id: number
      module_code: string
      version: string
      description: string
      verified_at: string
    }[]

  return {
    editions: edRows.map((r) => ({
      id: r.id,
      standardId: r.standard_id,
      standardCode: r.standard_code,
      body: r.body,
      standardTitle: r.standard_title,
      testTypeCode: r.test_type_code,
      editionYear: r.edition_year,
      testMethod: r.test_method,
      unitsSystem: r.units_system,
      verificationStatus: r.verification_status,
      referenceNotes: r.reference_notes,
      apparatusNotes: r.apparatus_notes ?? '',
      specimenPrepNotes: r.specimen_prep_notes ?? ''
    })),
    calculationVersions: cvRows.map((c) => ({
      id: c.id,
      moduleCode: c.module_code,
      version: c.version,
      description: c.description,
      verifiedAt: c.verified_at
    }))
  }
}

export function createStandardEdition(
  db: Db,
  actor: SessionUser,
  input: z.input<typeof createStandardEditionSchema>
): StandardEditionRecord {
  requirePermission(actor, 'standards.manage')
  const d = createStandardEditionSchema.parse(input)
  const edId = transaction(db, () => {
    if (!db.prepare('SELECT 1 FROM test_types WHERE code = ?').get(d.testTypeCode)) {
      throw new AppError('VALIDATION', 'Unknown test type code')
    }
    db.prepare('INSERT OR IGNORE INTO standards (code, body, title) VALUES (?, ?, ?)').run(
      d.standardCode,
      d.body,
      d.standardTitle
    )
    const std = db.prepare('SELECT id FROM standards WHERE code = ?').get(d.standardCode) as { id: number }
    let id: number
    try {
      id = Number(
        db
          .prepare(
            `INSERT INTO standard_editions
             (standard_id, test_type_code, edition_year, test_method, units_system, verification_status, reference_notes)
             VALUES (?, ?, ?, ?, ?, 'AWAITING_VERIFICATION', ?)`
          )
          .run(std.id, d.testTypeCode, d.editionYear, d.testMethod, d.unitsSystem, d.referenceNotes).lastInsertRowid
      )
    } catch (e) {
      return mapDbError(e, {
        'UNIQUE constraint failed: standard_editions': 'This standard edition and method already exists for the test type'
      })
    }
    audit(db, {
      userId: actor.id,
      username: actor.username,
      action: 'STANDARD_EDITION_CREATED',
      entityType: 'standard_editions',
      entityId: id,
      newValue: { ...d, verificationStatus: 'AWAITING_VERIFICATION' }
    })
    return id
  })
  return listAllStandards(db).editions.find((e) => e.id === edId)!
}

export function setStandardVerification(
  db: Db,
  actor: SessionUser,
  input: z.input<typeof verifyStandardEditionSchema>
): StandardEditionRecord {
  requirePermission(actor, 'standards.manage')
  const d = verifyStandardEditionSchema.parse(input)
  transaction(db, () => {
    const row = db
      .prepare('SELECT id, verification_status FROM standard_editions WHERE id = ?')
      .get(d.id) as { id: number; verification_status: string } | undefined
    if (!row) throw new AppError('NOT_FOUND', 'Standard edition not found')
    const next = d.verified ? 'VERIFIED' : 'AWAITING_VERIFICATION'
    db.prepare('UPDATE standard_editions SET verification_status = ? WHERE id = ?').run(next, d.id)
    audit(db, {
      userId: actor.id,
      username: actor.username,
      action: 'STANDARD_VERIFICATION_CHANGED',
      entityType: 'standard_editions',
      entityId: d.id,
      previousValue: { verificationStatus: row.verification_status },
      newValue: { verificationStatus: next },
      reason: d.reason
    })
  })
  return listAllStandards(db).editions.find((e) => e.id === d.id)!
}

interface SpecRow {
  id: number
  project_id: number | null
  specification_set_id: number | null
  material_category: string
  standard_edition_id: number | null
  comparison_mode: 'RANGE' | 'QUALITATIVE_ALLOWLIST'
  allowed_values_json: string
  name: string
  test_type_code: string
  test_type_name: string
  parameter_key: string
  min_value: number | null
  max_value: number | null
  units: string
  standard_reference: string
  notes: string
  created_by_name: string | null
  created_at: string
}

const SPEC_SELECT = `
SELECT sl.*, tt.name AS test_type_name, u.full_name AS created_by_name
FROM specification_limits sl
JOIN test_types tt ON tt.code = sl.test_type_code
LEFT JOIN users u ON u.id = sl.created_by`

export const toSpecRecord = (r: SpecRow): SpecificationLimitRecord => {
  const mode = r.comparison_mode === 'QUALITATIVE_ALLOWLIST' ? 'QUALITATIVE_ALLOWLIST' : 'RANGE'
  let allowedValues: string[] = []
  try {
    const parsed = JSON.parse(r.allowed_values_json || '[]')
    if (Array.isArray(parsed)) allowedValues = parsed.map((v) => String(v))
  } catch {
    allowedValues = []
  }
  return {
    id: r.id,
    projectId: r.project_id,
    specificationSetId: r.specification_set_id ?? null,
    materialCategory: r.material_category ?? '',
    standardEditionId: r.standard_edition_id ?? null,
    comparisonMode: mode,
    allowedValues,
    name: r.name,
    testTypeCode: r.test_type_code,
    testTypeName: r.test_type_name,
    parameterKey: r.parameter_key,
    minValue: mode === 'QUALITATIVE_ALLOWLIST' ? null : r.min_value,
    maxValue: mode === 'QUALITATIVE_ALLOWLIST' ? null : r.max_value,
    units: r.units,
    standardReference: r.standard_reference,
    notes: r.notes,
    createdByName: r.created_by_name,
    createdAt: r.created_at
  }
}

export function listSpecLimits(
  db: Db,
  user: SessionUser,
  input: z.input<typeof specLimitListSchema> = {}
): SpecificationLimitRecord[] {
  const { projectId } = specLimitListSchema.parse(input)
  if (projectId != null) {
    assertReadProject(db, user, projectId)
    return (
      db
        .prepare(`${SPEC_SELECT} WHERE sl.project_id IS NULL OR sl.project_id = ? ORDER BY sl.project_id NULLS FIRST, sl.test_type_code, sl.name`)
        .all(projectId) as unknown as SpecRow[]
    ).map(toSpecRecord)
  }
  return (
    db
      .prepare(`${SPEC_SELECT} WHERE sl.project_id IS NULL ORDER BY sl.test_type_code, sl.name`)
      .all() as unknown as SpecRow[]
  ).map(toSpecRecord)
}

export function createSpecLimit(
  db: Db,
  actor: SessionUser,
  input: z.input<typeof specLimitCreateSchema>
): SpecificationLimitRecord {
  const d = specLimitCreateSchema.parse(input)
  const catalog = SPEC_PARAMETER_CATALOG[d.testTypeCode]
  const paramDef = catalog?.find((p) => p.key === d.parameterKey)
  if (!paramDef) {
    throw new AppError('VALIDATION', 'Invalid test type or parameter key for specification limit')
  }

  const id = transaction(db, () => {
    if (d.projectId == null) {
      requirePermission(actor, 'standards.manage')
    } else {
      const p = assertReadProject(db, actor, d.projectId)
      if (p.status === 'ARCHIVED') throw new AppError('CONFLICT', 'This project is archived and read-only.')
      if (!hasPermission(actor, 'results.review') && !hasPermission(actor, 'standards.manage')) {
        throw new AppError('FORBIDDEN', 'You do not have permission to define project specifications')
      }
    }

    if (d.specificationSetId != null) {
      const setRow = db
        .prepare('SELECT id, project_id FROM specification_sets WHERE id = ?')
        .get(d.specificationSetId) as { id: number; project_id: number | null } | undefined
      if (!setRow) throw new AppError('NOT_FOUND', 'Specification set not found')
      if (setRow.project_id !== (d.projectId ?? null)) {
        throw new AppError('VALIDATION', 'Specification limit project scope must match specification set project scope')
      }
    }

    const isQual = d.comparisonMode === 'QUALITATIVE_ALLOWLIST'
    const storedMin = isQual ? 0 : d.minValue ?? null
    const storedMax = isQual ? 0 : d.maxValue ?? null

    const res = db
      .prepare(
        `INSERT INTO specification_limits
         (project_id, specification_set_id, material_category, standard_edition_id, comparison_mode, allowed_values_json,
          name, test_type_code, parameter_key, min_value, max_value, units, standard_reference, notes, created_by)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        d.projectId ?? null,
        d.specificationSetId ?? null,
        d.materialCategory ?? '',
        d.standardEditionId ?? null,
        d.comparisonMode,
        JSON.stringify(d.allowedValues ?? []),
        d.name,
        d.testTypeCode,
        d.parameterKey,
        storedMin,
        storedMax,
        d.units,
        d.standardReference,
        d.notes,
        actor.id
      )
    const sid = Number(res.lastInsertRowid)
    if (d.projectId != null) projectTouch(db, d.projectId)
    audit(db, {
      userId: actor.id,
      username: actor.username,
      action: 'SPEC_LIMIT_CREATED',
      entityType: 'specification_limits',
      entityId: sid,
      projectId: d.projectId ?? undefined,
      newValue: d
    })
    return sid
  })

  return toSpecRecord(db.prepare(`${SPEC_SELECT} WHERE sl.id = ?`).get(id) as unknown as SpecRow)
}

export function deleteSpecLimit(db: Db, actor: SessionUser, input: z.input<typeof specLimitDeleteSchema>): void {
  const { id } = specLimitDeleteSchema.parse(input)
  transaction(db, () => {
    const row = db.prepare('SELECT id, project_id, name FROM specification_limits WHERE id = ?').get(id) as
      | { id: number; project_id: number | null; name: string }
      | undefined
    if (!row) throw new AppError('NOT_FOUND', 'Specification limit not found')

    if (row.project_id == null) {
      requirePermission(actor, 'standards.manage')
    } else {
      const p = assertReadProject(db, actor, row.project_id)
      if (p.status === 'ARCHIVED') throw new AppError('CONFLICT', 'This project is archived and read-only.')
      if (!hasPermission(actor, 'results.review') && !hasPermission(actor, 'standards.manage')) {
        throw new AppError('FORBIDDEN', 'You do not have permission to delete project specifications')
      }
    }

    db.prepare('DELETE FROM specification_limits WHERE id = ?').run(id)
    if (row.project_id != null) projectTouch(db, row.project_id)
    audit(db, {
      userId: actor.id,
      username: actor.username,
      action: 'SPEC_LIMIT_DELETED',
      entityType: 'specification_limits',
      entityId: id,
      projectId: row.project_id ?? undefined,
      previousValue: { name: row.name }
    })
  })
}

function findSievePassing(rows: SieveResult['rows'], targetMm: number, tol: number): number | null {
  const hit = rows.find((r) => Math.abs(r.sieveSizeMm - targetMm) <= tol)
  return hit ? hit.pctPassing : null
}

export function getProjectAnalysis(
  db: Db,
  user: SessionUser,
  projectId: number,
  opts: { approvedOnly?: boolean } = {}
): ProjectAnalysisSummary {
  assertReadProject(db, user, projectId)
  const approvedOnly = !!opts.approvedOnly

  const allLabRows = db
    .prepare(
      `SELECT lt.id, lt.sample_id, s.reference AS sample_reference, lt.test_type_code, lt.test_reference, lt.status, tr.results_json
       FROM laboratory_tests lt
       JOIN samples s ON s.id = lt.sample_id
       JOIN test_results tr ON tr.lab_test_id = lt.id AND tr.is_current = 1
       WHERE lt.project_id = ?
       ORDER BY lt.updated_at DESC, lt.id DESC`
    )
    .all(projectId) as unknown as {
      id: number
      sample_id: number
      sample_reference: string
      test_type_code: string
      test_reference: string
      status: TestWorkflowStatus
      results_json: string
    }[]

  const isApproved = (s: string) => s === 'APPROVED' || s === 'RELEASED'
  const approvedLabCount = allLabRows.filter((r) => isApproved(r.status)).length
  const unapprovedLabCount = allLabRows.length - approvedLabCount
  const labRows = approvedOnly ? allLabRows.filter((r) => isApproved(r.status)) : allLabRows

  const bySample = new Map<
    number,
    {
      sampleReference: string
      sieve?: { ref: string; res: SieveResult }
      atterberg?: { ref: string; res: AtterbergResult }
    }
  >()

  for (const r of labRows) {
    if (r.test_type_code !== 'SIEVE_ANALYSIS' && r.test_type_code !== 'ATTERBERG_LIMITS') continue
    let entry = bySample.get(r.sample_id)
    if (!entry) {
      entry = { sampleReference: r.sample_reference }
      bySample.set(r.sample_id, entry)
    }
    if (r.test_type_code === 'SIEVE_ANALYSIS' && !entry.sieve) {
      entry.sieve = { ref: r.test_reference, res: JSON.parse(r.results_json) as SieveResult }
    }
    if (r.test_type_code === 'ATTERBERG_LIMITS' && !entry.atterberg) {
      entry.atterberg = { ref: r.test_reference, res: JSON.parse(r.results_json) as AtterbergResult }
    }
  }

  const uscsClassifications: SampleUscsClassification[] = []
  for (const [sampleId, entry] of bySample.entries()) {
    const p475 = entry.sieve ? findSievePassing(entry.sieve.res.rows, 4.75, 0.05) : null
    const p075 = entry.sieve ? findSievePassing(entry.sieve.res.rows, 0.075, 0.005) : null
    const cu = entry.sieve?.res.cu ?? null
    const cc = entry.sieve?.res.cc ?? null
    const ll = entry.atterberg?.res.liquidLimitPct ?? null
    const pi = entry.atterberg?.res.plasticityIndexPct ?? null
    const np = entry.atterberg ? entry.atterberg.res.nonPlastic : null

    const cls = classifyUscs({ pctPassing475: p475, pctPassing075: p075, cu, cc, ll, pi, nonPlastic: np })
    uscsClassifications.push({
      sampleId,
      sampleReference: entry.sampleReference,
      sieveTestRef: entry.sieve?.ref ?? null,
      atterbergTestRef: entry.atterberg?.ref ?? null,
      pctPassing475: p475,
      pctPassing075: p075,
      cu,
      cc,
      liquidLimitPct: ll,
      plasticityIndexPct: pi,
      nonPlastic: np,
      status: cls.status,
      symbol: cls.symbol,
      groupName: cls.groupName,
      notes: cls.notes
    })
  }
  uscsClassifications.sort((a, b) => a.sampleReference.localeCompare(b.sampleReference))

  // 2. Specification compliance across all current (or approved-only) lab & field tests in this project
  const specs = listSpecLimits(db, user, { projectId })
  const allFieldRows = db
    .prepare(
      `SELECT ft.id, ft.test_type_code, ft.test_reference, ft.status, ftr.results_json
       FROM field_tests ft
       JOIN field_test_results ftr ON ftr.field_test_id = ft.id AND ftr.is_current = 1
       WHERE ft.project_id = ?
       ORDER BY ft.updated_at DESC, ft.id DESC`
    )
    .all(projectId) as unknown as {
      id: number
      test_type_code: string
      test_reference: string
      status: string
      results_json: string
    }[]

  const approvedFieldCount = allFieldRows.filter((r) => isApproved(r.status)).length
  const unapprovedFieldCount = allFieldRows.length - approvedFieldCount
  const fieldRows = approvedOnly ? allFieldRows.filter((r) => isApproved(r.status)) : allFieldRows
  const dcpRows = db
    .prepare(
      `SELECT ft.id, ft.test_reference, ft.test_date, ft.status, l.name AS location_name,
              b.reference AS borehole_reference, ftr.results_json, ftm.raw_json
       FROM field_tests ft
       JOIN locations l ON l.id = ft.location_id
       LEFT JOIN boreholes b ON b.id = ft.borehole_id
       JOIN field_test_results ftr ON ftr.field_test_id = ft.id AND ftr.is_current = 1
       JOIN field_test_measurements ftm ON ftm.id = ftr.measurement_id
       WHERE ft.project_id = ? AND ft.test_type_code = 'DCP'
       ORDER BY l.name, ft.test_date, ft.test_reference, ft.id`
    )
    .all(projectId) as unknown as {
    id: number
    test_reference: string
    test_date: string | null
    status: TestWorkflowStatus
    location_name: string
    borehole_reference: string | null
    results_json: string
    raw_json: string
  }[]
  const dcpProfiles: ProjectAnalysisSummary['dcpProfiles'] = []
  for (const row of dcpRows) {
    if (approvedOnly && !isApproved(row.status)) continue
    const result = JSON.parse(row.results_json) as DcpResult
    const rawInput = JSON.parse(row.raw_json) as DcpRawInput
    const points: (DcpPointResult | DcpResult)[] = result.points?.length ? result.points : [result]
    for (const point of points) {
      dcpProfiles.push({
        testId: row.id,
        testReference: row.test_reference,
        locationName: row.location_name,
        boreholeReference: row.borehole_reference,
        testDate: row.test_date,
        status: row.status,
        pointId: 'pointId' in point ? point.pointId : null,
        testPoint: 'testPoint' in point ? point.testPoint : rawInput.testPoint?.trim() || 'Main profile',
        soilProfileNotes: 'soilProfileNotes' in point ? point.soilProfileNotes : rawInput.soilProfileNotes,
        testStartDepthM: point.testStartDepthM ?? result.testStartDepthM ?? rawInput.testStartDepthM ?? 0,
        zeroReadingMm: point.zeroReadingMm ?? result.zeroReadingMm ?? rawInput.zeroReadingMm ?? 0,
        totalBlows: point.totalBlows,
        finalDepthMm: point.finalDepthMm,
        averageDpiMmPerBlow: point.averageDpiMmPerBlow,
        includeEmpiricalCbrEstimate: result.includeEmpiricalCbrEstimate,
        correlationNote: result.correlationNote,
        intervals: point.intervals
      })
    }
  }

  const allTests: { category: 'LAB' | 'FIELD'; id: number; type: string; ref: string; status: string; res: Record<string, unknown> }[] = [
    ...labRows.map((r) => ({
      category: 'LAB' as const,
      id: r.id,
      type: r.test_type_code,
      ref: r.test_reference,
      status: r.status,
      res: JSON.parse(r.results_json) as Record<string, unknown>
    })),
    ...fieldRows.map((r) => ({
      category: 'FIELD' as const,
      id: r.id,
      type: r.test_type_code,
      ref: r.test_reference,
      status: r.status,
      res: JSON.parse(r.results_json) as Record<string, unknown>
    }))
  ]

  const specEvaluations: SpecEvaluationRow[] = []
  for (const sp of specs) {
    if (sp.comparisonMode === 'QUALITATIVE_ALLOWLIST') continue
    const matching = allTests.filter((t) => t.type === sp.testTypeCode)
    for (const t of matching) {
      const rawVal = extractParameterValue(t.res, sp.parameterKey)
      const actualValue = typeof rawVal === 'number' && Number.isFinite(rawVal) ? rawVal : null
      specEvaluations.push({
        specId: sp.id,
        specName: sp.name,
        scope: sp.projectId == null ? 'GLOBAL' : 'PROJECT',
        testCategory: t.category,
        testId: t.id,
        testReference: t.ref,
        testTypeCode: t.type,
        testStatus: t.status,
        parameterKey: sp.parameterKey,
        actualValue,
        minValue: sp.minValue,
        maxValue: sp.maxValue,
        units: sp.units,
        status: evaluateSpecLimit({ minValue: sp.minValue, maxValue: sp.maxValue }, actualValue)
      })
    }
  }

  // 3. Engineering interpretations
  const interpRows = db
    .prepare(
      `SELECT ei.*, u.full_name AS interpreted_by_name
       FROM engineering_interpretations ei LEFT JOIN users u ON u.id = ei.interpreted_by
       WHERE ei.project_id = ? ORDER BY ei.id DESC`
    )
    .all(projectId) as unknown as {
      id: number
      project_id: number
      test_category: 'PROJECT' | 'LAB' | 'FIELD'
      test_id: number | null
      summary: string
      recommendation: string
      interpreted_by_name: string | null
      interpreted_at: string
    }[]

  const interpretations: InterpretationRecord[] = interpRows.map((r) => ({
    id: r.id,
    projectId: r.project_id,
    testCategory: r.test_category,
    testId: r.test_id,
    summary: r.summary,
    recommendation: r.recommendation,
    interpretedByName: r.interpreted_by_name,
    interpretedAt: r.interpreted_at
  }))

  return {
    projectId,
    approvedOnly,
    approvedLabCount,
    approvedFieldCount,
    unapprovedLabCount,
    unapprovedFieldCount,
    uscsClassifications,
    dcpProfiles,
    specEvaluations,
    interpretations
  }
}

export function saveInterpretation(
  db: Db,
  actor: SessionUser,
  input: z.input<typeof saveInterpretationSchema>
): InterpretationRecord {
  const d = saveInterpretationSchema.parse(input)
  const id = transaction(db, () => {
    assertWriteProject(db, actor, d.projectId, 'results.review')
    const res = db
      .prepare(
        `INSERT INTO engineering_interpretations (project_id, test_category, test_id, summary, recommendation, interpreted_by)
         VALUES (?, ?, ?, ?, ?, ?)`
      )
      .run(d.projectId, d.testCategory, d.testId ?? null, d.summary, d.recommendation, actor.id)
    const iid = Number(res.lastInsertRowid)
    syncWorkflowOnInterpretationSavedInTx(db, actor, d.projectId)
    projectTouch(db, d.projectId)
    audit(db, {
      userId: actor.id,
      username: actor.username,
      action: 'INTERPRETATION_RECORDED',
      entityType: 'engineering_interpretations',
      entityId: iid,
      projectId: d.projectId,
      testId: d.testId ?? undefined,
      newValue: { testCategory: d.testCategory, summary: d.summary }
    })
    return iid
  })

  const r = db
    .prepare(
      `SELECT ei.*, u.full_name AS interpreted_by_name
       FROM engineering_interpretations ei LEFT JOIN users u ON u.id = ei.interpreted_by WHERE ei.id = ?`
    )
    .get(id) as unknown as {
    id: number
    project_id: number
    test_category: 'PROJECT' | 'LAB' | 'FIELD'
    test_id: number | null
    summary: string
    recommendation: string
    interpreted_by_name: string | null
    interpreted_at: string
  }

  return {
    id: r.id,
    projectId: r.project_id,
    testCategory: r.test_category,
    testId: r.test_id,
    summary: r.summary,
    recommendation: r.recommendation,
    interpretedByName: r.interpreted_by_name,
    interpretedAt: r.interpreted_at
  }
}
