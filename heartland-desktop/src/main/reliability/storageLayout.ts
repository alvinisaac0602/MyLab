import { mkdirSync, rmSync, statfsSync, writeFileSync } from 'node:fs'
import { join, normalize, resolve } from 'node:path'

export interface StorageLayout {
  mode: 'packaged' | 'dev' | 'override' | 'demo'
  userDataDir: string
  sessionDataDir: string
  configDir: string
  dbDir: string
  dbPath: string
  backupDir: string
  attachmentsDir: string
  reportsDir: string
  qmsDir: string
  logsDir: string
  updatesDir: string
  cleanShutdownMarkerPath: string
}

export interface DirectoryCheckResult {
  ok: boolean
  error?: string
  code?: string
}

export interface DiskSpaceResult {
  ok: boolean
  freeBytes: number | null
  detail: string
}

/**
 * Resolves separated storage locations for configuration, database, backups,
 * logs, downloaded updates, and Chromium's volatile session/cache directory.
 *
 * - Packaged installs keep `%APPDATA%\heartland-desktop` for database & records
 *   so existing customer data stays intact across updates.
 * - Chromium `sessionData` caches move to `%LOCALAPPDATA%\Heartland Desktop\SessionCache`.
 * - Development runs (`!isPackaged`) are isolated into `heartland-desktop-dev`
 *   so dev sessions never lock or upgrade the installed app's live database.
 * - Demonstration runs (`demoMode: true`) use `%APPDATA%\mylab-demo\db\mylab-demo.sqlite`
 *   so synthetic demo records never touch or expose production laboratory data.
 */
export function resolveStorageLayout(opts: {
  isPackaged: boolean
  appDataDir: string
  localAppDataDir: string
  overrideUserDataDir?: string
  demoMode?: boolean
}): StorageLayout {
  const mode: StorageLayout['mode'] = opts.overrideUserDataDir
    ? 'override'
    : opts.demoMode
      ? 'demo'
      : opts.isPackaged
        ? 'packaged'
        : 'dev'

  const userDataDir = resolve(
    opts.overrideUserDataDir
      ? opts.overrideUserDataDir
      : opts.demoMode
        ? join(opts.appDataDir, 'mylab-demo')
        : opts.isPackaged
          ? join(opts.appDataDir, 'heartland-desktop')
          : join(opts.appDataDir, 'heartland-desktop-dev')
  )

  const sessionDataDir = resolve(
    opts.overrideUserDataDir
      ? join(userDataDir, 'session-cache')
      : opts.demoMode
        ? join(opts.localAppDataDir, 'MyLab', 'SessionCache-Demo')
        : opts.isPackaged
          ? join(opts.localAppDataDir, 'Heartland Desktop', 'SessionCache')
          : join(opts.localAppDataDir, 'Heartland Desktop', 'SessionCache-Dev')
  )

  const dbDir = join(userDataDir, 'db')
  return {
    mode,
    userDataDir,
    sessionDataDir,
    configDir: join(userDataDir, 'config'),
    dbDir,
    dbPath: join(dbDir, opts.demoMode && !opts.overrideUserDataDir ? 'mylab-demo.sqlite' : 'heartland.sqlite'),
    backupDir: join(userDataDir, 'backups'),
    attachmentsDir: join(userDataDir, 'attachments'),
    reportsDir: join(userDataDir, 'reports'),
    qmsDir: join(userDataDir, 'qms'),
    logsDir: join(userDataDir, 'logs'),
    updatesDir: resolve(
      opts.overrideUserDataDir
        ? join(userDataDir, 'updates-cache')
        : opts.demoMode
          ? join(opts.localAppDataDir, 'mylab-demo-updater')
          : join(opts.localAppDataDir, 'heartland-desktop-updater')
    ),
    cleanShutdownMarkerPath: join(userDataDir, '.clean-shutdown')
  }
}

export function ensureDirectoryWritable(dirPath: string): DirectoryCheckResult {
  const probePath = join(dirPath, `.write-probe-${process.pid}-${Date.now()}`)
  try {
    mkdirSync(dirPath, { recursive: true })
    writeFileSync(probePath, 'ok', 'utf8')
    rmSync(probePath, { force: true })
    return { ok: true }
  } catch (err) {
    const e = err as NodeJS.ErrnoException
    return {
      ok: false,
      error: e.message || `Cannot write to ${dirPath}`,
      code: e.code
    }
  }
}

export function checkFreeDiskSpace(
  dirPath: string,
  minFreeBytes = 50 * 1024 * 1024
): DiskSpaceResult {
  try {
    mkdirSync(dirPath, { recursive: true })
    const stats = statfsSync(dirPath)
    const freeBytes = Number(stats.bavail) * Number(stats.bsize)
    if (!Number.isFinite(freeBytes)) {
      return { ok: true, freeBytes: null, detail: 'Disk space check unavailable on this filesystem' }
    }
    const freeMb = Math.round(freeBytes / (1024 * 1024))
    const reqMb = Math.round(minFreeBytes / (1024 * 1024))
    if (freeBytes < minFreeBytes) {
      return {
        ok: false,
        freeBytes,
        detail: `Low free disk space (${freeMb} MB available; at least ${reqMb} MB recommended)`
      }
    }
    return {
      ok: true,
      freeBytes,
      detail: `${freeMb} MB free disk space available`
    }
  } catch (err) {
    return {
      ok: true,
      freeBytes: null,
      detail: `Skipped disk space check (${(err as Error).message})`
    }
  }
}

export function isPathEqualOrAncestor(candidate: string, protectedPath: string): boolean {
  const a = normalize(resolve(candidate)).toLowerCase()
  const b = normalize(resolve(protectedPath)).toLowerCase()
  return a === b || b.startsWith(a + (a.endsWith('\\') || a.endsWith('/') ? '' : process.platform === 'win32' ? '\\' : '/'))
}

export function applyElectronStoragePaths(
  electronApp: {
    setPath: (name: string, path: string) => void
    setAppLogsPath?: (path?: string) => void
  },
  layout: StorageLayout
): void {
  mkdirSync(layout.userDataDir, { recursive: true })
  mkdirSync(layout.sessionDataDir, { recursive: true })
  mkdirSync(layout.configDir, { recursive: true })
  mkdirSync(layout.dbDir, { recursive: true })
  mkdirSync(layout.backupDir, { recursive: true })
  mkdirSync(layout.logsDir, { recursive: true })

  electronApp.setPath('userData', layout.userDataDir)
  electronApp.setPath('sessionData', layout.sessionDataDir)
  electronApp.setAppLogsPath?.(layout.logsDir)
}
