import { z } from 'zod'

export const UNITS_SYSTEMS = ['SI', 'IMPERIAL'] as const
export type UnitsSystem = (typeof UNITS_SYSTEMS)[number]

export const DATE_FORMATS = ['YYYY-MM-DD', 'DD/MM/YYYY', 'DD-MMM-YYYY', 'MM/DD/YYYY'] as const
export type DateFormatOption = (typeof DATE_FORMATS)[number]

export interface LaboratoryProfile {
  id: number
  organizationId: number
  code: string
  name: string
  isActive: boolean
  isSelectedActive: boolean
  tagline: string
  logoDataUrl: string
  address: string
  physicalLocation: string
  country: string
  telephone: string
  email: string
  website: string
  registrationNumber: string
  accreditationInfo: string
  reportHeader: string
  reportFooter: string
  reportIdPrefix: string
  reportDisclaimer1: string
  reportDisclaimer2: string
  showSignatures: boolean
  showStamp: boolean
  stampDataUrl: string
  useLegacyCrest: boolean
  defaultUnitsSystem: UnitsSystem
  enabledModules: string[]
  applicableStandards: string[]
  dateFormat: DateFormatOption
  decimalPlaces: number
  reportPreferences: Record<string, unknown>
  createdAt: string
  updatedAt: string
}

export interface PublicLaboratoryIdentity {
  id: number
  code: string
  name: string
  tagline: string
  logoDataUrl: string
  country: string
}

export interface AppEnvironmentInfo {
  productName: string
  shortProductName: string
  appVersion: string
  isDemoMode: boolean
  storageMode: 'packaged' | 'dev' | 'override' | 'demo'
  dataDir: string
}

const optLogoImage = z
  .string()
  .max(600_000)
  .default('')
  .refine(
    (s) => s === '' || /^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/i.test(s),
    'Image must be a valid PNG, JPEG, or WebP base64 data URL'
  )

export const labProfileFieldsSchema = z.object({
  code: z
    .string()
    .trim()
    .min(2, 'Laboratory code must be at least 2 characters')
    .max(30)
    .regex(/^[A-Za-z0-9._-]+$/, 'Code may only contain letters, digits, dot, dash and underscore'),
  name: z.string().trim().min(2, 'Laboratory name is required').max(140),
  tagline: z.string().trim().max(200).default(''),
  logoDataUrl: optLogoImage,
  address: z.string().trim().max(300).default(''),
  physicalLocation: z.string().trim().max(300).default(''),
  country: z.string().trim().max(100).default(''),
  telephone: z.string().trim().max(120).default(''),
  email: z.string().trim().max(140).default(''),
  website: z.string().trim().max(160).default(''),
  registrationNumber: z.string().trim().max(100).default(''),
  accreditationInfo: z.string().trim().max(200).default(''),
  reportHeader: z.string().trim().max(200).default(''),
  reportFooter: z.string().trim().max(200).default(''),
  reportIdPrefix: z
    .string()
    .trim()
    .min(1)
    .max(20)
    .regex(/^[A-Za-z0-9/_-]+$/, 'Report ID prefix may only contain letters, digits, slash, dash and underscore')
    .default('LAB'),
  reportDisclaimer1: z.string().trim().max(500).default(''),
  reportDisclaimer2: z.string().trim().max(500).default(''),
  showSignatures: z.boolean().default(true),
  showStamp: z.boolean().default(true),
  stampDataUrl: optLogoImage,
  useLegacyCrest: z.boolean().default(false),
  defaultUnitsSystem: z.enum(UNITS_SYSTEMS).default('SI'),
  enabledModules: z.array(z.string().trim().max(60)).max(60).default([]),
  applicableStandards: z.array(z.string().trim().max(100)).max(120).default([]),
  dateFormat: z.enum(DATE_FORMATS).default('YYYY-MM-DD'),
  decimalPlaces: z.number().int().min(0).max(6).default(2),
  reportPreferences: z.record(z.string(), z.unknown()).default({})
})

export const labProfileCreateSchema = labProfileFieldsSchema.extend({
  activateImmediately: z.boolean().optional().default(false)
})

export const labProfileUpdateSchema = labProfileFieldsSchema.extend({
  id: z.number().int().positive()
})

export const labProfileIdSchema = z.object({
  id: z.number().int().positive()
})

