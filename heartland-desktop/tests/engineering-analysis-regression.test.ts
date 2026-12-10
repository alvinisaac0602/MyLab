import { afterEach, describe, expect, it } from 'vitest'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { makeCtx, seedDirector, seedUser } from './helpers'
import { AppContext } from '../src/main/context'
import { currentSchemaVersion, openDatabase } from '../src/main/db/database'
import { migrations } from '../src/main/db/migrations'
import { classifyAashto } from '../src/main/engineering/analysis/aashto'
import {
  classifyFinenessModulus,
  computeAggregateSurfaceMoistureState
} from '../src/main/engineering/analysis/fineAggregateAnalysis'
import { computeSoilPhaseRelations } from '../src/main/engineering/analysis/phaseRelations'
import { evaluateGradingEnvelope } from '../src/main/engineering/analysis/specs'
import { classifyUscs } from '../src/main/engineering/analysis/uscs'
import { verifyAuditChain } from '../src/main/services/audit'
import { listMigrationRuns } from '../src/main/services/updater'
import { createSpecLimit } from '../src/main/services/analysis'
import { createClient } from '../src/main/services/clients'
import {
  createSpecSet,
  getAssessment,
  getEngineeringAnalysisReportData,
  getEngineeringAnalysisWorkspace,
  listAssessments,
  listSpecSets,
  saveAssessment,
  transitionAssessment,
  upsertGradingEnvelopePoint
} from '../src/main/services/engineeringAnalysis'
import { calculateLabTest, createLabTest, listStandards, saveLabMeasurements, submitLabTest } from '../src/main/services/labTests'
import { createProject, getProject, setProjectArchived, updateProject } from '../src/main/services/projects'
import { approveTest } from '../src/main/services/qa'
import { generateReport, resolveReportFile } from '../src/main/services/reports'
import { createSample } from '../src/main/services/samples'
import { createLocation } from '../src/main/services/sitedata'

const cleanups: (() => void)[] = []
afterEach(() => {
  while (cleanups.length > 0) cleanups.pop()?.()
})

describe('Stage 8 Comprehensive Regression & Verification Suite', () => {
  it('matches independently hand-calculated engineering formulas, unit conversions, and missing-input guards', () => {
    // 1. AASHTO M 145 / ASTM D3282 hand-calculated benchmarks
    // Clay: #200 = 65%, LL = 52, PI = 28 -> GI = (65-35)*(0.2+0.005*(52-40)) + 0.01*(65-15)*(28-10) = 7.8 + 9.0 = 16.8 -> 17
    const clay = classifyAashto({
      pctPassing2000: 100,
      pctPassing0425: 90,
      pctPassing0075: 65,
      ll: 52,
      pi: 28,
      nonPlastic: false
    })
    expect(clay.status).toBe('CLASSIFIED')
    expect(clay.group).toBe('A-7-6')
    expect(clay.groupIndex).toBe(17)
    expect(clay.fullSymbol).toBe('A-7-6 (17)')

    // Silty sand: #200 = 22%, LL = 30, PI = 6 -> A-2-4 (0)
    const siltySand = classifyAashto({
      pctPassing2000: 85,
      pctPassing0425: 55,
      pctPassing0075: 22,
      ll: 30,
      pi: 6,
      nonPlastic: false
    })
    expect(siltySand.group).toBe('A-2-4')
    expect(siltySand.groupIndex).toBe(0)

    // Well-graded stone/gravel: #10 = 40%, #40 = 22%, #200 = 8%, PI = 4 -> A-1-a (0)
    const gravel = classifyAashto({
      pctPassing2000: 40,
      pctPassing0425: 22,
      pctPassing0075: 8,
      ll: 20,
      pi: 4,
      nonPlastic: false
    })
    expect(gravel.group).toBe('A-1-a')
    expect(gravel.groupIndex).toBe(0)

    // Missing required sieve -> INCOMPLETE
    expect(
      classifyAashto({
        pctPassing2000: null,
        pctPassing0425: null,
        pctPassing0075: null,
        ll: 35,
        pi: 15,
        nonPlastic: false
      }).status
    ).toBe('INCOMPLETE')

    // 2. Soil Phase Relations & bulk/dry density moisture conversions
    // Bulk = 1.98 Mg/m3, w = 18.0%, Gs = 2.68 -> dry = 1.98/1.18 = 1.678, e = 2.68/1.678 - 1 = 0.597, n = 37.4%, Sr = 80.8%
    const phaseFromBulk = computeSoilPhaseRelations({
      moisturePct: 18.0,
      bulkDensityMgM3: 1.98,
      dryDensityMgM3: null,
      specificGravityGs: 2.68
    })
    expect(phaseFromBulk.status).toBe('COMPLETE')
    expect(phaseFromBulk.dryDensityMgM3).toBeCloseTo(1.678, 3)
    expect(phaseFromBulk.voidRatio).toBeCloseTo(0.597, 3)
    expect(phaseFromBulk.porosityPct).toBeCloseTo(37.4, 1)
    expect(phaseFromBulk.degreeOfSaturationPct).toBeCloseTo(80.8, 1)

    // Inverse conversion: dryDensity -> bulkDensity
    const phaseFromDry = computeSoilPhaseRelations({
      moisturePct: 18.0,
      bulkDensityMgM3: null,
      dryDensityMgM3: 1.678,
      specificGravityGs: 2.68
    })
    expect(phaseFromDry.status).toBe('COMPLETE')
    expect(phaseFromDry.bulkDensityMgM3).toBeCloseTo(1.98, 2)

    // Never assumes missing Gs
    const partialPhase = computeSoilPhaseRelations({
      moisturePct: 18.0,
      bulkDensityMgM3: 1.98,
      dryDensityMgM3: null,
      specificGravityGs: null
    })
    expect(partialPhase.status).toBe('PARTIAL')
    expect(partialPhase.voidRatio).toBeNull()
    expect(partialPhase.porosityPct).toBeNull()
    expect(partialPhase.degreeOfSaturationPct).toBeNull()

    // Inconsistent physical bounds (e <= 0 and Sr > 102%)
    const impossibleDensity = computeSoilPhaseRelations({
      moisturePct: 10.0,
      bulkDensityMgM3: null,
      dryDensityMgM3: 2.75,
      specificGravityGs: 2.65
    })
    expect(impossibleDensity.status).toBe('INCONSISTENT')
    expect(impossibleDensity.warnings.length).toBeGreaterThan(0)

    const oversaturated = computeSoilPhaseRelations({
      moisturePct: 35.0,
      bulkDensityMgM3: null,
      dryDensityMgM3: 1.8,
      specificGravityGs: 2.65
    })
    expect(oversaturated.status).toBe('INCONSISTENT')
    expect(oversaturated.warnings.some((w) => w.includes('100%'))).toBe(true)

    // 3. USCS A-line discrimination (CH above A-line vs ML below A-line at LL = 60, A-line PI = 0.73*40 = 29.2)
    const fatClay = classifyUscs({
      pctPassing475: 95,
      pctPassing075: 75,
      cu: null,
      cc: null,
      ll: 60,
      pi: 35,
      nonPlastic: false
    })
    expect(fatClay.status).toBe('CLASSIFIED')
    expect(fatClay.symbol).toBe('CH')

    const silt = classifyUscs({
      pctPassing475: 95,
      pctPassing075: 75,
      cu: null,
      cc: null,
      ll: 40,
      pi: 8, // below A-line (0.73*20 = 14.6)
      nonPlastic: false
    })
    expect(silt.status).toBe('CLASSIFIED')
    expect(silt.symbol).toBe('ML')

    // 4. Fine Aggregate Fineness Modulus & SSD Surface Moisture State
    expect(classifyFinenessModulus(2.75)).toContain('Medium sand')
    const ssdState = computeAggregateSurfaceMoistureState(4.2, 1.5)
    expect(ssdState.stateLabel).toBe('WET_FREE_MOISTURE')
    expect(ssdState.freeSurfaceMoisturePct).toBeCloseTo(2.7, 2)

    // 5. Grading Envelope precision across 20 / 4.75 / 0.075 mm
    const envEval = evaluateGradingEnvelope(
      [
        { sieveSizeMm: 20, pctPassing: 98.5 },
        { sieveSizeMm: 4.75, pctPassing: 62.0 },
        { sieveSizeMm: 0.075, pctPassing: 7.5 }
      ],
      [
        { sieveSizeMm: 20, minPassingPct: 90, maxPassingPct: 100 },
        { sieveSizeMm: 4.75, minPassingPct: 45, maxPassingPct: 75 },
        { sieveSizeMm: 0.075, minPassingPct: 0, maxPassingPct: 5 }
      ]
    )
    expect(envEval.overallStatus).toBe('FAIL')
    expect(envEval.rows.find((r) => r.sieveSizeMm === 20)?.status).toBe('PASS')
    expect(envEval.rows.find((r) => r.sieveSizeMm === 4.75)?.status).toBe('PASS')
    expect(envEval.rows.find((r) => r.sieveSizeMm === 0.075)?.status).toBe('FAIL')
  })

  it('handles empty projects, invalid inputs, multi-specification switching, RBAC matrix, and archived locks', async () => {
    const t = makeCtx()
    cleanups.push(t.cleanup)
    const dir = await seedDirector(t.ctx)
    const eng = await seedUser(t.ctx, dir, 'eng_assigned', 'ENGINEER')
    const outsiderEng = await seedUser(t.ctx, dir, 'eng_outsider', 'ENGINEER')
    const tech = await seedUser(t.ctx, dir, 'tech_assigned', 'TECHNICIAN')

    const clientId = createClient(t.ctx.db, dir, { name: 'Regional Works Department' }).id
    const projectId = createProject(t.ctx.db, dir, {
      name: 'Empty & RBAC Verification Project',
      clientId,
      location: 'Sector A',
      projectType: 'Road and Pavement',
      assignments: [
        { userId: eng.id, role: 'ENGINEER' },
        { userId: tech.id, role: 'TECHNICIAN' }
      ]
    }).id

    // Empty project works cleanly without error
    const emptyWs = getEngineeringAnalysisWorkspace(t.ctx.db, eng, { projectId, approvedOnly: false })
    expect(emptyWs.counts.totalLabTests).toBe(0)
    expect(emptyWs.counts.totalFieldTests).toBe(0)
    expect(emptyWs.projectAssessment.locationMatrix).toEqual([])
    const emptyPayload = getEngineeringAnalysisReportData(t.ctx.db, eng, { projectId })
    expect(emptyPayload.projectId).toBe(projectId)

    // Invalid inputs rejected via Zod validation
    expect(() => createSpecSet(t.ctx.db, eng, { projectId, name: ' ', materialCategory: 'SOIL' })).toThrow()
    expect(() =>
      getEngineeringAnalysisWorkspace(t.ctx.db, eng, { projectId: -5, approvedOnly: false })
    ).toThrow()
    expect(() =>
      saveAssessment(t.ctx.db, eng, {
        projectId,
        scope: 'PROJECT_WIDE',
        materialCategory: 'PROJECT_WIDE',
        title: 'ab'
      })
    ).toThrow()

    // RBAC Matrix checks
    expect(() => getEngineeringAnalysisWorkspace(t.ctx.db, outsiderEng, { projectId })).toThrow(/access/)
    expect(() => getEngineeringAnalysisReportData(t.ctx.db, outsiderEng, { projectId })).toThrow(/access/)
    expect(() => listSpecSets(t.ctx.db, outsiderEng, { projectId })).toThrow(/access/)
    expect(() => listAssessments(t.ctx.db, outsiderEng, { projectId })).toThrow(/access/)

    // Technician can read workspace/specs, cannot mutate specs or assessments
    expect(getEngineeringAnalysisWorkspace(t.ctx.db, tech, { projectId }).projectId).toBe(projectId)
    expect(() => createSpecSet(t.ctx.db, tech, { projectId, name: 'Tech Spec', materialCategory: 'SOIL' })).toThrow(/permission/)

    // Assigned Engineer can create project spec set, but cannot create global spec set (projectId: null requires standards.manage)
    expect(() =>
      createSpecSet(t.ctx.db, eng, { projectId: null, name: 'Global Spec Attempt', materialCategory: 'SOIL' })
    ).toThrow(/permission/)

    // Director can create global spec set
    const globalSet = createSpecSet(t.ctx.db, dir, {
      projectId: null,
      name: 'National Road Spec Global',
      materialCategory: 'SOIL',
      standardCode: 'BS 1377',
      editionYear: '1990'
    })
    expect(globalSet.projectId).toBeNull()

    // Add a real Soil Moisture test (average ~ 12.0%)
    const locId = createLocation(t.ctx.db, tech, { projectId, name: 'TP-01' }).id
    const sampleId = createSample(t.ctx.db, tech, { projectId, locationId: locId, sampleType: 'BULK' }).id
    const mcStd = listStandards(t.ctx.db, { testTypeCode: 'MOISTURE_CONTENT' })[0]
    const mc = createLabTest(t.ctx.db, tech, {
      projectId,
      sampleId,
      testTypeCode: 'MOISTURE_CONTENT',
      standardEditionId: mcStd.id
    })
    saveLabMeasurements(t.ctx.db, tech, {
      id: mc.id,
      rawInput: {
        trials: [
          { containerId: 'C1', containerMassG: 8, wetSoilPlusContainerG: 120, drySoilPlusContainerG: 108 },
          { containerId: 'C2', containerMassG: 8, wetSoilPlusContainerG: 120, drySoilPlusContainerG: 108 }
        ]
      }
    })
    calculateLabTest(t.ctx.db, tech, { id: mc.id })
    submitLabTest(t.ctx.db, tech, { id: mc.id })
    approveTest(t.ctx.db, eng, { testCategory: 'LAB', testId: mc.id, comments: 'Verified' })

    // Invalid grading envelope range rejected (min > max)
    const specStrict = createSpecSet(t.ctx.db, eng, {
      projectId,
      name: 'Strict Moisture Cap <= 10%',
      materialCategory: 'SOIL'
    })
    expect(() =>
      upsertGradingEnvelopePoint(t.ctx.db, eng, {
        specificationSetId: specStrict.id,
        testTypeCode: 'SIEVE_ANALYSIS',
        sieveSizeMm: 4.75,
        minPassingPct: 80,
        maxPassingPct: 50
      })
    ).toThrow()

    createSpecLimit(t.ctx.db, eng, {
      projectId,
      specificationSetId: specStrict.id,
      materialCategory: 'SOIL',
      comparisonMode: 'RANGE',
      minValue: null,
      maxValue: 10,
      units: '%',
      name: 'Strict OMC Moisture <= 10%',
      testTypeCode: 'MOISTURE_CONTENT',
      parameterKey: 'averageMoisturePct'
    })

    const specRelaxed = createSpecSet(t.ctx.db, eng, {
      projectId,
      name: 'Relaxed Moisture Cap <= 18%',
      materialCategory: 'SOIL'
    })
    createSpecLimit(t.ctx.db, eng, {
      projectId,
      specificationSetId: specRelaxed.id,
      materialCategory: 'SOIL',
      comparisonMode: 'RANGE',
      minValue: null,
      maxValue: 18,
      units: '%',
      name: 'Relaxed Moisture <= 18%',
      testTypeCode: 'MOISTURE_CONTENT',
      parameterKey: 'averageMoisturePct'
    })

    // Switching specification sets deterministically flips FAIL <-> PASS
    const wsStrict = getEngineeringAnalysisWorkspace(t.ctx.db, eng, {
      projectId,
      specificationSetId: specStrict.id,
      approvedOnly: true
    })
    const strictMetric = wsStrict.categories.find((c) => c.category === 'SOIL')!.metrics[0]
    expect(strictMetric.complianceStatus).toBe('FAIL')
    expect(Number(strictMetric.calculatedValue)).toBeCloseTo(12.0, 1)

    const wsRelaxed = getEngineeringAnalysisWorkspace(t.ctx.db, eng, {
      projectId,
      specificationSetId: specRelaxed.id,
      approvedOnly: true
    })
    const relaxedMetric = wsRelaxed.categories.find((c) => c.category === 'SOIL')!.metrics[0]
    expect(relaxedMetric.complianceStatus).toBe('PASS')
    expect(Number(relaxedMetric.calculatedValue)).toBeCloseTo(12.0, 1)

    // Archived project blocks Engineering Analysis writes while keeping reads active
    setProjectArchived(t.ctx.db, dir, { id: projectId, archived: true, reason: 'Stage 8 archive lock test' })
    expect(() =>
      createSpecSet(t.ctx.db, eng, { projectId, name: 'Should Block When Archived', materialCategory: 'SOIL' })
    ).toThrow(/archived/)
    expect(() =>
      saveAssessment(t.ctx.db, eng, {
        projectId,
        scope: 'PROJECT_WIDE',
        materialCategory: 'PROJECT_WIDE',
        title: 'Blocked Archived Assessment'
      })
    ).toThrow(/archived/)
    expect(getEngineeringAnalysisWorkspace(t.ctx.db, eng, { projectId }).projectId).toBe(projectId)

    setProjectArchived(t.ctx.db, dir, { id: projectId, archived: false, reason: 'Stage 8 restore test' })
  })

  it('upgrades v20 database with backup, persists analysis records across restart, and preserves project edits & PDF generation', async () => {
    const dirPath = mkdtempSync(join(tmpdir(), 'mylab-stage8-persist-'))
    cleanups.push(() => rmSync(dirPath, { recursive: true, force: true }))

    mkdirSync(join(dirPath, 'db'), { recursive: true })
    mkdirSync(join(dirPath, 'backups'), { recursive: true })
    const dbPath = join(dirPath, 'db', 'heartland.sqlite')

    // Build genuine v20 database with legacy client, project, sample, spec limit & report rows
    const oldDb = openDatabase(dbPath)
    for (const m of migrations.filter((x) => x.version <= 20)) oldDb.exec(m.sql)
    oldDb.exec('PRAGMA user_version = 20')
    oldDb.exec(`
      INSERT INTO clients (id, name) VALUES (1, 'Legacy Highways Client');
      INSERT INTO projects (id, reference, name, client_id, location, project_type)
      VALUES (1, 'HL-2026-001', 'Legacy Trunk Road', 1, 'Northern Corridor', 'Road and Pavement');
      INSERT INTO locations (id, project_id, name) VALUES (1, 1, 'Chainage 0+200');
      INSERT INTO samples (id, project_id, location_id, reference, sample_type)
      VALUES (1, 1, 1, 'SMP-0001', 'BULK');
      INSERT INTO standards (id, code, body, title) VALUES (1, 'BS 1377-2', 'BS', 'Moisture & Atterberg');
      INSERT INTO test_types (code, name, category, is_implemented) VALUES ('MOISTURE_CONTENT', 'Moisture Content', 'LABORATORY', 1);
      INSERT INTO specification_limits (id, project_id, name, test_type_code, parameter_key, min_value, max_value, units)
      VALUES (1, 1, 'Legacy Moisture Cap', 'MOISTURE_CONTENT', 'averageMoisturePct', 0, 22, '%');
      INSERT INTO reports (id, project_id, report_kind, report_reference, title)
      VALUES (1, 1, 'CONSOLIDATED_PROJECT', 'RPT-0001', 'Legacy Consolidated Report');
    `)
    oldDb.close()

    // Boot AppContext #1 -> auto-triggers pre-migration backup + v20 -> v21 migration
    const ctx1 = new AppContext(dirPath)
    cleanups.push(() => {
      try {
        ctx1.close()
      } catch {
        /* already closed */
      }
    })

    expect(currentSchemaVersion(ctx1.db)).toBe(migrations[migrations.length - 1].version)
    expect(ctx1.db.prepare('PRAGMA integrity_check').all()).toEqual([{ integrity_check: 'ok' }])
    expect(ctx1.db.prepare('PRAGMA foreign_key_check').all()).toEqual([])
    const runs = listMigrationRuns(ctx1.db)
    expect(runs.length).toBeGreaterThanOrEqual(1)
    expect(runs[0].fromVersion).toBe(20)
    expect(runs[0].toVersion).toBe(migrations[migrations.length - 1].version)
    expect(runs[0].backupPath).toBeTruthy()
    expect(existsSync(runs[0].backupPath!)).toBe(true)
    const backups = readdirSync(join(dirPath, 'backups', 'pre-migration')).filter((f) => f.endsWith('.sqlite'))
    expect(backups.length).toBeGreaterThanOrEqual(1)

    // Verify legacy records survived intact
    expect(ctx1.db.prepare('SELECT name FROM projects WHERE id = 1').get()).toEqual({ name: 'Legacy Trunk Road' })
    expect(ctx1.db.prepare('SELECT report_reference FROM reports WHERE id = 1').get()).toEqual({
      report_reference: 'RPT-0001'
    })

    // Seed Director + Engineer and assign to legacy project 1
    const dir = await seedDirector(ctx1)
    const eng = await seedUser(ctx1, dir, 'eng_persist', 'ENGINEER')
    const tech = await seedUser(ctx1, dir, 'tech_persist', 'TECHNICIAN')

    const existingProject = getProject(ctx1.db, dir, 1)
    updateProject(ctx1.db, dir, {
      ...existingProject,
      id: 1,
      consultingEngineerId: eng.id,
      assignments: [
        { userId: eng.id, role: 'ENGINEER' },
        { userId: tech.id, role: 'TECHNICIAN' }
      ],
      reason: 'Assign team post-upgrade'
    } as never)

    // Add an approved lab test for PDF consolidated report coexistence test
    const mcStd = listStandards(ctx1.db, { testTypeCode: 'MOISTURE_CONTENT' })[0]
    const lt = createLabTest(ctx1.db, tech, {
      projectId: 1,
      sampleId: 1,
      testTypeCode: 'MOISTURE_CONTENT',
      standardEditionId: mcStd.id
    })
    saveLabMeasurements(ctx1.db, tech, {
      id: lt.id,
      rawInput: {
        trials: [{ containerId: 'M1', containerMassG: 10, wetSoilPlusContainerG: 118, drySoilPlusContainerG: 108 }]
      }
    })
    calculateLabTest(ctx1.db, tech, { id: lt.id })
    submitLabTest(ctx1.db, tech, { id: lt.id })
    approveTest(ctx1.db, eng, { testCategory: 'LAB', testId: lt.id, comments: 'Approved for report' })

    // Create Spec Set, Grading Envelope, and Approved Engineering Assessment
    const specSet = createSpecSet(ctx1.db, eng, {
      projectId: 1,
      name: 'Stage 8 Persisted Spec Set',
      materialCategory: 'SOIL',
      standardCode: 'BS 1377',
      editionYear: '1990'
    })
    upsertGradingEnvelopePoint(ctx1.db, eng, {
      specificationSetId: specSet.id,
      testTypeCode: 'SIEVE_ANALYSIS',
      sieveSizeMm: 0.075,
      minPassingPct: 0,
      maxPassingPct: 35
    })
    const draft = saveAssessment(ctx1.db, eng, {
      projectId: 1,
      scope: 'PROJECT_WIDE',
      materialCategory: 'PROJECT_WIDE',
      specificationSetId: specSet.id,
      title: 'Persisted Corridor Assessment',
      observations: 'Moisture content uniform at Chainage 0+200.',
      findings: 'Subgrade meets preliminary moisture limit.',
      recommendations: 'Proceed to CBR testing.'
    })
    transitionAssessment(ctx1.db, eng, { id: draft.id, action: 'SUBMITTED' })
    const approved = transitionAssessment(ctx1.db, dir, { id: draft.id, action: 'APPROVED' })
    expect(approved.status).toBe('APPROVED')

    // Close DB completely to simulate application restart
    ctx1.close()

    // Reopen via AppContext #2 -> verifies idempotency and persistent storage
    const ctx2 = new AppContext(dirPath)
    cleanups.push(() => {
      try {
        ctx2.close()
      } catch {
        /* already closed */
      }
    })

    expect(currentSchemaVersion(ctx2.db)).toBe(migrations[migrations.length - 1].version)
    expect(verifyAuditChain(ctx2.db).valid).toBe(true)

    const persistedSets = listSpecSets(ctx2.db, eng, { projectId: 1 })
    const foundSet = persistedSets.find((s) => s.id === specSet.id)
    expect(foundSet).toBeDefined()
    expect(foundSet!.gradingEnvelopes).toHaveLength(1)

    const persistedAssessment = getAssessment(ctx2.db, eng, { id: draft.id })
    expect(persistedAssessment.status).toBe('APPROVED')
    expect(persistedAssessment.reviews?.map((r) => r.action)).toEqual(['CREATED', 'SUBMITTED', 'APPROVED'])

    // Edit project metadata after Engineering Analysis exists -> both remain intact
    const currProj = getProject(ctx2.db, dir, 1)
    updateProject(ctx2.db, dir, {
      ...currProj,
      id: 1,
      name: 'Legacy Trunk Road (Phase 2 Edited)',
      assignments: currProj.assignments.map((a) => ({ userId: a.userId, role: a.role })),
      reason: 'Confirm project editing coexistence'
    } as never)
    expect(getProject(ctx2.db, eng, 1).name).toBe('Legacy Trunk Road (Phase 2 Edited)')
    expect(getAssessment(ctx2.db, eng, { id: draft.id }).status).toBe('APPROVED')

    // Existing PDF report generation continues working normally
    const report = await generateReport(ctx2, dir, {
      projectId: 1,
      reportKind: 'CONSOLIDATED_PROJECT'
    })
    const pdfFile = resolveReportFile(ctx2, dir, report.revisions[0].id)
    expect(existsSync(pdfFile.path)).toBe(true)
    const pdfHeader = readFileSync(pdfFile.path).subarray(0, 5).toString('ascii')
    expect(pdfHeader).toBe('%PDF-')
  })
})
