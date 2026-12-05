import type { Db } from '../db/database'
import { transaction } from '../db/database'
import type { SessionUser, UserRecord, UserSignatureProfile } from '@shared/types'
import type { PermissionKey, RoleName } from '@shared/permissions'
import {
  createUserSchema,
  updateUserSchema,
  setActiveSchema,
  resetPasswordSchema,
  setPermissionsSchema,
  userSignatureUpdateSchema
} from '@shared/schemas'
import type { z } from 'zod'
import { AppError } from './errors'
import { audit } from './audit'
import { hashPassword } from './password'
import { loadPermissions, revokeUserSessions } from './auth'

interface Row {
  id: number
  username: string
  full_name: string
  email: string | null
  role: RoleName
  is_active: number
  last_login_at: string | null
  created_at: string
  signature_data_url?: string | null
  stamp_data_url?: string | null
}

function toRecord(db: Db, r: Row): UserRecord {
  const overrides = db
    .prepare(
      `SELECT p.key AS permission, up.granted FROM user_permissions up
       JOIN permissions p ON p.id = up.permission_id WHERE up.user_id = ? ORDER BY p.key`
    )
    .all(r.id) as { permission: PermissionKey; granted: number }[]
  return {
    id: r.id,
    username: r.username,
    fullName: r.full_name,
    email: r.email,
    role: r.role,
    isActive: !!r.is_active,
    lastLoginAt: r.last_login_at,
    createdAt: r.created_at,
    signatureDataUrl: r.signature_data_url ?? null,
    stampDataUrl: r.stamp_data_url ?? null,
    overrides: overrides.map((o) => ({ permission: o.permission, granted: !!o.granted })),
    permissions: loadPermissions(db, r.id, r.role)
  }
}

const SELECT = `SELECT u.id, u.username, u.full_name, u.email, r.name AS role, u.is_active, u.last_login_at, u.created_at, u.signature_data_url, u.stamp_data_url
                FROM users u JOIN roles r ON r.id = u.role_id`

export function listUsers(db: Db): UserRecord[] {
  return (db.prepare(`${SELECT} ORDER BY u.full_name`).all() as unknown as Row[]).map((r) => toRecord(db, r))
}

function getUser(db: Db, id: number): UserRecord {
  const r = db.prepare(`${SELECT} WHERE u.id = ?`).get(id) as Row | undefined
  if (!r) throw new AppError('NOT_FOUND', 'User not found')
  return toRecord(db, r)
}

function activeDirectorCount(db: Db, excludingId?: number): number {
  return (
    db
      .prepare(
        `SELECT COUNT(*) AS c FROM users u JOIN roles r ON r.id = u.role_id
         WHERE r.name = 'DIRECTOR' AND u.is_active = 1 AND u.id <> ?`
      )
      .get(excludingId ?? -1) as { c: number }
  ).c
}

const snapshot = (u: UserRecord) => ({
  username: u.username,
  fullName: u.fullName,
  email: u.email,
  role: u.role,
  isActive: u.isActive
})

export async function createUser(
  db: Db,
  actor: SessionUser,
  input: z.infer<typeof createUserSchema>
): Promise<UserRecord> {
  const d = createUserSchema.parse(input)
  const hash = await hashPassword(d.password)
  const id = transaction(db, () => {
    if (db.prepare('SELECT 1 FROM users WHERE username = ?').get(d.username))
      throw new AppError('CONFLICT', 'Username already exists')
    const roleId = (db.prepare('SELECT id FROM roles WHERE name = ?').get(d.role) as { id: number }).id
    const res = db
      .prepare('INSERT INTO users (username, full_name, email, role_id, password_hash) VALUES (?,?,?,?,?)')
      .run(d.username, d.fullName, d.email || null, roleId, hash)
    const uid = Number(res.lastInsertRowid)
    audit(db, {
      userId: actor.id,
      username: actor.username,
      action: 'USER_CREATED',
      entityType: 'users',
      entityId: uid,
      newValue: { username: d.username, fullName: d.fullName, role: d.role }
    })
    return uid
  })
  return getUser(db, id)
}

export function updateUser(db: Db, actor: SessionUser, input: z.infer<typeof updateUserSchema>): UserRecord {
  const d = updateUserSchema.parse(input)
  return transaction(db, () => {
    const before = getUser(db, d.id)
    if (before.role === 'DIRECTOR' && d.role !== 'DIRECTOR' && before.isActive && activeDirectorCount(db, d.id) === 0)
      throw new AppError('CONFLICT', 'Cannot change the role of the last active Director')
    const roleId = (db.prepare('SELECT id FROM roles WHERE name = ?').get(d.role) as { id: number }).id
    db.prepare(
      "UPDATE users SET full_name = ?, email = ?, role_id = ?, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id = ?"
    ).run(d.fullName, d.email || null, roleId, d.id)
    const after = getUser(db, d.id)
    audit(db, {
      userId: actor.id,
      username: actor.username,
      action: 'USER_UPDATED',
      entityType: 'users',
      entityId: d.id,
      previousValue: snapshot(before),
      newValue: snapshot(after),
      reason: d.reason
    })
    return after
  })
}

export function setUserActive(db: Db, actor: SessionUser, input: z.infer<typeof setActiveSchema>): UserRecord {
  const d = setActiveSchema.parse(input)
  return transaction(db, () => {
    const before = getUser(db, d.id)
    if (!d.active) {
      if (d.id === actor.id) throw new AppError('CONFLICT', 'You cannot deactivate your own account')
      if (before.role === 'DIRECTOR' && before.isActive && activeDirectorCount(db, d.id) === 0)
        throw new AppError('CONFLICT', 'Cannot deactivate the last active Director')
    }
    db.prepare(
      "UPDATE users SET is_active = ?, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id = ?"
    ).run(d.active ? 1 : 0, d.id)
    if (!d.active) revokeUserSessions(db, d.id)
    audit(db, {
      userId: actor.id,
      username: actor.username,
      action: d.active ? 'USER_ACTIVATED' : 'USER_DEACTIVATED',
      entityType: 'users',
      entityId: d.id,
      previousValue: { isActive: before.isActive },
      newValue: { isActive: d.active },
      reason: d.reason
    })
    return getUser(db, d.id)
  })
}

export async function resetUserPassword(
  db: Db,
  actor: SessionUser,
  input: z.infer<typeof resetPasswordSchema>
): Promise<void> {
  const d = resetPasswordSchema.parse(input)
  const hash = await hashPassword(d.password)
  transaction(db, () => {
    getUser(db, d.id)
    db.prepare(
      "UPDATE users SET password_hash = ?, failed_attempts = 0, locked_until = NULL, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id = ?"
    ).run(hash, d.id)
    revokeUserSessions(db, d.id)
    audit(db, {
      userId: actor.id,
      username: actor.username,
      action: 'PASSWORD_RESET',
      entityType: 'users',
      entityId: d.id
    })
  })
}

export function setUserPermissions(
  db: Db,
  actor: SessionUser,
  input: z.infer<typeof setPermissionsSchema>
): UserRecord {
  const d = setPermissionsSchema.parse(input)
  return transaction(db, () => {
    const before = getUser(db, d.id)
    db.prepare('DELETE FROM user_permissions WHERE user_id = ?').run(d.id)
    const ins = db.prepare(
      'INSERT INTO user_permissions (user_id, permission_id, granted) SELECT ?, id, ? FROM permissions WHERE key = ?'
    )
    // Store only genuine deviations from the role defaults.
    const roleDefaults = new Set(
      (
        db
          .prepare(
            `SELECT p.key FROM role_permissions rp JOIN permissions p ON p.id = rp.permission_id
             JOIN roles r ON r.id = rp.role_id WHERE r.name = ?`
          )
          .all(before.role) as { key: string }[]
      ).map((r) => r.key)
    )
    for (const o of d.overrides) {
      if (roleDefaults.has(o.permission) === o.granted) continue
      ins.run(d.id, o.granted ? 1 : 0, o.permission)
    }
    const after = getUser(db, d.id)
    audit(db, {
      userId: actor.id,
      username: actor.username,
      action: 'USER_PERMISSIONS_CHANGED',
      entityType: 'users',
      entityId: d.id,
      previousValue: before.overrides,
      newValue: after.overrides,
      reason: d.reason
    })
    return after
  })
}

export function getUserSignature(db: Db, userId: number): UserSignatureProfile {
  const row = db
    .prepare('SELECT signature_data_url, stamp_data_url FROM users WHERE id = ?')
    .get(userId) as { signature_data_url: string | null; stamp_data_url: string | null } | undefined
  if (!row) throw new AppError('NOT_FOUND', 'User not found')
  return {
    signatureDataUrl: row.signature_data_url ?? null,
    stampDataUrl: row.stamp_data_url ?? null
  }
}

export function updateUserSignature(
  db: Db,
  actor: SessionUser,
  targetUserId: number,
  input: z.input<typeof userSignatureUpdateSchema>
): UserSignatureProfile {
  const d = userSignatureUpdateSchema.parse(input)
  const sig = d.signatureDataUrl || null
  const stamp = d.stampDataUrl || null
  return transaction(db, () => {
    getUser(db, targetUserId)
    db.prepare(
      "UPDATE users SET signature_data_url = ?, stamp_data_url = ?, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id = ?"
    ).run(sig, stamp, targetUserId)
    audit(db, {
      userId: actor.id,
      username: actor.username,
      action: 'USER_SIGNATURE_UPDATED',
      entityType: 'users',
      entityId: targetUserId,
      newValue: { hasSignature: !!sig, hasStamp: !!stamp }
    })
    return { signatureDataUrl: sig, stampDataUrl: stamp }
  })
}

export function lookupUserSignature(
  db: Db,
  opts: { userId?: number | null; fullName?: string | null }
): UserSignatureProfile {
  if (opts.userId != null) {
    const row = db
      .prepare('SELECT signature_data_url, stamp_data_url FROM users WHERE id = ?')
      .get(opts.userId) as { signature_data_url: string | null; stamp_data_url: string | null } | undefined
    if (row) {
      return {
        signatureDataUrl: row.signature_data_url ?? null,
        stampDataUrl: row.stamp_data_url ?? null
      }
    }
  }
  const name = opts.fullName?.trim()
  if (name) {
    const row = db
      .prepare('SELECT signature_data_url, stamp_data_url FROM users WHERE LOWER(TRIM(full_name)) = LOWER(?) LIMIT 1')
      .get(name) as { signature_data_url: string | null; stamp_data_url: string | null } | undefined
    if (row) {
      return {
        signatureDataUrl: row.signature_data_url ?? null,
        stampDataUrl: row.stamp_data_url ?? null
      }
    }
  }
  return { signatureDataUrl: null, stampDataUrl: null }
}
