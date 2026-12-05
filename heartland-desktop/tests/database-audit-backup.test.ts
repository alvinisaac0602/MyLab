import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { copyFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs'
import { makeCtx, seedDirector, seedUser, PASSWORD } from './helpers'
import { currentSchemaVersion, migrate, openDatabase } from '../src/main/db/database'
import { migrations } from '../src/main/db/migrations'
import { audit, listAudit, verifyAuditChain } from '../src/main/services/audit'
import { createBackup, listBackups, restoreBackup, verifyBackup, verifyDatabaseFile, runAutoBackupIfDue } from '../src/main/services/backup'
import { getSettings, updateSettings, DEFAULT_SETTINGS } from '../src/main/services/settings'
import { listUsers } from '../src/main/services/users'
import { login } from '../src/main/services/auth'

let t: ReturnType<typeof makeCtx>
beforeEach(() => (t = makeCtx()))
afterEach(() => t.cleanup())

describe('migrations and schema', () => {
  it('applies all migrations and is idempotent', () => {
    const latest = migrations[migrations.length - 1].version
    expect(currentSchemaVersion(t.ctx.db)).toBe(latest)
    expect(migrate(t.ctx.db)).toBe(latest)
    expect((t.ctx.db.prepare('SELECT COUNT(*) c FROM roles').get() as { c: number }).c).toBe(3)
  })
  it('refuses a database from a newer application version', () => {
    t.ctx.db.exec('PRAGMA user_version = 999')
    expect(() => migrate(t.ctx.db)).toThrow(/newer/)
  })
  it('enforces foreign keys and CHECK constraints', async () => {
    expect(() => t.ctx.db.prepare("INSERT INTO users (username, full_name, role_id, password_hash) VALUES ('x','x',999,'h')").run()).toThrow()
    expect(() => t.ctx.db.prepare("INSERT INTO roles (name,label) VALUES ('ROOT','Root')").run()).toThrow()
  })
  it('enforces unique usernames case-insensitively', async () => {
    const d = await seedDirector(t.ctx)
    await expect(seedUser(t.ctx, d, 'DIRECTOR', 'ENGINEER')).rejects.toThrow()
  })
  it('rolls back a transaction on failure (no partial writes)', async () => {
    const d = await seedDirector(t.ctx)
    const before = listUsers(t.ctx.db).length
    await expect(seedUser(t.ctx, d, 'ab', 'ENGINEER')).rejects.toThrow() // fails validation
    expect(listUsers(t.ctx.db).length).toBe(before)
  })
})

describe('audit trail', () => {
  it('records actions with before/after/reason and is queryable', async () => {
    const d = await seedDirector(t.ctx)
    audit(t.ctx.db, { userId: d.id, username: d.username, action: 'TEST_ACTION', entityType: 'test', entityId: 1, projectId: 7, previousValue: { a: 1 }, newValue: { a: 2 }, reason: 'because' })
    const [e] = listAudit(t.ctx.db, { limit: 1, offset: 0 })
    expect(e).toMatchObject({ action: 'TEST_ACTION', projectId: 7, reason: 'because', previousValue: '{"a":1}', newValue: '{"a":2}' })
    expect(listAudit(t.ctx.db, { limit: 10, offset: 0, search: 'TEST_ACTION' })).toHaveLength(1)
  })
  it('is append-only (UPDATE and DELETE are rejected)', async () => {
    await seedDirector(t.ctx)
    expect(() => t.ctx.db.exec("UPDATE audit_logs SET action = 'X'")).toThrow(/append-only/)
    expect(() => t.ctx.db.exec('DELETE FROM audit_logs')).toThrow(/append-only/)
  })
  it('detects tampering through the hash chain', async () => {
    const d = await seedDirector(t.ctx)
    audit(t.ctx.db, { userId: d.id, username: d.username, action: 'A' })
    audit(t.ctx.db, { userId: d.id, username: d.username, action: 'B' })
    expect(verifyAuditChain(t.ctx.db).valid).toBe(true)
    t.ctx.db.exec('DROP TRIGGER audit_logs_no_update')
    t.ctx.db.exec("UPDATE audit_logs SET reason = 'edited' WHERE id = 2")
    const r = verifyAuditChain(t.ctx.db)
    expect(r.valid).toBe(false)
    expect(r.brokenAtId).toBe(2)
  })
  it('logs failed and successful logins', async () => {
    await seedDirector(t.ctx)
    await login(t.ctx.db, { username: 'director', password: 'bad' }).catch(() => undefined)
    await login(t.ctx.db, { username: 'director', password: PASSWORD })
    const actions = listAudit(t.ctx.db, { limit: 50, offset: 0 }).map((a) => a.action)
    expect(actions).toEqual(expect.arrayContaining(['LOGIN_FAILED', 'LOGIN', 'SETUP_COMPLETED']))
  })
})

describe('settings', () => {
  it('returns defaults synced with active laboratory profile, persists updates and audits them', async () => {
    const d = await seedDirector(t.ctx)
    const initial = getSettings(t.ctx.db)
    expect(initial).toMatchObject({
      sessionTimeoutMinutes: DEFAULT_SETTINGS.sessionTimeoutMinutes,
      autoBackupEnabled: DEFAULT_SETTINGS.autoBackupEnabled,
      autoBackupIntervalHours: DEFAULT_SETTINGS.autoBackupIntervalHours,
      backupRetentionCount: DEFAULT_SETTINGS.backupRetentionCount,
      autoUpdateEnabled: DEFAULT_SETTINGS.autoUpdateEnabled,
      autoDownloadUpdates: DEFAULT_SETTINGS.autoDownloadUpdates,
      updateChannel: DEFAULT_SETTINGS.updateChannel,
      activeLaboratoryId: 1,
      laboratoryName: 'Heartland Engineering Services Laboratory',
      laboratoryAddress: 'P.O. Box 104109 Kampala - Uganda'
    })
    updateSettings(t.ctx.db, d, { ...DEFAULT_SETTINGS, laboratoryName: 'Acme Geotech', sessionTimeoutMinutes: 15 })
    expect(getSettings(t.ctx.db).laboratoryName).toBe('Acme Geotech')
    expect(listAudit(t.ctx.db, { limit: 5, offset: 0 }).some((a) => a.action === 'SETTINGS_UPDATED')).toBe(true)
  })
})

describe('backup and restore', () => {
  it('creates a verified, checksummed, self-contained backup', async () => {
    const d = await seedDirector(t.ctx)
    const b = await createBackup(t.ctx, 'MANUAL', d)
    expect(b.status).toBe('VERIFIED')
    expect(existsSync(b.filePath)).toBe(true)
    expect(existsSync(b.filePath + '-wal')).toBe(false)
    expect(verifyBackup(t.ctx, b.id).ok).toBe(true)
    expect(verifyDatabaseFile(b.filePath).ok).toBe(true)
  })
  it('detects a modified backup file via checksum', async () => {
    const d = await seedDirector(t.ctx)
    const b = await createBackup(t.ctx, 'MANUAL', d)
    const buf = readFileSync(b.filePath)
    buf[buf.length - 10] ^= 0xff
    writeFileSync(b.filePath, buf)
    const v = verifyBackup(t.ctx, b.id)
    expect(v.ok).toBe(false)
    await expect(restoreBackup(t.ctx, d, b.id)).rejects.toThrow(/verification/)
  })
  it('rejects non-database files', () => {
    const p = t.ctx.dataDir + '/junk.sqlite'
    writeFileSync(p, 'this is not sqlite')
    expect(verifyDatabaseFile(p).ok).toBe(false)
  })
  it('restores earlier state, keeps a pre-restore snapshot and catalogue, and logs the restore', async () => {
    const d = await seedDirector(t.ctx)
    const b = await createBackup(t.ctx, 'MANUAL', d)
    await seedUser(t.ctx, d, 'latecomer', 'TECHNICIAN')
    expect(listUsers(t.ctx.db)).toHaveLength(2)

    await restoreBackup(t.ctx, d, b.id)

    expect(listUsers(t.ctx.db).map((u) => u.username)).toEqual(['director'])
    const kinds = listBackups(t.ctx.db).map((r) => r.kind)
    expect(kinds).toContain('PRE_RESTORE')
    expect(kinds).toContain('MANUAL')
    expect(listAudit(t.ctx.db, { limit: 5, offset: 0 })[0].action).toBe('BACKUP_RESTORED')
    expect(verifyAuditChain(t.ctx.db).valid).toBe(true)

    // The safety snapshot actually contains the state before the restore (2 users).
    const pre = listBackups(t.ctx.db).find((r) => r.kind === 'PRE_RESTORE')!
    const copy = t.ctx.dataDir + '/pre.sqlite'
    copyFileSync(pre.filePath, copy)
    const probe = openDatabase(copy)
    expect((probe.prepare('SELECT COUNT(*) c FROM users').get() as { c: number }).c).toBe(2)
    probe.close()
  })
  it('automatic backup runs when due and not again immediately; retention prunes old ones', async () => {
    const d = await seedDirector(t.ctx)
    expect(await runAutoBackupIfDue(t.ctx)).not.toBeNull()
    expect(await runAutoBackupIfDue(t.ctx)).toBeNull()
    updateSettings(t.ctx.db, d, { ...DEFAULT_SETTINGS, backupRetentionCount: 1, autoBackupIntervalHours: 1 })
    t.ctx.db.exec("UPDATE backup_records SET created_at = '2000-01-01T00:00:00.000Z'")
    await new Promise((r) => setTimeout(r, 1100)) // distinct timestamp in file name
    await runAutoBackupIfDue(t.ctx)
    expect(listBackups(t.ctx.db).filter((b) => b.kind === 'AUTOMATIC')).toHaveLength(1)
  })
  it('disabled automatic backup does nothing', async () => {
    const d = await seedDirector(t.ctx)
    updateSettings(t.ctx.db, d, { ...DEFAULT_SETTINGS, autoBackupEnabled: false })
    expect(await runAutoBackupIfDue(t.ctx)).toBeNull()
  })
})
