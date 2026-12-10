import { z } from 'zod'

const id = z.number().int().positive()

export const createStandardEditionSchema = z.object({
  standardCode: z.string().trim().min(2, 'Standard code is required').max(40),
  body: z.enum(['BS', 'ASTM', 'AASHTO', 'EN', 'PROJECT']),
  standardTitle: z.string().trim().min(3, 'Standard title is required').max(200),
  testTypeCode: z.string().trim().min(1),
  editionYear: z.string().trim().min(2, 'Edition year is required').max(20),
  testMethod: z.string().trim().min(2, 'Test method is required').max(150),
  unitsSystem: z.string().trim().max(30).default('SI'),
  referenceNotes: z.string().trim().max(500).default('')
})

export const verifyStandardEditionSchema = z.object({
  id,
  verified: z.boolean(),
  reason: z.string().trim().min(3, 'A verification note/reason is required').max(500)
})

export const specLimitListSchema = z.object({
  projectId: id.nullable().optional()
}).default({})

export const specLimitCreateSchema = z
  .object({
    projectId: id.nullable().optional().default(null),
    specificationSetId: id.nullable().optional().default(null),
    materialCategory: z.string().trim().max(40).optional().default(''),
    standardEditionId: id.nullable().optional().default(null),
    comparisonMode: z.enum(['RANGE', 'QUALITATIVE_ALLOWLIST']).optional().default('RANGE'),
    allowedValues: z.array(z.string().trim().min(1)).max(20).optional().default([]),
    name: z.string().trim().min(2, 'Specification name is required').max(120),
    testTypeCode: z.string().trim().min(1),
    parameterKey: z.string().trim().min(1),
    minValue: z.number().finite().nullable().optional().default(null),
    maxValue: z.number().finite().nullable().optional().default(null),
    units: z.string().trim().max(30).default(''),
    standardReference: z.string().trim().max(100).default(''),
    notes: z.string().trim().max(500).default('')
  })
  .superRefine((s, ctx) => {
    if (s.comparisonMode === 'QUALITATIVE_ALLOWLIST') {
      if (!s.allowedValues || s.allowedValues.length === 0) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'Select at least one accepted qualitative outcome',
          path: ['allowedValues']
        })
      }
      return
    }
    if (s.minValue == null && s.maxValue == null) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Provide at least a minimum or maximum limit',
        path: ['minValue']
      })
    }
    if (s.minValue != null && s.maxValue != null && s.maxValue < s.minValue) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Maximum value cannot be less than minimum value',
        path: ['maxValue']
      })
    }
  })

export const specLimitDeleteSchema = z.object({ id })

export const projectAnalysisSchema = z.object({
  projectId: id,
  approvedOnly: z.boolean().optional().default(false)
})

export const saveInterpretationSchema = z.object({
  projectId: id,
  testCategory: z.enum(['PROJECT', 'LAB', 'FIELD']).default('PROJECT'),
  testId: id.nullable().optional().default(null),
  summary: z.string().trim().min(3, 'Summary is required').max(2000),
  recommendation: z.string().trim().max(2000).default('')
})
