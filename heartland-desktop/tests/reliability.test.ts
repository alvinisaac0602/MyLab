import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { afterEach, describe, expect, it } from 'vitest'
import {
  checkpointAndCloseDatabase,
  LATEST_SCHEMA_VERSION,
  openDatabase,
  probeDatabaseHealth
} from '../src/main/db/database'
import { inspectCacheHealth, recoverCacheSafely, VOLATILE_CACHE_DIRS } from '../src/main/reliability/cacheRecovery'
import { ReliabilityLogger } from '../src/main/reliability/logger'
import {
  markActiveSessionStarted,
  markCleanShutdown,
  runStartupHealthChecks
} from '../src/main/reliability/startupHealth'
import { resolveStorageLayout } from '../src/main/reliability/storageLayout'
import { createBackup, verifyDatabaseFile } from '../src/main/services/backup'
import { createClient } from '../src/main/services/clients'
import { calculateLabTest, createLabTest, listStandards, saveLabMeasurements } from '../src/main/services/labTests'
import { createProject } from '../src/main/services/projects'
import { createSample } from '../src/main/services/samples'
import {
  compareSemver,
  UpdateManager,
  type DriverReleaseInfo,
  type UpdaterDriver
} from '../src/main/services/updater'
import { makeCtx, seedDirector } from './helpers'

const tempRoots: string[] = []

function makeTempDir(prefix: string): string {
  const dir = mkdtempSync(join(tmpdir(), prefix))
  tempRoots.push(dir)
  return dir
}

afterEach(() => {
  while (tempRoots.length > 0) {
    const dir = tempRoots.pop()
    if (dir && existsSync(dir)) {
      rmSync(dir, { recursive: true, force: true })
    }
  }
})

class MockUpdaterDriver implements UpdaterDriver {
  autoDownload = true
  autoInstallOnAppQuit = false
  allowPrerelease = false
  channel: string | null = null
  handlers = new Map<string, Set<(...args: unknown[]) => void>>()
  checkCalls = 0
  downloadCalls = 0
  quitCalls = 0
  nextRelease: DriverReleaseInfo | null = null
  throwOnCheck: Error | null = null

  setFeedURL(): void {
    /* mock */
  }

  on(event: string, listener: (...args: unknown[]) => void): unknown {
    const set = this.handlers.get(event) ?? new Set()
    set.add(listener)
    this.handlers.set(event, set)
    return this
  }

  emit(event: string, ...args: unknown[]): void {
    for (const h of this.handlers.get(event) ?? []) h(...args)
  }

  async checkForUpdates(): Promise<{ updateInfo?: DriverReleaseInfo } | null> {
    this.checkCalls++
    this.emit('checking-for-update')
    if (this.throwOnCheck) {
      this.emit('error', this.throwOnCheck)
      throw this.throwOnCheck
    }
    if (this.nextRelease) {
      this.emit('update-available', this.nextRelease)
      return { updateInfo: this.nextRelease }
    }
    this.emit('update-not-available', { version: '0.1.5' })
    return null
  }

  async downloadUpdate(): Promise<string[]> {
    this.downloadCalls++
    this.emit('update-downloaded', this.nextRelease ?? { version: '0.1.6' })
    return []
  }

  quitAndInstall(): void {
    this.quitCalls++
  }
}

describe('Reliability, storage separation, cache recovery & diagnostics', () => {
  it('1. isolates packaged, dev, and override storage layouts cleanly', () => {
    const appData = 'C:\\Users\\Test\\AppData\\Roaming'
    const localAppData = 'C:\\Users\\Test\\AppData\\Local'

    const packaged = resolveStorageLayout({
      isPackaged: true,
      appDataDir: appData,
      localAppDataDir: localAppData
    })
    const dev = resolveStorageLayout({
      isPackaged: false,
      appDataDir: appData,
      localAppDataDir: localAppData
    })
    const override = resolveStorageLayout({
      isPackaged: true,
      appDataDir: appData,
      localAppDataDir: localAppData,
      overrideUserDataDir: 'C:\\Temp\\HeartlandIsolated'
    })

    expect(packaged.userDataDir).not.toBe(dev.userDataDir)
    expect(packaged.dbPath).not.toBe(dev.dbPath)
    expect(packaged.sessionDataDir).not.toBe(packaged.userDataDir)
    expect(packaged.sessionDataDir).toContain('SessionCache')
    expect(dev.sessionDataDir).toContain('SessionCache-Dev')
    expect(override.mode).toBe('override')
    expect(override.dbPath).toContain('heartland.sqlite')
  })

  it('2. recreates missing cache and storage directories on clean startup', () => {
    const root = makeTempDir('hr-missing-cache-')
    const layout = resolveStorageLayout({
      isPackaged: true,
      appDataDir: join(root, 'roaming'),
      localAppDataDir: join(root, 'local')
    })
    const logger = new ReliabilityLogger(layout.logsDir)

    const report = runStartupHealthChecks({
      layout,
      logger,
      hasSingleInstanceLock: true,
      minFreeDiskBytes: 1024
    })

    expect(report.ok).toBe(true)
    expect(report.highestSeverity).toBe('OK')
    expect(existsSync(layout.sessionDataDir)).toBe(true)
    expect(existsSync(layout.dbDir)).toBe(true)
    expect(existsSync(layout.backupDir)).toBe(true)
    expect(existsSync(layout.configDir)).toBe(true)
  })

  it('3. clears corrupted volatile Chromium cache safely without touching durable DB or config', () => {
    const root = makeTempDir('hr-corrupt-cache-')
    const layout = resolveStorageLayout({
      isPackaged: true,
      appDataDir: join(root, 'roaming'),
      localAppDataDir: join(root, 'local')
    })
    mkdirSync(layout.sessionDataDir, { recursive: true })
    mkdirSync(layout.dbDir, { recursive: true })
    mkdirSync(layout.configDir, { recursive: true })
    // Place a corrupt file where Chromium expects GPUCache directory
    writeFileSync(join(layout.sessionDataDir, 'GPUCache'), 'corrupt-binary', 'utf8')
    const db = openDatabase(layout.dbPath)
    db.close()
    writeFileSync(join(layout.configDir, 'prefs.json'), '{"ok":true}', 'utf8')

    const logger = new ReliabilityLogger(layout.logsDir)
    const report = runStartupHealthChecks({
      layout,
      logger,
      hasSingleInstanceLock: true,
      minFreeDiskBytes: 1024
    })

    expect(report.ok).toBe(true)
    expect(report.highestSeverity).toBe('RECOVERABLE')
    expect(existsSync(join(layout.sessionDataDir, 'GPUCache'))).toBe(false)
    expect(report.actionsAttempted.some((a) => a.includes('GPUCache'))).toBe(true)
    expect(existsSync(layout.dbPath)).toBe(true)
    expect(readFileSync(join(layout.configDir, 'prefs.json'), 'utf8')).toBe('{"ok":true}')
  })

  it('4. detects other running instance before touching locked cache and uses bounded recovery', () => {
    const root = makeTempDir('hr-locked-cache-')
    const layout = resolveStorageLayout({
      isPackaged: true,
      appDataDir: join(root, 'roaming'),
      localAppDataDir: join(root, 'local')
    })
    mkdirSync(layout.sessionDataDir, { recursive: true })
    const logger = new ReliabilityLogger(layout.logsDir)

    let inspectCalls = 0
    const blocked = recoverCacheSafely({
      sessionDataDir: layout.sessionDataDir,
      protectedDataDirs: [layout.dbDir, layout.backupDir],
      logger,
      hasOtherInstanceRunning: () => true,
      inspectFn: () => {
        inspectCalls++
        return {
          ok: false,
          issues: ['GPUCache: EBUSY resource busy or locked'],
          lockedPaths: [join(layout.sessionDataDir, 'GPUCache')],
          permissionDenied: false
        }
      }
    })
    expect(blocked.status).toBe('BLOCKED_OTHER_INSTANCE')
    expect(inspectCalls).toBe(1)

    let step = 0
    const recovered = recoverCacheSafely({
      sessionDataDir: layout.sessionDataDir,
      protectedDataDirs: [layout.dbDir, layout.backupDir],
      logger,
      hasOtherInstanceRunning: () => false,
      maxAttempts: 1,
      inspectFn: () => {
        step++
        if (step === 1) {
          return {
            ok: false,
            issues: ['Cache corrupted'],
            lockedPaths: [],
            permissionDenied: false
          }
        }
        return { ok: true, issues: [], lockedPaths: [], permissionDenied: false }
      }
    })
    expect(recovered.status).toBe('RECOVERED')
    expect(recovered.attempts).toBe(1)
    expect(VOLATILE_CACHE_DIRS).toContain('GPUCache')
  })

  it('5. flags duplicate instance lock failure as USER_INTERVENTION with dataSafe=true', () => {
    const root = makeTempDir('hr-dup-instance-')
    const layout = resolveStorageLayout({
      isPackaged: true,
      appDataDir: join(root, 'roaming'),
      localAppDataDir: join(root, 'local')
    })
    const logger = new ReliabilityLogger(layout.logsDir)

    const report = runStartupHealthChecks({
      layout,
      logger,
      hasSingleInstanceLock: false,
      minFreeDiskBytes: 1024
    })

    expect(report.ok).toBe(false)
    expect(report.dataSafe).toBe(true)
    expect(report.highestSeverity).toBe('USER_INTERVENTION')
    expect(report.checks.find((c) => c.id === 'single-instance')?.ok).toBe(false)
  })

  it('6. handles missing user config directory cleanly without blocking startup', () => {
    const root = makeTempDir('hr-missing-config-')
    const layout = resolveStorageLayout({
      isPackaged: true,
      appDataDir: join(root, 'roaming'),
      localAppDataDir: join(root, 'local')
    })
    const logger = new ReliabilityLogger(layout.logsDir)

    expect(existsSync(layout.configDir)).toBe(false)
    const report = runStartupHealthChecks({
      layout,
      logger,
      hasSingleInstanceLock: true,
      minFreeDiskBytes: 1024
    })

    expect(report.ok).toBe(true)
    expect(existsSync(layout.configDir)).toBe(true)
  })

  it('7. reports CRITICAL if database path points to an unreadable directory/file lock failure', () => {
    const root = makeTempDir('hr-db-unavail-')
    const layout = resolveStorageLayout({
      isPackaged: true,
      appDataDir: join(root, 'roaming'),
      localAppDataDir: join(root, 'local')
    })
    mkdirSync(layout.dbPath, { recursive: true })
    const logger = new ReliabilityLogger(layout.logsDir)

    const report = runStartupHealthChecks({
      layout,
      logger,
      hasSingleInstanceLock: true,
      minFreeDiskBytes: 1024
    })

    expect(report.ok).toBe(false)
    expect(report.highestSeverity).toBe('CRITICAL')
    expect(report.checks.find((c) => c.id === 'database')?.ok).toBe(false)
  })

  it('8. detects database file corruption cleanly during startup integrity check', () => {
    const root = makeTempDir('hr-db-corrupt-')
    const layout = resolveStorageLayout({
      isPackaged: true,
      appDataDir: join(root, 'roaming'),
      localAppDataDir: join(root, 'local')
    })
    mkdirSync(layout.dbDir, { recursive: true })
    writeFileSync(layout.dbPath, 'this is not a valid sqlite database file at all', 'utf8')
    const logger = new ReliabilityLogger(layout.logsDir)

    const probe = probeDatabaseHealth(layout.dbPath, LATEST_SCHEMA_VERSION, true)
    expect(probe.ok).toBe(false)

    const report = runStartupHealthChecks({
      layout,
      logger,
      hasSingleInstanceLock: true,
      minFreeDiskBytes: 1024
    })
    expect(report.ok).toBe(false)
    expect(report.highestSeverity).toBe('CRITICAL')
  })

  it('9. detects unclean previous shutdown and truncates WAL safely on clean shutdown', () => {
    const root = makeTempDir('hr-wal-shutdown-')
    const layout = resolveStorageLayout({
      isPackaged: true,
      appDataDir: join(root, 'roaming'),
      localAppDataDir: join(root, 'local')
    })
    mkdirSync(layout.dbDir, { recursive: true })
    const db = openDatabase(layout.dbPath)
    db.exec('CREATE TABLE IF NOT EXISTS _wal_probe (id INTEGER PRIMARY KEY, val TEXT)')
    db.prepare('INSERT INTO _wal_probe (val) VALUES (?)').run('persisted-row')

    // Simulate missing clean-shutdown marker from previous crash
    markActiveSessionStarted(layout)
    const logger = new ReliabilityLogger(layout.logsDir)
    const crashReport = runStartupHealthChecks({
      layout,
      logger,
      hasSingleInstanceLock: true,
      minFreeDiskBytes: 1024
    })
    expect(crashReport.uncleanPreviousShutdown).toBe(true)
    expect(crashReport.ok).toBe(true)

    checkpointAndCloseDatabase(db)
    markCleanShutdown(layout)
    expect(existsSync(layout.cleanShutdownMarkerPath)).toBe(true)

    const walPath = `${layout.dbPath}-wal`
    if (existsSync(walPath)) {
      expect(statSync(walPath).size).toBe(0)
    }
    const reopened = openDatabase(layout.dbPath)
    const row = reopened.prepare('SELECT val FROM _wal_probe LIMIT 1').get() as { val: string }
    expect(row.val).toBe('persisted-row')
    reopened.close()
  })

  it('10. validates semver upgrades, rejects downgrades, supports install-on-quit, and logs permission errors', async () => {
    expect(compareSemver('0.1.6', '0.1.5')).toBe(1)
    expect(compareSemver('0.1.5', '0.1.5')).toBe(0)
    expect(compareSemver('0.1.4', '0.1.5')).toBe(-1)

    const { ctx, cleanup } = makeCtx()
    try {
      const director = await seedDirector(ctx)
      const driver = new MockUpdaterDriver()
      const logger = new ReliabilityLogger(join(ctx.dataDir, 'logs'))
      const manager = new UpdateManager(ctx, {
        driver,
        currentVersion: '0.1.5',
        isPackaged: () => true,
        isOnline: () => true,
        broadcast: () => {},
        startupDelayMs: 60_000,
        logger
      })

      // Downgrade check rejected cleanly via minSchemaCompatible=false
      driver.autoDownload = false
      driver.nextRelease = { version: '0.1.4' }
      const downgradeState = await manager.checkForUpdates(director, false)
      expect(downgradeState.minSchemaCompatible).toBe(false)
      expect(downgradeState.compatibilityNote).toMatch(/not newer than installed/i)

      // Compatible upgrade downloaded supports deferred install on quit
      driver.nextRelease = { version: '0.1.6' }
      await manager.checkForUpdates(director, false)
      await manager.downloadUpdate(director)
      manager.setInstallOnQuit(true)
      expect(driver.autoInstallOnAppQuit).toBe(true)

      // Simulated EPERM permission error logged cleanly
      driver.nextRelease = null
      driver.throwOnCheck = new Error('EPERM: Access is denied while updating')
      const errState = await manager.checkForUpdates(director, false)
      expect(errState.status).toBe('ERROR')
      expect(errState.error).toBeTruthy()
      const logs = logger.readRecentLogs(20)
      expect(logs.some((entry) => entry.includes('"category":"updater"'))).toBe(true)
    } finally {
      cleanup()
    }
  })

  it('11. completes startup checks and updater polling safely offline', async () => {
    const { ctx, cleanup } = makeCtx()
    try {
      const director = await seedDirector(ctx)
      const driver = new MockUpdaterDriver()
      const manager = new UpdateManager(ctx, {
        driver,
        currentVersion: '0.1.5',
        isPackaged: () => true,
        isOnline: () => false,
        broadcast: () => {},
        startupDelayMs: 60_000
      })
      const state = await manager.checkForUpdates(director, false)
      expect(state.status).toBe('OFFLINE')
      expect(state.checkQueuedOffline).toBe(true)
      expect(driver.checkCalls).toBe(0)
    } finally {
      cleanup()
    }
  })

  it('12. executes project creation, calculations, and backup completely offline', async () => {
    const { ctx, cleanup } = makeCtx()
    try {
      const director = await seedDirector(ctx)
      const client = createClient(ctx.db, director, { name: 'Ministry of Works' })
      const proj = createProject(ctx.db, director, {
        name: 'Offline Reliability Highway',
        clientId: client.id,
        location: 'Kampala',
        projectType: 'Road and Pavement'
      })
      const sample = createSample(ctx.db, director, {
        projectId: proj.id,
        sampleType: 'BULK',
        description: 'Subgrade trial pit'
      })
      const stdId = listStandards(ctx.db, { testTypeCode: 'MOISTURE_CONTENT' })[0].id
      const test = createLabTest(ctx.db, director, {
        projectId: proj.id,
        sampleId: sample.id,
        testTypeCode: 'MOISTURE_CONTENT',
        standardEditionId: stdId
      })
      saveLabMeasurements(ctx.db, director, {
        id: test.id,
        rawInput: {
          trials: [{ containerId: 'C1', containerMassG: 20, wetSoilPlusContainerG: 130, drySoilPlusContainerG: 120 }]
        }
      })
      const calc = calculateLabTest(ctx.db, director, { id: test.id })
      expect(calc.resultsHistory).toHaveLength(1)

      const backup = await createBackup(ctx, 'MANUAL', director, 'Offline verification backup')
      const check = verifyDatabaseFile(backup.filePath)
      expect(check.ok).toBe(true)
    } finally {
      cleanup()
    }
  })

  it('13. flags insufficient disk space as USER_INTERVENTION before opening app', () => {
    const root = makeTempDir('hr-disk-space-')
    const layout = resolveStorageLayout({
      isPackaged: true,
      appDataDir: join(root, 'roaming'),
      localAppDataDir: join(root, 'local')
    })
    const logger = new ReliabilityLogger(layout.logsDir)

    const report = runStartupHealthChecks({
      layout,
      logger,
      hasSingleInstanceLock: true,
      diskSpaceCheckHook: () => ({
        ok: false,
        freeBytes: 12 * 1024 * 1024,
        detail: 'Only 12 MB free; at least 100 MB recommended.'
      })
    })

    expect(report.ok).toBe(false)
    expect(report.highestSeverity).toBe('USER_INTERVENTION')
    expect(report.checks.find((c) => c.id === 'disk-space')?.ok).toBe(false)
  })

  it('14. reports CRITICAL when required bundled application resources are missing', () => {
    const root = makeTempDir('hr-missing-res-')
    const layout = resolveStorageLayout({
      isPackaged: true,
      appDataDir: join(root, 'roaming'),
      localAppDataDir: join(root, 'local')
    })
    const logger = new ReliabilityLogger(layout.logsDir)

    const report = runStartupHealthChecks({
      layout,
      logger,
      hasSingleInstanceLock: true,
      minFreeDiskBytes: 1024,
      requiredResources: [join(root, 'nonexistent-renderer-index.html')]
    })

    expect(report.ok).toBe(false)
    expect(report.highestSeverity).toBe('CRITICAL')
    expect(report.checks.find((c) => c.id === 'resources')?.ok).toBe(false)
  })

  it('15. guards against forward-version schema mismatch and safely probes database versions', () => {
    const root = makeTempDir('hr-schema-guard-')
    const layout = resolveStorageLayout({
      isPackaged: true,
      appDataDir: join(root, 'roaming'),
      localAppDataDir: join(root, 'local')
    })
    mkdirSync(layout.dbDir, { recursive: true })
    const raw = new DatabaseSync(layout.dbPath)
    raw.exec('PRAGMA user_version = 999')
    raw.close()

    const logger = new ReliabilityLogger(layout.logsDir)
    const report = runStartupHealthChecks({
      layout,
      logger,
      hasSingleInstanceLock: true,
      minFreeDiskBytes: 1024,
      expectedMaxSchemaVersion: LATEST_SCHEMA_VERSION
    })

    expect(report.ok).toBe(false)
    expect(report.highestSeverity).toBe('USER_INTERVENTION')
    expect(report.checks.find((c) => c.id === 'database')?.detail).toContain('newer than this version of Heartland supports')
  })

  it('16. rotates log files at size threshold and redacts secrets in diagnostic exports', () => {
    const root = makeTempDir('hr-logs-export-')
    const logger = new ReliabilityLogger(root, {
      maxFileBytes: 400,
      maxFiles: 3
    })

    for (let i = 0; i < 12; i++) {
      logger.info('startup', 'test-event', `Log entry ${i}`, {
        password: 'super-secret-password',
        token: 'tok_live_123456',
        safeField: `visible-${i}`
      })
    }

    const logFiles = readdirSync(root).filter((f) => f.startsWith('heartland.log'))
    expect(logFiles.length).toBeLessThanOrEqual(3)
    expect(logFiles.length).toBeGreaterThanOrEqual(2)

    const exportPath = join(root, 'diagnostics.json')
    logger.exportDiagnosticReport(exportPath, { appVersion: '0.1.5', session: 'secret-session' })
    const exported = readFileSync(exportPath, 'utf8')
    expect(exported).not.toContain('super-secret-password')
    expect(exported).not.toContain('tok_live_123456')
    expect(exported).not.toContain('secret-session')
    expect(exported).toContain('[REDACTED]')
    expect(exported).toContain('visible-')
    expect(inspectCacheHealth(join(root, 'clean-cache')).ok).toBe(true)
  })
})
