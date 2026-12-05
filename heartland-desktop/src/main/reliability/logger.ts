import { appendFileSync, existsSync, mkdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

export type LogLevel = 'info' | 'warn' | 'error'
export type LogCategory =
  | 'startup'
  | 'cache'
  | 'database'
  | 'permissions'
  | 'renderer'
  | 'updater'
  | 'shutdown'
  | 'recovery'

export interface StructuredLogEntry {
  ts: string
  level: LogLevel
  category: LogCategory
  event: string
  message: string
  meta?: Record<string, unknown>
}

const SENSITIVE_KEY_RE = /password|token|secret|authorization|cookie|hash|session/i

function sanitizeMeta(meta?: Record<string, unknown>): Record<string, unknown> | undefined {
  if (!meta) return undefined
  const out: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(meta)) {
    if (SENSITIVE_KEY_RE.test(k)) {
      out[k] = '[REDACTED]'
    } else if (v instanceof Error) {
      out[k] = { name: v.name, message: v.message, stack: v.stack }
    } else if (v && typeof v === 'object' && !Array.isArray(v)) {
      out[k] = sanitizeMeta(v as Record<string, unknown>)
    } else {
      out[k] = v
    }
  }
  return out
}

export class ReliabilityLogger {
  readonly logFilePath: string
  private readonly maxFileBytes: number
  private readonly maxFiles: number

  constructor(
    readonly logsDir: string,
    opts?: { fileName?: string; maxFileBytes?: number; maxFiles?: number }
  ) {
    this.maxFileBytes = opts?.maxFileBytes ?? 5 * 1024 * 1024 // 5 MB
    this.maxFiles = opts?.maxFiles ?? 5
    this.logFilePath = join(logsDir, opts?.fileName ?? 'heartland.log')
    try {
      mkdirSync(logsDir, { recursive: true })
    } catch {
      /* handled on write / startup checks */
    }
  }

  private rotateIfNeeded(): void {
    try {
      if (!existsSync(this.logFilePath)) return
      const size = statSync(this.logFilePath).size
      if (size < this.maxFileBytes) return

      for (let i = this.maxFiles - 1; i >= 1; i--) {
        const src = `${this.logFilePath}.${i}`
        const dst = `${this.logFilePath}.${i + 1}`
        if (existsSync(src)) {
          if (i + 1 >= this.maxFiles) rmSync(src, { force: true })
          else renameSync(src, dst)
        }
      }
      renameSync(this.logFilePath, `${this.logFilePath}.1`)
    } catch {
      /* never crash caller over log rotation */
    }
  }

  log(
    level: LogLevel,
    category: LogCategory,
    event: string,
    message: string,
    meta?: Record<string, unknown>
  ): void {
    const entry: StructuredLogEntry = {
      ts: new Date().toISOString(),
      level,
      category,
      event,
      message,
      ...(meta ? { meta: sanitizeMeta(meta) } : {})
    }
    try {
      mkdirSync(this.logsDir, { recursive: true })
      this.rotateIfNeeded()
      appendFileSync(this.logFilePath, `${JSON.stringify(entry)}\n`, 'utf8')
    } catch {
      /* fallback safely to stderr when log dir is unwritable */
      console.error(`[${category}:${event}] ${message}`)
    }
  }

  info(category: LogCategory, event: string, message: string, meta?: Record<string, unknown>): void {
    this.log('info', category, event, message, meta)
  }

  warn(category: LogCategory, event: string, message: string, meta?: Record<string, unknown>): void {
    this.log('warn', category, event, message, meta)
  }

  error(category: LogCategory, event: string, message: string, meta?: Record<string, unknown>): void {
    this.log('error', category, event, message, meta)
  }

  readRecentLogs(maxLines = 300): string[] {
    try {
      if (!existsSync(this.logFilePath)) return []
      const raw = readFileSync(this.logFilePath, 'utf8')
      const lines = raw.split(/\r?\n/).filter(Boolean)
      return lines.slice(-maxLines)
    } catch {
      return []
    }
  }

  exportDiagnosticReport(
    targetPath: string,
    context: Record<string, unknown> = {}
  ): { path: string; bytes: number; linesIncluded: number } {
    const recent = this.readRecentLogs(500)
    const report = {
      generatedAt: new Date().toISOString(),
      platform: process.platform,
      arch: process.arch,
      nodeVersion: process.version,
      electronVersion: process.versions.electron ?? null,
      context: sanitizeMeta(context) ?? {},
      recentLogs: recent.map((line) => {
        try {
          return JSON.parse(line) as StructuredLogEntry
        } catch {
          return line
        }
      })
    }
    const serialized = JSON.stringify(report, null, 2)
    writeFileSync(targetPath, serialized, 'utf8')
    return {
      path: targetPath,
      bytes: Buffer.byteLength(serialized, 'utf8'),
      linesIncluded: recent.length
    }
  }
}
