import { z } from 'zod'
import {
  EFFECTIVENESS_STATUSES,
  EQUIPMENT_CATEGORIES,
  EQUIPMENT_CONDITIONS,
  EQUIPMENT_RESTRICTION_MODES,
  EQUIPMENT_STATUSES,
  FORMAL_ASSESSMENT_OUTCOMES,
  FRAMEWORK_KINDS,
  IMPLEMENTATION_STATUSES,
  QMS_DISTRIBUTION_SCOPES,
  QMS_DOCUMENT_CATEGORIES,
  QMS_EVIDENCE_CATEGORIES,
  QMS_EVIDENCE_STATUSES
} from './qms'

const id = z.number().int().positive()
const dateStr = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD')
  .refine((s) => !Number.isNaN(Date.parse(s)) && new Date(s).toISOString().startsWith(s), 'Invalid date')
const optDateStr = z.union([z.literal(''), dateStr]).nullable().optional().default(null)

export const qmsDashboardQuerySchema = z
  .object({
    frameworkId: id.nullable().optional()
  })
  .optional()
  .default({})

export const frameworkCreateSchema = z.object({
  code: z.string().trim().min(2).max(40),
  name: z.string().trim().min(3).max(160),
  edition: z.string().trim().max(40).default(''),
  kind: z.enum(FRAMEWORK_KINDS),
  authority: z.string().trim().max(120).default(''),
  description: z.string().trim().max(1000).default(''),
  scopeNotes: z.string().trim().max(1000).default(''),
  isApplicable: z.boolean().default(true)
})

export const frameworkUpdateSchema = z.object({
  id,
  name: z.string().trim().min(3).max(160),
  edition: z.string().trim().max(40).default(''),
  kind: z.enum(FRAMEWORK_KINDS),
  authority: z.string().trim().max(120).default(''),
  description: z.string().trim().max(1000).default(''),
  scopeNotes: z.string().trim().max(1000).default(''),
  isApplicable: z.boolean()
})

export const requirementListSchema = z
  .object({
    frameworkId: id.optional(),
    clauseGroup: z.string().trim().max(80).optional(),
    implementationStatus: z.enum(IMPLEMENTATION_STATUSES).optional(),
    search: z.string().trim().max(100).optional()
  })
  .optional()
  .default({})

export const requirementCreateSchema = z.object({
  frameworkId: id,
  requirementCode: z.string().trim().min(1).max(40),
  clauseGroup: z.string().trim().min(2).max(80),
  clauseRef: z.string().trim().min(1).max(40),
  title: z.string().trim().min(3).max(200),
  description: z.string().trim().max(2000).default(''),
  applicableScope: z.string().trim().max(500).default('All testing activities'),
  applicableTestCategories: z.array(z.string().trim().max(40)).max(30).default([]),
  requiredEvidence: z.string().trim().max(1000).default(''),
  responsibleDepartment: z.string().trim().max(100).default(''),
  responsibleUserId: id.nullable().optional().default(null),
  reviewDate: optDateStr
})

export const requirementUpdateSchema = requirementCreateSchema.extend({
  id
})

export const requirementAssessSchema = z.object({
  id,
  implementationStatus: z.enum(IMPLEMENTATION_STATUSES),
  effectivenessStatus: z.enum(EFFECTIVENESS_STATUSES),
  formalAssessmentOutcome: z.enum(FORMAL_ASSESSMENT_OUTCOMES),
  responsibleDepartment: z.string().trim().max(100).default(''),
  responsibleUserId: id.nullable().optional().default(null),
  assessmentNotes: z.string().trim().max(2000).default(''),
  identifiedGaps: z.string().trim().max(2000).default(''),
  correctiveActionSummary: z.string().trim().max(2000).default(''),
  lastAssessmentDate: optDateStr,
  reviewDate: optDateStr
})

export const qmsDocListSchema = z
  .object({
    category: z.enum(QMS_DOCUMENT_CATEGORIES).optional(),
    status: z.string().trim().max(30).optional(),
    search: z.string().trim().max(100).optional()
  })
  .optional()
  .default({})

export const qmsDocIdSchema = z.object({ id })

export const qmsDocCreateSchema = z.object({
  documentNumber: z.string().trim().min(2).max(50),
  title: z.string().trim().min(3).max(200),
  category: z.enum(QMS_DOCUMENT_CATEGORIES),
  department: z.string().trim().max(100).default('Quality'),
  ownerUserId: id.nullable().optional().default(null),
  distributionScope: z.enum(QMS_DISTRIBUTION_SCOPES).default('ALL_STAFF'),
  relatedTestTypes: z.array(z.string().trim().max(40)).max(30).default([]),
  relatedRequirementIds: z.array(id).max(50).default([]),
  versionLabel: z.string().trim().min(1).max(30).default('Rev 1.0'),
  effectiveDate: optDateStr,
  reviewDate: optDateStr,
  changeDescription: z.string().trim().max(1000).default('Initial draft creation')
})

export const qmsDocRevisionCreateSchema = z.object({
  documentId: id,
  versionLabel: z.string().trim().min(1).max(30),
  effectiveDate: optDateStr,
  reviewDate: optDateStr,
  changeDescription: z.string().trim().min(3, 'Describe the reason for this revision').max(1000)
})

export const qmsDocTransitionSchema = z.object({
  revisionId: id,
  action: z.enum(['SUBMIT_FOR_REVIEW', 'MARK_REVIEWED', 'APPROVE', 'PUBLISH', 'WITHDRAW']),
  effectiveDate: optDateStr,
  reviewDate: optDateStr,
  notes: z.string().trim().max(500).optional().default('')
})

export const qmsDocAckSchema = z.object({
  revisionId: id,
  notes: z.string().trim().max(300).optional().default('')
})

export const equipmentListSchema = z
  .object({
    category: z.enum(EQUIPMENT_CATEGORIES).optional(),
    status: z.enum(EQUIPMENT_STATUSES).optional(),
    search: z.string().trim().max(100).optional()
  })
  .optional()
  .default({})

export const equipmentIdSchema = z.object({ id })

export const equipmentCreateSchema = z.object({
  equipmentCode: z.string().trim().min(2).max(40),
  name: z.string().trim().min(2).max(160),
  category: z.enum(EQUIPMENT_CATEGORIES),
  manufacturer: z.string().trim().max(100).default(''),
  model: z.string().trim().max(100).default(''),
  serialNumber: z.string().trim().max(100).default(''),
  location: z.string().trim().max(120).default(''),
  responsibleUserId: id.nullable().optional().default(null),
  dateAcquired: optDateStr,
  commissioningDate: optDateStr,
  measurementRange: z.string().trim().max(120).default(''),
  accuracySpec: z.string().trim().max(120).default(''),
  calibrationIntervalDays: z.number().int().min(1).max(3650).nullable().optional().default(365),
  verificationIntervalDays: z.number().int().min(1).max(3650).nullable().optional().default(90),
  maintenanceIntervalDays: z.number().int().min(1).max(3650).nullable().optional().default(180),
  nextCalibrationDate: optDateStr,
  nextVerificationDate: optDateStr,
  nextMaintenanceDate: optDateStr,
  condition: z.enum(EQUIPMENT_CONDITIONS).default('GOOD'),
  status: z.enum(EQUIPMENT_STATUSES).default('IN_SERVICE'),
  restrictionMode: z.enum(EQUIPMENT_RESTRICTION_MODES).default('WARN'),
  operatingInstructionsDocId: id.nullable().optional().default(null),
  applicableTestTypes: z.array(z.string().trim().max(40)).max(30).default([]),
  notes: z.string().trim().max(1000).default('')
})

export const equipmentUpdateSchema = equipmentCreateSchema.extend({
  id
})

export const equipmentCalibrationCreateSchema = z.object({
  equipmentId: id,
  calibrationDate: dateStr,
  dueDate: optDateStr,
  provider: z.string().trim().min(2).max(160),
  certificateNumber: z.string().trim().min(1).max(80),
  traceabilityNotes: z.string().trim().max(500).default(''),
  uncertaintyNotes: z.string().trim().max(500).default(''),
  result: z.enum(['PASS', 'PASS_WITH_ADJUSTMENT', 'FAIL']).default('PASS'),
  attachFile: z.boolean().optional().default(false)
})

export const equipmentVerificationCreateSchema = z.object({
  equipmentId: id,
  verificationDate: dateStr,
  nextDueDate: optDateStr,
  methodReference: z.string().trim().min(1).max(120),
  referenceStandard: z.string().trim().max(160).default(''),
  result: z.enum(['PASS', 'FAIL']).default('PASS'),
  notes: z.string().trim().max(500).default('')
})

export const equipmentMaintenanceCreateSchema = z.object({
  equipmentId: id,
  maintenanceType: z.enum(['PREVENTIVE', 'CORRECTIVE', 'SERVICING']),
  maintenanceDate: dateStr,
  nextDueDate: optDateStr,
  performedBy: z.string().trim().min(2).max(120),
  description: z.string().trim().min(3).max(1000),
  status: z.enum(['COMPLETED', 'OPEN']).default('COMPLETED')
})

export const equipmentIncidentCreateSchema = z.object({
  equipmentId: id,
  reportedDate: dateStr,
  description: z.string().trim().min(5).max(1500),
  takenOutOfService: z.boolean().default(true),
  affectedFromDate: optDateStr,
  affectedToDate: optDateStr
})

export const equipmentIncidentReviewSchema = z.object({
  incidentId: id,
  impactReviewStatus: z.enum(['PENDING_REVIEW', 'NO_IMPACT', 'RETEST_REQUIRED', 'CLOSED']),
  impactAssessmentNotes: z.string().trim().min(3).max(2000)
})

export const labTestEquipmentSchema = z.object({
  labTestId: id,
  equipmentId: id
})

export const qmsEvidenceListSchema = z
  .object({
    category: z.enum(QMS_EVIDENCE_CATEGORIES).optional(),
    requirementId: id.optional(),
    equipmentId: id.optional(),
    search: z.string().trim().max(100).optional()
  })
  .optional()
  .default({})

export const qmsEvidenceCreateSchema = z.object({
  evidenceCode: z.string().trim().min(2).max(50),
  title: z.string().trim().min(3).max(200),
  category: z.enum(QMS_EVIDENCE_CATEGORIES),
  ownerUserId: id.nullable().optional().default(null),
  approvalStatus: z.enum(QMS_EVIDENCE_STATUSES).default('APPROVED'),
  effectiveDate: optDateStr,
  reviewDate: optDateStr,
  versionLabel: z.string().trim().max(30).default('1.0'),
  notes: z.string().trim().max(1000).default(''),
  linkedDocumentId: id.nullable().optional().default(null),
  linkedCalibrationId: id.nullable().optional().default(null),
  requirementIds: z.array(id).max(50).default([]),
  equipmentIds: z.array(id).max(20).default([]),
  testTypeCodes: z.array(z.string().trim().max(40)).max(25).default([]),
  attachFile: z.boolean().optional().default(false)
})

export const qmsEvidenceUpdateSchema = z.object({
  id,
  title: z.string().trim().min(3).max(200),
  category: z.enum(QMS_EVIDENCE_CATEGORIES),
  approvalStatus: z.enum(QMS_EVIDENCE_STATUSES),
  effectiveDate: optDateStr,
  reviewDate: optDateStr,
  versionLabel: z.string().trim().max(30).default('1.0'),
  notes: z.string().trim().max(1000).default('')
})

export const qmsEvidenceLinkSchema = z.object({
  evidenceId: id,
  targetType: z.enum(['REQUIREMENT', 'EQUIPMENT', 'TEST_TYPE']),
  targetId: id.nullable().optional().default(null),
  targetCode: z.string().trim().max(60).default('')
})

export const qmsEvidenceUnlinkSchema = z.object({
  linkId: id
})
