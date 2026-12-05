import { join } from 'node:path'
import { mkdirSync } from 'node:fs'
import { checkpointAndCloseDatabase, initDatabase, type Db } from './db/database'

function resolveAppVersion(): string {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const electron = require('electron') as { app?: { getVersion?: () => string } }
    if (electron.app?.getVersion) return electron.app.getVersion()
  } catch {
    /* non-Electron test environment */
  }
  return '0.1.0'
}

/** Holds the live database handle so restore can swap it safely. */
export class AppContext {
  db: Db
  readonly dbPath: string
  readonly backupDir: string
  readonly attachmentsDir: string
  readonly reportsDir: string
  readonly qmsDir: string

  constructor(readonly dataDir: string) {
    for (const d of ['db', 'backups', 'attachments', 'reports', 'qms', 'qms/documents', 'qms/equipment', 'qms/evidence']) {
      mkdirSync(join(dataDir, d), { recursive: true })
    }
    this.dbPath = join(dataDir, 'db', 'heartland.sqlite')
    this.backupDir = join(dataDir, 'backups')
    this.attachmentsDir = join(dataDir, 'attachments')
    this.reportsDir = join(dataDir, 'reports')
    this.qmsDir = join(dataDir, 'qms')
    this.db = initDatabase(this.dbPath, {
      dbPath: this.dbPath,
      backupDir: this.backupDir,
      appVersion: resolveAppVersion()
    })
  }

  reopen(): void {
    this.db = initDatabase(this.dbPath, {
      dbPath: this.dbPath,
      backupDir: this.backupDir,
      appVersion: resolveAppVersion()
    })
  }

  close(): void {
    const res = checkpointAndCloseDatabase(this.db)
    if (!res.ok && res.error) {
      console.error('[db] checkpoint/close warning:', res.error)
    }
  }
}
