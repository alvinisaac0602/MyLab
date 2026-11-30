import type { Db } from '../db/database'
import { transaction } from '../db/database'
import type { SessionUser } from '@shared/types'
import type { PermissionKey, RoleName } from '@shared/permissions'
import { loginSchema, setupSchema, changePasswordSchema } from '@shared/schemas'
import type { z } from 'zod'
import { AppError } from './errors'
import { audit } from './audit'
import { hashPassword, verifyPassword, newSessionToken, sha256 } from './password'

const MAX_FAILED = 5
const LOCK_MINUTES = 15
// Used to equalise timing when the username does not exist.
let dummyHash: Promise<string> | null = null

interface UserRow {
  id: number
  username: string
  full_name: string
  role: RoleName
  password_hash: string
  is_active: number
  failed_attempts: number
  locked_until: string | null
}

export function loadPermissions(db: Db, userId: number, role: RoleName): PermissionKey[] {
  const base = db
    .prepare(
      `SELECT p.key FROM role_permissions rp
       JOIN permissions p ON p.id = rp.permission_id JOIN roles r ON r.id = rp.role_id WHERE r.name = ?`
    )
    .all(role) as { key: PermissionKey }[]
  const overrides = db
    .prepare(
      `SELECT p.key AS permission, up.granted FROM user_permissions up
       JOIN permissions p ON p.id = up.permission_id WHERE up.user_id = ?`
    )
    .all(userId) as { permission: PermissionKey; granted: number }[]
  const set = new Set<PermissionKey>(base.map((b) => b.key))
  for (const o of overrides) o.granted ? set.add(o.permission) : set.delete(o.permission)
  return [...set]
}

export function sessionUserById(db: Db, id: number): SessionUser | null {
  const hasOrgCol = (
    db.prepare("SELECT 1 AS ok FROM pragma_table_info('users') WHERE name = 'organization_id'").get() as
      | { ok: number }
      | undefined
  )?.ok
  const r = db
    .prepare(
      hasOrgCol
        ? `SELECT u.id, u.username, u.full_name, u.organization_id, u.laboratory_id, r.name AS role
           FROM users u JOIN roles r ON r.id = u.role_id
           WHERE u.id = ? AND u.is_active = 1`
        : `SELECT u.id, u.username, u.full_name, 1 AS organization_id, 1 AS laboratory_id, r.name AS role
           FROM users u JOIN roles r ON r.id = u.role_id
           WHERE u.id = ? AND u.is_active = 1`
    )
    .get(id) as
    | { id: number; username: string; full_name: string; organization_id: number; laboratory_id: number; role: RoleName }
    | undefined
  if (!r) return null
  return {
    id: r.id,
    username: r.username,
    fullName: r.full_name,
    role: r.role,
    permissions: loadPermissions(db, r.id, r.role),
    organizationId: r.organization_id ?? 1,
    laboratoryId: r.laboratory_id ?? 1
  }
}

export function needsSetup(db: Db): boolean {
  return (db.prepare('SELECT COUNT(*) AS c FROM users').get() as { c: number }).c === 0
}

/** First-run: creates the initial Director. No default credentials ever exist. */
export async function setupFirstDirector(db: Db, input: z.infer<typeof setupSchema>): Promise<SessionUser> {
  const data = setupSchema.parse(input)
  const hash = await hashPassword(data.password)
  const id = transaction(db, () => {
    if (!needsSetup(db)) throw new AppError('CONFLICT', 'Setup has already been completed')
    const roleId = (db.prepare("SELECT id FROM roles WHERE name = 'DIRECTOR'").get() as { id: number }).id
    const res = db
      .prepare('INSERT INTO users (username, full_name, email, role_id, password_hash) VALUES (?,?,?,?,?)')
      .run(data.username, data.fullName, data.email || null, roleId, hash)
    const uid = Number(res.lastInsertRowid)
    audit(db, {
      userId: uid,
      username: data.username,
      action: 'SETUP_COMPLETED',
      entityType: 'users',
      entityId: uid,
      newValue: { username: data.username, role: 'DIRECTOR' }
    })
    return uid
  })
  return sessionUserById(db, id)!
}

export async function login(
  db: Db,
  input: z.infer<typeof loginSchema>
): Promise<{ token: string; user: SessionUser }> {
  const { username, password } = loginSchema.parse(input)
  const row = db
    .prepare(
      `SELECT u.id, u.username, u.full_name, r.name AS role, u.password_hash, u.is_active,
              u.failed_attempts, u.locked_until
       FROM users u JOIN roles r ON r.id = u.role_id WHERE u.username = ?`
    )
    .get(username) as UserRow | undefined

  const invalid = new AppError('UNAUTHENTICATED', 'Invalid username or password')

  if (!row) {
    dummyHash ??= hashPassword('dummy-password-for-timing')
    await verifyPassword(password, await dummyHash)
    audit(db, { action: 'LOGIN_FAILED', entityType: 'users', newValue: { username, reason: 'unknown user' } })
    throw invalid
  }
  if (row.locked_until && new Date(row.locked_until) > new Date()) {
    audit(db, { userId: row.id, username: row.username, action: 'LOGIN_BLOCKED', reason: 'account locked' })
    throw new AppError('LOCKED', 'Account temporarily locked after repeated failed attempts. Try again later.')
  }
  const ok = await verifyPassword(password, row.password_hash)
  if (!ok) {
    const attempts = row.failed_attempts + 1
    const lock = attempts >= MAX_FAILED ? new Date(Date.now() + LOCK_MINUTES * 60_000).toISOString() : null
    transaction(db, () => {
      db.prepare('UPDATE users SET failed_attempts = ?, locked_until = ? WHERE id = ?').run(
        lock ? 0 : attempts,
        lock,
        row.id
      )
      audit(db, {
        userId: row.id,
        username: row.username,
        action: lock ? 'ACCOUNT_LOCKED' : 'LOGIN_FAILED',
        entityType: 'users',
        entityId: row.id
      })
    })
    throw invalid
  }
  if (!row.is_active) {
    audit(db, { userId: row.id, username: row.username, action: 'LOGIN_BLOCKED', reason: 'account deactivated' })
    throw new AppError('FORBIDDEN', 'This account has been deactivated. Contact a Director.')
  }
  const token = newSessionToken()
  transaction(db, () => {
    db.prepare('UPDATE users SET failed_attempts = 0, locked_until = NULL, last_login_at = ? WHERE id = ?').run(
      new Date().toISOString(),
      row.id
    )
    db.prepare('INSERT INTO sessions (user_id, token_hash) VALUES (?, ?)').run(row.id, sha256(token))
    audit(db, { userId: row.id, username: row.username, action: 'LOGIN', entityType: 'users', entityId: row.id })
  })
  return { token, user: sessionUserById(db, row.id)! }
}

/** Validates token, enforces idle timeout, deactivation and revocation; refreshes activity. */
export function validateSession(db: Db, token: string | undefined, timeoutMinutes: number): SessionUser {
  if (!token) throw new AppError('UNAUTHENTICATED', 'Not signed in')
  const s = db
    .prepare('SELECT id, user_id, last_activity, revoked_at FROM sessions WHERE token_hash = ?')
    .get(sha256(token)) as { id: number; user_id: number; last_activity: string; revoked_at: string | null } | undefined
  if (!s || s.revoked_at) throw new AppError('UNAUTHENTICATED', 'Session ended. Please sign in again.')
  if (Date.now() - new Date(s.last_activity).getTime() > timeoutMinutes * 60_000) {
    db.prepare("UPDATE sessions SET revoked_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id = ?").run(s.id)
    throw new AppError('UNAUTHENTICATED', 'Session expired due to inactivity.')
  }
  const user = sessionUserById(db, s.user_id)
  if (!user) throw new AppError('UNAUTHENTICATED', 'Account is no longer active')
  db.prepare("UPDATE sessions SET last_activity = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id = ?").run(s.id)
  return user
}

export function logout(db: Db, token: string | undefined): void {
  if (!token) return
  const s = db
    .prepare('SELECT s.id, s.user_id, u.username FROM sessions s JOIN users u ON u.id = s.user_id WHERE token_hash = ? AND revoked_at IS NULL')
    .get(sha256(token)) as { id: number; user_id: number; username: string } | undefined
  if (!s) return
  transaction(db, () => {
    db.prepare("UPDATE sessions SET revoked_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id = ?").run(s.id)
    audit(db, { userId: s.user_id, username: s.username, action: 'LOGOUT', entityType: 'users', entityId: s.user_id })
  })
}

export function revokeUserSessions(db: Db, userId: number): void {
  db.prepare(
    "UPDATE sessions SET revoked_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE user_id = ? AND revoked_at IS NULL"
  ).run(userId)
}

export async function changeOwnPassword(
  db: Db,
  actor: SessionUser,
  input: z.infer<typeof changePasswordSchema>
): Promise<void> {
  const data = changePasswordSchema.parse(input)
  const row = db.prepare('SELECT password_hash FROM users WHERE id = ?').get(actor.id) as { password_hash: string }
  if (!(await verifyPassword(data.currentPassword, row.password_hash)))
    throw new AppError('VALIDATION', 'Current password is incorrect')
  const hash = await hashPassword(data.newPassword)
  transaction(db, () => {
    db.prepare("UPDATE users SET password_hash = ?, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id = ?").run(
      hash,
      actor.id
    )
    audit(db, {
      userId: actor.id,
      username: actor.username,
      action: 'PASSWORD_CHANGED',
      entityType: 'users',
      entityId: actor.id
    })
  })
}
