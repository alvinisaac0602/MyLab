import type { Db } from '../db/database'
import { transaction } from '../db/database'
import type { AuditEntry } from '@shared/types'
import { sha256 } from './password'

export interface AuditInput {
  userId?: number | null
  username?: string | null
  action: string
  entityType?: string
  entityId?: string | number
  projectId?: number
  testId?: number
  previousValue?: unknown
  newValue?: unknown
  reason?: string
}

const GENESIS = '0'.repeat(64)

const ser = (v: unknown): string | null => (v === undefined || v === null ? null : JSON.stringify(v))

function digest(prev: string, createdAt: string, i: AuditInput, prevV: string | null, newV: string | null): string {
  return sha256(
    JSON.stringify([
      prev,
      createdAt,
      i.userId ?? null,
      i.username ?? null,
      i.action,
      i.entityType ?? null,
      i.entityId === undefined ? null : String(i.entityId),
      i.projectId ?? null,
      i.testId ?? null,
      prevV,
      newV,
      i.reason ?? null
    ])
  )
}

/** Appends to the hash chain. Safe to call inside or outside a transaction. */
export function audit(db: Db, input: AuditInput): void {
  const run = () => {
    const last = db.prepare('SELECT hash FROM audit_logs ORDER BY id DESC LIMIT 1').get() as
      | { hash: string }
      | undefined
    const prev = last?.hash ?? GENESIS
    const createdAt = new Date().toISOString()
    const prevV = ser(input.previousValue)
    const newV = ser(input.newValue)
    const hash = digest(prev, createdAt, input, prevV, newV)
    db.prepare(
      `INSERT INTO audit_logs (user_id, username, action, entity_type, entity_id, project_id, test_id,
         previous_value, new_value, reason, created_at, prev_hash, hash)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`
    ).run(
      input.userId ?? null,
      input.username ?? null,
      input.action,
      input.entityType ?? null,
      input.entityId === undefined ? null : String(input.entityId),
      input.projectId ?? null,
      input.testId ?? null,
      prevV,
      newV,
      input.reason ?? null,
      createdAt,
      prev,
      hash
    )
  }
  // db.isTransaction is available in node:sqlite (Node >= 22.16 / 24)
  if ((db as unknown as { isTransaction?: boolean }).isTransaction) run()
  else transaction(db, run)
}

interface Row {
  id: number
  user_id: number | null
  username: string | null
  action: string
  entity_type: string | null
  entity_id: string | null
  project_id: number | null
  test_id: number | null
  previous_value: string | null
  new_value: string | null
  reason: string | null
  created_at: string
}

const toEntry = (r: Row): AuditEntry => ({
  id: r.id,
  userId: r.user_id,
  username: r.username,
  action: r.action,
  entityType: r.entity_type,
  entityId: r.entity_id,
  projectId: r.project_id,
  testId: r.test_id,
  previousValue: r.previous_value,
  newValue: r.new_value,
  reason: r.reason,
  createdAt: r.created_at
})

export function listAudit(db: Db, opts: { limit: number; offset: number; search?: string }): AuditEntry[] {
  const like = opts.search ? `%${opts.search.replace(/[%_]/g, (c) => '\\' + c)}%` : null
  const rows = db
    .prepare(
      `SELECT * FROM audit_logs
       WHERE (?1 IS NULL OR username LIKE ?1 ESCAPE '\\' OR action LIKE ?1 ESCAPE '\\'
              OR entity_type LIKE ?1 ESCAPE '\\' OR reason LIKE ?1 ESCAPE '\\')
       ORDER BY id DESC LIMIT ?2 OFFSET ?3`
    )
    .all(like, opts.limit, opts.offset) as unknown as Row[]
  return rows.map(toEntry)
}

export function listAuditByProject(db: Db, projectId: number, limit: number, offset: number): AuditEntry[] {
  const rows = db
    .prepare('SELECT * FROM audit_logs WHERE project_id = ? ORDER BY id DESC LIMIT ? OFFSET ?')
    .all(projectId, limit, offset) as unknown as Row[]
  return rows.map(toEntry)
}

/** Recomputes the whole chain; returns the id of the first broken row or null when intact. */
export function verifyAuditChain(db: Db): { valid: boolean; brokenAtId: number | null } {
  const rows = db.prepare('SELECT * FROM audit_logs ORDER BY id ASC').all() as unknown as (Row & {
    prev_hash: string
    hash: string
  })[]
  let prev = GENESIS
  for (const r of rows) {
    const expected = digest(
      prev,
      r.created_at,
      {
        userId: r.user_id,
        username: r.username,
        action: r.action,
        entityType: r.entity_type ?? undefined,
        entityId: r.entity_id ?? undefined,
        projectId: r.project_id ?? undefined,
        testId: r.test_id ?? undefined,
        reason: r.reason ?? undefined
      },
      r.previous_value,
      r.new_value
    )
    if (r.prev_hash !== prev || r.hash !== expected) return { valid: false, brokenAtId: r.id }
    prev = r.hash
  }
  return { valid: true, brokenAtId: null }
}
