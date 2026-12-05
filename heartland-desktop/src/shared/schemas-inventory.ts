import { z } from 'zod'
import {
  INVENTORY_ITEM_STATUSES,
  INVENTORY_MOVEMENT_TYPES,
  INVENTORY_REGISTER_TYPES
} from './inventory'

const id = z.number().int().positive()
const dateStr = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD')
  .refine((s) => !Number.isNaN(Date.parse(s)) && new Date(s).toISOString().startsWith(s), 'Invalid date')
const optDateStr = z.union([z.literal(''), dateStr]).nullable().optional().default(null)
const optText = (max: number) => z.string().trim().max(max).nullable().optional().default(null)

export const inventoryListSchema = z
  .object({
    registerType: z.enum(INVENTORY_REGISTER_TYPES).optional(),
    status: z.enum(INVENTORY_ITEM_STATUSES).optional(),
    location: z.string().trim().max(120).optional(),
    attentionOnly: z.boolean().optional().default(false),
    includeArchived: z.boolean().optional().default(false),
    search: z.string().trim().max(120).optional()
  })
  .optional()
  .default({ attentionOnly: false, includeArchived: false })

export const inventoryGetSchema = z.object({
  id
})

export const inventoryCreateSchema = z.object({
  registerType: z.enum(INVENTORY_REGISTER_TYPES),
  itemNo: z.string().trim().min(1).max(30),
  itemName: z.string().trim().min(2).max(200),
  code: optText(120),
  model: optText(120),
  serialNo: optText(120),
  capacityRange: optText(120),
  supplier: optText(160),
  manufacturer: optText(160),
  unit: z.string().trim().min(1).max(30).default('PC'),
  previousQty: z.number().min(0).default(0),
  currentQty: z.number().min(0),
  reorderLevel: z.number().min(0).default(0),
  calibrationDate: optDateStr,
  nextCalibrationDate: optDateStr,
  location: optText(200),
  condition: optText(300),
  status: z.enum(INVENTORY_ITEM_STATUSES).optional(),
  remarks: optText(1000)
})

export const inventoryUpdateSchema = inventoryCreateSchema.extend({
  id
})

export const inventoryAdjustStockSchema = z.object({
  id,
  movementType: z.enum(INVENTORY_MOVEMENT_TYPES),
  quantity: z.number().min(0).max(1_000_000),
  referenceNo: optText(120),
  locationTo: optText(200),
  reason: z.string().trim().min(2).max(500)
})

export const inventoryArchiveSchema = z.object({
  id,
  archived: z.boolean().default(true),
  reason: z.string().trim().min(2).max(500).optional()
})

export const inventorySyncQmsSchema = z.object({
  id,
  category: z.string().trim().min(2).max(60).optional(),
  calibrationIntervalDays: z.number().int().min(1).max(3650).nullable().optional()
})

export const inventoryExportSchema = z
  .object({
    registerType: z.enum(INVENTORY_REGISTER_TYPES).optional(),
    location: z.string().trim().max(120).optional(),
    includeArchived: z.boolean().optional().default(false),
    search: z.string().trim().max(120).optional()
  })
  .optional()
  .default({ includeArchived: false })

const periodYmStr = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Use YYYY-MM')

export const inventoryMonthlyAuditStartSchema = z
  .object({
    periodYm: periodYmStr.optional(),
    notes: optText(1000)
  })
  .optional()
  .default({ notes: null })

export const inventoryMonthlyAuditGetSchema = z.object({
  auditId: id
})

export const inventoryMonthlyAuditCheckItemSchema = z.object({
  auditId: id,
  inventoryItemId: id,
  countedQty: z.number().min(0).max(1_000_000),
  verifiedLocation: optText(200),
  verifiedCondition: optText(300),
  verifiedStatus: z.enum(INVENTORY_ITEM_STATUSES).optional(),
  remarks: optText(1000)
})

export const inventoryMonthlyAuditBulkCheckSchema = z.object({
  auditId: id,
  inventoryItemIds: z.array(id).min(1).max(1000),
  remarks: optText(500)
})

export const inventoryMonthlyAuditCompleteSchema = z.object({
  auditId: id,
  notes: optText(1000)
})

export const inventoryMonthlyAuditReopenSchema = z.object({
  auditId: id,
  reason: z.string().trim().min(5, 'Reason (at least 5 characters) is required').max(500)
})

export type InventoryListInput = z.infer<typeof inventoryListSchema>
export type InventoryCreateInput = z.infer<typeof inventoryCreateSchema>
export type InventoryUpdateInput = z.infer<typeof inventoryUpdateSchema>
export type InventoryAdjustStockInput = z.infer<typeof inventoryAdjustStockSchema>
export type InventoryArchiveInput = z.infer<typeof inventoryArchiveSchema>
export type InventorySyncQmsInput = z.infer<typeof inventorySyncQmsSchema>
export type InventoryExportInput = z.infer<typeof inventoryExportSchema>
export type InventoryMonthlyAuditStartInput = z.infer<typeof inventoryMonthlyAuditStartSchema>
export type InventoryMonthlyAuditCheckItemInput = z.infer<typeof inventoryMonthlyAuditCheckItemSchema>
export type InventoryMonthlyAuditBulkCheckInput = z.infer<typeof inventoryMonthlyAuditBulkCheckSchema>
export type InventoryMonthlyAuditCompleteInput = z.infer<typeof inventoryMonthlyAuditCompleteSchema>
export type InventoryMonthlyAuditReopenInput = z.infer<typeof inventoryMonthlyAuditReopenSchema>
