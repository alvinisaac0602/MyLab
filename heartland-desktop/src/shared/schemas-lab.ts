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

export const sieveInputSchema = z.object({
  totalDryMassG: pos,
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
    .max(40)
})

export const atterbergInputSchema = z.object({
  nonPlastic: z.boolean().default(false),
  llTrials: z
    .array(
      moistureTrialSchema.extend({
        blows: z.number().int().min(1, 'Blow count must be at least 1').max(200)
      })
    )
    .max(15),
  plTrials: z.array(moistureTrialSchema).max(15)
})

export const cbrInputSchema = z.object({
  specimenId: z.string().trim().max(50).default('CBR-1'),
  loadUnit: z.enum(['kN', 'N']).default('kN'),
  soaked: z.boolean().default(true),
  soakingHours: nonNeg.nullable().optional().default(null),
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
    .min(2, 'At least two load-penetration readings are required')
    .max(100)
})

export const cubeCrushingInputSchema = z.object({
  concreteGrade: z.string().trim().min(1, 'Concrete grade is required').max(40),
  targetStrengthMpa: pos.max(200).nullable().optional().default(null),
  castingDate: dateStr,
  testingDate: dateStr,
  curingCondition: z.string().trim().max(100).default('Water tank 20±2 °C'),
  specimens: z
    .array(
      z.object({
        cubeId: z.string().trim().min(1, 'Cube ID is required').max(40),
        lengthMm: pos.max(1000),
        widthMm: pos.max(1000),
        heightMm: pos.max(1000),
        massG: pos.max(100_000).nullable().optional().default(null),
        failureLoadKn: pos.max(20_000),
        failureMode: z.string().trim().max(80).default('Satisfactory')
      })
    )
    .min(1, 'At least one cube specimen is required')
    .max(20)
})

export const labStandardsQuerySchema = z.object({
  testTypeCode: z.enum(LAB_TEST_TYPES).optional()
})

export const labListSchema = z.object({
  projectId: id.optional(),
  sampleId: id.optional(),
  testTypeCode: z.enum(LAB_TEST_TYPES).optional(),
  status: z.enum(TEST_WORKFLOW_STATUSES).optional(),
  search: z.string().trim().max(100).optional()
})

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
