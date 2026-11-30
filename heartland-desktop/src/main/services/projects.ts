import type { Db } from '../db/database'
import { transaction } from '../db/database'
import type { AssignableUser, ProjectDetail, ProjectSummary, SessionUser, AuditEntry } from '@shared/types'
import type { ProjectStatus, AssignmentRole, SampleStatus } from '@shared/projects'
import type { ProjectTestingScheduleItem } from '@shared/workflow'
import { SAMPLE_STATUSES } from '@shared/projects'
import {
  projectCreateSchema,
  projectUpdateSchema,
  projectArchiveSchema,
  projectListSchema,
  projectActivitySchema
} from '@shared/schemas-projects'
import type { z } from 'zod'
import { AppError } from './errors'
import { assertReadProject, log, mapDbError, projectScope } from './access'
import { listAuditByProject } from './audit'
import { ensureProjectWorkflowInTx } from './workflow'
import { enqueueSyncEvent } from './sync'

interface SummaryRow {
  id: number
  organization_id: number
  laboratory_id: number
  reference: string
  name: string
  client_id: number
  client_name: string
  location: string
  project_type: string
  status: ProjectStatus
  start_date: string | null
  completion_date: string | null
  consulting_engineer_id: number | null
  project_manager_id: number | null
  engineer_name: string | null
  manager_name: string | null
  description: string
  scope_of_work: string
  client_requirements: string
  applicable_standards_json: string
  testing_schedule_json: string
  project_specifications: string
  archived_at: string | null
  updated_at: string
  sample_count: number
  samples_tested: number
  samples_active: number
  wf_total: number
  wf_approved: number
}

const SELECT = `
SELECT p.*, c.name AS client_name, ce.full_name AS engineer_name, pm.full_name AS manager_name,
  (SELECT COUNT(*) FROM samples s WHERE s.project_id = p.id) AS sample_count,
  (SELECT COUNT(*) FROM samples s WHERE s.project_id = p.id AND s.status = 'TESTED') AS samples_tested,
  (SELECT COUNT(*) FROM samples s WHERE s.project_id = p.id AND s.status <> 'DISPOSED') AS samples_active,
  (SELECT COUNT(*) FROM project_activities pa WHERE pa.project_id = p.id) AS wf_total,
  (SELECT COUNT(*) FROM project_activities pa WHERE pa.project_id = p.id AND pa.status = 'APPROVED') AS wf_approved
FROM projects p
JOIN clients c ON c.id = p.client_id
LEFT JOIN users ce ON ce.id = p.consulting_engineer_id
LEFT JOIN users pm ON pm.id = p.project_manager_id`

const parseJsonArr = <T>(raw: string | null | undefined): T[] => {
  if (!raw) return []
  try {
    const x = JSON.parse(raw)
    return Array.isArray(x) ? (x as T[]) : []
  } catch {
    return []
  }
}

const toSummary = (r: SummaryRow): ProjectSummary => ({
  id: r.id,
  reference: r.reference,
  name: r.name,
  clientId: r.client_id,
  clientName: r.client_name,
  location: r.location,
  projectType: r.project_type,
  status: r.status,
  startDate: r.start_date,
  completionDate: r.completion_date,
  consultingEngineerName: r.engineer_name,
  projectManagerName: r.manager_name,
  sampleCount: r.sample_count,
  samplesTested: r.samples_tested,
  progressPct: r.samples_active ? Math.round((r.samples_tested / r.samples_active) * 100) : 0,
  workflowProgressPct: r.wf_total ? Math.round((r.wf_approved / r.wf_total) * 100) : 0,
  updatedAt: r.updated_at
})

export function listProjects(db: Db, user: SessionUser, input: z.input<typeof projectListSchema> = {}): ProjectSummary[] {
  const f = projectListSchema.parse(input)
  const scope = projectScope(user)
  const where: string[] = [scope.sql]
  const params: (string | number)[] = [...scope.params]
  if (f.status) {
    where.push('p.status = ?')
    params.push(f.status)
  } else if (!f.includeArchived) where.push("p.status <> 'ARCHIVED'")
  if (f.clientId) {
    where.push('p.client_id = ?')
    params.push(f.clientId)
  }
  if (f.dateFrom) {
    where.push('p.start_date >= ?')
    params.push(f.dateFrom)
  }
  if (f.dateTo) {
    where.push('p.start_date <= ?')
    params.push(f.dateTo)
  }
  if (f.search) {
    const like = `%${f.search.replace(/[%_\\]/g, (c) => '\\' + c)}%`
    where.push("(p.name LIKE ? ESCAPE '\\' OR p.reference LIKE ? ESCAPE '\\' OR c.name LIKE ? ESCAPE '\\' OR p.location LIKE ? ESCAPE '\\')")
    params.push(like, like, like, like)
  }
  const rows = db.prepare(`${SELECT} WHERE ${where.join(' AND ')} ORDER BY p.updated_at DESC, p.id DESC`).all(...params) as unknown as SummaryRow[]
  return rows.map(toSummary)
}

export function getProject(db: Db, user: SessionUser, id: number): ProjectDetail {
  assertReadProject(db, user, id)
  const r = db.prepare(`${SELECT} WHERE p.id = ?`).get(id) as unknown as SummaryRow
  const assignments = db
    .prepare(
      `SELECT pa.user_id, u.full_name, ro.name AS user_role, pa.role FROM project_assignments pa
       JOIN users u ON u.id = pa.user_id JOIN roles ro ON ro.id = u.role_id
       WHERE pa.project_id = ? ORDER BY pa.role, u.full_name`
    )
    .all(id) as unknown as { user_id: number; full_name: string; user_role: string; role: AssignmentRole }[]
  const count = (table: string, extra = '') =>
    (db.prepare(`SELECT COUNT(*) AS c FROM ${table} WHERE project_id = ? ${extra}`).get(id) as unknown as { c: number }).c
  const byStatus = db
    .prepare('SELECT status, COUNT(*) AS c FROM samples WHERE project_id = ? GROUP BY status')
    .all(id) as unknown as { status: SampleStatus; c: number }[]
  const sampleStatus = Object.fromEntries(SAMPLE_STATUSES.map((s) => [s, 0])) as Record<SampleStatus, number>
  for (const b of byStatus) sampleStatus[b.status] = b.c
  return {
    ...toSummary(r),
    description: r.description,
    scopeOfWork: r.scope_of_work ?? '',
    clientRequirements: r.client_requirements ?? '',
    applicableStandards: parseJsonArr<string>(r.applicable_standards_json),
    testingSchedule: parseJsonArr<ProjectTestingScheduleItem>(r.testing_schedule_json),
    projectSpecifications: r.project_specifications ?? '',
    organizationId: r.organization_id ?? 1,
    laboratoryId: r.laboratory_id ?? 1,
    consultingEngineerId: r.consulting_engineer_id,
    projectManagerId: r.project_manager_id,
    archivedAt: r.archived_at,
    assignments: assignments.map((a) => ({ userId: a.user_id, fullName: a.full_name, userRole: a.user_role, role: a.role })),
    counts: {
      locations: count('locations'),
      boreholes: count('boreholes'),
      samples: count('samples'),
      attachments: count('attachments', 'AND deleted_at IS NULL')
    },
    sampleStatus
  }
}

export function assignableUsers(db: Db): AssignableUser[] {
  return (
    db
      .prepare(
        `SELECT u.id, u.full_name, r.name AS role FROM users u JOIN roles r ON r.id = u.role_id
         WHERE u.is_active = 1 ORDER BY u.full_name`
      )
      .all() as unknown as { id: number; full_name: string; role: string }[]
  ).map((u) => ({ id: u.id, fullName: u.full_name, role: u.role }))
}

function userRole(db: Db, id: number): string | null {
  const r = db
    .prepare('SELECT r.name AS role FROM users u JOIN roles r ON r.id = u.role_id WHERE u.id = ? AND u.is_active = 1')
    .get(id) as unknown as { role: string } | undefined
  return r?.role ?? null
}

function validatePeople(
  db: Db,
  d: { consultingEngineerId?: number | null; projectManagerId?: number | null; assignments: { userId: number; role: AssignmentRole }[] }
): void {
  for (const [label, uid] of [['Consulting engineer', d.consultingEngineerId], ['Project manager', d.projectManagerId]] as const) {
    if (uid == null) continue
    const role = userRole(db, uid)
    if (role !== 'ENGINEER' && role !== 'DIRECTOR') throw new AppError('VALIDATION', `${label} must be an active Engineer or Director`)
  }
  const seen = new Set<number>()
  for (const a of d.assignments) {
    if (seen.has(a.userId)) throw new AppError('VALIDATION', 'A user can only be assigned once per project')
    seen.add(a.userId)
    const role = userRole(db, a.userId)
    if (!role) throw new AppError('VALIDATION', 'Assigned users must be active')
    const ok = a.role === 'TECHNICIAN' ? role === 'TECHNICIAN' : role === 'ENGINEER' || role === 'DIRECTOR'
    if (!ok) throw new AppError('VALIDATION', `A ${role.toLowerCase()} cannot be assigned as ${a.role.toLowerCase()}`)
  }
}

function nextReference(db: Db): string {
  const year = new Date().getFullYear()
  const prefix = `HL-${year}-`
  const n = (db.prepare('SELECT COUNT(*) AS c FROM projects WHERE reference LIKE ?').get(`${prefix}%`) as unknown as { c: number }).c
  for (let i = n + 1; ; i++) {
    const ref = `${prefix}${String(i).padStart(3, '0')}`
    if (!db.prepare('SELECT 1 FROM projects WHERE reference = ?').get(ref)) return ref
  }
}

const REF_TAKEN = { 'UNIQUE constraint failed: projects.reference': 'A project with this reference number already exists' }

function setAssignments(db: Db, projectId: number, list: { userId: number; role: AssignmentRole }[]): void {
  db.prepare('DELETE FROM project_assignments WHERE project_id = ?').run(projectId)
  const ins = db.prepare('INSERT INTO project_assignments (project_id, user_id, role) VALUES (?,?,?)')
  for (const a of list) ins.run(projectId, a.userId, a.role)
}

export function createProject(db: Db, actor: SessionUser, input: z.input<typeof projectCreateSchema>): ProjectDetail {
  const d = projectCreateSchema.parse(input)
  const orgId = actor.organizationId ?? 1
  const labId = actor.laboratoryId ?? 1
  const id = transaction(db, () => {
    if (!db.prepare('SELECT 1 FROM clients WHERE id = ? AND is_active = 1').get(d.clientId))
      throw new AppError('VALIDATION', 'Select an active client')
    validatePeople(db, d)
    const reference = d.reference || nextReference(db)
    let pid: number
    try {
      pid = Number(
        db
          .prepare(
            `INSERT INTO projects (organization_id, laboratory_id, reference, name, client_id, location, description,
               scope_of_work, client_requirements, applicable_standards_json, testing_schedule_json, project_specifications,
               project_type, consulting_engineer_id, project_manager_id, start_date, completion_date, status, created_by)
             VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`
          )
          .run(
            orgId,
            labId,
            reference,
            d.name,
            d.clientId,
            d.location,
            d.description,
            d.scopeOfWork,
            d.clientRequirements,
            JSON.stringify(d.applicableStandards),
            JSON.stringify(d.testingSchedule),
            d.projectSpecifications,
            d.projectType,
            d.consultingEngineerId ?? null,
            d.projectManagerId ?? null,
            d.startDate ?? null,
            d.completionDate ?? null,
            d.status,
            actor.id
          ).lastInsertRowid
      )
    } catch (e) {
      return mapDbError(e, REF_TAKEN)
    }
    setAssignments(db, pid, d.assignments)
    ensureProjectWorkflowInTx(db, actor, pid)
    log(db, actor, 'PROJECT_CREATED', 'projects', pid, pid, undefined, { ...d, reference })
    enqueueSyncEvent(db, {
      organizationId: orgId,
      laboratoryId: labId,
      projectId: pid,
      entityType: 'projects',
      entityId: pid,
      operation: 'CREATE',
      payload: { ...d, reference },
      userId: actor.id
    })
    return pid
  })
  return getProject(db, actor, id)
}

export function updateProject(db: Db, actor: SessionUser, input: z.input<typeof projectUpdateSchema>): ProjectDetail {
  const d = projectUpdateSchema.parse(input)
  transaction(db, () => {
    assertWritableForEdit(db, actor, d.id)
    const before = getProject(db, actor, d.id)
    if (!db.prepare('SELECT 1 FROM clients WHERE id = ? AND (is_active = 1 OR id = ?)').get(d.clientId, before.clientId))
      throw new AppError('VALIDATION', 'Select an active client')
    validatePeople(db, d)
    const reference = d.reference || before.reference
    try {
      db.prepare(
        `UPDATE projects SET reference=?, name=?, client_id=?, location=?, description=?,
           scope_of_work=?, client_requirements=?, applicable_standards_json=?, testing_schedule_json=?, project_specifications=?,
           project_type=?, consulting_engineer_id=?, project_manager_id=?, start_date=?, completion_date=?, status=?,
           updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=?`
      ).run(
        reference,
        d.name,
        d.clientId,
        d.location,
        d.description,
        d.scopeOfWork,
        d.clientRequirements,
        JSON.stringify(d.applicableStandards),
        JSON.stringify(d.testingSchedule),
        d.projectSpecifications,
        d.projectType,
        d.consultingEngineerId ?? null,
        d.projectManagerId ?? null,
        d.startDate ?? null,
        d.completionDate ?? null,
        d.status,
        d.id
      )
    } catch (e) {
      mapDbError(e, REF_TAKEN)
    }
    setAssignments(db, d.id, d.assignments)
    const after = getProject(db, actor, d.id)
    const pick = (p: ProjectDetail) => ({
      reference: p.reference, name: p.name, clientId: p.clientId, location: p.location, description: p.description,
      projectType: p.projectType, consultingEngineerId: p.consultingEngineerId, projectManagerId: p.projectManagerId,
      startDate: p.startDate, completionDate: p.completionDate, status: p.status,
      assignments: p.assignments.map((a) => `${a.userId}:${a.role}`)
    })
    log(db, actor, 'PROJECT_UPDATED', 'projects', d.id, d.id, pick(before), pick(after), d.reason)
    enqueueSyncEvent(db, {
      organizationId: after.organizationId ?? 1,
      laboratoryId: after.laboratoryId ?? 1,
      projectId: d.id,
      entityType: 'projects',
      entityId: d.id,
      operation: 'UPDATE',
      payload: pick(after),
      userId: actor.id
    })
  })
  return getProject(db, actor, d.id)
}

function assertWritableForEdit(db: Db, actor: SessionUser, id: number): void {
  if (!actor.permissions.includes('projects.edit')) throw new AppError('FORBIDDEN', 'You do not have permission to perform this action')
  const p = assertReadProject(db, actor, id)
  if (p.status === 'ARCHIVED') throw new AppError('CONFLICT', 'This project is archived and read-only. Restore it first.')
}

export function setProjectArchived(db: Db, actor: SessionUser, input: z.input<typeof projectArchiveSchema>): ProjectDetail {
  const d = projectArchiveSchema.parse(input)
  transaction(db, () => {
    if (!actor.permissions.includes('projects.edit')) throw new AppError('FORBIDDEN', 'You do not have permission to perform this action')
    const p = assertReadProject(db, actor, d.id)
    const row = db.prepare('SELECT status, status_before_archive FROM projects WHERE id = ?').get(d.id) as unknown as { status: string; status_before_archive: string | null }
    if (d.archived) {
      if (p.status === 'ARCHIVED') throw new AppError('CONFLICT', 'Project is already archived')
      db.prepare(
        `UPDATE projects SET status='ARCHIVED', status_before_archive=?, archived_at=strftime('%Y-%m-%dT%H:%M:%fZ','now'),
         updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=?`
      ).run(row.status, d.id)
      log(db, actor, 'PROJECT_ARCHIVED', 'projects', d.id, d.id, { status: row.status }, { status: 'ARCHIVED' }, d.reason)
    } else {
      if (p.status !== 'ARCHIVED') throw new AppError('CONFLICT', 'Project is not archived')
      const restored = row.status_before_archive ?? 'ACTIVE'
      db.prepare(
        `UPDATE projects SET status=?, status_before_archive=NULL, archived_at=NULL,
         updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=?`
      ).run(restored, d.id)
      log(db, actor, 'PROJECT_RESTORED', 'projects', d.id, d.id, { status: 'ARCHIVED' }, { status: restored }, d.reason)
    }
  })
  return getProject(db, actor, d.id)
}

export function projectActivity(db: Db, actor: SessionUser, input: z.input<typeof projectActivitySchema>): AuditEntry[] {
  const d = projectActivitySchema.parse(input)
  assertReadProject(db, actor, d.projectId)
  return listAuditByProject(db, d.projectId, d.limit, d.offset)
}
