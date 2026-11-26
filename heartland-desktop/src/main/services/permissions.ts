import type { SessionUser } from '@shared/types'
import type { PermissionKey } from '@shared/permissions'
import { AppError } from './errors'

export function hasPermission(user: SessionUser, perm: PermissionKey | PermissionKey[]): boolean {
  const need = Array.isArray(perm) ? perm : [perm]
  return need.every((p) => user.permissions.includes(p))
}

export function requirePermission(user: SessionUser, perm: PermissionKey | PermissionKey[]): void {
  if (!hasPermission(user, perm)) throw new AppError('FORBIDDEN', 'You do not have permission to perform this action')
}
