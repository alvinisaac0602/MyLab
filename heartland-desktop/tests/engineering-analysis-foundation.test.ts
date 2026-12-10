import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { join } from 'node:path'
import { makeCtx, seedDirector, seedUser } from './helpers'
import { currentSchemaVersion, migrate, openDatabase } from '../src/main/db/database'
import { migrations } from '../src/main/db/migrations'
import { createClient } from '../src/main/services/clients'
import { createProject } from '../src/main/services/projects'
import { createSample } from '../src/main/services/samples'
import { createLocation } from '../src/main/services/sitedata'
import { calculateLabTest, createLabTest, listStandards, saveLabMeasurements, submitLabTest } from '../src/main/services/labTests'
import { approveTest } from '../src/main/services/qa'
import { verifyAuditChain } from '../src/main/services/audit'
import { createSpecLimit } from '../src/main/services/analysis'
import {
  cloneSpecSet,
  createSpecSet,
  deleteSpecSet,
  getAssessment,
  getEngineeringAnalysisWorkspace,
  listSpecSets,
  saveAssessment,
  transitionAssessment,
  upsertGradingEnvelopePoint
} from '../src/main/services/engineeringAnalysis'
import { evaluateGradingEnvelope, evaluateQualitativeSpec, extractParameterValue } from '../src/main/engineering/analysis/specs'
import { SPEC_PARAMETER_CATALOG } from '../src/shared/analysis'
import { LAB_TEST_TYPES } from '../src/shared/lab'
import { FIELD_TEST_TYPES } from '../src/shared/field'
import type { SessionUser } from '../src/shared/types'

describe('Engineering Analysis Foundation — Core Engine, Specs, Migration & Assessments', () => {
  let t: ReturnType<typeof makeCtx>
  let dir: SessionUser
  let eng: SessionUser
  let tech: SessionUser
  let projectId: number
  let locId: number
  let sampleSoilId: number
  let sampleAggId: number

  beforeEach(async () => {
    t = makeCtx()
    dir = await seedDirector(t.ctx)
    eng = await seedUser(t.ctx, dir, 'eng_ea', 'ENGINEER')
    tech = await seedUser(t.ctx, dir, 'tech_ea', 'TECHNICIAN')

    const clientId = createClient(t.ctx.db, dir, { name: 'Northern Roads Authority' }).id
    projectId = createProject(t.ctx.db, dir, {
      name: 'Highway Alignment Package 2',
      clientId,
      location: 'Km 12–18',
      projectType: 'Road and Pavement',
      assignments: [
        { userId: eng.id, role: 'ENGINEER' },
        { userId: tech.id, role: 'TECHNICIAN' }
      ]
    }).id

    locId = createLocation(t.ctx.db, tech, { projectId, name: 'Chainage 12+500' }).id
    sampleSoilId = createSample(t.ctx.db, tech, { projectId, locationId: locId, sampleType: 'BULK' }).id
    sampleAggId = createSample(t.ctx.db, tech, { projectId, locationId: locId, sampleType: 'BULK' }).id
  })

  afterEach(() => t.cleanup())

  it('covers all 29 implemented lab & field test types in SPEC_PARAMETER_CATALOG and extracts dotted keys', () => {
    for (const code of [...LAB_TEST_TYPES, ...FIELD_TEST_TYPES]) {
      expect(SPEC_PARAMETER_CATALOG[code], `Missing catalog entry for ${code}`).toBeDefined()
      expect(SPEC_PARAMETER_CATALOG[code].length).toBeGreaterThan(0)
    }

    const nested = { dry: { tfvKn: 142.5 }, statistics: { meanCompactionPct: 97.8 }, averageMoisturePct: 12.4 }
    expect(extractParameterValue(nested, 'averageMoisturePct')).toBe(12.4)
    expect(extractParameterValue(nested, 'dry.tfvKn')).toBe(142.5)
    expect(extractParameterValue(nested, 'statistics.meanCompactionPct')).toBe(97.8)
    expect(extractParameterValue(nested, 'missing.path')).toBeNull()
  })

  it('evaluates qualitative allowlists and sieve grading envelopes deterministically', () => {
    expect(evaluateQualitativeSpec(['SATISFACTORY'], 'SATISFACTORY')).toBe('PASS')
    expect(evaluateQualitativeSpec(['SATISFACTORY'], 'UNSATISFACTORY')).toBe('FAIL')
    expect(evaluateQualitativeSpec(['SATISFACTORY'], null)).toBe('NOT_EVALUATED')

    const passEnv = evaluateGradingEnvelope(
      [
        { sieveSizeMm: 4.75, pctPassing: 96 },
        { sieveSizeMm: 0.075, pctPassing: 2.4 }
      ],
      [
        { sieveSizeMm: 4.75, minPassingPct: 89, maxPassingPct: 100 },
        { sieveSizeMm: 0.075, minPassingPct: 0, maxPassingPct: 4 }
      ]
    )
    expect(passEnv.overallStatus).toBe('PASS')

    const failEnv = evaluateGradingEnvelope(
      [
        { sieveSizeMm: 4.75, pctPassing: 82 },
        { sieveSizeMm: 0.075, pctPassing: 6.5 }
      ],
      [
        { sieveSizeMm: 4.75, minPassingPct: 89, maxPassingPct: 100 },
        { sieveSizeMm: 0.075, minPassingPct: 0, maxPassingPct: 4 }
      ]
    )
    expect(failEnv.overallStatus).toBe('FAIL')
    expect(failEnv.rows.every((r) => r.status === 'FAIL')).toBe(true)

    const partialEnv = evaluateGradingEnvelope(
      [{ sieveSizeMm: 4.75, pctPassing: 95 }],
      [
        { sieveSizeMm: 4.75, minPassingPct: 89, maxPassingPct: 100 },
        { sieveSizeMm: 0.075, minPassingPct: 0, maxPassingPct: 4 }
      ]
    )
    expect(partialEnv.overallStatus).toBe('WARNING')
  })

  it('upgrades existing v20 DB safely to v21 while preserving records and enforcing append-only review triggers', () => {
    const legacyPath = join(t.ctx.dataDir, 'legacy-v20.sqlite')
    const oldDb = openDatabase(legacyPath)
    for (const m of migrations.filter((x) => x.version <= 20)) oldDb.exec(m.sql)
    oldDb.exec('PRAGMA user_version = 20')
    oldDb.exec(`
      INSERT INTO clients (id, name) VALUES (1, 'Legacy Client');
      INSERT INTO projects (id, reference, name, client_id, location, project_type)
      VALUES (1, 'PRJ-LEGACY', 'Legacy Project', 1, 'Kampala', 'Road and Pavement');
      INSERT INTO standards (id, code, body, title) VALUES (1, 'BS 1377-2', 'BS', 'Soils');
      INSERT INTO test_types (code, name, category, is_implemented) VALUES ('MOISTURE_CONTENT', 'Moisture Content', 'LABORATORY', 1);
      INSERT INTO specification_limits (id, project_id, name, test_type_code, parameter_key, min_value, max_value, units)
      VALUES (1, 1, 'Legacy Moisture Cap', 'MOISTURE_CONTENT', 'averageMoisturePct', 0, 25, '%');
      INSERT INTO engineering_interpretations (id, project_id, summary) VALUES (1, 1, 'Existing note');
    `)
    const ver = migrate(oldDb)
    expect(ver).toBe(migrations[migrations.length - 1].version)
    expect(currentSchemaVersion(oldDb)).toBe(ver)
    expect(oldDb.prepare('PRAGMA integrity_check').all()).toEqual([{ integrity_check: 'ok' }])
    expect(oldDb.prepare('PRAGMA foreign_key_check').all()).toEqual([])

    const preservedSpec = oldDb.prepare('SELECT name, comparison_mode FROM specification_limits WHERE id = 1').get() as {
      name: string
      comparison_mode: string
    }
    expect(preservedSpec).toEqual({ name: 'Legacy Moisture Cap', comparison_mode: 'RANGE' })
    expect(oldDb.prepare('SELECT summary FROM engineering_interpretations WHERE id = 1').get()).toEqual({
      summary: 'Existing note'
    })
    oldDb.close()
  })

  it('supports specification sets, cloning global sets to projects, grading envelopes, and workspace grouping', () => {
    // Permissions: Technician cannot create global or project spec sets
    expect(() =>
      createSpecSet(t.ctx.db, tech, { projectId, name: 'Tech Spec', materialCategory: 'FINE_AGGREGATE' })
    ).toThrow(/permission/)

    // Director creates a global spec set with a qualitative limit + grading envelope
    const globalSet = createSpecSet(t.ctx.db, dir, {
      projectId: null,
      name: 'BS 882 Fine Aggregate Concrete Spec',
      materialCategory: 'FINE_AGGREGATE',
      standardCode: 'BS 882',
      editionYear: '1992'
    })
    createSpecLimit(t.ctx.db, dir, {
      projectId: null,
      specificationSetId: globalSet.id,
      materialCategory: 'FINE_AGGREGATE',
      comparisonMode: 'QUALITATIVE_ALLOWLIST',
      allowedValues: ['SATISFACTORY'],
      name: 'Organic impurities check',
      testTypeCode: 'FA_ORGANIC_IMPURITIES',
      parameterKey: 'conclusion'
    })
    upsertGradingEnvelopePoint(t.ctx.db, dir, {
      specificationSetId: globalSet.id,
      testTypeCode: 'FA_SIEVE_ANALYSIS',
      sieveSizeMm: 4.75,
      minPassingPct: 89,
      maxPassingPct: 100
    })

    // Engineer clones global set to project
    const projectSet = cloneSpecSet(t.ctx.db, eng, { sourceSetId: globalSet.id, targetProjectId: projectId })
    expect(projectSet.projectId).toBe(projectId)
    expect(projectSet.limitCount).toBe(1)
    expect(projectSet.envelopeCount).toBe(1)
    expect(projectSet.limits[0].comparisonMode).toBe('QUALITATIVE_ALLOWLIST')
    expect(projectSet.limits[0].allowedValues).toEqual(['SATISFACTORY'])
    expect(projectSet.limits[0].minValue).toBeNull()

    // Create soil moisture test (approved) & fine aggregate sieve + organic tests (unapproved)
    const mcStd = listStandards(t.ctx.db, { testTypeCode: 'MOISTURE_CONTENT' })[0]
    const mcTest = createLabTest(t.ctx.db, tech, {
      projectId,
      sampleId: sampleSoilId,
      testTypeCode: 'MOISTURE_CONTENT',
      standardEditionId: mcStd.id
    })
    saveLabMeasurements(t.ctx.db, tech, {
      id: mcTest.id,
      rawInput: {
        trials: [{ containerId: 'C1', containerMassG: 20, wetSoilPlusContainerG: 120, drySoilPlusContainerG: 105 }]
      }
    })
    calculateLabTest(t.ctx.db, tech, { id: mcTest.id })
    submitLabTest(t.ctx.db, tech, { id: mcTest.id })
    approveTest(t.ctx.db, eng, { testCategory: 'LAB', testId: mcTest.id, comments: 'Verified' })

    const faSieveStd = listStandards(t.ctx.db, { testTypeCode: 'FA_SIEVE_ANALYSIS' })[0]
    const faSieveTest = createLabTest(t.ctx.db, tech, {
      projectId,
      sampleId: sampleAggId,
      testTypeCode: 'FA_SIEVE_ANALYSIS',
      standardEditionId: faSieveStd.id
    })
    saveLabMeasurements(t.ctx.db, tech, {
      id: faSieveTest.id,
      rawInput: {
        sampleDescription: 'River sand',
        totalDryMassG: 500,
        panMassG: 10,
        washingUsed: false,
        sieves: [
          { sieveSizeMm: 4.75, massRetainedG: 20 },
          { sieveSizeMm: 0.075, massRetainedG: 470 }
        ]
      }
    })
    calculateLabTest(t.ctx.db, tech, { id: faSieveTest.id })

    const orgStd = listStandards(t.ctx.db, { testTypeCode: 'FA_ORGANIC_IMPURITIES' })[0]
    const orgTest = createLabTest(t.ctx.db, tech, {
      projectId,
      sampleId: sampleAggId,
      testTypeCode: 'FA_ORGANIC_IMPURITIES',
      standardEditionId: orgStd.id
    })
    saveLabMeasurements(t.ctx.db, tech, {
      id: orgTest.id,
      rawInput: {
        preparationMethod: '3% NaOH 24h',
        colourObserved: 'PLATE_2',
        standardReference: 'ASTM C40',
        observations: 'Lighter than standard',
        conclusion: 'SATISFACTORY'
      }
    })
    calculateLabTest(t.ctx.db, tech, { id: orgTest.id })

    // Query workspace including unapproved tests with the cloned spec set
    const ws = getEngineeringAnalysisWorkspace(t.ctx.db, eng, {
      projectId,
      approvedOnly: false,
      specificationSetId: projectSet.id
    })
    expect(ws.counts.totalLabTests).toBe(3)
    expect(ws.counts.approvedLabTests).toBe(1)
    expect(ws.samples).toHaveLength(2)
    expect(ws.locations).toHaveLength(1)

    const soilCat = ws.categories.find((c) => c.category === 'SOIL')!
    expect(soilCat.testCount).toBe(1)
    // No limits configured for MOISTURE_CONTENT in this spec set -> NEVER invented
    expect(soilCat.notConfiguredCount).toBe(1)
    expect(soilCat.metrics[0].complianceStatus).toBe('NOT_CONFIGURED')

    const faCat = ws.categories.find((c) => c.category === 'FINE_AGGREGATE')!
    expect(faCat.testCount).toBe(2)
    expect(faCat.passCount).toBe(1)
    expect(faCat.gradingEvaluations).toHaveLength(1)
    expect(faCat.gradingEvaluations[0].overallStatus).toBe('PASS')

    // Cement & Bituminous clearly flagged as AWAITING_TEST_MODULES
    const cementCat = ws.categories.find((c) => c.category === 'CEMENT')!
    expect(cementCat.availability).toBe('AWAITING_TEST_MODULES')
    expect(cementCat.metrics).toHaveLength(0)

    // Filter approvedOnly = true excludes unapproved FA tests
    const wsApproved = getEngineeringAnalysisWorkspace(t.ctx.db, eng, { projectId, approvedOnly: true })
    expect(wsApproved.categories.find((c) => c.category === 'FINE_AGGREGATE')!.testCount).toBe(0)
    expect(wsApproved.categories.find((c) => c.category === 'SOIL')!.testCount).toBe(1)

    deleteSpecSet(t.ctx.db, eng, { id: projectSet.id })
    expect(listSpecSets(t.ctx.db, eng, { projectId }).some((s) => s.id === projectSet.id)).toBe(false)
  })

  it('enforces assessment review/approval workflow, append-only triggers, RBAC, and audit chain', () => {
    // Technician cannot save or transition engineering assessments
    expect(() =>
      saveAssessment(t.ctx.db, tech, {
        projectId,
        scope: 'PROJECT_WIDE',
        materialCategory: 'PROJECT_WIDE',
        title: 'Unauthorized Assessment',
        observations: 'Attempt'
      })
    ).toThrow(/permission/)

    const created = saveAssessment(t.ctx.db, eng, {
      projectId,
      scope: 'MATERIAL',
      materialCategory: 'SOIL',
      title: 'Subgrade Soil Engineering Assessment',
      observations: 'Moisture content consistent across Chainage 12+500.',
      findings: 'Additional CBR and Proctor testing required before layer acceptance.',
      recommendations: 'Proceed with Proctor and CBR suite on Bulk Sample.',
      limitations: 'No acceptance limits configured yet.'
    })
    expect(created.status).toBe('DRAFT')

    const submitted = transitionAssessment(t.ctx.db, eng, { id: created.id, action: 'SUBMITTED' })
    expect(submitted.status).toBe('UNDER_REVIEW')

    // Cannot edit while UNDER_REVIEW
    expect(() =>
      saveAssessment(t.ctx.db, eng, {
        id: created.id,
        projectId,
        scope: 'MATERIAL',
        materialCategory: 'SOIL',
        title: 'Edited Mid-Review'
      })
    ).toThrow(/Cannot edit assessment/)

    // Request revision requires reason; returns to REVISION_REQUESTED
    const revReq = transitionAssessment(t.ctx.db, eng, {
      id: created.id,
      action: 'REVISION_REQUESTED',
      comments: 'Clarify sample depth range.'
    })
    expect(revReq.status).toBe('REVISION_REQUESTED')

    const updated = saveAssessment(t.ctx.db, eng, {
      id: created.id,
      projectId,
      scope: 'MATERIAL',
      materialCategory: 'SOIL',
      title: 'Subgrade Soil Engineering Assessment (Rev 1)',
      observations: 'Updated with borehole depth context.'
    })
    expect(updated.title).toContain('Rev 1')

    transitionAssessment(t.ctx.db, eng, { id: created.id, action: 'SUBMITTED' })
    const approved = transitionAssessment(t.ctx.db, dir, { id: created.id, action: 'APPROVED' })
    expect(approved.status).toBe('APPROVED')
    expect(approved.approvedByName).toBe(dir.fullName)

    const reopened = transitionAssessment(t.ctx.db, dir, {
      id: created.id,
      action: 'REOPENED',
      comments: 'Additional field DCP points arrived.'
    })
    expect(reopened.status).toBe('DRAFT')

    const fullDetail = getAssessment(t.ctx.db, eng, { id: created.id })
    expect(fullDetail.reviews?.map((r) => r.action)).toEqual([
      'CREATED',
      'SUBMITTED',
      'REVISION_REQUESTED',
      'UPDATED',
      'SUBMITTED',
      'APPROVED',
      'REOPENED'
    ])

    // Append-only triggers reject UPDATE and DELETE on engineering_assessment_reviews
    expect(() => t.ctx.db.prepare("UPDATE engineering_assessment_reviews SET comments = 'tamper'").run()).toThrow(/append-only/)
    expect(() => t.ctx.db.prepare('DELETE FROM engineering_assessment_reviews').run()).toThrow(/append-only/)

    // Hash-chained audit log remains valid
    expect(verifyAuditChain(t.ctx.db).valid).toBe(true)
  })
})
