import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { makeCtx, seedDirector, seedUser } from './helpers'
import { createClient } from '../src/main/services/clients'
import { createProject } from '../src/main/services/projects'
import { createSample } from '../src/main/services/samples'
import { createLocation } from '../src/main/services/sitedata'
import { calculateLabTest, createLabTest, listStandards, saveLabMeasurements, submitLabTest } from '../src/main/services/labTests'
import { approveTest } from '../src/main/services/qa'
import { createSpecLimit } from '../src/main/services/analysis'
import {
  createSpecSet,
  getEngineeringAnalysisWorkspace,
  upsertGradingEnvelopePoint
} from '../src/main/services/engineeringAnalysis'
import { classifyFinenessModulus, computeAggregateSurfaceMoistureState } from '../src/main/engineering/analysis/fineAggregateAnalysis'
import { inferObservedNominalMaxMm } from '../src/main/engineering/analysis/coarseAggregateAnalysis'
import type { LabTestTypeCode } from '../src/shared/lab'
import type { SessionUser } from '../src/shared/types'

describe('Pure Stage 4 Aggregate Engineering Calculations', () => {
  it('classifies fineness modulus bands, SSD surface moisture balance, and observed nominal max aggregate size', () => {
    expect(classifyFinenessModulus(null)).toBe('Not calculated')
    expect(classifyFinenessModulus(1.85)).toContain('Very fine')
    expect(classifyFinenessModulus(2.15)).toContain('Fine sand')
    expect(classifyFinenessModulus(2.72)).toContain('Medium sand')
    expect(classifyFinenessModulus(3.35)).toContain('Coarse sand')

    const wet = computeAggregateSurfaceMoistureState(4.2, 1.4)
    expect(wet.stateLabel).toBe('WET_FREE_MOISTURE')
    expect(wet.freeSurfaceMoisturePct).toBe(2.8)

    const dry = computeAggregateSurfaceMoistureState(0.5, 1.6)
    expect(dry.stateLabel).toBe('ABSORPTIVE_DRY')
    expect(dry.freeSurfaceMoisturePct).toBe(-1.1)

    const ssd = computeAggregateSurfaceMoistureState(1.45, 1.4)
    expect(ssd.stateLabel).toBe('NEAR_SSD')

    const missing = computeAggregateSurfaceMoistureState(2.5, null)
    expect(missing.stateLabel).toBe('INSUFFICIENT_DATA')
    expect(missing.freeSurfaceMoisturePct).toBeNull()

    expect(
      inferObservedNominalMaxMm([
        { sieveSizeMm: 28, pctPassing: 100 },
        { sieveSizeMm: 20, pctPassing: 97 },
        { sieveSizeMm: 14, pctPassing: 62 },
        { sieveSizeMm: 10, pctPassing: 28 }
      ])
    ).toBe(20)
  })
})

describe('Stage 4 SQLite End-to-End Fine & Coarse Aggregate Analysis Workspace', () => {
  let t: ReturnType<typeof makeCtx>
  let dir: SessionUser
  let eng: SessionUser
  let tech: SessionUser
  let projectId: number
  let locId: number
  let faSample1Id: number
  let faSample2Id: number
  let caSample1Id: number

  const addAndCalcLabTest = (
    sampleId: number,
    code: LabTestTypeCode,
    rawInput: unknown,
    approve = true
  ) => {
    const std = listStandards(t.ctx.db, { testTypeCode: code })[0]
    const created = createLabTest(t.ctx.db, tech, {
      projectId,
      sampleId,
      testTypeCode: code,
      standardEditionId: std.id
    })
    saveLabMeasurements(t.ctx.db, tech, { id: created.id, rawInput })
    calculateLabTest(t.ctx.db, tech, { id: created.id })
    if (approve) {
      submitLabTest(t.ctx.db, tech, { id: created.id })
      approveTest(t.ctx.db, eng, { testCategory: 'LAB', testId: created.id })
    }
    return created.id
  }

  beforeEach(async () => {
    t = makeCtx()
    dir = await seedDirector(t.ctx)
    eng = await seedUser(t.ctx, dir, 'eng_agg', 'ENGINEER')
    tech = await seedUser(t.ctx, dir, 'tech_agg', 'TECHNICIAN')

    const clientId = createClient(t.ctx.db, dir, { name: 'ReadyMix Concrete & Quarry Ltd' }).id
    projectId = createProject(t.ctx.db, dir, {
      name: 'Quarry & Structural Concrete Supply',
      clientId,
      location: 'Mukono Batching Plant',
      projectType: 'Materials Testing',
      assignments: [
        { userId: eng.id, role: 'ENGINEER' },
        { userId: tech.id, role: 'TECHNICIAN' }
      ]
    }).id

    locId = createLocation(t.ctx.db, tech, { projectId, name: 'Stockpile Yard A' }).id
    faSample1Id = createSample(t.ctx.db, tech, {
      projectId,
      locationId: locId,
      sampleType: 'BULK',
      description: 'Washed Lake Sand'
    }).id
    faSample2Id = createSample(t.ctx.db, tech, {
      projectId,
      locationId: locId,
      sampleType: 'BULK',
      description: 'Unwashed Pit Sand'
    }).id
    caSample1Id = createSample(t.ctx.db, tech, {
      projectId,
      locationId: locId,
      sampleType: 'BULK',
      description: '20 mm Crushed Granite'
    }).id
  })

  afterEach(() => t.cleanup())

  it('analyses all 7 Fine Aggregate tests with grading envelopes, organic qualitative spec, and SSD moisture balance', () => {
    const faSpec = createSpecSet(t.ctx.db, eng, {
      projectId,
      name: 'Concrete Fine Aggregate Spec',
      materialCategory: 'FINE_AGGREGATE',
      standardCode: 'BS 882',
      editionYear: '1992'
    })
    createSpecLimit(t.ctx.db, eng, {
      projectId,
      specificationSetId: faSpec.id,
      materialCategory: 'FINE_AGGREGATE',
      name: 'Fineness Modulus Range',
      testTypeCode: 'FA_SIEVE_ANALYSIS',
      parameterKey: 'finenessModulus',
      minValue: 2.3,
      maxValue: 3.1
    })
    createSpecLimit(t.ctx.db, eng, {
      projectId,
      specificationSetId: faSpec.id,
      materialCategory: 'FINE_AGGREGATE',
      name: 'Max Water Absorption',
      testTypeCode: 'FA_SPECIFIC_GRAVITY',
      parameterKey: 'averageWaterAbsorptionPct',
      maxValue: 2.0,
      units: '%'
    })
    createSpecLimit(t.ctx.db, eng, {
      projectId,
      specificationSetId: faSpec.id,
      materialCategory: 'FINE_AGGREGATE',
      comparisonMode: 'QUALITATIVE_ALLOWLIST',
      allowedValues: ['SATISFACTORY'],
      name: 'Organic Impurities',
      testTypeCode: 'FA_ORGANIC_IMPURITIES',
      parameterKey: 'conclusion'
    })
    upsertGradingEnvelopePoint(t.ctx.db, eng, {
      specificationSetId: faSpec.id,
      testTypeCode: 'FA_SIEVE_ANALYSIS',
      sieveSizeMm: 4.75,
      minPassingPct: 89,
      maxPassingPct: 100
    })
    upsertGradingEnvelopePoint(t.ctx.db, eng, {
      specificationSetId: faSpec.id,
      testTypeCode: 'FA_SIEVE_ANALYSIS',
      sieveSizeMm: 0.075,
      minPassingPct: 0,
      maxPassingPct: 4
    })

    // Sample 1: All 7 FA tests approved
    addAndCalcLabTest(faSample1Id, 'FA_SIEVE_ANALYSIS', {
      sampleDescription: 'Washed river sand',
      source: 'Lwera Quarry',
      totalDryMassG: 500,
      panMassG: 10,
      washingUsed: false,
      sieves: [
        { sieveSizeMm: 10, massRetainedG: 0 },
        { sieveSizeMm: 4.75, massRetainedG: 15 },
        { sieveSizeMm: 2.36, massRetainedG: 65 },
        { sieveSizeMm: 1.18, massRetainedG: 90 },
        { sieveSizeMm: 0.6, massRetainedG: 120 },
        { sieveSizeMm: 0.3, massRetainedG: 130 },
        { sieveSizeMm: 0.15, massRetainedG: 60 },
        { sieveSizeMm: 0.075, massRetainedG: 10 }
      ]
    })
    addAndCalcLabTest(faSample1Id, 'FA_SPECIFIC_GRAVITY', {
      sampleDescription: 'Washed river sand',
      trials: [
        { trialId: 'T1', ovenDryMassAG: 492, ssdMassBG: 500, pycnometerWaterMassCG: 660, pycnometerSampleWaterMassDG: 970, waterTempC: 23 }
      ]
    })
    addAndCalcLabTest(faSample1Id, 'FA_MOISTURE_CONTENT', {
      trials: [{ containerId: 'C1', containerMassG: 20, wetSoilPlusContainerG: 220, drySoilPlusContainerG: 212 }]
    })
    addAndCalcLabTest(faSample1Id, 'FA_SILT_CLAY', {
      washingMethod: 'Decanting over 75 um',
      observations: 'Clear wash',
      trials: [{ trialId: 'SC1', initialDryMassG: 500, finalDryMassG: 490 }]
    })
    addAndCalcLabTest(faSample1Id, 'FA_PASSING_0063', {
      observations: 'Duplicate wash',
      trials: [{ trialId: '1', initialDryMassAG: 500, dryMassAfterWashingBG: 491 }]
    })
    addAndCalcLabTest(faSample1Id, 'FA_BULKING', {
      moistureCondition: 'As received',
      observations: 'Normal bulking',
      trials: [{ trialId: 'B1', initialWetVolumeMl: 240, saturatedVolumeMl: 200 }]
    })
    addAndCalcLabTest(faSample1Id, 'FA_ORGANIC_IMPURITIES', {
      preparationMethod: '3% NaOH 24h',
      colourObserved: 'PLATE_2',
      standardReference: 'ASTM C40',
      observations: 'Light straw',
      conclusion: 'SATISFACTORY'
    })

    // Sample 2: Draft UNSATISFACTORY organic test to check alert & approvedOnly filter
    addAndCalcLabTest(
      faSample2Id,
      'FA_ORGANIC_IMPURITIES',
      {
        preparationMethod: '3% NaOH 24h',
        colourObserved: 'PLATE_5',
        standardReference: 'ASTM C40',
        observations: 'Dark brown',
        conclusion: 'UNSATISFACTORY'
      },
      false
    )

    const wsAll = getEngineeringAnalysisWorkspace(t.ctx.db, eng, {
      projectId,
      approvedOnly: false,
      specificationSetId: faSpec.id
    })
    const faCat = wsAll.categories.find((c) => c.category === 'FINE_AGGREGATE')!
    const fa = faCat.fineAggregateAnalysis!

    expect(fa.samples).toHaveLength(2)
    const s1 = fa.samples[0]
    expect(s1.finenessModulus).toBeGreaterThan(2.3)
    expect(s1.finenessModulus).toBeLessThan(3.1)
    expect(s1.envelopeStatus).toBe('PASS')
    expect(s1.siltClayPct75Um).toBeCloseTo(2.0, 1)
    expect(s1.pctPassing0063).toBeCloseTo(1.8, 1)
    expect(s1.bulkingPct).toBeCloseTo(20.0, 1)
    expect(s1.moistureState.stateLabel).toBe('WET_FREE_MOISTURE') // ~4.17% moisture - ~1.63% abs > 0.1
    expect(s1.organicComplianceStatus).toBe('PASS')

    const s2 = fa.samples[1]
    expect(s2.organicComplianceStatus).toBe('FAIL')
    expect(faCat.flags.some((f) => f.code === 'FA_ORGANIC_IMPURITIES_ALERT')).toBe(true)

    const wsApproved = getEngineeringAnalysisWorkspace(t.ctx.db, eng, {
      projectId,
      approvedOnly: true,
      specificationSetId: faSpec.id
    })
    expect(wsApproved.categories.find((c) => c.category === 'FINE_AGGREGATE')!.fineAggregateAnalysis!.samples).toHaveLength(1)
  })

  it('analyses all 10 Coarse Aggregate tests including TFV durability, combined FI/EI shape, and grading envelopes', () => {
    const caSpec = createSpecSet(t.ctx.db, eng, {
      projectId,
      name: 'Heavy Duty Crushed Base & Concrete Spec',
      materialCategory: 'COARSE_AGGREGATE',
      standardCode: 'BS 882',
      editionYear: '1992'
    })
    createSpecLimit(t.ctx.db, eng, {
      projectId,
      specificationSetId: caSpec.id,
      materialCategory: 'COARSE_AGGREGATE',
      name: 'Max ACV',
      testTypeCode: 'CA_ACV',
      parameterKey: 'averagePct',
      maxValue: 25,
      units: '%'
    })
    createSpecLimit(t.ctx.db, eng, {
      projectId,
      specificationSetId: caSpec.id,
      materialCategory: 'COARSE_AGGREGATE',
      name: 'Min TFV Wet/Dry Ratio',
      testTypeCode: 'CA_TFV',
      parameterKey: 'wetDryRatioPct',
      minValue: 75,
      units: '%'
    })
    upsertGradingEnvelopePoint(t.ctx.db, eng, {
      specificationSetId: caSpec.id,
      testTypeCode: 'CA_SIEVE_ANALYSIS',
      sieveSizeMm: 20,
      minPassingPct: 90,
      maxPassingPct: 100
    })

    // All 10 Coarse Aggregate tests
    addAndCalcLabTest(caSample1Id, 'CA_SIEVE_ANALYSIS', {
      sampleDescription: '20mm granite',
      source: 'Mukono Quarry',
      totalDryMassG: 5000,
      panMassG: 20,
      washingUsed: false,
      sieves: [
        { sieveSizeMm: 28, massRetainedG: 0 },
        { sieveSizeMm: 20, massRetainedG: 250 }, // 95% passing
        { sieveSizeMm: 14, massRetainedG: 1750 },
        { sieveSizeMm: 10, massRetainedG: 1900 },
        { sieveSizeMm: 4.75, massRetainedG: 1080 }
      ]
    })
    addAndCalcLabTest(caSample1Id, 'CA_SPECIFIC_GRAVITY', {
      sampleDescription: '20mm granite',
      method: 'WIRE_BASKET',
      trials: [
        { trialId: 'SG1', ovenDryMassInAirAG: 1980, ssdMassInAirBG: 2000, apparentMassInWaterCG: 1250, waterTempC: 22 }
      ]
    })
    addAndCalcLabTest(caSample1Id, 'CA_MOISTURE_CONTENT', {
      trials: [{ containerId: 'M1', containerMassG: 100, wetSoilPlusContainerG: 1106, drySoilPlusContainerG: 1100 }]
    })
    addAndCalcLabTest(caSample1Id, 'CA_BULK_DENSITY_VOIDS', {
      compactionMethod: 'COMPACTED',
      observations: 'Rodded + loose',
      trials: [{ trialId: 'R1', measureMassG: 4000, measurePlusAggMassG: 20000, measureVolumeL: 10, aggregateSg: 2.64 }],
      looseTrials: [{ trialId: 'L1', measureMassG: 4000, measurePlusAggMassG: 18500, measureVolumeL: 10, aggregateSg: 2.64 }]
    })
    addAndCalcLabTest(caSample1Id, 'CA_FLAKINESS', {
      observations: 'BS 812',
      fractions: [{ fractionLabel: '14–20 mm', sieveRangeMm: '20-14', fractionMassG: 1000, gaugeMassG: 160 }]
    })
    addAndCalcLabTest(caSample1Id, 'CA_ELONGATION', {
      observations: 'BS 812',
      fractions: [{ fractionLabel: '14–20 mm', sieveRangeMm: '20-14', fractionMassG: 1000, gaugeMassG: 210 }]
    })
    addAndCalcLabTest(caSample1Id, 'CA_ACV', {
      observations: 'Standard 400kN',
      trials: [{ trialId: '1', aggregateFraction: '10-14mm', testSieveMm: 2.36, initialMassG: 2500, passingMassG: 450 }]
    })
    addAndCalcLabTest(caSample1Id, 'CA_AIV', {
      observations: '15 blows',
      trials: [{ trialId: '1', aggregateFraction: '10-14mm', testSieveMm: 2.36, initialMassG: 350, passingMassG: 56 }]
    })
    // TFV with Wet/Dry ratio < 75% to verify failure + durability flag
    addAndCalcLabTest(caSample1Id, 'CA_TFV', {
      observations: 'Dry and Soaked',
      dryTrials: [{ trialId: 'D1', crushingForceKn: 200, massAfterCrushingM1G: 2500, massPassingM2G: 250 }],
      soakedTrials: [{ trialId: 'S1', crushingForceKn: 120, massAfterCrushingM1G: 2500, massPassingM2G: 250 }]
    })
    addAndCalcLabTest(caSample1Id, 'CA_LA_ABRASION', {
      grading: 'B',
      revolutions: 500,
      steelBallCount: 11,
      initialMassG: 5000,
      finalRetainedMassG: 3900,
      testSieveMm: 1.7,
      observations: 'Clean'
    })

    const ws = getEngineeringAnalysisWorkspace(t.ctx.db, eng, {
      projectId,
      approvedOnly: true,
      specificationSetId: caSpec.id
    })
    const caCat = ws.categories.find((c) => c.category === 'COARSE_AGGREGATE')!
    const ca = caCat.coarseAggregateAnalysis!

    expect(ca.samples).toHaveLength(1)
    const s = ca.samples[0]
    expect(s.observedNominalMaxMm).toBe(20)
    expect(s.envelopeStatus).toBe('PASS')
    expect(s.moistureState.stateLabel).toBe('ABSORPTIVE_DRY') // moisture ~0.60% vs abs ~1.01%
    expect(s.roddedBulkDensityKgM3).toBe(1600)
    expect(s.looseBulkDensityKgM3).toBe(1450)
    expect(s.flakinessIndexPct).toBe(16)
    expect(s.elongationIndexPct).toBe(21)
    expect(s.combinedShapeIndexPct).toBe(37)
    expect(s.acvPct).toBe(18)
    expect(s.aivPct).toBe(16)
    expect(s.laAbrasionLossPct).toBe(22)
    expect(s.tfvDryKn).toBe(200)
    expect(s.tfvSoakedKn).toBe(120)
    expect(s.tfvWetDryRatioPct).toBe(60)
    expect(s.specPassCount).toBeGreaterThanOrEqual(2) // Envelope + ACV <= 25
    expect(s.specFailCount).toBe(1) // TFV Wet/Dry ratio < 75%
    expect(s.overallStatus).toBe('FAIL')
    expect(caCat.flags.some((f) => f.code === 'CA_TFV_DURABILITY_LOW')).toBe(true)
  })
})
