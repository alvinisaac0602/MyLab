import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { DatabaseSync } from 'node:sqlite'
import { join } from 'node:path'
import { makeCtx, seedDirector, seedUser } from './helpers'
import { classifyUscs } from '../src/main/engineering/analysis/uscs'
import { evaluateSpecLimit } from '../src/main/engineering/analysis/specs'
import { createClient } from '../src/main/services/clients'
import { createProject } from '../src/main/services/projects'
import { createSample } from '../src/main/services/samples'
import { calculateLabTest, createLabTest, listStandards, saveLabMeasurements } from '../src/main/services/labTests'
import {
  createSpecLimit,
  createStandardEdition,
  deleteSpecLimit,
  getProjectAnalysis,
  listAllStandards,
  listSpecLimits,
  saveInterpretation,
  setStandardVerification
} from '../src/main/services/analysis'
import { migrate } from '../src/main/db/database'
import { migrations } from '../src/main/db/migrations'
import type { SessionUser } from '../src/shared/types'

describe('pure USCS soil classification (ASTM D2487)', () => {
  it('classifies clean gravels and sands (GW, GP, SW, SP)', () => {
    expect(classifyUscs({ pctPassing475: 35, pctPassing075: 2, cu: 6, cc: 1.5, ll: null, pi: null, nonPlastic: null }).symbol).toBe('GW')
    expect(classifyUscs({ pctPassing475: 35, pctPassing075: 2, cu: 3, cc: 1.5, ll: null, pi: null, nonPlastic: null }).symbol).toBe('GP')
    expect(classifyUscs({ pctPassing475: 80, pctPassing075: 3, cu: 8, cc: 1.5, ll: null, pi: null, nonPlastic: null }).symbol).toBe('SW')
    expect(classifyUscs({ pctPassing475: 80, pctPassing075: 3, cu: 4, cc: 1.5, ll: null, pi: null, nonPlastic: null }).symbol).toBe('SP')
  })

  it('classifies coarse soils with >12% fines and 5-12% dual symbols', () => {
    expect(classifyUscs({ pctPassing475: 85, pctPassing075: 25, cu: null, cc: null, ll: 25, pi: 2, nonPlastic: false }).symbol).toBe('SM')
    expect(classifyUscs({ pctPassing475: 85, pctPassing075: 25, cu: null, cc: null, ll: 35, pi: 16, nonPlastic: false }).symbol).toBe('SC')
    expect(classifyUscs({ pctPassing475: 30, pctPassing075: 8, cu: 8, cc: 1.8, ll: 30, pi: 3, nonPlastic: false }).symbol).toBe('GW-GM')
  })

  it('classifies fine-grained soils (CL, CH, ML, MH, CL-ML)', () => {
    expect(classifyUscs({ pctPassing475: 100, pctPassing075: 75, cu: null, cc: null, ll: 36, pi: 18, nonPlastic: false }).symbol).toBe('CL')
    expect(classifyUscs({ pctPassing475: 100, pctPassing075: 80, cu: null, cc: null, ll: 62, pi: 35, nonPlastic: false }).symbol).toBe('CH')
    expect(classifyUscs({ pctPassing475: 100, pctPassing075: 80, cu: null, cc: null, ll: 40, pi: 10, nonPlastic: false }).symbol).toBe('ML')
    expect(classifyUscs({ pctPassing475: 100, pctPassing075: 80, cu: null, cc: null, ll: 60, pi: 20, nonPlastic: false }).symbol).toBe('MH')
    expect(classifyUscs({ pctPassing475: 100, pctPassing075: 70, cu: null, cc: null, ll: 25, pi: 5, nonPlastic: false }).symbol).toBe('CL-ML')
  })

  it('returns INCOMPLETE rather than guessing when required inputs are missing', () => {
    const fineMissingAtterberg = classifyUscs({ pctPassing475: 100, pctPassing075: 60, cu: null, cc: null, ll: null, pi: null, nonPlastic: null })
    expect(fineMissingAtterberg.status).toBe('INCOMPLETE')
    expect(fineMissingAtterberg.symbol).toBeNull()

    const cleanMissingCu = classifyUscs({ pctPassing475: 80, pctPassing075: 2, cu: null, cc: null, ll: null, pi: null, nonPlastic: null })
    expect(cleanMissingCu.status).toBe('INCOMPLETE')
  })
})

describe('pure specification evaluation', () => {
  it('evaluates min/max bounds and missing values', () => {
    expect(evaluateSpecLimit({ minValue: 15, maxValue: null }, 15)).toBe('PASS')
    expect(evaluateSpecLimit({ minValue: 15, maxValue: null }, 14.9)).toBe('FAIL')
    expect(evaluateSpecLimit({ minValue: 95, maxValue: 102 }, 103)).toBe('FAIL')
    expect(evaluateSpecLimit({ minValue: 15, maxValue: 30 }, null)).toBe('NOT_EVALUATED')
  })
})

describe('standards registry, specifications, combined project analysis and interpretations', () => {
  let t: ReturnType<typeof makeCtx>
  let dir: SessionUser, eng: SessionUser, tech: SessionUser
  let projectId: number, sampleId: number

  beforeEach(async () => {
    t = makeCtx()
    dir = await seedDirector(t.ctx)
    eng = await seedUser(t.ctx, dir, 'eng1', 'ENGINEER')
    tech = await seedUser(t.ctx, dir, 'tech1', 'TECHNICIAN')
    const clientId = createClient(t.ctx.db, dir, { name: 'Highway Agency' }).id
    projectId = createProject(t.ctx.db, dir, {
      name: 'Expressway Earthworks',
      clientId,
      location: 'Lot 4',
      projectType: 'Road and Pavement',
      assignments: [
        { userId: eng.id, role: 'ENGINEER' },
        { userId: tech.id, role: 'TECHNICIAN' }
      ]
    }).id
    sampleId = createSample(t.ctx.db, tech, { projectId, sampleType: 'BULK' }).id
  })
  afterEach(() => t.cleanup())

  it('adds custom standards as AWAITING_VERIFICATION (blocked in tests until verified)', () => {
    expect(() =>
      createStandardEdition(t.ctx.db, tech, {
        standardCode: 'PROJ-1',
        body: 'PROJECT',
        standardTitle: 'Client Spec',
        testTypeCode: 'CBR',
        editionYear: '2026',
        testMethod: 'Modified soak'
      })
    ).toThrow(/permission/)

    const ed = createStandardEdition(t.ctx.db, dir, {
      standardCode: 'PROJ-1',
      body: 'PROJECT',
      standardTitle: 'Client Spec',
      testTypeCode: 'CBR',
      editionYear: '2026',
      testMethod: 'Modified soak'
    })
    expect(ed.verificationStatus).toBe('AWAITING_VERIFICATION')

    expect(() =>
      createLabTest(t.ctx.db, tech, { projectId, sampleId, testTypeCode: 'CBR', standardEditionId: ed.id })
    ).toThrow(/awaiting verification/)

    const verified = setStandardVerification(t.ctx.db, dir, { id: ed.id, verified: true, reason: 'Checked against BS 1377-4' })
    expect(verified.verificationStatus).toBe('VERIFIED')
    expect(listAllStandards(t.ctx.db).calculationVersions.length).toBeGreaterThanOrEqual(3)
  })

  it('computes combined USCS, evaluates global + project specs, and records interpretations', () => {
    const sieveStd = listStandards(t.ctx.db, { testTypeCode: 'SIEVE_ANALYSIS' })[0].id
    const attStd = listStandards(t.ctx.db, { testTypeCode: 'ATTERBERG_LIMITS' })[0].id
    const cbrStd = listStandards(t.ctx.db, { testTypeCode: 'CBR' })[0].id

    const sieveTest = createLabTest(t.ctx.db, tech, { projectId, sampleId, testTypeCode: 'SIEVE_ANALYSIS', standardEditionId: sieveStd })
    saveLabMeasurements(t.ctx.db, tech, {
      id: sieveTest.id,
      rawInput: {
        totalDryMassG: 1000,
        panMassG: 600,
        washingUsed: true,
        sieves: [
          { sieveSizeMm: 4.75, massRetainedG: 0 },
          { sieveSizeMm: 0.075, massRetainedG: 400 } // 60% passing #200 -> fine-grained
        ]
      }
    })
    calculateLabTest(t.ctx.db, tech, { id: sieveTest.id })

    // Before Atterberg limits: USCS must be INCOMPLETE
    expect(getProjectAnalysis(t.ctx.db, eng, projectId).uscsClassifications[0].status).toBe('INCOMPLETE')

    const attTest = createLabTest(t.ctx.db, tech, { projectId, sampleId, testTypeCode: 'ATTERBERG_LIMITS', standardEditionId: attStd })
    saveLabMeasurements(t.ctx.db, tech, {
      id: attTest.id,
      rawInput: {
        nonPlastic: false,
        llTrials: [
          { containerId: '1', blows: 10, containerMassG: 0, wetSoilPlusContainerG: 140, drySoilPlusContainerG: 100 },
          { containerId: '2', blows: 25, containerMassG: 0, wetSoilPlusContainerG: 136.0206, drySoilPlusContainerG: 100 },
          { containerId: '3', blows: 40, containerMassG: 0, wetSoilPlusContainerG: 133.9794, drySoilPlusContainerG: 100 }
        ],
        plTrials: [{ containerId: 'P', containerMassG: 0, wetSoilPlusContainerG: 118, drySoilPlusContainerG: 100 }]
      }
    })
    calculateLabTest(t.ctx.db, tech, { id: attTest.id })

    const cbrTest = createLabTest(t.ctx.db, tech, { projectId, sampleId, testTypeCode: 'CBR', standardEditionId: cbrStd })
    saveLabMeasurements(t.ctx.db, tech, {
      id: cbrTest.id,
      rawInput: {
        specimenId: 'S1',
        loadUnit: 'kN',
        soaked: true,
        soakingHours: 96,
        swellPct: 0.1,
        applyConcavityCorrection: false,
        zeroOffsetMm: 0,
        readings: [
          { penetrationMm: 0, load: 0 },
          { penetrationMm: 2.5, load: 1.32 }, // 10%
          { penetrationMm: 5.0, load: 1.8 }
        ]
      }
    })
    calculateLabTest(t.ctx.db, tech, { id: cbrTest.id })

    // Create global CBR spec (min 15% -> FAIL) and project LL spec (max 40% -> PASS)
    const gSpec = createSpecLimit(t.ctx.db, dir, {
      projectId: null,
      name: 'Subgrade minimum CBR',
      testTypeCode: 'CBR',
      parameterKey: 'reportedCbrPct',
      minValue: 15,
      units: '%'
    })
    createSpecLimit(t.ctx.db, eng, {
      projectId,
      name: 'Maximum Liquid Limit',
      testTypeCode: 'ATTERBERG_LIMITS',
      parameterKey: 'liquidLimitPct',
      maxValue: 40,
      units: '%'
    })
    expect(() => createSpecLimit(t.ctx.db, tech, { projectId, name: 'No perm', testTypeCode: 'CBR', parameterKey: 'reportedCbrPct', minValue: 5 })).toThrow(/permission/)

    saveInterpretation(t.ctx.db, eng, {
      projectId,
      testCategory: 'PROJECT',
      summary: 'Lean clay subgrade (CL) with CBR 10% below 15% requirement.',
      recommendation: 'Lime stabilization or 300 mm capping layer recommended.'
    })

    const summary = getProjectAnalysis(t.ctx.db, eng, projectId)
    expect(summary.uscsClassifications[0]).toMatchObject({ status: 'CLASSIFIED', symbol: 'CL' })
    expect(summary.specEvaluations.find((e) => e.specId === gSpec.id)?.status).toBe('FAIL')
    expect(summary.specEvaluations.find((e) => e.parameterKey === 'liquidLimitPct')?.status).toBe('PASS')
    expect(summary.interpretations).toHaveLength(1)

    deleteSpecLimit(t.ctx.db, dir, { id: gSpec.id })
    expect(listSpecLimits(t.ctx.db, dir)).toHaveLength(0)
  })

  it('upgrades a v4 database to latest and marks all 25 lab test types implemented', () => {
    const file = join(t.ctx.dataDir, 'v4.sqlite')
    const old = new DatabaseSync(file)
    try {
      old.exec('PRAGMA foreign_keys = ON')
      old.exec(migrations[0].sql)
      old.exec(migrations[1].sql)
      old.exec(migrations[2].sql)
      old.exec(migrations[3].sql)
      old.exec('PRAGMA user_version = 4')
      expect(migrate(old)).toBe(migrations[migrations.length - 1].version)
      expect((old.prepare("SELECT COUNT(*) c FROM test_types WHERE category='LABORATORY' AND is_implemented=1").get() as { c: number }).c).toBe(25)
      expect(old.prepare("SELECT name FROM sqlite_master WHERE name IN ('calculation_versions','specification_limits','engineering_interpretations')").all()).toHaveLength(3)
    } finally {
      old.close()
    }
  })
})
