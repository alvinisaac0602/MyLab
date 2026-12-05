import { afterEach, describe, expect, it, vi } from 'vitest'
import { EventEmitter } from 'node:events'
import { existsSync, mkdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { makeCtx, seedDirector, seedUser } from './helpers'
import { currentSchemaVersion, initDatabase, migrate, openDatabase } from '../src/main/db/database'
import { migrations } from '../src/main/db/migrations'
import { createClient } from '../src/main/services/clients'
import { createProject } from '../src/main/services/projects'
import { createSample } from '../src/main/services/samples'
import { listBackups, verifyBackup } from '../src/main/services/backup'
import { requirePermission } from '../src/main/services/permissions'
import { DEFAULT_SETTINGS, getSettings, updateSettings } from '../src/main/services/settings'
import { settingsSchema } from '../src/shared/schemas'
import {
  UpdateManager,
  listMigrationRuns,
  listUpdateHistory,
  sanitizeReleaseNotes,
  type DriverReleaseInfo,
  type UpdaterDriver
} from '../src/main/services/updater'

class MockUpdaterDriver extends EventEmitter implements UpdaterDriver {
  autoDownload = true
  autoInstallOnAppQuit = true
  allowPrerelease = false
  channel: string | null = null
  feedHistory: unknown[] = []
  checkCalls = 0
  downloadCalls = 0
  quitCalls: { isSilent?: boolean; isForceRunAfter?: boolean }[] = []
  nextCheckBehavior: (() => Promise<void>) | null = null
  nextDownloadBehavior: (() => Promise<void>) | null = null

  setFeedURL(opts: unknown): void {
    this.feedHistory.push(opts)
  }

  async checkForUpdates(): Promise<{ updateInfo?: DriverReleaseInfo } | null> {
    this.checkCalls++
    this.emit('checking-for-update')
    if (this.nextCheckBehavior) await this.nextCheckBehavior()
    return null
  }

  async downloadUpdate(): Promise<string[]> {
    this.downloadCalls++
    if (this.nextDownloadBehavior) await this.nextDownloadBehavior()
    return ['Heartland-Desktop-0.2.0-win-x64.exe']
  }

  quitAndInstall(isSilent?: boolean, isForceRunAfter?: boolean): void {
    this.quitCalls.push({ isSilent, isForceRunAfter })
  }
}

const cleanups: (() => void)[] = []
afterEach(() => {
  while (cleanups.length > 0) cleanups.pop()?.()
})

describe('Database migration safety, pre-migration backups & rollback', () => {
  it('initializes fresh v16 installation cleanly with update & migration tracking tables', () => {
    const t = makeCtx()
    cleanups.push(t.cleanup)
    const tables = t.ctx.db
      .prepare(
        "SELECT name FROM sqlite_master WHERE type='table' AND name IN ('backup_records','schema_migration_runs','update_history')"
      )
      .all() as { name: string }[]
    expect(tables).toHaveLength(3)
    expect(currentSchemaVersion(t.ctx.db)).toBe(migrations[migrations.length - 1].version)
    expect(t.ctx.db.prepare('PRAGMA integrity_check').all()).toEqual([{ integrity_check: 'ok' }])
    expect(t.ctx.db.prepare('PRAGMA foreign_key_check').all()).toEqual([])
  })

  it('preserves report history and accepts summary report kinds when upgrading v16', () => {
    const t = makeCtx()
    cleanups.push(t.cleanup)
    const dir = join(t.ctx.dataDir, 'upgrade-v16-certificate')
    const dbPath = join(dir, 'heartland.sqlite')
    const backupDir = join(dir, 'backups')
    mkdirSync(dir, { recursive: true })
    mkdirSync(backupDir, { recursive: true })

    const old = openDatabase(dbPath)
    for (const migration of migrations.filter((item) => item.version <= 16)) old.exec(migration.sql)
    old.exec('PRAGMA user_version = 16')
    old.exec(`
      INSERT INTO clients (id, name) VALUES (1, 'Existing Client');
      INSERT INTO projects (id, reference, name, client_id, location, project_type)
      VALUES (1, 'PRJ-0001', 'Existing Project', 1, 'Kampala', 'Road and Pavement');
      INSERT INTO reports (id, project_id, report_kind, report_reference, title)
      VALUES (1, 1, 'CONSOLIDATED_PROJECT', 'RPT-0001', 'Existing Consolidated Report');
      INSERT INTO report_revisions (
        id, report_id, revision_no, file_name, stored_name, size_bytes, sha256, prepared_by_name
      ) VALUES (1, 1, 1, 'existing.pdf', 'existing.pdf', 1234, 'sha256', 'Existing Analyst');
    `)
    old.close()

    const upgraded = initDatabase(dbPath, { dbPath, backupDir, appVersion: '0.1.6' })
    try {
      expect(currentSchemaVersion(upgraded)).toBe(migrations[migrations.length - 1].version)
      expect(
        upgraded.prepare('SELECT report_kind, report_reference, title FROM reports WHERE id = 1').get()
      ).toEqual({
        report_kind: 'CONSOLIDATED_PROJECT',
        report_reference: 'RPT-0001',
        title: 'Existing Consolidated Report'
      })
      expect(
        upgraded.prepare('SELECT report_id, revision_no, stored_name, sha256 FROM report_revisions WHERE id = 1').get()
      ).toEqual({ report_id: 1, revision_no: 1, stored_name: 'existing.pdf', sha256: 'sha256' })

      const insertReport = upgraded.prepare(`
        INSERT INTO reports (project_id, report_kind, report_reference, title)
        VALUES (?, ?, ?, ?)
      `)
      insertReport.run(1, 'COARSE_AGGREGATE_CERTIFICATE', 'RPT-0002', 'Coarse Aggregate Certificate')
      insertReport.run(1, 'FINE_AGGREGATE_CERTIFICATE', 'RPT-0003', 'Fine Aggregate Certificate')
      insertReport.run(1, 'SOIL_SUMMARY', 'RPT-0004', 'Soil Laboratory Summary')
      expect(
        upgraded.prepare('SELECT report_kind FROM reports WHERE id IN (2, 3, 4) ORDER BY id').all()
      ).toEqual([
        { report_kind: 'COARSE_AGGREGATE_CERTIFICATE' },
        { report_kind: 'FINE_AGGREGATE_CERTIFICATE' },
        { report_kind: 'SOIL_SUMMARY' }
      ])
      expect(upgraded.prepare('PRAGMA foreign_key_check').all()).toEqual([])
    } finally {
      upgraded.close()
    }
  })

  it('backs up before multi-version migration (v7 -> latest), preserves laboratory records, and logs migration run', () => {
    const t = makeCtx()
    cleanups.push(t.cleanup)
    const dir = join(t.ctx.dataDir, 'upgrade-v7')
    const dbPath = join(dir, 'heartland.sqlite')
    const backupDir = join(dir, 'backups')
    mkdirSync(dir, { recursive: true })
    mkdirSync(backupDir, { recursive: true })

    // Create a populated v7 database with client + project records
    const old = openDatabase(dbPath)
    for (let i = 0; i < 7; i++) old.exec(migrations[i].sql)
    old.exec('PRAGMA user_version = 7')
    old.exec(`
      INSERT INTO clients (id, name) VALUES (1, 'Ministry of Works');
      INSERT INTO projects (id, reference, name, client_id, location, project_type)
      VALUES (1, 'PRJ-0001', 'Kampala Highway Rehabilitation', 1, 'Kampala', 'Road and Pavement');
    `)
    old.close()

    const upgraded = initDatabase(dbPath, { dbPath, backupDir, appVersion: '0.2.0' })
    try {
      expect(currentSchemaVersion(upgraded)).toBe(migrations[migrations.length - 1].version)

      // Existing customer records preserved
      const proj = upgraded.prepare('SELECT reference, name FROM projects WHERE id = 1').get() as {
        reference: string
        name: string
      }
      expect(proj).toEqual({ reference: 'PRJ-0001', name: 'Kampala Highway Rehabilitation' })

      // Migration run recorded & pre-migration backup snapshot exists
      const runs = listMigrationRuns(upgraded)
      expect(runs).toHaveLength(1)
      expect(runs[0].fromVersion).toBe(7)
      expect(runs[0].toVersion).toBe(migrations[migrations.length - 1].version)
      expect(runs[0].appVersion).toBe('0.2.0')
      expect(runs[0].integrityOk).toBe(true)
      expect(runs[0].backupPath).toBeTruthy()
      expect(existsSync(runs[0].backupPath!)).toBe(true)

      const preMigBackups = listBackups(upgraded).filter((b) => b.kind === 'PRE_MIGRATION')
      expect(preMigBackups).toHaveLength(1)
      expect(preMigBackups[0].status).toBe('VERIFIED')
    } finally {
      upgraded.close()
    }
  })

  it('automatically rolls back from pre-migration backup when a migration fails without losing existing data', async () => {
    const t = makeCtx()
    cleanups.push(t.cleanup)
    const dir = await seedDirector(t.ctx)
    const client = createClient(t.ctx.db, dir, { name: 'Uganda National Roads Authority' })
    const proj = createProject(t.ctx.db, dir, {
      name: 'Entebbe Express Overlay',
      clientId: client.id,
      location: 'Entebbe',
      projectType: 'Road and Pavement'
    })
    createSample(t.ctx.db, dir, { projectId: proj.id, sampleType: 'BULK', description: 'Subbase gravel' })

    const dbPath = t.ctx.dbPath
    const backupDir = t.ctx.backupDir
    const preVersion = currentSchemaVersion(t.ctx.db)
    t.ctx.close()

    const failingMigrations = [
      ...migrations,
      {
        version: preVersion + 1,
        name: 'broken_future_migration',
        sql: `
          DELETE FROM samples;
          CREATE TABLE broken_table (id INTEGER PRIMARY KEY);
          SELECT * FROM nonexistent_table_to_trigger_abort;
        `
      }
    ]

    const reopenAttempt = openDatabase(dbPath)
    expect(() =>
      migrate(reopenAttempt, { dbPath, backupDir, appVersion: '9.9.9', migrationsList: failingMigrations })
    ).toThrow(/Rolled back cleanly to pre-migration backup/)

    // Error log diagnostic written
    const errLogPath = join(join(t.ctx.dataDir, 'db'), 'last-migration-error.json')
    expect(existsSync(errLogPath)).toBe(true)
    const errInfo = JSON.parse(readFileSync(errLogPath, 'utf8')) as { fromVersion: number; rolledBackToBackup: string }
    expect(errInfo.fromVersion).toBe(preVersion)
    expect(existsSync(errInfo.rolledBackToBackup)).toBe(true)

    // Reopen on current app version -> all customer projects and samples intact!
    t.ctx.reopen()
    expect(currentSchemaVersion(t.ctx.db)).toBe(preVersion)
    const survivingSamples = t.ctx.db.prepare('SELECT description FROM samples WHERE project_id = ?').all(proj.id) as {
      description: string
    }[]
    expect(survivingSamples.map((s) => s.description)).toEqual(['Subbase gravel'])
  })
})

describe('Remote auto-updater, offline support, security, and pre-update backups', () => {
  it('supports offline startup without blocking and runs queued check once connectivity returns', async () => {
    const t = makeCtx()
    cleanups.push(t.cleanup)
    let online = false
    const driver = new MockUpdaterDriver()
    driver.nextCheckBehavior = async () => {
      driver.emit('update-not-available', { version: '0.1.0' })
    }

    const mgr = new UpdateManager(t.ctx, {
      driver,
      currentVersion: '0.1.0',
      isPackaged: () => true,
      isOnline: () => online
    })

    expect(driver.autoDownload).toBe(false)
    expect(driver.autoInstallOnAppQuit).toBe(false)

    // Startup automatic check while offline
    const offlineState = await mgr.checkForUpdates(null, true)
    expect(offlineState.status).toBe('OFFLINE')
    expect(offlineState.isOnline).toBe(false)
    expect(offlineState.checkQueuedOffline).toBe(true)
    expect(driver.checkCalls).toBe(0)

    // Existing database operations remain completely unblocked offline
    const dir = await seedDirector(t.ctx)
    expect(getSettings(t.ctx.db).autoUpdateEnabled).toBe(true)
    expect(dir.role).toBe('DIRECTOR')

    // Connectivity returns -> queued check fires automatically
    online = true
    const onlineState = await mgr.notifyOnline()
    expect(driver.checkCalls).toBe(1)
    expect(onlineState.status).toBe('UP_TO_DATE')
    expect(onlineState.checkQueuedOffline).toBe(false)
    expect(onlineState.lastSuccessfulCheckAt).toBeTruthy()
    mgr.dispose()
  })

  it('explains GitHub release-feed 404s without exposing response headers in update history', async () => {
    const t = makeCtx()
    cleanups.push(t.cleanup)
    const driver = new MockUpdaterDriver()
    driver.nextCheckBehavior = async () => {
      driver.emit(
        'error',
        new Error(
          '404 "method: GET url: https://github.com/alvinisaac0602/MyLab/releases.atom\n\nPlease double check that your authentication token is correct. Headers: { "set-cookie": ["_gh_sess=sensitive-value"] }'
        )
      )
    }

    const mgr = new UpdateManager(t.ctx, {
      driver,
      currentVersion: '0.1.0',
      isPackaged: () => true,
      isOnline: () => true
    })

    const state = await mgr.checkForUpdates(null)
    t.ctx.db
      .prepare(
        `INSERT INTO update_history
         (event_type, from_version, to_version, channel, release_notes, status, error_message, acted_by)
         VALUES ('UPDATE_ERROR', '0.1.0', NULL, 'stable', '', 'FAILED', ?, 'system')`
      )
      .run(
        '404 "method: GET url: https://github.com/alvinisaac0602/MyLab/releases.atom Headers: { "set-cookie": ["_gh_sess=old-sensitive-value"] }'
      )
    const history = listUpdateHistory(t.ctx.db)
    const errorMessage = history[0].errorMessage ?? ''
    expect(state.status).toBe('ERROR')
    expect(state.error).toContain('repository may be private')
    expect(state.error).toContain('public HTTPS update server')
    expect(state.error).not.toContain('sensitive-value')
    expect(errorMessage).toBe(state.error)
    expect(errorMessage).not.toContain('Headers:')
    expect(history.every((entry) => !entry.errorMessage?.includes('sensitive-value'))).toBe(true)
    mgr.dispose()
  })

  it('handles release notes sanitization, beta vs stable channels, HTTPS validation, interrupted download recovery, and pre-update backup install', async () => {
    const t = makeCtx()
    cleanups.push(t.cleanup)
    const dir = await seedDirector(t.ctx)
    const tech = await seedUser(t.ctx, dir, 'tech1', 'TECHNICIAN')

    // Non-HTTPS custom update server URL must be rejected
    expect(() => settingsSchema.parse({ ...DEFAULT_SETTINGS, customUpdateFeedUrl: 'http://insecure.local/updates' })).toThrow(/HTTPS/)
    expect(() =>
      settingsSchema.parse({ ...DEFAULT_SETTINGS, customUpdateFeedUrl: 'https://updates.heartlandengineeringltd.com/desktop' })
    ).not.toThrow()

    // Permissions: technician cannot modify update settings
    expect(() => requirePermission(tech, 'settings.manage')).toThrow(/permission/)

    // Director switches to Beta channel + custom HTTPS feed
    updateSettings(t.ctx.db, dir, {
      ...DEFAULT_SETTINGS,
      updateChannel: 'beta',
      autoDownloadUpdates: false,
      customUpdateFeedUrl: 'https://releases.heartlandengineeringltd.com/desktop'
    })

    const driver = new MockUpdaterDriver()
    const broadcasts: string[] = []
    const mgr = new UpdateManager(t.ctx, {
      driver,
      currentVersion: '0.1.0',
      isPackaged: () => true,
      isOnline: () => true,
      broadcast: (s) => broadcasts.push(s.status)
    })

    expect(driver.allowPrerelease).toBe(true)
    expect(driver.channel).toBe('beta')
    expect(driver.feedHistory[0]).toEqual({
      provider: 'generic',
      url: 'https://releases.heartlandengineeringltd.com/desktop',
      channel: 'beta'
    })

    // Discover update with HTML/script release notes -> sanitized cleanly
    driver.nextCheckBehavior = async () => {
      driver.emit('update-available', {
        version: '0.2.0-beta.1',
        releaseNotes: '<p>Added FDT Certificate</p><script>alert(1)</script><ul><li>Tray 1 &amp; 2 support</li></ul>'
      })
    }
    const found = await mgr.checkForUpdates(tech, false)
    expect(found.status).toBe('UPDATE_AVAILABLE')
    expect(found.latestVersion).toBe('0.2.0-beta.1')
    expect(found.releaseNotes).toContain('Added FDT Certificate')
    expect(found.releaseNotes).toContain('• Tray 1 & 2 support')
    expect(found.releaseNotes).not.toContain('<script>')
    expect(found.releaseNotes).not.toContain('alert(1)')
    expect(sanitizeReleaseNotes([{ version: '0.2.0', note: '<p>Hello &amp; Welcome</p>' }])).toBe('v0.2.0\nHello & Welcome')

    // Simulate interrupted download -> safe error recovery
    driver.nextDownloadBehavior = async () => {
      driver.emit('download-progress', { percent: 42, bytesPerSecond: 120_000, transferred: 420_000, total: 1_000_000 })
      throw new Error('ECONNRESET: download stream interrupted')
    }
    const failed = await mgr.downloadUpdate(tech)
    expect(failed.status).toBe('ERROR')
    expect(failed.error).toContain('ECONNRESET')
    expect(failed.latestVersion).toBe('0.2.0-beta.1') // retains version for retry

    // Retry download -> completes cleanly
    driver.nextDownloadBehavior = async () => {
      driver.emit('download-progress', { percent: 100, bytesPerSecond: 250_000, transferred: 1_000_000, total: 1_000_000 })
      driver.emit('update-downloaded', { version: '0.2.0-beta.1' })
    }
    const ready = await mgr.downloadUpdate(tech)
    expect(ready.status).toBe('DOWNLOADED')
    expect(ready.canInstallNow).toBe(true)

    // History captured available -> error -> downloaded
    const histBeforeInstall = listUpdateHistory(t.ctx.db)
    expect(histBeforeInstall.map((h) => h.eventType)).toEqual([
      'UPDATE_DOWNLOADED',
      'UPDATE_ERROR',
      'UPDATE_AVAILABLE'
    ])

    // Technician initiates Install & Restart -> automatic verified PRE_UPDATE backup, DB closed cleanly, quitAndInstall triggered
    const closeSpy = vi.spyOn(t.ctx, 'close')
    const installRes = await mgr.installAndRestart(tech)
    expect(installRes.installing).toBe(true)
    expect(installRes.backupFile).toContain('pre_update')
    expect(closeSpy).toHaveBeenCalledTimes(1)
    expect(driver.quitCalls).toEqual([{ isSilent: false, isForceRunAfter: true }])

    // Reopen AppContext to verify PRE_UPDATE backup and INSTALL_INITIATED record were persisted
    t.ctx.reopen()
    const preUpdateBackups = t.ctx.db
      .prepare("SELECT id, file_name, status FROM backup_records WHERE kind = 'PRE_UPDATE'")
      .all() as { id: number; file_name: string; status: string }[]
    expect(preUpdateBackups).toHaveLength(1)
    expect(preUpdateBackups[0].status).toBe('VERIFIED')

    expect(verifyBackup(t.ctx, preUpdateBackups[0].id).ok).toBe(true)

    const events = listUpdateHistory(t.ctx.db).map((h) => h.eventType)
    expect(events).toContain('INSTALL_INITIATED')
    expect(broadcasts).toContain('DOWNLOADING')
    expect(broadcasts).toContain('DOWNLOADED')
  })
})
