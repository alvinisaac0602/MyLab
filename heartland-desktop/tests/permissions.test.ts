import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { makeCtx, seedDirector, seedUser } from './helpers'
import { requirePermission, hasPermission } from '../src/main/services/permissions'
import { setUserActive, setUserPermissions, updateUser } from '../src/main/services/users'
import { sessionUserById } from '../src/main/services/auth'
import { ROLE_DEFAULTS, ALL_PERMISSION_KEYS, resolvePermissions } from '../src/shared/permissions'

let t: ReturnType<typeof makeCtx>
beforeEach(() => (t = makeCtx()))
afterEach(() => t.cleanup())

describe('role defaults', () => {
  it('Director holds every permission', async () => {
    const d = await seedDirector(t.ctx)
    expect([...d.permissions].sort()).toEqual([...ALL_PERMISSION_KEYS].sort())
  })
  it('database seed matches the shared role defaults', async () => {
    const d = await seedDirector(t.ctx)
    const eng = await seedUser(t.ctx, d, 'eng1', 'ENGINEER')
    const tech = await seedUser(t.ctx, d, 'tech1', 'TECHNICIAN')
    expect([...eng.permissions].sort()).toEqual([...ROLE_DEFAULTS.ENGINEER].sort())
    expect([...tech.permissions].sort()).toEqual([...ROLE_DEFAULTS.TECHNICIAN].sort())
  })
  it('technicians cannot approve, manage users or view audit logs', async () => {
    const d = await seedDirector(t.ctx)
    const tech = await seedUser(t.ctx, d, 'tech1', 'TECHNICIAN')
    for (const p of ['results.approve', 'reports.approve', 'users.manage', 'audit.view', 'backups.manage'] as const) {
      expect(hasPermission(tech, p)).toBe(false)
      expect(() => requirePermission(tech, p)).toThrow(/permission/)
    }
    expect(hasPermission(tech, 'samples.register')).toBe(true)
  })
  it('only Directors approve final reports by default', async () => {
    const d = await seedDirector(t.ctx)
    const eng = await seedUser(t.ctx, d, 'eng1', 'ENGINEER')
    expect(hasPermission(eng, 'reports.approve')).toBe(false)
    expect(hasPermission(eng, 'results.approve')).toBe(true)
  })
})

describe('granular overrides', () => {
  it('grants and denies on top of role defaults and audits the change', async () => {
    const d = await seedDirector(t.ctx)
    const tech = await seedUser(t.ctx, d, 'tech1', 'TECHNICIAN')
    setUserPermissions(t.ctx.db, d, {
      id: tech.id,
      overrides: [
        { permission: 'reports.generate', granted: true },
        { permission: 'results.submit', granted: false }
      ],
      reason: 'senior technician'
    })
    const after = sessionUserById(t.ctx.db, tech.id)!
    expect(after.permissions).toContain('reports.generate')
    expect(after.permissions).not.toContain('results.submit')
    const log = t.ctx.db.prepare("SELECT reason FROM audit_logs WHERE action = 'USER_PERMISSIONS_CHANGED'").get() as { reason: string }
    expect(log.reason).toBe('senior technician')
  })
  it('does not store overrides equal to role defaults', async () => {
    const d = await seedDirector(t.ctx)
    const tech = await seedUser(t.ctx, d, 'tech1', 'TECHNICIAN')
    setUserPermissions(t.ctx.db, d, { id: tech.id, overrides: [{ permission: 'samples.register', granted: true }], reason: 'noop test' })
    expect((t.ctx.db.prepare('SELECT COUNT(*) c FROM user_permissions').get() as { c: number }).c).toBe(0)
  })
  it('resolvePermissions applies overrides purely', () => {
    const r = resolvePermissions('TECHNICIAN', [{ permission: 'audit.view', granted: true }, { permission: 'samples.register', granted: false }])
    expect(r).toContain('audit.view')
    expect(r).not.toContain('samples.register')
  })
})

describe('last-director protection', () => {
  it('cannot deactivate yourself or the last active Director', async () => {
    const d = await seedDirector(t.ctx)
    expect(() => setUserActive(t.ctx.db, d, { id: d.id, active: false, reason: 'testing' })).toThrow(/own account/)
    const d2 = await seedUser(t.ctx, d, 'dir2', 'DIRECTOR')
    // dir2 may deactivate director while another remains active...
    setUserActive(t.ctx.db, d2, { id: d.id, active: false, reason: 'rotation' })
    // ...but cannot then deactivate the only one left (themselves is blocked first; use a fresh actor)
    expect(() => setUserActive(t.ctx.db, d, { id: d2.id, active: false, reason: 'lockout attempt' })).toThrow(/last active Director/)
  })
  it('cannot demote the last active Director', async () => {
    const d = await seedDirector(t.ctx)
    expect(() => updateUser(t.ctx.db, d, { id: d.id, fullName: 'Dana Director', email: '', role: 'ENGINEER' })).toThrow(/last active Director/)
  })
})
