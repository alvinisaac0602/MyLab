import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { AppContext } from '../src/main/context'
import { setupFirstDirector, login, validateSession } from '../src/main/services/auth'
import { createUser } from '../src/main/services/users'
import type { SessionUser } from '../src/shared/types'
import type { RoleName } from '../src/shared/permissions'

export const PASSWORD = 'Str0ngPassw0rd!'

export function makeCtx(): { ctx: AppContext; cleanup: () => void } {
  const dir = mkdtempSync(join(tmpdir(), 'heartland-test-'))
  const ctx = new AppContext(dir)
  return {
    ctx,
    cleanup: () => {
      try {
        ctx.close()
      } catch {
        /* closed */
      }
      rmSync(dir, { recursive: true, force: true })
    }
  }
}

export async function seedDirector(ctx: AppContext): Promise<SessionUser> {
  return setupFirstDirector(ctx.db, { username: 'director', fullName: 'Dana Director', email: '', password: PASSWORD })
}

export async function seedUser(ctx: AppContext, actor: SessionUser, username: string, role: RoleName): Promise<SessionUser> {
  const u = await createUser(ctx.db, actor, { username, fullName: `${username} Person`, email: '', password: PASSWORD, role })
  const { token } = await login(ctx.db, { username, password: PASSWORD })
  return validateSession(ctx.db, token, 30) && { id: u.id, username, fullName: u.fullName, role, permissions: u.permissions }
}
