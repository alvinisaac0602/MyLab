import { z } from 'zod'
import {
  ACTIVITY_CATEGORIES,
  ACTIVITY_PRIORITIES,
  ACTIVITY_STATUSES,
  DEPENDENCY_TYPES
} from './workflow'

const id = z.number().int().positive()
const dateStr = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD')
  .refine((s) => !Number.isNaN(Date.parse(s)) && new Date(s).toISOString().startsWith(s), 'Invalid date')
const optDate = dateStr.nullable().optional()
const optId = id.nullable().optional()
const text = (max: number) => z.string().trim().max(max).default('')

export const testingScheduleItemSchema = z.object({
  testCategory: z.enum(['FIELD', 'LABORATORY']),
  testTypeCode: z.string().trim().min(1).max(60),
  standardLabel: z.string().trim().max(120).optional(),
  quantity: z.number().int().min(1).max(500).optional(),
  notes: z.string().trim().max(500).optional()
})

export const workflowGetSchema = z.object({
  projectId: id
})

export const workflowSetupUpdateSchema = z.object({
  projectId: id,
  scopeOfWork: text(4000),
  clientRequirements: text(4000),
  applicableStandards: z.array(z.string().trim().min(1).max(120)).max(50).default([]),
  testingSchedule: z.array(testingScheduleItemSchema).max(100).default([]),
  projectSpecifications: text(4000),
  syncScheduledActivities: z.boolean().default(true)
})

export const activityCreateSchema = z.object({
  projectId: id,
  stageId: id,
  activityCode: z.string().trim().max(40).default(''),
  name: z.string().trim().min(2, 'Activity name is required').max(180),
  description: text(1500),
  category: z.enum(ACTIVITY_CATEGORIES),
  testTypeCode: z.string().trim().max(60).nullable().optional(),
  standardEditionId: optId,
  standardLabel: text(120),
  assignedTechnicianId: optId,
  responsibleEngineerId: optId,
  locationId: optId,
  boreholeId: optId,
  fieldTestId: optId,
  sampleId: optId,
  labTestId: optId,
  startDate: optDate,
  dueDate: optDate,
  priority: z.enum(ACTIVITY_PRIORITIES).default('MEDIUM'),
  observations: text(2000),
  dependsOnActivityIds: z.array(id).max(30).default([])
})

export const activityUpdateSchema = z.object({
  id,
  stageId: id.optional(),
  name: z.string().trim().min(2, 'Activity name is required').max(180),
  description: text(1500),
  category: z.enum(ACTIVITY_CATEGORIES),
  testTypeCode: z.string().trim().max(60).nullable().optional(),
  standardEditionId: optId,
  standardLabel: text(120),
  assignedTechnicianId: optId,
  responsibleEngineerId: optId,
  locationId: optId,
  boreholeId: optId,
  fieldTestId: optId,
  sampleId: optId,
  labTestId: optId,
  startDate: optDate,
  dueDate: optDate,
  priority: z.enum(ACTIVITY_PRIORITIES).default('MEDIUM'),
  observations: text(2000),
  resultsSummary: text(2000)
})

export const activityDeleteSchema = z.object({
  id,
  reason: text(500)
})

export const activityReorderSchema = z.object({
  stageId: id,
  orderedActivityIds: z.array(id).min(1).max(200)
})

export const activityTransitionSchema = z.object({
  id,
  toStatus: z.enum(ACTIVITY_STATUSES),
  assignedTechnicianId: optId,
  responsibleEngineerId: optId,
  observations: z.string().trim().max(2000).optional(),
  resultsSummary: z.string().trim().max(2000).optional(),
  comments: text(1000),
  rejectionReason: text(1000)
})

export const activityDependencyAddSchema = z.object({
  activityId: id,
  dependsOnActivityId: id,
  dependencyType: z.enum(DEPENDENCY_TYPES).default('FINISH_TO_START')
})

export const activityDependencyRemoveSchema = z.object({
  id
})

export const activityAttachSchema = z.object({
  activityId: id,
  attachmentId: id
})

export const sampleGenerateLabActivitiesSchema = z.object({
  projectId: id,
  sampleId: id
})

export const syncStatusSchema = z.object({
  projectId: optId
}).default({})

export const syncExportBatchSchema = z.object({
  projectId: optId
}).default({})

export const syncAckBatchSchema = z.object({
  outboxUuids: z.array(z.string().trim().min(1).max(80)).min(1).max(500),
  status: z.enum(['SYNCED', 'FAILED']),
  error: z.string().trim().max(500).optional()
})
