import { describe, expect, it } from 'vitest'
import { CALCULATION_ENGINE_VERSION, runLabCalculation } from '../src/main/engineering/lab'
import type {
  AtterbergResult,
  CbrResult,
  CubeCrushingResult,
  MoistureResult,
  ProctorResult,
  SieveResult,
  SpecificGravityResult,
  UcsResult
} from '../src/shared/lab'

describe('moisture content calculation', () => {
  it('computes trial moisture contents and average accurately', () => {
    const out = runLabCalculation('MOISTURE_CONTENT', 'BS 1377-2', {
      trials: [
        { containerId: 'T1', containerMassG: 25, wetSoilPlusContainerG: 145, drySoilPlusContainerG: 125 },
        { containerId: 'T2', containerMassG: 30, wetSoilPlusContainerG: 139.8, drySoilPlusContainerG: 120 }
      ]
    })
    const res = out.results as MoistureResult
    expect(out.engineVersion).toBe(CALCULATION_ENGINE_VERSION)
    expect(out.validation).toEqual([])
    expect(res.trials[0]).toEqual({ containerId: 'T1', waterMassG: 20, drySoilMassG: 100, moisturePct: 20 })
    expect(res.trials[1]).toEqual({ containerId: 'T2', waterMassG: 19.8, drySoilMassG: 90, moisturePct: 22 })
    expect(res.averageMoisturePct).toBe(21)
  })

  it('handles zero moisture (completely dry specimen) and warns above 150%', () => {
    const dryOut = runLabCalculation('MOISTURE_CONTENT', 'ASTM D2216', {
      trials: [{ containerId: 'D1', containerMassG: 20, wetSoilPlusContainerG: 70, drySoilPlusContainerG: 70 }]
    })
    expect((dryOut.results as MoistureResult).averageMoisturePct).toBe(0)
    expect(dryOut.validation).toEqual([])

    const peatOut = runLabCalculation('MOISTURE_CONTENT', 'BS 1377-2', {
      trials: [{ containerId: 'P1', containerMassG: 20, wetSoilPlusContainerG: 100, drySoilPlusContainerG: 40 }]
    })
    expect((peatOut.results as MoistureResult).averageMoisturePct).toBe(300)
    expect(peatOut.validation[0].severity).toBe('warning')
  })

  it('rejects impossible masses (dry <= container or wet < dry)', () => {
    const out = runLabCalculation('MOISTURE_CONTENT', 'BS 1377-2', {
      trials: [
        { containerId: 'Bad1', containerMassG: 30, wetSoilPlusContainerG: 50, drySoilPlusContainerG: 30 },
        { containerId: 'Bad2', containerMassG: 20, wetSoilPlusContainerG: 45, drySoilPlusContainerG: 50 }
      ]
    })
    expect(out.validation.filter((v) => v.severity === 'error')).toHaveLength(2)
    expect((out.results as MoistureResult).averageMoisturePct).toBeNull()
  })
})

describe('sieve analysis calculation', () => {
  it('computes gradation table, D10/D30/D60, Cu and Cc', () => {
    const out = runLabCalculation('SIEVE_ANALYSIS', 'BS 1377-2', {
      totalDryMassG: 1000,
      panMassG: 10,
      washingUsed: false,
      sieves: [
        { sieveSizeMm: 0.075, massRetainedG: 90 },
        { sieveSizeMm: 19.0, massRetainedG: 0 },
        { sieveSizeMm: 4.75, massRetainedG: 250 },
        { sieveSizeMm: 2.0, massRetainedG: 300 },
        { sieveSizeMm: 9.5, massRetainedG: 150 },
        { sieveSizeMm: 0.425, massRetainedG: 200 }
      ]
    })
    const res = out.results as SieveResult
    expect(out.validation).toEqual([])
    expect(res.rows.map((r) => r.sieveSizeMm)).toEqual([19, 9.5, 4.75, 2, 0.425, 0.075])
    expect(res.rows.map((r) => r.pctPassing)).toEqual([100, 85, 60, 30, 10, 1])
    expect(res.d60Mm).toBe(4.75)
    expect(res.d30Mm).toBe(2)
    expect(res.d10Mm).toBe(0.425)
    expect(res.cu).toBe(11.18)
    expect(res.cc).toBe(1.98)
    expect(res.curve[0].sieveSizeMm).toBe(0.075)
  })

  it('uses log-linear interpolation between sieves and refuses extrapolation', () => {
    const out = runLabCalculation('SIEVE_ANALYSIS', 'ASTM D6913', {
      totalDryMassG: 100,
      panMassG: 25,
      washingUsed: true,
      sieves: [
        { sieveSizeMm: 4.0, massRetainedG: 20 }, // 80% passing
        { sieveSizeMm: 1.0, massRetainedG: 40 }, // 40% passing -> D60 = sqrt(4*1) = 2.0
        { sieveSizeMm: 0.5, massRetainedG: 15 } // 25% passing -> D10 not bracketed
      ]
    })
    const res = out.results as SieveResult
    expect(res.d60Mm).toBe(2)
    expect(res.d30Mm).toBe(0.63)
    expect(res.d10Mm).toBeNull()
    expect(res.cu).toBeNull()
  })

  it('flags duplicate sieves and mass balance discrepancies', () => {
    const dup = runLabCalculation('SIEVE_ANALYSIS', 'BS 1377-2', {
      totalDryMassG: 100,
      panMassG: 10,
      washingUsed: false,
      sieves: [
        { sieveSizeMm: 2.0, massRetainedG: 45 },
        { sieveSizeMm: 2.0, massRetainedG: 45 }
      ]
    })
    expect(dup.validation.some((v) => v.severity === 'error' && v.message.includes('Duplicate'))).toBe(true)

    const loss = runLabCalculation('SIEVE_ANALYSIS', 'BS 1377-2', {
      totalDryMassG: 1000,
      panMassG: 0,
      washingUsed: false,
      sieves: [{ sieveSizeMm: 2.0, massRetainedG: 950 }]
    })
    expect(loss.validation.some((v) => v.severity === 'warning' && v.message.includes('Mass balance'))).toBe(true)
  })
})

describe('Atterberg limits calculation', () => {
  it('fits Casagrande flow curve, computes LL/PL/PI and classifies CL', () => {
    const out = runLabCalculation('ATTERBERG_LIMITS', 'ASTM D4318', {
      nonPlastic: false,
      llTrials: [
        { containerId: 'L1', blows: 10, containerMassG: 20, wetSoilPlusContainerG: 90, drySoilPlusContainerG: 70 }, // 40.0%
        { containerId: 'L2', blows: 16, containerMassG: 0, wetSoilPlusContainerG: 137.9588, drySoilPlusContainerG: 100 }, // 37.9588%
        { containerId: 'L3', blows: 25, containerMassG: 0, wetSoilPlusContainerG: 136.0206, drySoilPlusContainerG: 100 }, // 36.0206%
        { containerId: 'L4', blows: 40, containerMassG: 0, wetSoilPlusContainerG: 133.9794, drySoilPlusContainerG: 100 } // 33.9794%
      ],
      plTrials: [
        { containerId: 'P1', containerMassG: 20, wetSoilPlusContainerG: 79, drySoilPlusContainerG: 70 } // 18.0%
      ]
    })
    const res = out.results as AtterbergResult
    expect(out.validation).toEqual([])
    expect(res.liquidLimitPct).toBe(36)
    expect(res.plasticLimitPct).toBe(18)
    expect(res.plasticityIndexPct).toBe(18)
    expect(res.rSquared).toBe(1)
    expect(res.uscsPlasticityClass).toBe('CL')
    expect(res.flowCurve).toHaveLength(4)
  })

  it('distinguishes CH, MH, ML, CL-ML and NP', () => {
    const ch = runLabCalculation('ATTERBERG_LIMITS', 'BS 1377-2', {
      nonPlastic: false,
      llTrials: [
        { containerId: '1', blows: 15, containerMassG: 0, wetSoilPlusContainerG: 164.437, drySoilPlusContainerG: 100 },
        { containerId: '2', blows: 25, containerMassG: 0, wetSoilPlusContainerG: 160, drySoilPlusContainerG: 100 },
        { containerId: '3', blows: 35, containerMassG: 0, wetSoilPlusContainerG: 157.077, drySoilPlusContainerG: 100 }
      ],
      plTrials: [{ containerId: 'P', containerMassG: 0, wetSoilPlusContainerG: 125, drySoilPlusContainerG: 100 }]
    })
    expect((ch.results as AtterbergResult).uscsPlasticityClass).toBe('CH') // LL=60, PI=35 >= 29.2

    const mh = runLabCalculation('ATTERBERG_LIMITS', 'BS 1377-2', {
      nonPlastic: false,
      llTrials: [
        { containerId: '1', blows: 15, containerMassG: 0, wetSoilPlusContainerG: 164.437, drySoilPlusContainerG: 100 },
        { containerId: '2', blows: 25, containerMassG: 0, wetSoilPlusContainerG: 160, drySoilPlusContainerG: 100 },
        { containerId: '3', blows: 35, containerMassG: 0, wetSoilPlusContainerG: 157.077, drySoilPlusContainerG: 100 }
      ],
      plTrials: [{ containerId: 'P', containerMassG: 0, wetSoilPlusContainerG: 140, drySoilPlusContainerG: 100 }]
    })
    expect((mh.results as AtterbergResult).uscsPlasticityClass).toBe('MH') // LL=60, PI=20 < 29.2

    const np = runLabCalculation('ATTERBERG_LIMITS', 'BS 1377-2', {
      nonPlastic: true,
      llTrials: [],
      plTrials: []
    })
    expect((np.results as AtterbergResult).uscsPlasticityClass).toBe('NP')
    expect(np.validation).toEqual([])
  })

  it('warns when blow counts do not bracket 25 or R^2 is low, and errors when < 3 LL trials', () => {
    const out = runLabCalculation('ATTERBERG_LIMITS', 'ASTM D4318', {
      nonPlastic: false,
      llTrials: [
        { containerId: '1', blows: 12, containerMassG: 0, wetSoilPlusContainerG: 140, drySoilPlusContainerG: 100 },
        { containerId: '2', blows: 16, containerMassG: 0, wetSoilPlusContainerG: 132, drySoilPlusContainerG: 100 },
        { containerId: '3', blows: 20, containerMassG: 0, wetSoilPlusContainerG: 139, drySoilPlusContainerG: 100 }
      ],
      plTrials: [{ containerId: 'P', containerMassG: 0, wetSoilPlusContainerG: 120, drySoilPlusContainerG: 100 }]
    })
    expect(out.validation.some((v) => v.severity === 'warning' && v.message.includes('bracket'))).toBe(true)
    expect(out.validation.some((v) => v.severity === 'warning' && v.message.includes('R²'))).toBe(true)

    const few = runLabCalculation('ATTERBERG_LIMITS', 'BS 1377-2', {
      nonPlastic: false,
      llTrials: [{ containerId: '1', blows: 20, containerMassG: 0, wetSoilPlusContainerG: 130, drySoilPlusContainerG: 100 }],
      plTrials: []
    })
    expect(few.validation.filter((v) => v.severity === 'error')).toHaveLength(2)
  })
})

describe('CBR calculation', () => {
  it('calculates BS 1377-4 CBR values in kN', () => {
    const out = runLabCalculation('CBR', 'BS 1377-4', {
      specimenId: 'S1',
      loadUnit: 'kN',
      soaked: true,
      soakingHours: 96,
      swellPct: 0.2,
      applyConcavityCorrection: false,
      zeroOffsetMm: 0,
      readings: [
        { penetrationMm: 0, load: 0 },
        { penetrationMm: 1.25, load: 1.65 },
        { penetrationMm: 2.5, load: 3.3 },
        { penetrationMm: 5.0, load: 4.0 },
        { penetrationMm: 7.5, load: 4.8 }
      ]
    })
    const res = out.results as CbrResult
    expect(out.validation).toEqual([])
    expect(res.standardRef25Kn).toBe(13.2)
    expect(res.standardRef50Kn).toBe(20.0)
    expect(res.cbr25Pct).toBe(25)
    expect(res.cbr50Pct).toBe(20)
    expect(res.reportedCbrPct).toBe(25)
    expect(res.governingPenetrationMm).toBe(2.5)
  })

  it('converts Newtons, applies concavity offset, and warns when 5.0 mm governs under ASTM D1883', () => {
    const out = runLabCalculation('CBR', 'ASTM D1883', {
      specimenId: 'S2',
      loadUnit: 'N',
      soaked: false,
      soakingHours: null,
      swellPct: null,
      applyConcavityCorrection: true,
      zeroOffsetMm: 0.5,
      readings: [
        { penetrationMm: 0.5, load: 0 }, // corrected 0.0
        { penetrationMm: 3.0, load: 667 }, // corrected 2.5 -> 0.667 kN -> 5.0%
        { penetrationMm: 5.5, load: 2002 } // corrected 5.0 -> 2.002 kN -> 10.0%
      ]
    })
    const res = out.results as CbrResult
    expect(res.standardRef25Kn).toBe(13.34)
    expect(res.standardRef50Kn).toBe(20.02)
    expect(res.cbr25Pct).toBe(5)
    expect(res.cbr50Pct).toBe(10)
    expect(res.reportedCbrPct).toBe(10)
    expect(res.governingPenetrationMm).toBe(5.0)
    expect(out.validation.some((v) => v.severity === 'warning' && v.message.includes('5.0 mm'))).toBe(true)
  })

  it('errors when readings do not bracket 2.5 mm or 5.0 mm', () => {
    const out = runLabCalculation('CBR', 'BS 1377-4', {
      specimenId: 'S3',
      loadUnit: 'kN',
      soaked: true,
      soakingHours: 96,
      swellPct: 0,
      applyConcavityCorrection: false,
      zeroOffsetMm: 0,
      readings: [
        { penetrationMm: 0, load: 0 },
        { penetrationMm: 4.0, load: 3.0 }
      ]
    })
    expect(out.validation.some((v) => v.severity === 'error' && v.message.includes('5.0 mm'))).toBe(true)
    expect((out.results as CbrResult).reportedCbrPct).toBeNull()
  })
})

describe('concrete cube crushing calculation', () => {
  it('computes age, loaded area, compressive strength, density and target pass/fail', () => {
    const out = runLabCalculation('CUBE_CRUSHING', 'BS EN 12390-3', {
      concreteGrade: 'C30/37',
      targetStrengthMpa: 30,
      castingDate: '2026-01-01',
      testingDate: '2026-01-29',
      curingCondition: 'Water tank 20±2 °C',
      specimens: [
        { cubeId: 'A1', lengthMm: 150, widthMm: 150, heightMm: 150, massG: 8100, failureLoadKn: 675, failureMode: 'Satisfactory' },
        { cubeId: 'A2', lengthMm: 150, widthMm: 150, heightMm: 150, massG: 8150, failureLoadKn: 720, failureMode: 'Satisfactory' }
      ]
    })
    const res = out.results as CubeCrushingResult
    expect(out.validation).toEqual([])
    expect(res.ageDays).toBe(28)
    expect(res.specimens[0].loadedAreaMm2).toBe(22500)
    expect(res.specimens[0].compressiveStrengthMpa).toBe(30)
    expect(res.specimens[0].densityKgM3).toBe(2400)
    expect(res.specimens[1].compressiveStrengthMpa).toBe(32)
    expect(res.averageStrengthMpa).toBe(31)
    expect(res.meetsTarget).toBe(true)
  })

  it('warns when specimen spread exceeds 15% and errors if testing date precedes casting date', () => {
    const spreadOut = runLabCalculation('CUBE_CRUSHING', 'BS 1881-116', {
      concreteGrade: 'C25',
      targetStrengthMpa: 30,
      castingDate: '2026-01-01',
      testingDate: '2026-01-08',
      curingCondition: 'Water',
      specimens: [
        { cubeId: 'C1', lengthMm: 150, widthMm: 150, heightMm: 150, massG: null, failureLoadKn: 450, failureMode: 'Satisfactory' }, // 20 MPa
        { cubeId: 'C2', lengthMm: 150, widthMm: 150, heightMm: 150, massG: null, failureLoadKn: 675, failureMode: 'Satisfactory' } // 30 MPa
      ]
    })
    const res = spreadOut.results as CubeCrushingResult
    expect(res.ageDays).toBe(7)
    expect(res.meetsTarget).toBe(false)
    expect(spreadOut.validation.some((v) => v.severity === 'warning' && v.message.includes('15%'))).toBe(true)

    const badDate = runLabCalculation('CUBE_CRUSHING', 'BS EN 12390-3', {
      concreteGrade: 'C25',
      targetStrengthMpa: null,
      castingDate: '2026-02-10',
      testingDate: '2026-02-05',
      curingCondition: 'Water',
      specimens: [{ cubeId: 'C1', lengthMm: 150, widthMm: 150, heightMm: 150, massG: null, failureLoadKn: 500, failureMode: 'Satisfactory' }]
    })
    expect(badDate.validation.some((v) => v.severity === 'error')).toBe(true)
    expect((badDate.results as CubeCrushingResult).averageStrengthMpa).toBeNull()
  })
})

describe('Proctor compaction calculation', () => {
  it('fits quadratic compaction curve and computes OMC, MDD and ZAV', () => {
    const out = runLabCalculation('PROCTOR', 'ASTM D698', {
      compactionEffort: 'STANDARD',
      mouldVolumeCm3: 1000,
      mouldMassG: 4000,
      specificGravityGs: 2.7,
      points: [
        { pointId: 'P1', wetSoilPlusMouldG: 5914, moistureMode: 'DIRECT', directMoisturePct: 10, containerMassG: null, wetSoilPlusContainerG: null, drySoilPlusContainerG: null },
        { pointId: 'P2', wetSoilPlusMouldG: 6083.2, moistureMode: 'DIRECT', directMoisturePct: 12, containerMassG: null, wetSoilPlusContainerG: null, drySoilPlusContainerG: null },
        { pointId: 'P3', wetSoilPlusMouldG: 6166, moistureMode: 'DIRECT', directMoisturePct: 14, containerMassG: null, wetSoilPlusContainerG: null, drySoilPlusContainerG: null },
        { pointId: 'P4', wetSoilPlusMouldG: 6157.6, moistureMode: 'DIRECT', directMoisturePct: 16, containerMassG: null, wetSoilPlusContainerG: null, drySoilPlusContainerG: null },
        { pointId: 'P5', wetSoilPlusMouldG: 6053.2, moistureMode: 'DIRECT', directMoisturePct: 18, containerMassG: null, wetSoilPlusContainerG: null, drySoilPlusContainerG: null }
      ]
    })
    const res = out.results as ProctorResult
    expect(out.validation).toEqual([])
    expect(res.methodUsed).toBe('QUADRATIC_FIT')
    expect(res.omcPct).toBe(14)
    expect(res.mddMgM3).toBe(1.9)
    expect(res.points[2].zavDryDensityMgM3).toBe(1.959)
    expect(res.fittedCurve.length).toBeGreaterThan(5)
  })

  it('falls back to peak measured point with warning instead of extrapolating non-concave data', () => {
    const out = runLabCalculation('PROCTOR', 'BS 1377-4', {
      compactionEffort: 'MODIFIED',
      mouldVolumeCm3: 1000,
      mouldMassG: 4000,
      specificGravityGs: null,
      points: [
        { pointId: '1', wetSoilPlusMouldG: 5760, moistureMode: 'DIRECT', directMoisturePct: 8, containerMassG: null, wetSoilPlusContainerG: null, drySoilPlusContainerG: null },
        { pointId: '2', wetSoilPlusMouldG: 5940, moistureMode: 'DIRECT', directMoisturePct: 10, containerMassG: null, wetSoilPlusContainerG: null, drySoilPlusContainerG: null },
        { pointId: '3', wetSoilPlusMouldG: 6160, moistureMode: 'DIRECT', directMoisturePct: 12, containerMassG: null, wetSoilPlusContainerG: null, drySoilPlusContainerG: null }
      ]
    })
    const res = out.results as ProctorResult
    expect(res.methodUsed).toBe('PEAK_MEASURED')
    expect(res.omcPct).toBe(12)
    expect(res.mddMgM3).toBe(1.929)
    expect(out.validation.some((v) => v.severity === 'warning')).toBe(true)
  })
})

describe('Specific gravity calculation', () => {
  it('computes pycnometer Gs and averages trials', () => {
    const out = runLabCalculation('SPECIFIC_GRAVITY', 'ASTM D854', {
      trials: [
        { pycnometerId: 'P1', m1PycnometerEmptyG: 50, m2PycnometerDrySoilG: 100, m3PycnometerSoilWaterG: 181.48, m4PycnometerWaterG: 150, testTemperatureC: 20 }
      ]
    })
    const res = out.results as SpecificGravityResult
    expect(out.validation).toEqual([])
    expect(res.trials[0].drySoilMassG).toBe(50)
    expect(res.trials[0].displacedWaterMassG).toBe(18.52)
    expect(res.averageGs).toBe(2.7)
  })

  it('rejects impossible pycnometer masses and warns outside typical mineral soil range', () => {
    const bad = runLabCalculation('SPECIFIC_GRAVITY', 'BS 1377-2', {
      trials: [{ pycnometerId: 'Bad', m1PycnometerEmptyG: 60, m2PycnometerDrySoilG: 50, m3PycnometerSoilWaterG: 180, m4PycnometerWaterG: 150, testTemperatureC: null }]
    })
    expect(bad.validation.some((v) => v.severity === 'error')).toBe(true)
    expect((bad.results as SpecificGravityResult).averageGs).toBeNull()

    const unusual = runLabCalculation('SPECIFIC_GRAVITY', 'BS 1377-2', {
      trials: [{ pycnometerId: 'Org', m1PycnometerEmptyG: 50, m2PycnometerDrySoilG: 100, m3PycnometerSoilWaterG: 175, m4PycnometerWaterG: 150, testTemperatureC: null }]
    })
    expect((unusual.results as SpecificGravityResult).averageGs).toBe(2)
    expect(unusual.validation[0].severity).toBe('warning')
  })
})

describe('UCS calculation', () => {
  it('computes corrected area, peak unconfined compressive strength qu and cu = qu/2', () => {
    const out = runLabCalculation('UCS', 'ASTM D2166', {
      specimenId: 'U1',
      diameterMm: 38,
      heightMm: 76,
      loadUnit: 'N',
      bulkDensityMgM3: 1.95,
      moistureContentPct: 18,
      readings: [
        { deformationMm: 0, load: 0 },
        { deformationMm: 3.8, load: 238.761 }, // strain 5%, corrected area 1193.805 mm² -> 200.0 kPa
        { deformationMm: 6.0, load: 210 }
      ]
    })
    const res = out.results as UcsResult
    expect(out.validation).toEqual([])
    expect(res.hToDRatio).toBe(2)
    expect(res.peakStrengthKpa).toBe(200)
    expect(res.undrainedShearStrengthKpa).toBe(100)
    expect(res.strainAtFailurePct).toBe(5)
  })

  it('warns on non-standard H/D ratio and errors on deformation >= height', () => {
    const out = runLabCalculation('UCS', 'BS 1377-7', {
      specimenId: 'U2',
      diameterMm: 50,
      heightMm: 75, // H/D = 1.5 < 2.0
      loadUnit: 'kN',
      bulkDensityMgM3: null,
      moistureContentPct: null,
      readings: [
        { deformationMm: 0, load: 0 },
        { deformationMm: 75, load: 1 }
      ]
    })
    expect(out.validation.some((v) => v.severity === 'warning' && v.message.includes('H/D'))).toBe(true)
    expect(out.validation.some((v) => v.severity === 'error')).toBe(true)
    expect((out.results as UcsResult).peakStrengthKpa).toBeNull()
  })
})
