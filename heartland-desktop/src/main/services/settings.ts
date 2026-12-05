import type { Db } from '../db/database'
import type { AppSettings } from '@shared/types'
import { settingsSchema } from '@shared/schemas'
import { audit } from './audit'
import { getActiveLaboratoryProfile } from './laboratoryProfiles'

export const DEFAULT_SETTINGS: AppSettings = {
  laboratoryName: 'MyLab Laboratory',
  laboratoryAddress: '',
  sessionTimeoutMinutes: 30,
  autoBackupEnabled: true,
  autoBackupIntervalHours: 24,
  backupRetentionCount: 14,
  autoUpdateEnabled: true,
  autoDownloadUpdates: true,
  updateChannel: 'stable',
  customUpdateFeedUrl: '',
  laboratoryStampDataUrl: ''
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
  const activeProfile = getActiveLaboratoryProfile(db)
  merged['activeLaboratoryId'] = activeProfile.id
  merged['laboratoryName'] = activeProfile.name
  merged['laboratoryAddress'] = activeProfile.address
  merged['laboratoryStampDataUrl'] = activeProfile.stampDataUrl

  const parsed = settingsSchema.safeParse(merged)
  const base = parsed.success ? parsed.data : {
    ...DEFAULT_SETTINGS,
    activeLaboratoryId: activeProfile.id,
    laboratoryName: activeProfile.name,
    laboratoryAddress: activeProfile.address,
    laboratoryStampDataUrl: activeProfile.stampDataUrl
  }
  return {
    ...base,
    activeLaboratoryId: activeProfile.id,
    laboratoryProfile: activeProfile
  }
}

export function updateSettings(
  db: Db,
  actor: { id: number; username: string },
  next: AppSettings
): AppSettings {
  const prev = getSettings(db)
  const activeId = prev.activeLaboratoryId ?? 1
  const up = db.prepare(
    `INSERT INTO application_settings (key, value, updated_at) VALUES (?, ?, strftime('%Y-%m-%dT%H:%M:%fZ','now'))
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`
  )
  db.exec('BEGIN IMMEDIATE')
  try {
    const cleanNext: Record<string, unknown> = { ...next }
    delete cleanNext['laboratoryProfile']
    for (const [k, v] of Object.entries(cleanNext)) {
      if (v !== undefined) up.run(`app.${k}`, JSON.stringify(v))
    }
    const hasLabTable = db.prepare("SELECT 1 FROM pragma_table_info('laboratories') WHERE name = 'stamp_data_url'").get()
    if (hasLabTable) {
      db.prepare(
        `UPDATE laboratories
         SET name = ?, address = ?, stamp_data_url = ?, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')
         WHERE id = ?`
      ).run(next.laboratoryName, next.laboratoryAddress, next.laboratoryStampDataUrl, activeId)
      up.run(`app.legacySyncedLab.${activeId}`, '1')
    }
    audit(db, {
      userId: actor.id,
      username: actor.username,
      action: 'SETTINGS_UPDATED',
      entityType: 'application_settings',
      previousValue: prev,
      newValue: cleanNext
    })
    db.exec('COMMIT')
  } catch (e) {
    db.exec('ROLLBACK')
    throw e
  }
  return getSettings(db)
}
