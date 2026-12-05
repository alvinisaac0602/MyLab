import { describe, expect, it } from 'vitest'
import { CALCULATION_ENGINE_VERSION, runLabCalculation } from '../src/main/engineering/lab'
import { sieveInputSchema } from '../src/shared/schemas-lab'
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

  it('matches HEL/TF/1-A BS EN ISO 17892-4 washed sieve sheet calculations', () => {
    const out = runLabCalculation('SIEVE_ANALYSIS', 'BS EN ISO 17892-4', {
      totalDryMassG: 2544.39,
      dryMassAfterWashingG: 1607.7,
      panMassG: 2.9,
      washingUsed: true,
      sieves: [
        { sieveSizeMm: 75.0, massRetainedG: 0 },
        { sieveSizeMm: 63.0, massRetainedG: 0 },
        { sieveSizeMm: 50.0, massRetainedG: 0 },
        { sieveSizeMm: 37.5, massRetainedG: 0 },
        { sieveSizeMm: 28.0, massRetainedG: 0 },
        { sieveSizeMm: 19.0, massRetainedG: 0 },
        { sieveSizeMm: 9.5, massRetainedG: 263.0 },
        { sieveSizeMm: 6.3, massRetainedG: 278.2 },
        { sieveSizeMm: 4.75, massRetainedG: 178.7 },
        { sieveSizeMm: 2.0, massRetainedG: 341.8 },
        { sieveSizeMm: 1.18, massRetainedG: 117.9 },
        { sieveSizeMm: 0.6, massRetainedG: 120.2 },
        { sieveSizeMm: 0.425, massRetainedG: 61.2 },
        { sieveSizeMm: 0.3, massRetainedG: 43.3 },
        { sieveSizeMm: 0.15, massRetainedG: 123.9 },
        { sieveSizeMm: 0.075, massRetainedG: 76.6 }
      ]
    })
    const res = out.results as SieveResult
    expect(out.validation).toEqual([])
    expect(res.washLossG).toBe(936.69)
    expect(res.sumMassG).toBe(1607.7)
    expect(res.massLossPct).toBe(0)
    expect(res.gradingErrorPass).toBe(true)
    expect(res.gravelPct).toBe(41.7)
    expect(res.sandPct).toBe(21.3)
    expect(res.finesPct).toBe(36.9)
    expect(res.gradingModulus).toBe(1.583)
    expect(res.finenessModulus).toBe(4.31)
  })

  it('derives initial dry mass from pre-soaking wet soil mass and two moisture tins (KSBP sheet)', () => {
    const payload = {
      totalDryMassG: 0,
      dryMassAfterWashingG: 1400,
      panMassG: 0,
      washingUsed: true,
      wetSoilBeforeSoakingLabel: 'KSBP',
      wetSoilBeforeSoakingMassG: 2214.61,
      preSoakMoistureTrials: [
        { containerId: 'Tin 1', containerMassG: 13.7, wetSoilPlusContainerG: 143.3, drySoilPlusContainerG: 128 },
        { containerId: 'Tin 2', containerMassG: 13.6, wetSoilPlusContainerG: 177.7, drySoilPlusContainerG: 157.7 }
      ],
      sieves: [{ sieveSizeMm: 2.0, massRetainedG: 1400 }]
    }
    expect(() => sieveInputSchema.parse(payload)).not.toThrow()
    const out = runLabCalculation('SIEVE_ANALYSIS', 'BS EN ISO 17892-4', payload)
    const res = out.results as SieveResult
    expect(out.validation).toEqual([])
    expect(res.wetSoilBeforeSoakingLabel).toBe('KSBP')
    expect(res.wetSoilBeforeSoakingMassG).toBe(2214.61)
    expect(res.preSoakMoistureTrials?.[0].moisturePct).toBe(13.4)
    expect(res.preSoakMoistureTrials?.[1].moisturePct).toBe(13.9)
    expect(res.averagePreSoakMoisturePct).toBe(13.6)
    expect(res.initialDryMassBeforeSoakingG).toBe(1948.92)
    expect(res.totalDryMassG).toBe(1948.92)
  })

  it('matches HEL/26/02/050 full washed PSD when driven from pre-soaking wet mass and moisture tins', () => {
    const out = runLabCalculation('SIEVE_ANALYSIS', 'BS EN ISO 17892-4', {
      totalDryMassG: 0,
      dryMassAfterWashingG: 1607.7,
      panMassG: 2.9,
      washingUsed: true,
      wetSoilBeforeSoakingMassG: 2835.9,
      preSoakMoistureTrials: [
        { containerId: 'Tin 1', containerMassG: 36.9, wetSoilPlusContainerG: 223.9, drySoilPlusContainerG: 204.2 },
        { containerId: 'Tin 2', containerMassG: 36.6, wetSoilPlusContainerG: 216.2, drySoilPlusContainerG: 198.2 }
      ],
      sieves: [
        { sieveSizeMm: 75.0, massRetainedG: 0 },
        { sieveSizeMm: 63.0, massRetainedG: 0 },
        { sieveSizeMm: 50.0, massRetainedG: 0 },
        { sieveSizeMm: 37.5, massRetainedG: 0 },
        { sieveSizeMm: 28.0, massRetainedG: 0 },
        { sieveSizeMm: 19.0, massRetainedG: 0 },
        { sieveSizeMm: 9.5, massRetainedG: 263.0 },
        { sieveSizeMm: 6.3, massRetainedG: 278.2 },
        { sieveSizeMm: 4.75, massRetainedG: 178.7 },
        { sieveSizeMm: 2.0, massRetainedG: 341.8 },
        { sieveSizeMm: 1.18, massRetainedG: 117.9 },
        { sieveSizeMm: 0.6, massRetainedG: 120.2 },
        { sieveSizeMm: 0.425, massRetainedG: 61.2 },
        { sieveSizeMm: 0.3, massRetainedG: 43.3 },
        { sieveSizeMm: 0.15, massRetainedG: 123.9 },
        { sieveSizeMm: 0.075, massRetainedG: 76.6 }
      ]
    })
    const res = out.results as SieveResult
    expect(out.validation).toEqual([])
    expect(res.averagePreSoakMoisturePct).toBe(11.5)
    expect(res.initialDryMassBeforeSoakingG).toBe(2544.39)
    expect(res.washLossG).toBe(936.69)
    expect(res.gravelPct).toBe(41.7)
    expect(res.sandPct).toBe(21.3)
    expect(res.finesPct).toBe(36.9)
    expect(res.gradingModulus).toBe(1.583)
  })

  it('flags invalid pre-soak moisture tin masses without crashing', () => {
    const out = runLabCalculation('SIEVE_ANALYSIS', 'BS EN ISO 17892-4', {
      totalDryMassG: 500,
      panMassG: 0,
      washingUsed: false,
      wetSoilBeforeSoakingMassG: 600,
      preSoakMoistureTrials: [
        { containerId: 'Tin 1', containerMassG: 20, wetSoilPlusContainerG: 25, drySoilPlusContainerG: 18 }
      ],
      sieves: [{ sieveSizeMm: 2.0, massRetainedG: 500 }]
    })
    expect(
      out.validation.some((v) => v.severity === 'error' && v.field?.includes('preSoakMoistureTrials'))
    ).toBe(true)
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

  it('matches HEL/TF/1-B BS EN ISO 17892-12 cone penetrometer and linear shrinkage calculations', () => {
    const out = runLabCalculation('ATTERBERG_LIMITS', 'BS EN ISO 17892-12', {
      method: 'CONE_PENETROMETER',
      nonPlastic: false,
      llTrials: [],
      plTrials: [
        { containerId: '008', containerMassG: 22.14, wetSoilPlusContainerG: 44.73, drySoilPlusContainerG: 39.67 },
        { containerId: 'OQ', containerMassG: 23.49, wetSoilPlusContainerG: 44.65, drySoilPlusContainerG: 39.95 }
      ],
      conePoints: [
        {
          readings: [
            { initialDialMm: 0, finalDialMm: 15.25, containerId: '11', containerMassG: 4.16, wetSoilPlusContainerG: 14.9, drySoilPlusContainerG: 11.5 },
            { initialDialMm: 0, finalDialMm: 15.56, containerId: 'V', containerMassG: 4.16, wetSoilPlusContainerG: 15.49, drySoilPlusContainerG: 11.9 }
          ]
        },
        {
          readings: [
            { initialDialMm: 0, finalDialMm: 17.0, containerId: '2', containerMassG: 4.16, wetSoilPlusContainerG: 12.85, drySoilPlusContainerG: 9.96 },
            { initialDialMm: 0, finalDialMm: 17.05, containerId: 'S', containerMassG: 4.19, wetSoilPlusContainerG: 14.52, drySoilPlusContainerG: 11.08 }
          ]
        },
        {
          readings: [
            { initialDialMm: 0, finalDialMm: 21.02, containerId: 'J', containerMassG: 4.17, wetSoilPlusContainerG: 16.98, drySoilPlusContainerG: 12.31 },
            { initialDialMm: 0, finalDialMm: 21.21, containerId: 'W', containerMassG: 4.14, wetSoilPlusContainerG: 17.03, drySoilPlusContainerG: 12.31 }
          ]
        },
        {
          readings: [
            { initialDialMm: 0, finalDialMm: 21.31, containerId: 'N.S', containerMassG: 4.19, wetSoilPlusContainerG: 17.28, drySoilPlusContainerG: 12.37 },
            { initialDialMm: 0, finalDialMm: 21.38, containerId: 'ZM', containerMassG: 4.17, wetSoilPlusContainerG: 17.83, drySoilPlusContainerG: 12.71 }
          ]
        }
      ],
      pctPassing425Um: 46.5,
      mouldNo: '007',
      initialLengthMm: 140.0,
      finalLengthMm: 126.5
    })
    const res = out.results as AtterbergResult
    expect(out.validation).toEqual([])
    expect(res.method).toBe('CONE_PENETROMETER')
    expect(res.plasticLimitPct).toBe(28.7)
    expect(res.liquidLimitPct).toBe(56.2)
    expect(res.plasticityIndexPct).toBe(27.5)
    expect(res.coneSlope).toBeCloseTo(0.4608, 2)
    expect(res.coneIntercept).toBeCloseTo(-5.9035, 1)
    expect(res.linearShrinkagePct).toBe(9.6)
    expect(res.plasticModulus).toBe(1279)
    expect(res.shrinkageProduct).toBe(446)
    expect(res.uscsPlasticityClass).toBe('CH')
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

  it('matches HEL/TF/1-D BS 1377-2:2022 3-point CBR density, swell, and CBR calculations', () => {
    const out = runLabCalculation('CBR', 'BS 1377-2', {
      mode: 'THREE_POINT',
      specimenId: 'CBR-3PT',
      loadUnit: 'kN',
      soaked: true,
      soakingHours: 96,
      soakingDays: 4,
      swellPct: null,
      applyConcavityCorrection: false,
      zeroOffsetMm: 0,
      readings: [],
      provingRingLabel: '30 KN',
      provingRingFactor: 0.1,
      standardLoad25Kn: 13.24,
      standardLoad50Kn: 19.96,
      mddKgM3: 1787,
      omcPct: 17.7,
      soilBatchMassG: 18000,
      airDryMoistureTrials: [
        { containerId: 'BN', containerMassG: 43.2, wetSoilPlusContainerG: 338.5, drySoilPlusContainerG: 335.3 },
        { containerId: 'C17', containerMassG: 46.8, wetSoilPlusContainerG: 322.5, drySoilPlusContainerG: 319.6 }
      ],
      beforeSoakingMoistureTrials: [
        { containerId: 'GAN', containerMassG: 46.4, wetSoilPlusContainerG: 422.2, drySoilPlusContainerG: 359.1 },
        { containerId: 'MO', containerMassG: 46.5, wetSoilPlusContainerG: 416.6, drySoilPlusContainerG: 354.8 }
      ],
      penetrationsMm: [0, 0.25, 0.5, 0.75, 1.0, 1.5, 2.0, 2.5, 3.0, 3.5, 4.0, 4.5, 5.0, 5.5, 6.0, 6.5, 7.0, 7.5],
      specimens: [
        {
          label: '62 Blows 4.5kg',
          mouldNo: 'O23',
          mouldPlusWetSoilG: 12735,
          mouldMassG: 6720,
          mouldVolumeCm3: 2336,
          initialSwellDialMm: 0,
          finalSwellDialMm: 1.43,
          gaugeReadings: [0, 6, 12, 20, 30, 47, 68, 93, 127, 152, 176, 193, 208, 225, 241, 255, 266, 277]
        },
        {
          label: '30 Blows 4.5kg',
          mouldNo: 'O25',
          mouldPlusWetSoilG: 12190,
          mouldMassG: 6720,
          mouldVolumeCm3: 2318,
          initialSwellDialMm: 0,
          finalSwellDialMm: 1.0,
          gaugeReadings: [0, 5, 9, 16, 40, 52, 61, 67, 77, 86, 92, 97, 102, 106, 110, 114, 121, 127]
        },
        {
          label: '62 Blows 2.5kg',
          mouldNo: 'O28',
          mouldPlusWetSoilG: 11925,
          mouldMassG: 6850,
          mouldVolumeCm3: 2336,
          initialSwellDialMm: 0,
          finalSwellDialMm: 0,
          gaugeReadings: [0, 10, 13, 17, 22, 27, 33, 35, 39, 41, 45, 49, 52, 55, 57, 60, 62, 65]
        }
      ]
    })
    const res = out.results as CbrResult
    expect(out.validation).toEqual([])
    expect(res.mode).toBe('THREE_POINT')
    expect(res.airDryMoisturePct).toBe(1.1)
    expect(res.beforeSoakingMoisturePct).toBe(20.1)
    expect(res.waterToBeAddedMl).toBe(2955)
    expect(res.specimens?.map((s) => s.bulkDensityKgM3)).toEqual([2575, 2360, 2173])
    expect(res.specimens?.map((s) => s.dryDensityKgM3)).toEqual([2144, 1965, 1809])
    expect(res.specimens?.map((s) => s.relativeCompactionPct)).toEqual([120, 110, 101])
    expect(res.specimens?.map((s) => s.swellPct)).toEqual([1.13, 0.79, 0])
    expect(res.specimens?.map((s) => s.cbr25Pct)).toEqual([70.2, 50.6, 26.4])
    expect(res.specimens?.map((s) => s.cbr50Pct)).toEqual([104.2, 51.1, 26.1])
    expect(res.specimens?.map((s) => s.reportedCbrPct)).toEqual([104.2, 51.1, 26.4])
    expect(res.threePointSummary?.mddKgM3).toBe(1787)
    expect(res.threePointSummary?.omcPct).toBe(17.7)
    expect(res.threePointSummary?.slope).toBeCloseTo(4.3, 0)
    expect(res.threePointSummary?.intercept).toBeGreaterThan(1700)
    expect(res.threePointSummary?.targets.map((t) => t.targetDryDensityKgM3)).toEqual([
      1751.26, 1697.65, 1661.91, 1608.3
    ])
    expect(res.threePointSummary?.targets.every((t) => t.extrapolated)).toBe(true)
    expect(res.threePointSummary?.targets.slice(1).every((t) => t.cbrPct === null)).toBe(true)
  })

  it('computes HEL/TF/1-E regression and bracketed compaction targets at 98/95/93/90% MDD', () => {
    const out = runLabCalculation('CBR', 'BS 1377-2', {
      mode: 'THREE_POINT',
      specimenId: 'CBR-3PT-BRACKET',
      loadUnit: 'kN',
      soaked: true,
      soakingHours: 96,
      soakingDays: 4,
      swellPct: null,
      applyConcavityCorrection: false,
      zeroOffsetMm: 0,
      readings: [],
      provingRingLabel: '30 KN',
      provingRingFactor: 0.1,
      standardLoad25Kn: 13.24,
      standardLoad50Kn: 19.96,
      mddKgM3: 1950,
      omcPct: 12.5,
      soilBatchMassG: 15000,
      airDryMoistureTrials: [
        { containerId: 'AD1', containerMassG: 40, wetSoilPlusContainerG: 244, drySoilPlusContainerG: 240 }
      ],
      beforeSoakingMoistureTrials: [
        { containerId: 'BS1', containerMassG: 40, wetSoilPlusContainerG: 265, drySoilPlusContainerG: 240 }
      ],
      penetrationsMm: [0, 2.5, 5.0],
      specimens: [
        {
          label: '62 Blows 4.5kg',
          mouldNo: 'M1',
          mouldPlusWetSoilG: 10500,
          mouldMassG: 6000,
          mouldVolumeCm3: 2000,
          initialSwellDialMm: 0,
          finalSwellDialMm: 0.5,
          gaugeReadings: [0, 66.2, 80.0]
        },
        {
          label: '30 Blows 4.5kg',
          mouldNo: 'M2',
          mouldPlusWetSoilG: 10185,
          mouldMassG: 6000,
          mouldVolumeCm3: 2000,
          initialSwellDialMm: 0,
          finalSwellDialMm: 0.3,
          gaugeReadings: [0, 42.368, 50.0]
        },
        {
          label: '62 Blows 2.5kg',
          mouldNo: 'M3',
          mouldPlusWetSoilG: 9870,
          mouldMassG: 6000,
          mouldVolumeCm3: 2000,
          initialSwellDialMm: 0,
          finalSwellDialMm: 0.1,
          gaugeReadings: [0, 18.536, 20.0]
        }
      ]
    })
    const res = out.results as CbrResult
    expect(out.validation).toEqual([])
    const summary = res.threePointSummary!
    expect(summary.mddKgM3).toBe(1950)
    expect(summary.omcPct).toBe(12.5)
    expect(summary.nmcPct).toBe(2.0)
    expect(summary.slope).toBeCloseTo(7.7784, 3)
    expect(summary.intercept).toBeCloseTo(1611.11, 1)
    expect(summary.rSquared).toBeCloseTo(1, 4)
    expect(summary.targets).toEqual([
      { pctMdd: 98, targetDryDensityKgM3: 1911, cbrPct: 38.6, cbrPiecewisePct: 38.6, extrapolated: false },
      { pctMdd: 95, targetDryDensityKgM3: 1852.5, cbrPct: 31.0, cbrPiecewisePct: 31.0, extrapolated: false },
      { pctMdd: 93, targetDryDensityKgM3: 1813.5, cbrPct: 26.0, cbrPiecewisePct: 26.0, extrapolated: false },
      { pctMdd: 90, targetDryDensityKgM3: 1755, cbrPct: 18.5, cbrPiecewisePct: 18.5, extrapolated: false }
    ])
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

  it('matches HEL/CERT/26/10-082 BS EN 12390-3:2019 cube report values', () => {
    const out = runLabCalculation('CUBE_CRUSHING', 'BS EN 12390-3', {
      certificateNo: 'HEL/CERT/26/10-082',
      sampleReceptionDate: '2026-09-22',
      sampler: 'CLIENT',
      quantityReceived: '3 CUBES',
      concreteGrade: 'C25',
      targetStrengthMpa: 25,
      castingDate: '2026-09-15',
      testingDate: '2026-10-13',
      curingCondition: 'Water tank 20±2 °C',
      specimens: [
        {
          cubeId: 'HEL/26/09/418',
          testItem: 'CONCOURSE SLAB AND BRACING BEAMS (13-18)',
          dateMade: '2026-09-15',
          dateTested: '2026-10-13',
          lengthMm: 150,
          widthMm: 150,
          heightMm: 150,
          massG: 8080,
          failureLoadKn: 600.01,
          failureMode: 'Satisfactory'
        },
        {
          cubeId: 'HEL/26/09/419',
          testItem: 'CONCOURSE SLAB AND BRACING BEAMS (13-18)',
          dateMade: '2026-09-15',
          dateTested: '2026-10-13',
          lengthMm: 150,
          widthMm: 150,
          heightMm: 150,
          massG: 8275,
          failureLoadKn: 593.3,
          failureMode: 'Satisfactory'
        },
        {
          cubeId: 'HEL/26/09/420',
          testItem: 'CONCOURSE SLAB AND BRACING BEAMS (13-18)',
          dateMade: '2026-09-15',
          dateTested: '2026-10-13',
          lengthMm: 150,
          widthMm: 150,
          heightMm: 150,
          massG: 8265,
          failureLoadKn: 606.62,
          failureMode: 'Satisfactory'
        }
      ]
    })
    expect(out.validation).toEqual([])
    const res = out.results as CubeCrushingResult
    expect(res.certificateNo).toBe('HEL/CERT/26/10-082')
    expect(res.quantityReceived).toBe('3 CUBES')
    expect(res.ageDays).toBe(28)
    expect(res.specimens.map((s) => s.ageDays)).toEqual([28, 28, 28])
    expect(res.specimens.map((s) => s.sizeLabel)).toEqual(['150x150x150', '150x150x150', '150x150x150'])
    expect(res.specimens.map((s) => s.densityKgM3)).toEqual([2394, 2452, 2449])
    expect(res.specimens.map((s) => Number(s.compressiveStrengthMpa.toFixed(1)))).toEqual([26.7, 26.4, 27.0])
    expect(res.averageDensityKgM3).toBe(2432)
    expect(res.meetsTarget).toBe(true)
    expect(res.passedCount).toBe(3)
    expect(res.failedCount).toBe(0)
    expect(res.specimens.map((s) => s.status)).toEqual(['PASS', 'PASS', 'PASS'])
  })

  it('evaluates every cube individually for PASS/FAIL including per-cube required strength overrides', () => {
    const out = runLabCalculation('CUBE_CRUSHING', 'BS EN 12390-3', {
      concreteGrade: 'C25',
      targetStrengthMpa: 25,
      castingDate: '2026-08-19',
      testingDate: '2026-08-26',
      curingCondition: 'Water tank 20±2 °C',
      specimens: [
        { cubeId: 'P1', lengthMm: 150, widthMm: 150, heightMm: 150, massG: 8000, failureLoadKn: 562.5, failureMode: 'Satisfactory' }, // exactly 25.0 MPa -> PASS
        { cubeId: 'F1', lengthMm: 150, widthMm: 150, heightMm: 150, massG: 7900, failureLoadKn: 540, failureMode: 'Satisfactory' }, // 24.0 MPa < 25 -> FAIL
        {
          cubeId: 'O1',
          lengthMm: 150,
          widthMm: 150,
          heightMm: 150,
          massG: 8200,
          failureLoadKn: 675, // 30.0 MPa, but per-cube override requires 32 MPa -> FAIL
          requiredStrengthMpa: 32,
          failureMode: 'Satisfactory'
        }
      ]
    })
    const res = out.results as CubeCrushingResult
    expect(res.averageStrengthMpa).toBe(26.33) // average > 25, yet individual cubes failed
    expect(res.specimens.map((s) => s.requiredStrengthMpa)).toEqual([25, 25, 32])
    expect(res.specimens.map((s) => s.status)).toEqual(['PASS', 'FAIL', 'FAIL'])
    expect(res.passedCount).toBe(1)
    expect(res.failedCount).toBe(2)
    expect(res.evaluatedCount).toBe(3)
    expect(res.meetsTarget).toBe(false)

    const noReq = runLabCalculation('CUBE_CRUSHING', 'BS EN 12390-3', {
      concreteGrade: 'C25',
      targetStrengthMpa: null,
      castingDate: '2026-08-19',
      testingDate: '2026-08-26',
      curingCondition: 'Water tank',
      specimens: [{ cubeId: 'N1', lengthMm: 150, widthMm: 150, heightMm: 150, massG: null, failureLoadKn: 600, failureMode: 'Satisfactory' }]
    })
    const noReqRes = noReq.results as CubeCrushingResult
    expect(noReqRes.specimens[0].requiredStrengthMpa).toBeNull()
    expect(noReqRes.specimens[0].status).toBeNull()
    expect(noReqRes.evaluatedCount).toBe(0)
    expect(noReqRes.meetsTarget).toBeNull()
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
    expect(res.methodUsed).toBe('CURVE_PEAK')
    expect(res.omcPct).toBe(14)
    expect(res.mddMgM3).toBe(1.9)
    expect(res.points[2].zavDryDensityMgM3).toBe(1.959)
    expect(res.fittedCurve.length).toBeGreaterThan(5)
    for (const pt of res.points) {
      expect(
        res.fittedCurve.some((c) => c.moisturePct === pt.moisturePct && c.fittedDryDensityMgM3 === pt.dryDensityMgM3)
      ).toBe(true)
    }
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

  it('matches HEL/TF/1-C BS 1377-2:2022 / AASHTO T 180 Proctor compaction worksheet', () => {
    const out = runLabCalculation('PROCTOR', 'BS 1377-2', {
      compactionEffort: 'MODIFIED',
      mouldVolumeCm3: 2086.8,
      mouldMassG: 5390.0,
      specificGravityGs: null,
      points: [
        {
          pointId: '1',
          waterAddedMl: 683,
          containerId: 'M',
          wetSoilPlusMouldG: 9195.0,
          moistureMode: 'OVEN_DRY',
          directMoisturePct: null,
          containerMassG: 42.9,
          wetSoilPlusContainerG: 186.5,
          drySoilPlusContainerG: 171.0
        },
        {
          pointId: '2',
          waterAddedMl: 783,
          containerId: 'C18',
          wetSoilPlusMouldG: 9640.0,
          moistureMode: 'OVEN_DRY',
          directMoisturePct: null,
          containerMassG: 43.5,
          wetSoilPlusContainerG: 278.0,
          drySoilPlusContainerG: 245.4
        },
        {
          pointId: '3',
          waterAddedMl: 883,
          containerId: 'AF',
          wetSoilPlusMouldG: 9775.0,
          moistureMode: 'OVEN_DRY',
          directMoisturePct: null,
          containerMassG: 51.3,
          wetSoilPlusContainerG: 387.0,
          drySoilPlusContainerG: 336.7
        },
        {
          pointId: '4',
          waterAddedMl: 983,
          containerId: 'TP',
          wetSoilPlusMouldG: 9735.0,
          moistureMode: 'OVEN_DRY',
          directMoisturePct: null,
          containerMassG: 46.3,
          wetSoilPlusContainerG: 472.0,
          drySoilPlusContainerG: 403.9
        },
        {
          pointId: '5',
          waterAddedMl: 1083,
          containerId: 'TLC',
          wetSoilPlusMouldG: 9560.0,
          moistureMode: 'OVEN_DRY',
          directMoisturePct: null,
          containerMassG: 47.7,
          wetSoilPlusContainerG: 584.7,
          drySoilPlusContainerG: 495.4
        }
      ]
    })
    const res = out.results as ProctorResult
    expect(out.validation).toEqual([])
    expect(res.methodUsed).toBe('CURVE_PEAK')
    expect(res.points.map((p) => p.wetDensityKgM3)).toEqual([1823, 2037, 2101, 2082, 1998])
    expect(res.points.map((p) => p.moisturePct)).toEqual([12.1, 16.1, 17.6, 19.0, 19.9])
    expect(res.points.map((p) => p.dryDensityKgM3)).toEqual([1626.6, 1753.5, 1786.5, 1749.1, 1666.0])
    expect(res.mddKgM3).toBeGreaterThanOrEqual(Math.max(...res.points.map((p) => p.dryDensityKgM3!)))
    expect(res.omcPct).toBeGreaterThan(17.0)
    expect(res.omcPct).toBeLessThan(18.5)
    for (const pt of res.points) {
      expect(
        res.fittedCurve.some((c) => c.moisturePct === pt.moisturePct && c.fittedDryDensityMgM3 === pt.dryDensityMgM3)
      ).toBe(true)
    }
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
