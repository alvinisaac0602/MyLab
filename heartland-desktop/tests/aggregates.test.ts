import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { DatabaseSync } from 'node:sqlite'
import { join } from 'node:path'
import { makeCtx, seedDirector, seedUser } from './helpers'
import { migrate } from '../src/main/db/database'
import { migrations } from '../src/main/db/migrations'
import { runLabCalculation } from '../src/main/engineering/lab'
import { createClient } from '../src/main/services/clients'
import { createProject } from '../src/main/services/projects'
import { createSample } from '../src/main/services/samples'
import {
  calculateLabTest,
  createLabTest,
  getLabTest,
  listLabTests,
  listStandards,
  saveLabMeasurements,
  submitLabTest
} from '../src/main/services/labTests'
import { approveTest, getApprovalHistory, requestCorrection, startReview } from '../src/main/services/qa'
import { generateReport } from '../src/main/services/reports'
import type {
  AcvAivResult,
  AggregateSieveResult,
  AggregateSgResult,
  BulkDensityVoidsResult,
  LaAbrasionResult,
  MoistureResult,
  OrganicImpuritiesResult,
  SandBulkingResult,
  ShapeIndexResult,
  SiltClayResult
} from '../src/shared/lab'
import type { SessionUser } from '../src/shared/types'

describe('fine aggregate pure calculation engines', () => {
  it('calculates FA sieve analysis, fineness modulus, % passing 75 um, and warns on mass discrepancy', () => {
    const valid = runLabCalculation('FA_SIEVE_ANALYSIS', 'ASTM C136', {
      sampleDescription: 'River sand',
      totalDryMassG: 500,
      panMassG: 10,
      washingUsed: false,
      sieves: [
        { sieveSizeMm: 4.75, massRetainedG: 20 },
        { sieveSizeMm: 2.36, massRetainedG: 55 },
        { sieveSizeMm: 1.18, massRetainedG: 95 },
        { sieveSizeMm: 0.6, massRetainedG: 140 },
        { sieveSizeMm: 0.3, massRetainedG: 110 },
        { sieveSizeMm: 0.15, massRetainedG: 50 },
        { sieveSizeMm: 0.075, massRetainedG: 18 }
      ]
    })
    expect(valid.validation.filter((v) => v.severity === 'error')).toHaveLength(0)
    const r = valid.results as AggregateSieveResult
    expect(r.sumMassRecoveredG).toBe(498)
    expect(r.massLossPct).toBe(0.4)
    expect(r.pctPassing75Um).toBe(2.4)
    // Cum % retained on FM sieves: 4, 15, 34, 62, 84, 94 => sum = 293 / 100 = 2.93
    expect(r.finenessModulus).toBe(2.93)
    expect(r.curve).toHaveLength(7)

    const lossy = runLabCalculation('FA_SIEVE_ANALYSIS', 'ASTM C136', {
      sampleDescription: 'Lossy sand',
      totalDryMassG: 500,
      panMassG: 5,
      washingUsed: false,
      sieves: [
        { sieveSizeMm: 4.75, massRetainedG: 50 },
        { sieveSizeMm: 2.36, massRetainedG: 100 }
      ]
    })
    expect(lossy.validation.some((v) => v.severity === 'warning')).toBe(true)

    const bad = runLabCalculation('FA_SIEVE_ANALYSIS', 'ASTM C136', {
      sampleDescription: '',
      totalDryMassG: 0,
      panMassG: 0,
      washingUsed: false,
      sieves: [
        { sieveSizeMm: 4.75, massRetainedG: 10 },
        { sieveSizeMm: 4.75, massRetainedG: 10 }
      ]
    })
    expect(bad.validation.some((v) => v.severity === 'error')).toBe(true)
  })

  it('calculates FA specific gravity & water absorption and rejects invalid mass combinations', () => {
    const out = runLabCalculation('FA_SPECIFIC_GRAVITY', 'ASTM C128', {
      sampleDescription: 'Natural sand',
      trials: [
        {
          trialId: 'T1',
          ovenDryMassAG: 492,
          ssdMassBG: 500,
          pycnometerWaterMassCG: 650,
          pycnometerSampleWaterMassDG: 960,
          waterTempC: 23
        }
      ]
    })
    expect(out.validation.filter((v) => v.severity === 'error')).toHaveLength(0)
    const r = out.results as AggregateSgResult
    // Bulk OD = 492 / (500 + 650 - 960) = 492 / 190 = 2.589
    expect(r.averageBulkSgOd).toBe(2.589)
    // Bulk SSD = 500 / 190 = 2.632
    expect(r.averageBulkSgSsd).toBe(2.632)
    // Apparent = 492 / (492 + 650 - 960) = 492 / 182 = 2.703
    expect(r.averageApparentSg).toBe(2.703)
    // Absorption = (500 - 492) / 492 * 100 = 1.63
    expect(r.averageWaterAbsorptionPct).toBe(1.63)

    const bad = runLabCalculation('FA_SPECIFIC_GRAVITY', 'ASTM C128', {
      sampleDescription: '',
      trials: [
        {
          trialId: 'Bad',
          ovenDryMassAG: 510,
          ssdMassBG: 500,
          pycnometerWaterMassCG: 650,
          pycnometerSampleWaterMassDG: 1200,
          waterTempC: 23
        }
      ]
    })
    expect(bad.validation.some((v) => v.severity === 'error')).toBe(true)
  })

  it('calculates FA moisture content, silt & clay, sand bulking, and qualitative organic impurities', () => {
    const moist = runLabCalculation('FA_MOISTURE_CONTENT', 'ASTM C566', {
      trials: [{ containerId: 'Tin-1', containerMassG: 20, wetSoilPlusContainerG: 145, drySoilPlusContainerG: 120 }]
    })
    expect(moist.validation.filter((v) => v.severity === 'error')).toHaveLength(0)
    expect((moist.results as MoistureResult).averageMoisturePct).toBe(25)

    const silt = runLabCalculation('FA_SILT_CLAY', 'ASTM C117', {
      washingMethod: 'Decantation washing over 75 um sieve',
      observations: '',
      trials: [{ trialId: 'T1', initialDryMassG: 500, finalDryMassG: 485 }]
    })
    expect(silt.validation.filter((v) => v.severity === 'error')).toHaveLength(0)
    expect((silt.results as SiltClayResult).averagePctFiner75Um).toBe(3)

    const siltErr = runLabCalculation('FA_SILT_CLAY', 'ASTM C117', {
      washingMethod: 'Wash',
      observations: '',
      trials: [{ trialId: 'T1', initialDryMassG: 480, finalDryMassG: 500 }]
    })
    expect(siltErr.validation.some((v) => v.severity === 'error')).toBe(true)

    const bulk = runLabCalculation('FA_BULKING', 'IS 2386-3', {
      moistureCondition: 'Damp',
      observations: '',
      trials: [{ trialId: 'T1', initialWetVolumeMl: 250, saturatedVolumeMl: 200 }]
    })
    expect(bulk.validation.filter((v) => v.severity === 'error')).toHaveLength(0)
    expect((bulk.results as SandBulkingResult).averageBulkingPct).toBe(25)

    const orgOk = runLabCalculation('FA_ORGANIC_IMPURITIES', 'ASTM C40', {
      preparationMethod: '3% NaOH 24h',
      colourObserved: 'PLATE_2',
      standardReference: 'Organic Plate No. 3',
      observations: 'Light straw supernatant',
      conclusion: 'SATISFACTORY'
    })
    expect(orgOk.validation).toHaveLength(0)
    expect((orgOk.results as OrganicImpuritiesResult).qualitativeSummary).toContain('Satisfactory')

    const orgDark = runLabCalculation('FA_ORGANIC_IMPURITIES', 'ASTM C40', {
      preparationMethod: '3% NaOH 24h',
      colourObserved: 'PLATE_5',
      standardReference: 'Organic Plate No. 3',
      observations: 'Dark brown',
      conclusion: 'SATISFACTORY'
    })
    expect(orgDark.validation.some((v) => v.severity === 'warning')).toBe(true)
  })
})

describe('coarse aggregate pure calculation engines', () => {
  it('calculates CA sieve analysis, CA specific gravity, and CA moisture content', () => {
    const sieve = runLabCalculation('CA_SIEVE_ANALYSIS', 'ASTM C136', {
      sampleDescription: '20 mm crushed granite',
      totalDryMassG: 5000,
      panMassG: 20,
      washingUsed: false,
      sieves: [
        { sieveSizeMm: 25, massRetainedG: 0 },
        { sieveSizeMm: 19, massRetainedG: 500 },
        { sieveSizeMm: 12.5, massRetainedG: 2200 },
        { sieveSizeMm: 9.5, massRetainedG: 1300 },
        { sieveSizeMm: 4.75, massRetainedG: 900 },
        { sieveSizeMm: 2.36, massRetainedG: 70 }
      ]
    })
    expect(sieve.validation.filter((v) => v.severity === 'error')).toHaveLength(0)
    const sr = sieve.results as AggregateSieveResult
    expect(sr.sumMassRecoveredG).toBe(4990)
    expect(sr.massLossPct).toBe(0.2)
    expect(sr.rows[1].pctPassing).toBe(90)
    expect(sr.d60Mm).not.toBeNull()

    const hle = runLabCalculation('CA_SIEVE_ANALYSIS', 'BS EN 933-1', {
      sampleDescription: 'C/Agg 10-20mm',
      source: 'N/A',
      specTitle: 'BS 882 : 1992 : TABLE 3',
      totalDryMassG: 2900.1,
      dryMassAfterWashingG: 2900.1,
      panMassG: 1.5,
      washingUsed: true,
      sieves: [
        { sieveSizeMm: 50, massRetainedG: 0, lowerLimitPct: 100, upperLimitPct: 100 },
        { sieveSizeMm: 37.5, massRetainedG: 0, lowerLimitPct: 100, upperLimitPct: 100 },
        { sieveSizeMm: 20, massRetainedG: 217.5, lowerLimitPct: 85, upperLimitPct: 100 },
        { sieveSizeMm: 14, massRetainedG: 1638.6, lowerLimitPct: 0, upperLimitPct: 70 },
        { sieveSizeMm: 10, massRetainedG: 638.0, lowerLimitPct: 0, upperLimitPct: 25 },
        { sieveSizeMm: 4.75, massRetainedG: 336.4, lowerLimitPct: 0, upperLimitPct: 5 },
        { sieveSizeMm: 2.36, massRetainedG: 2.1 },
        { sieveSizeMm: 0.075, massRetainedG: 5.2 }
      ]
    })
    expect(hle.validation.filter((v) => v.severity === 'error')).toHaveLength(0)
    const hr = hle.results as AggregateSieveResult
    expect(hr.washLossG).toBe(0)
    expect(hr.sumMassRecoveredG).toBe(2839.3)
    expect(hr.panCumPctRetained).toBe(97.9)
    expect(hr.rows.map((r) => Number(r.cumMassRetainedG.toFixed(1)))).toEqual([0, 0, 217.5, 1856.1, 2494.1, 2830.5, 2832.6, 2837.8])
    expect(hr.rows.map((r) => Number(r.pctPassing.toFixed(1)))).toEqual([100.0, 100.0, 92.5, 36.0, 14.0, 2.4, 2.3, 2.1])
    expect(hr.finenessModulus).toBe(0.451)
    expect(hr.specCompliant).toBe(true)

    const sg = runLabCalculation('CA_SPECIFIC_GRAVITY', 'ASTM C127', {
      sampleDescription: 'Granite 20 mm',
      trials: [{ trialId: 'T1', ovenDryMassInAirAG: 1980, ssdMassInAirBG: 2000, apparentMassInWaterCG: 1250, waterTempC: 23 }]
    })
    expect(sg.validation.filter((v) => v.severity === 'error')).toHaveLength(0)
    const sgr = sg.results as AggregateSgResult
    // 1980 / (2000 - 1250) = 1980 / 750 = 2.64
    expect(sgr.averageBulkSgOd).toBe(2.64)
    expect(sgr.averageBulkSgSsd).toBe(2.667)
    // 1980 / (1980 - 1250) = 1980 / 730 = 2.712
    expect(sgr.averageApparentSg).toBe(2.712)
    expect(sgr.averageWaterAbsorptionPct).toBe(1.01)

    const sgHle = runLabCalculation('CA_SPECIFIC_GRAVITY', 'BS 812-2', {
      sampleDescription: 'Sample 3',
      method: 'WIRE_BASKET',
      source: 'N/A',
      materialDescription: 'N/A',
      trials: [
        {
          trialId: 'Test 1',
          ssdMassInAirBG: 1801.9,
          basketSampleInWaterBG: 1416.5,
          emptyBasketInWaterCG: 287.8,
          ovenDryMassInAirAG: 1798.2,
          apparentMassInWaterCG: 1128.7,
          waterTempC: 23
        },
        {
          trialId: 'Test 2',
          ssdMassInAirBG: 1810.9,
          basketSampleInWaterBG: 1417.5,
          emptyBasketInWaterCG: 287.8,
          ovenDryMassInAirAG: 1807.2,
          apparentMassInWaterCG: 1129.7,
          waterTempC: 23
        }
      ]
    })
    expect(sgHle.validation).toHaveLength(0)
    const sgHleRes = sgHle.results as AggregateSgResult
    expect(sgHleRes.trials.map((t) => t.bulkSgOd)).toEqual([2.671, 2.653])
    expect(sgHleRes.averageBulkSgOd).toBe(2.662)
    expect(sgHleRes.trials.map((t) => t.bulkSgSsd)).toEqual([2.677, 2.658])
    expect(sgHleRes.averageBulkSgSsd).toBe(2.668)
    expect(sgHleRes.trials.map((t) => t.apparentSg)).toEqual([2.686, 2.667])
    expect(sgHleRes.averageApparentSg).toBe(2.677)
    expect(sgHleRes.trials.map((t) => t.waterAbsorptionPct)).toEqual([0.206, 0.205])
    expect(sgHleRes.averageWaterAbsorptionPct).toBe(0.205)

    const sgErr = runLabCalculation('CA_SPECIFIC_GRAVITY', 'ASTM C127', {
      sampleDescription: '',
      trials: [{ trialId: 'Bad', ovenDryMassInAirAG: 1000, ssdMassInAirBG: 1000, apparentMassInWaterCG: 1000, waterTempC: 23 }]
    })
    expect(sgErr.validation.some((v) => v.severity === 'error')).toBe(true)

    const moist = runLabCalculation('CA_MOISTURE_CONTENT', 'BS 812-109', {
      trials: [{ containerId: 'Tray-1', containerMassG: 100, wetSoilPlusContainerG: 2140, drySoilPlusContainerG: 2100 }]
    })
    expect((moist.results as MoistureResult).averageMoisturePct).toBe(2)
  })

  it('calculates ACV, AIV, Flakiness, Elongation, LA Abrasion, and Bulk Density & Voids', () => {
    const acv = runLabCalculation('CA_ACV', 'BS 812-110', {
      observations: '',
      trials: [
        { trialId: 'R1', aggregateFraction: '10–14 mm', testSieveMm: 2.36, initialMassG: 3000, passingMassG: 540, appliedLoadKn: 400 },
        { trialId: 'R2', aggregateFraction: '10–14 mm', testSieveMm: 2.36, initialMassG: 3000, passingMassG: 600, appliedLoadKn: 400 }
      ]
    })
    expect((acv.results as AcvAivResult).averagePct).toBe(19)
    expect((acv.results as AcvAivResult).spreadPct).toBe(2)

    const acvHle = runLabCalculation('CA_ACV', 'BS 812-110', {
      sampleDescription: 'C/A 10-14 SAMPLE 5',
      source: 'LWEMBEDE',
      observations: '',
      trials: [
        {
          trialId: 'Run 1',
          aggregateFraction: '10–14 mm',
          testSieveMm: 2.36,
          initialMassG: 2871.0,
          massAfterCrushingG: 2871.0,
          retainedMassG: 2388.7,
          passingMassG: 482.3,
          appliedLoadKn: 400
        },
        {
          trialId: 'Run 2',
          aggregateFraction: '10–14 mm',
          testSieveMm: 2.36,
          initialMassG: 2876.0,
          massAfterCrushingG: 2876.0,
          retainedMassG: 2393.7,
          passingMassG: 482.3,
          appliedLoadKn: 400
        },
        {
          trialId: 'Run 3',
          aggregateFraction: '10–14 mm',
          testSieveMm: 2.36,
          initialMassG: 2873.5,
          massAfterCrushingG: 2873.5,
          retainedMassG: 2391.2,
          passingMassG: 482.3,
          appliedLoadKn: 400
        }
      ]
    })
    expect(acvHle.validation).toHaveLength(0)
    const acvHleRes = acvHle.results as AcvAivResult
    expect(acvHleRes.trials.map((t) => t.valuePct)).toEqual([16.8, 16.8, 16.8])
    expect(acvHleRes.averagePct).toBe(16.8)

    const acvBadBalance = runLabCalculation('CA_ACV', 'BS 812-110', {
      observations: '',
      trials: [
        {
          trialId: 'Run 1',
          aggregateFraction: '10–14 mm',
          testSieveMm: 2.36,
          initialMassG: 2871.0,
          massAfterCrushingG: 2871.0,
          retainedMassG: 2410.0,
          passingMassG: 482.3
        }
      ]
    })
    expect(acvBadBalance.validation.some((v) => v.severity === 'warning' && v.message.includes('repeat the test'))).toBe(true)

    const aiv = runLabCalculation('CA_AIV', 'BS 812-112', {
      observations: '',
      trials: [{ trialId: 'R1', aggregateFraction: '10–14 mm', testSieveMm: 2.36, initialMassG: 350, passingMassG: 70, blows: 15 }]
    })
    expect((aiv.results as AcvAivResult).averagePct).toBe(20)

    const flakiness = runLabCalculation('CA_FLAKINESS', 'BS 812-105.1', {
      observations: '',
      fractions: [
        { fractionLabel: '20–14 mm', sieveRangeMm: '20 / 14', fractionMassG: 1000, gaugeMassG: 150 },
        { fractionLabel: '14–10 mm', sieveRangeMm: '14 / 10', fractionMassG: 1000, gaugeMassG: 250 }
      ]
    })
    expect((flakiness.results as ShapeIndexResult).indexPct).toBe(20)

    const elongation = runLabCalculation('CA_ELONGATION', 'BS 812-105.2', {
      observations: '',
      fractions: [{ fractionLabel: '20–14 mm', sieveRangeMm: '20 / 14', fractionMassG: 1000, gaugeMassG: 350 }]
    })
    expect((elongation.results as ShapeIndexResult).indexPct).toBe(35)

    const laOk = runLabCalculation('CA_LA_ABRASION', 'ASTM C131', {
      grading: 'B',
      revolutions: 500,
      steelBallCount: 11,
      abrasiveChargeMassG: 4584,
      initialMassG: 5000,
      finalRetainedMassG: 3750,
      testSieveMm: 1.7,
      observations: ''
    })
    expect(laOk.validation).toHaveLength(0)
    expect((laOk.results as LaAbrasionResult).abrasionLossPct).toBe(25)

    const laMismatch = runLabCalculation('CA_LA_ABRASION', 'ASTM C131', {
      grading: 'B',
      revolutions: 1000,
      steelBallCount: 8,
      abrasiveChargeMassG: 3330,
      initialMassG: 5000,
      finalRetainedMassG: 4000,
      testSieveMm: 1.7,
      observations: ''
    })
    expect(laMismatch.validation.filter((v) => v.severity === 'warning').length).toBeGreaterThanOrEqual(2)

    const bd = runLabCalculation('CA_BULK_DENSITY_VOIDS', 'ASTM C29', {
      compactionMethod: 'COMPACTED',
      observations: '',
      trials: [{ trialId: 'T1', measureMassG: 5000, measurePlusAggMassG: 21000, measureVolumeL: 10, aggregateSg: 2.65 }]
    })
    const bdr = bd.results as BulkDensityVoidsResult
    // Net = 16000 g in 10 L = 1600 kg/m3, 1.6 Mg/m3; voids = (1 - 1600/2650)*100 = 39.6%
    expect(bdr.averageBulkDensityKgM3).toBe(1600)
    expect(bdr.averageBulkDensityMgM3).toBe(1.6)
    expect(bdr.averageVoidsPct).toBe(39.6)

    const bdHle = runLabCalculation('CA_BULK_DENSITY_VOIDS', 'AASHTO T 19', {
      compactionMethod: 'COMPACTED',
      sampleSource: 'N/A',
      sampleDescription: 'C/AGGREGATES 2',
      observations: '',
      trials: [
        { trialId: 'A', measureMassG: 926.7, measurePlusAggMassG: 5131.0, measureVolumeL: 2.659427, volumeCm3: 2659.427, aggregateSg: null },
        { trialId: 'B', measureMassG: 926.7, measurePlusAggMassG: 5103.0, measureVolumeL: 2.659427, volumeCm3: 2659.427, aggregateSg: null },
        { trialId: 'C', measureMassG: 926.7, measurePlusAggMassG: 5117.0, measureVolumeL: 2.659427, volumeCm3: 2659.427, aggregateSg: null }
      ],
      looseTrials: [
        { trialId: 'A', measureMassG: 926.7, measurePlusAggMassG: 4778.1, measureVolumeL: 2.659427, volumeCm3: 2659.427, aggregateSg: null },
        { trialId: 'B', measureMassG: 926.7, measurePlusAggMassG: 4816.1, measureVolumeL: 2.659427, volumeCm3: 2659.427, aggregateSg: null },
        { trialId: 'C', measureMassG: 926.7, measurePlusAggMassG: 4797.1, measureVolumeL: 2.659427, volumeCm3: 2659.427, aggregateSg: null }
      ]
    })
    expect(bdHle.validation).toHaveLength(0)
    const bdRes = bdHle.results as BulkDensityVoidsResult
    expect(bdRes.trials.map((t) => t.densityGCm3)).toEqual([1.5809, 1.5704, 1.5756])
    expect(bdRes.averageRoddedGCm3).toBe(1.5756)
    expect(bdRes.looseTrials?.map((t) => t.densityGCm3)).toEqual([1.4482, 1.4625, 1.4554])
    expect(bdRes.averageLooseGCm3).toBe(1.4554)
  })
})

describe('aggregate DB migration v8, multi-test sample workflow, QA & PDF reporting', () => {
  let t: ReturnType<typeof makeCtx>
  let dir: SessionUser, eng: SessionUser, tech: SessionUser
  let projectId: number, sampleId: number

  beforeEach(async () => {
    t = makeCtx()
    dir = await seedDirector(t.ctx)
    eng = await seedUser(t.ctx, dir, 'eng1', 'ENGINEER')
    tech = await seedUser(t.ctx, dir, 'tech1', 'TECHNICIAN')
    const clientId = createClient(t.ctx.db, dir, { name: 'Aggregate Supply Ltd' }).id
    projectId = createProject(t.ctx.db, dir, {
      name: 'Concrete Batching Plant QA',
      clientId,
      location: 'Quarry Site 4',
      projectType: 'Concrete Quality Control',
      assignments: [
        { userId: eng.id, role: 'ENGINEER' },
        { userId: tech.id, role: 'TECHNICIAN' }
      ]
    }).id
    sampleId = createSample(t.ctx.db, tech, { projectId, sampleType: 'BULK' }).id
  }, 30000)

  afterEach(() => t.cleanup())

  it('upgrades a v7 database to v8 and seeds sub_category plus apparatus/specimen prep notes', () => {
    const file = join(t.ctx.dataDir, 'v7.sqlite')
    const old = new DatabaseSync(file)
    old.exec('PRAGMA foreign_keys = ON')
    for (let i = 0; i < 7; i++) {
      old.exec(migrations[i].sql)
    }
    old.exec('PRAGMA user_version = 7')
    const latest = migrate(old)
    expect(latest).toBe(migrations[migrations.length - 1].version)

    const subCats = old
      .prepare("SELECT DISTINCT sub_category FROM test_types WHERE category = 'LABORATORY' AND is_implemented = 1 ORDER BY sub_category")
      .all() as { sub_category: string }[]
    expect(subCats.map((r) => r.sub_category)).toEqual(['COARSE_AGGREGATE', 'CONCRETE', 'FINE_AGGREGATE', 'SOIL'])

    const std = old
      .prepare(
        "SELECT se.apparatus_notes, se.specimen_prep_notes FROM standard_editions se JOIN standards s ON s.id = se.standard_id WHERE s.code = 'ASTM C136' LIMIT 1"
      )
      .get() as { apparatus_notes: string; specimen_prep_notes: string } | undefined
    expect(std?.apparatus_notes.length).toBeGreaterThan(5)
    expect(std?.specimen_prep_notes.length).toBeGreaterThan(5)
    old.close()
  })

  it('assigns multiple Fine & Coarse aggregate tests to one sample, filters by subCategory, enforces QA, and generates PDF reports', async () => {
    const faStd = listStandards(t.ctx.db, { testTypeCode: 'FA_SIEVE_ANALYSIS' })[0]
    const caStd = listStandards(t.ctx.db, { testTypeCode: 'CA_ACV' })[0]
    expect((faStd.apparatusNotes ?? '').length).toBeGreaterThan(0)

    const faTest = createLabTest(t.ctx.db, tech, {
      projectId,
      sampleId,
      testTypeCode: 'FA_SIEVE_ANALYSIS',
      standardEditionId: faStd.id,
      testDate: '2026-04-01'
    })
    const caTest = createLabTest(t.ctx.db, tech, {
      projectId,
      sampleId,
      testTypeCode: 'CA_ACV',
      standardEditionId: caStd.id,
      testDate: '2026-04-01'
    })

    expect(listLabTests(t.ctx.db, tech, { subCategory: 'FINE_AGGREGATE' }).map((x) => x.id)).toEqual([faTest.id])
    expect(listLabTests(t.ctx.db, tech, { subCategory: 'COARSE_AGGREGATE' }).map((x) => x.id)).toEqual([caTest.id])

    saveLabMeasurements(t.ctx.db, tech, {
      id: faTest.id,
      rawInput: {
        sampleDescription: 'Washed river sand',
        totalDryMassG: 500,
        panMassG: 10,
        washingUsed: false,
        sieves: [
          { sieveSizeMm: 4.75, massRetainedG: 20 },
          { sieveSizeMm: 2.36, massRetainedG: 55 },
          { sieveSizeMm: 1.18, massRetainedG: 95 },
          { sieveSizeMm: 0.6, massRetainedG: 140 },
          { sieveSizeMm: 0.3, massRetainedG: 110 },
          { sieveSizeMm: 0.15, massRetainedG: 50 },
          { sieveSizeMm: 0.075, massRetainedG: 18 }
        ]
      }
    })
    calculateLabTest(t.ctx.db, tech, { id: faTest.id })
    submitLabTest(t.ctx.db, tech, { id: faTest.id })

    // Technician cannot approve tests
    expect(() => approveTest(t.ctx.db, tech, { testCategory: 'LAB', testId: faTest.id, comments: 'ok' })).toThrow(/permission/)

    // Engineer starts review, requests correction, tech fixes, engineer approves
    startReview(t.ctx.db, eng, { testCategory: 'LAB', testId: faTest.id, comments: 'Check pan mass' })
    requestCorrection(t.ctx.db, eng, { testCategory: 'LAB', testId: faTest.id, comments: 'Update description' })

    saveLabMeasurements(t.ctx.db, tech, {
      id: faTest.id,
      rawInput: {
        sampleDescription: 'Washed river sand (verified)',
        totalDryMassG: 500,
        panMassG: 12,
        washingUsed: true,
        sieves: [
          { sieveSizeMm: 4.75, massRetainedG: 20 },
          { sieveSizeMm: 2.36, massRetainedG: 55 },
          { sieveSizeMm: 1.18, massRetainedG: 95 },
          { sieveSizeMm: 0.6, massRetainedG: 140 },
          { sieveSizeMm: 0.3, massRetainedG: 110 },
          { sieveSizeMm: 0.15, massRetainedG: 50 },
          { sieveSizeMm: 0.075, massRetainedG: 18 }
        ]
      }
    })
    calculateLabTest(t.ctx.db, tech, { id: faTest.id })
    submitLabTest(t.ctx.db, tech, { id: faTest.id })
    approveTest(t.ctx.db, eng, { testCategory: 'LAB', testId: faTest.id, comments: 'Approved for concrete mix design' })

    const approvedFa = getLabTest(t.ctx.db, eng, faTest.id)
    expect(approvedFa.status).toBe('APPROVED')
    expect(() =>
      saveLabMeasurements(t.ctx.db, tech, {
        id: faTest.id,
        rawInput: {
          sampleDescription: 'Tamper',
          totalDryMassG: 500,
          panMassG: 0,
          washingUsed: false,
          sieves: [{ sieveSizeMm: 4.75, massRetainedG: 500 }]
        }
      })
    ).toThrow(/APPROVED/)

    const history = getApprovalHistory(t.ctx.db, eng, { testCategory: 'LAB', testId: faTest.id })
    expect(history.map((h) => h.action)).toContain('APPROVED')
    expect(history.map((h) => h.action)).toContain('CORRECTION_REQUESTED')

    // Coarse Aggregate ACV calculate + PDF report
    saveLabMeasurements(t.ctx.db, tech, {
      id: caTest.id,
      rawInput: {
        observations: 'Dry crushed basalt fraction',
        trials: [
          { trialId: 'T1', aggregateFraction: '10–14 mm', testSieveMm: 2.36, initialMassG: 3000, passingMassG: 540, appliedLoadKn: 400 },
          { trialId: 'T2', aggregateFraction: '10–14 mm', testSieveMm: 2.36, initialMassG: 3000, passingMassG: 555, appliedLoadKn: 400 }
        ]
      }
    })
    calculateLabTest(t.ctx.db, tech, { id: caTest.id })

    const faPdf = await generateReport(t.ctx, eng, { projectId, reportKind: 'INDIVIDUAL_LAB', targetId: faTest.id })
    const caPdf = await generateReport(t.ctx, eng, { projectId, reportKind: 'INDIVIDUAL_LAB', targetId: caTest.id })
    expect(faPdf.revisions[0].sizeBytes).toBeGreaterThan(1000)
    expect(caPdf.revisions[0].sizeBytes).toBeGreaterThan(1000)
  })
})
