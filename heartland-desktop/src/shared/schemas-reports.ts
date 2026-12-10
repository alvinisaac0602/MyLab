import { z } from 'zod'
import { REPORT_KINDS } from './reports'

const id = z.number().int().positive()

export const reportListSchema = z.object({
  projectId: id.optional()
}).default({})

export const reportGenerateSchema = z.object({
  projectId: id,
  reportKind: z.enum(REPORT_KINDS),
  targetId: id.nullable().optional().default(null),
  approvedOnly: z.boolean().optional().default(false),
  specificationSetId: id.nullable().optional().default(null),
  assessmentId: id.nullable().optional().default(null),
  title: z.string().trim().max(180).default(''),
  notes: z.string().trim().max(1000).default(''),
  certificateNo: z.string().trim().max(80).optional().default(''),
  testMethod: z.string().trim().max(120).optional().default(''),
  quantityReceived: z.string().trim().max(120).optional().default(''),
  sampler: z.string().trim().max(120).optional().default(''),
  sampleReceptionDate: z.string().trim().max(40).optional().default('')
})

export const reportIssueSchema = z.object({
  revisionId: id,
  notes: z.string().trim().max(1000).default('')
})

export const reportRevisionIdSchema = z.object({
  revisionId: id
})
