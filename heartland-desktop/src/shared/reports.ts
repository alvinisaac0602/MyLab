export const REPORT_KINDS = [
  'INDIVIDUAL_LAB',
  'INDIVIDUAL_FIELD',
  'CONSOLIDATED_PROJECT',
  'COARSE_AGGREGATE_CERTIFICATE',
  'FINE_AGGREGATE_CERTIFICATE',
  'SOIL_SUMMARY',
  'ENGINEERING_ANALYSIS'
] as const
export type ReportKind = (typeof REPORT_KINDS)[number]

export const REPORT_KIND_LABELS: Record<ReportKind, string> = {
  INDIVIDUAL_LAB: 'Individual Laboratory Test Report',
  INDIVIDUAL_FIELD: 'Individual Field Investigation Report',
  CONSOLIDATED_PROJECT: 'Project Test Report / Certificate (Summary Sheet)',
  COARSE_AGGREGATE_CERTIFICATE: 'Coarse Aggregate Test Certificate',
  FINE_AGGREGATE_CERTIFICATE: 'Fine Aggregate Test Certificate',
  SOIL_SUMMARY: 'Soil Test Report / Certificate (Summary Sheet)',
  ENGINEERING_ANALYSIS: 'Engineering Analysis & Technical Assessment Report'
}

export type ReportRevisionStatus = 'DRAFT' | 'ISSUED' | 'SUPERSEDED'

export interface ReportRevisionRecord {
  id: number
  reportId: number
  revisionNo: number
  status: ReportRevisionStatus
  fileName: string
  sizeBytes: number
  sha256: string
  preparedByName: string
  checkedByName: string
  approvedByName: string
  notes: string
  generatedByName: string | null
  generatedAt: string
  issuedByName: string | null
  issuedAt: string | null
}

export interface ReportRecord {
  id: number
  projectId: number
  projectReference: string
  projectName: string
  reportKind: ReportKind
  targetId: number | null
  reportReference: string
  title: string
  createdAt: string
  revisions: ReportRevisionRecord[]
}
