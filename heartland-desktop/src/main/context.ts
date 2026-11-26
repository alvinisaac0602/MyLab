import { join } from 'node:path'
import { mkdirSync } from 'node:fs'
import { initDatabase, type Db } from './db/database'

/** Holds the live database handle so restore can swap it safely. */
export class AppContext {
  db: Db
  readonly dbPath: string
  readonly backupDir: string
  readonly attachmentsDir: string
  readonly reportsDir: string

  constructor(readonly dataDir: string) {
    for (const d of ['db', 'backups', 'attachments', 'reports']) mkdirSync(join(dataDir, d), { recursive: true })
    this.dbPath = join(dataDir, 'db', 'heartland.sqlite')
    this.backupDir = join(dataDir, 'backups')
    this.attachmentsDir = join(dataDir, 'attachments')
    this.reportsDir = join(dataDir, 'reports')
    this.db = initDatabase(this.dbPath)
  }

  reopen(): void {
    this.db = initDatabase(this.dbPath)
  }

  close(): void {
    this.db.close()
  }
}
