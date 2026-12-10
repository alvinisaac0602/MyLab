import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { makeCtx, seedDirector, seedUser } from './helpers'
import { createClient } from '../src/main/services/clients'
import { createProject } from '../src/main/services/projects'
import { createSample } from '../src/main/services/samples'
import { createLocation } from '../src/main/services/sitedata'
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
import type { SessionUser } from '../src/shared/types'

describe('Stage 6 Modules F & G — Road Base/Sub-base, Bituminous & Other Construction Materials', () => {
  let t: ReturnType<typeof makeCtx>
  let dir: SessionUser
  let eng: SessionUser
  let tech: SessionUser
  let projectId: number
  let locId: number
  let lateriteId: number
  let crushedBaseId: number

  beforeEach(async () => {
    t = makeCtx()
    dir = await seedDirector(t.ctx)
    eng = await seedUser(t.ctx, dir, 'eng_road', 'ENGINEER')
    tech = await seedUser(t.ctx, dir, 'tech_road', 'TECHNICIAN')

    const clientId = createClient(t.ctx.db, dir, { name: 'Trunk Road Highway Agency' }).id
    projectId = createProject(t.ctx.db, dir, {
      name: 'National Road Reconstruction KM 0–35',
      clientId,
      location: 'KM 10+200',
      projectType: 'Road and Pavement',
      assignments: [
        { userId: eng.id, role: 'ENGINEER' },
        { userId: tech.id, role: 'TECHNICIAN' }
      ]
    }).id

    locId = createLocation(t.ctx.db, tech, { projectId, name: 'KM 10+200 Quarry & Cut' }).id
    lateriteId = createSample(t.ctx.db, tech, {
      projectId,
      locationId: locId,
      sampleType: 'BULK',
      depthFromM: 0.3,
      depthToM: 1.5,
      description: 'Red lateritic gravel borrow pit'
    }).id
    crushedBaseId = createSample(t.ctx.db, tech, {
      projectId,
      locationId: locId,
      sampleType: 'BULK',
      description: 'Crushed Granite G80 Road Base'
    }).id

    // Register special samples (WATER and CORE) without dedicated lab test modules yet
    createSample(t.ctx.db, tech, {
      projectId,
      locationId: locId,
      sampleType: 'WATER',
      description: 'Borehole mixing water sample'
    })
    createSample(t.ctx.db, tech, {
      projectId,
      locationId: locId,
      sampleType: 'CORE',
      depthFromM: 2.0,
      depthToM: 2.5,
      description: 'Basalt quarry rock core'
    })
  })

  afterEach(() => t.cleanup())

  it('synthesizes Road Base/Sub-base materials + alignment FDT/DCP and registers clean Bituminous & Other readiness', () => {
    const roadSpec = createSpecSet(t.ctx.db, eng, {
      projectId,
      name: 'G30 Sub-base & G80 Crushed Base Spec',
      materialCategory: 'ROAD_MATERIALS',
      standardCode: 'MoWT',
      editionYear: '2010'
    })
    createSpecLimit(t.ctx.db, eng, {
      projectId,
      specificationSetId: roadSpec.id,
      materialCategory: 'ROAD_MATERIALS',
      name: 'Min Soaked CBR (G30)',
      testTypeCode: 'CBR',
      parameterKey: 'reportedCbrPct',
      minValue: 30,
      units: '%'
    })
    createSpecLimit(t.ctx.db, eng, {
      projectId,
      specificationSetId: roadSpec.id,
      materialCategory: 'ROAD_MATERIALS',
      name: 'Max ACV (Base)',
      testTypeCode: 'CA_ACV',
      parameterKey: 'averagePct',
      maxValue: 25,
      units: '%'
    })
    createSpecLimit(t.ctx.db, eng, {
      projectId,
      specificationSetId: roadSpec.id,
      materialCategory: 'ROAD_MATERIALS',
      name: 'Min Field Compaction',
      testTypeCode: 'FDT',
      parameterKey: 'compactionPct',
      minValue: 98,
      units: '%'
    })

    // 1. Lateritic sample: Sieve, Atterberg, Proctor, Soaked CBR with high swell 1.4%
    const sieve = createLabTest(t.ctx.db, tech, {
      projectId,
      sampleId: lateriteId,
      testTypeCode: 'SIEVE_ANALYSIS',
      standardEditionId: listStandards(t.ctx.db, { testTypeCode: 'SIEVE_ANALYSIS' })[0].id
    })
    saveLabMeasurements(t.ctx.db, tech, {
      id: sieve.id,
      rawInput: {
        totalDryMassG: 1000,
        panMassG: 180,
        washingUsed: false,
        sieves: [
          { sieveSizeMm: 10, massRetainedG: 200 },
          { sieveSizeMm: 4.75, massRetainedG: 180 },
          { sieveSizeMm: 2.0, massRetainedG: 160 },
          { sieveSizeMm: 0.425, massRetainedG: 190 },
          { sieveSizeMm: 0.075, massRetainedG: 90 }
        ]
      }
    })
    calculateLabTest(t.ctx.db, tech, { id: sieve.id })
    submitLabTest(t.ctx.db, tech, { id: sieve.id })
    approveTest(t.ctx.db, eng, { testCategory: 'LAB', testId: sieve.id })

    const atter = createLabTest(t.ctx.db, tech, {
      projectId,
      sampleId: lateriteId,
      testTypeCode: 'ATTERBERG_LIMITS',
      standardEditionId: listStandards(t.ctx.db, { testTypeCode: 'ATTERBERG_LIMITS' }).find((s) => s.standardCode === 'ASTM D4318')!.id
    })
    saveLabMeasurements(t.ctx.db, tech, {
      id: atter.id,
      rawInput: {
        method: 'CASAGRANDE',
        nonPlastic: false,
        llTrials: [
          { containerId: 'L1', blows: 17, containerMassG: 15, wetSoilPlusContainerG: 37, drySoilPlusContainerG: 30.8 },
          { containerId: 'L2', blows: 25, containerMassG: 15, wetSoilPlusContainerG: 36, drySoilPlusContainerG: 30.4 },
          { containerId: 'L3', blows: 33, containerMassG: 15, wetSoilPlusContainerG: 35, drySoilPlusContainerG: 30.0 }
        ],
        plTrials: [{ containerId: 'P1', containerMassG: 15, wetSoilPlusContainerG: 26, drySoilPlusContainerG: 24.4 }]
      }
    })
    calculateLabTest(t.ctx.db, tech, { id: atter.id })
    submitLabTest(t.ctx.db, tech, { id: atter.id })
    approveTest(t.ctx.db, eng, { testCategory: 'LAB', testId: atter.id })

    const proctor = createLabTest(t.ctx.db, tech, {
      projectId,
      sampleId: lateriteId,
      testTypeCode: 'PROCTOR',
      standardEditionId: listStandards(t.ctx.db, { testTypeCode: 'PROCTOR' })[0].id
    })
    saveLabMeasurements(t.ctx.db, tech, {
      id: proctor.id,
      rawInput: {
        compactionEffort: 'MODIFIED',
        mouldVolumeCm3: 1000,
        mouldMassG: 4000,
        points: [
          { pointId: '1', wetSoilPlusMouldG: 6200, moistureMode: 'DIRECT', directMoisturePct: 9, containerMassG: null, wetSoilPlusContainerG: null, drySoilPlusContainerG: null },
          { pointId: '2', wetSoilPlusMouldG: 6360, moistureMode: 'DIRECT', directMoisturePct: 12, containerMassG: null, wetSoilPlusContainerG: null, drySoilPlusContainerG: null },
          { pointId: '3', wetSoilPlusMouldG: 6310, moistureMode: 'DIRECT', directMoisturePct: 15, containerMassG: null, wetSoilPlusContainerG: null, drySoilPlusContainerG: null }
        ]
      }
    })
    calculateLabTest(t.ctx.db, tech, { id: proctor.id })
    submitLabTest(t.ctx.db, tech, { id: proctor.id })
    approveTest(t.ctx.db, eng, { testCategory: 'LAB', testId: proctor.id })

    const cbr = createLabTest(t.ctx.db, tech, {
      projectId,
      sampleId: lateriteId,
      testTypeCode: 'CBR',
      standardEditionId: listStandards(t.ctx.db, { testTypeCode: 'CBR' }).find((s) => s.standardCode === 'BS 1377-4')!.id
    })
    saveLabMeasurements(t.ctx.db, tech, {
      id: cbr.id,
      rawInput: {
        mode: 'SINGLE',
        specimenId: 'CBR-LAT',
        loadUnit: 'kN',
        soaked: true,
        soakingHours: 96,
        swellPct: 1.4,
        applyConcavityCorrection: false,
        zeroOffsetMm: 0,
        readings: [
          { penetrationMm: 0, load: 0 },
          { penetrationMm: 2.5, load: 4.5 }, // ~34% CBR
          { penetrationMm: 5.0, load: 6.2 }
        ]
      }
    })
    calculateLabTest(t.ctx.db, tech, { id: cbr.id })
    submitLabTest(t.ctx.db, tech, { id: cbr.id })
    approveTest(t.ctx.db, eng, { testCategory: 'LAB', testId: cbr.id })

    // 2. Crushed Base: CA_SIEVE + CA_ACV (approved) + CA_LA (draft)
    const caSieve = createLabTest(t.ctx.db, tech, {
      projectId,
      sampleId: crushedBaseId,
      testTypeCode: 'CA_SIEVE_ANALYSIS',
      standardEditionId: listStandards(t.ctx.db, { testTypeCode: 'CA_SIEVE_ANALYSIS' })[0].id
    })
    saveLabMeasurements(t.ctx.db, tech, {
      id: caSieve.id,
      rawInput: {
        sampleDescription: 'G80 crushed stone',
        totalDryMassG: 5000,
        panMassG: 150,
        washingUsed: false,
        sieves: [
          { sieveSizeMm: 37.5, massRetainedG: 0 },
          { sieveSizeMm: 20, massRetainedG: 1100 },
          { sieveSizeMm: 10, massRetainedG: 1450 },
          { sieveSizeMm: 4.75, massRetainedG: 1200 },
          { sieveSizeMm: 0.075, massRetainedG: 1100 }
        ]
      }
    })
    calculateLabTest(t.ctx.db, tech, { id: caSieve.id })
    submitLabTest(t.ctx.db, tech, { id: caSieve.id })
    approveTest(t.ctx.db, eng, { testCategory: 'LAB', testId: caSieve.id })

    const acv = createLabTest(t.ctx.db, tech, {
      projectId,
      sampleId: crushedBaseId,
      testTypeCode: 'CA_ACV',
      standardEditionId: listStandards(t.ctx.db, { testTypeCode: 'CA_ACV' })[0].id
    })
    saveLabMeasurements(t.ctx.db, tech, {
      id: acv.id,
      rawInput: {
        observations: 'Clean granite',
        trials: [{ trialId: '1', aggregateFraction: '10-14mm', testSieveMm: 2.36, initialMassG: 2500, passingMassG: 425 }] // 17% <= 25%
      }
    })
    calculateLabTest(t.ctx.db, tech, { id: acv.id })
    submitLabTest(t.ctx.db, tech, { id: acv.id })
    approveTest(t.ctx.db, eng, { testCategory: 'LAB', testId: acv.id })

    // 3. Field Alignment: FDT + DCP
    const fdt = createFieldTest(t.ctx.db, tech, {
      projectId,
      locationId: locId,
      testTypeCode: 'FDT',
      standardEditionId: listFieldStandards(t.ctx.db, { testTypeCode: 'FDT' })[0].id
    })
    saveFieldMeasurements(t.ctx.db, tech, {
      id: fdt.id,
      rawInput: {
        structureLayer: 'Sub-base',
        sandBulkDensityMgM3: 1.45,
        coneCorrectionMassG: 350,
        initialSandPlusCylinderMassG: 6000,
        finalSandPlusCylinderMassG: 3600,
        wetExcavatedSoilMassG: 3100,
        moistureMode: 'DIRECT',
        directMoisturePct: 12,
        containerMassG: null,
        wetSoilPlusContainerG: null,
        drySoilPlusContainerG: null,
        mddMgM3: 2.02 // dry ~ 1.958 -> ~96.9% < 98% limit
      }
    })
    calculateFieldTest(t.ctx.db, tech, { id: fdt.id })
    submitFieldTest(t.ctx.db, tech, { id: fdt.id })
    approveTest(t.ctx.db, eng, { testCategory: 'FIELD', testId: fdt.id })

    const dcp = createFieldTest(t.ctx.db, tech, {
      projectId,
      locationId: locId,
      testTypeCode: 'DCP',
      standardEditionId: listFieldStandards(t.ctx.db, { testTypeCode: 'DCP' })[0].id
    })
    saveFieldMeasurements(t.ctx.db, tech, {
      id: dcp.id,
      rawInput: {
        entryMode: 'HEARTLAND_EXCEL',
        soilProfileNotes: 'Road alignment check',
        includeEmpiricalCbrEstimate: true,
        initialDepthMm: 0,
        readings: [],
        excelRows: [
          { blows: 10, scaleReadingMm: 100 },
          { blows: 10, scaleReadingMm: 220 }
        ]
      }
    })
    calculateFieldTest(t.ctx.db, tech, { id: dcp.id })
    submitFieldTest(t.ctx.db, tech, { id: dcp.id })
    approveTest(t.ctx.db, eng, { testCategory: 'FIELD', testId: dcp.id })

    const ws = getEngineeringAnalysisWorkspace(t.ctx.db, eng, {
      projectId,
      approvedOnly: true,
      specificationSetId: roadSpec.id
    })

    const roadCat = ws.categories.find((c) => c.category === 'ROAD_MATERIALS')!
    const road = roadCat.roadMaterialsAnalysis!

    expect(road.samples).toHaveLength(2)
    const laterite = road.samples.find((s) => s.materialNature === 'NATURAL_GRAVEL_SOIL')!
    expect(laterite.uscsSymbol).not.toBeNull()
    expect(laterite.aashtoSymbol).not.toBeNull()
    expect(laterite.cbrReportedPct).toBeGreaterThan(30)
    expect(laterite.maxSwellPct).toBe(1.4)
    expect(laterite.overallStatus).toBe('PASS')
    expect(roadCat.flags.some((f) => f.code === 'ROAD_HIGH_CBR_SWELL')).toBe(true)

    const crushed = road.samples.find((s) => s.materialNature === 'CRUSHED_STONE_AGGREGATE')!
    expect(crushed.acvPct).toBe(17)
    expect(crushed.overallStatus).toBe('PASS')

    expect(road.alignmentPoints).toHaveLength(1)
    expect(road.alignmentPoints[0].fdtPointCount).toBe(1)
    expect(road.alignmentPoints[0].fdtFailCount).toBe(1)
    expect(road.alignmentPoints[0].dcpPointCount).toBe(1)
    expect(roadCat.flags.some((f) => f.code === 'ROAD_ALIGNMENT_FDT_FAIL')).toBe(true)

    // Bituminous readiness (13 parameters, zero invented data)
    const bitCat = ws.categories.find((c) => c.category === 'BITUMINOUS')!
    expect(bitCat.availability).toBe('AWAITING_TEST_MODULES')
    expect(bitCat.metrics).toHaveLength(0)
    expect(bitCat.bituminousReadiness?.supportedParameters).toHaveLength(13)

    // Other Materials readiness (covers road materials + traces WATER & CORE samples cleanly)
    const otherCat = ws.categories.find((c) => c.category === 'OTHER_MATERIALS')!
    expect(otherCat.availability).toBe('AWAITING_TEST_MODULES')
    expect(otherCat.metrics).toHaveLength(0)
    expect(otherCat.otherMaterialsReadiness?.categories).toHaveLength(6)
    expect(otherCat.otherMaterialsReadiness?.tracedUnclassifiedSamples).toHaveLength(2)
  })
})
