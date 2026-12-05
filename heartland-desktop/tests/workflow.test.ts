import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { makeCtx, seedDirector, seedUser } from './helpers'
import { createClient } from '../src/main/services/clients'
import { createProject, getProject, listProjects } from '../src/main/services/projects'
import { createSample } from '../src/main/services/samples'
import {
  addActivityDependency,
  createActivity,
  deleteActivity,
  getProjectWorkflow,
  removeActivityDependency,
  reorderActivities,
  transitionActivity,
  updateActivity,
  updateProjectSetup
} from '../src/main/services/workflow'
import { acknowledgeSyncBatch, exportPendingSyncBatch, getSyncStatus } from '../src/main/services/sync'
import { createLocation, createBorehole } from '../src/main/services/sitedata'
import { calculateFieldTest, createFieldTest, listFieldStandards, saveFieldMeasurements, submitFieldTest } from '../src/main/services/fieldTests'
import { calculateLabTest, createLabTest, listStandards, saveLabMeasurements, submitLabTest } from '../src/main/services/labTests'
import { approveTest } from '../src/main/services/qa'
import { getProjectAnalysis, saveInterpretation } from '../src/main/services/analysis'
import { generateReport, issueReportRevision, resolveReportFile } from '../src/main/services/reports'
import { readFileSync } from 'node:fs'
import type { SessionUser } from '../src/shared/types'

let t: ReturnType<typeof makeCtx>
let dir: SessionUser
let eng: SessionUser
let tech: SessionUser
let outsider: SessionUser
let clientId: number

beforeEach(async () => {
  t = makeCtx()
  dir = await seedDirector(t.ctx)
  eng = await seedUser(t.ctx, dir, 'eng1', 'ENGINEER')
  tech = await seedUser(t.ctx, dir, 'tech1', 'TECHNICIAN')
  outsider = await seedUser(t.ctx, dir, 'tech2', 'TECHNICIAN')
  clientId = createClient(t.ctx.db, dir, { name: 'Infrastructure Client' }).id
})

afterEach(() => t.cleanup())

describe('intelligent project-centric workflow engine', () => {
  it('auto-generates a 7-stage workflow when a project is created and tailors activities by project type', () => {
    const roadProj = createProject(t.ctx.db, dir, {
      name: 'Highway Rehabilitation Phase 1',
      clientId,
      location: 'KM 0-12',
      projectType: 'Road and Pavement',
      consultingEngineerId: eng.id,
      assignments: [
        { userId: eng.id, role: 'ENGINEER' },
        { userId: tech.id, role: 'TECHNICIAN' }
      ]
    })

    const concProj = createProject(t.ctx.db, dir, {
      name: 'Precast Yard Concrete QC',
      clientId,
      location: 'Plant B',
      projectType: 'Concrete Quality Control',
      consultingEngineerId: eng.id
    })

    const wfRoad = getProjectWorkflow(t.ctx.db, eng, roadProj.id)
    const wfConc = getProjectWorkflow(t.ctx.db, eng, concProj.id)

    expect(wfRoad.stages.map((s) => s.stageNumber)).toEqual([1, 2, 3, 4, 5, 6, 7])
    expect(wfConc.stages.map((s) => s.stageNumber)).toEqual([1, 2, 3, 4, 5, 6, 7])

    const roadTests = wfRoad.stages.flatMap((s) => s.activities).map((a) => a.testTypeCode).filter(Boolean)
    const concTests = wfConc.stages.flatMap((s) => s.activities).map((a) => a.testTypeCode).filter(Boolean)

    expect(roadTests).toEqual(expect.arrayContaining(['DCP', 'FDT', 'PROCTOR', 'CBR']))
    expect(roadTests).not.toContain('CUBE_CRUSHING')

    expect(concTests).toEqual(expect.arrayContaining(['REBOUND_HAMMER', 'CUBE_CRUSHING', 'FA_SIEVE_ANALYSIS', 'CA_SIEVE_ANALYSIS']))
    expect(concTests).not.toContain('CBR')

    expect(wfRoad.nextRecommendedAction?.activityCode).toBe('WF-1.1')
  })

  it('allows parallel activities once dependencies permit while blocking premature execution on unmet prerequisites', () => {
    const proj = createProject(t.ctx.db, dir, {
      name: 'Substation Foundation Study',
      clientId,
      location: 'Sector 7',
      projectType: 'Geotechnical Investigation',
      consultingEngineerId: eng.id,
      assignments: [
        { userId: eng.id, role: 'ENGINEER' },
        { userId: tech.id, role: 'TECHNICIAN' }
      ]
    })

    let wf = getProjectWorkflow(t.ctx.db, tech, proj.id)
    const setup1 = wf.stages[0].activities[0] // WF-1.1
    const setup2 = wf.stages[0].activities[1] // WF-1.2
    const sptAct = wf.stages[1].activities.find((a) => a.testTypeCode === 'SPT')!
    const labMoist = wf.stages[3].activities.find((a) => a.testTypeCode === 'MOISTURE_CONTENT')!
    const labSieve = wf.stages[3].activities.find((a) => a.testTypeCode === 'SIEVE_ANALYSIS')!

    // Setup 2 and Lab tests are initially blocked by unmet dependencies
    expect(setup2.isBlocked).toBe(true)
    expect(labMoist.isBlocked).toBe(true)
    expect(() => transitionActivity(t.ctx.db, tech, { id: setup2.id, toStatus: 'IN_PROGRESS' })).toThrow(/Blocked/)
    expect(() => transitionActivity(t.ctx.db, tech, { id: labMoist.id, toStatus: 'IN_PROGRESS' })).toThrow(/Blocked/)

    // Complete WF-1.1 (tech executes/submits, eng approves)
    transitionActivity(t.ctx.db, tech, { id: setup1.id, toStatus: 'IN_PROGRESS' })
    transitionActivity(t.ctx.db, tech, { id: setup1.id, toStatus: 'SUBMITTED', resultsSummary: 'Scope signed off' })
    transitionActivity(t.ctx.db, eng, { id: setup1.id, toStatus: 'APPROVED', comments: 'Approved setup' })

    // Register a sample -> Stage 4 lab activities become unblocked IN PARALLEL even while SPT field investigation has NOT even started!
    createSample(t.ctx.db, tech, { projectId: proj.id, sampleType: 'DISTURBED', description: 'TP-1 0.5m' })
    wf = getProjectWorkflow(t.ctx.db, tech, proj.id)
    const sptAfter = wf.stages[1].activities.find((a) => a.id === sptAct.id)!
    const moistAfter = wf.stages[3].activities.find((a) => a.id === labMoist.id)!
    const sieveAfter = wf.stages[3].activities.find((a) => a.id === labSieve.id)!

    expect(sptAfter.status).toBe('NOT_STARTED')
    expect(moistAfter.isBlocked).toBe(false)
    expect(sieveAfter.isBlocked).toBe(false)

    // Both Moisture Content and Sieve Analysis run & complete concurrently without waiting on SPT
    transitionActivity(t.ctx.db, tech, { id: moistAfter.id, toStatus: 'IN_PROGRESS' })
    transitionActivity(t.ctx.db, tech, { id: sieveAfter.id, toStatus: 'IN_PROGRESS' })
    transitionActivity(t.ctx.db, tech, { id: moistAfter.id, toStatus: 'SUBMITTED', resultsSummary: 'w = 14.2%' })
    wf = transitionActivity(t.ctx.db, eng, { id: moistAfter.id, toStatus: 'APPROVED', comments: 'OK' })

    expect(wf.counts.completed).toBe(2)
    expect(getProject(t.ctx.db, eng, proj.id).workflowProgressPct).toBeGreaterThan(0)
  })

  it('enforces lifecycle, rejection/correction loop, RBAC, and prevents auto-approval of engineering analysis', () => {
    const proj = createProject(t.ctx.db, dir, {
      name: 'Materials Yard Verification',
      clientId,
      location: 'Quarry 3',
      projectType: 'Materials Testing',
      consultingEngineerId: eng.id,
      assignments: [
        { userId: eng.id, role: 'ENGINEER' },
        { userId: tech.id, role: 'TECHNICIAN' }
      ]
    })

    let wf = getProjectWorkflow(t.ctx.db, eng, proj.id)
    const setup1 = wf.stages[0].activities[0]

    // Assign -> Start -> Submit -> Reject with reason -> Rework -> Under Review -> Approve
    expect(() =>
      transitionActivity(t.ctx.db, tech, { id: setup1.id, toStatus: 'ASSIGNED', assignedTechnicianId: tech.id })
    ).toThrow(/engineers or directors/)

    transitionActivity(t.ctx.db, eng, { id: setup1.id, toStatus: 'ASSIGNED', assignedTechnicianId: tech.id })
    transitionActivity(t.ctx.db, tech, { id: setup1.id, toStatus: 'IN_PROGRESS', observations: 'Drafted scope' })
    transitionActivity(t.ctx.db, tech, { id: setup1.id, toStatus: 'SUBMITTED', resultsSummary: 'Initial draft' })

    // Rejection requires a reason and returns to technician; technician cannot approve
    expect(() => transitionActivity(t.ctx.db, tech, { id: setup1.id, toStatus: 'APPROVED' })).toThrow(/permission/)
    expect(() => transitionActivity(t.ctx.db, eng, { id: setup1.id, toStatus: 'REJECTED', rejectionReason: '' })).toThrow(/reason/)

    wf = transitionActivity(t.ctx.db, eng, {
      id: setup1.id,
      toStatus: 'REJECTED',
      rejectionReason: 'Add ASTM C136 clause reference'
    })
    const rejectedAct = wf.stages[0].activities[0]
    expect(rejectedAct.status).toBe('REJECTED')
    expect(rejectedAct.rejectionReason).toBe('Add ASTM C136 clause reference')
    expect(rejectedAct.reviews.length).toBeGreaterThanOrEqual(2)

    transitionActivity(t.ctx.db, tech, { id: setup1.id, toStatus: 'IN_PROGRESS', observations: 'Added ASTM C136' })
    transitionActivity(t.ctx.db, tech, { id: setup1.id, toStatus: 'SUBMITTED' })
    transitionActivity(t.ctx.db, eng, { id: setup1.id, toStatus: 'UNDER_REVIEW', comments: 'Checking clauses' })
    wf = transitionActivity(t.ctx.db, eng, { id: setup1.id, toStatus: 'APPROVED', comments: 'Verified' })
    expect(wf.stages[0].activities[0].status).toBe('APPROVED')

    // Remove QA prerequisite on Analysis to test Analysis explicit review guard
    const analysisAct = wf.stages[5].activities[0]
    for (const dep of analysisAct.dependencies) removeActivityDependency(t.ctx.db, eng, dep.id)
    transitionActivity(t.ctx.db, eng, { id: analysisAct.id, toStatus: 'IN_PROGRESS' })
    transitionActivity(t.ctx.db, eng, { id: analysisAct.id, toStatus: 'SUBMITTED' })
    expect(() => transitionActivity(t.ctx.db, eng, { id: analysisAct.id, toStatus: 'APPROVED' })).toThrow(/auto-approved/)
  })

  it('supports authorized engineer activity customization, setup updates, dependency cycle prevention, and org/lab isolation', () => {
    const proj = createProject(t.ctx.db, dir, {
      name: 'Airfield Apron Concrete',
      clientId,
      location: 'Gate 4',
      projectType: 'Other',
      consultingEngineerId: eng.id,
      assignments: [{ userId: eng.id, role: 'ENGINEER' }, { userId: tech.id, role: 'TECHNICIAN' }]
    })

    let wf = getProjectWorkflow(t.ctx.db, eng, proj.id)
    const stage4 = wf.stages[3]

    // Technician cannot add/modify workflow definition
    expect(() =>
      createActivity(t.ctx.db, tech, {
        projectId: proj.id,
        stageId: stage4.id,
        name: 'Unauthorized Activity',
        category: 'LABORATORY'
      })
    ).toThrow(/permission/)

    wf = createActivity(t.ctx.db, eng, {
      projectId: proj.id,
      stageId: stage4.id,
      name: 'Aggregate Moisture Check',
      category: 'LABORATORY',
      testTypeCode: 'CA_MOISTURE_CONTENT',
      priority: 'HIGH',
      assignedTechnicianId: tech.id
    })
    const customAct = wf.stages[3].activities.find((a) => a.name === 'Aggregate Moisture Check')!
    expect(customAct.status).toBe('ASSIGNED')

    wf = updateActivity(t.ctx.db, eng, {
      id: customAct.id,
      name: 'Coarse Aggregate Oven Moisture',
      category: 'LABORATORY',
      priority: 'CRITICAL'
    })
    expect(wf.stages[3].activities.find((a) => a.id === customAct.id)?.priority).toBe('CRITICAL')

    const stageIds = wf.stages[3].activities.map((a) => a.id).reverse()
    wf = reorderActivities(t.ctx.db, eng, { stageId: stage4.id, orderedActivityIds: stageIds })
    expect(wf.stages[3].activities[0].id).toBe(stageIds[0])

    // Cycle check: A -> B, then B -> A must throw
    const firstAct = wf.stages[3].activities[0]
    const secondAct = wf.stages[3].activities[1]
    if (firstAct && secondAct && firstAct.id !== secondAct.id) {
      addActivityDependency(t.ctx.db, eng, { activityId: firstAct.id, dependsOnActivityId: secondAct.id })
      expect(() =>
        addActivityDependency(t.ctx.db, eng, { activityId: secondAct.id, dependsOnActivityId: firstAct.id })
      ).toThrow(/circular/)
    }

    wf = deleteActivity(t.ctx.db, eng, { id: customAct.id, reason: 'Superseded by setup schedule' })
    expect(wf.stages[3].activities.some((a) => a.id === customAct.id)).toBe(false)

    // Setup update merges new testingSchedule entries
    wf = updateProjectSetup(t.ctx.db, eng, {
      projectId: proj.id,
      scopeOfWork: 'Core concrete and aggregate testing',
      clientRequirements: 'Submit signed PDF within 7 days',
      applicableStandards: ['BS EN 12390-3', 'BS 812-112'],
      testingSchedule: [{ testCategory: 'LABORATORY', testTypeCode: 'CA_AIV', quantity: 2 }],
      projectSpecifications: 'AIV <= 25%',
      syncScheduledActivities: true
    })
    expect(wf.stages[3].activities.some((a) => a.testTypeCode === 'CA_AIV')).toBe(true)

    // Multi-organization / multi-laboratory isolation
    t.ctx.db.prepare("INSERT INTO organizations (id, code, name) VALUES (2, 'EXT-ORG', 'External Client Org')").run()
    t.ctx.db.prepare("INSERT INTO laboratories (id, organization_id, code, name) VALUES (2, 2, 'EXT-LAB', 'External Lab')").run()
    const externalDirector: SessionUser = { ...dir, organizationId: 2, laboratoryId: 2 }
    expect(listProjects(t.ctx.db, externalDirector)).toHaveLength(0)
    expect(() => getProjectWorkflow(t.ctx.db, externalDirector, proj.id)).toThrow(/access/)
    expect(() => getProjectWorkflow(t.ctx.db, outsider, proj.id)).toThrow(/access/)
  })

  it('queues offline mutations in sync_outbox, exports checksummed batch, and processes acknowledgements', () => {
    const proj = createProject(t.ctx.db, dir, {
      name: 'Offline Sync Harbor Project',
      clientId,
      location: 'Pier 2',
      projectType: 'Earthworks',
      consultingEngineerId: eng.id
    })

    const initialStatus = getSyncStatus(t.ctx.db, dir, proj.id)
    expect(initialStatus.pendingCount).toBeGreaterThanOrEqual(2) // project + workflow creation

    const batch = exportPendingSyncBatch(t.ctx.db, dir, proj.id)
    expect(batch.itemCount).toBeGreaterThanOrEqual(2)
    expect(batch.sha256).toHaveLength(64)
    expect(getSyncStatus(t.ctx.db, dir, proj.id).exportedCount).toBe(batch.itemCount)

    const uuids = batch.items.map((i) => i.outboxUuid)
    const afterAck = acknowledgeSyncBatch(t.ctx.db, dir, { outboxUuids: uuids, status: 'SYNCED' })
    expect(afterAck.syncedCount).toBeGreaterThanOrEqual(uuids.length)
  })

  it('connects Field -> Sample -> Lab -> QA -> Engineering Analysis (approved only) -> Consolidated Report end-to-end', async () => {
    const proj = createProject(t.ctx.db, dir, {
      name: 'Bypass Culvert Geotechnical Study',
      clientId,
      location: 'Chainage 4+200',
      projectType: 'Geotechnical Investigation',
      scopeOfWork: 'Borehole SPT + classification lab testing',
      applicableStandards: ['ASTM D1586', 'ASTM D2487'],
      consultingEngineerId: eng.id,
      assignments: [
        { userId: eng.id, role: 'ENGINEER' },
        { userId: tech.id, role: 'TECHNICIAN' }
      ]
    })

    const loc = createLocation(t.ctx.db, tech, { projectId: proj.id, name: 'Culvert North' })
    const bh = createBorehole(t.ctx.db, tech, { projectId: proj.id, locationId: loc.id, reference: 'BH-01', depthM: 12 })

    // Stage 2: Field investigation (SPT)
    const sptStd = listFieldStandards(t.ctx.db, { testTypeCode: 'SPT' })[0].id
    const ft = createFieldTest(t.ctx.db, tech, {
      projectId: proj.id,
      locationId: loc.id,
      boreholeId: bh.id,
      testTypeCode: 'SPT',
      standardEditionId: sptStd
    })
    saveFieldMeasurements(t.ctx.db, tech, {
      id: ft.id,
      rawInput: {
        depthM: 3.0,
        samplerType: 'SPLIT_SPOON',
        hammerType: 'AUTOMATIC',
        rodLengthM: 4.5,
        boreholeDiameterMm: 100,
        energyRatioPct: 75,
        blows0To150: 4,
        blows150To300: 7,
        blows300To450: 9,
        soilDescription: 'Medium dense silty sand'
      }
    })
    calculateFieldTest(t.ctx.db, tech, { id: ft.id })
    submitFieldTest(t.ctx.db, tech, { id: ft.id })
    approveTest(t.ctx.db, eng, { testCategory: 'FIELD', testId: ft.id, comments: 'SPT log verified' })

    let wf = getProjectWorkflow(t.ctx.db, eng, proj.id)
    expect(wf.stages[1].activities.find((a) => a.fieldTestId === ft.id)?.status).toBe('APPROVED')

    // Stage 3: Sample registered & traced directly to originating field test -> auto-generates/links Stage 4 lab activities
    const sample = createSample(t.ctx.db, tech, {
      projectId: proj.id,
      originFieldTestId: ft.id,
      sampleType: 'SPT_SPLIT_SPOON',
      depthFromM: 3.0,
      depthToM: 3.45,
      receivedAt: '2026-11-29',
      assignedLabUserId: tech.id
    })
    expect(sample.locationId).toBe(loc.id)
    expect(sample.boreholeId).toBe(bh.id)
    expect(sample.originFieldTestId).toBe(ft.id)
    expect(sample.originFieldTestRef).toBe(ft.testReference)

    wf = getProjectWorkflow(t.ctx.db, tech, proj.id)
    const sieveAct = wf.stages[3].activities.find((a) => a.testTypeCode === 'SIEVE_ANALYSIS' && a.sampleId === sample.id)
    expect(sieveAct).toBeDefined()

    // Stage 4 & 5: Execute one approved Sieve Analysis + one DRAFT Moisture test
    const sieveStd = listStandards(t.ctx.db, { testTypeCode: 'SIEVE_ANALYSIS' })[0].id
    const sieveTest = createLabTest(t.ctx.db, tech, {
      projectId: proj.id,
      sampleId: sample.id,
      testTypeCode: 'SIEVE_ANALYSIS',
      standardEditionId: sieveStd
    })
    saveLabMeasurements(t.ctx.db, tech, {
      id: sieveTest.id,
      rawInput: {
        totalDryMassG: 500,
        panMassG: 100,
        washingUsed: true,
        sieves: [
          { sieveSizeMm: 4.75, massRetainedG: 50 },
          { sieveSizeMm: 0.075, massRetainedG: 350 }
        ]
      }
    })
    calculateLabTest(t.ctx.db, tech, { id: sieveTest.id })
    submitLabTest(t.ctx.db, tech, { id: sieveTest.id })
    approveTest(t.ctx.db, eng, { testCategory: 'LAB', testId: sieveTest.id, comments: 'Gradation approved' })

    const moistStd = listStandards(t.ctx.db, { testTypeCode: 'MOISTURE_CONTENT' })[0].id
    const draftMoist = createLabTest(t.ctx.db, tech, {
      projectId: proj.id,
      sampleId: sample.id,
      testTypeCode: 'MOISTURE_CONTENT',
      standardEditionId: moistStd
    })
    saveLabMeasurements(t.ctx.db, tech, {
      id: draftMoist.id,
      rawInput: {
        trials: [{ containerId: 'C1', containerMassG: 10, wetSoilPlusContainerG: 65, drySoilPlusContainerG: 55 }]
      }
    })
    calculateLabTest(t.ctx.db, tech, { id: draftMoist.id })

    // Stage 6: Approved-only Engineering Analysis excludes draft test
    const approvedAnalysis = getProjectAnalysis(t.ctx.db, eng, proj.id, { approvedOnly: true })
    expect(approvedAnalysis.approvedLabCount).toBe(1)
    expect(approvedAnalysis.unapprovedLabCount).toBe(1)
    expect(approvedAnalysis.approvedFieldCount).toBe(1)

    saveInterpretation(t.ctx.db, eng, {
      projectId: proj.id,
      testCategory: 'PROJECT',
      summary: 'Silty sand stratum with SPT N=16 and 20% fines.',
      recommendation: 'Suitable for shallow spread footings at 150 kPa allowable bearing.'
    })
    wf = getProjectWorkflow(t.ctx.db, eng, proj.id)
    expect(wf.stages[5].activities[0].status).toBe('IN_PROGRESS') // Never auto-approved

    // Stage 7: Final Consolidated Report (approved data only)
    const report = await generateReport(t.ctx, eng, {
      projectId: proj.id,
      reportKind: 'CONSOLIDATED_PROJECT',
      approvedOnly: true,
      notes: 'Approved dataset only'
    })
    const pdfBytes = readFileSync(resolveReportFile(t.ctx, eng, report.revisions[0].id).path)
    expect(pdfBytes.subarray(0, 5).toString('ascii')).toBe('%PDF-')

    wf = getProjectWorkflow(t.ctx.db, eng, proj.id)
    expect(wf.stages[6].activities[0].status).toBe('SUBMITTED')

    issueReportRevision(t.ctx, dir, { revisionId: report.revisions[0].id, notes: 'Issued for construction' })
    wf = getProjectWorkflow(t.ctx.db, dir, proj.id)
    expect(wf.stages[6].activities[0].status).toBe('APPROVED')
  })

  it('supports streamlined project creation, inline location/sample onboarding, auto-calc submit, RBAC approval, and PDF reporting', async () => {
    const dir = await seedDirector(t.ctx)
    const eng = await seedUser(t.ctx, dir, 'eng_ux', 'ENGINEER')
    const tech = await seedUser(t.ctx, dir, 'tech_ux', 'TECHNICIAN')
    const client = createClient(t.ctx.db, dir, { name: 'KCCA Roads' })

    // 1. Minimal Project Creation (matching simplified ProjectFormModal essential fields + ACTIVE default)
    const proj = createProject(t.ctx.db, dir, {
      name: 'Streamlined Road Trial',
      clientId: client.id,
      location: 'Kampala Central',
      projectType: 'Road and Pavement',
      status: 'ACTIVE',
      assignments: [
        { userId: eng.id, role: 'ENGINEER' },
        { userId: tech.id, role: 'TECHNICIAN' }
      ]
    })
    expect(proj.status).toBe('ACTIVE')

    // 2. Inline Location + Field Test creation (zero dead-end flow from AddProjectTestModal)
    const inlineLoc = createLocation(t.ctx.db, tech, {
      projectId: proj.id,
      name: 'Kampala Central',
      description: ''
    })
    const dcpStd = listFieldStandards(t.ctx.db, { testTypeCode: 'DCP' })[0].id
    const ft = createFieldTest(t.ctx.db, tech, {
      projectId: proj.id,
      locationId: inlineLoc.id,
      testTypeCode: 'DCP',
      standardEditionId: dcpStd,
      testDate: '2026-12-03'
    })
    saveFieldMeasurements(t.ctx.db, tech, {
      id: ft.id,
      rawInput: {
        initialDepthMm: 0,
        soilProfileNotes: 'Silty gravel subgrade',
        includeEmpiricalCbrEstimate: true,
        entryMode: 'HEARTLAND_EXCEL',
        testPoint: 'KM 0+200',
        zeroReadingMm: 70,
        testStartDepthM: 0,
        rodExtensionOffsetMm: 0,
        cbrCorrelation: 'HEARTLAND_TRL',
        bearingIntervalM: 0.3,
        bearingFactorOfSafety: 3,
        excelRows: [
          { blows: 2, scaleReadingMm: 220 },
          { blows: 4, scaleReadingMm: 410 }
        ],
        readings: []
      }
    })
    calculateFieldTest(t.ctx.db, tech, { id: ft.id })
    submitFieldTest(t.ctx.db, tech, { id: ft.id })

    // Technician cannot approve their own or any submitted test
    expect(() => approveTest(t.ctx.db, tech, { testCategory: 'FIELD', testId: ft.id })).toThrow(/permission/)

    // 3. Inline Sample + Lab Test creation (zero dead-end flow from AddProjectTestModal)
    const inlineSample = createSample(t.ctx.db, tech, {
      projectId: proj.id,
      reference: '',
      sampleType: 'DISTURBED',
      description: 'Subgrade trial pit'
    })
    const moistStd = listStandards(t.ctx.db, { testTypeCode: 'MOISTURE_CONTENT' })[0].id
    const lt = createLabTest(t.ctx.db, tech, {
      projectId: proj.id,
      sampleId: inlineSample.id,
      testTypeCode: 'MOISTURE_CONTENT',
      standardEditionId: moistStd,
      testDate: '2026-12-03'
    })
    saveLabMeasurements(t.ctx.db, tech, {
      id: lt.id,
      rawInput: {
        trials: [{ containerId: 'T1', containerMassG: 12, wetSoilPlusContainerG: 72, drySoilPlusContainerG: 62 }]
      }
    })
    calculateLabTest(t.ctx.db, tech, { id: lt.id })
    submitLabTest(t.ctx.db, tech, { id: lt.id })

    // 4. Engineer reviews & approves both tests
    approveTest(t.ctx.db, eng, { testCategory: 'FIELD', testId: ft.id, comments: 'Verified DCP profile' })
    approveTest(t.ctx.db, eng, { testCategory: 'LAB', testId: lt.id, comments: 'Moisture content verified' })

    const analysis = getProjectAnalysis(t.ctx.db, eng, proj.id, { approvedOnly: true })
    expect(analysis.approvedFieldCount).toBe(1)
    expect(analysis.approvedLabCount).toBe(1)

    // 5. Generate & preview Consolidated PDF report
    const report = await generateReport(t.ctx, eng, {
      projectId: proj.id,
      reportKind: 'CONSOLIDATED_PROJECT',
      approvedOnly: true
    })
    const pdfBytes = readFileSync(resolveReportFile(t.ctx, eng, report.revisions[0].id).path)
    expect(pdfBytes.subarray(0, 5).toString('ascii')).toBe('%PDF-')
  })
})
