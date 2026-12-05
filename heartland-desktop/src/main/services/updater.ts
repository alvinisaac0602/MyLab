import type { AppContext } from '../context'
import type { Db } from '../db/database'
import { currentSchemaVersion } from '../db/database'
import type { ReliabilityLogger } from '../reliability/logger'
import type { SessionUser } from '@shared/types'
import { UPDATE_STATE_EVENT } from '@shared/channels'
import type {
  MigrationRunRecord,
  UpdateChannel,
  UpdateHistoryRecord,
  UpdateProgress,
  UpdateStateSnapshot
} from '@shared/updates'
import { AppError } from './errors'
import { audit } from './audit'
import { createBackup } from './backup'
import { getSettings } from './settings'

export const DEFAULT_GITHUB_OWNER = 'alvinisaac0602'
export const DEFAULT_GITHUB_REPO = 'MyLab'
const PERIODIC_CHECK_INTERVAL_MS = 4 * 60 * 60 * 1000 // 4 hours
const STARTUP_CHECK_DELAY_MS = 10_000

export interface DriverReleaseInfo {
  version: string
  releaseName?: string | null
  releaseDate?: string | null
  releaseNotes?: string | { version?: string; note?: string | null }[] | null
  minimumSchemaVersion?: number
  maxSchemaVersion?: number
}

export interface UpdaterDriver {
  autoDownload: boolean
  autoInstallOnAppQuit: boolean
  allowPrerelease: boolean
  channel: string | null
  setFeedURL(
    options:
      | { provider: 'github'; owner: string; repo: string; channel?: string }
      | { provider: 'generic'; url: string; channel?: string }
  ): void
  checkForUpdates(): Promise<{ updateInfo?: DriverReleaseInfo } | null>
  downloadUpdate(): Promise<string[]>
  quitAndInstall(isSilent?: boolean, isForceRunAfter?: boolean): void
  on(event: string, listener: (...args: unknown[]) => void): unknown
}

export interface UpdateManagerOptions {
  driver?: UpdaterDriver
  currentVersion?: string
  isPackaged?: () => boolean
  isOnline?: () => boolean
  broadcast?: (state: UpdateStateSnapshot) => void
  startupDelayMs?: number
  checkIntervalMs?: number
  logger?: ReliabilityLogger
}

/** Validates and compares semantic versions (X.Y.Z with optional prerelease tag). */
export function compareSemver(a: string, b: string): number {
  const parse = (raw: string) => {
    const clean = raw.trim().replace(/^v/i, '')
    const m = /^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?$/.exec(clean)
    if (!m) return null
    return { major: Number(m[1]), minor: Number(m[2]), patch: Number(m[3]), pre: m[4] ?? '' }
  }
  const pa = parse(a)
  const pb = parse(b)
  if (!pa || !pb) return Number.NaN
  if (pa.major !== pb.major) return pa.major > pb.major ? 1 : -1
  if (pa.minor !== pb.minor) return pa.minor > pb.minor ? 1 : -1
  if (pa.patch !== pb.patch) return pa.patch > pb.patch ? 1 : -1
  if (pa.pre === pb.pre) return 0
  if (!pa.pre) return 1
  if (!pb.pre) return -1
  return pa.pre > pb.pre ? 1 : -1
}

/** Strips HTML tags/scripts from release notes into clean, safe plain text. */
export function sanitizeReleaseNotes(
  raw: string | { version?: string; note?: string | null }[] | null | undefined
): string {
  if (!raw) return ''
  const stripHtml = (s: string): string =>
    s
      .replace(/<script[\s\S]*?<\/script>/gi, '')
      .replace(/<style[\s\S]*?<\/style>/gi, '')
      .replace(/<li[^>]*>/gi, '\n• ')
      .replace(/<\/(p|div|h[1-6]|li|tr|br)>/gi, '\n')
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<[^>]+>/g, '')
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&#39;/g, "'")
      .replace(/&nbsp;/g, ' ')
      .replace(/\n{3,}/g, '\n\n')
      .trim()

  if (typeof raw === 'string') return stripHtml(raw)
  if (Array.isArray(raw)) {
    return raw
      .map((item) => {
        const body = stripHtml(item.note ?? '')
        if (!body) return ''
        return item.version ? `v${item.version}\n${body}` : body
      })
      .filter(Boolean)
      .join('\n\n')
  }
  return ''
}

function formatUpdaterError(message: string): string {
  const conciseMessage = message.replace(/\s+Headers:\s*\{[\s\S]*$/i, '').trim()
  if (
    /\b404\b/.test(conciseMessage) &&
    /https:\/\/github\.com\/[^/\s]+\/[^/\s]+\/releases\.atom/i.test(conciseMessage)
  ) {
    return 'GitHub returned 404 for its release feed. The repository may be private, have no published releases, or have an incorrect owner/repository setting. Publish a release from a public repository or configure a public HTTPS update server.'
  }
  if (/EACCES|EPERM|access is denied|elevation|Program Files/i.test(conciseMessage)) {
    return `Windows prevented replacing installed application files (${conciseMessage}). Your database is safe — download and run the latest installer directly or retry as Administrator.`
  }
  return conciseMessage || 'Update check failed.'
}

function getElectronApp(): { getVersion?: () => string; isPackaged?: boolean } | null {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const electron = require('electron') as { app?: { getVersion?: () => string; isPackaged?: boolean } }
    return electron.app ?? null
  } catch {
    return null
  }
}

function defaultIsOnline(): boolean {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const electron = require('electron') as { net?: { isOnline?: () => boolean } }
    if (electron.net?.isOnline) return electron.net.isOnline()
  } catch {
    /* non-Electron test environment */
  }
  return true
}

function defaultBroadcast(state: UpdateStateSnapshot): void {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const electron = require('electron') as {
      BrowserWindow?: { getAllWindows: () => { isDestroyed: () => boolean; webContents: { send: (ch: string, d: unknown) => void } }[] }
    }
    for (const win of electron.BrowserWindow?.getAllWindows() ?? []) {
      if (!win.isDestroyed()) win.webContents.send(UPDATE_STATE_EVENT, state)
    }
  } catch {
    /* non-Electron test environment */
  }
}

function createElectronUpdaterDriver(): UpdaterDriver {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { autoUpdater } = require('electron-updater') as { autoUpdater: UpdaterDriver }
  return autoUpdater
}

export function listUpdateHistory(db: Db, limit = 50): UpdateHistoryRecord[] {
  const hasTable = db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='update_history'").get()
  if (!hasTable) return []
  const rows = db
    .prepare('SELECT * FROM update_history ORDER BY id DESC LIMIT ?')
    .all(Math.max(1, Math.min(200, limit))) as unknown as {
    id: number
    event_type: string
    from_version: string
    to_version: string | null
    channel: UpdateChannel
    release_notes: string
    status: 'INFO' | 'SUCCESS' | 'FAILED'
    error_message: string | null
    acted_by: string | null
    created_at: string
  }[]

  return rows.map((r) => ({
    id: r.id,
    eventType: r.event_type,
    fromVersion: r.from_version,
    toVersion: r.to_version,
    channel: r.channel,
    releaseNotes: r.release_notes,
    status: r.status,
    errorMessage: r.error_message ? formatUpdaterError(r.error_message) : null,
    actedBy: r.acted_by,
    createdAt: r.created_at
  }))
}

export function listMigrationRuns(db: Db, limit = 50): MigrationRunRecord[] {
  const hasTable = db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='schema_migration_runs'").get()
  if (!hasTable) return []
  const rows = db
    .prepare('SELECT * FROM schema_migration_runs ORDER BY id DESC LIMIT ?')
    .all(Math.max(1, Math.min(200, limit))) as unknown as {
    id: number
    from_version: number
    to_version: number
    app_version: string
    status: 'SUCCEEDED' | 'FAILED' | 'ROLLED_BACK'
    backup_path: string | null
    backup_sha256: string | null
    integrity_ok: number
    error_message: string | null
    duration_ms: number
    executed_at: string
  }[]

  return rows.map((r) => ({
    id: r.id,
    fromVersion: r.from_version,
    toVersion: r.to_version,
    appVersion: r.app_version,
    status: r.status,
    backupPath: r.backup_path,
    backupSha256: r.backup_sha256,
    integrityOk: !!r.integrity_ok,
    errorMessage: r.error_message,
    durationMs: r.duration_ms,
    executedAt: r.executed_at
  }))
}

export class UpdateManager {
  private readonly driver: UpdaterDriver | null
  private readonly isPackagedFn: () => boolean
  private readonly isOnlineFn: () => boolean
  private readonly broadcastFn: (state: UpdateStateSnapshot) => void
  private readonly startupDelayMs: number
  private readonly checkIntervalMs: number
  private readonly logger?: ReliabilityLogger
  private startupTimer: ReturnType<typeof setTimeout> | null = null
  private periodicTimer: ReturnType<typeof setInterval> | null = null
  private state: UpdateStateSnapshot
  private checkInFlight = false
  private downloadInFlight = false

  constructor(
    private readonly ctx: AppContext,
    options: UpdateManagerOptions = {}
  ) {
    const app = getElectronApp()
    const currentVersion = options.currentVersion ?? app?.getVersion?.() ?? '0.1.0'
    this.isPackagedFn = options.isPackaged ?? (() => !!app?.isPackaged)
    this.isOnlineFn = options.isOnline ?? defaultIsOnline
    this.broadcastFn = options.broadcast ?? defaultBroadcast
    this.startupDelayMs = options.startupDelayMs ?? STARTUP_CHECK_DELAY_MS
    this.checkIntervalMs = options.checkIntervalMs ?? PERIODIC_CHECK_INTERVAL_MS
    this.logger = options.logger

    const s = getSettings(ctx.db)
    const online = this.isOnlineFn()
    this.state = {
      status: !this.isPackagedFn() && !options.driver ? 'DISABLED_IN_DEV' : online ? 'IDLE' : 'OFFLINE',
      currentVersion,
      latestVersion: null,
      releaseName: null,
      releaseDate: null,
      releaseNotes: '',
      channel: s.updateChannel,
      feedSource: s.customUpdateFeedUrl || `GitHub Releases (${DEFAULT_GITHUB_OWNER}/${DEFAULT_GITHUB_REPO})`,
      autoUpdateEnabled: s.autoUpdateEnabled,
      autoDownloadUpdates: s.autoDownloadUpdates,
      isOnline: online,
      checkQueuedOffline: false,
      lastCheckedAt: null,
      lastSuccessfulCheckAt: null,
      downloadProgress: null,
      error: null,
      canInstallNow: false,
      minSchemaCompatible: true,
      compatibilityNote: null
    }

    if (options.driver) {
      this.driver = options.driver
    } else if (this.isPackagedFn()) {
      this.driver = createElectronUpdaterDriver()
    } else {
      this.driver = null
    }

    if (this.driver) {
      this.bindDriverEvents(this.driver)
      this.applySettings()
    }
  }

  getState(): UpdateStateSnapshot {
    const s = getSettings(this.ctx.db)
    this.state = {
      ...this.state,
      isOnline: this.isOnlineFn(),
      autoUpdateEnabled: s.autoUpdateEnabled,
      autoDownloadUpdates: s.autoDownloadUpdates,
      channel: s.updateChannel,
      feedSource: s.customUpdateFeedUrl || `GitHub Releases (${DEFAULT_GITHUB_OWNER}/${DEFAULT_GITHUB_REPO})`
    }
    return { ...this.state }
  }

  applySettings(): void {
    const s = getSettings(this.ctx.db)
    if (s.customUpdateFeedUrl && !/^https:\/\/[^\s]+$/i.test(s.customUpdateFeedUrl)) {
      throw new AppError('VALIDATION', 'Custom update server URL must use HTTPS (https://...)')
    }

    this.state.autoUpdateEnabled = s.autoUpdateEnabled
    this.state.autoDownloadUpdates = s.autoDownloadUpdates
    this.state.channel = s.updateChannel
    this.state.feedSource = s.customUpdateFeedUrl || `GitHub Releases (${DEFAULT_GITHUB_OWNER}/${DEFAULT_GITHUB_REPO})`

    if (this.driver) {
      // Never silently install/restart while lab staff are working; download explicitly & prompt cleanly.
      this.driver.autoDownload = false
      this.driver.autoInstallOnAppQuit = false
      this.driver.allowPrerelease = s.updateChannel === 'beta'
      this.driver.channel = s.updateChannel === 'beta' ? 'beta' : 'latest'

      if (s.customUpdateFeedUrl) {
        this.driver.setFeedURL({
          provider: 'generic',
          url: s.customUpdateFeedUrl,
          channel: s.updateChannel === 'beta' ? 'beta' : 'latest'
        })
      } else {
        this.driver.setFeedURL({
          provider: 'github',
          owner: DEFAULT_GITHUB_OWNER,
          repo: DEFAULT_GITHUB_REPO,
          channel: s.updateChannel === 'beta' ? 'beta' : 'latest'
        })
      }
    }
    this.emit()
  }

  start(): void {
    const s = getSettings(this.ctx.db)
    if (!this.driver) return
    if (s.autoUpdateEnabled) {
      this.startupTimer = setTimeout(() => {
        void this.checkForUpdates(null, true)
      }, this.startupDelayMs)
    }
    this.periodicTimer = setInterval(() => {
      const cfg = getSettings(this.ctx.db)
      if (!cfg.autoUpdateEnabled) return
      if (this.isOnlineFn()) {
        if (this.state.checkQueuedOffline || !this.state.canInstallNow) {
          void this.checkForUpdates(null, true)
        }
      } else {
        this.markOfflineQueued()
      }
    }, this.checkIntervalMs)
  }

  dispose(): void {
    if (this.startupTimer) {
      clearTimeout(this.startupTimer)
      this.startupTimer = null
    }
    if (this.periodicTimer) {
      clearInterval(this.periodicTimer)
      this.periodicTimer = null
    }
  }

  async notifyOnline(): Promise<UpdateStateSnapshot> {
    const online = this.isOnlineFn()
    this.state.isOnline = online
    if (online && this.state.status === 'OFFLINE') {
      this.state.status = 'IDLE'
    }
    this.emit()

    if (online && this.state.checkQueuedOffline && getSettings(this.ctx.db).autoUpdateEnabled) {
      return this.checkForUpdates(null, true)
    }
    return this.getState()
  }

  async checkForUpdates(actor: SessionUser | null, isAutomatic = false): Promise<UpdateStateSnapshot> {
    if (this.checkInFlight) return this.getState()

    if (!this.driver) {
      this.state = {
        ...this.state,
        status: 'DISABLED_IN_DEV',
        error: isAutomatic ? null : 'Live updates are only active in packaged installer builds.'
      }
      this.emit()
      return this.getState()
    }

    const online = this.isOnlineFn()
    this.state.isOnline = online
    if (!online) {
      this.markOfflineQueued()
      return this.getState()
    }

    this.applySettings()
    this.checkInFlight = true
    this.state = {
      ...this.state,
      status: 'CHECKING',
      checkQueuedOffline: false,
      lastCheckedAt: new Date().toISOString(),
      error: null
    }
    this.emit()

    try {
      await this.driver.checkForUpdates()
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      this.handleUpdaterError(msg, actor?.username ?? (isAutomatic ? 'auto-check' : 'system'))
    } finally {
      this.checkInFlight = false
    }
    return this.getState()
  }

  async downloadUpdate(actor: SessionUser | null): Promise<UpdateStateSnapshot> {
    if (this.downloadInFlight || this.state.canInstallNow) return this.getState()
    if (!this.driver) {
      throw new AppError('CONFLICT', 'Update download is only available in packaged builds')
    }
    if (!this.isOnlineFn()) {
      this.markOfflineQueued()
      throw new AppError('CONFLICT', 'Cannot download updates while offline. Check will resume automatically when online.')
    }
    if (!this.state.minSchemaCompatible) {
      throw new AppError('CONFLICT', this.state.compatibilityNote ?? 'Update is not compatible with this database version')
    }

    this.downloadInFlight = true
    this.state = {
      ...this.state,
      status: 'DOWNLOADING',
      error: null,
      downloadProgress: this.state.downloadProgress ?? { percent: 0, bytesPerSecond: 0, transferred: 0, total: 0 }
    }
    this.emit()

    try {
      await this.driver.downloadUpdate()
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      this.handleUpdaterError(msg, actor?.username ?? 'system')
    } finally {
      this.downloadInFlight = false
    }
    return this.getState()
  }

  async installAndRestart(actor: SessionUser): Promise<{ installing: boolean; backupFile: string }> {
    if (!this.driver) {
      throw new AppError('CONFLICT', 'Install & Restart is only available in packaged builds')
    }
    if (!this.state.canInstallNow || this.state.status !== 'DOWNLOADED') {
      throw new AppError('CONFLICT', 'No downloaded update is ready to install')
    }
    if (!this.state.minSchemaCompatible) {
      throw new AppError('CONFLICT', this.state.compatibilityNote ?? 'Release failed compatibility check')
    }

    const backup = await createBackup(
      this.ctx,
      'PRE_UPDATE',
      { id: actor.id, username: actor.username },
      `Automatic snapshot before installing v${this.state.latestVersion ?? 'next'}`
    )

    this.recordHistory({
      eventType: 'INSTALL_INITIATED',
      fromVersion: this.state.currentVersion,
      toVersion: this.state.latestVersion,
      channel: this.state.channel,
      releaseNotes: this.state.releaseNotes,
      status: 'SUCCESS',
      errorMessage: null,
      actedBy: actor.username
    })

    audit(this.ctx.db, {
      userId: actor.id,
      username: actor.username,
      action: 'APP_UPDATE_INSTALL',
      entityType: 'update_history',
      newValue: {
        fromVersion: this.state.currentVersion,
        toVersion: this.state.latestVersion,
        channel: this.state.channel,
        preUpdateBackup: backup.fileName
      }
    })

    this.logger?.info('updater', 'install_initiated', `Installing update v${this.state.latestVersion ?? 'next'}`, {
      fromVersion: this.state.currentVersion,
      toVersion: this.state.latestVersion,
      preUpdateBackup: backup.fileName
    })

    // Dispose timers and flush/close SQLite before quitting so the installer never races open file locks.
    this.dispose()
    try {
      this.ctx.close()
    } catch {
      /* already closed */
    }

    this.driver.quitAndInstall(false, true)
    return { installing: true, backupFile: backup.fileName }
  }

  /** Optionally defer installation until normal app exit once downloaded and verified compatible. */
  setInstallOnQuit(enabled: boolean): void {
    if (!this.driver) return
    this.driver.autoInstallOnAppQuit =
      Boolean(enabled) && this.state.status === 'DOWNLOADED' && this.state.minSchemaCompatible
    this.logger?.info('updater', 'install_on_quit_changed', `Deferred install on quit: ${this.driver.autoInstallOnAppQuit}`)
  }

  private bindDriverEvents(driver: UpdaterDriver): void {
    driver.on('checking-for-update', () => {
      this.state = {
        ...this.state,
        status: 'CHECKING',
        lastCheckedAt: new Date().toISOString(),
        error: null
      }
      this.emit()
    })

    driver.on('update-available', (rawInfo) => {
      const info = rawInfo as DriverReleaseInfo
      const now = new Date().toISOString()
      const notes = sanitizeReleaseNotes(info?.releaseNotes)
      const compat = this.evaluateCompatibility(info)

      this.state = {
        ...this.state,
        status: 'UPDATE_AVAILABLE',
        latestVersion: info?.version ?? null,
        releaseName: info?.releaseName ?? (info?.version ? `Heartland Desktop v${info.version}` : null),
        releaseDate: info?.releaseDate ?? null,
        releaseNotes: notes,
        lastCheckedAt: now,
        lastSuccessfulCheckAt: now,
        checkQueuedOffline: false,
        canInstallNow: false,
        error: null,
        minSchemaCompatible: compat.ok,
        compatibilityNote: compat.note
      }
      this.emit()

      this.recordHistory({
        eventType: 'UPDATE_AVAILABLE',
        fromVersion: this.state.currentVersion,
        toVersion: this.state.latestVersion,
        channel: this.state.channel,
        releaseNotes: notes,
        status: 'INFO',
        errorMessage: null,
        actedBy: 'system'
      })

      if (getSettings(this.ctx.db).autoDownloadUpdates && compat.ok) {
        void this.downloadUpdate(null)
      }
    })

    driver.on('update-not-available', (rawInfo) => {
      const info = rawInfo as DriverReleaseInfo | undefined
      const now = new Date().toISOString()
      this.state = {
        ...this.state,
        status: 'UP_TO_DATE',
        latestVersion: info?.version ?? this.state.currentVersion,
        lastCheckedAt: now,
        lastSuccessfulCheckAt: now,
        checkQueuedOffline: false,
        downloadProgress: null,
        canInstallNow: false,
        error: null,
        minSchemaCompatible: true,
        compatibilityNote: null
      }
      this.emit()
    })

    driver.on('download-progress', (rawProg) => {
      const p = rawProg as Partial<UpdateProgress>
      this.downloadInFlight = true
      this.state = {
        ...this.state,
        status: 'DOWNLOADING',
        error: null,
        downloadProgress: {
          percent: Math.min(100, Math.max(0, Number(p.percent ?? 0))),
          bytesPerSecond: Number(p.bytesPerSecond ?? 0),
          transferred: Number(p.transferred ?? 0),
          total: Number(p.total ?? 0)
        }
      }
      this.emit()
    })

    driver.on('update-downloaded', (rawInfo) => {
      const info = rawInfo as DriverReleaseInfo | undefined
      this.downloadInFlight = false
      const notes = sanitizeReleaseNotes(info?.releaseNotes) || this.state.releaseNotes
      this.state = {
        ...this.state,
        status: 'DOWNLOADED',
        latestVersion: info?.version ?? this.state.latestVersion,
        releaseNotes: notes,
        downloadProgress: {
          percent: 100,
          bytesPerSecond: 0,
          transferred: this.state.downloadProgress?.total ?? 0,
          total: this.state.downloadProgress?.total ?? 0
        },
        canInstallNow: true,
        error: null
      }
      this.emit()

      this.logger?.info('updater', 'update_downloaded', `Downloaded verified update v${this.state.latestVersion ?? 'unknown'}`, {
        fromVersion: this.state.currentVersion,
        toVersion: this.state.latestVersion
      })

      this.recordHistory({
        eventType: 'UPDATE_DOWNLOADED',
        fromVersion: this.state.currentVersion,
        toVersion: this.state.latestVersion,
        channel: this.state.channel,
        releaseNotes: notes,
        status: 'SUCCESS',
        errorMessage: null,
        actedBy: 'system'
      })
    })

    driver.on('error', (err) => {
      const msg = err instanceof Error ? err.message : String(err)
      this.handleUpdaterError(msg, 'system')
    })
  }

  private evaluateCompatibility(info: DriverReleaseInfo | undefined): { ok: boolean; note: string | null } {
    if (!info?.version) return { ok: true, note: null }
    const cmp = compareSemver(info.version, this.state.currentVersion)
    if (Number.isNaN(cmp)) {
      return {
        ok: false,
        note: `Update release metadata returned an invalid version string ("${info.version}").`
      }
    }
    if (cmp <= 0) {
      return {
        ok: false,
        note: `Update v${info.version} is not newer than installed v${this.state.currentVersion}; downgrades are blocked automatically.`
      }
    }
    try {
      const schemaVer = currentSchemaVersion(this.ctx.db)
      if (info.minimumSchemaVersion != null && schemaVer < info.minimumSchemaVersion) {
        return {
          ok: false,
          note: `Update v${info.version} requires database schema v${info.minimumSchemaVersion} (current: v${schemaVer}). Install the intermediate release first.`
        }
      }
      if (info.maxSchemaVersion != null && schemaVer > info.maxSchemaVersion) {
        return {
          ok: false,
          note: `Current database schema v${schemaVer} is newer than v${info.version} supports (max v${info.maxSchemaVersion}).`
        }
      }
    } catch {
      /* ignore if db closed */
    }
    return { ok: true, note: null }
  }

  private markOfflineQueued(): void {
    this.state = {
      ...this.state,
      isOnline: false,
      status: 'OFFLINE',
      checkQueuedOffline: true,
      error: null
    }
    this.emit()
  }

  private handleUpdaterError(msg: string, actor: string): void {
    this.checkInFlight = false
    this.downloadInFlight = false
    if (!this.isOnlineFn()) {
      this.markOfflineQueued()
      return
    }
    const safeMessage = formatUpdaterError(msg)
    this.logger?.error('updater', 'updater_error', safeMessage, {
      fromVersion: this.state.currentVersion,
      toVersion: this.state.latestVersion
    })
    this.state = {
      ...this.state,
      status: 'ERROR',
      error: safeMessage,
      canInstallNow: false
    }
    this.emit()

    this.recordHistory({
      eventType: 'UPDATE_ERROR',
      fromVersion: this.state.currentVersion,
      toVersion: this.state.latestVersion,
      channel: this.state.channel,
      releaseNotes: '',
      status: 'FAILED',
      errorMessage: safeMessage,
      actedBy: actor
    })
  }

  private recordHistory(entry: {
    eventType: string
    fromVersion: string
    toVersion: string | null
    channel: UpdateChannel
    releaseNotes: string
    status: 'INFO' | 'SUCCESS' | 'FAILED'
    errorMessage: string | null
    actedBy: string | null
  }): void {
    try {
      const hasTable = this.ctx.db
        .prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='update_history'")
        .get()
      if (!hasTable) return
      this.ctx.db
        .prepare(
          `INSERT INTO update_history
           (event_type, from_version, to_version, channel, release_notes, status, error_message, acted_by)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          entry.eventType,
          entry.fromVersion,
          entry.toVersion,
          entry.channel,
          entry.releaseNotes,
          entry.status,
          entry.errorMessage,
          entry.actedBy
        )
    } catch {
      /* never crash on history write if DB closed during shutdown */
    }
  }

  private emit(): void {
    this.broadcastFn({ ...this.state })
  }
}
