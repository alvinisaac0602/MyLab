import type { Db } from '../db/database'
import { transaction } from '../db/database'
import type { TestWorkflowStatus } from '@shared/lab'
import type { ApprovalRecord, QaAction, QaQueueItem, QaTestCategory } from '@shared/qa'
import type { SessionUser } from '@shared/types'
import {
  qaApproveSchema,
  qaQueueSchema,
  qaReleaseSchema,
  qaReopenSchema,
  qaRequestCorrectionSchema,
  qaStartReviewSchema,
  qaTargetSchema
} from '@shared/schemas-qa'
import type { z } from 'zod'
import { AppError } from './errors'
import { assertReadProject, assertWriteProject, projectScope, projectTouch } from './access'
import { audit } from './audit'
import { syncWorkflowOnFieldTestChangeInTx, syncWorkflowOnLabTestChangeInTx } from './workflow'
import { enqueueSyncEvent } from './sync'

function syncTestToWorkflow(db: Db, actor: SessionUser, category: QaTestCategory, testId: number): void {
  if (category === 'LAB') syncWorkflowOnLabTestChangeInTx(db, actor, testId)
  else syncWorkflowOnFieldTestChangeInTx(db, actor, testId)
}

interface TestHeader {
  id: number
  projectId: number
  status: TestWorkflowStatus
  technicianId: number | null
  sampleId: number | null
  currentResultId: number | null
  latestEnteredBy: number | null
}

function loadTestHeader(db: Db, category: QaTestCategory, testId: number): TestHeader {
  if (category === 'LAB') {
    const row = db
      .prepare(
        `SELECT lt.id, lt.project_id, lt.status, lt.technician_id, lt.sample_id,
                (SELECT tr.id FROM test_results tr WHERE tr.lab_test_id = lt.id AND tr.is_current = 1 LIMIT 1) AS current_result_id,
                (SELECT tm.entered_by FROM test_measurements tm WHERE tm.lab_test_id = lt.id ORDER BY tm.revision_no DESC LIMIT 1) AS latest_entered_by
         FROM laboratory_tests lt WHERE lt.id = ?`
      )
      .get(testId) as
      | {
          id: number
          project_id: number
          status: TestWorkflowStatus
          technician_id: number | null
          sample_id: number
          current_result_id: number | null
          latest_entered_by: number | null
        }
      | undefined
    if (!row) throw new AppError('NOT_FOUND', 'Laboratory test not found')
    return {
      id: row.id,
      projectId: row.project_id,
      status: row.status,
      technicianId: row.technician_id,
      sampleId: row.sample_id,
      currentResultId: row.current_result_id,
      latestEnteredBy: row.latest_entered_by
    }
  }

  const row = db
    .prepare(
      `SELECT ft.id, ft.project_id, ft.status, ft.technician_id,
              (SELECT fr.id FROM field_test_results fr WHERE fr.field_test_id = ft.id AND fr.is_current = 1 LIMIT 1) AS current_result_id,
              (SELECT fm.entered_by FROM field_test_measurements fm WHERE fm.field_test_id = ft.id ORDER BY fm.revision_no DESC LIMIT 1) AS latest_entered_by
       FROM field_tests ft WHERE ft.id = ?`
    )
    .get(testId) as
    | {
        id: number
        project_id: number
        status: TestWorkflowStatus
        technician_id: number | null
        current_result_id: number | null
        latest_entered_by: number | null
      }
    | undefined
  if (!row) throw new AppError('NOT_FOUND', 'Field investigation not found')
  return {
    id: row.id,
    projectId: row.project_id,
    status: row.status,
    technicianId: row.technician_id,
    sampleId: null,
    currentResultId: row.current_result_id,
    latestEnteredBy: row.latest_entered_by
  }
}

function setTestStatus(db: Db, category: QaTestCategory, testId: number, status: TestWorkflowStatus): void {
  const table = category === 'LAB' ? 'laboratory_tests' : 'field_tests'
  db.prepare(`UPDATE ${table} SET status = ?, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id = ?`).run(
    status,
    testId
  )
}

function insertApproval(
  db: Db,
  p: {
    projectId: number
    testCategory: QaTestCategory
    testId: number
    resultId: number | null
    action: QaAction
    fromStatus: TestWorkflowStatus
    toStatus: TestWorkflowStatus
    comments: string
    selfApprovalException?: boolean
    actedBy: number
  }
): void {
  db.prepare(
    `INSERT INTO approvals
     (project_id, test_category, test_id, result_id, action, from_status, to_status, comments, self_approval_exception, acted_by)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    p.projectId,
    p.testCategory,
    p.testId,
    p.resultId,
    p.action,
    p.fromStatus,
    p.toStatus,
    p.comments,
    p.selfApprovalException ? 1 : 0,
    p.actedBy
  )
}

export function listQaQueue(db: Db, user: SessionUser, input: z.input<typeof qaQueueSchema> = {}): QaQueueItem[] {
  const f = qaQueueSchema.parse(input)
  if (f.projectId) assertReadProject(db, user, f.projectId)

  const scope = projectScope(user)
  const items: QaQueueItem[] = []
  const like = f.search ? `%${f.search.replace(/[%_\\]/g, (c) => '\\' + c)}%` : null

  if (!f.testCategory || f.testCategory === 'LAB') {
    const where = [scope.sql]
    const params: (string | number)[] = [...scope.params]
    if (f.projectId) {
      where.push('lt.project_id = ?')
      params.push(f.projectId)
    }
    if (f.status) {
      where.push('lt.status = ?')
      params.push(f.status)
    }
    if (like) {
      where.push(
        "(lt.test_reference LIKE ? ESCAPE '\\' OR s.reference LIKE ? ESCAPE '\\' OR p.reference LIKE ? ESCAPE '\\' OR tt.name LIKE ? ESCAPE '\\')"
      )
      params.push(like, like, like, like)
    }
    const rows = db
      .prepare(
        `SELECT lt.id AS test_id, lt.project_id, p.reference AS project_reference, p.name AS project_name,
                lt.test_reference, lt.test_type_code, tt.name AS test_type_name, s.reference AS target_label,
                st.code AS standard_code, se.edition_year, u.full_name AS technician_name, lt.status,
                EXISTS (SELECT 1 FROM test_results tr WHERE tr.lab_test_id = lt.id AND tr.is_current = 1) AS has_current_result,
                lt.updated_at
         FROM laboratory_tests lt
         JOIN projects p ON p.id = lt.project_id
         JOIN samples s ON s.id = lt.sample_id
         JOIN test_types tt ON tt.code = lt.test_type_code
         JOIN standard_editions se ON se.id = lt.standard_edition_id
         JOIN standards st ON st.id = se.standard_id
         LEFT JOIN users u ON u.id = lt.technician_id
         WHERE ${where.join(' AND ')}`
      )
      .all(...params) as unknown as {
        test_id: number
        project_id: number
        project_reference: string
        project_name: string
        test_reference: string
        test_type_code: string
        test_type_name: string
        target_label: string
        standard_code: string
        edition_year: string
        technician_name: string | null
        status: TestWorkflowStatus
        has_current_result: number
        updated_at: string
      }[]
    for (const r of rows) {
      items.push({
        testCategory: 'LAB',
        testId: r.test_id,
        projectId: r.project_id,
        projectReference: r.project_reference,
        projectName: r.project_name,
        testReference: r.test_reference,
        testTypeCode: r.test_type_code,
        testTypeName: r.test_type_name,
        targetLabel: `Sample ${r.target_label}`,
        standardCode: r.standard_code,
        editionYear: r.edition_year,
        technicianName: r.technician_name,
        status: r.status,
        hasCurrentResult: !!r.has_current_result,
        updatedAt: r.updated_at
      })
    }
  }

  if (!f.testCategory || f.testCategory === 'FIELD') {
    const where = [scope.sql]
    const params: (string | number)[] = [...scope.params]
    if (f.projectId) {
      where.push('ft.project_id = ?')
      params.push(f.projectId)
    }
    if (f.status) {
      where.push('ft.status = ?')
      params.push(f.status)
    }
    if (like) {
      where.push(
        "(ft.test_reference LIKE ? ESCAPE '\\' OR l.name LIKE ? ESCAPE '\\' OR p.reference LIKE ? ESCAPE '\\' OR tt.name LIKE ? ESCAPE '\\')"
      )
      params.push(like, like, like, like)
    }
    const rows = db
      .prepare(
        `SELECT ft.id AS test_id, ft.project_id, p.reference AS project_reference, p.name AS project_name,
                ft.test_reference, ft.test_type_code, tt.name AS test_type_name,
                l.name || COALESCE(' / ' || b.reference, '') AS target_label,
                st.code AS standard_code, se.edition_year, u.full_name AS technician_name, ft.status,
                EXISTS (SELECT 1 FROM field_test_results fr WHERE fr.field_test_id = ft.id AND fr.is_current = 1) AS has_current_result,
                ft.updated_at
         FROM field_tests ft
         JOIN projects p ON p.id = ft.project_id
         JOIN locations l ON l.id = ft.location_id
         LEFT JOIN boreholes b ON b.id = ft.borehole_id
         JOIN test_types tt ON tt.code = ft.test_type_code
         JOIN standard_editions se ON se.id = ft.standard_edition_id
         JOIN standards st ON st.id = se.standard_id
         LEFT JOIN users u ON u.id = ft.technician_id
         WHERE ${where.join(' AND ')}`
      )
      .all(...params) as unknown as {
        test_id: number
        project_id: number
        project_reference: string
        project_name: string
        test_reference: string
        test_type_code: string
        test_type_name: string
        target_label: string
        standard_code: string
        edition_year: string
        technician_name: string | null
        status: TestWorkflowStatus
        has_current_result: number
        updated_at: string
      }[]
    for (const r of rows) {
      items.push({
        testCategory: 'FIELD',
        testId: r.test_id,
        projectId: r.project_id,
        projectReference: r.project_reference,
        projectName: r.project_name,
        testReference: r.test_reference,
        testTypeCode: r.test_type_code,
        testTypeName: r.test_type_name,
        targetLabel: r.target_label,
        standardCode: r.standard_code,
        editionYear: r.edition_year,
        technicianName: r.technician_name,
        status: r.status,
        hasCurrentResult: !!r.has_current_result,
        updatedAt: r.updated_at
      })
    }
  }

  return items.sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : a.updatedAt > b.updatedAt ? -1 : b.testId - a.testId))
}

export function getApprovalHistory(
  db: Db,
  user: SessionUser,
  input: z.input<typeof qaTargetSchema>
): ApprovalRecord[] {
  const d = qaTargetSchema.parse(input)
  const header = loadTestHeader(db, d.testCategory, d.testId)
  assertReadProject(db, user, header.projectId)

  const rows = db
    .prepare(
      `SELECT a.*, u.full_name AS acted_by_name
       FROM approvals a JOIN users u ON u.id = a.acted_by
       WHERE a.test_category = ? AND a.test_id = ?
       ORDER BY a.id DESC`
    )
    .all(d.testCategory, d.testId) as unknown as {
      id: number
      project_id: number
      test_category: QaTestCategory
      test_id: number
      result_id: number | null
      action: QaAction
      from_status: TestWorkflowStatus
      to_status: TestWorkflowStatus
      comments: string
      self_approval_exception: number
      acted_by: number
      acted_by_name: string
      acted_at: string
    }[]

  return rows.map((r) => ({
    id: r.id,
    projectId: r.project_id,
    testCategory: r.test_category,
    testId: r.test_id,
    resultId: r.result_id,
    action: r.action,
    fromStatus: r.from_status,
    toStatus: r.to_status,
    comments: r.comments,
    selfApprovalException: !!r.self_approval_exception,
    actedById: r.acted_by,
    actedByName: r.acted_by_name,
    actedAt: r.acted_at
  }))
}

export function startReview(db: Db, actor: SessionUser, input: z.input<typeof qaStartReviewSchema>): void {
  const d = qaStartReviewSchema.parse(input)
  transaction(db, () => {
    const h = loadTestHeader(db, d.testCategory, d.testId)
    assertWriteProject(db, actor, h.projectId, 'results.review')
    if (h.status !== 'SUBMITTED') {
      throw new AppError('CONFLICT', `Cannot start review from status ${h.status}`)
    }
    setTestStatus(db, d.testCategory, d.testId, 'UNDER_REVIEW')
    insertApproval(db, {
      projectId: h.projectId,
      testCategory: d.testCategory,
      testId: d.testId,
      resultId: h.currentResultId,
      action: 'REVIEW_STARTED',
      fromStatus: h.status,
      toStatus: 'UNDER_REVIEW',
      comments: d.comments,
      actedBy: actor.id
    })
    syncTestToWorkflow(db, actor, d.testCategory, d.testId)
    projectTouch(db, h.projectId)
    audit(db, {
      userId: actor.id,
      username: actor.username,
      action: 'QA_REVIEW_STARTED',
      entityType: d.testCategory === 'LAB' ? 'laboratory_tests' : 'field_tests',
      entityId: d.testId,
      projectId: h.projectId,
      testId: d.testId,
      previousValue: { status: h.status },
      newValue: { status: 'UNDER_REVIEW' },
      reason: d.comments || undefined
    })
  })
}

export function requestCorrection(db: Db, actor: SessionUser, input: z.input<typeof qaRequestCorrectionSchema>): void {
  const d = qaRequestCorrectionSchema.parse(input)
  transaction(db, () => {
    const h = loadTestHeader(db, d.testCategory, d.testId)
    assertWriteProject(db, actor, h.projectId, 'results.requestCorrection')
    if (h.status !== 'SUBMITTED' && h.status !== 'UNDER_REVIEW') {
      throw new AppError('CONFLICT', `Cannot request correction from status ${h.status}`)
    }
    setTestStatus(db, d.testCategory, d.testId, 'CORRECTION_REQUESTED')
    insertApproval(db, {
      projectId: h.projectId,
      testCategory: d.testCategory,
      testId: d.testId,
      resultId: h.currentResultId,
      action: 'CORRECTION_REQUESTED',
      fromStatus: h.status,
      toStatus: 'CORRECTION_REQUESTED',
      comments: d.comments,
      actedBy: actor.id
    })
    syncTestToWorkflow(db, actor, d.testCategory, d.testId)
    projectTouch(db, h.projectId)
    audit(db, {
      userId: actor.id,
      username: actor.username,
      action: 'QA_CORRECTION_REQUESTED',
      entityType: d.testCategory === 'LAB' ? 'laboratory_tests' : 'field_tests',
      entityId: d.testId,
      projectId: h.projectId,
      testId: d.testId,
      previousValue: { status: h.status },
      newValue: { status: 'CORRECTION_REQUESTED' },
      reason: d.comments
    })
  })
}

export function approveTest(db: Db, actor: SessionUser, input: z.input<typeof qaApproveSchema>): void {
  const d = qaApproveSchema.parse(input)
  transaction(db, () => {
    const h = loadTestHeader(db, d.testCategory, d.testId)
    assertWriteProject(db, actor, h.projectId, 'results.approve')
    if (h.status !== 'SUBMITTED' && h.status !== 'UNDER_REVIEW') {
      throw new AppError('CONFLICT', `Cannot approve test from status ${h.status}`)
    }
    if (!h.currentResultId) {
      throw new AppError('VALIDATION', 'Test must have a calculated result before approval')
    }

    const lastSubmit = db
      .prepare(
        "SELECT acted_by FROM approvals WHERE test_category = ? AND test_id = ? AND action = 'SUBMITTED' ORDER BY id DESC LIMIT 1"
      )
      .get(d.testCategory, d.testId) as { acted_by: number } | undefined

    const isOriginator =
      actor.id === h.latestEnteredBy ||
      actor.id === lastSubmit?.acted_by ||
      (h.latestEnteredBy == null && actor.id === h.technicianId)

    let usedException = false
    if (isOriginator) {
      if (!d.selfApprovalException) {
        throw new AppError('FORBIDDEN', 'Self-approval is prohibited: you cannot approve results you entered or submitted')
      }
      if (actor.role !== 'DIRECTOR') {
        throw new AppError('FORBIDDEN', 'Only a Director may invoke an authorized self-approval exception')
      }
      if (d.comments.trim().length < 5) {
        throw new AppError('VALIDATION', 'A justification (at least 5 characters) is required for a self-approval exception')
      }
      usedException = true
    }

    setTestStatus(db, d.testCategory, d.testId, 'APPROVED')
    if (d.testCategory === 'LAB' && h.sampleId != null) {
      db.prepare(
        "UPDATE samples SET status = 'TESTED', updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id = ? AND status IN ('REGISTERED','IN_TESTING')"
      ).run(h.sampleId)
    }

    insertApproval(db, {
      projectId: h.projectId,
      testCategory: d.testCategory,
      testId: d.testId,
      resultId: h.currentResultId,
      action: 'APPROVED',
      fromStatus: h.status,
      toStatus: 'APPROVED',
      comments: d.comments,
      selfApprovalException: usedException,
      actedBy: actor.id
    })
    syncTestToWorkflow(db, actor, d.testCategory, d.testId)
    enqueueSyncEvent(db, {
      organizationId: actor.organizationId ?? 1,
      laboratoryId: actor.laboratoryId ?? 1,
      projectId: h.projectId,
      entityType: d.testCategory === 'LAB' ? 'laboratory_tests' : 'field_tests',
      entityId: d.testId,
      operation: 'TRANSITION',
      payload: { fromStatus: h.status, toStatus: 'APPROVED' },
      userId: actor.id
    })
    projectTouch(db, h.projectId)
    audit(db, {
      userId: actor.id,
      username: actor.username,
      action: 'QA_APPROVED',
      entityType: d.testCategory === 'LAB' ? 'laboratory_tests' : 'field_tests',
      entityId: d.testId,
      projectId: h.projectId,
      testId: d.testId,
      previousValue: { status: h.status },
      newValue: { status: 'APPROVED', selfApprovalException: usedException },
      reason: d.comments || undefined
    })
  })
}

export function releaseTest(db: Db, actor: SessionUser, input: z.input<typeof qaReleaseSchema>): void {
  const d = qaReleaseSchema.parse(input)
  transaction(db, () => {
    const h = loadTestHeader(db, d.testCategory, d.testId)
    assertWriteProject(db, actor, h.projectId, 'reports.approve')
    if (h.status !== 'APPROVED') {
      throw new AppError('CONFLICT', `Only APPROVED tests can be released (current status: ${h.status})`)
    }
    setTestStatus(db, d.testCategory, d.testId, 'RELEASED')
    insertApproval(db, {
      projectId: h.projectId,
      testCategory: d.testCategory,
      testId: d.testId,
      resultId: h.currentResultId,
      action: 'RELEASED',
      fromStatus: h.status,
      toStatus: 'RELEASED',
      comments: d.comments,
      actedBy: actor.id
    })
    syncTestToWorkflow(db, actor, d.testCategory, d.testId)
    projectTouch(db, h.projectId)
    audit(db, {
      userId: actor.id,
      username: actor.username,
      action: 'QA_RELEASED',
      entityType: d.testCategory === 'LAB' ? 'laboratory_tests' : 'field_tests',
      entityId: d.testId,
      projectId: h.projectId,
      testId: d.testId,
      previousValue: { status: h.status },
      newValue: { status: 'RELEASED' },
      reason: d.comments || undefined
    })
  })
}

export function reopenTest(db: Db, actor: SessionUser, input: z.input<typeof qaReopenSchema>): void {
  const d = qaReopenSchema.parse(input)
  transaction(db, () => {
    const h = loadTestHeader(db, d.testCategory, d.testId)
    assertWriteProject(db, actor, h.projectId, 'reports.approve')
    if (h.status !== 'APPROVED' && h.status !== 'RELEASED') {
      throw new AppError('CONFLICT', `Only APPROVED or RELEASED tests can be reopened (current status: ${h.status})`)
    }
    setTestStatus(db, d.testCategory, d.testId, 'CORRECTION_REQUESTED')
    insertApproval(db, {
      projectId: h.projectId,
      testCategory: d.testCategory,
      testId: d.testId,
      resultId: h.currentResultId,
      action: 'REOPENED',
      fromStatus: h.status,
      toStatus: 'CORRECTION_REQUESTED',
      comments: d.reason,
      actedBy: actor.id
    })
    syncTestToWorkflow(db, actor, d.testCategory, d.testId)
    projectTouch(db, h.projectId)
    audit(db, {
      userId: actor.id,
      username: actor.username,
      action: 'QA_REOPENED',
      entityType: d.testCategory === 'LAB' ? 'laboratory_tests' : 'field_tests',
      entityId: d.testId,
      projectId: h.projectId,
      testId: d.testId,
      previousValue: { status: h.status },
      newValue: { status: 'CORRECTION_REQUESTED' },
      reason: d.reason
    })
  })
}
