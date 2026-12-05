import { existsSync, mkdirSync, readdirSync, renameSync, rmSync, statSync } from 'node:fs'
import { join } from 'node:path'
import type { ReliabilityLogger } from './logger'
import { ensureDirectoryWritable, isPathEqualOrAncestor } from './storageLayout'

/**
 * Only Chromium's volatile cache directories inside `sessionDataDir` may be
 * cleaned during cache recovery. Database, backups, reports, attachments, and
 * user configuration are never inside this list or directory.
 */
export const VOLATILE_CACHE_DIRS = [
  'Cache',
  'Code Cache',
  'GPUCache',
  'GPUPersistentCache',
  'GrShaderCache',
  'ShaderCache',
  'DawnGraphiteCache',
  'DawnWebGPUCache',
  'Shared Dictionary'
] as const

export interface CacheInspectionResult {
  ok: boolean
  issues: string[]
  lockedPaths: string[]
  permissionDenied: boolean
}

export interface CacheRecoveryResult {
  status: 'HEALTHY' | 'RECOVERED' | 'BLOCKED_OTHER_INSTANCE' | 'PERMISSION_DENIED' | 'FAILED'
  attempts: number
  clearedDirs: string[]
  issues: string[]
  detail: string
}

export function inspectCacheHealth(sessionDataDir: string): CacheInspectionResult {
  const issues: string[] = []
  const lockedPaths: string[] = []
  let permissionDenied = false

  const rootCheck = ensureDirectoryWritable(sessionDataDir)
  if (!rootCheck.ok) {
    issues.push(rootCheck.error ?? `Session cache directory is not writable: ${sessionDataDir}`)
    if (rootCheck.code === 'EACCES' || rootCheck.code === 'EPERM' || rootCheck.code === 'EROFS') {
      permissionDenied = true
    }
    return { ok: false, issues, lockedPaths, permissionDenied }
  }

  for (const name of VOLATILE_CACHE_DIRS) {
    const dir = join(sessionDataDir, name)
    if (!existsSync(dir)) continue
    try {
      const st = statSync(dir)
      if (!st.isDirectory()) {
        issues.push(`Cache path is corrupted (expected folder, found file): ${name}`)
        continue
      }
      // Verify directory listing + probe write access
      readdirSync(dir)
      const subWrite = ensureDirectoryWritable(dir)
      if (!subWrite.ok) {
        issues.push(`${name}: ${subWrite.error}`)
        if (subWrite.code === 'EBUSY' || subWrite.code === 'EPERM' || subWrite.code === 'EACCES') {
          lockedPaths.push(dir)
          if (subWrite.code === 'EACCES') permissionDenied = true
        }
      }
    } catch (err) {
      const e = err as NodeJS.ErrnoException
      issues.push(`${name}: ${e.message}`)
      if (e.code === 'EACCES' || e.code === 'EPERM') permissionDenied = true
      if (e.code === 'EBUSY' || e.code === 'EPERM') lockedPaths.push(dir)
    }
  }

  return {
    ok: issues.length === 0,
    issues,
    lockedPaths,
    permissionDenied
  }
}

export function recoverCacheSafely(opts: {
  sessionDataDir: string
  protectedDataDirs: string[]
  logger: ReliabilityLogger
  hasOtherInstanceRunning?: () => boolean
  maxAttempts?: number
  /** Test/override hook to run cache removal/recreation */
  inspectFn?: (dir: string) => CacheInspectionResult
}): CacheRecoveryResult {
  const maxAttempts = Math.max(1, opts.maxAttempts ?? 1)
  const inspect = opts.inspectFn ?? inspectCacheHealth

  // Defense-in-depth: never run cache cleanup if sessionData overlaps any protected data directory
  for (const protectedDir of opts.protectedDataDirs) {
    if (isPathEqualOrAncestor(opts.sessionDataDir, protectedDir)) {
      const msg = `Refused cache recovery because sessionData (${opts.sessionDataDir}) overlaps protected directory (${protectedDir})`
      opts.logger.error('cache', 'recovery_blocked_overlap', msg)
      return {
        status: 'FAILED',
        attempts: 0,
        clearedDirs: [],
        issues: [msg],
        detail: msg
      }
    }
  }

  const initial = inspect(opts.sessionDataDir)
  if (initial.ok) {
    return {
      status: 'HEALTHY',
      attempts: 0,
      clearedDirs: [],
      issues: [],
      detail: 'Session cache directory is healthy'
    }
  }

  opts.logger.warn('cache', 'cache_error_detected', 'Detected Chromium cache problem before startup', {
    sessionDataDir: opts.sessionDataDir,
    issues: initial.issues,
    permissionDenied: initial.permissionDenied
  })

  if (opts.hasOtherInstanceRunning?.()) {
    const detail = 'Another Heartland Desktop process is running and holding cache locks.'
    opts.logger.warn('cache', 'other_instance_running', detail, {
      sessionDataDir: opts.sessionDataDir,
      lockedPaths: initial.lockedPaths
    })
    return {
      status: 'BLOCKED_OTHER_INSTANCE',
      attempts: 0,
      clearedDirs: [],
      issues: initial.issues,
      detail
    }
  }

  if (initial.permissionDenied) {
    const detail = `Windows denied write access to the cache folder (${opts.sessionDataDir}).`
    opts.logger.error('permissions', 'cache_access_denied', detail, { issues: initial.issues })
    return {
      status: 'PERMISSION_DENIED',
      attempts: 0,
      clearedDirs: [],
      issues: initial.issues,
      detail
    }
  }

  let attempts = 0
  const clearedDirs: string[] = []
  while (attempts < maxAttempts) {
    attempts++
    opts.logger.info('recovery', 'cache_recovery_attempt', `Attempting volatile cache recovery (${attempts}/${maxAttempts})`, {
      sessionDataDir: opts.sessionDataDir
    })

    for (const name of VOLATILE_CACHE_DIRS) {
      const target = join(opts.sessionDataDir, name)
      if (!existsSync(target)) continue
      try {
        // Rename aside first when possible so locked/bad descriptors detach cleanly, then delete
        const staleName = `${target}.stale-${Date.now()}`
        try {
          renameSync(target, staleName)
          rmSync(staleName, { recursive: true, force: true })
        } catch {
          rmSync(target, { recursive: true, force: true })
        }
        clearedDirs.push(name)
      } catch (err) {
        opts.logger.warn('cache', 'cache_dir_clear_failed', `Could not clear volatile cache folder ${name}`, {
          path: target,
          error: (err as Error).message
        })
      }
    }

    try {
      mkdirSync(opts.sessionDataDir, { recursive: true })
    } catch {
      /* caught by recheck below */
    }

    const recheck = inspect(opts.sessionDataDir)
    if (recheck.ok) {
      opts.logger.info('recovery', 'cache_recovery_succeeded', 'Volatile cache recovery succeeded', {
        attempts,
        clearedDirs
      })
      return {
        status: 'RECOVERED',
        attempts,
        clearedDirs,
        issues: [],
        detail: `Cleared and recreated ${clearedDirs.length} volatile cache item(s) safely.`
      }
    }
  }

  const finalCheck = inspect(opts.sessionDataDir)
  opts.logger.error('recovery', 'cache_recovery_failed', 'Cache recovery exhausted retries', {
    attempts,
    issues: finalCheck.issues
  })
  return {
    status: finalCheck.permissionDenied ? 'PERMISSION_DENIED' : 'FAILED',
    attempts,
    clearedDirs,
    issues: finalCheck.issues,
    detail: finalCheck.issues.join('; ') || 'Cache recovery failed after maximum retries'
  }
}
