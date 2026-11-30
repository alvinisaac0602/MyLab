export type UpdateChannel = 'stable' | 'beta'

export type UpdateStatus =
  | 'IDLE'
  | 'OFFLINE'
  | 'CHECKING'
  | 'UPDATE_AVAILABLE'
  | 'UP_TO_DATE'
  | 'DOWNLOADING'
  | 'DOWNLOADED'
  | 'ERROR'
  | 'DISABLED_IN_DEV'

export interface UpdateProgress {
  percent: number
  bytesPerSecond: number
  transferred: number
  total: number
}

export interface UpdateStateSnapshot {
  status: UpdateStatus
  currentVersion: string
  latestVersion: string | null
  releaseName: string | null
  releaseDate: string | null
  releaseNotes: string
  channel: UpdateChannel
  feedSource: string
  autoUpdateEnabled: boolean
  autoDownloadUpdates: boolean
  isOnline: boolean
  checkQueuedOffline: boolean
  lastCheckedAt: string | null
  lastSuccessfulCheckAt: string | null
  downloadProgress: UpdateProgress | null
  error: string | null
  canInstallNow: boolean
  minSchemaCompatible: boolean
  compatibilityNote: string | null
}

export interface UpdateHistoryRecord {
  id: number
  eventType: string
  fromVersion: string
  toVersion: string | null
  channel: UpdateChannel
  releaseNotes: string
  status: 'INFO' | 'SUCCESS' | 'FAILED'
  errorMessage: string | null
  actedBy: string | null
  createdAt: string
}

export interface MigrationRunRecord {
  id: number
  fromVersion: number
  toVersion: number
  appVersion: string
  status: 'SUCCEEDED' | 'FAILED' | 'ROLLED_BACK'
  backupPath: string | null
  backupSha256: string | null
  integrityOk: boolean
  errorMessage: string | null
  durationMs: number
  executedAt: string
}
