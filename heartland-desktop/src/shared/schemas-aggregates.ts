import { z } from 'zod'

const nonNeg = z.number().finite().min(0, 'Value cannot be negative')
const pos = z.number().finite().positive('Value must be greater than zero')

export const aggregateSieveInputSchema = z.object({
  projectName: z.string().trim().max(200).optional().default(''),
  clientName: z.string().trim().max(200).optional().default(''),
  sampleReference: z.string().trim().max(200).optional().default(''),
  samplingDate: z.string().trim().max(200).optional().default(''),
  testingDate: z.string().trim().max(200).optional().default(''),
  technicianName: z.string().trim().max(200).optional().default(''),
  preparedBy: z.string().trim().max(200).optional().default(''),
  checkedBy: z.string().trim().max(200).optional().default(''),
  approvedBy: z.string().trim().max(200).optional().default(''),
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
  projectName: z.string().trim().max(200).optional().default(''),
  clientName: z.string().trim().max(200).optional().default(''),
  sampleNo: z.string().trim().max(200).optional().default(''),
  source: z.string().trim().max(200).optional().default(''),
  materialDescription: z.string().trim().max(200).optional().default(''),
  samplingDate: z.string().trim().max(200).optional().default(''),
  testingDate: z.string().trim().max(200).optional().default(''),
  technicianName: z.string().trim().max(200).optional().default(''),
  preparedBy: z.string().trim().max(200).optional().default(''),
  checkedBy: z.string().trim().max(200).optional().default(''),
  approvedBy: z.string().trim().max(200).optional().default(''),
  trials: z
    .array(
      z.object({
        trialId: z.string().trim().max(40).default(''),
        pycnometerNo: z.string().trim().max(40).optional().default(''),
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
  projectName: z.string().trim().max(200).optional().default(''),
  clientName: z.string().trim().max(200).optional().default(''),
  sampleNo: z.string().trim().max(100).optional().default(''),
  technicianName: z.string().trim().max(100).optional().default(''),
  testedBy: z.string().trim().max(100).optional().default(''),
  checkedBy: z.string().trim().max(100).optional().default(''),
  approvedBy: z.string().trim().max(100).optional().default(''),
  trials: z
    .array(
      z.object({
        trialId: z.string().trim().max(40).default(''),
        vesselNo: z.string().trim().max(40).optional().default(''),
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

export const passing0063TrialSchema = z.object({
  trialId: z.string().trim().max(40).default(''),
  initialDryMassAG: nonNeg.max(50_000),
  dryMassAfterWashingBG: nonNeg.max(50_000)
})

export const passing0063InputSchema = z.object({
  projectName: z.string().trim().max(200).optional().default(''),
  clientName: z.string().trim().max(200).optional().default(''),
  sampleReference: z.string().trim().max(200).optional().default(''),
  samplingDate: z.string().trim().max(200).optional().default(''),
  testingDate: z.string().trim().max(200).optional().default(''),
  source: z.string().trim().max(200).optional().default(''),
  sampleDescription: z.string().trim().max(300).optional().default(''),
  technicianName: z.string().trim().max(200).optional().default(''),
  specMaxPassingPct: nonNeg.max(100).nullable().optional().default(null),
  preparedBy: z.string().trim().max(200).optional().default(''),
  checkedBy: z.string().trim().max(200).optional().default(''),
  approvedBy: z.string().trim().max(200).optional().default(''),
  observations: z.string().trim().max(1000).default(''),
  trials: z.array(passing0063TrialSchema).min(1, 'At least one trial column is required').max(10)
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

const acvAivHeaderFieldsSchema = {
  projectName: z.string().trim().max(200).optional().default(''),
  clientName: z.string().trim().max(200).optional().default(''),
  sampleReference: z.string().trim().max(120).optional().default(''),
  samplingDate: z.string().trim().max(40).optional().default(''),
  testingDate: z.string().trim().max(40).optional().default(''),
  technicianName: z.string().trim().max(100).optional().default(''),
  sampleDescription: z.string().trim().max(150).optional().default(''),
  source: z.string().trim().max(150).optional().default(''),
  specifiedLimit: z.string().trim().max(200).optional().default(''),
  preparedBy: z.string().trim().max(100).optional().default(''),
  checkedBy: z.string().trim().max(100).optional().default(''),
  approvedBy: z.string().trim().max(100).optional().default('')
}

export const acvInputSchema = z.object({
  ...acvAivHeaderFieldsSchema,
  observations: z.string().trim().max(1000).default(''),
  trials: z.array(acvAivTrialSchema).min(1, 'At least one ACV test specimen is required').max(10)
})

export const aivInputSchema = z.object({
  ...acvAivHeaderFieldsSchema,
  observations: z.string().trim().max(1000).default(''),
  trials: z.array(acvAivTrialSchema).min(1, 'At least one AIV test specimen is required').max(10)
})

const tfvTrialSchema = z.object({
  trialId: z.string().trim().max(40).default(''),
  crushingForceKn: nonNeg.max(5000),
  massAfterCrushingM1G: nonNeg.max(20_000),
  massRetainedM3G: nonNeg.max(20_000).nullable().optional().default(null),
  massPassingM2G: nonNeg.max(20_000),
  discarded: z.boolean().optional().default(false)
})

export const tfvInputSchema = z.object({
  projectName: z.string().trim().max(200).optional().default(''),
  clientName: z.string().trim().max(200).optional().default(''),
  sampleReference: z.string().trim().max(120).optional().default(''),
  samplingDate: z.string().trim().max(40).optional().default(''),
  testingDate: z.string().trim().max(40).optional().default(''),
  source: z.string().trim().max(150).optional().default(''),
  technicianName: z.string().trim().max(100).optional().default(''),
  sampleDescription: z.string().trim().max(150).optional().default(''),
  testSieveMm: pos.max(20).optional().default(2.36),
  specMinTfvKn: pos.max(1000).nullable().optional().default(110),
  specMinWetDryPct: pos.max(100).nullable().optional().default(75),
  testedBy: z.string().trim().max(100).optional().default(''),
  checkedBy: z.string().trim().max(100).optional().default(''),
  approvedBy: z.string().trim().max(100).optional().default(''),
  observations: z.string().trim().max(1000).default(''),
  dryTrials: z.array(tfvTrialSchema).min(1, 'At least one Dry TFV specimen is required').max(6),
  soakedTrials: z.array(tfvTrialSchema).max(6).optional().default([])
})

const shapeFractionSchema = z.object({
  fractionLabel: z.string().trim().min(1).max(60),
  sieveRangeMm: z.string().trim().max(60).default(''),
  passingMm: nonNeg.max(200).nullable().optional().default(null),
  retainedMm: nonNeg.max(200).nullable().optional().default(null),
  gaugeDimensionMm: nonNeg.max(200).nullable().optional().default(null),
  fractionMassG: nonNeg.max(50_000),
  gaugeMassG: nonNeg.max(50_000),
  retainedMassG: nonNeg.max(50_000).nullable().optional().default(null)
})

const shapeHeaderFieldsSchema = {
  projectName: z.string().trim().max(200).optional().default(''),
  clientName: z.string().trim().max(200).optional().default(''),
  sampleReference: z.string().trim().max(120).optional().default(''),
  samplingDate: z.string().trim().max(40).optional().default(''),
  testingDate: z.string().trim().max(40).optional().default(''),
  technicianName: z.string().trim().max(100).optional().default(''),
  sampleDescription: z.string().trim().max(200).optional().default(''),
  materialSource: z.string().trim().max(150).optional().default(''),
  totalSampleMassG: nonNeg.max(100_000).nullable().optional().default(null),
  preparedBy: z.string().trim().max(100).optional().default(''),
  checkedBy: z.string().trim().max(100).optional().default(''),
  approvedBy: z.string().trim().max(100).optional().default(''),
  companionTotalSampleMassG: nonNeg.max(100_000).nullable().optional().default(null),
  companionFractions: z.array(shapeFractionSchema).max(20).optional().default([])
}

export const flakinessInputSchema = z.object({
  ...shapeHeaderFieldsSchema,
  observations: z.string().trim().max(1000).default(''),
  fractions: z.array(shapeFractionSchema).min(1, 'At least one aggregate fraction is required').max(20)
})

export const elongationInputSchema = z.object({
  ...shapeHeaderFieldsSchema,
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

export const aggSgExportXlsxSchema = z.object({
  id: z.number().int().positive().optional(),
  projectId: z.number().int().positive().optional()
})

export const aggShapeExportXlsxSchema = z.object({
  id: z.number().int().positive().optional(),
  projectId: z.number().int().positive().optional()
})

export const aggAivExportXlsxSchema = z.object({
  id: z.number().int().positive().optional(),
  projectId: z.number().int().positive().optional()
})

export const aggTfvExportXlsxSchema = z.object({
  id: z.number().int().positive().optional(),
  projectId: z.number().int().positive().optional()
})

export const aggFaSieveExportXlsxSchema = z
  .object({
    id: z.number().int().positive().optional(),
    projectId: z.number().int().positive().optional()
  })
  .refine((d) => d.id !== undefined || d.projectId !== undefined, {
    message: 'Either id or projectId must be supplied'
  })

export const aggPassing0063ExportXlsxSchema = z
  .object({
    id: z.number().int().positive().optional(),
    projectId: z.number().int().positive().optional()
  })
  .refine((d) => d.id !== undefined || d.projectId !== undefined, {
    message: 'Either id or projectId must be supplied'
  })
