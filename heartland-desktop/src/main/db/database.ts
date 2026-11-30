import { DatabaseSync } from 'node:sqlite'
import { migrations, seedReferenceData } from './migrations'

export type Db = DatabaseSync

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

/**
 * Applies pending migrations in order, each in its own transaction.
 * Never drops or resets existing data. Refuses to open a database written by a
 * newer application version.
 */
export function migrate(db: Db): number {
  const current = currentSchemaVersion(db)
  const latest = migrations[migrations.length - 1].version
  if (current > latest) {
    throw new Error(
      `Database schema version ${current} is newer than this application supports (${latest}). Update Heartland.`
    )
  }
  for (const m of migrations.filter((x) => x.version > current)) {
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
  seedReferenceData(db)
  return currentSchemaVersion(db)
}

export function initDatabase(file: string): Db {
  const db = openDatabase(file)
  migrate(db)
  return db
}
