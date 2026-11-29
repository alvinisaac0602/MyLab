export const FRAMEWORK_KINDS = [
  'ACCREDITATION',
  'RECOGNITION',
  'TECHNICAL_STANDARD',
  'REGULATORY',
  'CONTRACTUAL'
] as const
export type FrameworkKind = (typeof FRAMEWORK_KINDS)[number]

export const FRAMEWORK_KIND_LABELS: Record<FrameworkKind, string> = {
  ACCREDITATION: 'Accreditation (e.g. ISO/IEC 17025 / UGANAS)',
  RECOGNITION: 'Laboratory Recognition (e.g. UNBS LRS)',
  TECHNICAL_STANDARD: 'Technical Standard (e.g. US / BS / ASTM)',
  REGULATORY: 'Regulatory Requirement',
  CONTRACTUAL: 'Contractual / Client Specification'
}

export const IMPLEMENTATION_STATUSES = [
  'NOT_ASSESSED',
  'NONCOMPLIANT',
  'PARTIALLY_COMPLIANT',
  'COMPLIANT',
  'NOT_APPLICABLE'
] as const
export type ImplementationStatus = (typeof IMPLEMENTATION_STATUSES)[number]

export const IMPLEMENTATION_STATUS_LABELS: Record<ImplementationStatus, string> = {
  NOT_ASSESSED: 'Not Assessed',
  NONCOMPLIANT: 'Noncompliant',
  PARTIALLY_COMPLIANT: 'Partially Compliant',
  COMPLIANT: 'Compliant',
  NOT_APPLICABLE: 'Not Applicable'
}

export const EFFECTIVENESS_STATUSES = [
  'UNVERIFIED',
  'INTERNALLY_VERIFIED',
  'EXTERNALLY_VERIFIED'
] as const
export type EffectivenessStatus = (typeof EFFECTIVENESS_STATUSES)[number]

export const EFFECTIVENESS_STATUS_LABELS: Record<EffectivenessStatus, string> = {
  UNVERIFIED: 'Unverified',
  INTERNALLY_VERIFIED: 'Internally Verified',
  EXTERNALLY_VERIFIED: 'Externally Verified'
}

export const FORMAL_ASSESSMENT_OUTCOMES = [
  'NOT_ASSESSED',
  'CONFORMING',
  'OBSERVATION',
  'MINOR_NC',
  'MAJOR_NC'
] as const
export type FormalAssessmentOutcome = (typeof FORMAL_ASSESSMENT_OUTCOMES)[number]

export const FORMAL_OUTCOME_LABELS: Record<FormalAssessmentOutcome, string> = {
  NOT_ASSESSED: 'Not Assessed',
  CONFORMING: 'Conforming',
  OBSERVATION: 'Observation / OFI',
  MINOR_NC: 'Minor Nonconformity',
  MAJOR_NC: 'Major Nonconformity'
}

export interface ComplianceFrameworkRecord {
  id: number
  code: string
  name: string
  edition: string
  kind: FrameworkKind
  authority: string
  description: string
  scopeNotes: string
  isApplicable: boolean
  isSystem: boolean
  requirementCount: number
  assessedCount: number
  compliantCount: number
  evidenceBackedCount: number
  createdAt: string
  updatedAt: string
}

export interface LinkedEvidenceRef {
  id: number
  evidenceCode: string
  title: string
  category: QmsEvidenceCategory
  approvalStatus: QmsEvidenceStatus
  fileName: string | null
  reviewDate: string | null
}

export interface ComplianceRequirementRecord {
  id: number
  frameworkId: number
  frameworkCode: string
  frameworkName: string
  frameworkEdition: string
  requirementCode: string
  clauseGroup: string
  clauseRef: string
  title: string
  description: string
  applicableScope: string
  applicableTestCategories: string[]
  requiredEvidence: string
  responsibleDepartment: string
  responsibleUserId: number | null
  responsibleUserName: string | null
  implementationStatus: ImplementationStatus
  effectivenessStatus: EffectivenessStatus
  formalAssessmentOutcome: FormalAssessmentOutcome
  assessmentNotes: string
  identifiedGaps: string
  correctiveActionSummary: string
  lastAssessmentDate: string | null
  reviewDate: string | null
  linkedEvidenceCount: number
  linkedEvidence: LinkedEvidenceRef[]
  updatedAt: string
}

/* ----------------------------- Document Control ----------------------------- */

export const QMS_DOCUMENT_CATEGORIES = [
  'QUALITY_MANUAL',
  'QUALITY_POLICY',
  'SOP',
  'WORK_INSTRUCTION',
  'TESTING_PROCEDURE',
  'EQUIPMENT_OPERATING',
  'EQUIPMENT_MAINTENANCE',
  'CALIBRATION_VERIFICATION',
  'SAMPLING_PROCEDURE',
  'SAFETY_PROCEDURE',
  'FORM_TEMPLATE',
  'RISK_ASSESSMENT',
  'INTERNAL_AUDIT_PROCEDURE',
  'OTHER'
] as const
export type QmsDocumentCategory = (typeof QMS_DOCUMENT_CATEGORIES)[number]

export const QMS_DOCUMENT_CATEGORY_LABELS: Record<QmsDocumentCategory, string> = {
  QUALITY_MANUAL: 'Quality Manual',
  QUALITY_POLICY: 'Quality Policy',
  SOP: 'Standard Operating Procedure (SOP)',
  WORK_INSTRUCTION: 'Work Instruction',
  TESTING_PROCEDURE: 'Testing Procedure',
  EQUIPMENT_OPERATING: 'Equipment Operating Procedure',
  EQUIPMENT_MAINTENANCE: 'Equipment Maintenance Procedure',
  CALIBRATION_VERIFICATION: 'Calibration & Verification Procedure',
  SAMPLING_PROCEDURE: 'Sampling Procedure',
  SAFETY_PROCEDURE: 'Safety Procedure',
  FORM_TEMPLATE: 'Forms & Templates',
  RISK_ASSESSMENT: 'Risk Assessment',
  INTERNAL_AUDIT_PROCEDURE: 'Internal Audit Procedure',
  OTHER: 'Other Controlled Document'
}

export const QMS_REVISION_STATUSES = [
  'DRAFT',
  'SUBMITTED_FOR_REVIEW',
  'REVIEWED',
  'APPROVED',
  'PUBLISHED',
  'SUPERSEDED',
  'WITHDRAWN'
] as const
export type QmsRevisionStatus = (typeof QMS_REVISION_STATUSES)[number]

export const QMS_REVISION_STATUS_LABELS: Record<QmsRevisionStatus, string> = {
  DRAFT: 'Draft',
  SUBMITTED_FOR_REVIEW: 'Submitted for Review',
  REVIEWED: 'Reviewed',
  APPROVED: 'Approved',
  PUBLISHED: 'Published',
  SUPERSEDED: 'Superseded',
  WITHDRAWN: 'Withdrawn'
}

export const QMS_DISTRIBUTION_SCOPES = [
  'ALL_STAFF',
  'ENGINEERS_AND_MANAGERS',
  'TECHNICIANS',
  'DIRECTORS_ONLY'
] as const
export type QmsDistributionScope = (typeof QMS_DISTRIBUTION_SCOPES)[number]

export const QMS_DISTRIBUTION_SCOPE_LABELS: Record<QmsDistributionScope, string> = {
  ALL_STAFF: 'All Laboratory Personnel',
  ENGINEERS_AND_MANAGERS: 'Engineers & Management',
  TECHNICIANS: 'Laboratory & Field Technicians',
  DIRECTORS_ONLY: 'Directors / Quality Management Only'
}

export interface QmsDocumentSummary {
  id: number
  documentNumber: string
  title: string
  category: QmsDocumentCategory
  department: string
  ownerUserId: number | null
  ownerName: string | null
  distributionScope: QmsDistributionScope
  relatedTestTypes: string[]
  relatedRequirementIds: number[]
  isActive: boolean
  latestRevisionId: number | null
  latestRevisionNo: number | null
  latestVersionLabel: string | null
  latestStatus: QmsRevisionStatus | null
  effectiveDate: string | null
  reviewDate: string | null
  publishedRevisionId: number | null
  publishedVersionLabel: string | null
  fileName: string | null
  acknowledgementCount: number
  acknowledgedByCurrentUser: boolean
  createdAt: string
  updatedAt: string
}

export interface QmsDocumentRevisionRecord {
  id: number
  documentId: number
  revisionNo: number
  versionLabel: string
  status: QmsRevisionStatus
  effectiveDate: string | null
  reviewDate: string | null
  changeDescription: string
  fileName: string | null
  mimeType: string | null
  sizeBytes: number | null
  sha256: string | null
  preparedByName: string | null
  preparedAt: string
  reviewedByName: string | null
  reviewedAt: string | null
  approvedByName: string | null
  approvedAt: string | null
  publishedByName: string | null
  publishedAt: string | null
  withdrawnByName: string | null
  withdrawnAt: string | null
}

export interface QmsDocumentAcknowledgementRecord {
  id: number
  revisionId: number
  userId: number
  fullName: string
  username: string
  role: string
  acknowledgedAt: string
  notes: string
}

export interface QmsDocumentDetail extends QmsDocumentSummary {
  revisions: QmsDocumentRevisionRecord[]
  acknowledgements: QmsDocumentAcknowledgementRecord[]
}

/* ----------------------------- Equipment Quality Management ----------------------------- */

export const EQUIPMENT_CATEGORIES = [
  'COMPRESSION_MACHINE',
  'WEIGHING_BALANCE',
  'SIEVES',
  'DRYING_OVEN',
  'CBR_APPARATUS',
  'COMPACTION_EQUIPMENT',
  'PROCTOR_MOULD',
  'PENETROMETER',
  'CONCRETE_TESTING',
  'ENVIRONMENTAL_MONITORING',
  'FIELD_TESTING',
  'OTHER'
] as const
export type EquipmentCategory = (typeof EQUIPMENT_CATEGORIES)[number]

export const EQUIPMENT_CATEGORY_LABELS: Record<EquipmentCategory, string> = {
  COMPRESSION_MACHINE: 'Compression Testing Machine',
  WEIGHING_BALANCE: 'Weighing Balance / Scale',
  SIEVES: 'Test Sieves & Shaker',
  DRYING_OVEN: 'Drying Oven',
  CBR_APPARATUS: 'CBR Testing Apparatus',
  COMPACTION_EQUIPMENT: 'Compaction Rammer / Hammer',
  PROCTOR_MOULD: 'Proctor / Compaction Mould',
  PENETROMETER: 'Cone / Soil Penetrometer',
  CONCRETE_TESTING: 'Concrete Testing Equipment',
  ENVIRONMENTAL_MONITORING: 'Temperature & Humidity Logger',
  FIELD_TESTING: 'Field Testing Equipment (SPT / DCP / FDT)',
  OTHER: 'Other Laboratory Equipment'
}

export const EQUIPMENT_CONDITIONS = ['GOOD', 'FAIR', 'DEGRADED', 'FAULTY'] as const
export type EquipmentCondition = (typeof EQUIPMENT_CONDITIONS)[number]

export const EQUIPMENT_STATUSES = [
  'IN_SERVICE',
  'CALIBRATION_DUE',
  'OUT_OF_SERVICE',
  'UNDER_MAINTENANCE',
  'RETIRED'
] as const
export type EquipmentStatus = (typeof EQUIPMENT_STATUSES)[number]

export const EQUIPMENT_STATUS_LABELS: Record<EquipmentStatus, string> = {
  IN_SERVICE: 'In Service',
  CALIBRATION_DUE: 'Calibration Due',
  OUT_OF_SERVICE: 'Out of Service',
  UNDER_MAINTENANCE: 'Under Maintenance',
  RETIRED: 'Retired'
}

export const EQUIPMENT_RESTRICTION_MODES = ['WARN', 'BLOCK'] as const
export type EquipmentRestrictionMode = (typeof EQUIPMENT_RESTRICTION_MODES)[number]

export type EquipmentComplianceFlag =
  | 'OK'
  | 'CALIBRATION_DUE_SOON'
  | 'CALIBRATION_EXPIRED'
  | 'VERIFICATION_EXPIRED'
  | 'MISSING_CERTIFICATE'
  | 'OUT_OF_SERVICE'
  | 'RETIRED'

export interface EquipmentRecord {
  id: number
  equipmentCode: string
  name: string
  category: EquipmentCategory
  manufacturer: string
  model: string
  serialNumber: string
  location: string
  responsibleUserId: number | null
  responsibleUserName: string | null
  dateAcquired: string | null
  commissioningDate: string | null
  measurementRange: string
  accuracySpec: string
  calibrationIntervalDays: number | null
  lastCalibrationDate: string | null
  nextCalibrationDate: string | null
  verificationIntervalDays: number | null
  lastVerificationDate: string | null
  nextVerificationDate: string | null
  maintenanceIntervalDays: number | null
  nextMaintenanceDate: string | null
  condition: EquipmentCondition
  status: EquipmentStatus
  restrictionMode: EquipmentRestrictionMode
  operatingInstructionsDocId: number | null
  operatingInstructionsDocNo: string | null
  applicableTestTypes: string[]
  notes: string
  complianceFlag: EquipmentComplianceFlag
  warnings: string[]
  hasCalibrationCertificate: boolean
  openIncidentCount: number
  createdAt: string
  updatedAt: string
}

export interface EquipmentCalibrationRecord {
  id: number
  equipmentId: number
  calibrationDate: string
  dueDate: string | null
  provider: string
  certificateNumber: string
  traceabilityNotes: string
  uncertaintyNotes: string
  result: 'PASS' | 'PASS_WITH_ADJUSTMENT' | 'FAIL'
  fileName: string | null
  mimeType: string | null
  sizeBytes: number | null
  sha256: string | null
  recordedByName: string | null
  recordedAt: string
}

export interface EquipmentVerificationRecord {
  id: number
  equipmentId: number
  verificationDate: string
  nextDueDate: string | null
  methodReference: string
  referenceStandard: string
  result: 'PASS' | 'FAIL'
  notes: string
  performedByName: string | null
  recordedByName: string | null
  recordedAt: string
}

export interface EquipmentMaintenanceRecord {
  id: number
  equipmentId: number
  maintenanceType: 'PREVENTIVE' | 'CORRECTIVE' | 'SERVICING'
  maintenanceDate: string
  nextDueDate: string | null
  performedBy: string
  description: string
  status: 'COMPLETED' | 'OPEN'
  recordedByName: string | null
  recordedAt: string
}

export interface AffectedLabTestRef {
  labTestId: number
  testReference: string
  testTypeCode: string
  testDate: string | null
  status: string
  projectReference: string
  sampleReference: string
}

export interface EquipmentIncidentRecord {
  id: number
  equipmentId: number
  reportedDate: string
  description: string
  takenOutOfService: boolean
  affectedFromDate: string | null
  affectedToDate: string | null
  impactReviewStatus: 'PENDING_REVIEW' | 'NO_IMPACT' | 'RETEST_REQUIRED' | 'CLOSED'
  impactAssessmentNotes: string
  reviewedByName: string | null
  reviewedAt: string | null
  reportedByName: string | null
  createdAt: string
  affectedTests: AffectedLabTestRef[]
}

export interface EquipmentDetail extends EquipmentRecord {
  calibrations: EquipmentCalibrationRecord[]
  verifications: EquipmentVerificationRecord[]
  maintenance: EquipmentMaintenanceRecord[]
  incidents: EquipmentIncidentRecord[]
}

export interface LabTestEquipmentRecord {
  linkId: number
  labTestId: number
  equipmentId: number
  equipmentCode: string
  name: string
  category: EquipmentCategory
  status: EquipmentStatus
  restrictionMode: EquipmentRestrictionMode
  nextCalibrationDate: string | null
  nextVerificationDate: string | null
  complianceFlag: EquipmentComplianceFlag
  warnings: string[]
  recordedByName: string | null
  recordedAt: string
}

/* ----------------------------- Evidence Repository ----------------------------- */

export const QMS_EVIDENCE_CATEGORIES = [
  'CALIBRATION_CERTIFICATE',
  'CONTROLLED_DOCUMENT',
  'TRAINING_RECORD',
  'QC_RECORD',
  'AUDIT_EVIDENCE',
  'EQUIPMENT_VERIFICATION',
  'FACILITY_RECORD',
  'EXTERNAL_ASSESSMENT',
  'MANAGEMENT_RECORD',
  'OTHER'
] as const
export type QmsEvidenceCategory = (typeof QMS_EVIDENCE_CATEGORIES)[number]

export const QMS_EVIDENCE_CATEGORY_LABELS: Record<QmsEvidenceCategory, string> = {
  CALIBRATION_CERTIFICATE: 'Calibration Certificate',
  CONTROLLED_DOCUMENT: 'Controlled Document / SOP',
  TRAINING_RECORD: 'Training & Competence Record',
  QC_RECORD: 'Quality Control Record',
  AUDIT_EVIDENCE: 'Audit Evidence',
  EQUIPMENT_VERIFICATION: 'Equipment Verification Record',
  FACILITY_RECORD: 'Facilities & Environmental Record',
  EXTERNAL_ASSESSMENT: 'External Assessment / PT Record',
  MANAGEMENT_RECORD: 'Management & Impartiality Record',
  OTHER: 'Other Compliance Evidence'
}

export const QMS_EVIDENCE_STATUSES = ['DRAFT', 'APPROVED', 'EXPIRED', 'ARCHIVED'] as const
export type QmsEvidenceStatus = (typeof QMS_EVIDENCE_STATUSES)[number]

export interface QmsEvidenceLinkRecord {
  id: number
  evidenceId: number
  targetType: 'REQUIREMENT' | 'EQUIPMENT' | 'TEST_TYPE'
  targetId: number | null
  targetCode: string
  targetLabel: string
  linkedAt: string
}

export interface QmsEvidenceRecord {
  id: number
  evidenceCode: string
  title: string
  category: QmsEvidenceCategory
  ownerUserId: number | null
  ownerName: string | null
  approvalStatus: QmsEvidenceStatus
  effectiveDate: string | null
  reviewDate: string | null
  versionLabel: string
  notes: string
  linkedDocumentId: number | null
  linkedDocumentNo: string | null
  linkedCalibrationId: number | null
  fileName: string | null
  mimeType: string | null
  sizeBytes: number | null
  sha256: string | null
  uploadedByName: string | null
  createdAt: string
  links: QmsEvidenceLinkRecord[]
}

/* ----------------------------- Compliance Dashboard ----------------------------- */

export interface QmsClauseGroupMetric {
  clauseGroup: string
  totalApplicable: number
  withEvidence: number
  compliant: number
  partiallyCompliant: number
  noncompliant: number
  notAssessed: number
}

export interface QmsDashboardSummary {
  frameworkId: number | null
  frameworkName: string
  applicableRequirements: number
  requirementsWithEvidence: number
  evidenceCompletenessPct: number
  implementationCounts: Record<ImplementationStatus, number>
  effectivenessCounts: Record<EffectivenessStatus, number>
  formalOutcomeCounts: Record<FormalAssessmentOutcome, number>
  clauseGroupBreakdown: QmsClauseGroupMetric[]
  documents: {
    totalActive: number
    published: number
    awaitingReviewOrApproval: number
    dueForReviewWithin30Days: number
    overdueReview: number
    pendingAcknowledgementsForUser: number
  }
  equipment: {
    total: number
    inService: number
    outOfService: number
    calibrationDueSoon: number
    calibrationExpired: number
    verificationExpired: number
    missingCertificate: number
    pendingIncidentImpactReviews: number
  }
  evidence: {
    totalRecords: number
    approvedRecords: number
    dueOrExpiredRecords: number
  }
  disclaimer: string
}

export const QMS_FILE_EXTENSIONS = [
  '.pdf',
  '.doc',
  '.docx',
  '.xls',
  '.xlsx',
  '.csv',
  '.txt',
  '.png',
  '.jpg',
  '.jpeg',
  '.tif',
  '.tiff'
] as const

export const MAX_QMS_FILE_BYTES = 50 * 1024 * 1024
