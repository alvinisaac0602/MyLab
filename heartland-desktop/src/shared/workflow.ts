export const WORKFLOW_STAGE_KEYS = [
  'PROJECT_SETUP',
  'FIELD_INVESTIGATIONS',
  'SAMPLE_COLLECTION',
  'LABORATORY_TESTING',
  'QUALITY_ASSURANCE',
  'ENGINEERING_ANALYSIS',
  'FINAL_REPORT'
] as const

export type WorkflowStageKey = (typeof WORKFLOW_STAGE_KEYS)[number]

export interface WorkflowStageDefinition {
  stageNumber: 1 | 2 | 3 | 4 | 5 | 6 | 7
  stageKey: WorkflowStageKey
  title: string
  shortTitle: string
  description: string
}

export const WORKFLOW_STAGES: WorkflowStageDefinition[] = [
  {
    stageNumber: 1,
    stageKey: 'PROJECT_SETUP',
    title: 'Project Setup',
    shortTitle: 'Setup',
    description: 'Project scope, site information, client requirements, applicable standards, specifications and testing schedule.'
  },
  {
    stageNumber: 2,
    stageKey: 'FIELD_INVESTIGATIONS',
    title: 'Field Investigations',
    shortTitle: 'Field',
    description: 'On-site geotechnical & structural investigations (DCP, SPT, FDT, Rebound Hammer) and borehole logging.'
  },
  {
    stageNumber: 3,
    stageKey: 'SAMPLE_COLLECTION',
    title: 'Sample Collection & Registration',
    shortTitle: 'Samples',
    description: 'Register collected samples, assign unique IDs, record depths & origins, and track laboratory receipt.'
  },
  {
    stageNumber: 4,
    stageKey: 'LABORATORY_TESTING',
    title: 'Laboratory Testing',
    shortTitle: 'Lab Tests',
    description: 'Scheduled and sample-linked laboratory tests with measurements, calculations and technician submissions.'
  },
  {
    stageNumber: 5,
    stageKey: 'QUALITY_ASSURANCE',
    title: 'Quality Assurance & Review',
    shortTitle: 'QA Review',
    description: 'Validate calculations, check acceptance criteria, flag non-conformities, review and approve or return for correction.'
  },
  {
    stageNumber: 6,
    stageKey: 'ENGINEERING_ANALYSIS',
    title: 'Engineering Analysis',
    shortTitle: 'Analysis',
    description: 'Combine approved field and lab results for soil classification, specification evaluation and engineer recommendations.'
  },
  {
    stageNumber: 7,
    stageKey: 'FINAL_REPORT',
    title: 'Final Report Generation',
    shortTitle: 'Final Report',
    description: 'Compile consolidated engineering report from approved project data, QA approvals and authorization records.'
  }
]

export const ACTIVITY_CATEGORIES = [
  'SETUP',
  'FIELD',
  'SAMPLING',
  'LABORATORY',
  'QA',
  'ANALYSIS',
  'REPORTING'
] as const
export type ActivityCategory = (typeof ACTIVITY_CATEGORIES)[number]

export const ACTIVITY_CATEGORY_LABELS: Record<ActivityCategory, string> = {
  SETUP: 'Project Setup',
  FIELD: 'Field',
  SAMPLING: 'Sampling',
  LABORATORY: 'Laboratory',
  QA: 'Quality Assurance',
  ANALYSIS: 'Engineering Analysis',
  REPORTING: 'Reporting'
}

export const ACTIVITY_PRIORITIES = ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'] as const
export type ActivityPriority = (typeof ACTIVITY_PRIORITIES)[number]

export const ACTIVITY_STATUSES = [
  'NOT_STARTED',
  'ASSIGNED',
  'IN_PROGRESS',
  'SUBMITTED',
  'UNDER_REVIEW',
  'APPROVED',
  'REJECTED'
] as const
export type ActivityStatus = (typeof ACTIVITY_STATUSES)[number]

export const ACTIVITY_STATUS_LABELS: Record<ActivityStatus, string> = {
  NOT_STARTED: 'Not Started',
  ASSIGNED: 'Assigned',
  IN_PROGRESS: 'In Progress',
  SUBMITTED: 'Submitted',
  UNDER_REVIEW: 'Under Review',
  APPROVED: 'Approved',
  REJECTED: 'Returned for Correction'
}

export const DEPENDENCY_TYPES = ['FINISH_TO_START', 'SAMPLE_REGISTERED', 'FIELD_COMPLETED'] as const
export type DependencyType = (typeof DEPENDENCY_TYPES)[number]

export interface ProjectTestingScheduleItem {
  testCategory: 'FIELD' | 'LABORATORY'
  testTypeCode: string
  standardLabel?: string
  quantity?: number
  notes?: string
}

export interface ActivityDependencyRecord {
  id: number
  activityId: number
  dependsOnActivityId: number
  dependsOnCode: string
  dependsOnName: string
  dependsOnStatus: ActivityStatus
  dependencyType: DependencyType
  satisfied: boolean
}

export interface ActivityReviewRecord {
  id: number
  activityId: number
  action: 'SUBMITTED' | 'REVIEW_STARTED' | 'APPROVED' | 'REJECTED' | 'REOPENED'
  fromStatus: ActivityStatus
  toStatus: ActivityStatus
  comments: string
  rejectionReason: string
  actedBy: number
  actedByName: string
  actedAt: string
}

export interface ActivityAttachmentRecord {
  attachmentId: number
  fileName: string
  entityType: string
  sizeBytes: number
  uploadedAt: string
}

export interface ProjectActivityRecord {
  id: number
  workflowId: number
  stageId: number
  stageNumber: number
  stageKey: WorkflowStageKey
  projectId: number
  activityCode: string
  name: string
  description: string
  category: ActivityCategory
  testTypeCode: string | null
  standardEditionId: number | null
  standardLabel: string
  assignedTechnicianId: number | null
  assignedTechnicianName: string | null
  responsibleEngineerId: number | null
  responsibleEngineerName: string | null
  locationId: number | null
  locationName: string | null
  boreholeId: number | null
  boreholeReference: string | null
  fieldTestId: number | null
  fieldTestReference: string | null
  fieldTestStatus: string | null
  sampleId: number | null
  sampleReference: string | null
  sampleType: string | null
  labTestId: number | null
  labTestReference: string | null
  labTestStatus: string | null
  reportId: number | null
  reportReference: string | null
  startDate: string | null
  dueDate: string | null
  priority: ActivityPriority
  status: ActivityStatus
  observations: string
  resultsSummary: string
  rejectionReason: string
  sortOrder: number
  isAutoGenerated: boolean
  isBlocked: boolean
  blockingReasons: string[]
  dependencies: ActivityDependencyRecord[]
  reviews: ActivityReviewRecord[]
  attachments: ActivityAttachmentRecord[]
  createdAt: string
  updatedAt: string
}

export interface WorkflowStageSummary {
  id: number
  stageNumber: number
  stageKey: WorkflowStageKey
  title: string
  description: string
  isEnabled: boolean
  totalCount: number
  completedCount: number
  inProgressCount: number
  awaitingReviewCount: number
  pendingCount: number
  blockedCount: number
  progressPct: number
  activities: ProjectActivityRecord[]
}

export interface WorkflowHistoryRecord {
  id: number
  projectId: number
  workflowId: number
  activityId: number | null
  activityCode: string | null
  activityName: string | null
  eventType: string
  fromStatus: string | null
  toStatus: string | null
  details: string
  actedBy: number | null
  actedByName: string | null
  actedAt: string
}

export interface NextRecommendedAction {
  activityId: number
  activityCode: string
  activityName: string
  stageNumber: number
  stageKey: WorkflowStageKey
  stageTitle: string
  category: ActivityCategory
  status: ActivityStatus
  actionLabel: string
  rationale: string
  routePath: string | null
}

export interface SyncOutboxSummary {
  pendingCount: number
  exportedCount: number
  syncedCount: number
  failedCount: number
  lastSyncedAt: string | null
}

export interface SyncOutboxItem {
  id: number
  outboxUuid: string
  projectId: number | null
  entityType: string
  entityId: string
  operation: 'CREATE' | 'UPDATE' | 'DELETE' | 'TRANSITION'
  payloadJson: string
  syncStatus: 'PENDING' | 'EXPORTED' | 'SYNCED' | 'FAILED'
  attempts: number
  lastError: string | null
  createdAt: string
  syncedAt: string | null
}

export interface SyncExportBatch {
  batchId: string
  exportedAt: string
  organizationId: number
  laboratoryId: number
  itemCount: number
  sha256: string
  items: SyncOutboxItem[]
}

export interface ProjectWorkflowDashboard {
  workflowId: number
  projectId: number
  organizationId: number
  laboratoryId: number
  templateType: string
  version: number
  status: 'ACTIVE' | 'COMPLETED' | 'ARCHIVED'
  overallCompletionPct: number
  counts: {
    total: number
    completed: number
    pending: number
    inProgress: number
    awaitingReview: number
    blocked: number
  }
  stages: WorkflowStageSummary[]
  nextRecommendedAction: NextRecommendedAction | null
  history: WorkflowHistoryRecord[]
  syncStatus: SyncOutboxSummary
}
