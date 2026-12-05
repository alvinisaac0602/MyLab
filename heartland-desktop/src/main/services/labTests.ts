import type { Db } from '../db/database'
import { transaction } from '../db/database'
import type {
  ImplementedLabTestCode,
  LabMeasurementRecord,
  LabRawInput,
  LabResultRecord,
  LabTestDetail,
  LabTestSubCategory,
  LabTestSummary,
  LabTestTypeCode,
  LinkedProctorReference,
  LinkedSievePassing425,
  ProctorResult,
  SieveResult,
  StandardEditionRecord,
  TestWorkflowStatus,
  ValidationIssue
} from '@shared/lab'
import type { SessionUser } from '@shared/types'
import {
  acvInputSchema,
  aggregateSieveInputSchema,
  aivInputSchema,
  atterbergInputSchema,
  bulkDensityVoidsInputSchema,
  cbrInputSchema,
  coarseAggSgInputSchema,
  cubeCrushingInputSchema,
  elongationInputSchema,
  fineAggSgInputSchema,
  flakinessInputSchema,
  laAbrasionInputSchema,
  labCalculateSchema,
  labCreateSchema,
  labDeleteSchema,
  labListSchema,
  labSaveMeasurementsSchema,
  labStandardsQuerySchema,
  labSubmitSchema,
  moistureInputSchema,
  organicImpuritiesInputSchema,
  passing0063InputSchema,
  proctorInputSchema,
  sandBulkingInputSchema,
  sieveInputSchema,
  siltClayInputSchema,
  specificGravityInputSchema,
  tfvInputSchema,
  ucsInputSchema
} from '@shared/schemas-lab'
import type { z } from 'zod'
import { AppError } from './errors'
import { assertReadProject, assertWriteProject, mapDbError, projectScope, projectTouch } from './access'
import { audit } from './audit'
import { hasPermission } from './permissions'
import { runLabCalculation } from '../engineering/lab'
import { assertLabTestEquipmentEligible } from './qmsEquipment'
import { syncWorkflowOnLabTestChangeInTx } from './workflow'
import { enqueueSyncEvent } from './sync'

interface StdRow {
  id: number
  standard_id: number
  standard_code: string
  body: StandardEditionRecord['body']
  standard_title: string
  test_type_code: LabTestTypeCode
  edition_year: string
  test_method: string
  units_system: string
  verification_status: StandardEditionRecord['verificationStatus']
  reference_notes: string
  apparatus_notes?: string
  specimen_prep_notes?: string
}

const toStd = (r: StdRow): StandardEditionRecord => ({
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
})

export function listStandards(db: Db, input: z.input<typeof labStandardsQuerySchema> = {}): StandardEditionRecord[] {
  const { testTypeCode } = labStandardsQuerySchema.parse(input)
  const rows = db
    .prepare(
      `SELECT se.*, s.code AS standard_code, s.body, s.title AS standard_title
       FROM standard_editions se
       JOIN standards s ON s.id = se.standard_id
       WHERE se.is_active = 1 AND (? IS NULL OR se.test_type_code = ?)
       ORDER BY se.test_type_code, s.code, se.edition_year`
    )
    .all(testTypeCode ?? null, testTypeCode ?? null) as unknown as StdRow[]
  return rows.map(toStd)
}

interface SummaryRow {
  id: number
  project_id: number
  project_reference: string
  project_name: string
  sample_id: number
  sample_reference: string
  location_id: number | null
  location_name: string | null
  borehole_reference: string | null
  depth_from_m: number | null
  depth_to_m: number | null
  sample_description: string | null
  test_type_code: LabTestTypeCode
  sub_category?: LabTestSubCategory
  test_type_name: string
  standard_edition_id: number
  standard_code: string
  edition_year: string
  test_method: string
  test_reference: string
  test_date: string | null
  technician_id: number | null
  technician_name: string | null
  status: TestWorkflowStatus
  notes: string
  project_status: string
  has_current_result: number
  updated_at: string
}

const SUMMARY_SELECT = `
SELECT lt.*,
  p.reference AS project_reference,
  p.name AS project_name,
  p.status AS project_status,
  s.reference AS sample_reference,
  s.location_id AS location_id,
  l.name AS location_name,
  b.reference AS borehole_reference,
  s.depth_from_m AS depth_from_m,
  s.depth_to_m AS depth_to_m,
  s.description AS sample_description,
  tt.name AS test_type_name,
  tt.sub_category AS sub_category,
  st.code AS standard_code,
  se.edition_year,
  se.test_method,
  u.full_name AS technician_name,
  EXISTS (SELECT 1 FROM test_results tr WHERE tr.lab_test_id = lt.id AND tr.is_current = 1) AS has_current_result
FROM laboratory_tests lt
JOIN projects p ON p.id = lt.project_id
JOIN samples s ON s.id = lt.sample_id
LEFT JOIN locations l ON l.id = s.location_id
LEFT JOIN boreholes b ON b.id = s.borehole_id
JOIN test_types tt ON tt.code = lt.test_type_code
JOIN standard_editions se ON se.id = lt.standard_edition_id
JOIN standards st ON st.id = se.standard_id
LEFT JOIN users u ON u.id = lt.technician_id`

const toSummary = (r: SummaryRow): LabTestSummary => ({
  id: r.id,
  projectId: r.project_id,
  projectReference: r.project_reference,
  projectName: r.project_name,
  sampleId: r.sample_id,
  sampleReference: r.sample_reference,
  locationId: r.location_id,
  locationName: r.location_name,
  boreholeReference: r.borehole_reference,
  depthFromM: r.depth_from_m,
  depthToM: r.depth_to_m,
  sampleDescription: r.sample_description,
  testTypeCode: r.test_type_code,
  subCategory: r.sub_category,
  testTypeName: r.test_type_name,
  standardEditionId: r.standard_edition_id,
  standardCode: r.standard_code,
  editionYear: r.edition_year,
  testMethod: r.test_method,
  testReference: r.test_reference,
  testDate: r.test_date,
  technicianId: r.technician_id,
  technicianName: r.technician_name,
  status: r.status,
  hasCurrentResult: !!r.has_current_result,
  updatedAt: r.updated_at
})

export function listLabTests(db: Db, user: SessionUser, input: z.input<typeof labListSchema> = {}): LabTestSummary[] {
  const f = labListSchema.parse(input)
  const scope = projectScope(user)
  const where = [scope.sql]
  const params: (string | number)[] = [...scope.params]

  if (f.projectId) {
    assertReadProject(db, user, f.projectId)
    where.push('lt.project_id = ?')
    params.push(f.projectId)
  }
  if (f.sampleId) {
    where.push('lt.sample_id = ?')
    params.push(f.sampleId)
  }
  if (f.subCategory) {
    where.push('tt.sub_category = ?')
    params.push(f.subCategory)
  }
  if (f.testTypeCode) {
    where.push('lt.test_type_code = ?')
    params.push(f.testTypeCode)
  }
  if (f.status) {
    where.push('lt.status = ?')
    params.push(f.status)
  }
  if (f.search) {
    const like = `%${f.search.replace(/[%_\\]/g, (c) => '\\' + c)}%`
    where.push(
      "(lt.test_reference LIKE ? ESCAPE '\\' OR s.reference LIKE ? ESCAPE '\\' OR COALESCE(l.name, '') LIKE ? ESCAPE '\\' OR p.reference LIKE ? ESCAPE '\\' OR tt.name LIKE ? ESCAPE '\\')"
    )
    params.push(like, like, like, like, like)
  }

  const rows = db
    .prepare(`${SUMMARY_SELECT} WHERE ${where.join(' AND ')} ORDER BY lt.updated_at DESC, lt.id DESC`)
    .all(...params) as unknown as SummaryRow[]
  return rows.map(toSummary)
}

function extractPassing425Pct(sieveResult: SieveResult): number | null {
  const rows = [...(sieveResult.rows ?? [])]
    .filter((r) => Number.isFinite(r.sieveSizeMm) && r.sieveSizeMm > 0 && Number.isFinite(r.pctPassing))
    .sort((a, b) => b.sieveSizeMm - a.sieveSizeMm)
  if (rows.length === 0) return null

  const exact = rows.find((r) => Math.abs(r.sieveSizeMm - 0.425) < 1e-4)
  if (exact) return exact.pctPassing

  for (let i = 0; i < rows.length - 1; i++) {
    const upper = rows[i]
    const lower = rows[i + 1]
    if (upper.sieveSizeMm > 0.425 && lower.sieveSizeMm < 0.425 && upper.sieveSizeMm > lower.sieveSizeMm) {
      const span = Math.log10(upper.sieveSizeMm) - Math.log10(lower.sieveSizeMm)
      if (span <= 0) continue
      const t = (Math.log10(0.425) - Math.log10(lower.sieveSizeMm)) / span
      const interp = lower.pctPassing + t * (upper.pctPassing - lower.pctPassing)
      return Number(Math.max(0, Math.min(100, interp)).toFixed(2))
    }
  }
  return null
}

interface LinkedCandidateRow {
  linked_test_id: number
  linked_test_reference: string
  sample_id: number
  status: TestWorkflowStatus
  updated_at: string
  location_id: number | null
  depth_from_m: number | null
  depth_to_m: number | null
  location_name: string | null
  standard_code: string
  results_json: string | null
  latest_raw_json: string | null
}

function findBestLinkedTest<T>(
  db: Db,
  row: SummaryRow,
  testTypeCode: LabTestTypeCode,
  extract: (c: LinkedCandidateRow) => T | null
): { row: LinkedCandidateRow; value: T; matchBasis: 'SAMPLE' | 'LOCATION_DEPTH' | 'LOCATION' } | null {
  const candidates = db
    .prepare(
      `SELECT lt.id AS linked_test_id,
              lt.test_reference AS linked_test_reference,
              lt.sample_id,
              lt.status,
              lt.updated_at,
              s.location_id,
              s.depth_from_m,
              s.depth_to_m,
              l.name AS location_name,
              st.code AS standard_code,
              tr.results_json,
              (SELECT tm.raw_json
               FROM test_measurements tm
               WHERE tm.lab_test_id = lt.id
               ORDER BY tm.revision_no DESC
               LIMIT 1) AS latest_raw_json
       FROM laboratory_tests lt
       JOIN standard_editions se ON se.id = lt.standard_edition_id
       JOIN standards st ON st.id = se.standard_id
       LEFT JOIN test_results tr ON tr.lab_test_id = lt.id AND tr.is_current = 1
       JOIN samples s ON s.id = lt.sample_id
       LEFT JOIN locations l ON l.id = s.location_id
       WHERE lt.project_id = ?
         AND lt.test_type_code = ?
       ORDER BY lt.updated_at DESC, lt.id DESC`
    )
    .all(row.project_id, testTypeCode) as unknown as LinkedCandidateRow[]

  const ranked: {
    matchRank: number
    statusRank: number
    matchBasis: 'SAMPLE' | 'LOCATION_DEPTH' | 'LOCATION'
    row: LinkedCandidateRow
    value: T
  }[] = []

  for (const c of candidates) {
    let matchBasis: 'SAMPLE' | 'LOCATION_DEPTH' | 'LOCATION' | null = null
    let matchRank = 99
    if (c.sample_id === row.sample_id) {
      matchBasis = 'SAMPLE'
      matchRank = 0
    } else if (
      row.location_id != null &&
      c.location_id === row.location_id &&
      (c.depth_from_m ?? null) === (row.depth_from_m ?? null) &&
      (c.depth_to_m ?? null) === (row.depth_to_m ?? null)
    ) {
      matchBasis = 'LOCATION_DEPTH'
      matchRank = 1
    } else if (row.location_id != null && c.location_id === row.location_id) {
      matchBasis = 'LOCATION'
      matchRank = 2
    }
    if (!matchBasis) continue

    try {
      const value = extract(c)
      if (value == null) continue
      const statusRank = c.status === 'APPROVED' || c.status === 'RELEASED' ? 0 : 1
      ranked.push({ matchRank, statusRank, matchBasis, row: c, value })
    } catch {
      /* skip malformed candidate result/raw JSON */
    }
  }

  if (ranked.length === 0) return null
  ranked.sort((a, b) => {
    if (a.matchRank !== b.matchRank) return a.matchRank - b.matchRank
    if (a.statusRank !== b.statusRank) return a.statusRank - b.statusRank
    return b.row.linked_test_id - a.row.linked_test_id
  })

  return { row: ranked[0].row, value: ranked[0].value, matchBasis: ranked[0].matchBasis }
}

function findLinkedSievePassing425(db: Db, row: SummaryRow): LinkedSievePassing425 | null {
  const best = findBestLinkedTest(db, row, 'SIEVE_ANALYSIS', (c) => {
    if (c.results_json) {
      return extractPassing425Pct(JSON.parse(c.results_json) as SieveResult)
    }
    if (c.latest_raw_json) {
      const raw = JSON.parse(c.latest_raw_json)
      const out = runLabCalculation('SIEVE_ANALYSIS', c.standard_code || 'BS EN ISO 17892-4', raw)
      return extractPassing425Pct(out.results as SieveResult)
    }
    return null
  })
  if (!best) return null
  return {
    sieveTestId: best.row.linked_test_id,
    sieveTestReference: best.row.linked_test_reference,
    locationName: best.row.location_name,
    pctPassing425Um: best.value,
    matchBasis: best.matchBasis
  }
}

function extractProctorMddOmc(
  proctorResult: ProctorResult
): { mddKgM3: number; omcPct: number; compactionEffort: 'STANDARD' | 'MODIFIED' } | null {
  const mddKgM3 =
    proctorResult.mddKgM3 ??
    (proctorResult.mddMgM3 != null ? Number((proctorResult.mddMgM3 * 1000).toFixed(1)) : null)
  const omcPct = proctorResult.omcPct ?? null
  if (mddKgM3 == null || omcPct == null || !Number.isFinite(mddKgM3) || !Number.isFinite(omcPct)) return null
  return { mddKgM3, omcPct, compactionEffort: proctorResult.compactionEffort }
}

function findLinkedProctor(db: Db, row: SummaryRow): LinkedProctorReference | null {
  const best = findBestLinkedTest(db, row, 'PROCTOR', (c) => {
    if (c.results_json) {
      return extractProctorMddOmc(JSON.parse(c.results_json) as ProctorResult)
    }
    if (c.latest_raw_json) {
      const raw = JSON.parse(c.latest_raw_json)
      const out = runLabCalculation('PROCTOR', c.standard_code || 'BS 1377-2', raw)
      return extractProctorMddOmc(out.results as ProctorResult)
    }
    return null
  })
  if (!best) return null
  return {
    proctorTestId: best.row.linked_test_id,
    proctorTestReference: best.row.linked_test_reference,
    locationName: best.row.location_name,
    mddKgM3: best.value.mddKgM3,
    omcPct: best.value.omcPct,
    compactionEffort: best.value.compactionEffort,
    matchBasis: best.matchBasis
  }
}

export function getLabTest(db: Db, user: SessionUser, id: number): LabTestDetail {
  const row = db.prepare(`${SUMMARY_SELECT} WHERE lt.id = ?`).get(id) as unknown as SummaryRow | undefined
  if (!row) throw new AppError('NOT_FOUND', 'Laboratory test not found')
  assertReadProject(db, user, row.project_id)

  const measRows = db
    .prepare(
      `SELECT tm.*, u.full_name AS entered_by_name
       FROM test_measurements tm LEFT JOIN users u ON u.id = tm.entered_by
       WHERE tm.lab_test_id = ? ORDER BY tm.revision_no DESC`
    )
    .all(id) as unknown as {
      id: number
      lab_test_id: number
      revision_no: number
      raw_json: string
      entered_by_name: string | null
      entered_at: string
    }[]

  const resRows = db
    .prepare(
      `SELECT tr.*, st.code AS standard_code, se.edition_year, u.full_name AS calculated_by_name
       FROM test_results tr
       JOIN standard_editions se ON se.id = tr.standard_edition_id
       JOIN standards st ON st.id = se.standard_id
       LEFT JOIN users u ON u.id = tr.calculated_by
       WHERE tr.lab_test_id = ? ORDER BY tr.run_no DESC`
    )
    .all(id) as unknown as {
      id: number
      lab_test_id: number
      measurement_id: number
      run_no: number
      calculation_version: string
      standard_code: string
      edition_year: string
      results_json: string
      units_json: string
      validation_json: string
      is_current: number
      calculated_by_name: string | null
      calculated_at: string
    }[]

  const measurements: LabMeasurementRecord[] = measRows.map((m) => ({
    id: m.id,
    labTestId: m.lab_test_id,
    revisionNo: m.revision_no,
    rawInput: JSON.parse(m.raw_json) as LabRawInput,
    enteredByName: m.entered_by_name,
    enteredAt: m.entered_at
  }))

  const resultsHistory: LabResultRecord[] = resRows.map((r) => ({
    id: r.id,
    labTestId: r.lab_test_id,
    measurementId: r.measurement_id,
    runNo: r.run_no,
    calculationVersion: r.calculation_version,
    standardCode: r.standard_code,
    editionYear: r.edition_year,
    results: JSON.parse(r.results_json),
    units: JSON.parse(r.units_json) as Record<string, string>,
    validation: JSON.parse(r.validation_json) as ValidationIssue[],
    isCurrent: !!r.is_current,
    calculatedByName: r.calculated_by_name,
    calculatedAt: r.calculated_at
  }))

  return {
    ...toSummary(row),
    notes: row.notes,
    projectStatus: row.project_status,
    measurements,
    resultsHistory,
    linkedSievePassing425: row.test_type_code === 'ATTERBERG_LIMITS' ? findLinkedSievePassing425(db, row) : null,
    linkedProctor: row.test_type_code === 'CBR' ? findLinkedProctor(db, row) : null
  }
}

function nextTestReference(db: Db, projectId: number): string {
  const n = (db.prepare('SELECT COUNT(*) AS c FROM laboratory_tests WHERE project_id = ?').get(projectId) as { c: number }).c
  for (let i = n + 1; ; i++) {
    const ref = `LT-${String(i).padStart(4, '0')}`
    if (!db.prepare('SELECT 1 FROM laboratory_tests WHERE project_id = ? AND test_reference = ?').get(projectId, ref)) return ref
  }
}

function validateRawInput(type: ImplementedLabTestCode, rawInput: unknown): LabRawInput {
  switch (type) {
    case 'MOISTURE_CONTENT':
    case 'FA_MOISTURE_CONTENT':
    case 'CA_MOISTURE_CONTENT':
      return moistureInputSchema.parse(rawInput)
    case 'SIEVE_ANALYSIS':
      return sieveInputSchema.parse(rawInput)
    case 'ATTERBERG_LIMITS':
      return atterbergInputSchema.parse(rawInput)
    case 'CBR':
      return cbrInputSchema.parse(rawInput)
    case 'CUBE_CRUSHING':
      return cubeCrushingInputSchema.parse(rawInput)
    case 'PROCTOR':
      return proctorInputSchema.parse(rawInput)
    case 'SPECIFIC_GRAVITY':
      return specificGravityInputSchema.parse(rawInput)
    case 'UCS':
      return ucsInputSchema.parse(rawInput)
    case 'FA_SIEVE_ANALYSIS':
    case 'CA_SIEVE_ANALYSIS':
      return aggregateSieveInputSchema.parse(rawInput)
    case 'FA_SPECIFIC_GRAVITY':
      return fineAggSgInputSchema.parse(rawInput)
    case 'CA_SPECIFIC_GRAVITY':
      return coarseAggSgInputSchema.parse(rawInput)
    case 'FA_SILT_CLAY':
      return siltClayInputSchema.parse(rawInput)
    case 'FA_PASSING_0063':
      return passing0063InputSchema.parse(rawInput)
    case 'FA_BULKING':
      return sandBulkingInputSchema.parse(rawInput)
    case 'FA_ORGANIC_IMPURITIES':
      return organicImpuritiesInputSchema.parse(rawInput)
    case 'CA_ACV':
      return acvInputSchema.parse(rawInput)
    case 'CA_AIV':
      return aivInputSchema.parse(rawInput)
    case 'CA_TFV':
      return tfvInputSchema.parse(rawInput)
    case 'CA_FLAKINESS':
      return flakinessInputSchema.parse(rawInput)
    case 'CA_ELONGATION':
      return elongationInputSchema.parse(rawInput)
    case 'CA_LA_ABRASION':
      return laAbrasionInputSchema.parse(rawInput)
    case 'CA_BULK_DENSITY_VOIDS':
      return bulkDensityVoidsInputSchema.parse(rawInput)
  }
}

const DUP_REF = {
  'UNIQUE constraint failed: laboratory_tests.project_id, laboratory_tests.test_reference':
    'A laboratory test with this reference already exists in the project'
}

export function createLabTest(db: Db, actor: SessionUser, input: z.input<typeof labCreateSchema>): LabTestDetail {
  const d = labCreateSchema.parse(input)
  const id = transaction(db, () => {
    assertWriteProject(db, actor, d.projectId, 'measurements.enter')

    const sample = db
      .prepare('SELECT id, status FROM samples WHERE id = ? AND project_id = ?')
      .get(d.sampleId, d.projectId) as { id: number; status: string } | undefined
    if (!sample) throw new AppError('VALIDATION', 'The selected sample does not belong to this project')
    if (sample.status === 'DISPOSED') throw new AppError('CONFLICT', 'Cannot create a test for a disposed sample')

    const std = db
      .prepare(
        `SELECT se.id, se.test_type_code, se.verification_status, se.is_active
         FROM standard_editions se WHERE se.id = ?`
      )
      .get(d.standardEditionId) as
      | { id: number; test_type_code: string; verification_status: string; is_active: number }
      | undefined
    if (!std || !std.is_active || std.test_type_code !== d.testTypeCode)
      throw new AppError('VALIDATION', 'Select a valid standard edition for this test type')
    if (std.verification_status !== 'VERIFIED')
      throw new AppError('CONFLICT', 'The selected standard is awaiting verification and cannot be used yet')

    const ref = d.testReference || nextTestReference(db, d.projectId)
    let testId: number
    try {
      testId = Number(
        db
          .prepare(
            `INSERT INTO laboratory_tests
             (project_id, sample_id, test_type_code, standard_edition_id, test_reference, test_date, technician_id, notes, created_by)
             VALUES (?,?,?,?,?,?,?,?,?)`
          )
          .run(d.projectId, d.sampleId, d.testTypeCode, d.standardEditionId, ref, d.testDate ?? null, actor.id, d.notes, actor.id)
          .lastInsertRowid
      )
    } catch (e) {
      return mapDbError(e, DUP_REF)
    }

    if (sample.status === 'REGISTERED') {
      db.prepare("UPDATE samples SET status = 'IN_TESTING', updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id = ?").run(
        d.sampleId
      )
    }

    syncWorkflowOnLabTestChangeInTx(db, actor, testId)
    projectTouch(db, d.projectId)
    enqueueSyncEvent(db, {
      organizationId: actor.organizationId ?? 1,
      laboratoryId: actor.laboratoryId ?? 1,
      projectId: d.projectId,
      entityType: 'laboratory_tests',
      entityId: testId,
      operation: 'CREATE',
      payload: { testReference: ref, testTypeCode: d.testTypeCode, sampleId: d.sampleId },
      userId: actor.id
    })
    audit(db, {
      userId: actor.id,
      username: actor.username,
      action: 'LAB_TEST_CREATED',
      entityType: 'laboratory_tests',
      entityId: testId,
      projectId: d.projectId,
      testId,
      newValue: { testReference: ref, testTypeCode: d.testTypeCode, sampleId: d.sampleId, standardEditionId: d.standardEditionId }
    })
    return testId
  })
  return getLabTest(db, actor, id)
}

export function saveLabMeasurements(
  db: Db,
  actor: SessionUser,
  input: z.input<typeof labSaveMeasurementsSchema>
): LabTestDetail {
  const d = labSaveMeasurementsSchema.parse(input)
  transaction(db, () => {
    const row = db
      .prepare('SELECT id, project_id, test_type_code, status FROM laboratory_tests WHERE id = ?')
      .get(d.id) as { id: number; project_id: number; test_type_code: ImplementedLabTestCode; status: TestWorkflowStatus } | undefined
    if (!row) throw new AppError('NOT_FOUND', 'Laboratory test not found')

    assertWriteProject(db, actor, row.project_id, 'measurements.enter')
    if (row.status !== 'DRAFT' && row.status !== 'CORRECTION_REQUESTED') {
      throw new AppError('CONFLICT', `Measurements cannot be edited while test status is ${row.status}`)
    }

    const validated = validateRawInput(row.test_type_code, d.rawInput)
    const maxRev = (
      db.prepare('SELECT COALESCE(MAX(revision_no), 0) AS m FROM test_measurements WHERE lab_test_id = ?').get(d.id) as {
        m: number
      }
    ).m
    const nextRev = maxRev + 1

    db.prepare('INSERT INTO test_measurements (lab_test_id, revision_no, raw_json, entered_by) VALUES (?,?,?,?)').run(
      d.id,
      nextRev,
      JSON.stringify(validated),
      actor.id
    )
    db.prepare("UPDATE laboratory_tests SET updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id = ?").run(d.id)
    syncWorkflowOnLabTestChangeInTx(db, actor, d.id)
    projectTouch(db, row.project_id)

    audit(db, {
      userId: actor.id,
      username: actor.username,
      action: 'LAB_MEASUREMENTS_SAVED',
      entityType: 'test_measurements',
      entityId: d.id,
      projectId: row.project_id,
      testId: d.id,
      newValue: { revisionNo: nextRev }
    })
  })
  return getLabTest(db, actor, d.id)
}

export function calculateLabTest(
  db: Db,
  actor: SessionUser,
  input: z.input<typeof labCalculateSchema>
): LabTestDetail {
  const d = labCalculateSchema.parse(input)
  transaction(db, () => {
    const row = db
      .prepare(
        `SELECT lt.id, lt.project_id, lt.test_type_code, lt.standard_edition_id, lt.status,
                st.code AS standard_code, se.verification_status
         FROM laboratory_tests lt
         JOIN standard_editions se ON se.id = lt.standard_edition_id
         JOIN standards st ON st.id = se.standard_id
         WHERE lt.id = ?`
      )
      .get(d.id) as
      | {
          id: number
          project_id: number
          test_type_code: ImplementedLabTestCode
          standard_edition_id: number
          status: TestWorkflowStatus
          standard_code: string
          verification_status: string
        }
      | undefined
    if (!row) throw new AppError('NOT_FOUND', 'Laboratory test not found')

    const p = assertReadProject(db, actor, row.project_id)
    if (p.status === 'ARCHIVED') throw new AppError('CONFLICT', 'This project is archived and read-only.')
    if (!hasPermission(actor, 'measurements.enter') && !hasPermission(actor, 'results.review')) {
      throw new AppError('FORBIDDEN', 'You do not have permission to run calculations')
    }
    if (row.status === 'APPROVED' || row.status === 'RELEASED') {
      throw new AppError('CONFLICT', 'Approved or released tests cannot be recalculated')
    }
    if (row.verification_status !== 'VERIFIED') {
      throw new AppError('CONFLICT', 'Standard edition is awaiting verification')
    }

    const latestMeas = db
      .prepare('SELECT id, raw_json FROM test_measurements WHERE lab_test_id = ? ORDER BY revision_no DESC LIMIT 1')
      .get(d.id) as { id: number; raw_json: string } | undefined
    if (!latestMeas) {
      throw new AppError('VALIDATION', 'Save raw measurements before running calculations')
    }

    const rawInput = JSON.parse(latestMeas.raw_json)
    const out = runLabCalculation(row.test_type_code, row.standard_code, rawInput)

    const maxRun = (
      db.prepare('SELECT COALESCE(MAX(run_no), 0) AS m FROM test_results WHERE lab_test_id = ?').get(d.id) as { m: number }
    ).m
    const nextRun = maxRun + 1

    db.prepare('UPDATE test_results SET is_current = 0 WHERE lab_test_id = ? AND is_current = 1').run(d.id)
    db.prepare(
      `INSERT INTO test_results
       (lab_test_id, measurement_id, run_no, calculation_version, standard_edition_id, results_json, units_json, validation_json, is_current, calculated_by)
       VALUES (?,?,?,?,?,?,?,?,1,?)`
    ).run(
      d.id,
      latestMeas.id,
      nextRun,
      out.engineVersion,
      row.standard_edition_id,
      JSON.stringify(out.results),
      JSON.stringify(out.units),
      JSON.stringify(out.validation),
      actor.id
    )
    db.prepare("UPDATE laboratory_tests SET updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id = ?").run(d.id)
    syncWorkflowOnLabTestChangeInTx(db, actor, d.id)
    projectTouch(db, row.project_id)

    audit(db, {
      userId: actor.id,
      username: actor.username,
      action: 'LAB_TEST_CALCULATED',
      entityType: 'test_results',
      entityId: d.id,
      projectId: row.project_id,
      testId: d.id,
      newValue: {
        runNo: nextRun,
        calculationVersion: out.engineVersion,
        standardCode: row.standard_code,
        errorCount: out.validation.filter((v) => v.severity === 'error').length
      }
    })
  })
  return getLabTest(db, actor, d.id)
}

export function submitLabTest(db: Db, actor: SessionUser, input: z.input<typeof labSubmitSchema>): LabTestDetail {
  const d = labSubmitSchema.parse(input)
  transaction(db, () => {
    const row = db
      .prepare('SELECT id, project_id, status FROM laboratory_tests WHERE id = ?')
      .get(d.id) as { id: number; project_id: number; status: TestWorkflowStatus } | undefined
    if (!row) throw new AppError('NOT_FOUND', 'Laboratory test not found')

    assertWriteProject(db, actor, row.project_id, 'results.submit')
    if (row.status !== 'DRAFT' && row.status !== 'CORRECTION_REQUESTED') {
      throw new AppError('CONFLICT', `Cannot submit a test with status ${row.status}`)
    }

    const latestMeas = db
      .prepare('SELECT id FROM test_measurements WHERE lab_test_id = ? ORDER BY revision_no DESC LIMIT 1')
      .get(d.id) as { id: number } | undefined
    if (!latestMeas) throw new AppError('VALIDATION', 'Enter raw measurements and calculate results before submitting')

    const currentRes = db
      .prepare('SELECT id, measurement_id, validation_json FROM test_results WHERE lab_test_id = ? AND is_current = 1')
      .get(d.id) as { id: number; measurement_id: number; validation_json: string } | undefined
    if (!currentRes) throw new AppError('VALIDATION', 'Run calculations before submitting for review')
    if (currentRes.measurement_id !== latestMeas.id) {
      throw new AppError('VALIDATION', 'Measurements changed after the last calculation. Recalculate before submitting.')
    }

    const issues = JSON.parse(currentRes.validation_json) as ValidationIssue[]
    const errors = issues.filter((v) => v.severity === 'error')
    if (errors.length > 0) {
      throw new AppError('VALIDATION', `Fix validation errors before submitting: ${errors.map((e) => e.message).join('; ')}`)
    }

    assertLabTestEquipmentEligible(db, d.id)

    db.prepare("UPDATE laboratory_tests SET status = 'SUBMITTED', updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id = ?").run(
      d.id
    )
    db.prepare(
      `INSERT INTO approvals (project_id, test_category, test_id, result_id, action, from_status, to_status, comments, self_approval_exception, acted_by)
       VALUES (?, 'LAB', ?, ?, 'SUBMITTED', ?, 'SUBMITTED', '', 0, ?)`
    ).run(row.project_id, d.id, currentRes.id, row.status, actor.id)
    syncWorkflowOnLabTestChangeInTx(db, actor, d.id)
    projectTouch(db, row.project_id)

    audit(db, {
      userId: actor.id,
      username: actor.username,
      action: 'LAB_TEST_SUBMITTED',
      entityType: 'laboratory_tests',
      entityId: d.id,
      projectId: row.project_id,
      testId: d.id,
      previousValue: { status: row.status },
      newValue: { status: 'SUBMITTED' }
    })
  })
  return getLabTest(db, actor, d.id)
}

/** Deletes a non-approved laboratory test (and its raw measurements/results) if no report references it. */
export function deleteLabTest(
  db: Db,
  actor: SessionUser,
  input: z.input<typeof labDeleteSchema>
): { deleted: true; id: number } {
  const d = labDeleteSchema.parse(input)
  transaction(db, () => {
    const row = db
      .prepare('SELECT id, project_id, sample_id, test_type_code, test_reference, status FROM laboratory_tests WHERE id = ?')
      .get(d.id) as
      | { id: number; project_id: number; sample_id: number; test_type_code: string; test_reference: string; status: TestWorkflowStatus }
      | undefined
    if (!row) throw new AppError('NOT_FOUND', 'Laboratory test not found')

    const proj = assertReadProject(db, actor, row.project_id)
    if (proj.status === 'ARCHIVED') {
      throw new AppError('CONFLICT', 'This project is archived and read-only. Restore it first.')
    }

    if (row.status === 'APPROVED' || row.status === 'RELEASED') {
      throw new AppError(
        'CONFLICT',
        'Approved or released tests cannot be deleted directly. Reopen the test first if a correction is needed.'
      )
    }
    const allowed =
      row.status === 'DRAFT' || row.status === 'CORRECTION_REQUESTED'
        ? hasPermission(actor, 'measurements.enter') ||
          hasPermission(actor, 'results.review') ||
          hasPermission(actor, 'results.approve') ||
          hasPermission(actor, 'projects.edit')
        : hasPermission(actor, 'results.review') ||
          hasPermission(actor, 'results.approve') ||
          hasPermission(actor, 'projects.edit')
    if (!allowed) {
      throw new AppError('FORBIDDEN', 'You do not have permission to delete this test in its current state.')
    }

    const rep = db
      .prepare("SELECT 1 FROM reports WHERE report_kind = 'INDIVIDUAL_LAB' AND target_id = ? LIMIT 1")
      .get(row.id)
    if (rep) {
      throw new AppError('CONFLICT', 'Cannot delete a test that already has an issued certificate or report.')
    }

    db.prepare('DELETE FROM test_results WHERE lab_test_id = ?').run(row.id)
    db.prepare('DELETE FROM test_measurements WHERE lab_test_id = ?').run(row.id)
    db.prepare('DELETE FROM laboratory_tests WHERE id = ?').run(row.id)

    projectTouch(db, row.project_id)
    audit(db, {
      userId: actor.id,
      username: actor.username,
      action: 'LAB_TEST_DELETED',
      entityType: 'laboratory_tests',
      entityId: row.id,
      projectId: row.project_id,
      testId: row.id,
      previousValue: {
        testReference: row.test_reference,
        testTypeCode: row.test_type_code,
        sampleId: row.sample_id,
        status: row.status,
        reason: d.reason
      }
    })
  })
  return { deleted: true, id: d.id }
}
