import type { Db } from '../db/database'
import { transaction } from '../db/database'
import type { SampleRecord, SessionUser } from '@shared/types'
import { sampleSchema, sampleUpdateSchema, sampleStatusSchema, sampleListSchema } from '@shared/schemas-projects'
import type { SampleStatus } from '@shared/projects'
import type { z } from 'zod'
import { AppError } from './errors'
import { assertReadProject, assertWriteProject, log, mapDbError, projectScope, projectTouch } from './access'
import { syncWorkflowOnSampleRegisteredInTx } from './workflow'
import { enqueueSyncEvent } from './sync'

interface Row {
  id: number
  project_id: number
  project_reference: string
  project_name: string
  reference: string
  location_id: number | null
  location_name: string | null
  borehole_id: number | null
  borehole_reference: string | null
  origin_field_test_id: number | null
  origin_field_test_ref: string | null
  sample_type: SampleRecord['sampleType']
  depth_from_m: number | null
  depth_to_m: number | null
  date_sampled: string | null
  sampled_by_id: number | null
  sampled_by_name: string | null
  received_at: string | null
  received_by_id: number | null
  received_by_name: string | null
  assigned_lab_user_id: number | null
  assigned_lab_user_name: string | null
  description: string
  storage_location: string
  status: SampleStatus
  created_at: string
}

const SELECT = `SELECT s.*, p.reference AS project_reference, p.name AS project_name, l.name AS location_name,
  b.reference AS borehole_reference, ft.test_reference AS origin_field_test_ref,
  u.full_name AS sampled_by_name, ur.full_name AS received_by_name, ul.full_name AS assigned_lab_user_name
  FROM samples s JOIN projects p ON p.id = s.project_id
  LEFT JOIN locations l ON l.id = s.location_id
  LEFT JOIN boreholes b ON b.id = s.borehole_id
  LEFT JOIN field_tests ft ON ft.id = s.origin_field_test_id
  LEFT JOIN users u ON u.id = s.sampled_by_id
  LEFT JOIN users ur ON ur.id = s.received_by_id
  LEFT JOIN users ul ON ul.id = s.assigned_lab_user_id`

const toRecord = (r: Row): SampleRecord => ({
  id: r.id,
  projectId: r.project_id,
  projectReference: r.project_reference,
  projectName: r.project_name,
  reference: r.reference,
  locationId: r.location_id,
  locationName: r.location_name,
  boreholeId: r.borehole_id,
  boreholeReference: r.borehole_reference,
  originFieldTestId: r.origin_field_test_id,
  originFieldTestRef: r.origin_field_test_ref,
  sampleType: r.sample_type,
  depthFromM: r.depth_from_m,
  depthToM: r.depth_to_m,
  dateSampled: r.date_sampled,
  sampledById: r.sampled_by_id,
  sampledByName: r.sampled_by_name,
  receivedAt: r.received_at,
  receivedById: r.received_by_id,
  receivedByName: r.received_by_name,
  assignedLabUserId: r.assigned_lab_user_id,
  assignedLabUserName: r.assigned_lab_user_name,
  description: r.description,
  storageLocation: r.storage_location,
  status: r.status,
  createdAt: r.created_at
})

export function getSample(db: Db, id: number): SampleRecord {
  const r = db.prepare(`${SELECT} WHERE s.id = ?`).get(id) as unknown as Row | undefined
  if (!r) throw new AppError('NOT_FOUND', 'Sample not found')
  return toRecord(r)
}

export function listSamples(db: Db, user: SessionUser, input: z.input<typeof sampleListSchema> = {}): SampleRecord[] {
  const f = sampleListSchema.parse(input)
  const scope = projectScope(user)
  const where = [scope.sql]
  const params: (string | number)[] = [...scope.params]
  if (f.projectId) {
    assertReadProject(db, user, f.projectId)
    where.push('s.project_id = ?')
    params.push(f.projectId)
  }
  if (f.status) {
    where.push('s.status = ?')
    params.push(f.status)
  }
  if (f.search) {
    const like = `%${f.search.replace(/[%_\\]/g, (c) => '\\' + c)}%`
    where.push("(s.reference LIKE ? ESCAPE '\\' OR s.description LIKE ? ESCAPE '\\' OR p.reference LIKE ? ESCAPE '\\')")
    params.push(like, like, like)
  }
  return (db.prepare(`${SELECT} WHERE ${where.join(' AND ')} ORDER BY s.id DESC`).all(...params) as unknown as Row[]).map(toRecord)
}

function nextSampleReference(db: Db, projectId: number): string {
  const n = (db.prepare('SELECT COUNT(*) AS c FROM samples WHERE project_id = ?').get(projectId) as unknown as { c: number }).c
  for (let i = n + 1; ; i++) {
    const ref = `S-${String(i).padStart(4, '0')}`
    if (!db.prepare('SELECT 1 FROM samples WHERE project_id = ? AND reference = ?').get(projectId, ref)) return ref
  }
}

/** Resolves location, borehole & originating field investigation links within a single project. */
function resolveLinks(
  db: Db,
  projectId: number,
  locationId?: number | null,
  boreholeId?: number | null,
  originFieldTestId?: number | null
): { locationId: number | null; boreholeId: number | null; originFieldTestId: number | null } {
  let locId = locationId ?? null
  let bhId = boreholeId ?? null

  if (originFieldTestId != null) {
    const ft = db
      .prepare('SELECT id, location_id, borehole_id FROM field_tests WHERE id = ? AND project_id = ?')
      .get(originFieldTestId, projectId) as { id: number; location_id: number; borehole_id: number | null } | undefined
    if (!ft) throw new AppError('VALIDATION', 'The originating field investigation does not belong to this project')
    if (locId != null && locId !== ft.location_id) {
      throw new AppError('VALIDATION', 'The selected location does not match the originating field investigation')
    }
    if (bhId != null && ft.borehole_id != null && bhId !== ft.borehole_id) {
      throw new AppError('VALIDATION', 'The selected borehole does not match the originating field investigation')
    }
    locId = locId ?? ft.location_id
    bhId = bhId ?? ft.borehole_id
  }

  if (bhId != null) {
    const b = db.prepare('SELECT location_id FROM boreholes WHERE id = ? AND project_id = ?').get(bhId, projectId) as
      | { location_id: number }
      | undefined
    if (!b) throw new AppError('VALIDATION', 'The selected borehole does not belong to this project')
    if (locId != null && locId !== b.location_id) throw new AppError('VALIDATION', 'The selected borehole is not at the selected location')
    return { locationId: b.location_id, boreholeId: bhId, originFieldTestId: originFieldTestId ?? null }
  }
  if (locId != null && !db.prepare('SELECT 1 FROM locations WHERE id = ? AND project_id = ?').get(locId, projectId))
    throw new AppError('VALIDATION', 'The selected location does not belong to this project')
  return { locationId: locId, boreholeId: null, originFieldTestId: originFieldTestId ?? null }
}

const DUP = { 'UNIQUE constraint failed: samples.project_id, samples.reference': 'A sample with this reference already exists in the project' }

export function createSample(db: Db, actor: SessionUser, input: z.input<typeof sampleSchema>): SampleRecord {
  const d = sampleSchema.parse(input)
  return transaction(db, () => {
    assertWriteProject(db, actor, d.projectId, 'samples.register')
    const links = resolveLinks(db, d.projectId, d.locationId, d.boreholeId, d.originFieldTestId)
    if (d.sampledById != null && !db.prepare('SELECT 1 FROM users WHERE id = ? AND is_active = 1').get(d.sampledById))
      throw new AppError('VALIDATION', 'Sampled-by user must be active')
    const reference = d.reference || nextSampleReference(db, d.projectId)
    try {
      const id = Number(
        db
          .prepare(
            `INSERT INTO samples (project_id, reference, location_id, borehole_id, origin_field_test_id, sample_type,
               depth_from_m, depth_to_m, date_sampled, sampled_by_id, received_at, received_by_id, assigned_lab_user_id,
               description, storage_location, created_by)
             VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`
          )
          .run(
            d.projectId,
            reference,
            links.locationId,
            links.boreholeId,
            links.originFieldTestId,
            d.sampleType,
            d.depthFromM ?? null,
            d.depthToM ?? null,
            d.dateSampled ?? null,
            d.sampledById ?? actor.id,
            d.receivedAt ?? null,
            d.receivedById ?? (d.receivedAt ? actor.id : null),
            d.assignedLabUserId ?? null,
            d.description,
            d.storageLocation,
            actor.id
          ).lastInsertRowid
      )
      syncWorkflowOnSampleRegisteredInTx(db, actor, id, true)
      projectTouch(db, d.projectId)
      log(db, actor, 'SAMPLE_REGISTERED', 'samples', id, d.projectId, undefined, { ...d, reference, ...links })
      enqueueSyncEvent(db, {
        organizationId: actor.organizationId ?? 1,
        laboratoryId: actor.laboratoryId ?? 1,
        projectId: d.projectId,
        entityType: 'samples',
        entityId: id,
        operation: 'CREATE',
        payload: { reference, sampleType: d.sampleType, originFieldTestId: links.originFieldTestId },
        userId: actor.id
      })
      return getSample(db, id)
    } catch (e) {
      return mapDbError(e, DUP)
    }
  })
}

/** Reference and project are immutable so every downstream record stays traceable. */
export function updateSample(db: Db, actor: SessionUser, input: z.input<typeof sampleUpdateSchema>): SampleRecord {
  const d = sampleUpdateSchema.parse(input)
  return transaction(db, () => {
    const before = getSample(db, d.id)
    assertWriteProject(db, actor, before.projectId, 'samples.register')
    if (before.status === 'DISPOSED') throw new AppError('CONFLICT', 'Disposed samples cannot be edited')
    if (d.projectId !== before.projectId) throw new AppError('VALIDATION', 'A sample cannot be moved to another project')
    if (d.reference && d.reference.toLowerCase() !== before.reference.toLowerCase())
      throw new AppError('VALIDATION', 'The sample reference cannot be changed after registration')
    const links = resolveLinks(db, before.projectId, d.locationId, d.boreholeId, d.originFieldTestId)
    db.prepare(
      `UPDATE samples SET location_id=?, borehole_id=?, origin_field_test_id=?, sample_type=?, depth_from_m=?, depth_to_m=?,
         date_sampled=?, sampled_by_id=?, received_at=?, received_by_id=?, assigned_lab_user_id=?, description=?, storage_location=?,
         updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=?`
    ).run(
      links.locationId,
      links.boreholeId,
      links.originFieldTestId,
      d.sampleType,
      d.depthFromM ?? null,
      d.depthToM ?? null,
      d.dateSampled ?? null,
      d.sampledById ?? null,
      d.receivedAt ?? null,
      d.receivedById ?? null,
      d.assignedLabUserId ?? null,
      d.description,
      d.storageLocation,
      d.id
    )
    const after = getSample(db, d.id)
    projectTouch(db, before.projectId)
    log(db, actor, 'SAMPLE_UPDATED', 'samples', d.id, before.projectId, before, after)
    return after
  })
}

const TRANSITIONS: Record<SampleStatus, SampleStatus[]> = {
  REGISTERED: ['IN_TESTING', 'DISPOSED'],
  IN_TESTING: ['REGISTERED', 'TESTED', 'DISPOSED'],
  TESTED: ['IN_TESTING', 'DISPOSED'],
  DISPOSED: []
}

export function setSampleStatus(db: Db, actor: SessionUser, input: z.input<typeof sampleStatusSchema>): SampleRecord {
  const d = sampleStatusSchema.parse(input)
  return transaction(db, () => {
    const before = getSample(db, d.id)
    assertWriteProject(db, actor, before.projectId, 'samples.register')
    if (!TRANSITIONS[before.status].includes(d.status))
      throw new AppError('CONFLICT', `Cannot change a sample from ${before.status} to ${d.status}`)
    if (d.status === 'DISPOSED' && d.reason.trim().length < 3) throw new AppError('VALIDATION', 'A reason is required to dispose a sample')
    db.prepare("UPDATE samples SET status=?, updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=?").run(d.status, d.id)
    projectTouch(db, before.projectId)
    log(db, actor, 'SAMPLE_STATUS_CHANGED', 'samples', d.id, before.projectId, { status: before.status }, { status: d.status }, d.reason)
    return getSample(db, d.id)
  })
}
