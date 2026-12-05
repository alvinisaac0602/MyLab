import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { LATEST_SCHEMA_VERSION, probeDatabaseHealth } from '../db/database'
import { recoverCacheSafely, type CacheInspectionResult } from './cacheRecovery'
import type { ReliabilityLogger } from './logger'
import { checkFreeDiskSpace, ensureDirectoryWritable, type StorageLayout } from './storageLayout'

export type HealthSeverity = 'OK' | 'RECOVERABLE' | 'USER_INTERVENTION' | 'CRITICAL'

export interface HealthCheckItem {
  id: string
  label: string
  severity: HealthSeverity
  ok: boolean
  detail: string
}

export interface StartupHealthReport {
  checkedAt: string
  ok: boolean
  highestSeverity: HealthSeverity
  dataSafe: boolean
  uncleanPreviousShutdown: boolean
  storageMode: StorageLayout['mode']
  userDataDir: string
  sessionDataDir: string
  logsDir: string
  dbPath: string
  checks: HealthCheckItem[]
  actionsAttempted: string[]
  userSummary: string
  recommendedAction: string
}

const RANK: Record<HealthSeverity, number> = {
  OK: 0,
  RECOVERABLE: 1,
  USER_INTERVENTION: 2,
  CRITICAL: 3
}

function worst(a: HealthSeverity, b: HealthSeverity): HealthSeverity {
  return RANK[b] > RANK[a] ? b : a
}

export function markActiveSessionStarted(layout: StorageLayout): void {
  try {
    rmSync(layout.cleanShutdownMarkerPath, { force: true })
  } catch {
    /* ignore */
  }
}

export function markCleanShutdown(layout: StorageLayout): void {
  try {
    mkdirSync(layout.userDataDir, { recursive: true })
    writeFileSync(layout.cleanShutdownMarkerPath, new Date().toISOString(), 'utf8')
  } catch {
    /* ignore */
  }
}

export function runStartupHealthChecks(opts: {
  layout: StorageLayout
  logger: ReliabilityLogger
  hasSingleInstanceLock: boolean
  requiredResources?: string[]
  minFreeDiskBytes?: number
  expectedMaxSchemaVersion?: number
  hasOtherInstanceRunning?: () => boolean
  cacheInspectHook?: (dir: string) => CacheInspectionResult
  diskSpaceCheckHook?: (dir: string, minBytes: number) => { ok: boolean; freeBytes: number | null; detail: string }
}): StartupHealthReport {
  const { layout, logger } = opts
  const checks: HealthCheckItem[] = []
  const actionsAttempted: string[] = []
  let highest: HealthSeverity = 'OK'
  let dataSafe = true

  const record = (item: HealthCheckItem) => {
    checks.push(item)
    highest = worst(highest, item.severity)
  }

  // 1. Single-instance protection status
  if (!opts.hasSingleInstanceLock) {
    record({
      id: 'single-instance',
      label: 'Single Instance Lock',
      severity: 'USER_INTERVENTION',
      ok: false,
      detail: 'Another copy of Heartland Desktop is already running.'
    })
  } else {
    record({
      id: 'single-instance',
      label: 'Single Instance Lock',
      severity: 'OK',
      ok: true,
      detail: 'Exclusive application instance lock acquired'
    })
  }

  // 2. Application resources existence
  const missingResources = (opts.requiredResources ?? []).filter((p) => !existsSync(p))
  if (missingResources.length > 0) {
    record({
      id: 'resources',
      label: 'Application Resources',
      severity: 'CRITICAL',
      ok: false,
      detail: `Required application files are missing: ${missingResources.join(', ')}`
    })
    logger.error('startup', 'missing_resources', 'Missing required application bundle resources', {
      missingResources
    })
  } else {
    record({
      id: 'resources',
      label: 'Application Resources',
      severity: 'OK',
      ok: true,
      detail: 'Core desktop bundle resources verified'
    })
  }

  // 3. Separated application storage directories & write permissions
  const requiredDirs = [
    { key: 'userData', label: 'Application Data Directory', path: layout.userDataDir },
    { key: 'config', label: 'Configuration Directory', path: layout.configDir },
    { key: 'dbDir', label: 'Database Directory', path: layout.dbDir },
    { key: 'backupDir', label: 'Backup Directory', path: layout.backupDir },
    { key: 'logsDir', label: 'Logs Directory', path: layout.logsDir }
  ]
  const dirFailures: string[] = []
  for (const d of requiredDirs) {
    const res = ensureDirectoryWritable(d.path)
    if (!res.ok) {
      dirFailures.push(`${d.label} (${d.path}): ${res.error}`)
      logger.error('permissions', 'directory_not_writable', `Directory not writable: ${d.path}`, {
        key: d.key,
        code: res.code,
        error: res.error
      })
    }
  }
  if (dirFailures.length > 0) {
    record({
      id: 'directories',
      label: 'Storage Permissions',
      severity: 'USER_INTERVENTION',
      ok: false,
      detail: dirFailures.join('; ')
    })
  } else {
    record({
      id: 'directories',
      label: 'Storage Permissions',
      severity: 'OK',
      ok: true,
      detail: 'All separated storage directories are created and writable'
    })
  }

  // 4. Free disk space check
  const diskHook = opts.diskSpaceCheckHook ?? checkFreeDiskSpace
  const minBytes = opts.minFreeDiskBytes ?? 50 * 1024 * 1024
  const disk = diskHook(layout.userDataDir, minBytes)
  if (!disk.ok) {
    record({
      id: 'disk-space',
      label: 'Disk Space',
      severity: 'USER_INTERVENTION',
      ok: false,
      detail: disk.detail
    })
    logger.warn('startup', 'low_disk_space', disk.detail, { freeBytes: disk.freeBytes })
  } else {
    record({
      id: 'disk-space',
      label: 'Disk Space',
      severity: 'OK',
      ok: true,
      detail: disk.detail
    })
  }

  // 5. Chromium session cache health + automatic bounded cache recovery
  const cacheRecovery = recoverCacheSafely({
    sessionDataDir: layout.sessionDataDir,
    protectedDataDirs: [layout.dbDir, layout.backupDir, layout.configDir, layout.reportsDir, layout.attachmentsDir, layout.qmsDir],
    logger,
    hasOtherInstanceRunning: opts.hasOtherInstanceRunning,
    maxAttempts: 1,
    inspectFn: opts.cacheInspectHook
  })

  if (cacheRecovery.status === 'HEALTHY') {
    record({
      id: 'cache',
      label: 'Browser Session Cache',
      severity: 'OK',
      ok: true,
      detail: cacheRecovery.detail
    })
  } else if (cacheRecovery.status === 'RECOVERED') {
    actionsAttempted.push(`Automatic cache recovery cleaned volatile folders: ${cacheRecovery.clearedDirs.join(', ') || 'recreated cache directory'}`)
    record({
      id: 'cache',
      label: 'Browser Session Cache',
      severity: 'RECOVERABLE',
      ok: true,
      detail: cacheRecovery.detail
    })
  } else if (cacheRecovery.status === 'BLOCKED_OTHER_INSTANCE' || cacheRecovery.status === 'PERMISSION_DENIED') {
    record({
      id: 'cache',
      label: 'Browser Session Cache',
      severity: 'USER_INTERVENTION',
      ok: false,
      detail: cacheRecovery.detail
    })
  } else {
    record({
      id: 'cache',
      label: 'Browser Session Cache',
      severity: 'CRITICAL',
      ok: false,
      detail: cacheRecovery.detail
    })
  }

  // 6. Unexpected shutdown detection (if a DB already exists without .clean-shutdown marker)
  const dbAlreadyExists = existsSync(layout.dbPath)
  const hadCleanMarker = existsSync(layout.cleanShutdownMarkerPath)
  let uncleanPreviousShutdown = false
  if (dbAlreadyExists && !hadCleanMarker) {
    uncleanPreviousShutdown = true
    const errLogPath = join(layout.dbDir, 'last-migration-error.json')
    let extraNote = ''
    if (existsSync(errLogPath)) {
      try {
        const parsed = JSON.parse(readFileSync(errLogPath, 'utf8')) as { error?: string }
        if (parsed.error) extraNote = ` (Previous migration note: ${parsed.error})`
      } catch {
        /* ignore */
      }
    }
    actionsAttempted.push('Detected an unexpected previous shutdown — running full SQLite integrity verification.')
    logger.warn('shutdown', 'unclean_shutdown_detected', `Previous session did not record a clean shutdown${extraNote}`, {
      dbPath: layout.dbPath
    })
    record({
      id: 'shutdown-state',
      label: 'Previous Session Shutdown',
      severity: 'RECOVERABLE',
      ok: true,
      detail: `Recovered from an unexpected previous shutdown; running full database integrity check${extraNote}.`
    })
  } else {
    record({
      id: 'shutdown-state',
      label: 'Previous Session Shutdown',
      severity: 'OK',
      ok: true,
      detail: dbAlreadyExists ? 'Clean previous shutdown verified' : 'First-time launch'
    })
  }

  // 7. Database connectivity, schema compatibility, integrity & writeability
  const dbProbe = probeDatabaseHealth(
    layout.dbPath,
    opts.expectedMaxSchemaVersion ?? LATEST_SCHEMA_VERSION,
    uncleanPreviousShutdown
  )
  if (!dbProbe.ok) {
    if (dbProbe.incompatibleSchema) {
      record({
        id: 'database',
        label: 'Database Compatibility',
        severity: 'USER_INTERVENTION',
        ok: false,
        detail: dbProbe.detail
      })
    } else if (!dbProbe.integrityOk) {
      dataSafe = false
      record({
        id: 'database',
        label: 'Database Integrity',
        severity: 'CRITICAL',
        ok: false,
        detail: dbProbe.detail
      })
    } else {
      record({
        id: 'database',
        label: 'Database Access',
        severity: 'CRITICAL',
        ok: false,
        detail: dbProbe.detail
      })
    }
    logger.error('database', 'startup_db_probe_failed', dbProbe.detail, {
      dbPath: layout.dbPath,
      schemaVersion: dbProbe.schemaVersion,
      incompatibleSchema: dbProbe.incompatibleSchema,
      integrityOk: dbProbe.integrityOk,
      writable: dbProbe.writable
    })
  } else {
    record({
      id: 'database',
      label: 'Database Integrity & Access',
      severity: 'OK',
      ok: true,
      detail: dbProbe.detail
    })
  }

  // Build plain-English summary & recommended next action
  let userSummary = 'All Heartland startup checks passed.'
  let recommendedAction = 'Proceed normally into Heartland Desktop.'

  const failingChecks = checks.filter((c) => !c.ok)
  if (failingChecks.length > 0) {
    const first = failingChecks[0]
    userSummary = first.detail
    if (first.id === 'single-instance' || cacheRecovery.status === 'BLOCKED_OTHER_INSTANCE') {
      recommendedAction = 'Close all open or background Heartland Desktop windows (check Windows Task Manager if needed), then click Retry Startup.'
    } else if (first.id === 'database' && dbProbe.incompatibleSchema) {
      recommendedAction = 'Install and open the newest Heartland Desktop release compatible with your laboratory database, then click Retry Startup.'
    } else if (first.id === 'database' && !dbProbe.integrityOk) {
      recommendedAction = 'Do NOT overwrite your database. Export Diagnostic Logs for support or restore from your latest verified backup in the backups folder.'
    } else if (first.id === 'resources') {
      recommendedAction = 'Reinstall Heartland Desktop using the latest Windows installer to restore missing program files (your database and reports will stay intact).'
    } else if (first.id === 'disk-space') {
      recommendedAction = 'Free up at least 100 MB on the Windows system drive, then click Retry Startup.'
    } else if (first.id === 'directories' || first.id === 'cache') {
      recommendedAction = 'Ensure your Windows user account has write permission to AppData and LocalAppData, and check whether antivirus software is blocking cache creation.'
    } else {
      recommendedAction = 'Export Diagnostic Logs and contact technical support before modifying any files.'
    }
  } else if (uncleanPreviousShutdown || cacheRecovery.status === 'RECOVERED') {
    userSummary = 'Heartland automatically recovered temporary files and verified your laboratory database.'
  }

  logger.info('startup', 'health_check_completed', `Startup health check finished: ${highest}`, {
    highestSeverity: highest,
    dataSafe,
    uncleanPreviousShutdown,
    mode: layout.mode,
    actionsAttempted
  })

  return {
    checkedAt: new Date().toISOString(),
    ok: highest === 'OK' || highest === 'RECOVERABLE',
    highestSeverity: highest,
    dataSafe,
    uncleanPreviousShutdown,
    storageMode: layout.mode,
    userDataDir: layout.userDataDir,
    sessionDataDir: layout.sessionDataDir,
    logsDir: layout.logsDir,
    dbPath: layout.dbPath,
    checks,
    actionsAttempted,
    userSummary,
    recommendedAction
  }
}
