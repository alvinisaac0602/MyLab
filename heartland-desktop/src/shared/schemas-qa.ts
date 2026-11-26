import { z } from 'zod'
import { TEST_WORKFLOW_STATUSES } from './lab'

const id = z.number().int().positive()

export const qaTargetSchema = z.object({
  testCategory: z.enum(['LAB', 'FIELD']),
  testId: id
})

export const qaQueueSchema = z.object({
  projectId: id.optional(),
  testCategory: z.enum(['LAB', 'FIELD']).optional(),
  status: z.enum(TEST_WORKFLOW_STATUSES).optional(),
  search: z.string().trim().max(100).optional()
}).default({})

export const qaStartReviewSchema = qaTargetSchema.extend({
  comments: z.string().trim().max(1000).default('')
})

export const qaRequestCorrectionSchema = qaTargetSchema.extend({
  comments: z.string().trim().min(5, 'Correction comments (at least 5 characters) are required').max(1000)
})

export const qaApproveSchema = qaTargetSchema.extend({
  comments: z.string().trim().max(1000).default(''),
  selfApprovalException: z.boolean().default(false)
})

export const qaReleaseSchema = qaTargetSchema.extend({
  comments: z.string().trim().max(1000).default('')
})

export const qaReopenSchema = qaTargetSchema.extend({
  reason: z.string().trim().min(5, 'A reason (at least 5 characters) is required to reopen an approved test').max(1000)
})
