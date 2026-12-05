import type { Db } from '../db/database'
import { transaction } from '../db/database'
import type {
  FieldMeasurementRecord,
  FieldRawInput,
  FieldResultRecord,
  FieldTestDetail,
  FieldTestSummary,
  FieldTestTypeCode
} from '@shared/field'
import { FIELD_TEST_TYPES } from '@shared/field'
import type { StandardEditionRecord, TestWorkflowStatus, ValidationIssue } from '@shared/lab'
import type { SessionUser } from '@shared/types'
import {
  dcpInputSchema,
  fdtInputSchema,
  fieldCalculateSchema,
  fieldCreateSchema,
  fieldDeleteSchema,
  fieldListSchema,
  fieldSaveMeasurementsSchema,
  fieldStandardsQuerySchema,
  fieldSubmitSchema,
  reboundHammerInputSchema,
  sptInputSchema
} from '@shared/schemas-field'
import type { z } from 'zod'
import { AppError } from './errors'
import { assertReadProject, assertWriteProject, mapDbError, projectScope, projectTouch } from './access'
import { audit } from './audit'
import { hasPermission } from './permissions'
import { runFieldCalculation } from '../engineering/field'
import { syncWorkflowOnFieldTestChangeInTx } from './workflow'
import { enqueueSyncEvent } from './sync'

interface StdRow {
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
}

export function listFieldStandards(
  db: Db,
  input: z.input<typeof fieldStandardsQuerySchema> = {}
): StandardEditionRecord[] {
  const { testTypeCode } = fieldStandardsQuerySchema.parse(input)
  const placeholders = FIELD_TEST_TYPES.map(() => '?').join(',')
  const rows = db
    .prepare(
      `SELECT se.*, s.code AS standard_code, s.body, s.title AS standard_title
       FROM standard_editions se
       JOIN standards s ON s.id = se.standard_id
       WHERE se.is_active = 1
         AND se.test_type_code IN (${placeholders})
         AND (? IS NULL OR se.test_type_code = ?)
       ORDER BY se.test_type_code, s.code, se.edition_year`
    )
    .all(...FIELD_TEST_TYPES, testTypeCode ?? null, testTypeCode ?? null) as unknown as StdRow[]
  return rows.map((r) => ({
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
    referenceNotes: r.reference_notes
  }))
}

interface SummaryRow {
  id: number
  project_id: number
  project_reference: string
  project_name: string
  project_status: string
  location_id: number
  location_name: string
  borehole_id: number | null
  borehole_reference: string | null
  test_type_code: FieldTestTypeCode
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
  has_current_result: number
  updated_at: string
}

const SUMMARY_SELECT = `
SELECT ft.*,
  p.reference AS project_reference,
  p.name AS project_name,
  p.status AS project_status,
  l.name AS location_name,
  b.reference AS borehole_reference,
  tt.name AS test_type_name,
  st.code AS standard_code,
  se.edition_year,
  se.test_method,
  u.full_name AS technician_name,
  EXISTS (SELECT 1 FROM field_test_results ftr WHERE ftr.field_test_id = ft.id AND ftr.is_current = 1) AS has_current_result
FROM field_tests ft
JOIN projects p ON p.id = ft.project_id
JOIN locations l ON l.id = ft.location_id
LEFT JOIN boreholes b ON b.id = ft.borehole_id
JOIN test_types tt ON tt.code = ft.test_type_code
JOIN standard_editions se ON se.id = ft.standard_edition_id
JOIN standards st ON st.id = se.standard_id
LEFT JOIN users u ON u.id = ft.technician_id`

const toSummary = (r: SummaryRow): FieldTestSummary => ({
  id: r.id,
  projectId: r.project_id,
  projectReference: r.project_reference,
  projectName: r.project_name,
  locationId: r.location_id,
  locationName: r.location_name,
  boreholeId: r.borehole_id,
  boreholeReference: r.borehole_reference,
  testTypeCode: r.test_type_code,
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

export function listFieldTests(db: Db, user: SessionUser, input: z.input<typeof fieldListSchema> = {}): FieldTestSummary[] {
  const f = fieldListSchema.parse(input)
  const scope = projectScope(user)
  const where = [scope.sql]
  const params: (string | number)[] = [...scope.params]

  if (f.projectId) {
    assertReadProject(db, user, f.projectId)
    where.push('ft.project_id = ?')
    params.push(f.projectId)
  }
  if (f.locationId) {
    where.push('ft.location_id = ?')
    params.push(f.locationId)
  }
  if (f.boreholeId) {
    where.push('ft.borehole_id = ?')
    params.push(f.boreholeId)
  }
  if (f.testTypeCode) {
    where.push('ft.test_type_code = ?')
    params.push(f.testTypeCode)
  }
  if (f.status) {
    where.push('ft.status = ?')
    params.push(f.status)
  }
  if (f.search) {
    const like = `%${f.search.replace(/[%_\\]/g, (c) => '\\' + c)}%`
    where.push(
      "(ft.test_reference LIKE ? ESCAPE '\\' OR l.name LIKE ? ESCAPE '\\' OR COALESCE(b.reference,'') LIKE ? ESCAPE '\\' OR p.reference LIKE ? ESCAPE '\\' OR tt.name LIKE ? ESCAPE '\\')"
    )
    params.push(like, like, like, like, like)
  }

  const rows = db
    .prepare(`${SUMMARY_SELECT} WHERE ${where.join(' AND ')} ORDER BY ft.updated_at DESC, ft.id DESC`)
    .all(...params) as unknown as SummaryRow[]
  return rows.map(toSummary)
}

export function getFieldTest(db: Db, user: SessionUser, id: number): FieldTestDetail {
  const row = db.prepare(`${SUMMARY_SELECT} WHERE ft.id = ?`).get(id) as unknown as SummaryRow | undefined
  if (!row) throw new AppError('NOT_FOUND', 'Field investigation not found')
  assertReadProject(db, user, row.project_id)

  const measRows = db
    .prepare(
      `SELECT fm.*, u.full_name AS entered_by_name
       FROM field_test_measurements fm LEFT JOIN users u ON u.id = fm.entered_by
       WHERE fm.field_test_id = ? ORDER BY fm.revision_no DESC`
    )
    .all(id) as unknown as {
      id: number
      field_test_id: number
      revision_no: number
      raw_json: string
      entered_by_name: string | null
      entered_at: string
    }[]

  const resRows = db
    .prepare(
      `SELECT fr.*, st.code AS standard_code, se.edition_year, u.full_name AS calculated_by_name
       FROM field_test_results fr
       JOIN standard_editions se ON se.id = fr.standard_edition_id
       JOIN standards st ON st.id = se.standard_id
       LEFT JOIN users u ON u.id = fr.calculated_by
       WHERE fr.field_test_id = ? ORDER BY fr.run_no DESC`
    )
    .all(id) as unknown as {
      id: number
      field_test_id: number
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

  const measurements: FieldMeasurementRecord[] = measRows.map((m) => ({
    id: m.id,
    fieldTestId: m.field_test_id,
    revisionNo: m.revision_no,
    rawInput: JSON.parse(m.raw_json) as FieldRawInput,
    enteredByName: m.entered_by_name,
    enteredAt: m.entered_at
  }))

  const resultsHistory: FieldResultRecord[] = resRows.map((r) => ({
    id: r.id,
    fieldTestId: r.field_test_id,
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
    resultsHistory
  }
}

function nextFieldReference(db: Db, projectId: number): string {
  const n = (db.prepare('SELECT COUNT(*) AS c FROM field_tests WHERE project_id = ?').get(projectId) as { c: number }).c
  for (let i = n + 1; ; i++) {
    const ref = `FT-${String(i).padStart(4, '0')}`
    if (!db.prepare('SELECT 1 FROM field_tests WHERE project_id = ? AND test_reference = ?').get(projectId, ref)) return ref
  }
}

function validateRawInput(type: FieldTestTypeCode, rawInput: unknown): FieldRawInput {
  switch (type) {
    case 'SPT':
      return sptInputSchema.parse(rawInput)
    case 'DCP':
      return dcpInputSchema.parse(rawInput)
    case 'FDT':
      return fdtInputSchema.parse(rawInput)
    case 'REBOUND_HAMMER':
      return reboundHammerInputSchema.parse(rawInput)
  }
}

const DUP_REF = {
  'UNIQUE constraint failed: field_tests.project_id, field_tests.test_reference':
    'A field investigation with this reference already exists in the project'
}

export function createFieldTest(db: Db, actor: SessionUser, input: z.input<typeof fieldCreateSchema>): FieldTestDetail {
  const d = fieldCreateSchema.parse(input)
  const id = transaction(db, () => {
    assertWriteProject(db, actor, d.projectId, 'measurements.enter')

    const loc = db
      .prepare('SELECT id FROM locations WHERE id = ? AND project_id = ?')
      .get(d.locationId, d.projectId) as { id: number } | undefined
    if (!loc) throw new AppError('VALIDATION', 'The selected location does not belong to this project')

    let boreholeId: number | null = null
    if (d.boreholeId != null) {
      const bh = db
        .prepare('SELECT id, location_id FROM boreholes WHERE id = ? AND project_id = ?')
        .get(d.boreholeId, d.projectId) as { id: number; location_id: number } | undefined
      if (!bh) throw new AppError('VALIDATION', 'The selected borehole does not belong to this project')
      if (bh.location_id !== d.locationId) throw new AppError('VALIDATION', 'The selected borehole is not at the selected location')
      boreholeId = bh.id
    }

    const std = db
      .prepare('SELECT id, test_type_code, verification_status, is_active FROM standard_editions WHERE id = ?')
      .get(d.standardEditionId) as
      | { id: number; test_type_code: string; verification_status: string; is_active: number }
      | undefined
    if (!std || !std.is_active || std.test_type_code !== d.testTypeCode)
      throw new AppError('VALIDATION', 'Select a valid standard edition for this field test type')
    if (std.verification_status !== 'VERIFIED')
      throw new AppError('CONFLICT', 'The selected standard is awaiting verification and cannot be used yet')

    const ref = d.testReference || nextFieldReference(db, d.projectId)
    let testId: number
    try {
      testId = Number(
        db
          .prepare(
            `INSERT INTO field_tests
             (project_id, location_id, borehole_id, test_type_code, standard_edition_id, test_reference, test_date, technician_id, notes, created_by)
             VALUES (?,?,?,?,?,?,?,?,?,?)`
          )
          .run(d.projectId, d.locationId, boreholeId, d.testTypeCode, d.standardEditionId, ref, d.testDate ?? null, actor.id, d.notes, actor.id)
          .lastInsertRowid
      )
    } catch (e) {
      return mapDbError(e, DUP_REF)
    }

    syncWorkflowOnFieldTestChangeInTx(db, actor, testId)
    projectTouch(db, d.projectId)
    enqueueSyncEvent(db, {
      organizationId: actor.organizationId ?? 1,
      laboratoryId: actor.laboratoryId ?? 1,
      projectId: d.projectId,
      entityType: 'field_tests',
      entityId: testId,
      operation: 'CREATE',
      payload: { testReference: ref, testTypeCode: d.testTypeCode },
      userId: actor.id
    })
    audit(db, {
      userId: actor.id,
      username: actor.username,
      action: 'FIELD_TEST_CREATED',
      entityType: 'field_tests',
      entityId: testId,
      projectId: d.projectId,
      testId,
      newValue: {
        testReference: ref,
        testTypeCode: d.testTypeCode,
        locationId: d.locationId,
        boreholeId,
        standardEditionId: d.standardEditionId
      }
    })
    return testId
  })
  return getFieldTest(db, actor, id)
}

export function saveFieldMeasurements(
  db: Db,
  actor: SessionUser,
  input: z.input<typeof fieldSaveMeasurementsSchema>
): FieldTestDetail {
  const d = fieldSaveMeasurementsSchema.parse(input)
  transaction(db, () => {
    const row = db
      .prepare('SELECT id, project_id, test_type_code, status FROM field_tests WHERE id = ?')
      .get(d.id) as { id: number; project_id: number; test_type_code: FieldTestTypeCode; status: TestWorkflowStatus } | undefined
    if (!row) throw new AppError('NOT_FOUND', 'Field investigation not found')

    assertWriteProject(db, actor, row.project_id, 'measurements.enter')
    if (row.status !== 'DRAFT' && row.status !== 'CORRECTION_REQUESTED') {
      throw new AppError('CONFLICT', `Measurements cannot be edited while test status is ${row.status}`)
    }

    const validated = validateRawInput(row.test_type_code, d.rawInput)
    const maxRev = (
      db.prepare('SELECT COALESCE(MAX(revision_no), 0) AS m FROM field_test_measurements WHERE field_test_id = ?').get(d.id) as {
        m: number
      }
    ).m
    const nextRev = maxRev + 1

    db.prepare('INSERT INTO field_test_measurements (field_test_id, revision_no, raw_json, entered_by) VALUES (?,?,?,?)').run(
      d.id,
      nextRev,
      JSON.stringify(validated),
      actor.id
    )
    db.prepare("UPDATE field_tests SET updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id = ?").run(d.id)
    syncWorkflowOnFieldTestChangeInTx(db, actor, d.id)
    projectTouch(db, row.project_id)

    audit(db, {
      userId: actor.id,
      username: actor.username,
      action: 'FIELD_MEASUREMENTS_SAVED',
      entityType: 'field_test_measurements',
      entityId: d.id,
      projectId: row.project_id,
      testId: d.id,
      newValue: { revisionNo: nextRev }
    })
  })
  return getFieldTest(db, actor, d.id)
}

export function calculateFieldTest(
  db: Db,
  actor: SessionUser,
  input: z.input<typeof fieldCalculateSchema>
): FieldTestDetail {
  const d = fieldCalculateSchema.parse(input)
  transaction(db, () => {
    const row = db
      .prepare(
        `SELECT ft.id, ft.project_id, ft.test_type_code, ft.standard_edition_id, ft.status,
                st.code AS standard_code, se.verification_status
         FROM field_tests ft
         JOIN standard_editions se ON se.id = ft.standard_edition_id
         JOIN standards st ON st.id = se.standard_id
         WHERE ft.id = ?`
      )
      .get(d.id) as
      | {
          id: number
          project_id: number
          test_type_code: FieldTestTypeCode
          standard_edition_id: number
          status: TestWorkflowStatus
          standard_code: string
          verification_status: string
        }
      | undefined
    if (!row) throw new AppError('NOT_FOUND', 'Field investigation not found')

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
      .prepare('SELECT id, raw_json FROM field_test_measurements WHERE field_test_id = ? ORDER BY revision_no DESC LIMIT 1')
      .get(d.id) as { id: number; raw_json: string } | undefined
    if (!latestMeas) {
      throw new AppError('VALIDATION', 'Save raw measurements before running calculations')
    }

    const rawInput = JSON.parse(latestMeas.raw_json)
    const out = runFieldCalculation(row.test_type_code, row.standard_code, rawInput)

    const maxRun = (
      db.prepare('SELECT COALESCE(MAX(run_no), 0) AS m FROM field_test_results WHERE field_test_id = ?').get(d.id) as { m: number }
    ).m
    const nextRun = maxRun + 1

    db.prepare('UPDATE field_test_results SET is_current = 0 WHERE field_test_id = ? AND is_current = 1').run(d.id)
    db.prepare(
      `INSERT INTO field_test_results
       (field_test_id, measurement_id, run_no, calculation_version, standard_edition_id, results_json, units_json, validation_json, is_current, calculated_by)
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
    db.prepare("UPDATE field_tests SET updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id = ?").run(d.id)
    syncWorkflowOnFieldTestChangeInTx(db, actor, d.id)
    projectTouch(db, row.project_id)

    audit(db, {
      userId: actor.id,
      username: actor.username,
      action: 'FIELD_TEST_CALCULATED',
      entityType: 'field_test_results',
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
  return getFieldTest(db, actor, d.id)
}

export function submitFieldTest(db: Db, actor: SessionUser, input: z.input<typeof fieldSubmitSchema>): FieldTestDetail {
  const d = fieldSubmitSchema.parse(input)
  transaction(db, () => {
    const row = db
      .prepare('SELECT id, project_id, status FROM field_tests WHERE id = ?')
      .get(d.id) as { id: number; project_id: number; status: TestWorkflowStatus } | undefined
    if (!row) throw new AppError('NOT_FOUND', 'Field investigation not found')

    assertWriteProject(db, actor, row.project_id, 'results.submit')
    if (row.status !== 'DRAFT' && row.status !== 'CORRECTION_REQUESTED') {
      throw new AppError('CONFLICT', `Cannot submit a test with status ${row.status}`)
    }

    const latestMeas = db
      .prepare('SELECT id FROM field_test_measurements WHERE field_test_id = ? ORDER BY revision_no DESC LIMIT 1')
      .get(d.id) as { id: number } | undefined
    if (!latestMeas) throw new AppError('VALIDATION', 'Enter raw measurements and calculate results before submitting')

    const currentRes = db
      .prepare('SELECT id, measurement_id, validation_json FROM field_test_results WHERE field_test_id = ? AND is_current = 1')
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

    db.prepare("UPDATE field_tests SET status = 'SUBMITTED', updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id = ?").run(
      d.id
    )
    db.prepare(
      `INSERT INTO approvals (project_id, test_category, test_id, result_id, action, from_status, to_status, comments, self_approval_exception, acted_by)
       VALUES (?, 'FIELD', ?, ?, 'SUBMITTED', ?, 'SUBMITTED', '', 0, ?)`
    ).run(row.project_id, d.id, currentRes.id, row.status, actor.id)
    syncWorkflowOnFieldTestChangeInTx(db, actor, d.id)
    projectTouch(db, row.project_id)

    audit(db, {
      userId: actor.id,
      username: actor.username,
      action: 'FIELD_TEST_SUBMITTED',
      entityType: 'field_tests',
      entityId: d.id,
      projectId: row.project_id,
      testId: d.id,
      previousValue: { status: row.status },
      newValue: { status: 'SUBMITTED' }
    })
  })
  return getFieldTest(db, actor, d.id)
}

/** Deletes a non-approved field test (and its raw measurements/results) if no report references it. */
export function deleteFieldTest(
  db: Db,
  actor: SessionUser,
  input: z.input<typeof fieldDeleteSchema>
): { deleted: true; id: number } {
  const d = fieldDeleteSchema.parse(input)
  transaction(db, () => {
    const row = db
      .prepare('SELECT id, project_id, location_id, test_type_code, test_reference, status FROM field_tests WHERE id = ?')
      .get(d.id) as
      | { id: number; project_id: number; location_id: number; test_type_code: string; test_reference: string; status: TestWorkflowStatus }
      | undefined
    if (!row) throw new AppError('NOT_FOUND', 'Field investigation not found')

    const proj = assertReadProject(db, actor, row.project_id)
    if (proj.status === 'ARCHIVED') {
      throw new AppError('CONFLICT', 'This project is archived and read-only. Restore it first.')
    }

    if (row.status === 'APPROVED' || row.status === 'RELEASED') {
      throw new AppError(
        'CONFLICT',
        'Approved or released field tests cannot be deleted directly. Reopen the test first if a correction is needed.'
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
      .prepare("SELECT 1 FROM reports WHERE report_kind = 'INDIVIDUAL_FIELD' AND target_id = ? LIMIT 1")
      .get(row.id)
    if (rep) {
      throw new AppError('CONFLICT', 'Cannot delete a field test that already has an issued certificate or report.')
    }

    db.prepare('DELETE FROM field_test_results WHERE field_test_id = ?').run(row.id)
    db.prepare('DELETE FROM field_test_measurements WHERE field_test_id = ?').run(row.id)
    db.prepare('DELETE FROM field_tests WHERE id = ?').run(row.id)

    projectTouch(db, row.project_id)
    audit(db, {
      userId: actor.id,
      username: actor.username,
      action: 'FIELD_TEST_DELETED',
      entityType: 'field_tests',
      entityId: row.id,
      projectId: row.project_id,
      testId: row.id,
      previousValue: {
        testReference: row.test_reference,
        testTypeCode: row.test_type_code,
        locationId: row.location_id,
        status: row.status,
        reason: d.reason
      }
    })
  })
  return { deleted: true, id: d.id }
}
