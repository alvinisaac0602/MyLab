import type { Db } from '../db/database'
import type { SessionUser } from '@shared/types'
import type { PermissionKey } from '@shared/permissions'
import { AppError } from './errors'
import { audit } from './audit'
import { hasPermission } from './permissions'

/** SQL predicate + params restricting `projects p` to those the user may read within their organization and laboratory. */
export function projectScope(user: SessionUser): { sql: string; params: number[] } {
  const orgId = user.organizationId ?? 1
  const labId = user.laboratoryId ?? 1
  const isoSql = 'p.organization_id = ? AND p.laboratory_id = ?'
  if (hasPermission(user, 'projects.viewAll')) return { sql: isoSql, params: [orgId, labId] }
  if (!hasPermission(user, 'projects.viewAssigned')) return { sql: '1=0', params: [] }
  return {
    sql: `(${isoSql} AND (EXISTS (SELECT 1 FROM project_assignments pa WHERE pa.project_id = p.id AND pa.user_id = ?)
           OR p.consulting_engineer_id = ? OR p.project_manager_id = ?))`,
    params: [orgId, labId, user.id, user.id, user.id]
  }
}

interface ProjectRow {
  id: number
  status: string
}

export function assertReadProject(db: Db, user: SessionUser, projectId: number): ProjectRow {
  const scope = projectScope(user)
  const row = db
    .prepare(`SELECT p.id, p.status FROM projects p WHERE p.id = ? AND ${scope.sql}`)
    .get(projectId, ...scope.params) as unknown as ProjectRow | undefined
  if (row) return row
  const exists = db.prepare('SELECT 1 FROM projects WHERE id = ?').get(projectId)
  if (!exists) throw new AppError('NOT_FOUND', 'Project not found')
  throw new AppError('FORBIDDEN', 'You do not have access to this project')
}

/** Read access + a specific permission + project must not be archived. */
export function assertWriteProject(db: Db, user: SessionUser, projectId: number, perm: PermissionKey): void {
  if (!hasPermission(user, perm)) throw new AppError('FORBIDDEN', 'You do not have permission to perform this action')
  const p = assertReadProject(db, user, projectId)
  if (p.status === 'ARCHIVED') throw new AppError('CONFLICT', 'This project is archived and read-only. Restore it first.')
}

export function projectTouch(db: Db, projectId: number): void {
  db.prepare("UPDATE projects SET updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id = ?").run(projectId)
}

export function log(
  db: Db,
  actor: SessionUser,
  action: string,
  entityType: string,
  entityId: number,
  projectId: number | undefined,
  previousValue?: unknown,
  newValue?: unknown,
  reason?: string
): void {
  audit(db, {
    userId: actor.id,
    username: actor.username,
    action,
    entityType,
    entityId,
    projectId,
    previousValue,
    newValue,
    reason: reason || undefined
  })
}

/** Translates SQLite constraint failures into friendly errors. */
export function mapDbError(e: unknown, messages: Record<string, string>): never {
  const msg = (e as Error).message ?? ''
  for (const [needle, friendly] of Object.entries(messages)) if (msg.includes(needle)) throw new AppError('CONFLICT', friendly)
  throw e
}
