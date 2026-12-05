import type { PermissionKey, RoleName } from './permissions'
import type { LaboratoryProfile } from './laboratoryProfile'
import type { ProjectTestingScheduleItem } from './workflow'

export interface SessionUser {
  id: number
  username: string
  fullName: string
  role: RoleName
  permissions: PermissionKey[]
  organizationId?: number
  laboratoryId?: number
}

export interface UserSignatureProfile {
  signatureDataUrl: string | null
  stampDataUrl: string | null
}

export interface UserRecord {
  id: number
  username: string
  fullName: string
  email: string | null
  role: RoleName
  isActive: boolean
  lastLoginAt: string | null
  createdAt: string
  signatureDataUrl?: string | null
  stampDataUrl?: string | null
  overrides: { permission: PermissionKey; granted: boolean }[]
  permissions: PermissionKey[]
}

export interface AuditEntry {
  id: number
  userId: number | null
  username: string | null
  action: string
  entityType: string | null
  entityId: string | null
  projectId: number | null
  testId: number | null
  previousValue: string | null
  newValue: string | null
  reason: string | null
  createdAt: string
}

export interface AppSettings {
  laboratoryName: string
  laboratoryAddress: string
  sessionTimeoutMinutes: number
  autoBackupEnabled: boolean
  autoBackupIntervalHours: number
  backupRetentionCount: number
  autoUpdateEnabled: boolean
  autoDownloadUpdates: boolean
  updateChannel: 'stable' | 'beta'
  customUpdateFeedUrl: string
  laboratoryStampDataUrl: string
  activeLaboratoryId?: number
  laboratoryProfile?: LaboratoryProfile
}

export interface BackupRecord {
  id: number
  fileName: string
  filePath: string
  sizeBytes: number
  sha256: string
  kind: 'MANUAL' | 'AUTOMATIC' | 'PRE_RESTORE' | 'PRE_MIGRATION' | 'PRE_UPDATE'
  status: 'VERIFIED' | 'FAILED'
  note: string | null
  createdAt: string
  createdBy: string | null
  fileExists: boolean
}

export interface DashboardData {
  projects: { active: number; planned: number; onHold: number; completed: number; archived: number }
  samples: { total: number; awaitingTest: number; inTesting: number; tested: number }
  activeClients: number
  activeUsers: number
  totalUsers: number
  schemaVersion: number
  lastBackupAt: string | null
  dataDirectory: string
  activity: { day: string; count: number }[]
  recent: AuditEntry[]
  auditChainValid: boolean
  testing: {
    labTotal: number
    labPendingQa: number
    labApproved: number
    fieldTotal: number
    fieldPendingQa: number
    fieldApproved: number
    reportsTotal: number
    reportsIssued: number
  }
}

export interface SystemDiagnostics {
  checkedAt: string
  schemaVersion: number
  databaseIntegrity: { ok: boolean; detail: string }
  foreignKeys: { ok: boolean; violationCount: number }
  auditChain: { valid: boolean; checked: number; detail?: string }
  attachments: { total: number; verified: number; missing: number; corrupted: number }
  reports: { totalRevisions: number; verified: number; missing: number; corrupted: number }
  storageBytes: { database: number; backups: number; attachments: number; reports: number; total: number }
  runtime: { appVersion: string; nodeVersion: string; platform: string }
}

import type { AssignmentRole, AttachmentEntity, ProjectStatus, SampleStatus, SampleType } from './projects'

export interface ClientRecord {
  id: number
  name: string
  contactPerson: string
  email: string
  phone: string
  address: string
  notes: string
  isActive: boolean
  projectCount: number
  createdAt: string
}

export interface ProjectSummary {
  id: number
  reference: string
  name: string
  clientId: number
  clientName: string
  location: string
  projectType: string
  status: ProjectStatus
  startDate: string | null
  completionDate: string | null
  consultingEngineerName: string | null
  projectManagerName: string | null
  sampleCount: number
  samplesTested: number
  /** Sample-testing progress: tested samples / non-disposed samples (0 when none). */
  progressPct: number
  /** Overall workflow completion percentage (0..100). */
  workflowProgressPct?: number
  updatedAt: string
}

export interface ProjectDetail extends ProjectSummary {
  description: string
  scopeOfWork?: string
  clientRequirements?: string
  applicableStandards?: string[]
  testingSchedule?: ProjectTestingScheduleItem[]
  projectSpecifications?: string
  organizationId?: number
  laboratoryId?: number
  consultingEngineerId: number | null
  projectManagerId: number | null
  archivedAt: string | null
  assignments: { userId: number; fullName: string; userRole: string; role: AssignmentRole }[]
  counts: { locations: number; boreholes: number; samples: number; attachments: number }
  sampleStatus: Record<SampleStatus, number>
}

export interface AssignableUser {
  id: number
  fullName: string
  role: string
}

export interface LocationRecord {
  id: number
  projectId: number
  name: string
  description: string
  latitude: number | null
  longitude: number | null
  elevationM: number | null
  boreholeCount: number
  sampleCount: number
  createdAt: string
}

export interface BoreholeRecord {
  id: number
  projectId: number
  locationId: number
  locationName: string
  reference: string
  depthM: number
  diameterMm: number | null
  drillingMethod: string
  groundLevelM: number | null
  groundwaterDepthM: number | null
  startDate: string | null
  endDate: string | null
  notes: string
  sampleCount: number
}

export interface SampleRecord {
  id: number
  projectId: number
  projectReference: string
  projectName: string
  reference: string
  locationId: number | null
  locationName: string | null
  boreholeId: number | null
  boreholeReference: string | null
  originFieldTestId?: number | null
  originFieldTestRef?: string | null
  sampleType: SampleType
  depthFromM: number | null
  depthToM: number | null
  dateSampled: string | null
  sampledById: number | null
  sampledByName: string | null
  receivedAt?: string | null
  receivedById?: number | null
  receivedByName?: string | null
  assignedLabUserId?: number | null
  assignedLabUserName?: string | null
  description: string
  storageLocation: string
  status: SampleStatus
  createdAt: string
}

export interface AttachmentRecord {
  id: number
  projectId: number
  entityType: AttachmentEntity
  entityId: number
  entityLabel: string
  fileName: string
  mimeType: string
  sizeBytes: number
  sha256: string
  description: string
  uploadedByName: string | null
  uploadedAt: string
}

/** Uniform IPC envelope: errors never leak stack traces to the renderer. */
export type IpcResult<T> = { ok: true; data: T } | { ok: false; error: { code: string; message: string } }
