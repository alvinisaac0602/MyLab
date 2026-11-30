import { createHash, randomUUID } from 'node:crypto'
import type { Db } from '../db/database'
import { transaction } from '../db/database'
import type { SessionUser } from '@shared/types'
import type { SyncExportBatch, SyncOutboxItem, SyncOutboxSummary } from '@shared/workflow'
import { assertReadProject } from './access'
import { requirePermission } from './permissions'

export function enqueueSyncEvent(
  db: Db,
  p: {
    organizationId?: number
    laboratoryId?: number
    projectId?: number | null
    entityType: string
    entityId: string | number
    operation: 'CREATE' | 'UPDATE' | 'DELETE' | 'TRANSITION'
    payload: unknown
    userId?: number | null
  }
): string {
  const hasTable = db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='sync_outbox'").get()
  if (!hasTable) return ''
  const outboxUuid = randomUUID()
  db.prepare(
    `INSERT INTO sync_outbox
     (outbox_uuid, organization_id, laboratory_id, project_id, entity_type, entity_id, operation, payload_json, sync_status, created_by)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'PENDING', ?)`
  ).run(
    outboxUuid,
    p.organizationId ?? 1,
    p.laboratoryId ?? 1,
    p.projectId ?? null,
    p.entityType,
    String(p.entityId),
    p.operation,
    JSON.stringify(p.payload ?? {}),
    p.userId ?? null
  )
  return outboxUuid
}

interface OutboxRow {
  id: number
  outbox_uuid: string
  project_id: number | null
  entity_type: string
  entity_id: string
  operation: SyncOutboxItem['operation']
  payload_json: string
  sync_status: SyncOutboxItem['syncStatus']
  attempts: number
  last_error: string | null
  created_at: string
  synced_at: string | null
}

const toItem = (r: OutboxRow): SyncOutboxItem => ({
  id: r.id,
  outboxUuid: r.outbox_uuid,
  projectId: r.project_id,
  entityType: r.entity_type,
  entityId: r.entity_id,
  operation: r.operation,
  payloadJson: r.payload_json,
  syncStatus: r.sync_status,
  attempts: r.attempts,
  lastError: r.last_error,
  createdAt: r.created_at,
  syncedAt: r.synced_at
})

export function getSyncStatus(db: Db, user: SessionUser, projectId?: number | null): SyncOutboxSummary {
  const orgId = user.organizationId ?? 1
  const labId = user.laboratoryId ?? 1
  if (projectId != null) assertReadProject(db, user, projectId)

  const where = ['organization_id = ?', 'laboratory_id = ?']
  const params: (string | number)[] = [orgId, labId]
  if (projectId != null) {
    where.push('project_id = ?')
    params.push(projectId)
  }

  const counts = db
    .prepare(
      `SELECT
         SUM(CASE WHEN sync_status = 'PENDING' THEN 1 ELSE 0 END) AS pending_count,
         SUM(CASE WHEN sync_status = 'EXPORTED' THEN 1 ELSE 0 END) AS exported_count,
         SUM(CASE WHEN sync_status = 'SYNCED' THEN 1 ELSE 0 END) AS synced_count,
         SUM(CASE WHEN sync_status = 'FAILED' THEN 1 ELSE 0 END) AS failed_count,
         MAX(synced_at) AS last_synced_at
       FROM sync_outbox
       WHERE ${where.join(' AND ')}`
    )
    .get(...params) as
    | {
        pending_count: number | null
        exported_count: number | null
        synced_count: number | null
        failed_count: number | null
        last_synced_at: string | null
      }
    | undefined

  return {
    pendingCount: counts?.pending_count ?? 0,
    exportedCount: counts?.exported_count ?? 0,
    syncedCount: counts?.synced_count ?? 0,
    failedCount: counts?.failed_count ?? 0,
    lastSyncedAt: counts?.last_synced_at ?? null
  }
}

export function listSyncOutbox(
  db: Db,
  user: SessionUser,
  projectId?: number | null,
  limit = 100
): SyncOutboxItem[] {
  const orgId = user.organizationId ?? 1
  const labId = user.laboratoryId ?? 1
  if (projectId != null) assertReadProject(db, user, projectId)
  const where = ['organization_id = ?', 'laboratory_id = ?']
  const params: (string | number)[] = [orgId, labId]
  if (projectId != null) {
    where.push('project_id = ?')
    params.push(projectId)
  }
  const rows = db
    .prepare(`SELECT * FROM sync_outbox WHERE ${where.join(' AND ')} ORDER BY id DESC LIMIT ?`)
    .all(...params, limit) as unknown as OutboxRow[]
  return rows.map(toItem)
}

/**
 * Bundles pending offline changes for this organization/laboratory into a checksummed batch
 * and marks included entries as EXPORTED so they can be transmitted once connectivity is available.
 */
export function exportPendingSyncBatch(
  db: Db,
  user: SessionUser,
  projectId?: number | null
): SyncExportBatch {
  const orgId = user.organizationId ?? 1
  const labId = user.laboratoryId ?? 1
  if (projectId != null) assertReadProject(db, user, projectId)

  return transaction(db, () => {
    const where = ['organization_id = ?', 'laboratory_id = ?', "sync_status IN ('PENDING','FAILED')"]
    const params: (string | number)[] = [orgId, labId]
    if (projectId != null) {
      where.push('project_id = ?')
      params.push(projectId)
    }

    const rows = db
      .prepare(`SELECT * FROM sync_outbox WHERE ${where.join(' AND ')} ORDER BY id ASC LIMIT 500`)
      .all(...params) as unknown as OutboxRow[]

    const items = rows.map(toItem)
    if (rows.length > 0) {
      const ids = rows.map((r) => r.id)
      const ph = ids.map(() => '?').join(',')
      db.prepare(`UPDATE sync_outbox SET sync_status = 'EXPORTED', attempts = attempts + 1 WHERE id IN (${ph})`).run(...ids)
      for (const item of items) {
        item.syncStatus = 'EXPORTED'
        item.attempts += 1
      }
    }

    const payloadText = JSON.stringify(items)
    const sha256 = createHash('sha256').update(payloadText).digest('hex')
    return {
      batchId: randomUUID(),
      exportedAt: new Date().toISOString(),
      organizationId: orgId,
      laboratoryId: labId,
      itemCount: items.length,
      sha256,
      items
    }
  })
}

export function acknowledgeSyncBatch(
  db: Db,
  user: SessionUser,
  input: { outboxUuids: string[]; status: 'SYNCED' | 'FAILED'; error?: string }
): SyncOutboxSummary {
  requirePermission(user, 'projects.viewAssigned')
  const orgId = user.organizationId ?? 1
  const labId = user.laboratoryId ?? 1

  transaction(db, () => {
    const ph = input.outboxUuids.map(() => '?').join(',')
    if (input.status === 'SYNCED') {
      db.prepare(
        `UPDATE sync_outbox
         SET sync_status = 'SYNCED', last_error = NULL, synced_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')
         WHERE organization_id = ? AND laboratory_id = ? AND outbox_uuid IN (${ph})`
      ).run(orgId, labId, ...input.outboxUuids)
    } else {
      db.prepare(
        `UPDATE sync_outbox
         SET sync_status = 'FAILED', attempts = attempts + 1, last_error = ?
         WHERE organization_id = ? AND laboratory_id = ? AND outbox_uuid IN (${ph})`
      ).run(input.error ?? 'Synchronization failed', orgId, labId, ...input.outboxUuids)
    }
  })

  return getSyncStatus(db, user)
}
