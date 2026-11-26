export const PROJECT_STATUSES = ['PLANNED', 'ACTIVE', 'ON_HOLD', 'COMPLETED', 'ARCHIVED'] as const
export type ProjectStatus = (typeof PROJECT_STATUSES)[number]
export const PROJECT_STATUS_LABELS: Record<ProjectStatus, string> = {
  PLANNED: 'Planned',
  ACTIVE: 'Active',
  ON_HOLD: 'On hold',
  COMPLETED: 'Completed',
  ARCHIVED: 'Archived'
}

export const PROJECT_TYPES = [
  'Geotechnical Investigation',
  'Materials Testing',
  'Road and Pavement',
  'Building Foundation',
  'Concrete Quality Control',
  'Earthworks',
  'Other'
] as const

export const ASSIGNMENT_ROLES = ['ENGINEER', 'TECHNICIAN'] as const
export type AssignmentRole = (typeof ASSIGNMENT_ROLES)[number]

export const SAMPLE_TYPES = ['DISTURBED', 'UNDISTURBED', 'BULK', 'SPT_SPLIT_SPOON', 'CORE', 'CONCRETE_CUBE', 'WATER', 'OTHER'] as const
export type SampleType = (typeof SAMPLE_TYPES)[number]
export const SAMPLE_TYPE_LABELS: Record<SampleType, string> = {
  DISTURBED: 'Disturbed',
  UNDISTURBED: 'Undisturbed',
  BULK: 'Bulk',
  SPT_SPLIT_SPOON: 'SPT split-spoon',
  CORE: 'Core',
  CONCRETE_CUBE: 'Concrete cube',
  WATER: 'Water',
  OTHER: 'Other'
}

export const SAMPLE_STATUSES = ['REGISTERED', 'IN_TESTING', 'TESTED', 'DISPOSED'] as const
export type SampleStatus = (typeof SAMPLE_STATUSES)[number]
export const SAMPLE_STATUS_LABELS: Record<SampleStatus, string> = {
  REGISTERED: 'Registered',
  IN_TESTING: 'In testing',
  TESTED: 'Tested',
  DISPOSED: 'Disposed'
}

export const ATTACHMENT_ENTITIES = ['PROJECT', 'LOCATION', 'BOREHOLE', 'SAMPLE'] as const
export type AttachmentEntity = (typeof ATTACHMENT_ENTITIES)[number]

export const ATTACHMENT_EXTENSIONS = ['.pdf', '.jpg', '.jpeg', '.png', '.tif', '.tiff', '.csv', '.txt', '.doc', '.docx', '.xls', '.xlsx', '.dwg', '.zip'] as const
export const MAX_ATTACHMENT_BYTES = 50 * 1024 * 1024
