import { describe, expect, it } from 'vitest'
import { FIELD_CALCULATION_ENGINE_VERSION, runFieldCalculation } from '../src/main/engineering/field'
import type { DcpResult, FdtResult, ReboundHammerResult, SptResult } from '../src/shared/field'

describe('SPT calculation', () => {
  it('computes measured N without fabricating N60 when ER% is absent', () => {
    const out = runFieldCalculation('SPT', 'BS 1377-9', {
      depthFromM: 3.0,
      seatingBlows: 4,
      seatingPenetrationMm: 150,
      increment1Blows: 7,
      increment1PenetrationMm: 150,
      increment2Blows: 9,
      increment2PenetrationMm: 150,
      groundwaterDepthM: 2.5,
      soilDescription: 'Dense silty sand',
      hammerType: 'Automatic trip hammer',
      energyRatioPct: null,
      cbFactor: null,
      csFactor: null,
      crFactor: null
    })
    const res = out.results as SptResult
    expect(out.engineVersion).toBe(FIELD_CALCULATION_ENGINE_VERSION)
    expect(out.validation).toEqual([])
    expect(res.measuredN).toBe(16)
    expect(res.depthToM).toBe(3.45)
    expect(res.refusal).toBe(false)
    expect(res.n60).toBeNull()
    expect(res.correctionApplied).toBe(false)
  })

  it('computes N60 when energy ratio and correction factors are provided', () => {
    const out = runFieldCalculation('SPT', 'ASTM D1586', {
      depthFromM: 6.0,
      seatingBlows: 5,
      seatingPenetrationMm: 150,
      increment1Blows: 7,
      increment1PenetrationMm: 150,
      increment2Blows: 9,
      increment2PenetrationMm: 150,
      groundwaterDepthM: null,
      soilDescription: 'Sand',
      hammerType: 'Safety',
      energyRatioPct: 72,
      cbFactor: 1.0,
      csFactor: 1.0,
      crFactor: 0.85
    })
    const res = out.results as SptResult
    expect(res.measuredN).toBe(16)
    expect(res.n60).toBe(16.3)
    expect(res.correctionApplied).toBe(true)
  })

  it('flags refusal and omits N60 when blows >= 50 or drive < 300 mm', () => {
    const out = runFieldCalculation('SPT', 'BS 1377-9', {
      depthFromM: 10.0,
      seatingBlows: 12,
      seatingPenetrationMm: 150,
      increment1Blows: 28,
      increment1PenetrationMm: 150,
      increment2Blows: 50,
      increment2PenetrationMm: 100,
      groundwaterDepthM: null,
      soilDescription: 'Weathered sandstone',
      hammerType: 'Automatic',
      energyRatioPct: 65,
      cbFactor: 1,
      csFactor: 1,
      crFactor: 1
    })
    const res = out.results as SptResult
    expect(res.refusal).toBe(true)
    expect(res.n60).toBeNull()
    expect(out.validation[0].severity).toBe('warning')
  })
})

describe('DCP calculation', () => {
  it('computes interval penetration index (DPI), depth profile, and optional empirical CBR estimate', () => {
    const out = runFieldCalculation('DCP', 'ASTM D6951', {
      initialDepthMm: 0,
      soilProfileNotes: 'Subgrade',
      includeEmpiricalCbrEstimate: true,
      readings: [
        { cumulativeBlows: 0, penetrationMm: 0 },
        { cumulativeBlows: 5, penetrationMm: 100 },
        { cumulativeBlows: 15, penetrationMm: 200 }
      ]
    })
    const res = out.results as DcpResult
    expect(out.validation).toEqual([])
    expect(res.totalBlows).toBe(15)
    expect(res.totalPenetrationMm).toBe(200)
    expect(res.averageDpiMmPerBlow).toBe(13.33)
    expect(res.intervals[0]).toMatchObject({ fromDepthMm: 0, toDepthMm: 100, deltaBlows: 5, dpiMmPerBlow: 20 })
    expect(res.intervals[1]).toMatchObject({
      fromDepthMm: 100,
      toDepthMm: 200,
      deltaBlows: 10,
      dpiMmPerBlow: 10,
      empiricalCbrEstimatePct: 22.1
    })
    expect(res.correlationNote).toContain('does not replace laboratory CBR')
  })

  it('rejects non-increasing blow counts or decreasing penetrations', () => {
    const out = runFieldCalculation('DCP', 'TRL ORN 8', {
      initialDepthMm: 0,
      soilProfileNotes: '',
      includeEmpiricalCbrEstimate: false,
      readings: [
        { cumulativeBlows: 0, penetrationMm: 50 },
        { cumulativeBlows: 0, penetrationMm: 40 }
      ]
    })
    expect(out.validation.filter((v) => v.severity === 'error')).toHaveLength(2)
    expect((out.results as DcpResult).intervals).toEqual([])
  })
})

describe('FDT (sand replacement) calculation', () => {
  it('computes hole volume, wet density, oven-dry moisture, dry density and % compaction', () => {
    const out = runFieldCalculation('FDT', 'BS 1377-9', {
      sandBulkDensityMgM3: 1.4,
      coneCorrectionMassG: 500,
      initialSandPlusCylinderMassG: 6000,
      finalSandPlusCylinderMassG: 3400,
      wetExcavatedSoilMassG: 3150,
      moistureMode: 'OVEN_DRY',
      directMoisturePct: null,
      containerMassG: 20,
      wetSoilPlusContainerG: 132,
      drySoilPlusContainerG: 120,
      mddMgM3: 1.9
    })
    const res = out.results as FdtResult
    expect(out.validation).toEqual([])
    expect(res.sandInHoleMassG).toBe(2100)
    expect(res.holeVolumeCm3).toBe(1500)
    expect(res.wetDensityMgM3).toBe(2.1)
    expect(res.moistureContentPct).toBe(12)
    expect(res.dryDensityMgM3).toBe(1.875)
    expect(res.compactionPct).toBe(98.7)
  })

  it('supports direct moisture mode, warns above 105% compaction, and errors on invalid sand mass', () => {
    const over = runFieldCalculation('FDT', 'ASTM D1556', {
      sandBulkDensityMgM3: 1.4,
      coneCorrectionMassG: 500,
      initialSandPlusCylinderMassG: 6000,
      finalSandPlusCylinderMassG: 3400,
      wetExcavatedSoilMassG: 3150,
      moistureMode: 'DIRECT',
      directMoisturePct: 12,
      containerMassG: null,
      wetSoilPlusContainerG: null,
      drySoilPlusContainerG: null,
      mddMgM3: 1.75
    })
    expect((over.results as FdtResult).compactionPct).toBe(107.1)
    expect(over.validation[0].severity).toBe('warning')

    const bad = runFieldCalculation('FDT', 'BS 1377-9', {
      sandBulkDensityMgM3: 1.4,
      coneCorrectionMassG: 500,
      initialSandPlusCylinderMassG: 2000,
      finalSandPlusCylinderMassG: 1600, // 400g <= 500g cone
      wetExcavatedSoilMassG: 1000,
      moistureMode: 'DIRECT',
      directMoisturePct: 10,
      containerMassG: null,
      wetSoilPlusContainerG: null,
      drySoilPlusContainerG: null,
      mddMgM3: null
    })
    expect(bad.validation.some((v) => v.severity === 'error')).toBe(true)
    expect((bad.results as FdtResult).dryDensityMgM3).toBeNull()
  })
})

describe('Rebound Hammer calculation', () => {
  it('applies ASTM C805 outlier rule (<= 2 outliers discarded) and always includes non-equivalence disclaimer', () => {
    const out = runFieldCalculation('REBOUND_HAMMER', 'ASTM C805', {
      concreteElementId: 'Col C1',
      testLocationNote: 'Mid-height',
      hammerSerialNo: 'SN-42',
      calibrationDate: '2026-01-15',
      orientation: 'HORIZONTAL',
      orientationCorrection: 0,
      readings: [38, 39, 40, 40, 41, 40, 39, 41, 40, 50]
    })
    const res = out.results as ReboundHammerResult
    expect(res.outlierCount).toBe(1)
    expect(res.governingReboundIndex).toBe(39.8)
    expect(res.correctedReboundNumber).toBe(39.8)
    expect(res.disclaimer).toContain('NOT equivalent to direct compressive-strength')
    expect(out.validation.some((v) => v.severity === 'warning' && v.message.includes('discarded'))).toBe(true)
  })

  it('warns to discard entire set under ASTM C805 when > 2 outliers', () => {
    const out = runFieldCalculation('REBOUND_HAMMER', 'ASTM C805', {
      concreteElementId: 'Beam B2',
      testLocationNote: '',
      hammerSerialNo: '',
      calibrationDate: null,
      orientation: 'HORIZONTAL',
      orientationCorrection: 0,
      readings: [28, 29, 30, 40, 40, 40, 40, 40, 40, 55]
    })
    expect((out.results as ReboundHammerResult).outlierCount).toBe(4)
    expect(out.validation.some((v) => v.message.includes('discard the entire set'))).toBe(true)
  })

  it('uses median and orientation correction under BS EN 12504-2 and warns if > 20% exceed +/- 6 from median', () => {
    const out = runFieldCalculation('REBOUND_HAMMER', 'BS EN 12504-2', {
      concreteElementId: 'Slab S1',
      testLocationNote: '',
      hammerSerialNo: '',
      calibrationDate: null,
      orientation: 'UPWARD_90',
      orientationCorrection: -2.5,
      readings: [36, 38, 40, 40, 41, 41, 42, 42, 44]
    })
    const res = out.results as ReboundHammerResult
    expect(out.validation).toEqual([])
    expect(res.rawMedian).toBe(41)
    expect(res.governingReboundIndex).toBe(41)
    expect(res.correctedReboundNumber).toBe(38.5)
  })
})
