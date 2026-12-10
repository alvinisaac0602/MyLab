import { z } from 'zod'
import { ANALYSIS_MATERIAL_CATEGORIES } from './engineeringAnalysis'

const id = z.number().int().positive()

export const materialCategoryEnum = z.enum(ANALYSIS_MATERIAL_CATEGORIES)

export const analysisWorkspaceQuerySchema = z.object({
  projectId: id,
  approvedOnly: z.boolean().optional().default(false),
  specificationSetId: id.nullable().optional().default(null),
  locationId: id.nullable().optional().default(null),
  sampleId: id.nullable().optional().default(null),
  materialCategory: materialCategoryEnum.nullable().optional().default(null)
})

export const specSetListSchema = z
  .object({
    projectId: id.nullable().optional(),
    materialCategory: z.string().trim().max(40).optional()
  })
  .default({})

export const specSetCreateSchema = z.object({
  projectId: id.nullable().optional().default(null),
  name: z.string().trim().min(2, 'Specification set name is required').max(140),
  materialCategory: z.string().trim().min(1).max(40).default('GENERAL'),
  standardCode: z.string().trim().max(60).default(''),
  editionYear: z.string().trim().max(20).default(''),
  description: z.string().trim().max(500).default('')
})

export const specSetUpdateSchema = z.object({
  id,
  name: z.string().trim().min(2, 'Specification set name is required').max(140),
  materialCategory: z.string().trim().min(1).max(40).default('GENERAL'),
  standardCode: z.string().trim().max(60).default(''),
  editionYear: z.string().trim().max(20).default(''),
  description: z.string().trim().max(500).default(''),
  isActive: z.boolean().optional().default(true)
})

export const specSetDeleteSchema = z.object({ id })

export const specSetCloneSchema = z.object({
  sourceSetId: id,
  targetProjectId: id.nullable().optional().default(null),
  newName: z.string().trim().min(2).max(140).optional()
})

export const gradingEnvelopeUpsertSchema = z
  .object({
    specificationSetId: id,
    testTypeCode: z.enum(['SIEVE_ANALYSIS', 'FA_SIEVE_ANALYSIS', 'CA_SIEVE_ANALYSIS']),
    sieveSizeMm: z.number().positive().max(300),
    minPassingPct: z.number().min(0).max(100).nullable().optional().default(null),
    maxPassingPct: z.number().min(0).max(100).nullable().optional().default(null),
    notes: z.string().trim().max(300).default('')
  })
  .superRefine((row, ctx) => {
    if (row.minPassingPct == null && row.maxPassingPct == null) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Provide a minimum passing %, maximum passing %, or both',
        path: ['minPassingPct']
      })
    }
    if (row.minPassingPct != null && row.maxPassingPct != null && row.maxPassingPct < row.minPassingPct) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Max passing % cannot be less than Min passing %',
        path: ['maxPassingPct']
      })
    }
  })

export const gradingEnvelopeDeleteSchema = z.object({ id })

export const assessmentListSchema = z.object({
  projectId: id,
  materialCategory: z.string().trim().max(40).optional()
})

export const assessmentGetSchema = z.object({ id })

export const assessmentSaveSchema = z.object({
  id: id.optional(),
  projectId: id,
  scope: z.enum(['MATERIAL', 'PROJECT_WIDE']).default('MATERIAL'),
  materialCategory: z.string().trim().min(1).max(40).default('PROJECT_WIDE'),
  specificationSetId: id.nullable().optional().default(null),
  title: z.string().trim().min(3, 'Assessment title is required').max(180),
  observations: z.string().trim().max(8000).default(''),
  findings: z.string().trim().max(8000).default(''),
  recommendations: z.string().trim().max(8000).default(''),
  limitations: z.string().trim().max(4000).default(''),
  unsuitableMaterialsNote: z.string().trim().max(4000).default(''),
  sourceSnapshot: z.record(z.string(), z.unknown()).optional().default({}),
  calculationVersions: z.record(z.string(), z.string()).optional().default({})
})

export const assessmentTransitionSchema = z
  .object({
    id,
    action: z.enum(['SUBMITTED', 'REVIEW_STARTED', 'REVISION_REQUESTED', 'APPROVED', 'REOPENED']),
    comments: z.string().trim().max(2000).default('')
  })
  .superRefine((v, ctx) => {
    if ((v.action === 'REVISION_REQUESTED' || v.action === 'REOPENED') && v.comments.trim().length < 3) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Provide review comments explaining the revision or reopen reason',
        path: ['comments']
      })
    }
  })

export const analysisReportPayloadSchema = z.object({
  projectId: id,
  approvedOnly: z.boolean().optional().default(true),
  specificationSetId: id.nullable().optional().default(null),
  assessmentId: id.nullable().optional().default(null)
})
