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

  it('computes HLE/FTF/3-A multi-point FDT, dual moisture tins, Student t statistics, and PASSED/FAILED verdict', () => {
    const fSand = 1.3501380558328
    const dCone = 826.2
    const mdd = 1.8568

    const passedOut = runFieldCalculation('FDT', 'BS 1377-9', {
      labRefNo: 'HEL/24/06/58',
      materialDescription: 'Reddish Brown Silty GRAVEL',
      structureLayer: 'Subgrade',
      minCompactionSpecPct: 95,
      sandBulkDensityMgM3: fSand,
      coneCorrectionMassG: dCone,
      initialSandPlusCylinderMassG: 7500,
      finalSandPlusCylinderMassG: 3585,
      wetExcavatedSoilMassG: 4830,
      moistureMode: 'OVEN_DRY',
      directMoisturePct: null,
      containerMassG: 13.5,
      wetSoilPlusContainerG: 266.5,
      drySoilPlusContainerG: 240.7,
      mddMgM3: mdd,
      points: [
        {
          pointId: 'TP1 CENTER',
          offsetFromClM: 2,
          testDepthMm: 159.4,
          trayNumber: 'TRAY 1',
          massOfSandG: 7500,
          massOfResidueG: 3585,
          coneCorrectionMassG: dCone,
          sandBulkDensityMgM3: fSand,
          wetExcavatedSoilMassG: 4830,
          omcPct: 14.4,
          mddMgM3: mdd,
          containers: [
            { containerNo: 'UBE', wetPlusContainerG: 266.5, dryPlusContainerG: 240.7, containerMassG: 13.5 },
            { containerNo: 'UBL', wetPlusContainerG: 265.8, dryPlusContainerG: 245.6, containerMassG: 13.5 }
          ]
        },
        {
          pointId: 'TP3 OPPOSITE SHED',
          offsetFromClM: 2,
          testDepthMm: 124.7,
          trayNumber: 'TRAY 1',
          massOfSandG: 7500,
          massOfResidueG: 3745,
          coneCorrectionMassG: dCone,
          sandBulkDensityMgM3: fSand,
          wetExcavatedSoilMassG: 4520,
          omcPct: 14.4,
          mddMgM3: mdd,
          containers: [
            { containerNo: 'UBP', wetPlusContainerG: 251.2, dryPlusContainerG: 234.5, containerMassG: 13.5 },
            { containerNo: 'UBN', wetPlusContainerG: 259.8, dryPlusContainerG: 235.3, containerMassG: 13.5 }
          ]
        },
        {
          pointId: 'TP2 POWER ROOM',
          offsetFromClM: 2,
          testDepthMm: 178.9,
          trayNumber: 'TRAY 2',
          massOfSandG: 7500,
          massOfResidueG: 3120,
          coneCorrectionMassG: dCone,
          sandBulkDensityMgM3: fSand,
          wetExcavatedSoilMassG: 5330,
          omcPct: 14.4,
          mddMgM3: mdd,
          containers: [
            { containerNo: 'UBM', wetPlusContainerG: 256.3, dryPlusContainerG: 228.8, containerMassG: 13.5 },
            { containerNo: 'UBQ', wetPlusContainerG: 273.1, dryPlusContainerG: 245.2, containerMassG: 13.5 }
          ]
        }
      ]
    })

    expect(passedOut.validation).toEqual([])
    const pRes = passedOut.results as FdtResult
    expect(pRes.points).toHaveLength(3)
    expect(pRes.points![0].sandInHoleMassG).toBe(3088.8)
    expect(pRes.points![0].compactionPct).toBe(103.34)
    expect(pRes.points![1].compactionPct).toBe(102.67)
    expect(pRes.points![2].compactionPct).toBe(97.02)
    expect(pRes.statistics).toMatchObject({
      count: 3,
      meanCompactionPct: 101.01,
      stdDevPct: 3.47,
      studentT: 1.89,
      kFactor: 1.0912,
      minSpecPct: 95,
      passingCriteriaPct: 98.79,
      status: 'PASSED'
    })

    const failedOut = runFieldCalculation('FDT', 'BS 1377-9', {
      labRefNo: 'HEL/24/06/60',
      minCompactionSpecPct: 95,
      sandBulkDensityMgM3: fSand,
      coneCorrectionMassG: dCone,
      initialSandPlusCylinderMassG: 7500,
      finalSandPlusCylinderMassG: 3335,
      wetExcavatedSoilMassG: 5115,
      moistureMode: 'OVEN_DRY',
      directMoisturePct: null,
      containerMassG: 47.4,
      wetSoilPlusContainerG: 384.3,
      drySoilPlusContainerG: 341.0,
      mddMgM3: mdd,
      points: [
        {
          pointId: 'TP1 LHS',
          massOfSandG: 7500,
          massOfResidueG: 3335,
          coneCorrectionMassG: dCone,
          sandBulkDensityMgM3: fSand,
          wetExcavatedSoilMassG: 5115,
          mddMgM3: mdd,
          containers: [
            { containerNo: 'TF', wetPlusContainerG: 384.3, dryPlusContainerG: 341.0, containerMassG: 47.4 },
            { containerNo: 'MX', wetPlusContainerG: 398.5, dryPlusContainerG: 358.2, containerMassG: 41.1 }
          ]
        },
        {
          pointId: 'TP2 Centre',
          massOfSandG: 7500,
          massOfResidueG: 3420,
          coneCorrectionMassG: dCone,
          sandBulkDensityMgM3: fSand,
          wetExcavatedSoilMassG: 4660,
          mddMgM3: mdd,
          containers: [
            { containerNo: 'GAN', wetPlusContainerG: 353.5, dryPlusContainerG: 324.0, containerMassG: 46.6 },
            { containerNo: 'AF', wetPlusContainerG: 396.8, dryPlusContainerG: 360.2, containerMassG: 50.9 }
          ]
        },
        {
          pointId: 'TP3 RHS',
          massOfSandG: 7500,
          massOfResidueG: 3755,
          coneCorrectionMassG: dCone,
          sandBulkDensityMgM3: fSand,
          wetExcavatedSoilMassG: 3885,
          mddMgM3: mdd,
          containers: [
            { containerNo: 'BM', wetPlusContainerG: 386.3, dryPlusContainerG: 348.4, containerMassG: 43.2 },
            { containerNo: 'II', wetPlusContainerG: 390.2, dryPlusContainerG: 354.4, containerMassG: 47.6 }
          ]
        },
        {
          pointId: 'TP1 CENTRE',
          massOfSandG: 7500,
          massOfResidueG: 3550,
          coneCorrectionMassG: dCone,
          sandBulkDensityMgM3: fSand,
          wetExcavatedSoilMassG: 4650,
          mddMgM3: mdd,
          containers: [
            { containerNo: 'CM', wetPlusContainerG: 422.3, dryPlusContainerG: 385.9, containerMassG: 47.2 },
            { containerNo: 'MI', wetPlusContainerG: 436.2, dryPlusContainerG: 398.7, containerMassG: 42.9 }
          ]
        }
      ]
    })
    const fRes = failedOut.results as FdtResult
    expect(fRes.statistics?.count).toBe(4)
    expect(fRes.statistics?.studentT).toBe(1.64)
    expect(fRes.statistics?.kFactor).toBe(0.82)
    expect(fRes.statistics?.status).toBe('FAILED')
  })

  it('resolves distinct sand densities and cone corrections for Tray 1 and Tray 2', () => {
    const out = runFieldCalculation('FDT', 'BS 1377-9', {
      labRefNo: 'HEL/26/FDT/09',
      structureLayer: 'Subbase',
      minCompactionSpecPct: 95,
      sandBulkDensityMgM3: 1.35,
      coneCorrectionMassG: 820,
      initialSandPlusCylinderMassG: 7500,
      finalSandPlusCylinderMassG: 3500,
      wetExcavatedSoilMassG: 4800,
      moistureMode: 'OVEN_DRY',
      directMoisturePct: null,
      containerMassG: null,
      wetSoilPlusContainerG: null,
      drySoilPlusContainerG: null,
      mddMgM3: 1.9,
      trayCalibrations: [
        { trayNumber: 'TRAY 1', sandBulkDensityMgM3: 1.34, coneCorrectionMassG: 810 },
        { trayNumber: 'TRAY 2', sandBulkDensityMgM3: 1.44, coneCorrectionMassG: 840 }
      ],
      points: [
        {
          pointId: 'TP1',
          trayNumber: '1', // normalized to TRAY 1
          massOfSandG: 7500,
          massOfResidueG: 3690,
          coneCorrectionMassG: 0, // inherited from TRAY 1 -> 810
          sandBulkDensityMgM3: 0, // inherited from TRAY 1 -> 1.34
          wetExcavatedSoilMassG: 4300,
          mddMgM3: 1.9,
          containers: [{ containerNo: 'A', wetPlusContainerG: 260, dryPlusContainerG: 240, containerMassG: 40 }]
        },
        {
          pointId: 'TP2',
          trayNumber: 'TRAY 2',
          massOfSandG: 7500,
          massOfResidueG: 3660,
          coneCorrectionMassG: 0, // inherited from TRAY 2 -> 840
          sandBulkDensityMgM3: 0, // inherited from TRAY 2 -> 1.44
          wetExcavatedSoilMassG: 4100,
          mddMgM3: 1.9,
          containers: [{ containerNo: 'B', wetPlusContainerG: 260, dryPlusContainerG: 240, containerMassG: 40 }]
        }
      ]
    })
    expect(out.validation).toEqual([])
    const res = out.results as FdtResult
    expect(res.points).toHaveLength(2)
    // Point 1 (TRAY 1): C = 3810, E = 3810 - 810 = 3000, Vol = 3000 / 1.34 = 2238.81 cm3
    expect(res.points![0].sandBulkDensityMgM3).toBe(1.34)
    expect(res.points![0].coneCorrectionMassG).toBe(810)
    expect(res.points![0].holeVolumeCm3).toBe(2238.81)
    // Point 2 (TRAY 2): C = 3840, E = 3840 - 840 = 3000, Vol = 3000 / 1.44 = 2083.33 cm3
    expect(res.points![1].sandBulkDensityMgM3).toBe(1.44)
    expect(res.points![1].coneCorrectionMassG).toBe(840)
    expect(res.points![1].holeVolumeCm3).toBe(2083.33)
    expect(res.points![1].wetDensityMgM3!).toBeGreaterThan(res.points![0].wetDensityMgM3!)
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
