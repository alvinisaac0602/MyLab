import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { makeCtx, seedDirector, seedUser } from './helpers'
import { createClient, listClients, setClientActive, updateClient } from '../src/main/services/clients'
import { createProject, getProject, listProjects, projectActivity, setProjectArchived, updateProject } from '../src/main/services/projects'
import { createBorehole, createLocation, deleteBorehole, deleteLocation, listBoreholes, listLocations, updateLocation } from '../src/main/services/sitedata'
import { createSample, listSamples, setSampleStatus, updateSample } from '../src/main/services/samples'
import { addAttachment, listAttachments, removeAttachment, resolveAttachmentFile } from '../src/main/services/attachments'
import { getDashboard } from '../src/main/services/dashboard'
import { migrate } from '../src/main/db/database'
import { migrations } from '../src/main/db/migrations'
import type { SessionUser } from '../src/shared/types'

let t: ReturnType<typeof makeCtx>
let dir: SessionUser, eng: SessionUser, tech: SessionUser, outsider: SessionUser
let clientId: number

beforeEach(async () => {
  t = makeCtx()
  dir = await seedDirector(t.ctx)
  eng = await seedUser(t.ctx, dir, 'eng1', 'ENGINEER')
  tech = await seedUser(t.ctx, dir, 'tech1', 'TECHNICIAN')
  outsider = await seedUser(t.ctx, dir, 'tech2', 'TECHNICIAN')
  clientId = createClient(t.ctx.db, dir, { name: 'Acme Construction' }).id
})
afterEach(() => t.cleanup())

const mkProject = (over: Record<string, unknown> = {}) =>
  createProject(t.ctx.db, dir, {
    name: 'Bridge Foundation Study',
    clientId,
    location: 'Riverside Road',
    projectType: 'Geotechnical Investigation',
    consultingEngineerId: eng.id,
    assignments: [{ userId: eng.id, role: 'ENGINEER' }, { userId: tech.id, role: 'TECHNICIAN' }],
    ...over
  } as never)

describe('clients', () => {
  it('creates, lists, updates and (de)activates clients; names are unique ignoring case', () => {
    expect(() => createClient(t.ctx.db, dir, { name: 'acme construction' })).toThrow(/already exists/)
    const c = updateClient(t.ctx.db, dir, { id: clientId, name: 'Acme Ltd', email: 'a@acme.test' } as never)
    expect(c.name).toBe('Acme Ltd')
    expect(setClientActive(t.ctx.db, dir, { id: clientId, active: false }).isActive).toBe(false)
    expect(listClients(t.ctx.db)).toHaveLength(1)
  })
  it('rejects invalid input', () => {
    expect(() => createClient(t.ctx.db, dir, { name: 'x' })).toThrow()
    expect(() => createClient(t.ctx.db, dir, { name: 'Valid Name', email: 'not-an-email' })).toThrow()
  })
})

describe('project creation and validation', () => {
  it('creates a project with an auto reference, assignments and an audit entry', () => {
    const p = mkProject()
    expect(p.reference).toMatch(/^HL-\d{4}-001$/)
    expect(mkProject({ name: 'Second Project' }).reference).toMatch(/-002$/)
    expect(p.assignments.map((a) => a.role).sort()).toEqual(['ENGINEER', 'TECHNICIAN'])
    expect(p.status).toBe('PLANNED')
    const act = projectActivity(t.ctx.db, dir, { projectId: p.id })
    expect(act[0]).toMatchObject({ action: 'PROJECT_CREATED', projectId: p.id })
  })
  it('enforces unique references (case-insensitive)', () => {
    mkProject({ reference: 'P-100' })
    expect(() => mkProject({ reference: 'p-100' })).toThrow(/already exists/)
  })
  it('validates dates, client and people roles', () => {
    expect(() => mkProject({ startDate: '2026-05-10', completionDate: '2026-05-01' })).toThrow(/before start/)
    expect(() => mkProject({ startDate: '2026-02-30' })).toThrow(/Invalid date/)
    expect(() => mkProject({ clientId: 999 })).toThrow(/active client/)
    expect(() => mkProject({ consultingEngineerId: tech.id })).toThrow(/Engineer or Director/)
    expect(() => mkProject({ assignments: [{ userId: eng.id, role: 'TECHNICIAN' }] })).toThrow(/cannot be assigned/)
    expect(() => mkProject({ assignments: [{ userId: tech.id, role: 'TECHNICIAN' }, { userId: tech.id, role: 'TECHNICIAN' }] })).toThrow(/once/)
    setClientActive(t.ctx.db, dir, { id: clientId, active: false })
    expect(() => mkProject()).toThrow(/active client/)
  })
  it('records before/after and the reason when a project is edited', () => {
    const p = mkProject()
    updateProject(t.ctx.db, dir, { ...p, id: p.id, name: 'Renamed Study', reason: 'client request', assignments: [] } as never)
    const e = projectActivity(t.ctx.db, dir, { projectId: p.id })[0]
    expect(e.action).toBe('PROJECT_UPDATED')
    expect(e.reason).toBe('client request')
    expect(e.previousValue).toContain('Bridge Foundation Study')
    expect(e.newValue).toContain('Renamed Study')
  })
})

describe('access control by assignment', () => {
  it('limits technicians/engineers to assigned projects; directors see everything', () => {
    const p = mkProject()
    expect(listProjects(t.ctx.db, dir)).toHaveLength(1)
    expect(listProjects(t.ctx.db, tech)).toHaveLength(1)
    expect(listProjects(t.ctx.db, eng)).toHaveLength(1)
    expect(listProjects(t.ctx.db, outsider)).toHaveLength(0)
    expect(() => getProject(t.ctx.db, outsider, p.id)).toThrow(/access/)
    expect(() => projectActivity(t.ctx.db, outsider, { projectId: p.id })).toThrow(/access/)
    expect(() => listLocations(t.ctx.db, outsider, { projectId: p.id })).toThrow(/access/)
    expect(() => getProject(t.ctx.db, dir, 9999)).toThrow(/not found/)
  })
  it('consulting engineer sees the project even without an explicit assignment row', () => {
    mkProject({ assignments: [] })
    expect(listProjects(t.ctx.db, eng)).toHaveLength(1)
  })
  it('outsiders cannot write to a project', () => {
    const p = mkProject()
    expect(() => createLocation(t.ctx.db, outsider, { projectId: p.id, name: 'BH-A' })).toThrow(/access/)
    expect(() => createSample(t.ctx.db, outsider, { projectId: p.id, sampleType: 'BULK' })).toThrow(/access/)
  })
  it('permission is required even for assigned users (engineers cannot register samples by default)', () => {
    const p = mkProject()
    expect(() => createSample(t.ctx.db, eng, { projectId: p.id, sampleType: 'BULK' })).toThrow(/permission/)
    expect(() => updateProject(t.ctx.db, tech, { ...p, id: p.id } as never)).toThrow(/permission/)
  })
})

describe('listing, filtering and archiving', () => {
  it('filters by search, status, client and start date; archived hidden by default', () => {
    const c2 = createClient(t.ctx.db, dir, { name: 'Beta Roads' }).id
    mkProject({ reference: 'A-1', startDate: '2026-01-10', status: 'ACTIVE' })
    mkProject({ reference: 'B-1', name: 'Highway Pavement', clientId: c2, startDate: '2026-06-01' })
    const all = () => listProjects(t.ctx.db, dir, {} as never)
    expect(all()).toHaveLength(2)
    expect(listProjects(t.ctx.db, dir, { search: 'highway' })).toHaveLength(1)
    expect(listProjects(t.ctx.db, dir, { search: 'Beta' })).toHaveLength(1)
    expect(listProjects(t.ctx.db, dir, { status: 'ACTIVE' }).map((p) => p.reference)).toEqual(['A-1'])
    expect(listProjects(t.ctx.db, dir, { clientId: c2 }).map((p) => p.reference)).toEqual(['B-1'])
    expect(listProjects(t.ctx.db, dir, { dateFrom: '2026-05-01' }).map((p) => p.reference)).toEqual(['B-1'])
    expect(listProjects(t.ctx.db, dir, { dateTo: '2026-02-01' }).map((p) => p.reference)).toEqual(['A-1'])
    expect(listProjects(t.ctx.db, dir, { search: '100%' })).toHaveLength(0) // wildcard is escaped
    const p = all()[0]
    setProjectArchived(t.ctx.db, dir, { id: p.id, archived: true, reason: 'finished' })
    expect(all()).toHaveLength(1)
    expect(listProjects(t.ctx.db, dir, { includeArchived: true })).toHaveLength(2)
    expect(listProjects(t.ctx.db, dir, { status: 'ARCHIVED' })).toHaveLength(1)
  })
  it('archived projects are read-only until restored; restore returns the previous status', () => {
    const p = mkProject({ status: 'ACTIVE' })
    setProjectArchived(t.ctx.db, dir, { id: p.id, archived: true, reason: 'finished' })
    expect(() => createLocation(t.ctx.db, dir, { projectId: p.id, name: 'L1' })).toThrow(/archived/)
    expect(() => updateProject(t.ctx.db, dir, { ...p, id: p.id } as never)).toThrow(/archived/)
    expect(() => setProjectArchived(t.ctx.db, dir, { id: p.id, archived: true, reason: 'again' })).toThrow(/already/)
    expect(() => setProjectArchived(t.ctx.db, dir, { id: p.id, archived: false, reason: '' })).toThrow(/reason/)
    expect(setProjectArchived(t.ctx.db, dir, { id: p.id, archived: false, reason: 'reopened' }).status).toBe('ACTIVE')
    expect(createLocation(t.ctx.db, dir, { projectId: p.id, name: 'L1' }).name).toBe('L1')
  })
  it('database rejects an inconsistent archived state', () => {
    const p = mkProject()
    expect(() => t.ctx.db.prepare("UPDATE projects SET status='ARCHIVED' WHERE id=?").run(p.id)).toThrow(/CHECK/)
  })
})

describe('locations, boreholes and relational integrity', () => {
  it('registers locations and boreholes, rejects duplicates and bad values', () => {
    const p = mkProject()
    const l = createLocation(t.ctx.db, tech, { projectId: p.id, name: 'TP-1', latitude: 24.7, longitude: 46.7 })
    expect(() => createLocation(t.ctx.db, tech, { projectId: p.id, name: 'tp-1' })).toThrow(/already exists/)
    expect(() => createLocation(t.ctx.db, tech, { projectId: p.id, name: 'X', latitude: 95 })).toThrow()
    const b = createBorehole(t.ctx.db, tech, { projectId: p.id, locationId: l.id, reference: 'BH-1', depthM: 15 })
    expect(b.locationName).toBe('TP-1')
    expect(() => createBorehole(t.ctx.db, tech, { projectId: p.id, locationId: l.id, reference: 'bh-1', depthM: 5 })).toThrow(/already exists/)
    expect(() => createBorehole(t.ctx.db, tech, { projectId: p.id, locationId: l.id, reference: 'BH-2', depthM: 0 })).toThrow()
    expect(updateLocation(t.ctx.db, tech, { id: l.id, projectId: p.id, name: 'TP-1A' } as never).boreholeCount).toBe(1)
    expect(listBoreholes(t.ctx.db, tech, { projectId: p.id })).toHaveLength(1)
  })
  it('a borehole cannot reference a location from another project (service and database level)', () => {
    const p1 = mkProject()
    const p2 = mkProject({ name: 'Other Project' })
    const l2 = createLocation(t.ctx.db, dir, { projectId: p2.id, name: 'L-other' })
    expect(() => createBorehole(t.ctx.db, dir, { projectId: p1.id, locationId: l2.id, reference: 'BH-1', depthM: 10 })).toThrow(/does not belong/)
    expect(() =>
      t.ctx.db.prepare("INSERT INTO boreholes (project_id, location_id, reference, depth_m) VALUES (?,?,?,?)").run(p1.id, l2.id, 'RAW', 5)
    ).toThrow(/FOREIGN KEY/)
  })
  it('protects locations and boreholes that are referenced', () => {
    const p = mkProject()
    const l = createLocation(t.ctx.db, dir, { projectId: p.id, name: 'L1' })
    const b = createBorehole(t.ctx.db, dir, { projectId: p.id, locationId: l.id, reference: 'BH-1', depthM: 10 })
    expect(() => deleteLocation(t.ctx.db, dir, { id: l.id, projectId: p.id })).toThrow(/boreholes or samples/)
    const s = createSample(t.ctx.db, dir, { projectId: p.id, boreholeId: b.id, sampleType: 'DISTURBED' })
    expect(() => deleteBorehole(t.ctx.db, dir, { id: b.id, projectId: p.id })).toThrow(/has samples/)
    expect(() => t.ctx.db.prepare('DELETE FROM boreholes WHERE id=?').run(b.id)).toThrow(/FOREIGN KEY/)
    expect(s.locationId).toBe(l.id)
    const l2 = createLocation(t.ctx.db, dir, { projectId: p.id, name: 'Empty' })
    deleteLocation(t.ctx.db, dir, { id: l2.id, projectId: p.id })
    expect(listLocations(t.ctx.db, dir, { projectId: p.id })).toHaveLength(1)
  })
})

describe('sample register', () => {
  it('auto-numbers samples per project and records who registered them', () => {
    const p = mkProject()
    const p2 = mkProject({ name: 'Other Project' })
    const s1 = createSample(t.ctx.db, tech, { projectId: p.id, sampleType: 'BULK', depthFromM: 0.5, depthToM: 1.5 })
    const s2 = createSample(t.ctx.db, tech, { projectId: p.id, sampleType: 'DISTURBED' })
    const s3 = createSample(t.ctx.db, dir, { projectId: p2.id, sampleType: 'BULK' })
    expect([s1.reference, s2.reference, s3.reference]).toEqual(['S-0001', 'S-0002', 'S-0001'])
    expect(s1.sampledByName).toContain('tech1')
    expect(s1.projectId).toBe(p.id)
  })
  it('validates references, depths and links', () => {
    const p = mkProject()
    const p2 = mkProject({ name: 'Other Project' })
    createSample(t.ctx.db, tech, { projectId: p.id, reference: 'CUBE-1', sampleType: 'CONCRETE_CUBE' })
    expect(() => createSample(t.ctx.db, tech, { projectId: p.id, reference: 'cube-1', sampleType: 'BULK' })).toThrow(/already exists/)
    expect(() => createSample(t.ctx.db, tech, { projectId: p.id, sampleType: 'BULK', depthFromM: 3, depthToM: 1 })).toThrow(/Depth to/)
    expect(() => createSample(t.ctx.db, tech, { projectId: p.id, sampleType: 'BULK', locationId: 12345 })).toThrow(/does not belong/)
    const lo = createLocation(t.ctx.db, dir, { projectId: p2.id, name: 'L' })
    const bo = createBorehole(t.ctx.db, dir, { projectId: p2.id, locationId: lo.id, reference: 'B', depthM: 5 })
    expect(() => createSample(t.ctx.db, tech, { projectId: p.id, sampleType: 'BULK', boreholeId: bo.id })).toThrow(/does not belong/)
    expect(() =>
      t.ctx.db.prepare("INSERT INTO samples (project_id, reference, borehole_id, sample_type) VALUES (?,?,?,?)").run(p.id, 'RAW', bo.id, 'BULK')
    ).toThrow(/FOREIGN KEY/)
    expect(() => createSample(t.ctx.db, tech, { projectId: p.id, sampleType: 'WRONG' as never })).toThrow()
  })
  it('keeps the reference immutable and honours the status lifecycle', () => {
    const p = mkProject()
    const s = createSample(t.ctx.db, tech, { projectId: p.id, sampleType: 'BULK' })
    expect(() => updateSample(t.ctx.db, tech, { ...s, id: s.id, projectId: p.id, reference: 'NEW-REF' } as never)).toThrow(/cannot be changed/)
    expect(updateSample(t.ctx.db, tech, { id: s.id, projectId: p.id, reference: s.reference, sampleType: 'BULK', description: 'Brown sandy clay' } as never).description).toBe('Brown sandy clay')
    expect(() => setSampleStatus(t.ctx.db, tech, { id: s.id, status: 'TESTED' })).toThrow(/Cannot change/)
    setSampleStatus(t.ctx.db, tech, { id: s.id, status: 'IN_TESTING' })
    setSampleStatus(t.ctx.db, tech, { id: s.id, status: 'TESTED' })
    expect(() => setSampleStatus(t.ctx.db, tech, { id: s.id, status: 'DISPOSED' })).toThrow(/reason/)
    setSampleStatus(t.ctx.db, tech, { id: s.id, status: 'DISPOSED', reason: 'retention period over' })
    expect(() => setSampleStatus(t.ctx.db, tech, { id: s.id, status: 'REGISTERED' })).toThrow(/Cannot change/)
    expect(() => updateSample(t.ctx.db, tech, { id: s.id, projectId: p.id, sampleType: 'BULK' } as never)).toThrow(/Disposed/)
  })
  it('lists samples only from accessible projects and computes progress', () => {
    const p = mkProject()
    const p2 = mkProject({ name: 'Hidden Project', assignments: [] })
    createSample(t.ctx.db, dir, { projectId: p2.id, sampleType: 'BULK' })
    const a = createSample(t.ctx.db, tech, { projectId: p.id, sampleType: 'BULK' })
    createSample(t.ctx.db, tech, { projectId: p.id, sampleType: 'BULK' })
    setSampleStatus(t.ctx.db, tech, { id: a.id, status: 'IN_TESTING' })
    setSampleStatus(t.ctx.db, tech, { id: a.id, status: 'TESTED' })
    expect(listSamples(t.ctx.db, tech)).toHaveLength(2)
    expect(listSamples(t.ctx.db, dir)).toHaveLength(3)
    expect(listSamples(t.ctx.db, dir, { projectId: p.id, status: 'TESTED' })).toHaveLength(1)
    expect(() => listSamples(t.ctx.db, tech, { projectId: p2.id })).toThrow(/access/)
    const d = getProject(t.ctx.db, tech, p.id)
    expect(d.progressPct).toBe(50)
    expect(d.counts.samples).toBe(2)
    expect(d.sampleStatus.TESTED).toBe(1)
    expect(getDashboard(t.ctx, tech).samples).toMatchObject({ total: 2, tested: 1, awaitingTest: 1 })
  })
})

describe('attachments', () => {
  const src = (name: string, content: string | Buffer = 'hello world') => {
    const d = join(t.ctx.dataDir, 'src')
    mkdirSync(d, { recursive: true })
    const p = join(d, name)
    writeFileSync(p, content)
    return p
  }
  it('stores a file with checksum, lists it with its target label and opens it after an integrity check', async () => {
    const p = mkProject()
    const s = createSample(t.ctx.db, tech, { projectId: p.id, sampleType: 'BULK' })
    const a = await addAttachment(t.ctx, tech, { projectId: p.id, entityType: 'SAMPLE', entityId: s.id }, src('photo.JPG', Buffer.from([1, 2, 3, 4])))
    expect(a.entityLabel).toBe('Sample S-0001')
    expect(a.mimeType).toBe('image/jpeg')
    expect(a.sha256).toHaveLength(64)
    expect(listAttachments(t.ctx.db, tech, { projectId: p.id })).toHaveLength(1)
    const f = await resolveAttachmentFile(t.ctx, tech, a.id)
    expect(readFileSync(f.path)).toEqual(Buffer.from([1, 2, 3, 4]))
    writeFileSync(f.path, 'tampered')
    await expect(resolveAttachmentFile(t.ctx, tech, a.id)).rejects.toThrow(/Integrity/)
  })
  it('rejects disallowed types, empty files, wrong targets and unauthorised users', async () => {
    const p = mkProject()
    const p2 = mkProject({ name: 'Other Project' })
    const s2 = createSample(t.ctx.db, dir, { projectId: p2.id, sampleType: 'BULK' })
    const target = { projectId: p.id, entityType: 'PROJECT' as const, entityId: p.id }
    await expect(addAttachment(t.ctx, tech, target, src('run.exe'))).rejects.toThrow(/not allowed/)
    await expect(addAttachment(t.ctx, tech, target, src('empty.pdf', ''))).rejects.toThrow(/empty/)
    await expect(addAttachment(t.ctx, tech, target, join(t.ctx.dataDir, 'missing.pdf'))).rejects.toThrow(/not found/)
    await expect(addAttachment(t.ctx, tech, { projectId: p.id, entityType: 'SAMPLE', entityId: s2.id }, src('a.pdf'))).rejects.toThrow(/does not belong/)
    await expect(addAttachment(t.ctx, tech, { ...target, entityId: p2.id }, src('a.pdf'))).rejects.toThrow(/does not belong/)
    await expect(addAttachment(t.ctx, outsider, target, src('a.pdf'))).rejects.toThrow(/access/)
    expect(listAttachments(t.ctx.db, dir, { projectId: p.id })).toHaveLength(0)
  })
  it('removal is soft, needs a reason, is audited, and is limited to uploader or editors', async () => {
    const p = mkProject()
    const target = { projectId: p.id, entityType: 'PROJECT' as const, entityId: p.id }
    const a = await addAttachment(t.ctx, tech, target, src('doc.pdf'))
    expect(() => removeAttachment(t.ctx.db, tech, { id: a.id, reason: '' })).toThrow(/reason/)
    removeAttachment(t.ctx.db, tech, { id: a.id, reason: 'wrong file' })
    expect(listAttachments(t.ctx.db, tech, { projectId: p.id })).toHaveLength(0)
    expect((t.ctx.db.prepare('SELECT COUNT(*) c FROM attachments').get() as { c: number }).c).toBe(1)
    expect(projectActivity(t.ctx.db, dir, { projectId: p.id })[0]).toMatchObject({ action: 'ATTACHMENT_REMOVED', reason: 'wrong file' })
    await expect(resolveAttachmentFile(t.ctx, tech, a.id)).rejects.toThrow(/not found/)
  })
  it('archived projects reject new attachments', async () => {
    const p = mkProject()
    setProjectArchived(t.ctx.db, dir, { id: p.id, archived: true, reason: 'done' })
    await expect(addAttachment(t.ctx, dir, { projectId: p.id, entityType: 'PROJECT', entityId: p.id }, src('a.pdf'))).rejects.toThrow(/archived/)
  })
})

describe('migration from Phase 1 database', () => {
  it('upgrades a v1 database in place without losing data', async () => {
    const file = join(t.ctx.dataDir, 'v1.sqlite')
    const old = new DatabaseSync(file)
    old.exec('PRAGMA foreign_keys = ON')
    old.exec(migrations[0].sql)
    old.exec('PRAGMA user_version = 1')
    old.exec("INSERT INTO roles (name,label) VALUES ('DIRECTOR','Director')")
    old.exec("INSERT INTO users (username, full_name, role_id, password_hash) VALUES ('legacy','Legacy User',1,'h')")
    expect(migrate(old)).toBe(migrations[migrations.length - 1].version)
    expect((old.prepare('SELECT username FROM users').get() as { username: string }).username).toBe('legacy')
    expect(old.prepare("SELECT name FROM sqlite_master WHERE name IN ('projects','samples','attachments')").all()).toHaveLength(3)
    expect((old.prepare("SELECT COUNT(*) c FROM permissions WHERE key IN ('clients.manage','locations.register')").get() as { c: number }).c).toBe(2)
    old.close()
  })
})
