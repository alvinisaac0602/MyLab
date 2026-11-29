import { z } from 'zod'

const nonNeg = z.number().finite().min(0, 'Value cannot be negative')
const pos = z.number().finite().positive('Value must be greater than zero')

export const aggregateSieveInputSchema = z.object({
  sampleDescription: z.string().trim().max(300).default(''),
  source: z.string().trim().max(120).optional().default(''),
  specTitle: z.string().trim().max(120).optional().default(''),
  totalDryMassG: pos,
  dryMassAfterWashingG: nonNeg.nullable().optional().default(null),
  panMassG: nonNeg,
  washingUsed: z.boolean().default(false),
  sieves: z
    .array(
      z.object({
        sieveSizeMm: pos,
        massRetainedG: nonNeg,
        lowerLimitPct: z.number().finite().min(0).max(100).nullable().optional().default(null),
        upperLimitPct: z.number().finite().min(0).max(100).nullable().optional().default(null)
      })
    )
    .min(1, 'At least one sieve is required')
    .max(40)
})

export const fineAggSgInputSchema = z.object({
  sampleDescription: z.string().trim().max(300).default(''),
  trials: z
    .array(
      z.object({
        trialId: z.string().trim().max(40).default(''),
        ovenDryMassAG: pos.max(20_000),
        ssdMassBG: pos.max(20_000),
        pycnometerWaterMassCG: pos.max(20_000),
        pycnometerSampleWaterMassDG: pos.max(25_000),
        waterTempC: z.number().finite().min(0).max(50).nullable().optional().default(null)
      })
    )
    .min(1, 'At least one specific gravity trial is required')
    .max(10)
})

export const coarseAggSgInputSchema = z.object({
  sampleDescription: z.string().trim().max(300).default(''),
  method: z.enum(['WIRE_BASKET', 'VESSEL']).optional().default('WIRE_BASKET'),
  source: z.string().trim().max(150).optional().default(''),
  materialDescription: z.string().trim().max(200).optional().default(''),
  trials: z
    .array(
      z.object({
        trialId: z.string().trim().max(40).default(''),
        ovenDryMassInAirAG: pos.max(50_000),
        ssdMassInAirBG: pos.max(50_000),
        apparentMassInWaterCG: z.number().finite().min(0).max(50_000),
        basketSampleInWaterBG: nonNeg.max(50_000).nullable().optional().default(null),
        emptyBasketInWaterCG: nonNeg.max(50_000).nullable().optional().default(null),
        waterTempC: z.number().finite().min(0).max(50).nullable().optional().default(null)
      })
    )
    .min(1, 'At least one specific gravity trial is required')
    .max(10)
})

export const siltClayInputSchema = z.object({
  washingMethod: z.string().trim().min(1, 'Washing method is required').max(150),
  observations: z.string().trim().max(1000).default(''),
  trials: z
    .array(
      z.object({
        trialId: z.string().trim().max(40).default(''),
        initialDryMassG: pos.max(50_000),
        finalDryMassG: nonNeg.max(50_000)
      })
    )
    .min(1, 'At least one washing trial is required')
    .max(10)
})

export const sandBulkingInputSchema = z.object({
  moistureCondition: z.string().trim().max(150).default('Field moisture condition'),
  observations: z.string().trim().max(1000).default(''),
  trials: z
    .array(
      z.object({
        trialId: z.string().trim().max(40).default(''),
        initialWetVolumeMl: pos.max(10_000),
        saturatedVolumeMl: pos.max(10_000)
      })
    )
    .min(1, 'At least one bulking trial is required')
    .max(10)
})

export const organicImpuritiesInputSchema = z.object({
  preparationMethod: z.string().trim().min(2, 'Sample preparation details are required').max(300),
  colourObserved: z.enum([
    'PLATE_1',
    'PLATE_2',
    'PLATE_3',
    'PLATE_4',
    'PLATE_5',
    'LIGHTER_THAN_STANDARD',
    'EQUAL_TO_STANDARD',
    'DARKER_THAN_STANDARD'
  ]),
  standardReference: z.string().trim().min(2, 'Colour standard reference is required').max(150),
  observations: z.string().trim().max(1000).default(''),
  conclusion: z.enum(['SATISFACTORY', 'REQUIRES_FURTHER_TESTING', 'UNSATISFACTORY'])
})

const acvAivTrialSchema = z.object({
  trialId: z.string().trim().max(40).default(''),
  aggregateFraction: z.string().trim().min(1, 'Aggregate fraction is required').max(60),
  testSieveMm: pos.max(50),
  initialMassG: pos.max(20_000),
  massAfterCrushingG: pos.max(20_000).nullable().optional().default(null),
  retainedMassG: nonNeg.max(20_000).nullable().optional().default(null),
  passingMassG: nonNeg.max(20_000),
  appliedLoadKn: pos.max(1000).nullable().optional().default(null),
  blows: z.number().int().min(1).max(100).nullable().optional().default(null)
})

export const acvInputSchema = z.object({
  sampleDescription: z.string().trim().max(150).optional().default(''),
  source: z.string().trim().max(150).optional().default(''),
  observations: z.string().trim().max(1000).default(''),
  trials: z.array(acvAivTrialSchema).min(1, 'At least one ACV test specimen is required').max(10)
})

export const aivInputSchema = z.object({
  sampleDescription: z.string().trim().max(150).optional().default(''),
  source: z.string().trim().max(150).optional().default(''),
  observations: z.string().trim().max(1000).default(''),
  trials: z.array(acvAivTrialSchema).min(1, 'At least one AIV test specimen is required').max(10)
})

const shapeFractionSchema = z.object({
  fractionLabel: z.string().trim().min(1).max(60),
  sieveRangeMm: z.string().trim().max(60).default(''),
  fractionMassG: pos.max(50_000),
  gaugeMassG: nonNeg.max(50_000)
})

export const flakinessInputSchema = z.object({
  observations: z.string().trim().max(1000).default(''),
  fractions: z.array(shapeFractionSchema).min(1, 'At least one aggregate fraction is required').max(20)
})

export const elongationInputSchema = z.object({
  observations: z.string().trim().max(1000).default(''),
  fractions: z.array(shapeFractionSchema).min(1, 'At least one aggregate fraction is required').max(20)
})

export const laAbrasionInputSchema = z.object({
  grading: z.enum(['A', 'B', 'C', 'D', '1', '2', '3']),
  revolutions: z.number().int().min(1).max(5000),
  steelBallCount: z.number().int().min(0).max(50),
  abrasiveChargeMassG: pos.max(20_000).nullable().optional().default(null),
  initialMassG: pos.max(50_000),
  finalRetainedMassG: nonNeg.max(50_000),
  testSieveMm: pos.max(10).default(1.7),
  observations: z.string().trim().max(1000).default('')
})

const bulkDensityTrialSchema = z.object({
  trialId: z.string().trim().max(40).default(''),
  measureMassG: nonNeg.max(50_000),
  measurePlusAggMassG: pos.max(200_000),
  measureVolumeL: pos.max(100),
  volumeCm3: pos.max(100_000).nullable().optional().default(null),
  aggregateSg: z.number().finite().min(1.5).max(4.0).nullable().optional().default(null)
})

export const bulkDensityVoidsInputSchema = z.object({
  compactionMethod: z.enum(['LOOSE', 'COMPACTED']),
  sampleSource: z.string().trim().max(150).optional().default(''),
  sampleDescription: z.string().trim().max(150).optional().default(''),
  observations: z.string().trim().max(1000).default(''),
  trials: z.array(bulkDensityTrialSchema).min(1, 'At least one bulk density trial is required').max(10),
  looseTrials: z.array(bulkDensityTrialSchema).max(10).optional()
})
