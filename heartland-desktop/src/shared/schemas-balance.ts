import { z } from 'zod'
import { BALANCE_MASS_SLOTS } from './balance'

const id = z.number().int().positive()
const yearMonthStr = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Use YYYY-MM')
const dateStr = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD')
  .refine((s) => !Number.isNaN(Date.parse(s)) && new Date(s).toISOString().startsWith(s), 'Invalid date')
const optNum = (min: number, max: number) => z.number().min(min).max(max).nullable().optional().default(null)

export const balanceSheetCreateSchema = z.object({
  balanceName: z.string().trim().min(2).max(120),
  equipmentCode: z.string().trim().max(80).nullable().optional().default('HEL/LAB/BAL/002'),
  calibrationMassG: z.number().positive().max(200000),
  yearMonth: yearMonthStr,
  activeMasses: z
    .array(z.number().refine((v) => (BALANCE_MASS_SLOTS as readonly number[]).includes(v), 'Unsupported mass slot'))
    .min(1)
    .max(5),
  populateDays: z.boolean().default(true)
})

export const balanceSheetGetSchema = z.object({
  sheetId: id
})

export const balanceSheetSignOffSchema = z.object({
  sheetId: id,
  stage: z.enum(['PREPARE', 'APPROVE', 'REOPEN']),
  remarks: z.string().trim().max(1000).optional()
})

export const balanceReadingUpsertSchema = z.object({
  sheetId: id,
  readingDate: dateStr,
  readingTime: z.string().trim().max(20).nullable().optional().default(null),
  tempC: optNum(-10, 60),
  initialReading: z.number().min(-100).max(10000).optional().default(0),
  mass50: optNum(0, 100000),
  mass100: optNum(0, 100000),
  mass200: optNum(0, 100000),
  mass2000: optNum(0, 100000),
  mass5000: optNum(0, 100000),
  remarks: z.string().trim().max(400).nullable().optional().default(null)
})

export const balanceExportSchema = z
  .object({
    sheetId: id.optional(),
    balanceName: z.string().trim().max(120).optional(),
    allSheets: z.boolean().optional().default(false)
  })
  .optional()
  .default({ allSheets: false })
