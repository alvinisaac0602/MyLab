import { randomUUID } from 'node:crypto'
import type { Db } from '../db/database'
import { transaction } from '../db/database'
import type { SessionUser } from '@shared/types'
import {
  WORKFLOW_STAGES,
  type ActivityAttachmentRecord,
  type ActivityCategory,
  type ActivityDependencyRecord,
  type ActivityPriority,
  type ActivityReviewRecord,
  type ActivityStatus,
  type DependencyType,
  type NextRecommendedAction,
  type ProjectActivityRecord,
  type ProjectTestingScheduleItem,
  type ProjectWorkflowDashboard,
  type WorkflowHistoryRecord,
  type WorkflowStageKey,
  type WorkflowStageSummary
} from '@shared/workflow'
import { FIELD_TEST_LABELS } from '@shared/field'
import { LAB_TEST_LABELS, type TestWorkflowStatus } from '@shared/lab'
import type { SampleType } from '@shared/projects'
import {
  activityAttachSchema,
  activityCreateSchema,
  activityDeleteSchema,
  activityDependencyAddSchema,
  activityReorderSchema,
  activityTransitionSchema,
  activityUpdateSchema,
  sampleGenerateLabActivitiesSchema,
  workflowSetupUpdateSchema
} from '@shared/schemas-workflow'
import type { z } from 'zod'
import { AppError } from './errors'
import { assertReadProject, assertWriteProject, log, projectTouch } from './access'
import { hasPermission, requirePermission } from './permissions'
import { enqueueSyncEvent, getSyncStatus } from './sync'

interface BlueprintItem {
  code: string
  stageKey: WorkflowStageKey
  name: string
  description: string
  category: ActivityCategory
  testTypeCode?: string
  priority?: ActivityPriority
  deps?: { code: string; type: DependencyType }[]
}

const DEFAULT_TEST_PRIORITY: ActivityPriority = 'MEDIUM'

function lookupTestLabel(category: 'FIELD' | 'LABORATORY', code: string): string {
  if (category === 'FIELD') {
    return (FIELD_TEST_LABELS as Record<string, string>)[code] ?? code
  }
  return (LAB_TEST_LABELS as Record<string, string>)[code] ?? code
}

function defaultStandardEditionForTest(
  db: Db,
  testTypeCode: string | null | undefined
): { id: number | null; label: string } {
  if (!testTypeCode) return { id: null, label: '' }
  const row = db
    .prepare(
      `SELECT se.id, s.code AS std_code, se.edition_year
       FROM standard_editions se
       JOIN standards s ON s.id = se.standard_id
       WHERE se.test_type_code = ? AND se.is_active = 1 AND se.verification_status = 'VERIFIED'
       ORDER BY se.id ASC LIMIT 1`
    )
    .get(testTypeCode) as { id: number; std_code: string; edition_year: string } | undefined
  if (!row) return { id: null, label: '' }
  return { id: row.id, label: `${row.std_code}:${row.edition_year}` }
}

/**
 * Generates an intelligent, project-type-tailored 7-stage activity blueprint combined with
 * any explicit items in the project's testing schedule. Independent lab/field streams run in
 * parallel; downstream stages carry explicit prerequisites without unnecessary sequential locks.
 */
export function buildWorkflowBlueprint(
  projectType: string,
  schedule: ProjectTestingScheduleItem[]
): BlueprintItem[] {
  const items: BlueprintItem[] = [
    {
      code: 'WF-1.1',
      stageKey: 'PROJECT_SETUP',
      name: 'Define Scope, Standards & Testing Schedule',
      description: 'Confirm project scope of work, client requirements, applicable test standards and acceptance criteria.',
      category: 'SETUP',
      priority: 'HIGH'
    },
    {
      code: 'WF-1.2',
      stageKey: 'PROJECT_SETUP',
      name: 'Register Site Locations & Investigation Points',
      description: 'Record site coordinates, elevations, test pits and planned borehole locations.',
      category: 'SETUP',
      priority: 'HIGH',
      deps: [{ code: 'WF-1.1', type: 'FINISH_TO_START' }]
    }
  ]

  const fieldTests: { code: string; testType: string; name: string }[] = []
  const labTests: { code: string; testType: string; name: string }[] = []
  let samplingPrompt = 'Collect & Register Investigation Samples'
  let samplingDesc = 'Assign unique sample IDs, depths, collection dates, origins and laboratory receipt.'

  switch (projectType) {
    case 'Geotechnical Investigation':
      fieldTests.push(
        { code: 'WF-2.1', testType: 'SPT', name: 'Standard Penetration Test (SPT) Programme' },
        { code: 'WF-2.2', testType: 'DCP', name: 'Dynamic Cone Penetrometer (DCP) Profiling' }
      )
      samplingPrompt = 'Collect Borehole / SPT Split-Spoon & Undisturbed Samples'
      labTests.push(
        { code: 'WF-4.1', testType: 'MOISTURE_CONTENT', name: 'Natural Moisture Content Determination' },
        { code: 'WF-4.2', testType: 'SIEVE_ANALYSIS', name: 'Soil Particle Size Distribution (Sieve Analysis)' },
        { code: 'WF-4.3', testType: 'ATTERBERG_LIMITS', name: 'Atterberg Limits (LL, PL & PI)' },
        { code: 'WF-4.4', testType: 'SPECIFIC_GRAVITY', name: 'Specific Gravity of Soil Solids' },
        { code: 'WF-4.5', testType: 'UCS', name: 'Unconfined Compressive Strength (UCS)' }
      )
      break
    case 'Road and Pavement':
      fieldTests.push(
        { code: 'WF-2.1', testType: 'DCP', name: 'Route DCP Subgrade & Pavement Profiling' },
        { code: 'WF-2.2', testType: 'FDT', name: 'In-Situ Field Density (Sand Replacement FDT)' }
      )
      samplingPrompt = 'Collect Subgrade, Subbase & Borrow Material Bulk Samples'
      labTests.push(
        { code: 'WF-4.1', testType: 'SIEVE_ANALYSIS', name: 'Pavement Material Gradation (Sieve Analysis)' },
        { code: 'WF-4.2', testType: 'ATTERBERG_LIMITS', name: 'Plasticity / Atterberg Limits' },
        { code: 'WF-4.3', testType: 'PROCTOR', name: 'Heavy / Modified Proctor Compaction (MDD & OMC)' },
        { code: 'WF-4.4', testType: 'CBR', name: 'Soaked / Unsoaked California Bearing Ratio (CBR)' }
      )
      break
    case 'Building Foundation':
      fieldTests.push(
        { code: 'WF-2.1', testType: 'SPT', name: 'Foundation Borehole SPT Profiling' },
        { code: 'WF-2.2', testType: 'FDT', name: 'Bearing Stratum In-Situ Density Check' }
      )
      samplingPrompt = 'Register Foundation Core, Disturbed & Undisturbed Samples'
      labTests.push(
        { code: 'WF-4.1', testType: 'MOISTURE_CONTENT', name: 'Moisture Content Testing' },
        { code: 'WF-4.2', testType: 'SIEVE_ANALYSIS', name: 'Foundation Soil Gradation Analysis' },
        { code: 'WF-4.3', testType: 'ATTERBERG_LIMITS', name: 'Atterberg Consistency Limits' },
        { code: 'WF-4.4', testType: 'UCS', name: 'Foundation Bearing Cohesion (UCS)' }
      )
      break
    case 'Concrete Quality Control':
      fieldTests.push({
        code: 'WF-2.1',
        testType: 'REBOUND_HAMMER',
        name: 'Structural Concrete Rebound Hammer Survey'
      })
      samplingPrompt = 'Register Concrete Cubes, Fine & Coarse Aggregate Samples'
      samplingDesc = 'Log cast date, mix grade, curing receipt date and assign laboratory technician.'
      labTests.push(
        { code: 'WF-4.1', testType: 'CUBE_CRUSHING', name: 'Concrete Cube Compressive Strength Crushing' },
        { code: 'WF-4.2', testType: 'FA_SIEVE_ANALYSIS', name: 'Fine Aggregate Sieve Analysis' },
        { code: 'WF-4.3', testType: 'CA_SIEVE_ANALYSIS', name: 'Coarse Aggregate Sieve Analysis' },
        { code: 'WF-4.4', testType: 'CA_AIV', name: 'Coarse Aggregate Impact Value (AIV)' },
        { code: 'WF-4.5', testType: 'CA_FLAKINESS', name: 'Coarse Aggregate Flakiness Index' }
      )
      break
    case 'Earthworks':
      fieldTests.push(
        { code: 'WF-2.1', testType: 'FDT', name: 'Compacted Layer Field Density Verification (FDT)' },
        { code: 'WF-2.2', testType: 'DCP', name: 'Subgrade Uniformity DCP Check' }
      )
      samplingPrompt = 'Collect Borrow Pit & Compacted Fill Samples'
      labTests.push(
        { code: 'WF-4.1', testType: 'MOISTURE_CONTENT', name: 'Fill Moisture Content Check' },
        { code: 'WF-4.2', testType: 'PROCTOR', name: 'Proctor Compaction Reference (MDD & OMC)' },
        { code: 'WF-4.3', testType: 'SIEVE_ANALYSIS', name: 'Fill Material Sieve Classification' },
        { code: 'WF-4.4', testType: 'CBR', name: 'Bearing Ratio Verification (CBR)' }
      )
      break
    case 'Materials Testing':
      // Materials Testing projects typically receive delivered samples directly without mandatory field tests
      samplingPrompt = 'Receive & Register Delivered Material Samples'
      labTests.push(
        { code: 'WF-4.1', testType: 'SIEVE_ANALYSIS', name: 'Particle Size Distribution (Sieve Analysis)' },
        { code: 'WF-4.2', testType: 'MOISTURE_CONTENT', name: 'Moisture Content Determination' },
        { code: 'WF-4.3', testType: 'SPECIFIC_GRAVITY', name: 'Specific Gravity Determination' }
      )
      break
    default:
      fieldTests.push({
        code: 'WF-2.1',
        testType: 'DCP',
        name: 'Field Investigation Execution'
      })
      labTests.push(
        { code: 'WF-4.1', testType: 'MOISTURE_CONTENT', name: 'Baseline Laboratory Classification Test' }
      )
      break
  }

  // Merge user-configured testingSchedule items without duplicating default testTypeCodes
  let fieldSeq = fieldTests.length + 1
  let labSeq = labTests.length + 1
  for (const sched of schedule) {
    if (sched.testCategory === 'FIELD') {
      if (!fieldTests.some((f) => f.testType === sched.testTypeCode)) {
        fieldTests.push({
          code: `WF-2.${fieldSeq++}`,
          testType: sched.testTypeCode,
          name: `${lookupTestLabel('FIELD', sched.testTypeCode)} (Scheduled)`
        })
      }
    } else {
      if (!labTests.some((l) => l.testType === sched.testTypeCode)) {
        labTests.push({
          code: `WF-4.${labSeq++}`,
          testType: sched.testTypeCode,
          name: `${lookupTestLabel('LABORATORY', sched.testTypeCode)} (Scheduled)`
        })
      }
    }
  }

  for (const f of fieldTests) {
    items.push({
      code: f.code,
      stageKey: 'FIELD_INVESTIGATIONS',
      name: f.name,
      description: `Execute ${lookupTestLabel('FIELD', f.testType)}, enter measurements, compute results and submit for QA review.`,
      category: 'FIELD',
      testTypeCode: f.testType,
      priority: 'HIGH',
      deps: [{ code: 'WF-1.2', type: 'FINISH_TO_START' }]
    })
  }

  // Sampling can start once project/site setup is initiated or field tests begin;
  // do not block ALL sampling/lab tests on every field test so parallel work proceeds smoothly.
  items.push({
    code: 'WF-3.1',
    stageKey: 'SAMPLE_COLLECTION',
    name: samplingPrompt,
    description: samplingDesc,
    category: 'SAMPLING',
    priority: 'HIGH',
    deps: [{ code: 'WF-1.1', type: 'FINISH_TO_START' }]
  })

  for (const l of labTests) {
    items.push({
      code: l.code,
      stageKey: 'LABORATORY_TESTING',
      name: l.name,
      description: `Perform ${lookupTestLabel('LABORATORY', l.testType)} on registered project sample(s), verify calculations and submit.`,
      category: 'LABORATORY',
      testTypeCode: l.testType,
      priority: DEFAULT_TEST_PRIORITY,
      deps: [{ code: 'WF-3.1', type: 'SAMPLE_REGISTERED' }]
    })
  }

  const qaDeps: { code: string; type: DependencyType }[] = [
    ...fieldTests.map((f) => ({ code: f.code, type: 'FIELD_COMPLETED' as DependencyType })),
    ...labTests.map((l) => ({ code: l.code, type: 'FINISH_TO_START' as DependencyType }))
  ]

  items.push({
    code: 'WF-5.1',
    stageKey: 'QUALITY_ASSURANCE',
    name: 'Technical QA Review & Results Approval',
    description: 'Validate calculation completeness, verify standard compliance & non-conformities, and approve or return results.',
    category: 'QA',
    priority: 'HIGH',
    deps: qaDeps.length > 0 ? qaDeps : [{ code: 'WF-3.1', type: 'SAMPLE_REGISTERED' }]
  })

  items.push({
    code: 'WF-6.1',
    stageKey: 'ENGINEERING_ANALYSIS',
    name: 'Combined Engineering Interpretation & Assessment',
    description: 'Synthesize approved field and laboratory results (USCS, specifications, charts) and record engineer recommendations.',
    category: 'ANALYSIS',
    priority: 'HIGH',
    deps: [{ code: 'WF-5.1', type: 'FINISH_TO_START' }]
  })

  items.push({
    code: 'WF-7.1',
    stageKey: 'FINAL_REPORT',
    name: 'Compile & Authorize Final Project Report',
    description: 'Generate consolidated engineering PDF report from approved project data, QA approvals and engineer analysis.',
    category: 'REPORTING',
    priority: 'CRITICAL',
    deps: [{ code: 'WF-6.1', type: 'FINISH_TO_START' }]
  })

  return items
}

function parseJsonArray<T>(raw: string | null | undefined): T[] {
  if (!raw) return []
  try {
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? (parsed as T[]) : []
  } catch {
    return []
  }
}

function appendHistory(
  db: Db,
  p: {
    projectId: number
    workflowId: number
    activityId?: number | null
    eventType: string
    fromStatus?: string | null
    toStatus?: string | null
    details?: unknown
    actedBy?: number | null
  }
): void {
  db.prepare(
    `INSERT INTO workflow_history (project_id, workflow_id, activity_id, event_type, from_status, to_status, details_json, acted_by)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    p.projectId,
    p.workflowId,
    p.activityId ?? null,
    p.eventType,
    p.fromStatus ?? null,
    p.toStatus ?? null,
    JSON.stringify(p.details ?? {}),
    p.actedBy ?? null
  )
}

/**
 * Ensures a project has its 7 workflow stages and tailored activities. Safe to invoke inside an existing SQLite transaction.
 */
export function ensureProjectWorkflowInTx(db: Db, actor: SessionUser | null, projectId: number): number {
  const existing = db
    .prepare('SELECT id FROM project_workflows WHERE project_id = ?')
    .get(projectId) as { id: number } | undefined
  if (existing) return existing.id

  const proj = db
    .prepare(
      `SELECT id, organization_id, laboratory_id, project_type, testing_schedule_json,
              consulting_engineer_id, created_by
       FROM projects WHERE id = ?`
    )
    .get(projectId) as
    | {
        id: number
        organization_id: number
        laboratory_id: number
        project_type: string
        testing_schedule_json: string
        consulting_engineer_id: number | null
        created_by: number | null
      }
    | undefined
  if (!proj) throw new AppError('NOT_FOUND', 'Project not found')

  const schedule = parseJsonArray<ProjectTestingScheduleItem>(proj.testing_schedule_json)
  const createdBy = actor?.id ?? proj.created_by ?? null

  const wfId = Number(
    db
      .prepare(
        `INSERT INTO project_workflows (project_id, organization_id, laboratory_id, template_type, sync_uuid, created_by)
         VALUES (?, ?, ?, ?, ?, ?)`
      )
      .run(projectId, proj.organization_id, proj.laboratory_id, proj.project_type, randomUUID(), createdBy)
      .lastInsertRowid
  )

  const stageIds = new Map<WorkflowStageKey, number>()
  const insStage = db.prepare(
    `INSERT INTO workflow_stages (workflow_id, project_id, stage_number, stage_key, title, description, sort_order, sync_uuid)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  )
  for (const s of WORKFLOW_STAGES) {
    const sid = Number(
      insStage.run(wfId, projectId, s.stageNumber, s.stageKey, s.title, s.description, s.stageNumber, randomUUID())
        .lastInsertRowid
    )
    stageIds.set(s.stageKey, sid)
  }

  const blueprint = buildWorkflowBlueprint(proj.project_type, schedule)
  const codeToId = new Map<string, number>()
  const insAct = db.prepare(
    `INSERT INTO project_activities
     (workflow_id, stage_id, project_id, organization_id, laboratory_id, activity_code, name, description, category,
      test_type_code, standard_edition_id, standard_label, responsible_engineer_id, priority, status, sort_order, is_auto_generated, sync_uuid, created_by)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'NOT_STARTED', ?, 1, ?, ?)`
  )

  blueprint.forEach((b, idx) => {
    const std = defaultStandardEditionForTest(db, b.testTypeCode)
    const stageId = stageIds.get(b.stageKey)!
    const aid = Number(
      insAct.run(
        wfId,
        stageId,
        projectId,
        proj.organization_id,
        proj.laboratory_id,
        b.code,
        b.name,
        b.description,
        b.category,
        b.testTypeCode ?? null,
        std.id,
        std.label,
        proj.consulting_engineer_id ?? null,
        b.priority ?? 'MEDIUM',
        (idx + 1) * 10,
        randomUUID(),
        createdBy
      ).lastInsertRowid
    )
    codeToId.set(b.code, aid)
  })

  const insDep = db.prepare(
    `INSERT OR IGNORE INTO activity_dependencies (project_id, activity_id, depends_on_activity_id, dependency_type)
     VALUES (?, ?, ?, ?)`
  )
  for (const b of blueprint) {
    if (!b.deps || b.deps.length === 0) continue
    const aid = codeToId.get(b.code)!
    for (const d of b.deps) {
      const depId = codeToId.get(d.code)
      if (depId && depId !== aid) {
        insDep.run(projectId, aid, depId, d.type)
      }
    }
  }

  appendHistory(db, {
    projectId,
    workflowId: wfId,
    eventType: 'WORKFLOW_GENERATED',
    details: { templateType: proj.project_type, activityCount: blueprint.length },
    actedBy: createdBy
  })

  enqueueSyncEvent(db, {
    organizationId: proj.organization_id,
    laboratoryId: proj.laboratory_id,
    projectId,
    entityType: 'project_workflows',
    entityId: wfId,
    operation: 'CREATE',
    payload: { projectId, templateType: proj.project_type, activityCount: blueprint.length },
    userId: createdBy
  })

  return wfId
}

export function ensureProjectWorkflow(db: Db, actor: SessionUser, projectId: number): number {
  const existing = db.prepare('SELECT id FROM project_workflows WHERE project_id = ?').get(projectId) as
    | { id: number }
    | undefined
  if (existing) return existing.id
  return transaction(db, () => ensureProjectWorkflowInTx(db, actor, projectId))
}

function evaluateDependencySatisfied(
  dep: { dependency_type: DependencyType; upstream_status: ActivityStatus; upstream_sample_id: number | null },
  activity: { sample_id: number | null },
  projectSampleCount: number
): boolean {
  if (dep.dependency_type === 'SAMPLE_REGISTERED') {
    return (
      dep.upstream_status === 'APPROVED' ||
      dep.upstream_status === 'SUBMITTED' ||
      dep.upstream_status === 'UNDER_REVIEW' ||
      activity.sample_id != null ||
      projectSampleCount > 0
    )
  }
  if (dep.dependency_type === 'FIELD_COMPLETED') {
    return dep.upstream_status === 'SUBMITTED' || dep.upstream_status === 'UNDER_REVIEW' || dep.upstream_status === 'APPROVED'
  }
  return dep.upstream_status === 'APPROVED'
}

export function getProjectWorkflow(db: Db, user: SessionUser, projectId: number): ProjectWorkflowDashboard {
  assertReadProject(db, user, projectId)
  ensureProjectWorkflow(db, user, projectId)

  const wf = db
    .prepare(
      `SELECT id, project_id, organization_id, laboratory_id, template_type, version, status
       FROM project_workflows WHERE project_id = ?`
    )
    .get(projectId) as {
    id: number
    project_id: number
    organization_id: number
    laboratory_id: number
    template_type: string
    version: number
    status: 'ACTIVE' | 'COMPLETED' | 'ARCHIVED'
  }

  const stageRows = db
    .prepare(
      `SELECT id, stage_number, stage_key, title, description, is_enabled, sort_order
       FROM workflow_stages WHERE workflow_id = ? ORDER BY sort_order, stage_number`
    )
    .all(wf.id) as unknown as {
    id: number
    stage_number: number
    stage_key: WorkflowStageKey
    title: string
    description: string
    is_enabled: number
    sort_order: number
  }[]

  const actRows = db
    .prepare(
      `SELECT pa.*,
              ws.stage_number, ws.stage_key,
              ut.full_name AS assigned_technician_name,
              ue.full_name AS responsible_engineer_name,
              l.name AS location_name,
              b.reference AS borehole_reference,
              ft.test_reference AS field_test_reference,
              ft.status AS field_test_status,
              s.reference AS sample_reference,
              s.sample_type AS sample_type,
              lt.test_reference AS lab_test_reference,
              lt.status AS lab_test_status,
              r.report_reference AS report_reference
       FROM project_activities pa
       JOIN workflow_stages ws ON ws.id = pa.stage_id
       LEFT JOIN users ut ON ut.id = pa.assigned_technician_id
       LEFT JOIN users ue ON ue.id = pa.responsible_engineer_id
       LEFT JOIN locations l ON l.id = pa.location_id
       LEFT JOIN boreholes b ON b.id = pa.borehole_id
       LEFT JOIN field_tests ft ON ft.id = pa.field_test_id
       LEFT JOIN samples s ON s.id = pa.sample_id
       LEFT JOIN laboratory_tests lt ON lt.id = pa.lab_test_id
       LEFT JOIN reports r ON r.id = pa.report_id
       WHERE pa.workflow_id = ?
       ORDER BY ws.stage_number, pa.sort_order, pa.id`
    )
    .all(wf.id) as unknown as {
    id: number
    workflow_id: number
    stage_id: number
    stage_number: number
    stage_key: WorkflowStageKey
    project_id: number
    activity_code: string
    name: string
    description: string
    category: ActivityCategory
    test_type_code: string | null
    standard_edition_id: number | null
    standard_label: string
    assigned_technician_id: number | null
    assigned_technician_name: string | null
    responsible_engineer_id: number | null
    responsible_engineer_name: string | null
    location_id: number | null
    location_name: string | null
    borehole_id: number | null
    borehole_reference: string | null
    field_test_id: number | null
    field_test_reference: string | null
    field_test_status: string | null
    sample_id: number | null
    sample_reference: string | null
    sample_type: string | null
    lab_test_id: number | null
    lab_test_reference: string | null
    lab_test_status: string | null
    report_id: number | null
    report_reference: string | null
    start_date: string | null
    due_date: string | null
    priority: ActivityPriority
    status: ActivityStatus
    observations: string
    results_summary: string
    rejection_reason: string
    sort_order: number
    is_auto_generated: number
    created_at: string
    updated_at: string
  }[]

  const depRows = db
    .prepare(
      `SELECT ad.id, ad.activity_id, ad.depends_on_activity_id, ad.dependency_type,
              up.activity_code AS upstream_code, up.name AS upstream_name,
              up.status AS upstream_status, up.sample_id AS upstream_sample_id
       FROM activity_dependencies ad
       JOIN project_activities up ON up.id = ad.depends_on_activity_id
       WHERE ad.project_id = ?`
    )
    .all(projectId) as unknown as {
    id: number
    activity_id: number
    depends_on_activity_id: number
    dependency_type: DependencyType
    upstream_code: string
    upstream_name: string
    upstream_status: ActivityStatus
    upstream_sample_id: number | null
  }[]

  const revRows = db
    .prepare(
      `SELECT ar.*, u.full_name AS acted_by_name
       FROM activity_reviews ar
       JOIN users u ON u.id = ar.acted_by
       WHERE ar.project_id = ?
       ORDER BY ar.id DESC`
    )
    .all(projectId) as unknown as {
    id: number
    activity_id: number
    action: ActivityReviewRecord['action']
    from_status: ActivityStatus
    to_status: ActivityStatus
    comments: string
    rejection_reason: string
    acted_by: number
    acted_by_name: string
    acted_at: string
  }[]

  const attRows = db
    .prepare(
      `SELECT aa.activity_id, a.id AS attachment_id, a.file_name, a.entity_type, a.size_bytes, a.uploaded_at
       FROM activity_attachments aa
       JOIN attachments a ON a.id = aa.attachment_id
       WHERE a.project_id = ? AND a.deleted_at IS NULL
       ORDER BY a.id DESC`
    )
    .all(projectId) as unknown as {
    activity_id: number
    attachment_id: number
    file_name: string
    entity_type: string
    size_bytes: number
    uploaded_at: string
  }[]

  const histRows = db
    .prepare(
      `SELECT wh.*, pa.activity_code, pa.name AS activity_name, u.full_name AS acted_by_name
       FROM workflow_history wh
       LEFT JOIN project_activities pa ON pa.id = wh.activity_id
       LEFT JOIN users u ON u.id = wh.acted_by
       WHERE wh.project_id = ?
       ORDER BY wh.id DESC
       LIMIT 100`
    )
    .all(projectId) as unknown as {
    id: number
    project_id: number
    workflow_id: number
    activity_id: number | null
    activity_code: string | null
    activity_name: string | null
    event_type: string
    from_status: string | null
    to_status: string | null
    details_json: string
    acted_by: number | null
    acted_by_name: string | null
    acted_at: string
  }[]

  const projectSampleCount = (
    db.prepare("SELECT COUNT(*) AS c FROM samples WHERE project_id = ? AND status <> 'DISPOSED'").get(projectId) as { c: number }
  ).c

  const depsByAct = new Map<number, ActivityDependencyRecord[]>()
  const blockingByAct = new Map<number, string[]>()

  for (const r of actRows) {
    depsByAct.set(r.id, [])
    blockingByAct.set(r.id, [])
  }
  const actMap = new Map(actRows.map((a) => [a.id, a]))

  for (const d of depRows) {
    const act = actMap.get(d.activity_id)
    if (!act) continue
    const satisfied = evaluateDependencySatisfied(d, act, projectSampleCount)
    depsByAct.get(d.activity_id)!.push({
      id: d.id,
      activityId: d.activity_id,
      dependsOnActivityId: d.depends_on_activity_id,
      dependsOnCode: d.upstream_code,
      dependsOnName: d.upstream_name,
      dependsOnStatus: d.upstream_status,
      dependencyType: d.dependency_type,
      satisfied
    })
    if (!satisfied) {
      blockingByAct.get(d.activity_id)!.push(
        d.dependency_type === 'SAMPLE_REGISTERED'
          ? `Register at least one project sample or complete "${d.upstream_name}"`
          : `Requires "${d.upstream_name}" (${d.upstream_code})`
      )
    }
  }

  const revByAct = new Map<number, ActivityReviewRecord[]>()
  for (const r of revRows) {
    const list = revByAct.get(r.activity_id) ?? []
    list.push({
      id: r.id,
      activityId: r.activity_id,
      action: r.action,
      fromStatus: r.from_status,
      toStatus: r.to_status,
      comments: r.comments,
      rejectionReason: r.rejection_reason,
      actedBy: r.acted_by,
      actedByName: r.acted_by_name,
      actedAt: r.acted_at
    })
    revByAct.set(r.activity_id, list)
  }

  const attByAct = new Map<number, ActivityAttachmentRecord[]>()
  for (const a of attRows) {
    const list = attByAct.get(a.activity_id) ?? []
    list.push({
      attachmentId: a.attachment_id,
      fileName: a.file_name,
      entityType: a.entity_type,
      sizeBytes: a.size_bytes,
      uploadedAt: a.uploaded_at
    })
    attByAct.set(a.activity_id, list)
  }

  const activities: ProjectActivityRecord[] = actRows.map((r) => {
    const blockingReasons = blockingByAct.get(r.id) ?? []
    return {
      id: r.id,
      workflowId: r.workflow_id,
      stageId: r.stage_id,
      stageNumber: r.stage_number,
      stageKey: r.stage_key,
      projectId: r.project_id,
      activityCode: r.activity_code,
      name: r.name,
      description: r.description,
      category: r.category,
      testTypeCode: r.test_type_code,
      standardEditionId: r.standard_edition_id,
      standardLabel: r.standard_label,
      assignedTechnicianId: r.assigned_technician_id,
      assignedTechnicianName: r.assigned_technician_name,
      responsibleEngineerId: r.responsible_engineer_id,
      responsibleEngineerName: r.responsible_engineer_name,
      locationId: r.location_id,
      locationName: r.location_name,
      boreholeId: r.borehole_id,
      boreholeReference: r.borehole_reference,
      fieldTestId: r.field_test_id,
      fieldTestReference: r.field_test_reference,
      fieldTestStatus: r.field_test_status,
      sampleId: r.sample_id,
      sampleReference: r.sample_reference,
      sampleType: r.sample_type,
      labTestId: r.lab_test_id,
      labTestReference: r.lab_test_reference,
      labTestStatus: r.lab_test_status,
      reportId: r.report_id,
      reportReference: r.report_reference,
      startDate: r.start_date,
      dueDate: r.due_date,
      priority: r.priority,
      status: r.status,
      observations: r.observations,
      resultsSummary: r.results_summary,
      rejectionReason: r.rejection_reason,
      sortOrder: r.sort_order,
      isAutoGenerated: !!r.is_auto_generated,
      isBlocked: blockingReasons.length > 0 && r.status !== 'APPROVED',
      blockingReasons,
      dependencies: depsByAct.get(r.id) ?? [],
      reviews: revByAct.get(r.id) ?? [],
      attachments: attByAct.get(r.id) ?? [],
      createdAt: r.created_at,
      updatedAt: r.updated_at
    }
  })

  const stages: WorkflowStageSummary[] = stageRows.map((s) => {
    const stageActs = activities.filter((a) => a.stageId === s.id)
    const totalCount = stageActs.length
    const completedCount = stageActs.filter((a) => a.status === 'APPROVED').length
    const inProgressCount = stageActs.filter((a) => a.status === 'IN_PROGRESS' || a.status === 'REJECTED').length
    const awaitingReviewCount = stageActs.filter((a) => a.status === 'SUBMITTED' || a.status === 'UNDER_REVIEW').length
    const pendingCount = stageActs.filter((a) => a.status === 'NOT_STARTED' || a.status === 'ASSIGNED').length
    const blockedCount = stageActs.filter((a) => a.isBlocked).length
    const progressPct = totalCount > 0 ? Math.round((completedCount / totalCount) * 100) : 0
    return {
      id: s.id,
      stageNumber: s.stage_number,
      stageKey: s.stage_key,
      title: s.title,
      description: s.description,
      isEnabled: !!s.is_enabled,
      totalCount,
      completedCount,
      inProgressCount,
      awaitingReviewCount,
      pendingCount,
      blockedCount,
      progressPct,
      activities: stageActs
    }
  })

  const total = activities.length
  const completed = activities.filter((a) => a.status === 'APPROVED').length
  const pending = activities.filter((a) => a.status === 'NOT_STARTED' || a.status === 'ASSIGNED').length
  const inProgress = activities.filter((a) => a.status === 'IN_PROGRESS' || a.status === 'REJECTED').length
  const awaitingReview = activities.filter((a) => a.status === 'SUBMITTED' || a.status === 'UNDER_REVIEW').length
  const blocked = activities.filter((a) => a.isBlocked).length
  const overallCompletionPct = total > 0 ? Math.round((completed / total) * 100) : 0

  const nextRecommendedAction = pickNextRecommendedAction(stages, activities, user)

  const history: WorkflowHistoryRecord[] = histRows.map((h) => ({
    id: h.id,
    projectId: h.project_id,
    workflowId: h.workflow_id,
    activityId: h.activity_id,
    activityCode: h.activity_code,
    activityName: h.activity_name,
    eventType: h.event_type,
    fromStatus: h.from_status,
    toStatus: h.to_status,
    details: h.details_json,
    actedBy: h.acted_by,
    actedByName: h.acted_by_name,
    actedAt: h.acted_at
  }))

  return {
    workflowId: wf.id,
    projectId,
    organizationId: wf.organization_id,
    laboratoryId: wf.laboratory_id,
    templateType: wf.template_type,
    version: wf.version,
    status: total > 0 && completed === total ? 'COMPLETED' : wf.status,
    overallCompletionPct,
    counts: { total, completed, pending, inProgress, awaitingReview, blocked },
    stages,
    nextRecommendedAction,
    history,
    syncStatus: getSyncStatus(db, user, projectId)
  }
}

function routeForActivity(a: ProjectActivityRecord): string | null {
  if (a.labTestId) return `/laboratory/${a.labTestId}`
  if (a.fieldTestId) return `/field/${a.fieldTestId}`
  return null
}

function pickNextRecommendedAction(
  stages: WorkflowStageSummary[],
  activities: ProjectActivityRecord[],
  user: SessionUser
): NextRecommendedAction | null {
  const stageMap = new Map(stages.map((s) => [s.stageNumber, s]))
  const canReview = hasPermission(user, 'results.approve') || hasPermission(user, 'results.review')

  const unblocked = activities.filter((a) => !a.isBlocked && a.status !== 'APPROVED')
  if (unblocked.length === 0) return null

  const candidate =
    unblocked.find((a) => a.status === 'REJECTED') ??
    (canReview ? unblocked.find((a) => a.status === 'UNDER_REVIEW' || a.status === 'SUBMITTED') : undefined) ??
    unblocked.find((a) => a.status === 'IN_PROGRESS') ??
    unblocked.find((a) => a.status === 'ASSIGNED') ??
    unblocked.find((a) => a.status === 'NOT_STARTED') ??
    unblocked[0]

  const stage = stageMap.get(candidate.stageNumber)
  let actionLabel = 'Continue Activity'
  let rationale = 'Next ready activity in the project workflow.'
  if (candidate.status === 'REJECTED') {
    actionLabel = 'Address Rejection & Resubmit'
    rationale = candidate.rejectionReason
      ? `Returned for correction: ${candidate.rejectionReason}`
      : 'Activity was returned for correction and is ready for rework.'
  } else if (candidate.status === 'SUBMITTED' || candidate.status === 'UNDER_REVIEW') {
    actionLabel = 'Review & Approve'
    rationale = 'Submitted results are waiting in quality assurance review.'
  } else if (candidate.status === 'IN_PROGRESS') {
    actionLabel = candidate.labTestId || candidate.fieldTestId ? 'Open Test Data & Submit' : 'Complete & Submit'
    rationale = 'Activity is currently in progress.'
  } else if (candidate.status === 'ASSIGNED') {
    actionLabel = 'Start Execution'
    rationale = candidate.assignedTechnicianName
      ? `Assigned to ${candidate.assignedTechnicianName} and ready to begin.`
      : 'Assigned and ready to begin.'
  } else {
    actionLabel = 'Begin Step'
    rationale = 'Prerequisites satisfied; ready to assign or start.'
  }

  return {
    activityId: candidate.id,
    activityCode: candidate.activityCode,
    activityName: candidate.name,
    stageNumber: candidate.stageNumber,
    stageKey: candidate.stageKey,
    stageTitle: stage?.title ?? `Stage ${candidate.stageNumber}`,
    category: candidate.category,
    status: candidate.status,
    actionLabel,
    rationale,
    routePath: routeForActivity(candidate)
  }
}

function nextActivityCode(db: Db, projectId: number, stageNumber: number): string {
  const prefix = `WF-${stageNumber}.`
  const rows = db
    .prepare('SELECT activity_code FROM project_activities WHERE project_id = ? AND activity_code LIKE ?')
    .all(projectId, `${prefix}%`) as { activity_code: string }[]
  let maxN = 0
  for (const r of rows) {
    const suffix = Number(r.activity_code.slice(prefix.length))
    if (Number.isFinite(suffix) && suffix > maxN) maxN = suffix
  }
  return `${prefix}${maxN + 1}`
}

function wouldCreateCycle(db: Db, projectId: number, activityId: number, dependsOnId: number): boolean {
  const edges = db
    .prepare('SELECT activity_id, depends_on_activity_id FROM activity_dependencies WHERE project_id = ?')
    .all(projectId) as { activity_id: number; depends_on_activity_id: number }[]
  const adj = new Map<number, number[]>()
  for (const e of edges) {
    const list = adj.get(e.activity_id) ?? []
    list.push(e.depends_on_activity_id)
    adj.set(e.activity_id, list)
  }
  // If dependsOnId can already reach activityId through existing upstream dependencies, adding activityId -> dependsOnId creates a cycle.
  const visited = new Set<number>()
  const stack = [dependsOnId]
  while (stack.length > 0) {
    const cur = stack.pop()!
    if (cur === activityId) return true
    if (visited.has(cur)) continue
    visited.add(cur)
    for (const nxt of adj.get(cur) ?? []) stack.push(nxt)
  }
  return false
}

export function updateProjectSetup(
  db: Db,
  actor: SessionUser,
  input: z.input<typeof workflowSetupUpdateSchema>
): ProjectWorkflowDashboard {
  const d = workflowSetupUpdateSchema.parse(input)
  transaction(db, () => {
    const canManage = hasPermission(actor, 'workflow.manage') || hasPermission(actor, 'projects.edit')
    if (!canManage) throw new AppError('FORBIDDEN', 'You do not have permission to update project setup')
    assertWriteProject(db, actor, d.projectId, hasPermission(actor, 'workflow.manage') ? 'workflow.manage' : 'projects.edit')
    const wfId = ensureProjectWorkflowInTx(db, actor, d.projectId)

    db.prepare(
      `UPDATE projects
       SET scope_of_work = ?, client_requirements = ?, applicable_standards_json = ?,
           testing_schedule_json = ?, project_specifications = ?,
           updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')
       WHERE id = ?`
    ).run(
      d.scopeOfWork,
      d.clientRequirements,
      JSON.stringify(d.applicableStandards),
      JSON.stringify(d.testingSchedule),
      d.projectSpecifications,
      d.projectId
    )

    if (d.syncScheduledActivities && d.testingSchedule.length > 0) {
      const stages = db
        .prepare('SELECT id, stage_key, stage_number FROM workflow_stages WHERE workflow_id = ?')
        .all(wfId) as { id: number; stage_key: WorkflowStageKey; stage_number: number }[]
      const stageByKey = new Map(stages.map((s) => [s.stage_key, s]))
      const proj = db
        .prepare('SELECT organization_id, laboratory_id, consulting_engineer_id FROM projects WHERE id = ?')
        .get(d.projectId) as { organization_id: number; laboratory_id: number; consulting_engineer_id: number | null }

      const existingTypes = new Set(
        (
          db
            .prepare('SELECT test_type_code FROM project_activities WHERE project_id = ? AND test_type_code IS NOT NULL')
            .all(d.projectId) as { test_type_code: string }[]
        ).map((x) => x.test_type_code)
      )
      const sampleStageAct = db
        .prepare("SELECT id FROM project_activities WHERE project_id = ? AND category = 'SAMPLING' ORDER BY id ASC LIMIT 1")
        .get(d.projectId) as { id: number } | undefined
      const qaAct = db
        .prepare("SELECT id FROM project_activities WHERE project_id = ? AND category = 'QA' ORDER BY id ASC LIMIT 1")
        .get(d.projectId) as { id: number } | undefined

      for (const item of d.testingSchedule) {
        if (existingTypes.has(item.testTypeCode)) continue
        existingTypes.add(item.testTypeCode)
        const isField = item.testCategory === 'FIELD'
        const stage = stageByKey.get(isField ? 'FIELD_INVESTIGATIONS' : 'LABORATORY_TESTING')
        if (!stage) continue
        const code = nextActivityCode(db, d.projectId, stage.stage_number)
        const std = defaultStandardEditionForTest(db, item.testTypeCode)
        const stdLabel = item.standardLabel || std.label
        const label = lookupTestLabel(item.testCategory, item.testTypeCode)
        const aid = Number(
          db
            .prepare(
              `INSERT INTO project_activities
               (workflow_id, stage_id, project_id, organization_id, laboratory_id, activity_code, name, description,
                category, test_type_code, standard_edition_id, standard_label, responsible_engineer_id, priority, status, sort_order, is_auto_generated, sync_uuid, created_by)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'MEDIUM', 'NOT_STARTED', 900, 1, ?, ?)`
            )
            .run(
              wfId,
              stage.id,
              d.projectId,
              proj.organization_id,
              proj.laboratory_id,
              code,
              `${label} (Scheduled)`,
              item.notes || `Scheduled ${isField ? 'field investigation' : 'laboratory test'}`,
              isField ? 'FIELD' : 'LABORATORY',
              item.testTypeCode,
              std.id,
              stdLabel,
              proj.consulting_engineer_id ?? null,
              randomUUID(),
              actor.id
            ).lastInsertRowid
        )
        if (!isField && sampleStageAct) {
          db.prepare(
            `INSERT OR IGNORE INTO activity_dependencies (project_id, activity_id, depends_on_activity_id, dependency_type)
             VALUES (?, ?, ?, 'SAMPLE_REGISTERED')`
          ).run(d.projectId, aid, sampleStageAct.id)
        }
        if (qaAct) {
          db.prepare(
            `INSERT OR IGNORE INTO activity_dependencies (project_id, activity_id, depends_on_activity_id, dependency_type)
             VALUES (?, ?, ?, ?)`
          ).run(d.projectId, qaAct.id, aid, isField ? 'FIELD_COMPLETED' : 'FINISH_TO_START')
        }
      }
    }

    appendHistory(db, {
      projectId: d.projectId,
      workflowId: wfId,
      eventType: 'PROJECT_SETUP_UPDATED',
      details: { standardsCount: d.applicableStandards.length, scheduleCount: d.testingSchedule.length },
      actedBy: actor.id
    })
    log(db, actor, 'WORKFLOW_SETUP_UPDATED', 'projects', d.projectId, d.projectId, undefined, d)
    enqueueSyncEvent(db, {
      organizationId: actor.organizationId ?? 1,
      laboratoryId: actor.laboratoryId ?? 1,
      projectId: d.projectId,
      entityType: 'projects',
      entityId: d.projectId,
      operation: 'UPDATE',
      payload: d,
      userId: actor.id
    })
  })
  return getProjectWorkflow(db, actor, d.projectId)
}

export function createActivity(
  db: Db,
  actor: SessionUser,
  input: z.input<typeof activityCreateSchema>
): ProjectWorkflowDashboard {
  const d = activityCreateSchema.parse(input)
  transaction(db, () => {
    assertWriteProject(db, actor, d.projectId, 'workflow.manage')
    const wfId = ensureProjectWorkflowInTx(db, actor, d.projectId)
    const stage = db
      .prepare('SELECT id, stage_number FROM workflow_stages WHERE id = ? AND project_id = ?')
      .get(d.stageId, d.projectId) as { id: number; stage_number: number } | undefined
    if (!stage) throw new AppError('VALIDATION', 'Selected workflow stage does not belong to this project')

    const proj = db.prepare('SELECT organization_id, laboratory_id FROM projects WHERE id = ?').get(d.projectId) as {
      organization_id: number
      laboratory_id: number
    }

    const code = d.activityCode || nextActivityCode(db, d.projectId, stage.stage_number)
    const maxSort = (
      db.prepare('SELECT COALESCE(MAX(sort_order), 0) AS m FROM project_activities WHERE stage_id = ?').get(stage.id) as {
        m: number
      }
    ).m

    const initialStatus: ActivityStatus = d.assignedTechnicianId ? 'ASSIGNED' : 'NOT_STARTED'
    const std = d.standardEditionId ? { id: d.standardEditionId, label: d.standardLabel } : defaultStandardEditionForTest(db, d.testTypeCode)

    const aid = Number(
      db
        .prepare(
          `INSERT INTO project_activities
           (workflow_id, stage_id, project_id, organization_id, laboratory_id, activity_code, name, description, category,
            test_type_code, standard_edition_id, standard_label, assigned_technician_id, responsible_engineer_id,
            location_id, borehole_id, field_test_id, sample_id, lab_test_id, start_date, due_date, priority, status,
            observations, sort_order, is_auto_generated, sync_uuid, created_by)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)`
        )
        .run(
          wfId,
          stage.id,
          d.projectId,
          proj.organization_id,
          proj.laboratory_id,
          code,
          d.name,
          d.description,
          d.category,
          d.testTypeCode ?? null,
          std.id,
          d.standardLabel || std.label,
          d.assignedTechnicianId ?? null,
          d.responsibleEngineerId ?? null,
          d.locationId ?? null,
          d.boreholeId ?? null,
          d.fieldTestId ?? null,
          d.sampleId ?? null,
          d.labTestId ?? null,
          d.startDate ?? null,
          d.dueDate ?? null,
          d.priority,
          initialStatus,
          d.observations,
          maxSort + 10,
          randomUUID(),
          actor.id
        ).lastInsertRowid
    )

    for (const depId of d.dependsOnActivityIds) {
      const up = db
        .prepare('SELECT id FROM project_activities WHERE id = ? AND project_id = ?')
        .get(depId, d.projectId) as { id: number } | undefined
      if (!up) throw new AppError('VALIDATION', 'Prerequisite activity does not belong to this project')
      if (up.id === aid) throw new AppError('VALIDATION', 'An activity cannot depend on itself')
      db.prepare(
        `INSERT OR IGNORE INTO activity_dependencies (project_id, activity_id, depends_on_activity_id, dependency_type)
         VALUES (?, ?, ?, 'FINISH_TO_START')`
      ).run(d.projectId, aid, depId)
    }

    appendHistory(db, {
      projectId: d.projectId,
      workflowId: wfId,
      activityId: aid,
      eventType: 'ACTIVITY_CREATED',
      toStatus: initialStatus,
      details: { activityCode: code, name: d.name, category: d.category },
      actedBy: actor.id
    })
    projectTouch(db, d.projectId)
    log(db, actor, 'WORKFLOW_ACTIVITY_CREATED', 'project_activities', aid, d.projectId, undefined, { code, name: d.name })
    enqueueSyncEvent(db, {
      organizationId: proj.organization_id,
      laboratoryId: proj.laboratory_id,
      projectId: d.projectId,
      entityType: 'project_activities',
      entityId: aid,
      operation: 'CREATE',
      payload: { code, name: d.name, stageId: stage.id },
      userId: actor.id
    })
  })
  return getProjectWorkflow(db, actor, d.projectId)
}

export function updateActivity(
  db: Db,
  actor: SessionUser,
  input: z.input<typeof activityUpdateSchema>
): ProjectWorkflowDashboard {
  const d = activityUpdateSchema.parse(input)
  let projectId = 0
  transaction(db, () => {
    const existing = db
      .prepare('SELECT id, project_id, workflow_id, organization_id, laboratory_id, status FROM project_activities WHERE id = ?')
      .get(d.id) as
      | { id: number; project_id: number; workflow_id: number; organization_id: number; laboratory_id: number; status: ActivityStatus }
      | undefined
    if (!existing) throw new AppError('NOT_FOUND', 'Workflow activity not found')
    projectId = existing.project_id
    assertWriteProject(db, actor, projectId, 'workflow.manage')

    let nextStageId: number | undefined
    if (d.stageId != null) {
      const stage = db
        .prepare('SELECT id FROM workflow_stages WHERE id = ? AND project_id = ?')
        .get(d.stageId, projectId) as { id: number } | undefined
      if (!stage) throw new AppError('VALIDATION', 'Selected stage does not belong to this project')
      nextStageId = stage.id
    }

    db.prepare(
      `UPDATE project_activities
       SET stage_id = COALESCE(?, stage_id), name = ?, description = ?, category = ?, test_type_code = ?,
           standard_edition_id = ?, standard_label = ?, assigned_technician_id = ?, responsible_engineer_id = ?,
           location_id = ?, borehole_id = ?, field_test_id = ?, sample_id = ?, lab_test_id = ?,
           start_date = ?, due_date = ?, priority = ?, observations = ?, results_summary = ?,
           updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')
       WHERE id = ?`
    ).run(
      nextStageId ?? null,
      d.name,
      d.description,
      d.category,
      d.testTypeCode ?? null,
      d.standardEditionId ?? null,
      d.standardLabel,
      d.assignedTechnicianId ?? null,
      d.responsibleEngineerId ?? null,
      d.locationId ?? null,
      d.boreholeId ?? null,
      d.fieldTestId ?? null,
      d.sampleId ?? null,
      d.labTestId ?? null,
      d.startDate ?? null,
      d.dueDate ?? null,
      d.priority,
      d.observations,
      d.resultsSummary,
      d.id
    )

    appendHistory(db, {
      projectId,
      workflowId: existing.workflow_id,
      activityId: d.id,
      eventType: 'ACTIVITY_UPDATED',
      fromStatus: existing.status,
      toStatus: existing.status,
      details: { name: d.name },
      actedBy: actor.id
    })
    projectTouch(db, projectId)
    log(db, actor, 'WORKFLOW_ACTIVITY_UPDATED', 'project_activities', d.id, projectId, undefined, d)
    enqueueSyncEvent(db, {
      organizationId: existing.organization_id,
      laboratoryId: existing.laboratory_id,
      projectId,
      entityType: 'project_activities',
      entityId: d.id,
      operation: 'UPDATE',
      payload: d,
      userId: actor.id
    })
  })
  return getProjectWorkflow(db, actor, projectId)
}

export function deleteActivity(
  db: Db,
  actor: SessionUser,
  input: z.input<typeof activityDeleteSchema>
): ProjectWorkflowDashboard {
  const d = activityDeleteSchema.parse(input)
  let projectId = 0
  transaction(db, () => {
    const existing = db
      .prepare('SELECT id, project_id, workflow_id, organization_id, laboratory_id, activity_code, name, status FROM project_activities WHERE id = ?')
      .get(d.id) as
      | {
          id: number
          project_id: number
          workflow_id: number
          organization_id: number
          laboratory_id: number
          activity_code: string
          name: string
          status: ActivityStatus
        }
      | undefined
    if (!existing) throw new AppError('NOT_FOUND', 'Workflow activity not found')
    projectId = existing.project_id
    assertWriteProject(db, actor, projectId, 'workflow.manage')
    if (existing.status === 'APPROVED') {
      throw new AppError('CONFLICT', 'Approved workflow activities cannot be deleted; reopen them first if correction is needed')
    }

    appendHistory(db, {
      projectId,
      workflowId: existing.workflow_id,
      activityId: null,
      eventType: 'ACTIVITY_REMOVED',
      fromStatus: existing.status,
      details: { activityCode: existing.activity_code, name: existing.name, reason: d.reason },
      actedBy: actor.id
    })
    db.prepare('DELETE FROM project_activities WHERE id = ?').run(d.id)
    projectTouch(db, projectId)
    log(db, actor, 'WORKFLOW_ACTIVITY_DELETED', 'project_activities', d.id, projectId, existing, undefined, d.reason)
    enqueueSyncEvent(db, {
      organizationId: existing.organization_id,
      laboratoryId: existing.laboratory_id,
      projectId,
      entityType: 'project_activities',
      entityId: d.id,
      operation: 'DELETE',
      payload: { activityCode: existing.activity_code, reason: d.reason },
      userId: actor.id
    })
  })
  return getProjectWorkflow(db, actor, projectId)
}

export function reorderActivities(
  db: Db,
  actor: SessionUser,
  input: z.input<typeof activityReorderSchema>
): ProjectWorkflowDashboard {
  const d = activityReorderSchema.parse(input)
  let projectId = 0
  transaction(db, () => {
    const stage = db.prepare('SELECT id, project_id, workflow_id FROM workflow_stages WHERE id = ?').get(d.stageId) as
      | { id: number; project_id: number; workflow_id: number }
      | undefined
    if (!stage) throw new AppError('NOT_FOUND', 'Workflow stage not found')
    projectId = stage.project_id
    assertWriteProject(db, actor, projectId, 'workflow.manage')

    const upd = db.prepare(
      "UPDATE project_activities SET sort_order = ?, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id = ? AND stage_id = ?"
    )
    d.orderedActivityIds.forEach((aid, idx) => upd.run((idx + 1) * 10, aid, stage.id))

    appendHistory(db, {
      projectId,
      workflowId: stage.workflow_id,
      eventType: 'ACTIVITIES_REORDERED',
      details: { stageId: stage.id, orderedActivityIds: d.orderedActivityIds },
      actedBy: actor.id
    })
    projectTouch(db, projectId)
  })
  return getProjectWorkflow(db, actor, projectId)
}

export function addActivityDependency(
  db: Db,
  actor: SessionUser,
  input: z.input<typeof activityDependencyAddSchema>
): ProjectWorkflowDashboard {
  const d = activityDependencyAddSchema.parse(input)
  let projectId = 0
  transaction(db, () => {
    const act = db.prepare('SELECT id, project_id, workflow_id FROM project_activities WHERE id = ?').get(d.activityId) as
      | { id: number; project_id: number; workflow_id: number }
      | undefined
    const up = db.prepare('SELECT id, project_id FROM project_activities WHERE id = ?').get(d.dependsOnActivityId) as
      | { id: number; project_id: number }
      | undefined
    if (!act || !up) throw new AppError('NOT_FOUND', 'Workflow activity not found')
    if (act.project_id !== up.project_id) throw new AppError('VALIDATION', 'Dependencies must be within the same project')
    if (act.id === up.id) throw new AppError('VALIDATION', 'An activity cannot depend on itself')
    projectId = act.project_id
    assertWriteProject(db, actor, projectId, 'workflow.manage')

    if (wouldCreateCycle(db, projectId, act.id, up.id)) {
      throw new AppError('CONFLICT', 'Adding this dependency would create a circular dependency loop')
    }

    db.prepare(
      `INSERT OR IGNORE INTO activity_dependencies (project_id, activity_id, depends_on_activity_id, dependency_type)
       VALUES (?, ?, ?, ?)`
    ).run(projectId, act.id, up.id, d.dependencyType)

    appendHistory(db, {
      projectId,
      workflowId: act.workflow_id,
      activityId: act.id,
      eventType: 'DEPENDENCY_ADDED',
      details: { dependsOnActivityId: up.id, dependencyType: d.dependencyType },
      actedBy: actor.id
    })
  })
  return getProjectWorkflow(db, actor, projectId)
}

export function removeActivityDependency(
  db: Db,
  actor: SessionUser,
  depId: number
): ProjectWorkflowDashboard {
  let projectId = 0
  transaction(db, () => {
    const dep = db
      .prepare('SELECT id, project_id, activity_id, depends_on_activity_id FROM activity_dependencies WHERE id = ?')
      .get(depId) as { id: number; project_id: number; activity_id: number; depends_on_activity_id: number } | undefined
    if (!dep) throw new AppError('NOT_FOUND', 'Dependency not found')
    projectId = dep.project_id
    assertWriteProject(db, actor, projectId, 'workflow.manage')
    db.prepare('DELETE FROM activity_dependencies WHERE id = ?').run(depId)
  })
  return getProjectWorkflow(db, actor, projectId)
}

const VALID_TRANSITIONS: Record<ActivityStatus, ActivityStatus[]> = {
  NOT_STARTED: ['ASSIGNED', 'IN_PROGRESS'],
  ASSIGNED: ['NOT_STARTED', 'IN_PROGRESS'],
  IN_PROGRESS: ['ASSIGNED', 'SUBMITTED'],
  REJECTED: ['ASSIGNED', 'IN_PROGRESS'],
  SUBMITTED: ['UNDER_REVIEW', 'APPROVED', 'REJECTED'],
  UNDER_REVIEW: ['APPROVED', 'REJECTED'],
  APPROVED: ['IN_PROGRESS']
}

function assertTransitionPermission(actor: SessionUser, from: ActivityStatus, to: ActivityStatus): void {
  if (to === 'ASSIGNED') {
    if (!hasPermission(actor, 'workflow.manage') && !hasPermission(actor, 'projects.edit')) {
      throw new AppError('FORBIDDEN', 'Only authorized engineers or directors can assign workflow activities')
    }
    return
  }
  if (to === 'IN_PROGRESS') {
    if (from === 'APPROVED') {
      if (!hasPermission(actor, 'workflow.manage') && !hasPermission(actor, 'results.approve')) {
        throw new AppError('FORBIDDEN', 'Only an engineer or director may reopen an approved activity')
      }
      return
    }
    const canExecute =
      hasPermission(actor, 'measurements.enter') ||
      hasPermission(actor, 'samples.register') ||
      hasPermission(actor, 'locations.register') ||
      hasPermission(actor, 'workflow.manage')
    if (!canExecute) throw new AppError('FORBIDDEN', 'You do not have permission to execute workflow activities')
    return
  }
  if (to === 'SUBMITTED') {
    const canSubmit =
      hasPermission(actor, 'results.submit') ||
      hasPermission(actor, 'measurements.enter') ||
      hasPermission(actor, 'samples.register') ||
      hasPermission(actor, 'locations.register') ||
      hasPermission(actor, 'workflow.manage')
    if (!canSubmit) throw new AppError('FORBIDDEN', 'You do not have permission to submit workflow activities')
    return
  }
  if (to === 'UNDER_REVIEW') {
    if (!hasPermission(actor, 'results.review') && !hasPermission(actor, 'workflow.manage')) {
      throw new AppError('FORBIDDEN', 'You do not have permission to review activities')
    }
    return
  }
  if (to === 'APPROVED') {
    requirePermission(actor, 'results.approve')
    return
  }
  if (to === 'REJECTED') {
    if (!hasPermission(actor, 'results.approve') && !hasPermission(actor, 'results.requestCorrection')) {
      throw new AppError('FORBIDDEN', 'You do not have permission to reject or request corrections')
    }
    return
  }
}

export function transitionActivity(
  db: Db,
  actor: SessionUser,
  input: z.input<typeof activityTransitionSchema>
): ProjectWorkflowDashboard {
  const d = activityTransitionSchema.parse(input)
  let projectId = 0

  transaction(db, () => {
    const act = db
      .prepare(
        `SELECT id, workflow_id, project_id, organization_id, laboratory_id, activity_code, name, category, status, sample_id
         FROM project_activities WHERE id = ?`
      )
      .get(d.id) as
      | {
          id: number
          workflow_id: number
          project_id: number
          organization_id: number
          laboratory_id: number
          activity_code: string
          name: string
          category: ActivityCategory
          status: ActivityStatus
          sample_id: number | null
        }
      | undefined
    if (!act) throw new AppError('NOT_FOUND', 'Workflow activity not found')
    projectId = act.project_id

    const p = assertReadProject(db, actor, projectId)
    if (p.status === 'ARCHIVED') throw new AppError('CONFLICT', 'This project is archived and read-only. Restore it first.')

    if (act.status !== d.toStatus && !VALID_TRANSITIONS[act.status].includes(d.toStatus)) {
      throw new AppError('CONFLICT', `Cannot transition activity "${act.name}" from ${act.status} to ${d.toStatus}`)
    }

    assertTransitionPermission(actor, act.status, d.toStatus)

    // Enforce dependency gating before entering IN_PROGRESS or SUBMITTED
    if (d.toStatus === 'IN_PROGRESS' || d.toStatus === 'SUBMITTED') {
      if (act.status !== 'APPROVED') {
        const deps = db
          .prepare(
            `SELECT ad.dependency_type, up.activity_code, up.name, up.status AS upstream_status, up.sample_id AS upstream_sample_id
             FROM activity_dependencies ad
             JOIN project_activities up ON up.id = ad.depends_on_activity_id
             WHERE ad.activity_id = ?`
          )
          .all(act.id) as unknown as {
          dependency_type: DependencyType
          activity_code: string
          name: string
          upstream_status: ActivityStatus
          upstream_sample_id: number | null
        }[]
        const sampleCount = (
          db.prepare("SELECT COUNT(*) AS c FROM samples WHERE project_id = ? AND status <> 'DISPOSED'").get(projectId) as {
            c: number
          }
        ).c
        const unmet = deps.filter((dep) => !evaluateDependencySatisfied(dep, act, sampleCount))
        if (unmet.length > 0) {
          throw new AppError(
            'CONFLICT',
            `Blocked by incomplete prerequisite(s): ${unmet.map((u) => `${u.activity_code} ${u.name}`).join(', ')}`
          )
        }
      }
    }

    if (d.toStatus === 'REJECTED' && d.rejectionReason.trim().length < 3) {
      throw new AppError('VALIDATION', 'A rejection reason (at least 3 characters) is required when returning an activity')
    }

    if (d.toStatus === 'APPROVED' && act.category === 'ANALYSIS') {
      const interpCount = (
        db.prepare('SELECT COUNT(*) AS c FROM engineering_interpretations WHERE project_id = ?').get(projectId) as { c: number }
      ).c
      if (interpCount === 0 && d.comments.trim().length < 3) {
        throw new AppError(
          'VALIDATION',
          'Engineering analysis cannot be auto-approved: record an engineer interpretation or provide review approval notes first'
        )
      }
    }

    const nextRejection = d.toStatus === 'REJECTED' ? d.rejectionReason.trim() : d.toStatus === 'APPROVED' ? '' : act.status === 'REJECTED' ? '' : undefined

    db.prepare(
      `UPDATE project_activities
       SET status = ?,
           assigned_technician_id = COALESCE(?, assigned_technician_id),
           responsible_engineer_id = COALESCE(?, responsible_engineer_id),
           observations = COALESCE(?, observations),
           results_summary = COALESCE(?, results_summary),
           rejection_reason = CASE WHEN ? IS NOT NULL THEN ? ELSE rejection_reason END,
           updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')
       WHERE id = ?`
    ).run(
      d.toStatus,
      d.assignedTechnicianId ?? null,
      d.responsibleEngineerId ?? null,
      d.observations ?? null,
      d.resultsSummary ?? null,
      nextRejection ?? null,
      nextRejection ?? '',
      act.id
    )

    let reviewAction: ActivityReviewRecord['action'] | null = null
    if (d.toStatus === 'SUBMITTED') reviewAction = 'SUBMITTED'
    else if (d.toStatus === 'UNDER_REVIEW') reviewAction = 'REVIEW_STARTED'
    else if (d.toStatus === 'APPROVED') reviewAction = 'APPROVED'
    else if (d.toStatus === 'REJECTED') reviewAction = 'REJECTED'
    else if (act.status === 'APPROVED' && d.toStatus === 'IN_PROGRESS') reviewAction = 'REOPENED'

    if (reviewAction) {
      db.prepare(
        `INSERT INTO activity_reviews
         (project_id, activity_id, action, from_status, to_status, comments, rejection_reason, acted_by)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        projectId,
        act.id,
        reviewAction,
        act.status,
        d.toStatus,
        d.comments,
        d.toStatus === 'REJECTED' ? d.rejectionReason.trim() : '',
        actor.id
      )
    }

    appendHistory(db, {
      projectId,
      workflowId: act.workflow_id,
      activityId: act.id,
      eventType: `ACTIVITY_${d.toStatus}`,
      fromStatus: act.status,
      toStatus: d.toStatus,
      details: { comments: d.comments, rejectionReason: d.rejectionReason },
      actedBy: actor.id
    })

    projectTouch(db, projectId)
    log(
      db,
      actor,
      'WORKFLOW_ACTIVITY_TRANSITION',
      'project_activities',
      act.id,
      projectId,
      { status: act.status },
      { status: d.toStatus },
      d.rejectionReason || d.comments || undefined
    )
    enqueueSyncEvent(db, {
      organizationId: act.organization_id,
      laboratoryId: act.laboratory_id,
      projectId,
      entityType: 'project_activities',
      entityId: act.id,
      operation: 'TRANSITION',
      payload: { fromStatus: act.status, toStatus: d.toStatus, comments: d.comments, rejectionReason: d.rejectionReason },
      userId: actor.id
    })
  })

  return getProjectWorkflow(db, actor, projectId)
}

export function attachToActivity(
  db: Db,
  actor: SessionUser,
  input: z.input<typeof activityAttachSchema>
): ProjectWorkflowDashboard {
  const d = activityAttachSchema.parse(input)
  let projectId = 0
  transaction(db, () => {
    const act = db.prepare('SELECT id, project_id, workflow_id FROM project_activities WHERE id = ?').get(d.activityId) as
      | { id: number; project_id: number; workflow_id: number }
      | undefined
    if (!act) throw new AppError('NOT_FOUND', 'Workflow activity not found')
    projectId = act.project_id
    assertWriteProject(db, actor, projectId, 'attachments.upload')

    const att = db
      .prepare('SELECT id FROM attachments WHERE id = ? AND project_id = ? AND deleted_at IS NULL')
      .get(d.attachmentId, projectId) as { id: number } | undefined
    if (!att) throw new AppError('VALIDATION', 'Attachment does not belong to this project')

    db.prepare('INSERT OR IGNORE INTO activity_attachments (activity_id, attachment_id, linked_by) VALUES (?, ?, ?)').run(
      act.id,
      att.id,
      actor.id
    )
    appendHistory(db, {
      projectId,
      workflowId: act.workflow_id,
      activityId: act.id,
      eventType: 'ATTACHMENT_LINKED',
      details: { attachmentId: att.id },
      actedBy: actor.id
    })
  })
  return getProjectWorkflow(db, actor, projectId)
}

/** Recommended lab tests derived automatically from sample type + project testing schedule. */
function recommendedLabTestsForSample(
  projectType: string,
  sampleType: SampleType,
  schedule: ProjectTestingScheduleItem[]
): string[] {
  const fromSchedule = schedule.filter((s) => s.testCategory === 'LABORATORY').map((s) => s.testTypeCode)
  const bySample: Record<SampleType, string[]> = {
    CONCRETE_CUBE: ['CUBE_CRUSHING'],
    SPT_SPLIT_SPOON: ['MOISTURE_CONTENT', 'SIEVE_ANALYSIS', 'ATTERBERG_LIMITS'],
    UNDISTURBED: ['MOISTURE_CONTENT', 'UCS', 'SPECIFIC_GRAVITY'],
    DISTURBED: ['MOISTURE_CONTENT', 'SIEVE_ANALYSIS', 'ATTERBERG_LIMITS'],
    BULK:
      projectType === 'Road and Pavement' || projectType === 'Earthworks'
        ? ['SIEVE_ANALYSIS', 'ATTERBERG_LIMITS', 'PROCTOR', 'CBR']
        : ['SIEVE_ANALYSIS', 'MOISTURE_CONTENT'],
    CORE: ['UCS'],
    WATER: [],
    OTHER: ['MOISTURE_CONTENT']
  }

  const combined = new Set<string>(bySample[sampleType] ?? [])
  if (sampleType !== 'CONCRETE_CUBE' && sampleType !== 'WATER') {
    for (const code of fromSchedule) combined.add(code)
  } else if (sampleType === 'CONCRETE_CUBE') {
    for (const code of fromSchedule) {
      if (code === 'CUBE_CRUSHING') combined.add(code)
    }
  }
  return [...combined]
}

/**
 * Generates or updates Stage 4 laboratory testing activities for a registered sample.
 * Safe to invoke inside an active transaction.
 */
export function generateLabActivitiesForSampleInTx(
  db: Db,
  actor: SessionUser,
  projectId: number,
  sampleId: number
): void {
  const wfId = ensureProjectWorkflowInTx(db, actor, projectId)
  const sample = db
    .prepare('SELECT id, project_id, reference, sample_type, location_id, borehole_id, assigned_lab_user_id FROM samples WHERE id = ?')
    .get(sampleId) as
    | {
        id: number
        project_id: number
        reference: string
        sample_type: SampleType
        location_id: number | null
        borehole_id: number | null
        assigned_lab_user_id: number | null
      }
    | undefined
  if (!sample || sample.project_id !== projectId) return

  const proj = db
    .prepare('SELECT organization_id, laboratory_id, project_type, testing_schedule_json, consulting_engineer_id FROM projects WHERE id = ?')
    .get(projectId) as {
    organization_id: number
    laboratory_id: number
    project_type: string
    testing_schedule_json: string
    consulting_engineer_id: number | null
  }
  const stage4 = db
    .prepare("SELECT id, stage_number FROM workflow_stages WHERE workflow_id = ? AND stage_key = 'LABORATORY_TESTING'")
    .get(wfId) as { id: number; stage_number: number } | undefined
  if (!stage4) return

  const schedule = parseJsonArray<ProjectTestingScheduleItem>(proj.testing_schedule_json)
  const testCodes = recommendedLabTestsForSample(proj.project_type, sample.sample_type, schedule)
  if (testCodes.length === 0) return

  const samplingAct = db
    .prepare("SELECT id FROM project_activities WHERE project_id = ? AND category = 'SAMPLING' ORDER BY id ASC LIMIT 1")
    .get(projectId) as { id: number } | undefined
  const qaAct = db
    .prepare("SELECT id FROM project_activities WHERE project_id = ? AND category = 'QA' ORDER BY id ASC LIMIT 1")
    .get(projectId) as { id: number } | undefined

  for (const testCode of testCodes) {
    // 1. Reuse a sample-less template activity of the same test type if available
    const templateAct = db
      .prepare(
        `SELECT id, assigned_technician_id FROM project_activities
         WHERE project_id = ? AND category = 'LABORATORY' AND test_type_code = ? AND sample_id IS NULL
         ORDER BY id ASC LIMIT 1`
      )
      .get(projectId, testCode) as { id: number; assigned_technician_id: number | null } | undefined
    if (templateAct) {
      db.prepare(
        `UPDATE project_activities
         SET sample_id = ?, location_id = COALESCE(?, location_id), borehole_id = COALESCE(?, borehole_id),
             assigned_technician_id = COALESCE(assigned_technician_id, ?),
             status = CASE WHEN status = 'NOT_STARTED' AND COALESCE(assigned_technician_id, ?) IS NOT NULL THEN 'ASSIGNED' ELSE status END,
             updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')
         WHERE id = ?`
      ).run(
        sample.id,
        sample.location_id,
        sample.borehole_id,
        sample.assigned_lab_user_id,
        sample.assigned_lab_user_id,
        templateAct.id
      )
      continue
    }

    // 2. Skip if this sample already has an activity for this test type
    const dup = db
      .prepare('SELECT 1 FROM project_activities WHERE project_id = ? AND sample_id = ? AND test_type_code = ?')
      .get(projectId, sample.id, testCode)
    if (dup) continue

    const code = nextActivityCode(db, projectId, stage4.stage_number)
    const std = defaultStandardEditionForTest(db, testCode)
    const label = lookupTestLabel('LABORATORY', testCode)
    const maxSort = (
      db.prepare('SELECT COALESCE(MAX(sort_order), 0) AS m FROM project_activities WHERE stage_id = ?').get(stage4.id) as {
        m: number
      }
    ).m

    const aid = Number(
      db
        .prepare(
          `INSERT INTO project_activities
           (workflow_id, stage_id, project_id, organization_id, laboratory_id, activity_code, name, description,
            category, test_type_code, standard_edition_id, standard_label, assigned_technician_id, responsible_engineer_id,
            location_id, borehole_id, sample_id, priority, status, sort_order, is_auto_generated, sync_uuid, created_by)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'LABORATORY', ?, ?, ?, ?, ?, ?, ?, ?, 'MEDIUM', ?, ?, 1, ?, ?)`
        )
        .run(
          wfId,
          stage4.id,
          projectId,
          proj.organization_id,
          proj.laboratory_id,
          code,
          `${label} — ${sample.reference}`,
          `Auto-assigned ${label} for sample ${sample.reference}.`,
          testCode,
          std.id,
          std.label,
          sample.assigned_lab_user_id ?? null,
          proj.consulting_engineer_id ?? null,
          sample.location_id,
          sample.borehole_id,
          sample.id,
          sample.assigned_lab_user_id ? 'ASSIGNED' : 'NOT_STARTED',
          maxSort + 10,
          randomUUID(),
          actor.id
        ).lastInsertRowid
    )

    if (samplingAct) {
      db.prepare(
        `INSERT OR IGNORE INTO activity_dependencies (project_id, activity_id, depends_on_activity_id, dependency_type)
         VALUES (?, ?, ?, 'SAMPLE_REGISTERED')`
      ).run(projectId, aid, samplingAct.id)
    }
    if (qaAct) {
      db.prepare(
        `INSERT OR IGNORE INTO activity_dependencies (project_id, activity_id, depends_on_activity_id, dependency_type)
         VALUES (?, ?, ?, 'FINISH_TO_START')`
      ).run(projectId, qaAct.id, aid)
    }
  }
}

export function generateLabActivitiesForSample(
  db: Db,
  actor: SessionUser,
  input: z.input<typeof sampleGenerateLabActivitiesSchema>
): ProjectWorkflowDashboard {
  const d = sampleGenerateLabActivitiesSchema.parse(input)
  transaction(db, () => {
    assertWriteProject(db, actor, d.projectId, hasPermission(actor, 'workflow.manage') ? 'workflow.manage' : 'samples.register')
    generateLabActivitiesForSampleInTx(db, actor, d.projectId, d.sampleId)
  })
  return getProjectWorkflow(db, actor, d.projectId)
}

function mapTestStatusToActivityStatus(testStatus: TestWorkflowStatus): ActivityStatus {
  switch (testStatus) {
    case 'DRAFT':
      return 'IN_PROGRESS'
    case 'SUBMITTED':
      return 'SUBMITTED'
    case 'UNDER_REVIEW':
      return 'UNDER_REVIEW'
    case 'CORRECTION_REQUESTED':
      return 'REJECTED'
    case 'APPROVED':
    case 'RELEASED':
      return 'APPROVED'
  }
}

/** Syncs Stage 2 activity state whenever a field test is created, edited, calculated, submitted or QA-reviewed. */
export function syncWorkflowOnFieldTestChangeInTx(db: Db, actor: SessionUser, fieldTestId: number): void {
  const ft = db
    .prepare(
      `SELECT ft.id, ft.project_id, ft.location_id, ft.borehole_id, ft.test_type_code, ft.standard_edition_id,
              ft.test_reference, ft.technician_id, ft.status, p.organization_id, p.laboratory_id, p.consulting_engineer_id
       FROM field_tests ft
       JOIN projects p ON p.id = ft.project_id
       WHERE ft.id = ?`
    )
    .get(fieldTestId) as
    | {
        id: number
        project_id: number
        location_id: number
        borehole_id: number | null
        test_type_code: string
        standard_edition_id: number
        test_reference: string
        technician_id: number | null
        status: TestWorkflowStatus
        organization_id: number
        laboratory_id: number
        consulting_engineer_id: number | null
      }
    | undefined
  if (!ft) return

  const wfId = ensureProjectWorkflowInTx(db, actor, ft.project_id)
  const targetStatus = mapTestStatusToActivityStatus(ft.status)

  const linked = db
    .prepare('SELECT id, status FROM project_activities WHERE field_test_id = ? LIMIT 1')
    .get(ft.id) as { id: number; status: ActivityStatus } | undefined
  if (linked) {
    db.prepare(
      `UPDATE project_activities
       SET status = ?, location_id = ?, borehole_id = ?, assigned_technician_id = COALESCE(assigned_technician_id, ?),
           updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')
       WHERE id = ?`
    ).run(targetStatus, ft.location_id, ft.borehole_id, ft.technician_id, linked.id)
    return
  }

  const template = db
    .prepare(
      `SELECT id FROM project_activities
       WHERE project_id = ? AND category = 'FIELD' AND test_type_code = ? AND field_test_id IS NULL
       ORDER BY id ASC LIMIT 1`
    )
    .get(ft.project_id, ft.test_type_code) as { id: number } | undefined
  if (template) {
    db.prepare(
      `UPDATE project_activities
       SET field_test_id = ?, location_id = ?, borehole_id = ?, standard_edition_id = ?,
           assigned_technician_id = COALESCE(assigned_technician_id, ?),
           status = ?, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')
       WHERE id = ?`
    ).run(ft.id, ft.location_id, ft.borehole_id, ft.standard_edition_id, ft.technician_id, targetStatus, template.id)
    return
  }

  const stage2 = db
    .prepare("SELECT id, stage_number FROM workflow_stages WHERE workflow_id = ? AND stage_key = 'FIELD_INVESTIGATIONS'")
    .get(wfId) as { id: number; stage_number: number } | undefined
  if (!stage2) return

  const code = nextActivityCode(db, ft.project_id, stage2.stage_number)
  db.prepare(
    `INSERT INTO project_activities
     (workflow_id, stage_id, project_id, organization_id, laboratory_id, activity_code, name, description,
      category, test_type_code, standard_edition_id, assigned_technician_id, responsible_engineer_id,
      location_id, borehole_id, field_test_id, priority, status, sort_order, is_auto_generated, sync_uuid, created_by)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'FIELD', ?, ?, ?, ?, ?, ?, ?, 'HIGH', ?, 500, 1, ?, ?)`
  ).run(
    wfId,
    stage2.id,
    ft.project_id,
    ft.organization_id,
    ft.laboratory_id,
    code,
    `${lookupTestLabel('FIELD', ft.test_type_code)} — ${ft.test_reference}`,
    `Linked to field investigation ${ft.test_reference}.`,
    ft.test_type_code,
    ft.standard_edition_id,
    ft.technician_id,
    ft.consulting_engineer_id,
    ft.location_id,
    ft.borehole_id,
    ft.id,
    targetStatus,
    randomUUID(),
    actor.id
  )
}

/** Syncs Stage 3 & Stage 4 when a sample is registered. Safe inside a transaction. */
export function syncWorkflowOnSampleRegisteredInTx(
  db: Db,
  actor: SessionUser,
  sampleId: number,
  autoGenerateLabAssignments = true
): void {
  const s = db
    .prepare('SELECT id, project_id, location_id, borehole_id, sampled_by_id FROM samples WHERE id = ?')
    .get(sampleId) as
    | { id: number; project_id: number; location_id: number | null; borehole_id: number | null; sampled_by_id: number | null }
    | undefined
  if (!s) return

  ensureProjectWorkflowInTx(db, actor, s.project_id)

  const samplingAct = db
    .prepare("SELECT id, status FROM project_activities WHERE project_id = ? AND category = 'SAMPLING' ORDER BY id ASC LIMIT 1")
    .get(s.project_id) as { id: number; status: ActivityStatus } | undefined
  if (samplingAct && (samplingAct.status === 'NOT_STARTED' || samplingAct.status === 'ASSIGNED')) {
    db.prepare(
      `UPDATE project_activities
       SET status = 'IN_PROGRESS', sample_id = COALESCE(sample_id, ?),
           location_id = COALESCE(location_id, ?), borehole_id = COALESCE(borehole_id, ?),
           assigned_technician_id = COALESCE(assigned_technician_id, ?),
           updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')
       WHERE id = ?`
    ).run(s.id, s.location_id, s.borehole_id, s.sampled_by_id, samplingAct.id)
  }

  if (autoGenerateLabAssignments) {
    generateLabActivitiesForSampleInTx(db, actor, s.project_id, s.id)
  }
}

/** Syncs Stage 4 activity state whenever a lab test is created, edited, calculated, submitted or QA-reviewed. */
export function syncWorkflowOnLabTestChangeInTx(db: Db, actor: SessionUser, labTestId: number): void {
  const lt = db
    .prepare(
      `SELECT lt.id, lt.project_id, lt.sample_id, lt.test_type_code, lt.standard_edition_id, lt.test_reference,
              lt.technician_id, lt.status, s.location_id, s.borehole_id, p.organization_id, p.laboratory_id, p.consulting_engineer_id
       FROM laboratory_tests lt
       JOIN samples s ON s.id = lt.sample_id
       JOIN projects p ON p.id = lt.project_id
       WHERE lt.id = ?`
    )
    .get(labTestId) as
    | {
        id: number
        project_id: number
        sample_id: number
        test_type_code: string
        standard_edition_id: number
        test_reference: string
        technician_id: number | null
        status: TestWorkflowStatus
        location_id: number | null
        borehole_id: number | null
        organization_id: number
        laboratory_id: number
        consulting_engineer_id: number | null
      }
    | undefined
  if (!lt) return

  const wfId = ensureProjectWorkflowInTx(db, actor, lt.project_id)
  const targetStatus = mapTestStatusToActivityStatus(lt.status)

  const linked = db
    .prepare('SELECT id FROM project_activities WHERE lab_test_id = ? LIMIT 1')
    .get(lt.id) as { id: number } | undefined
  if (linked) {
    db.prepare(
      `UPDATE project_activities
       SET status = ?, assigned_technician_id = COALESCE(assigned_technician_id, ?),
           updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')
       WHERE id = ?`
    ).run(targetStatus, lt.technician_id, linked.id)
    return
  }

  const candidate = db
    .prepare(
      `SELECT id FROM project_activities
       WHERE project_id = ? AND category = 'LABORATORY' AND test_type_code = ? AND lab_test_id IS NULL
         AND (sample_id = ? OR sample_id IS NULL)
       ORDER BY CASE WHEN sample_id = ? THEN 0 ELSE 1 END, id ASC
       LIMIT 1`
    )
    .get(lt.project_id, lt.test_type_code, lt.sample_id, lt.sample_id) as { id: number } | undefined
  if (candidate) {
    db.prepare(
      `UPDATE project_activities
       SET lab_test_id = ?, sample_id = ?, standard_edition_id = ?,
           location_id = COALESCE(location_id, ?), borehole_id = COALESCE(borehole_id, ?),
           assigned_technician_id = COALESCE(assigned_technician_id, ?),
           status = ?, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')
       WHERE id = ?`
    ).run(
      lt.id,
      lt.sample_id,
      lt.standard_edition_id,
      lt.location_id,
      lt.borehole_id,
      lt.technician_id,
      targetStatus,
      candidate.id
    )
    return
  }

  const stage4 = db
    .prepare("SELECT id, stage_number FROM workflow_stages WHERE workflow_id = ? AND stage_key = 'LABORATORY_TESTING'")
    .get(wfId) as { id: number; stage_number: number } | undefined
  if (!stage4) return

  const code = nextActivityCode(db, lt.project_id, stage4.stage_number)
  db.prepare(
    `INSERT INTO project_activities
     (workflow_id, stage_id, project_id, organization_id, laboratory_id, activity_code, name, description,
      category, test_type_code, standard_edition_id, assigned_technician_id, responsible_engineer_id,
      location_id, borehole_id, sample_id, lab_test_id, priority, status, sort_order, is_auto_generated, sync_uuid, created_by)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'LABORATORY', ?, ?, ?, ?, ?, ?, ?, ?, 'MEDIUM', ?, 500, 1, ?, ?)`
  ).run(
    wfId,
    stage4.id,
    lt.project_id,
    lt.organization_id,
    lt.laboratory_id,
    code,
    `${lookupTestLabel('LABORATORY', lt.test_type_code)} — ${lt.test_reference}`,
    `Linked to laboratory test ${lt.test_reference}.`,
    lt.test_type_code,
    lt.standard_edition_id,
    lt.technician_id,
    lt.consulting_engineer_id,
    lt.location_id,
    lt.borehole_id,
    lt.sample_id,
    lt.id,
    targetStatus,
    randomUUID(),
    actor.id
  )
}

/** Marks Stage 6 analysis activity IN_PROGRESS when an engineer records an interpretation (never auto-approves). */
export function syncWorkflowOnInterpretationSavedInTx(db: Db, actor: SessionUser, projectId: number): void {
  ensureProjectWorkflowInTx(db, actor, projectId)
  db.prepare(
    `UPDATE project_activities
     SET status = CASE WHEN status IN ('NOT_STARTED','ASSIGNED','REJECTED') THEN 'IN_PROGRESS' ELSE status END,
         responsible_engineer_id = COALESCE(responsible_engineer_id, ?),
         updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')
     WHERE project_id = ? AND category = 'ANALYSIS'`
  ).run(actor.id, projectId)
}

/** Links and updates Stage 7 reporting activity when consolidated project report revisions are generated or issued. */
export function syncWorkflowOnReportChangeInTx(
  db: Db,
  actor: SessionUser,
  projectId: number,
  reportId: number,
  issued: boolean
): void {
  ensureProjectWorkflowInTx(db, actor, projectId)
  const target: ActivityStatus = issued ? 'APPROVED' : 'SUBMITTED'
  db.prepare(
    `UPDATE project_activities
     SET report_id = ?, status = ?, responsible_engineer_id = COALESCE(responsible_engineer_id, ?),
         updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')
     WHERE project_id = ? AND category = 'REPORTING'`
  ).run(reportId, target, actor.id, projectId)
}
