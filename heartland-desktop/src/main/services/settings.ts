import type { Db } from '../db/database'
import type { AppSettings } from '@shared/types'
import { settingsSchema } from '@shared/schemas'
import { audit } from './audit'

export const DEFAULT_SETTINGS: AppSettings = {
  laboratoryName: 'Heartland Laboratory',
  laboratoryAddress: '',
  sessionTimeoutMinutes: 30,
  autoBackupEnabled: true,
  autoBackupIntervalHours: 24,
  backupRetentionCount: 14,
  autoUpdateEnabled: true,
  autoDownloadUpdates: true,
  updateChannel: 'stable',
  customUpdateFeedUrl: ''
}

export function getSettings(db: Db): AppSettings {
  const rows = db.prepare("SELECT key, value FROM application_settings WHERE key LIKE 'app.%'").all() as {
    key: string
    value: string
  }[]
  const merged: Record<string, unknown> = { ...DEFAULT_SETTINGS }
  for (const r of rows) {
    try {
      merged[r.key.slice(4)] = JSON.parse(r.value)
    } catch {
      /* ignore corrupt value, keep default */
    }
  }
  const parsed = settingsSchema.safeParse(merged)
  return parsed.success ? parsed.data : DEFAULT_SETTINGS
}

export function updateSettings(
  db: Db,
  actor: { id: number; username: string },
  next: AppSettings
): AppSettings {
  const prev = getSettings(db)
  const up = db.prepare(
    `INSERT INTO application_settings (key, value, updated_at) VALUES (?, ?, strftime('%Y-%m-%dT%H:%M:%fZ','now'))
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`
  )
  db.exec('BEGIN IMMEDIATE')
  try {
    for (const [k, v] of Object.entries(next)) up.run(`app.${k}`, JSON.stringify(v))
    audit(db, {
      userId: actor.id,
      username: actor.username,
      action: 'SETTINGS_UPDATED',
      entityType: 'application_settings',
      previousValue: prev,
      newValue: next
    })
    db.exec('COMMIT')
  } catch (e) {
    db.exec('ROLLBACK')
    throw e
  }
  return next
}
