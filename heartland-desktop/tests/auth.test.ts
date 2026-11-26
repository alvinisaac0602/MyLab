import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { makeCtx, seedDirector, seedUser, PASSWORD } from './helpers'
import { login, logout, needsSetup, setupFirstDirector, validateSession, changeOwnPassword } from '../src/main/services/auth'
import { hashPassword, verifyPassword } from '../src/main/services/password'
import { setUserActive, resetUserPassword } from '../src/main/services/users'
import { AppError } from '../src/main/services/errors'
import { passwordSchema } from '../src/shared/schemas'

let t: ReturnType<typeof makeCtx>
beforeEach(() => (t = makeCtx()))
afterEach(() => t.cleanup())

describe('password hashing', () => {
  it('never stores plaintext and verifies correctly', async () => {
    const h = await hashPassword(PASSWORD)
    expect(h).not.toContain(PASSWORD)
    expect(h.startsWith('scrypt$')).toBe(true)
    expect(await verifyPassword(PASSWORD, h)).toBe(true)
    expect(await verifyPassword('wrong', h)).toBe(false)
  })
  it('uses a unique salt per hash', async () => {
    expect(await hashPassword(PASSWORD)).not.toBe(await hashPassword(PASSWORD))
  })
  it('rejects malformed stored hashes', async () => {
    expect(await verifyPassword('x', 'garbage')).toBe(false)
  })
  it('enforces password policy', () => {
    expect(passwordSchema.safeParse('short1A').success).toBe(false)
    expect(passwordSchema.safeParse('alllowercase123').success).toBe(false)
    expect(passwordSchema.safeParse(PASSWORD).success).toBe(true)
  })
})

describe('first-run setup', () => {
  it('creates a single director and then refuses further setup', async () => {
    expect(needsSetup(t.ctx.db)).toBe(true)
    const u = await seedDirector(t.ctx)
    expect(u.role).toBe('DIRECTOR')
    expect(needsSetup(t.ctx.db)).toBe(false)
    await expect(setupFirstDirector(t.ctx.db, { username: 'other', fullName: 'Other One', email: '', password: PASSWORD })).rejects.toThrow(/already/)
  })
  it('stores only a hash in the database', async () => {
    await seedDirector(t.ctx)
    const row = t.ctx.db.prepare('SELECT password_hash FROM users').get() as { password_hash: string }
    expect(row.password_hash).not.toContain(PASSWORD)
  })
})

describe('login and sessions', () => {
  it('logs in with valid credentials (case-insensitive username)', async () => {
    await seedDirector(t.ctx)
    const r = await login(t.ctx.db, { username: 'DIRECTOR', password: PASSWORD })
    expect(r.user.username).toBe('director')
    expect(validateSession(t.ctx.db, r.token, 30).id).toBe(r.user.id)
  })
  it('gives the same generic error for unknown user and wrong password', async () => {
    await seedDirector(t.ctx)
    const a = await login(t.ctx.db, { username: 'nobody', password: 'x' }).catch((e) => e as AppError)
    const b = await login(t.ctx.db, { username: 'director', password: 'x' }).catch((e) => e as AppError)
    expect((a as AppError).message).toBe((b as AppError).message)
    expect((a as AppError).code).toBe('UNAUTHENTICATED')
  })
  it('locks the account after 5 failed attempts, even for the right password', async () => {
    await seedDirector(t.ctx)
    for (let i = 0; i < 5; i++) await login(t.ctx.db, { username: 'director', password: 'bad' }).catch(() => undefined)
    await expect(login(t.ctx.db, { username: 'director', password: PASSWORD })).rejects.toMatchObject({ code: 'LOCKED' })
  })
  it('rejects missing tokens, unknown tokens and logged-out tokens', async () => {
    await seedDirector(t.ctx)
    expect(() => validateSession(t.ctx.db, undefined, 30)).toThrow()
    expect(() => validateSession(t.ctx.db, 'nope', 30)).toThrow()
    const { token } = await login(t.ctx.db, { username: 'director', password: PASSWORD })
    logout(t.ctx.db, token)
    expect(() => validateSession(t.ctx.db, token, 30)).toThrow(/ended/)
  })
  it('expires idle sessions', async () => {
    await seedDirector(t.ctx)
    const { token } = await login(t.ctx.db, { username: 'director', password: PASSWORD })
    t.ctx.db.exec("UPDATE sessions SET last_activity = '2000-01-01T00:00:00.000Z'")
    expect(() => validateSession(t.ctx.db, token, 30)).toThrow(/inactivity/)
  })
  it('stores only a hash of the session token', async () => {
    await seedDirector(t.ctx)
    const { token } = await login(t.ctx.db, { username: 'director', password: PASSWORD })
    const rows = t.ctx.db.prepare('SELECT token_hash FROM sessions').all() as { token_hash: string }[]
    expect(rows.some((r) => r.token_hash === token)).toBe(false)
  })
})

describe('account activation and password management', () => {
  it('deactivation ends sessions and blocks login; reactivation restores access', async () => {
    const dir = await seedDirector(t.ctx)
    const tech = await seedUser(t.ctx, dir, 'tech1', 'TECHNICIAN')
    const { token } = await login(t.ctx.db, { username: 'tech1', password: PASSWORD })
    setUserActive(t.ctx.db, dir, { id: tech.id, active: false, reason: 'left company' })
    expect(() => validateSession(t.ctx.db, token, 30)).toThrow()
    await expect(login(t.ctx.db, { username: 'tech1', password: PASSWORD })).rejects.toMatchObject({ code: 'FORBIDDEN' })
    setUserActive(t.ctx.db, dir, { id: tech.id, active: true, reason: 'returned' })
    await expect(login(t.ctx.db, { username: 'tech1', password: PASSWORD })).resolves.toBeTruthy()
  })
  it('admin reset invalidates old password and sessions', async () => {
    const dir = await seedDirector(t.ctx)
    const tech = await seedUser(t.ctx, dir, 'tech1', 'TECHNICIAN')
    const { token } = await login(t.ctx.db, { username: 'tech1', password: PASSWORD })
    await resetUserPassword(t.ctx.db, dir, { id: tech.id, password: 'An0therStrongPw' })
    expect(() => validateSession(t.ctx.db, token, 30)).toThrow()
    await expect(login(t.ctx.db, { username: 'tech1', password: PASSWORD })).rejects.toThrow()
    await expect(login(t.ctx.db, { username: 'tech1', password: 'An0therStrongPw' })).resolves.toBeTruthy()
  })
  it('self-service change requires the current password', async () => {
    const dir = await seedDirector(t.ctx)
    await expect(changeOwnPassword(t.ctx.db, dir, { currentPassword: 'wrong', newPassword: 'N3wStrongPassw0rd' })).rejects.toThrow(/incorrect/)
    await changeOwnPassword(t.ctx.db, dir, { currentPassword: PASSWORD, newPassword: 'N3wStrongPassw0rd' })
    await expect(login(t.ctx.db, { username: 'director', password: 'N3wStrongPassw0rd' })).resolves.toBeTruthy()
  })
})
