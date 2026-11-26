import type { TestWorkflowStatus } from './lab'

export type QaTestCategory = 'LAB' | 'FIELD'

export const QA_ACTIONS = [
  'SUBMITTED',
  'REVIEW_STARTED',
  'CORRECTION_REQUESTED',
  'APPROVED',
  'RELEASED',
  'REOPENED'
] as const

export type QaAction = (typeof QA_ACTIONS)[number]

export const QA_ACTION_LABELS: Record<QaAction, string> = {
  SUBMITTED: 'Submitted for review',
  REVIEW_STARTED: 'Review started',
  CORRECTION_REQUESTED: 'Correction requested',
  APPROVED: 'Approved',
  RELEASED: 'Released',
  REOPENED: 'Reopened for revision'
}

export interface QaQueueItem {
  testCategory: QaTestCategory
  testId: number
  projectId: number
  projectReference: string
  projectName: string
  testReference: string
  testTypeCode: string
  testTypeName: string
  targetLabel: string
  standardCode: string
  editionYear: string
  technicianName: string | null
  status: TestWorkflowStatus
  hasCurrentResult: boolean
  updatedAt: string
}

export interface ApprovalRecord {
  id: number
  projectId: number
  testCategory: QaTestCategory
  testId: number
  resultId: number | null
  action: QaAction
  fromStatus: TestWorkflowStatus
  toStatus: TestWorkflowStatus
  comments: string
  selfApprovalException: boolean
  actedById: number
  actedByName: string
  actedAt: string
}
