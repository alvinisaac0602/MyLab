import { z } from 'zod'
import {
  ASSIGNMENT_ROLES,
  ATTACHMENT_ENTITIES,
  PROJECT_STATUSES,
  PROJECT_TYPES,
  SAMPLE_STATUSES,
  SAMPLE_TYPES
} from './projects'
import { testingScheduleItemSchema } from './schemas-workflow'

const id = z.number().int().positive()
const text = (max: number) => z.string().trim().max(max).default('')
const dateStr = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD')
  .refine((s) => !Number.isNaN(Date.parse(s)) && new Date(s).toISOString().startsWith(s), 'Invalid date')
const optDate = dateStr.nullable().optional()
const optNum = (min: number, max: number) => z.number().finite().min(min).max(max).nullable().optional()
const optId = id.nullable().optional()

export const clientSchema = z.object({
  name: z.string().trim().min(2, 'Client name is required').max(150),
  contactPerson: text(100),
  email: z.string().trim().email().or(z.literal('')).default(''),
  phone: text(40),
  address: text(300),
  notes: text(1000)
})
export const clientUpdateSchema = clientSchema.extend({ id })
export const clientActiveSchema = z.object({ id, active: z.boolean() })

export const assignmentSchema = z.object({ userId: id, role: z.enum(ASSIGNMENT_ROLES) })

const projectBase = z.object({
  reference: z.string().trim().max(40).default(''),
  name: z.string().trim().min(3, 'Project name is required').max(150),
  clientId: id,
  location: z.string().trim().min(1, 'Project location is required').max(200),
  description: text(2000),
  scopeOfWork: text(4000),
  clientRequirements: text(4000),
  applicableStandards: z.array(z.string().trim().min(1).max(120)).max(50).default([]),
  testingSchedule: z.array(testingScheduleItemSchema).max(100).default([]),
  projectSpecifications: text(4000),
  projectType: z.enum(PROJECT_TYPES),
  consultingEngineerId: optId,
  projectManagerId: optId,
  startDate: optDate,
  completionDate: optDate,
  status: z.enum(PROJECT_STATUSES.filter((s) => s !== 'ARCHIVED') as [string, ...string[]]).default('PLANNED'),
  assignments: z.array(assignmentSchema).max(100).default([])
})
const datesOk = (p: { startDate?: string | null; completionDate?: string | null }) =>
  !p.startDate || !p.completionDate || p.completionDate >= p.startDate
const datesMsg = { message: 'Completion date cannot be before start date', path: ['completionDate'] }

export const projectCreateSchema = projectBase.refine(datesOk, datesMsg)
export const projectUpdateSchema = projectBase.extend({ id, reason: text(500) }).refine(datesOk, datesMsg)
export const projectArchiveSchema = z.object({ id, archived: z.boolean(), reason: z.string().trim().min(3, 'A reason is required').max(500) })
export const projectListSchema = z.object({
  search: z.string().trim().max(100).optional(),
  status: z.enum(PROJECT_STATUSES).optional(),
  clientId: id.optional(),
  dateFrom: dateStr.optional(),
  dateTo: dateStr.optional(),
  includeArchived: z.boolean().default(false)
}).default({ includeArchived: false })
export const projectIdSchema = z.object({ id })
export const projectActivitySchema = z.object({ projectId: id, limit: z.number().int().min(1).max(500).default(100), offset: z.number().int().min(0).default(0) })

export const locationSchema = z.object({
  projectId: id,
  name: z.string().trim().min(1, 'Location name is required').max(80),
  description: text(500),
  latitude: optNum(-90, 90),
  longitude: optNum(-180, 180),
  elevationM: optNum(-500, 9000)
})
export const locationUpdateSchema = locationSchema.extend({ id })

export const boreholeSchema = z.object({
  projectId: id,
  locationId: id,
  reference: z.string().trim().min(1, 'Borehole reference is required').max(40),
  depthM: z.number().finite().positive('Depth must be greater than zero').max(1000),
  diameterMm: z.number().finite().positive().max(5000).nullable().optional(),
  drillingMethod: text(100),
  groundLevelM: optNum(-500, 9000),
  groundwaterDepthM: z.number().finite().min(0).max(1000).nullable().optional(),
  startDate: optDate,
  endDate: optDate,
  notes: text(1000)
})
export const boreholeUpdateSchema = boreholeSchema.extend({ id })

export const sampleSchema = z
  .object({
    projectId: id,
    reference: z.string().trim().max(40).default(''),
    locationId: optId,
    boreholeId: optId,
    originFieldTestId: optId,
    sampleType: z.enum(SAMPLE_TYPES),
    depthFromM: z.number().finite().min(0).max(1000).nullable().optional(),
    depthToM: z.number().finite().min(0).max(1000).nullable().optional(),
    dateSampled: optDate,
    sampledById: optId,
    receivedAt: optDate,
    receivedById: optId,
    assignedLabUserId: optId,
    description: text(1000),
    storageLocation: text(100)
  })
  .refine((s) => s.depthFromM == null || s.depthToM == null || s.depthToM >= s.depthFromM, {
    message: 'Depth to cannot be less than depth from',
    path: ['depthToM']
  })
export const sampleUpdateSchema = sampleSchema.and(z.object({ id }))
export const sampleStatusSchema = z.object({ id, status: z.enum(SAMPLE_STATUSES), reason: text(500) })
export const sampleListSchema = z.object({
  projectId: id.optional(),
  search: z.string().trim().max(100).optional(),
  status: z.enum(SAMPLE_STATUSES).optional()
}).default({})

export const idsInProjectSchema = z.object({ id, projectId: id })
export const attachmentListSchema = z.object({ projectId: id })
export const attachmentAddSchema = z.object({
  projectId: id,
  entityType: z.enum(ATTACHMENT_ENTITIES),
  entityId: id,
  description: text(300)
})
export const attachmentRemoveSchema = z.object({ id, reason: z.string().trim().min(3, 'A reason is required').max(500) })
export const attachmentOpenSchema = z.object({ id })
