import { z } from 'zod'
import { IMPLEMENTED_LAB_TESTS, LAB_TEST_TYPES, TEST_WORKFLOW_STATUSES } from './lab'

const id = z.number().int().positive()
const dateStr = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD')
  .refine((s) => !Number.isNaN(Date.parse(s)) && new Date(s).toISOString().startsWith(s), 'Invalid date')
const nonNeg = z.number().finite().min(0, 'Value cannot be negative')
const pos = z.number().finite().positive('Value must be greater than zero')

export const moistureTrialSchema = z.object({
  containerId: z.string().trim().max(40).default(''),
  containerMassG: nonNeg,
  wetSoilPlusContainerG: nonNeg,
  drySoilPlusContainerG: nonNeg
})

export const moistureInputSchema = z.object({
  trials: z.array(moistureTrialSchema).min(1, 'At least one moisture trial is required').max(20)
})

export const sieveInputSchema = z
  .object({
    totalDryMassG: nonNeg,
    dryMassAfterWashingG: pos.nullable().optional().default(null),
    panMassG: nonNeg,
    washingUsed: z.boolean().default(false),
    sieves: z
      .array(
        z.object({
          sieveSizeMm: pos,
          massRetainedG: nonNeg
        })
      )
      .min(1, 'At least one sieve is required')
      .max(40),
    wetSoilBeforeSoakingLabel: z.string().trim().max(40).optional().default(''),
    wetSoilBeforeSoakingMassG: pos.max(100_000).nullable().optional().default(null),
    preSoakMoistureTrials: z.array(moistureTrialSchema).max(6).optional().default([])
  })
  .refine(
    (d) =>
      d.totalDryMassG > 0 ||
      (d.wetSoilBeforeSoakingMassG != null &&
        d.wetSoilBeforeSoakingMassG > 0 &&
        d.preSoakMoistureTrials.length > 0),
    {
      message: 'Provide either initial dry mass or wet soil mass with moisture trials',
      path: ['totalDryMassG']
    }
  )

export const atterbergConeReadingSchema = z.object({
  initialDialMm: nonNeg.max(60),
  finalDialMm: nonNeg.max(60),
  containerId: z.string().trim().max(40).default(''),
  containerMassG: nonNeg,
  wetSoilPlusContainerG: nonNeg,
  drySoilPlusContainerG: nonNeg
})

export const atterbergInputSchema = z
  .object({
    method: z.enum(['CONE_PENETROMETER', 'CASAGRANDE']).optional(),
    nonPlastic: z.boolean().default(false),
    llTrials: z
      .array(
        moistureTrialSchema.extend({
          blows: z.number().int().min(0, 'Blow count cannot be negative').max(200)
        })
      )
      .max(15)
      .default([]),
    plTrials: z.array(moistureTrialSchema).max(15),
    conePoints: z
      .array(
        z.object({
          readings: z.array(atterbergConeReadingSchema).min(1).max(6)
        })
      )
      .max(10)
      .optional(),
    pctPassing425Um: nonNeg.max(100).nullable().optional().default(null),
    mouldNo: z.string().trim().max(40).default(''),
    initialLengthMm: pos.max(1000).nullable().optional().default(null),
    finalLengthMm: nonNeg.max(1000).nullable().optional().default(null)
  })
  .superRefine((d, ctx) => {
    const isCone = d.method === 'CONE_PENETROMETER' || (d.method == null && (d.conePoints?.length ?? 0) > 0)
    if (d.nonPlastic || isCone) return

    const anyHasMassOrBlows = d.llTrials.some(
      (t) => t.wetSoilPlusContainerG > 0 || t.drySoilPlusContainerG > 0 || t.containerMassG > 0 || t.blows > 0
    )
    d.llTrials.forEach((t, idx) => {
      const hasMasses = t.wetSoilPlusContainerG > 0 || t.drySoilPlusContainerG > 0 || t.containerMassG > 0
      if (t.blows < 1 && (hasMasses || !anyHasMassOrBlows)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['llTrials', idx, 'blows'],
          message: 'Blow count must be at least 1'
        })
      }
    })
  })

export const cbrEffortSpecimenSchema = z.object({
  label: z.string().trim().min(1).max(60),
  mouldNo: z.string().trim().max(40).default(''),
  mouldPlusWetSoilG: nonNeg.max(50_000),
  mouldMassG: nonNeg.max(50_000),
  mouldVolumeCm3: pos.max(20_000),
  initialSwellDialMm: nonNeg.max(100),
  finalSwellDialMm: nonNeg.max(100),
  afterSoakingMoisturePct: nonNeg.max(200).nullable().optional().default(null),
  gaugeReadings: z.array(nonNeg).max(100)
})

export const cbrInputSchema = z.object({
  mode: z.enum(['THREE_POINT', 'SINGLE']).optional(),
  specimenId: z.string().trim().max(50).default('CBR-1'),
  loadUnit: z.enum(['kN', 'N']).default('kN'),
  soaked: z.boolean().default(true),
  soakingHours: nonNeg.nullable().optional().default(null),
  soakingDays: nonNeg.max(365).nullable().optional().default(null),
  swellPct: nonNeg.nullable().optional().default(null),
  applyConcavityCorrection: z.boolean().default(false),
  zeroOffsetMm: nonNeg.max(10).default(0),
  readings: z
    .array(
      z.object({
        penetrationMm: nonNeg.max(50),
        load: nonNeg
      })
    )
    .max(100)
    .default([]),
  provingRingLabel: z.string().trim().max(40).default('30 KN'),
  provingRingFactor: pos.max(100).optional(),
  standardLoad25Kn: pos.max(100).nullable().optional().default(null),
  standardLoad50Kn: pos.max(100).nullable().optional().default(null),
  mddKgM3: pos.max(5000).nullable().optional().default(null),
  omcPct: nonNeg.max(200).nullable().optional().default(null),
  soilBatchMassG: nonNeg.max(100_000).nullable().optional().default(null),
  airDryMoistureTrials: z.array(moistureTrialSchema).max(10).optional(),
  beforeSoakingMoistureTrials: z.array(moistureTrialSchema).max(10).optional(),
  penetrationsMm: z.array(nonNeg.max(50)).max(100).optional(),
  specimens: z.array(cbrEffortSpecimenSchema).max(6).optional()
})

const optDateStr = z.union([z.literal(''), dateStr]).optional().default('')

export const cubeCrushingInputSchema = z.object({
  certificateNo: z.string().trim().max(80).optional().default(''),
  sampleReceptionDate: optDateStr,
  reportIssueDate: optDateStr,
  sampler: z.string().trim().max(80).optional().default(''),
  quantityReceived: z.string().trim().max(80).optional().default(''),
  preparedBy: z.string().trim().max(100).optional().default(''),
  reviewedBy: z.string().trim().max(100).optional().default(''),
  approvedBy: z.string().trim().max(100).optional().default(''),
  concreteGrade: z.string().trim().max(40).optional().default(''),
  targetStrengthMpa: pos.max(200).nullable().optional().default(null),
  castingDate: optDateStr,
  testingDate: optDateStr,
  curingCondition: z.string().trim().max(100).default('Water tank 20±2 °C'),
  specimens: z
    .array(
      z.object({
        cubeId: z.string().trim().min(1, 'Cube ID is required').max(40),
        testItem: z.string().trim().max(150).optional().default(''),
        dateMade: optDateStr,
        dateTested: optDateStr,
        lengthMm: pos.max(1000),
        widthMm: pos.max(1000),
        heightMm: pos.max(1000),
        massG: pos.max(100_000).nullable().optional().default(null),
        failureLoadKn: pos.max(20_000),
        requiredStrengthMpa: pos.max(200).nullable().optional().default(null),
        failureMode: z.string().trim().max(80).default('Satisfactory')
      })
    )
    .min(1, 'At least one cube specimen is required')
    .max(20)
})

export const proctorInputSchema = z.object({
  compactionEffort: z.enum(['STANDARD', 'MODIFIED']).default('STANDARD'),
  mouldVolumeCm3: pos.max(20_000),
  mouldMassG: nonNeg.max(50_000),
  specificGravityGs: z.number().finite().min(1.5).max(4.0).nullable().optional().default(null),
  points: z
    .array(
      z.object({
        pointId: z.string().trim().max(40).default(''),
        waterAddedMl: nonNeg.max(50_000).nullable().optional().default(null),
        containerId: z.string().trim().max(40).optional().default(''),
        wetSoilPlusMouldG: pos.max(100_000),
        moistureMode: z.enum(['DIRECT', 'OVEN_DRY']).default('OVEN_DRY'),
        directMoisturePct: nonNeg.max(200).nullable().optional().default(null),
        containerMassG: nonNeg.max(10_000).nullable().optional().default(null),
        wetSoilPlusContainerG: nonNeg.max(50_000).nullable().optional().default(null),
        drySoilPlusContainerG: nonNeg.max(50_000).nullable().optional().default(null)
      })
    )
    .min(3, 'At least 3 compaction points are required')
    .max(15)
})

export const specificGravityInputSchema = z.object({
  trials: z
    .array(
      z.object({
        pycnometerId: z.string().trim().max(40).default(''),
        m1PycnometerEmptyG: nonNeg.max(5000),
        m2PycnometerDrySoilG: pos.max(5000),
        m3PycnometerSoilWaterG: pos.max(10_000),
        m4PycnometerWaterG: pos.max(10_000),
        testTemperatureC: z.number().finite().min(0).max(50).nullable().optional().default(null)
      })
    )
    .min(1, 'At least one pycnometer trial is required')
    .max(10)
})

export const ucsInputSchema = z.object({
  specimenId: z.string().trim().max(50).default('UCS-1'),
  diameterMm: pos.max(500),
  heightMm: pos.max(1000),
  loadUnit: z.enum(['kN', 'N']).default('kN'),
  bulkDensityMgM3: pos.max(3.5).nullable().optional().default(null),
  moistureContentPct: nonNeg.max(500).nullable().optional().default(null),
  readings: z
    .array(
      z.object({
        deformationMm: nonNeg.max(200),
        load: nonNeg
      })
    )
    .min(2, 'At least two load-deformation readings are required')
    .max(200)
})

export * from './schemas-aggregates'

export const labStandardsQuerySchema = z.object({
  testTypeCode: z.enum(LAB_TEST_TYPES).optional()
}).default({})

export const labListSchema = z.object({
  projectId: id.optional(),
  sampleId: id.optional(),
  subCategory: z.enum(['SOIL', 'CONCRETE', 'FINE_AGGREGATE', 'COARSE_AGGREGATE']).optional(),
  testTypeCode: z.enum(LAB_TEST_TYPES).optional(),
  status: z.enum(TEST_WORKFLOW_STATUSES).optional(),
  search: z.string().trim().max(100).optional()
}).default({})

export const labIdSchema = z.object({ id })

export const labCreateSchema = z.object({
  projectId: id,
  sampleId: id,
  testTypeCode: z.enum(IMPLEMENTED_LAB_TESTS),
  standardEditionId: id,
  testReference: z.string().trim().max(40).default(''),
  testDate: dateStr.nullable().optional(),
  notes: z.string().trim().max(1000).default('')
})

export const labSaveMeasurementsSchema = z.object({
  id,
  rawInput: z.unknown()
})

export const labCalculateSchema = z.object({ id })
export const labSubmitSchema = z.object({ id })
export const labDeleteSchema = z.object({ id, reason: z.string().trim().max(500).default('') })
