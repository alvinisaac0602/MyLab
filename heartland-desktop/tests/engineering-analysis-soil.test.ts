import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { makeCtx, seedDirector, seedUser } from './helpers'
import { createClient } from '../src/main/services/clients'
import { createProject } from '../src/main/services/projects'
import { createSample } from '../src/main/services/samples'
import { createBorehole, createLocation } from '../src/main/services/sitedata'
import { calculateLabTest, createLabTest, listStandards, saveLabMeasurements, submitLabTest } from '../src/main/services/labTests'
import {
  calculateFieldTest,
  createFieldTest,
  listFieldStandards,
  saveFieldMeasurements,
  submitFieldTest
} from '../src/main/services/fieldTests'
import { approveTest } from '../src/main/services/qa'
import { createSpecLimit } from '../src/main/services/analysis'
import { createSpecSet, getEngineeringAnalysisWorkspace } from '../src/main/services/engineeringAnalysis'
import { classifyAashto } from '../src/main/engineering/analysis/aashto'
import { computeSoilPhaseRelations } from '../src/main/engineering/analysis/phaseRelations'
import { classifyCohesiveConsistencyFromUcs, classifySubgradeOrn31, detectDcpLayers } from '../src/main/engineering/analysis/soilAnalysis'
import type { SessionUser } from '../src/shared/types'

describe('Pure Stage 3 Geotechnical Calculations (AASHTO, Phase Relations, DCP Layering, Subgrade)', () => {
  it('classifies granular and silt-clay soils under AASHTO M 145 / ASTM D3282 with exact Group Index', () => {
    // A-1-a
    expect(classifyAashto({ pctPassing2000: 42, pctPassing0425: 25, pctPassing0075: 10, ll: 20, pi: 4, nonPlastic: false }).fullSymbol).toBe('A-1-a (0)')
    // A-1-b
    expect(classifyAashto({ pctPassing2000: 68, pctPassing0425: 44, pctPassing0075: 18, ll: 22, pi: 5, nonPlastic: false }).fullSymbol).toBe('A-1-b (0)')
    // A-3
    expect(classifyAashto({ pctPassing2000: 95, pctPassing0425: 72, pctPassing0075: 6, ll: null, pi: null, nonPlastic: true }).fullSymbol).toBe('A-3 (0)')
    // A-2-4
    expect(classifyAashto({ pctPassing2000: 80, pctPassing0425: 62, pctPassing0075: 26, ll: 32, pi: 8, nonPlastic: false }).fullSymbol).toBe('A-2-4 (0)')
    // A-2-6: F=30, LL=36, PI=18 -> GI = 0.01*(30-15)*(18-10) = 1.2 -> 1
    expect(classifyAashto({ pctPassing2000: 82, pctPassing0425: 68, pctPassing0075: 30, ll: 36, pi: 18, nonPlastic: false }).fullSymbol).toBe('A-2-6 (1)')
    // A-2-7: F=28, LL=52, PI=24 -> GI = 0.01*(28-15)*(24-10) = 1.82 -> 2
    expect(classifyAashto({ pctPassing2000: 85, pctPassing0425: 70, pctPassing0075: 28, ll: 52, pi: 24, nonPlastic: false }).fullSymbol).toBe('A-2-7 (2)')
    // A-4: F=55, LL=34, PI=8 -> GI = (55-35)*(0.2+0.005*(34-40)) + 0.01*(55-15)*(8-10) = 20*0.17 - 0.8 = 2.6 -> 3
    expect(classifyAashto({ pctPassing2000: 98, pctPassing0425: 88, pctPassing0075: 55, ll: 34, pi: 8, nonPlastic: false }).fullSymbol).toBe('A-4 (3)')
    // A-6: F=65, LL=38, PI=20 -> GI = (65-35)*(0.2+0.005*(-2)) + 0.01*(65-15)*(20-10) = 30*0.19 + 5 = 10.7 -> 11
    expect(classifyAashto({ pctPassing2000: 100, pctPassing0425: 90, pctPassing0075: 65, ll: 38, pi: 20, nonPlastic: false }).fullSymbol).toBe('A-6 (11)')
    // A-7-5 (PI <= LL - 30): F=80, LL=64, PI=25 -> PI <= 34
    const a75 = classifyAashto({ pctPassing2000: 100, pctPassing0425: 95, pctPassing0075: 80, ll: 64, pi: 25, nonPlastic: false })
    expect(a75.group).toBe('A-7-5')
    // A-7-6 (PI > LL - 30): F=80, LL=56, PI=34 -> PI > 26
    const a76 = classifyAashto({ pctPassing2000: 100, pctPassing0425: 95, pctPassing0075: 80, ll: 56, pi: 34, nonPlastic: false })
    expect(a76.group).toBe('A-7-6')

    // Missing required sieves or Atterberg -> INCOMPLETE
    expect(classifyAashto({ pctPassing2000: null, pctPassing0425: 40, pctPassing0075: null, ll: 30, pi: 12, nonPlastic: false }).status).toBe('INCOMPLETE')
    expect(classifyAashto({ pctPassing2000: 95, pctPassing0425: 75, pctPassing0075: 65, ll: null, pi: null, nonPlastic: null }).status).toBe('INCOMPLETE')
  })

  it('computes verified soil phase relationships without assuming Gs and flags inconsistencies', () => {
    // Verified example: rho_b = 1.98 Mg/m3, w = 15%, Gs = 2.70
    // rho_d = 1.98 / 1.15 = 1.7217; e = 2.70/1.72174 - 1 = 0.568; n = 36.2%; Sr = (0.15*2.70/0.56818)*100 = 71.3%
    const ok = computeSoilPhaseRelations({
      moisturePct: 15,
      bulkDensityMgM3: 1.98,
      dryDensityMgM3: null,
      specificGravityGs: 2.7
    })
    expect(ok.status).toBe('COMPLETE')
    expect(ok.dryDensityMgM3).toBeCloseTo(1.722, 2)
    expect(ok.voidRatio).toBeCloseTo(0.568, 2)
    expect(ok.porosityPct).toBeCloseTo(36.2, 1)
    expect(ok.degreeOfSaturationPct).toBeCloseTo(71.3, 1)

    // Missing Gs -> PARTIAL (never assumes 2.65)
    const partial = computeSoilPhaseRelations({
      moisturePct: 15,
      bulkDensityMgM3: 1.98,
      dryDensityMgM3: null,
      specificGravityGs: null
    })
    expect(partial.status).toBe('PARTIAL')
    expect(partial.voidRatio).toBeNull()
    expect(partial.missingInputs.some((m) => m.includes('Specific gravity'))).toBe(true)

    // Impossible degree of saturation (> 102%) -> INCONSISTENT
    const badSr = computeSoilPhaseRelations({
      moisturePct: 35,
      bulkDensityMgM3: 2.1,
      dryDensityMgM3: null,
      specificGravityGs: 2.65
    })
    expect(badSr.status).toBe('INCONSISTENT')
    expect(badSr.warnings.some((w) => w.includes('saturation'))).toBe(true)
  })

  it('segments multi-layer DCP profiles, classifies soaked ORN 31 subgrades, and labels UCS consistency', () => {
    const layers = detectDcpLayers(
      [
        { fromDepthMm: 0, toDepthMm: 100, dpiMmPerBlow: 8 },
        { fromDepthMm: 100, toDepthMm: 200, dpiMmPerBlow: 9 },
        { fromDepthMm: 200, toDepthMm: 320, dpiMmPerBlow: 32 },
        { fromDepthMm: 320, toDepthMm: 450, dpiMmPerBlow: 34 }
      ],
      'HEARTLAND_TRL'
    )
    expect(layers).toHaveLength(2)
    expect(layers[0].toDepthMm).toBe(200)
    expect(layers[0].weightedMeanDpiMmPerBlow).toBeCloseTo(8.5, 1)
    expect(layers[1].fromDepthMm).toBe(200)
    expect(layers[1].weightedMeanDpiMmPerBlow).toBeCloseTo(33.04, 1)
    expect(layers[0].correlatedCbrPct!).toBeGreaterThan(layers[1].correlatedCbrPct!)

    expect(classifySubgradeOrn31(10, true).classCode).toBe('S4')
    expect(classifySubgradeOrn31(35, true).classCode).toBe('S6')
    expect(classifySubgradeOrn31(18, false).classCode).toBeNull()
    expect(classifyCohesiveConsistencyFromUcs(120)).toBe('Firm')
  })
})

describe('Stage 3 SQLite End-to-End Geotechnical & Soil Analysis Workspace', () => {
  let t: ReturnType<typeof makeCtx>
  let dir: SessionUser
  let eng: SessionUser
  let tech: SessionUser
  let projectId: number
  let loc1Id: number
  let loc2Id: number
  let sampleTpId: number
  let sampleBhId: number

  beforeEach(async () => {
    t = makeCtx()
    dir = await seedDirector(t.ctx)
    eng = await seedUser(t.ctx, dir, 'eng_geo', 'ENGINEER')
    tech = await seedUser(t.ctx, dir, 'tech_geo', 'TECHNICIAN')
    const clientId = createClient(t.ctx.db, dir, { name: 'Highway Geotechnical Agency' }).id
    projectId = createProject(t.ctx.db, dir, {
      name: 'Bypass Highway & Bridge Package',
      clientId,
      location: 'Kampala–Jinja Corridor',
      projectType: 'Geotechnical Investigation',
      assignments: [
        { userId: eng.id, role: 'ENGINEER' },
        { userId: tech.id, role: 'TECHNICIAN' }
      ]
    }).id

    loc1Id = createLocation(t.ctx.db, tech, { projectId, name: 'Chainage 0+500' }).id
    loc2Id = createLocation(t.ctx.db, tech, { projectId, name: 'Bridge Pier B1' }).id

    const bh1Id = createBorehole(t.ctx.db, tech, {
      projectId,
      locationId: loc2Id,
      reference: 'BH-01',
      depthM: 12,
      drillingMethod: 'Rotary Wash Boring',
      groundLevelM: 1142.5,
      groundwaterDepthM: 3.4
    }).id

    sampleTpId = createSample(t.ctx.db, tech, {
      projectId,
      locationId: loc1Id,
      sampleType: 'BULK',
      depthFromM: 0.2,
      depthToM: 1.5,
      description: 'Reddish-brown lateritic gravelly sandy clay'
    }).id

    sampleBhId = createSample(t.ctx.db, tech, {
      projectId,
      locationId: loc2Id,
      boreholeId: bh1Id,
      sampleType: 'UNDISTURBED',
      depthFromM: 2.0,
      depthToM: 2.5,
      description: 'Stiff brown sandy clay'
    }).id
  })

  afterEach(() => t.cleanup())

  it('integrates Classification, Phase Relations, Proctor-FDT Compaction, CBR, DCP Layering, and Foundation summaries while keeping DCP CBR and Bearing separate', () => {
    const specSet = createSpecSet(t.ctx.db, eng, {
      projectId,
      name: 'Subgrade & Earthworks Spec',
      materialCategory: 'SOIL',
      standardCode: 'PROJECT',
      editionYear: '2026'
    })
    createSpecLimit(t.ctx.db, eng, {
      projectId,
      specificationSetId: specSet.id,
      materialCategory: 'SOIL',
      name: 'Min Soaked CBR',
      testTypeCode: 'CBR',
      parameterKey: 'reportedCbrPct',
      minValue: 15,
      units: '%'
    })
    createSpecLimit(t.ctx.db, eng, {
      projectId,
      specificationSetId: specSet.id,
      materialCategory: 'SOIL',
      name: 'Min Field Compaction',
      testTypeCode: 'FDT',
      parameterKey: 'compactionPct',
      minValue: 95,
      units: '%'
    })

    // 1. Sieve + Atterberg on sampleTpId (approved)
    const sieve = createLabTest(t.ctx.db, tech, {
      projectId,
      sampleId: sampleTpId,
      testTypeCode: 'SIEVE_ANALYSIS',
      standardEditionId: listStandards(t.ctx.db, { testTypeCode: 'SIEVE_ANALYSIS' })[0].id
    })
    saveLabMeasurements(t.ctx.db, tech, {
      id: sieve.id,
      rawInput: {
        totalDryMassG: 1000,
        panMassG: 0,
        washingUsed: true,
        dryMassAfterWashingG: 780,
        sieves: [
          { sieveSizeMm: 10, massRetainedG: 100 },
          { sieveSizeMm: 4.75, massRetainedG: 150 },
          { sieveSizeMm: 2.0, massRetainedG: 130 },
          { sieveSizeMm: 0.425, massRetainedG: 180 },
          { sieveSizeMm: 0.075, massRetainedG: 220 }
        ]
      }
    })
    calculateLabTest(t.ctx.db, tech, { id: sieve.id })
    submitLabTest(t.ctx.db, tech, { id: sieve.id })
    approveTest(t.ctx.db, eng, { testCategory: 'LAB', testId: sieve.id })

    const atter = createLabTest(t.ctx.db, tech, {
      projectId,
      sampleId: sampleTpId,
      testTypeCode: 'ATTERBERG_LIMITS',
      standardEditionId: listStandards(t.ctx.db, { testTypeCode: 'ATTERBERG_LIMITS' }).find((s) => s.standardCode === 'ASTM D4318')!.id
    })
    saveLabMeasurements(t.ctx.db, tech, {
      id: atter.id,
      rawInput: {
        method: 'CASAGRANDE',
        nonPlastic: false,
        llTrials: [
          { containerId: 'L1', blows: 16, containerMassG: 15, wetSoilPlusContainerG: 37, drySoilPlusContainerG: 31 },
          { containerId: 'L2', blows: 22, containerMassG: 15, wetSoilPlusContainerG: 36, drySoilPlusContainerG: 30.6 },
          { containerId: 'L3', blows: 28, containerMassG: 15, wetSoilPlusContainerG: 35, drySoilPlusContainerG: 30.2 },
          { containerId: 'L4', blows: 34, containerMassG: 15, wetSoilPlusContainerG: 34, drySoilPlusContainerG: 29.8 }
        ],
        plTrials: [
          { containerId: 'P1', containerMassG: 15, wetSoilPlusContainerG: 27, drySoilPlusContainerG: 25.1 },
          { containerId: 'P2', containerMassG: 15, wetSoilPlusContainerG: 27.2, drySoilPlusContainerG: 25.2 }
        ]
      }
    })
    calculateLabTest(t.ctx.db, tech, { id: atter.id })
    submitLabTest(t.ctx.db, tech, { id: atter.id })
    approveTest(t.ctx.db, eng, { testCategory: 'LAB', testId: atter.id })

    // 2. Moisture + Specific Gravity + UCS on undisturbed sampleBhId (approved)
    const mc = createLabTest(t.ctx.db, tech, {
      projectId,
      sampleId: sampleBhId,
      testTypeCode: 'MOISTURE_CONTENT',
      standardEditionId: listStandards(t.ctx.db, { testTypeCode: 'MOISTURE_CONTENT' })[0].id
    })
    saveLabMeasurements(t.ctx.db, tech, {
      id: mc.id,
      rawInput: {
        trials: [{ containerId: 'M1', containerMassG: 20, wetSoilPlusContainerG: 138, drySoilPlusContainerG: 120 }]
      }
    })
    calculateLabTest(t.ctx.db, tech, { id: mc.id })
    submitLabTest(t.ctx.db, tech, { id: mc.id })
    approveTest(t.ctx.db, eng, { testCategory: 'LAB', testId: mc.id })

    const gs = createLabTest(t.ctx.db, tech, {
      projectId,
      sampleId: sampleBhId,
      testTypeCode: 'SPECIFIC_GRAVITY',
      standardEditionId: listStandards(t.ctx.db, { testTypeCode: 'SPECIFIC_GRAVITY' })[0].id
    })
    saveLabMeasurements(t.ctx.db, tech, {
      id: gs.id,
      rawInput: {
        trials: [
          { pycnometerId: 'PY1', m1PycnometerEmptyG: 50, m2PycnometerDrySoilG: 77, m3PycnometerSoilWaterG: 167, m4PycnometerWaterG: 150, testTemperatureC: 22 }
        ]
      }
    })
    calculateLabTest(t.ctx.db, tech, { id: gs.id })
    submitLabTest(t.ctx.db, tech, { id: gs.id })
    approveTest(t.ctx.db, eng, { testCategory: 'LAB', testId: gs.id })

    const ucs = createLabTest(t.ctx.db, tech, {
      projectId,
      sampleId: sampleBhId,
      testTypeCode: 'UCS',
      standardEditionId: listStandards(t.ctx.db, { testTypeCode: 'UCS' })[0].id
    })
    saveLabMeasurements(t.ctx.db, tech, {
      id: ucs.id,
      rawInput: {
        specimenId: 'U1',
        diameterMm: 50,
        heightMm: 100,
        loadUnit: 'kN',
        bulkDensityMgM3: 1.95,
        moistureContentPct: 18,
        readings: [
          { deformationMm: 0, load: 0 },
          { deformationMm: 2, load: 0.18 },
          { deformationMm: 4, load: 0.34 },
          { deformationMm: 6, load: 0.29 }
        ]
      }
    })
    calculateLabTest(t.ctx.db, tech, { id: ucs.id })
    submitLabTest(t.ctx.db, tech, { id: ucs.id })
    approveTest(t.ctx.db, eng, { testCategory: 'LAB', testId: ucs.id })

    // 3. Proctor Compaction + CBR (sampleTpId, loc1)
    const proctor = createLabTest(t.ctx.db, tech, {
      projectId,
      sampleId: sampleTpId,
      testTypeCode: 'PROCTOR',
      standardEditionId: listStandards(t.ctx.db, { testTypeCode: 'PROCTOR' })[0].id
    })
    saveLabMeasurements(t.ctx.db, tech, {
      id: proctor.id,
      rawInput: {
        compactionEffort: 'MODIFIED',
        mouldVolumeCm3: 1000,
        mouldMassG: 4000,
        specificGravityGs: 2.68,
        points: [
          { pointId: '1', wetSoilPlusMouldG: 6150, moistureMode: 'DIRECT', directMoisturePct: 8, containerMassG: null, wetSoilPlusContainerG: null, drySoilPlusContainerG: null },
          { pointId: '2', wetSoilPlusMouldG: 6320, moistureMode: 'DIRECT', directMoisturePct: 11, containerMassG: null, wetSoilPlusContainerG: null, drySoilPlusContainerG: null },
          { pointId: '3', wetSoilPlusMouldG: 6420, moistureMode: 'DIRECT', directMoisturePct: 14, containerMassG: null, wetSoilPlusContainerG: null, drySoilPlusContainerG: null },
          { pointId: '4', wetSoilPlusMouldG: 6360, moistureMode: 'DIRECT', directMoisturePct: 17, containerMassG: null, wetSoilPlusContainerG: null, drySoilPlusContainerG: null }
        ]
      }
    })
    calculateLabTest(t.ctx.db, tech, { id: proctor.id })
    submitLabTest(t.ctx.db, tech, { id: proctor.id })
    approveTest(t.ctx.db, eng, { testCategory: 'LAB', testId: proctor.id })

    const cbr = createLabTest(t.ctx.db, tech, {
      projectId,
      sampleId: sampleTpId,
      testTypeCode: 'CBR',
      standardEditionId: listStandards(t.ctx.db, { testTypeCode: 'CBR' }).find((s) => s.standardCode === 'BS 1377-4')!.id
    })
    saveLabMeasurements(t.ctx.db, tech, {
      id: cbr.id,
      rawInput: {
        mode: 'SINGLE',
        specimenId: 'CBR-1',
        loadUnit: 'kN',
        soaked: true,
        soakingHours: 96,
        swellPct: 0.35,
        applyConcavityCorrection: false,
        zeroOffsetMm: 0,
        readings: [
          { penetrationMm: 0, load: 0 },
          { penetrationMm: 1.25, load: 1.4 },
          { penetrationMm: 2.5, load: 2.9 },
          { penetrationMm: 5.0, load: 4.1 },
          { penetrationMm: 7.5, load: 4.9 }
        ]
      }
    })
    calculateLabTest(t.ctx.db, tech, { id: cbr.id })
    submitLabTest(t.ctx.db, tech, { id: cbr.id })
    approveTest(t.ctx.db, eng, { testCategory: 'LAB', testId: cbr.id })

    // 4. Field Tests: FDT (without entered MDD so it auto-matches loc1 Proctor), Multi-point DCP, SPT (unapproved)
    const fdt = createFieldTest(t.ctx.db, tech, {
      projectId,
      locationId: loc1Id,
      testTypeCode: 'FDT',
      standardEditionId: listFieldStandards(t.ctx.db, { testTypeCode: 'FDT' })[0].id
    })
    saveFieldMeasurements(t.ctx.db, tech, {
      id: fdt.id,
      rawInput: {
        structureLayer: 'Subgrade Layer 1',
        sandBulkDensityMgM3: 1.45,
        coneCorrectionMassG: 350,
        initialSandPlusCylinderMassG: 6000,
        finalSandPlusCylinderMassG: 3600, // hole sand = 2400 - 350 = 2050g -> Vol = 1413.8 cm3
        wetExcavatedSoilMassG: 3100, // wet density ~ 2.193 Mg/m3
        moistureMode: 'DIRECT',
        directMoisturePct: 13.5, // dry density ~ 1.932 Mg/m3 vs Proctor MDD ~2.035 -> ~94.9%
        containerMassG: null,
        wetSoilPlusContainerG: null,
        drySoilPlusContainerG: null,
        mddMgM3: null
      }
    })
    calculateFieldTest(t.ctx.db, tech, { id: fdt.id })
    submitFieldTest(t.ctx.db, tech, { id: fdt.id })
    approveTest(t.ctx.db, eng, { testCategory: 'FIELD', testId: fdt.id })

    const dcp = createFieldTest(t.ctx.db, tech, {
      projectId,
      locationId: loc1Id,
      testTypeCode: 'DCP',
      standardEditionId: listFieldStandards(t.ctx.db, { testTypeCode: 'DCP' })[0].id
    })
    saveFieldMeasurements(t.ctx.db, tech, {
      id: dcp.id,
      rawInput: {
        entryMode: 'HEARTLAND_EXCEL',
        soilProfileNotes: 'Firm gravelly clay over softer silt',
        includeEmpiricalCbrEstimate: true,
        initialDepthMm: 0,
        readings: [],
        points: [
          {
            testPoint: 'DCP-1',
            soilProfileNotes: 'Km 0+500 CL',
            zeroReadingMm: 50,
            testStartDepthM: 0,
            rodExtensionOffsetMm: 0,
            cbrCorrelation: 'HEARTLAND_TRL',
            excelRows: [
              { blows: 10, scaleReadingMm: 150 },
              { blows: 10, scaleReadingMm: 250 },
              { blows: 5, scaleReadingMm: 450 }
            ]
          },
          {
            testPoint: 'DCP-2',
            soilProfileNotes: 'Km 0+500 Offset 3m',
            zeroReadingMm: 50,
            testStartDepthM: 0,
            rodExtensionOffsetMm: 0,
            cbrCorrelation: 'ASTM_USACE',
            excelRows: [
              { blows: 8, scaleReadingMm: 210 },
              { blows: 6, scaleReadingMm: 390 }
            ]
          }
        ]
      }
    })
    calculateFieldTest(t.ctx.db, tech, { id: dcp.id })
    submitFieldTest(t.ctx.db, tech, { id: dcp.id })
    approveTest(t.ctx.db, eng, { testCategory: 'FIELD', testId: dcp.id })

    const spt = createFieldTest(t.ctx.db, tech, {
      projectId,
      locationId: loc2Id,
      testTypeCode: 'SPT',
      standardEditionId: listFieldStandards(t.ctx.db, { testTypeCode: 'SPT' })[0].id
    })
    saveFieldMeasurements(t.ctx.db, tech, {
      id: spt.id,
      rawInput: {
        entryMode: 'HEARTLAND_EXCEL',
        bhNo: 'BH-01',
        groundwaterDepthM: 3.4,
        soilDescription: 'Dense clayey sand',
        hammerType: 'Automatic',
        excelRows: [{ bhNo: 'BH-01', depthFromM: 3.0, depthToM: 3.45, blowsText: '6,8,10', soilConsistency: 'Medium Dense' }]
      }
    })
    calculateFieldTest(t.ctx.db, tech, { id: spt.id }) // Intentionally left DRAFT for approvedOnly test

    const wsAll = getEngineeringAnalysisWorkspace(t.ctx.db, eng, {
      projectId,
      approvedOnly: false,
      specificationSetId: specSet.id
    })
    const soil = wsAll.categories.find((c) => c.category === 'SOIL')!.soilAnalysis!

    // Classifications (USCS + AASHTO)
    expect(soil.classifications).toHaveLength(1)
    expect(soil.classifications[0].uscs.status).toBe('CLASSIFIED')
    expect(soil.classifications[0].aashto.status).toBe('CLASSIFIED')
    expect(soil.classifications[0].hydrometerNote).toContain('not configured')

    // Phase relations on sampleBhId (Moisture 18%, Gs 2.70, UCS bulkDensity 1.95)
    expect(soil.phaseProperties).toHaveLength(1)
    expect(soil.phaseProperties[0].status).toBe('COMPLETE')
    expect(soil.phaseProperties[0].voidRatio).toBeGreaterThan(0.5)
    expect(soil.phaseProperties[0].degreeOfSaturationPct).toBeLessThan(100)

    // Compaction: Proctor MDD + FDT matched by location
    expect(soil.proctorSummaries).toHaveLength(1)
    expect(soil.fdtComparisons).toHaveLength(1)
    expect(soil.fdtComparisons[0].referenceMddSource).toBe('PROCTOR_LOCATION_MATCH')
    const expectedCompPct = Math.round(((soil.fdtComparisons[0].dryDensityMgM3! / soil.proctorSummaries[0].mddMgM3!) * 100) * 10) / 10
    expect(soil.fdtComparisons[0].compactionPct).toBeCloseTo(expectedCompPct, 1)
    expect(soil.fdtComparisons[0].compactionPct!).toBeLessThan(95)
    expect(soil.fdtComparisons[0].complianceStatus).toBe('FAIL') // < 95% spec limit

    // Subgrade CBR (~22% >= 15% spec -> PASS, S5)
    expect(soil.cbrSubgrade).toHaveLength(1)
    expect(soil.cbrSubgrade[0].soaked).toBe(true)
    expect(soil.cbrSubgrade[0].informationalSubgradeClass).toBe('S5')
    expect(soil.cbrSubgrade[0].specComplianceStatus).toBe('PASS')

    // Multi-point DCP profiles & layering kept separate from DCP bearing capacity
    expect(soil.dcpSubgradeProfiles).toHaveLength(2)
    expect(soil.dcpComparison).toHaveLength(2)
    expect(soil.dcpSubgradeProfiles[0].layers.length).toBe(2)
    expect(soil.foundation.dcpBearingAssessments).toHaveLength(2)
    expect(soil.separationNotice).toContain('never treated as interchangeable')

    // Foundation: Borehole + Groundwater + SPT (draft included) + UCS
    expect(soil.foundation.boreholes).toHaveLength(1)
    expect(soil.foundation.boreholes[0].groundwaterDepthM).toBe(3.4)
    expect(soil.foundation.sptAssessments).toHaveLength(1)
    expect(soil.foundation.ucsAssessments).toHaveLength(1)
    expect(soil.foundation.ucsAssessments[0].consistencyLabel).toBe('Stiff')

    // Verify approvedOnly excludes DRAFT SPT while preserving approved Borehole/UCS/DCP/CBR
    const wsApproved = getEngineeringAnalysisWorkspace(t.ctx.db, eng, {
      projectId,
      approvedOnly: true,
      specificationSetId: specSet.id
    })
    const soilApp = wsApproved.categories.find((c) => c.category === 'SOIL')!.soilAnalysis!
    expect(soilApp.foundation.sptAssessments).toHaveLength(0)
    expect(soilApp.dcpSubgradeProfiles).toHaveLength(2)
    expect(soilApp.fdtComparisons).toHaveLength(1)
  })
})
