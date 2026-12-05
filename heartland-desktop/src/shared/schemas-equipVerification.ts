import { z } from 'zod'
import { EQUIP_VERIF_APPARATUS_TYPES } from './equipVerification'

const id = z.number().int().positive()
const dateStr = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD')
  .refine((s) => !Number.isNaN(Date.parse(s)) && new Date(s).toISOString().startsWith(s), 'Invalid date')

export const equipVerifListSchema = z
  .object({
    apparatusType: z.enum(EQUIP_VERIF_APPARATUS_TYPES).optional(),
    search: z.string().trim().max(120).optional()
  })
  .optional()
  .default({})

export const equipVerifGetSchema = z.object({
  sheetId: id
})

export const equipVerifCreateSchema = z.object({
  apparatusType: z.enum(EQUIP_VERIF_APPARATUS_TYPES),
  equipmentCode: z.string().trim().min(2).max(120),
  sheetGroup: z.string().trim().max(120).optional(),
  mouldLabel: z.string().trim().max(60).optional().default(''),
  mouldWeightG: z.number().min(0).max(100000).nullable().optional().default(null),
  mouldVolumeCm3: z.number().min(0).max(100000).nullable().optional().default(null),
  verifiedByName: z.string().trim().max(120).optional().default(''),
  verificationDate: dateStr,
  variant: z.enum(['152MM', '105MM_1L']).optional().default('152MM')
})

export const equipVerifSheetUpdateSchema = z.object({
  sheetId: id,
  mouldLabel: z.string().trim().max(60).optional(),
  mouldWeightG: z.number().min(0).max(100000).nullable().optional(),
  mouldVolumeCm3: z.number().min(0).max(100000).nullable().optional(),
  verifiedByName: z.string().trim().max(120).nullable().optional().default(null),
  verificationDate: dateStr.optional(),
  remarks: z.string().trim().max(1000).default('')
})

export const equipVerifMouldsListSchema = z
  .object({
    apparatusType: z.enum(['MDD_MOULD', 'CBR_MOULD']).optional()
  })
  .optional()
  .default({})

export const equipVerifItemUpdateSchema = z.object({
  itemId: id,
  measuredValue: z.number().min(0).max(100000).nullable(),
  secondaryMeasured: z.number().min(0).max(100000).nullable().optional().default(null),
  remarks: z.string().trim().max(400).nullable().optional().default(null)
})

export const equipVerifSignOffSchema = z.object({
  sheetId: id,
  stage: z.enum(['APPROVE', 'REOPEN']),
  remarks: z.string().trim().max(1000).optional()
})

export const equipVerifExportSchema = z
  .object({
    sheetId: id.optional(),
    apparatusType: z.enum(EQUIP_VERIF_APPARATUS_TYPES).optional(),
    allSheets: z.boolean().optional().default(false)
  })
  .optional()
  .default({ allSheets: false })
