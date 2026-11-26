import type { Db } from '../db/database'
import { transaction } from '../db/database'
import type { BoreholeRecord, LocationRecord, SessionUser } from '@shared/types'
import {
  locationSchema,
  locationUpdateSchema,
  boreholeSchema,
  boreholeUpdateSchema,
  idsInProjectSchema,
  attachmentListSchema
} from '@shared/schemas-projects'
import type { z } from 'zod'
import { AppError } from './errors'
import { assertReadProject, assertWriteProject, log, mapDbError, projectTouch } from './access'

const PERM = 'locations.register' as const

/* ---------------------------------- Locations ---------------------------------- */

interface LocRow {
  id: number
  project_id: number
  name: string
  description: string
  latitude: number | null
  longitude: number | null
  elevation_m: number | null
  created_at: string
  borehole_count: number
  sample_count: number
}

const LOC_SELECT = `SELECT l.*,
  (SELECT COUNT(*) FROM boreholes b WHERE b.location_id = l.id) AS borehole_count,
  (SELECT COUNT(*) FROM samples s WHERE s.location_id = l.id) AS sample_count
  FROM locations l`

const toLoc = (r: LocRow): LocationRecord => ({
  id: r.id,
  projectId: r.project_id,
  name: r.name,
  description: r.description,
  latitude: r.latitude,
  longitude: r.longitude,
  elevationM: r.elevation_m,
  boreholeCount: r.borehole_count,
  sampleCount: r.sample_count,
  createdAt: r.created_at
})

export function listLocations(db: Db, user: SessionUser, input: z.input<typeof attachmentListSchema>): LocationRecord[] {
  const { projectId } = attachmentListSchema.parse(input)
  assertReadProject(db, user, projectId)
  return (db.prepare(`${LOC_SELECT} WHERE l.project_id = ? ORDER BY l.name`).all(projectId) as unknown as LocRow[]).map(toLoc)
}

const getLoc = (db: Db, id: number): LocationRecord => {
  const r = db.prepare(`${LOC_SELECT} WHERE l.id = ?`).get(id) as unknown as LocRow | undefined
  if (!r) throw new AppError('NOT_FOUND', 'Location not found')
  return toLoc(r)
}
const LOC_DUP = { 'UNIQUE constraint failed: locations.project_id, locations.name': 'A location with this name already exists in the project' }

export function createLocation(db: Db, actor: SessionUser, input: z.input<typeof locationSchema>): LocationRecord {
  const d = locationSchema.parse(input)
  return transaction(db, () => {
    assertWriteProject(db, actor, d.projectId, PERM)
    try {
      const id = Number(
        db
          .prepare('INSERT INTO locations (project_id, name, description, latitude, longitude, elevation_m, created_by) VALUES (?,?,?,?,?,?,?)')
          .run(d.projectId, d.name, d.description, d.latitude ?? null, d.longitude ?? null, d.elevationM ?? null, actor.id).lastInsertRowid
      )
      projectTouch(db, d.projectId)
      log(db, actor, 'LOCATION_CREATED', 'locations', id, d.projectId, undefined, d)
      return getLoc(db, id)
    } catch (e) {
      return mapDbError(e, LOC_DUP)
    }
  })
}

export function updateLocation(db: Db, actor: SessionUser, input: z.input<typeof locationUpdateSchema>): LocationRecord {
  const d = locationUpdateSchema.parse(input)
  return transaction(db, () => {
    const before = getLoc(db, d.id)
    assertWriteProject(db, actor, before.projectId, PERM)
    try {
      db.prepare(
        `UPDATE locations SET name=?, description=?, latitude=?, longitude=?, elevation_m=?,
         updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=?`
      ).run(d.name, d.description, d.latitude ?? null, d.longitude ?? null, d.elevationM ?? null, d.id)
    } catch (e) {
      mapDbError(e, LOC_DUP)
    }
    const after = getLoc(db, d.id)
    const pick = (l: LocationRecord) => ({ name: l.name, description: l.description, latitude: l.latitude, longitude: l.longitude, elevationM: l.elevationM })
    projectTouch(db, before.projectId)
    log(db, actor, 'LOCATION_UPDATED', 'locations', d.id, before.projectId, pick(before), pick(after))
    return after
  })
}

export function deleteLocation(db: Db, actor: SessionUser, input: z.input<typeof idsInProjectSchema>): void {
  const d = idsInProjectSchema.parse(input)
  transaction(db, () => {
    const before = getLoc(db, d.id)
    if (before.projectId !== d.projectId) throw new AppError('NOT_FOUND', 'Location not found')
    assertWriteProject(db, actor, before.projectId, PERM)
    if (before.boreholeCount || before.sampleCount)
      throw new AppError('CONFLICT', 'This location has boreholes or samples and cannot be deleted')
    if (db.prepare("SELECT 1 FROM attachments WHERE entity_type='LOCATION' AND entity_id=? AND deleted_at IS NULL").get(d.id))
      throw new AppError('CONFLICT', 'This location has attached documents. Remove them first.')
    db.prepare('DELETE FROM locations WHERE id = ?').run(d.id)
    projectTouch(db, before.projectId)
    log(db, actor, 'LOCATION_DELETED', 'locations', d.id, before.projectId, { name: before.name })
  })
}

/* ---------------------------------- Boreholes ---------------------------------- */

interface BhRow {
  id: number
  project_id: number
  location_id: number
  location_name: string
  reference: string
  depth_m: number
  diameter_mm: number | null
  drilling_method: string
  ground_level_m: number | null
  groundwater_depth_m: number | null
  start_date: string | null
  end_date: string | null
  notes: string
  sample_count: number
}

const BH_SELECT = `SELECT b.*, l.name AS location_name,
  (SELECT COUNT(*) FROM samples s WHERE s.borehole_id = b.id) AS sample_count
  FROM boreholes b JOIN locations l ON l.id = b.location_id`

const toBh = (r: BhRow): BoreholeRecord => ({
  id: r.id,
  projectId: r.project_id,
  locationId: r.location_id,
  locationName: r.location_name,
  reference: r.reference,
  depthM: r.depth_m,
  diameterMm: r.diameter_mm,
  drillingMethod: r.drilling_method,
  groundLevelM: r.ground_level_m,
  groundwaterDepthM: r.groundwater_depth_m,
  startDate: r.start_date,
  endDate: r.end_date,
  notes: r.notes,
  sampleCount: r.sample_count
})

export function listBoreholes(db: Db, user: SessionUser, input: z.input<typeof attachmentListSchema>): BoreholeRecord[] {
  const { projectId } = attachmentListSchema.parse(input)
  assertReadProject(db, user, projectId)
  return (db.prepare(`${BH_SELECT} WHERE b.project_id = ? ORDER BY b.reference`).all(projectId) as unknown as BhRow[]).map(toBh)
}

const getBh = (db: Db, id: number): BoreholeRecord => {
  const r = db.prepare(`${BH_SELECT} WHERE b.id = ?`).get(id) as unknown as BhRow | undefined
  if (!r) throw new AppError('NOT_FOUND', 'Borehole not found')
  return toBh(r)
}
const BH_MSG = {
  'UNIQUE constraint failed: boreholes.project_id, boreholes.reference': 'A borehole with this reference already exists in the project',
  'FOREIGN KEY constraint failed': 'The selected location does not belong to this project',
  'CHECK constraint failed': 'Check the dates: end date cannot be before start date'
}

export function createBorehole(db: Db, actor: SessionUser, input: z.input<typeof boreholeSchema>): BoreholeRecord {
  const d = boreholeSchema.parse(input)
  return transaction(db, () => {
    assertWriteProject(db, actor, d.projectId, PERM)
    try {
      const id = Number(
        db
          .prepare(
            `INSERT INTO boreholes (project_id, location_id, reference, depth_m, diameter_mm, drilling_method, ground_level_m,
               groundwater_depth_m, start_date, end_date, notes, created_by) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`
          )
          .run(d.projectId, d.locationId, d.reference, d.depthM, d.diameterMm ?? null, d.drillingMethod, d.groundLevelM ?? null,
            d.groundwaterDepthM ?? null, d.startDate ?? null, d.endDate ?? null, d.notes, actor.id).lastInsertRowid
      )
      projectTouch(db, d.projectId)
      log(db, actor, 'BOREHOLE_CREATED', 'boreholes', id, d.projectId, undefined, d)
      return getBh(db, id)
    } catch (e) {
      return mapDbError(e, BH_MSG)
    }
  })
}

export function updateBorehole(db: Db, actor: SessionUser, input: z.input<typeof boreholeUpdateSchema>): BoreholeRecord {
  const d = boreholeUpdateSchema.parse(input)
  return transaction(db, () => {
    const before = getBh(db, d.id)
    assertWriteProject(db, actor, before.projectId, PERM)
    try {
      db.prepare(
        `UPDATE boreholes SET location_id=?, reference=?, depth_m=?, diameter_mm=?, drilling_method=?, ground_level_m=?,
           groundwater_depth_m=?, start_date=?, end_date=?, notes=?, updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now')
         WHERE id=? AND project_id=?`
      ).run(d.locationId, d.reference, d.depthM, d.diameterMm ?? null, d.drillingMethod, d.groundLevelM ?? null,
        d.groundwaterDepthM ?? null, d.startDate ?? null, d.endDate ?? null, d.notes, d.id, before.projectId)
    } catch (e) {
      mapDbError(e, BH_MSG)
    }
    const after = getBh(db, d.id)
    projectTouch(db, before.projectId)
    log(db, actor, 'BOREHOLE_UPDATED', 'boreholes', d.id, before.projectId, before, after)
    return after
  })
}

export function deleteBorehole(db: Db, actor: SessionUser, input: z.input<typeof idsInProjectSchema>): void {
  const d = idsInProjectSchema.parse(input)
  transaction(db, () => {
    const before = getBh(db, d.id)
    if (before.projectId !== d.projectId) throw new AppError('NOT_FOUND', 'Borehole not found')
    assertWriteProject(db, actor, before.projectId, PERM)
    if (before.sampleCount) throw new AppError('CONFLICT', 'This borehole has samples and cannot be deleted')
    if (db.prepare("SELECT 1 FROM attachments WHERE entity_type='BOREHOLE' AND entity_id=? AND deleted_at IS NULL").get(d.id))
      throw new AppError('CONFLICT', 'This borehole has attached documents. Remove them first.')
    db.prepare('DELETE FROM boreholes WHERE id = ?').run(d.id)
    projectTouch(db, before.projectId)
    log(db, actor, 'BOREHOLE_DELETED', 'boreholes', d.id, before.projectId, { reference: before.reference })
  })
}
