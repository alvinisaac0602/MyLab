import { z } from 'zod'
import { ENV_MONITOR_TYPES } from './environment'

const id = z.number().int().positive()
const yearMonthStr = z
  .string()
  .regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Use YYYY-MM')
const dateStr = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD')
  .refine((s) => !Number.isNaN(Date.parse(s)) && new Date(s).toISOString().startsWith(s), 'Invalid date')

const optTemp = z.number().min(-20).max(80).nullable().optional().default(null)
const optHumidity = z.number().min(0).max(100).nullable().optional().default(null)

export const envSheetCreateSchema = z.object({
  yearMonth: yearMonthStr,
  locationName: z.string().trim().min(2).max(120).default('MAIN LABORATORY'),
  monitorType: z.enum(ENV_MONITOR_TYPES).default('ROOM_TEMP_HUMIDITY'),
  equipmentCode: z.string().trim().max(80).nullable().optional().default('HEL/LAB/HUM/001'),
  tempMinC: z.number().min(-10).max(50).default(18),
  tempMaxC: z.number().min(0).max(60).default(30),
  humidityMinPct: z.number().min(0).max(100).default(40),
  humidityMaxPct: z.number().min(0).max(100).default(85),
  populateDays: z.boolean().default(true)
})

export const envSheetGetSchema = z.object({
  sheetId: id
})

export const envSheetUpdateMetaSchema = z.object({
  sheetId: id,
  tempMinC: z.number().min(-10).max(50),
  tempMaxC: z.number().min(0).max(60),
  humidityMinPct: z.number().min(0).max(100),
  humidityMaxPct: z.number().min(0).max(100),
  acceptanceRemarks: z.string().trim().max(1000).default(''),
  equipmentCode: z.string().trim().max(80).nullable().optional().default(null)
})

export const envSheetSignOffSchema = z.object({
  sheetId: id,
  stage: z.enum(['REVIEW', 'APPROVE', 'REOPEN']),
  remarks: z.string().trim().max(1000).optional()
})

export const envReadingUpsertSchema = z.object({
  sheetId: id,
  readingDate: dateStr,
  temp0900: optTemp,
  humidity0900: optHumidity,
  temp1530: optTemp,
  humidity1530: optHumidity,
  minTemp: optTemp,
  minHumidity: optHumidity,
  maxTemp: optTemp,
  maxHumidity: optHumidity,
  remarks: z.string().trim().max(400).nullable().optional().default(null)
})

export const envReadingBulkUpsertSchema = z.object({
  sheetId: id,
  readings: z.array(envReadingUpsertSchema.omit({ sheetId: true })).min(1).max(31)
})

export const envExportSchema = z
  .object({
    sheetId: id.optional(),
    allMonths: z.boolean().optional().default(false)
  })
  .optional()
  .default({ allMonths: false })
