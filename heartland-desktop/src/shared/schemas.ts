import { z } from 'zod'
import { ALL_PERMISSION_KEYS, ROLES } from './permissions'

export const passwordSchema = z
  .string()
  .min(10, 'Password must be at least 10 characters')
  .max(128)
  .refine((p) => /[a-z]/.test(p) && /[A-Z]/.test(p) && /\d/.test(p), {
    message: 'Password must contain upper-case, lower-case and a digit'
  })

export const usernameSchema = z
  .string()
  .trim()
  .min(3, 'Username must be at least 3 characters')
  .max(40)
  .regex(/^[a-zA-Z0-9._-]+$/, 'Only letters, digits, dot, dash and underscore')

const permissionKey = z.enum(ALL_PERMISSION_KEYS as [string, ...string[]])

export const loginSchema = z.object({ username: z.string().trim().min(1), password: z.string().min(1) })
export const setupSchema = z.object({
  username: usernameSchema,
  fullName: z.string().trim().min(2).max(100),
  email: z.string().trim().email().optional().or(z.literal('')),
  password: passwordSchema
})
export const createUserSchema = setupSchema.extend({ role: z.enum(ROLES) })
export const updateUserSchema = z.object({
  id: z.number().int().positive(),
  fullName: z.string().trim().min(2).max(100),
  email: z.string().trim().email().optional().or(z.literal('')),
  role: z.enum(ROLES),
  reason: z.string().trim().max(500).optional()
})
export const setActiveSchema = z.object({
  id: z.number().int().positive(),
  active: z.boolean(),
  reason: z.string().trim().min(3, 'A reason is required').max(500)
})
export const resetPasswordSchema = z.object({ id: z.number().int().positive(), password: passwordSchema })
export const changePasswordSchema = z.object({ currentPassword: z.string().min(1), newPassword: passwordSchema })
export const setPermissionsSchema = z.object({
  id: z.number().int().positive(),
  overrides: z.array(z.object({ permission: permissionKey, granted: z.boolean() })),
  reason: z.string().trim().min(3, 'A reason is required').max(500)
})
export const auditQuerySchema = z.object({
  limit: z.number().int().min(1).max(500).default(100),
  offset: z.number().int().min(0).default(0),
  search: z.string().trim().max(100).optional()
})
export const settingsSchema = z.object({
  laboratoryName: z.string().trim().min(1).max(120),
  laboratoryAddress: z.string().trim().max(300),
  sessionTimeoutMinutes: z.number().int().min(5).max(480),
  autoBackupEnabled: z.boolean(),
  autoBackupIntervalHours: z.number().int().min(1).max(168),
  backupRetentionCount: z.number().int().min(1).max(100),
  autoUpdateEnabled: z.boolean().default(true),
  autoDownloadUpdates: z.boolean().default(true),
  updateChannel: z.enum(['stable', 'beta']).default('stable'),
  customUpdateFeedUrl: z
    .string()
    .trim()
    .max(300)
    .default('')
    .refine((u) => u === '' || /^https:\/\/[^\s]+$/i.test(u), 'Custom update server URL must use HTTPS (https://...)'),
  laboratoryStampDataUrl: z
    .string()
    .max(600_000)
    .default('')
    .refine(
      (s) => s === '' || /^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/i.test(s),
      'Laboratory stamp must be a valid PNG, JPEG, or WebP image'
    ),
  activeLaboratoryId: z.number().int().positive().optional()
})
const optSignatureImage = z
  .string()
  .max(600_000)
  .nullable()
  .optional()
  .default(null)
  .refine(
    (s) => s === null || s === '' || /^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/i.test(s),
    'Signature / stamp must be a valid PNG, JPEG, or WebP image'
  )
export const userSignatureUpdateSchema = z.object({
  userId: z.number().int().positive().optional(),
  signatureDataUrl: optSignatureImage,
  stampDataUrl: optSignatureImage
})
export const backupIdSchema = z.object({ id: z.number().int().positive() })
export const restoreSchema = z.object({ id: z.number().int().positive(), confirm: z.literal(true) })
