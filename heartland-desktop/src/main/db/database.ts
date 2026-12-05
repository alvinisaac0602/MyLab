import { createHash } from 'node:crypto'
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { basename, dirname, join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { migrations, seedReferenceData, type Migration } from './migrations'

export type Db = DatabaseSync

export interface MigrateOptions {
  dbPath?: string
  backupDir?: string
  appVersion?: string
  migrationsList?: Migration[]
  skipHeartlandOperationalSeeds?: boolean
}

export function openDatabase(file: string): Db {
  const db = new DatabaseSync(file)
  db.exec('PRAGMA journal_mode = WAL')
  db.exec('PRAGMA foreign_keys = ON')
  db.exec('PRAGMA busy_timeout = 5000')
  db.exec('PRAGMA synchronous = FULL')
  return db
}

/** Runs fn inside BEGIN IMMEDIATE ... COMMIT; rolls back on any thrown error. */
export function transaction<T>(db: Db, fn: () => T): T {
  db.exec('BEGIN IMMEDIATE')
  try {
    const result = fn()
    db.exec('COMMIT')
    return result
  } catch (err) {
    db.exec('ROLLBACK')
    throw err
  }
}

export function currentSchemaVersion(db: Db): number {
  const row = db.prepare('PRAGMA user_version').get() as { user_version: number }
  return row.user_version
}

function createPreMigrationSnapshot(
  db: Db,
  dbPath: string,
  backupDir: string | undefined,
  fromVer: number,
  toVer: number
): { path: string; sha256: string; sizeBytes: number } {
  const dir = join(backupDir ?? dirname(dbPath), 'pre-migration')
  mkdirSync(dir, { recursive: true })
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, '').replace('T', '-')
  const snapPath = join(dir, `heartland-pre-v${fromVer}-to-v${toVer}-${stamp}.sqlite`)
  db.exec(`VACUUM INTO '${snapPath.replace(/'/g, "''")}'`)

  let verify: DatabaseSync | null = null
  try {
    verify = new DatabaseSync(snapPath, { readOnly: true })
    const ic = verify.prepare('PRAGMA integrity_check').all() as { integrity_check: string }[]
    if (ic.length !== 1 || ic[0].integrity_check !== 'ok') {
      throw new Error(`Pre-migration snapshot integrity check failed: ${ic.map((r) => r.integrity_check).join('; ')}`)
    }
  } finally {
    verify?.close()
  }

  const sha256 = createHash('sha256').update(readFileSync(snapPath)).digest('hex')
  const sizeBytes = statSync(snapPath).size
  return { path: snapPath, sha256, sizeBytes }
}

/**
 * Applies pending migrations in order, each in its own transaction.
 * Automatically snapshots populated on-disk databases before upgrading and
 * rolls back to the verified snapshot if any migration or integrity check fails.
 */
export function migrate(db: Db, options: MigrateOptions = {}): number {
  const list = options.migrationsList ?? migrations
  const current = currentSchemaVersion(db)
  const latest = list[list.length - 1].version
  if (current > latest) {
    throw new Error(
      `Database schema version ${current} is newer than this version of MyLab supports (${latest}). Please update MyLab.`
    )
  }

  const pending = list.filter((x) => x.version > current)
  const dbPath = options.dbPath
  let snapshot: { path: string; sha256: string; sizeBytes: number } | null = null
  const startedAt = Date.now()

  if (pending.length > 0 && current > 0 && dbPath && dbPath !== ':memory:' && existsSync(dbPath)) {
    snapshot = createPreMigrationSnapshot(db, dbPath, options.backupDir, current, latest)
  }

  try {
    for (const m of pending) {
      if (m.disableForeignKeys) {
        db.exec('PRAGMA foreign_keys = OFF')
        try {
          transaction(db, () => {
            db.exec(m.sql)
            db.exec(`PRAGMA user_version = ${m.version}`)
          })
          const fkViolations = db.prepare('PRAGMA foreign_key_check').all()
          if (fkViolations.length > 0) {
            throw new Error(`Foreign key integrity check failed after migration v${m.version}`)
          }
        } finally {
          db.exec('PRAGMA foreign_keys = ON')
        }
      } else {
        transaction(db, () => {
          db.exec(m.sql)
          db.exec(`PRAGMA user_version = ${m.version}`)
        })
      }
    }

    if (pending.length > 0) {
      const ic = db.prepare('PRAGMA integrity_check').all() as { integrity_check: string }[]
      if (ic.length !== 1 || ic[0].integrity_check !== 'ok') {
        throw new Error(`Post-migration integrity check failed: ${ic.map((r) => r.integrity_check).join('; ')}`)
      }
      const fk = db.prepare('PRAGMA foreign_key_check').all()
      if (fk.length > 0) {
        throw new Error(`Post-migration foreign key check failed (${fk.length} violation(s))`)
      }
    }

    seedReferenceData(db, { skipHeartlandOperationalSeeds: options.skipHeartlandOperationalSeeds })

    if (pending.length > 0) {
      const finalVer = currentSchemaVersion(db)
      const durationMs = Math.max(1, Date.now() - startedAt)
      const hasMigTable = db
        .prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='schema_migration_runs'")
        .get()
      if (hasMigTable) {
        db.prepare(
          `INSERT INTO schema_migration_runs
           (from_version, to_version, app_version, status, backup_path, backup_sha256, integrity_ok, duration_ms)
           VALUES (?, ?, ?, 'SUCCEEDED', ?, ?, 1, ?)`
        ).run(current, finalVer, options.appVersion ?? '', snapshot?.path ?? null, snapshot?.sha256 ?? null, durationMs)
      }
      if (snapshot) {
        const hasBackupTable = db
          .prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='backup_records'")
          .get()
        if (hasBackupTable) {
          try {
            db.prepare(
              `INSERT INTO backup_records (file_name, file_path, size_bytes, sha256, kind, status, note, created_by)
               VALUES (?, ?, ?, ?, 'PRE_MIGRATION', 'VERIFIED', ?, 'system')`
            ).run(
              basename(snapshot.path),
              snapshot.path,
              snapshot.sizeBytes,
              snapshot.sha256,
              `Automatic snapshot before schema upgrade v${current} → v${finalVer}`
            )
          } catch {
            /* Older custom backup_records CHECK constraint if migrationsList stopped before v16 */
          }
        }
      }
    }
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : String(err)
    if (snapshot && dbPath && dbPath !== ':memory:' && existsSync(snapshot.path)) {
      try {
        db.close()
      } catch {
        /* already closed */
      }
      for (const suffix of ['-wal', '-shm']) {
        rmSync(dbPath + suffix, { force: true })
      }
      copyFileSync(snapshot.path, dbPath)
      const errLogPath = join(dirname(dbPath), 'last-migration-error.json')
      try {
        writeFileSync(
          errLogPath,
          JSON.stringify(
            {
              timestamp: new Date().toISOString(),
              fromVersion: current,
              targetVersion: latest,
              error: errMsg,
              rolledBackToBackup: snapshot.path,
              backupSha256: snapshot.sha256
            },
            null,
            2
          )
        )
      } catch {
        /* ignore diagnostic write failure */
      }
      throw new Error(
        `Database migration from v${current} to v${latest} failed (${errMsg}). Rolled back cleanly to pre-migration backup: ${snapshot.path}`
      )
    }
    throw err
  }

  return currentSchemaVersion(db)
}

export function initDatabase(file: string, options: MigrateOptions = {}): Db {
  const db = openDatabase(file)
  migrate(db, { ...options, dbPath: options.dbPath ?? file })
  return db
}

export const LATEST_SCHEMA_VERSION = migrations[migrations.length - 1].version

export interface DatabaseHealthProbe {
  exists: boolean
  ok: boolean
  schemaVersion: number
  incompatibleSchema: boolean
  integrityOk: boolean
  writable: boolean
  detail: string
}

/**
 * Safely opens an on-disk database (without modifying any data) to verify
 * connectivity, schema compatibility, structural integrity, and write access.
 */
export function probeDatabaseHealth(
  dbPath: string,
  maxSupportedVersion = LATEST_SCHEMA_VERSION,
  fullIntegrityCheck = false
): DatabaseHealthProbe {
  if (!existsSync(dbPath)) {
    const testDir = dirname(dbPath)
    try {
      mkdirSync(testDir, { recursive: true })
      const probe = join(testDir, `.db-dir-probe-${process.pid}-${Date.now()}`)
      writeFileSync(probe, 'ok', 'utf8')
      rmSync(probe, { force: true })
      return {
        exists: false,
        ok: true,
        schemaVersion: 0,
        incompatibleSchema: false,
        integrityOk: true,
        writable: true,
        detail: 'First-time launch: database directory is ready for initialization'
      }
    } catch (err) {
      return {
        exists: false,
        ok: false,
        schemaVersion: 0,
        incompatibleSchema: false,
        integrityOk: true,
        writable: false,
        detail: `Database folder is not writable: ${(err as Error).message}`
      }
    }
  }

  let probeDb: DatabaseSync | null = null
  try {
    probeDb = new DatabaseSync(dbPath)
    probeDb.exec('PRAGMA busy_timeout = 3000')
    const schemaVersion = currentSchemaVersion(probeDb)
    if (schemaVersion > maxSupportedVersion) {
      return {
        exists: true,
        ok: false,
        schemaVersion,
        incompatibleSchema: true,
        integrityOk: true,
        writable: false,
        detail: `Database schema version v${schemaVersion} is newer than this version of MyLab supports (v${maxSupportedVersion}). Install the latest MyLab release to open this database safely.`
      }
    }

    const pragmaName = fullIntegrityCheck ? 'integrity_check' : 'quick_check'
    const rows = probeDb.prepare(`PRAGMA ${pragmaName}`).all() as Record<string, string>[]
    const msgs = rows.map((r) => r[pragmaName] ?? Object.values(r)[0] ?? '').filter(Boolean)
    if (msgs.length !== 1 || msgs[0] !== 'ok') {
      return {
        exists: true,
        ok: false,
        schemaVersion,
        incompatibleSchema: false,
        integrityOk: false,
        writable: false,
        detail: `SQLite ${pragmaName} reported issues: ${msgs.join('; ') || 'unknown corruption'}`
      }
    }

    probeDb.exec('BEGIN IMMEDIATE')
    probeDb.exec('ROLLBACK')

    return {
      exists: true,
      ok: true,
      schemaVersion,
      incompatibleSchema: false,
      integrityOk: true,
      writable: true,
      detail: fullIntegrityCheck
        ? `Verified SQLite full integrity check (schema v${schemaVersion})`
        : `Database healthy and writable (schema v${schemaVersion})`
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err)
    return {
      exists: true,
      ok: false,
      schemaVersion: 0,
      incompatibleSchema: false,
      integrityOk: !/malformed|corrupt|not a database/i.test(msg),
      writable: false,
      detail: msg
    }
  } finally {
    try {
      probeDb?.close()
    } catch {
      /* ignore close errors during probe */
    }
  }
}

/** Flushes WAL frames cleanly into the database file and closes the handle. */
export function checkpointAndCloseDatabase(db: Db): { ok: boolean; error?: string } {
  let checkpointError: string | undefined
  try {
    db.exec('PRAGMA wal_checkpoint(TRUNCATE)')
  } catch (err) {
    checkpointError = err instanceof Error ? err.message : String(err)
  }
  try {
    db.close()
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) }
  }
  return checkpointError ? { ok: false, error: checkpointError } : { ok: true }
}
