import { createHash } from 'node:crypto'
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import type { SystemDiagnostics } from '@shared/types'
import type { AppContext } from '../context'
import { currentSchemaVersion } from '../db/database'
import { verifyAuditChain } from './audit'

const sha256File = (path: string): string => createHash('sha256').update(readFileSync(path)).digest('hex')

function dirBytes(dir: string): number {
  if (!existsSync(dir)) return 0
  let total = 0
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name)
    if (entry.isDirectory()) total += dirBytes(full)
    else if (entry.isFile()) total += statSync(full).size
  }
  return total
}

function verifyStoredFiles(
  rows: { project_id: number; stored_name: string; sha256: string }[],
  baseDir: string
): { total: number; verified: number; missing: number; corrupted: number } {
  let verified = 0
  let missing = 0
  let corrupted = 0
  for (const r of rows) {
    const fullPath = join(baseDir, `project-${r.project_id}`, r.stored_name)
    if (!existsSync(fullPath)) {
      missing++
    } else if (sha256File(fullPath) !== r.sha256) {
      corrupted++
    } else {
      verified++
    }
  }
  return { total: rows.length, verified, missing, corrupted }
}

export function runSystemDiagnostics(ctx: AppContext, appVersion: string): SystemDiagnostics {
  const db = ctx.db

  const ic = db.prepare('PRAGMA integrity_check').all() as { integrity_check: string }[]
  const icOk = ic.length === 1 && ic[0].integrity_check === 'ok'
  const databaseIntegrity = {
    ok: icOk,
    detail: icOk ? 'ok' : ic.map((r) => r.integrity_check).join('; ')
  }

  const fkRows = db.prepare('PRAGMA foreign_key_check').all()
  const foreignKeys = {
    ok: fkRows.length === 0,
    violationCount: fkRows.length
  }

  const auditRes = verifyAuditChain(db)
  const auditTotal = (db.prepare('SELECT COUNT(*) AS c FROM audit_logs').get() as { c: number }).c
  const auditChain = {
    valid: auditRes.valid,
    checked: auditTotal,
    detail: auditRes.valid ? undefined : `Chain break detected at audit entry #${auditRes.brokenAtId}`
  }

  const attachmentRows = db
    .prepare('SELECT project_id, stored_name, sha256 FROM attachments WHERE deleted_at IS NULL')
    .all() as { project_id: number; stored_name: string; sha256: string }[]
  const attachments = verifyStoredFiles(attachmentRows, ctx.attachmentsDir)

  const reportRows = db
    .prepare(
      `SELECT r.project_id, rr.stored_name, rr.sha256
       FROM report_revisions rr JOIN reports r ON r.id = rr.report_id`
    )
    .all() as { project_id: number; stored_name: string; sha256: string }[]
  const repCheck = verifyStoredFiles(reportRows, ctx.reportsDir)
  const reports = {
    totalRevisions: repCheck.total,
    verified: repCheck.verified,
    missing: repCheck.missing,
    corrupted: repCheck.corrupted
  }

  const database = dirBytes(join(ctx.dataDir, 'db'))
  const backups = dirBytes(ctx.backupDir)
  const attachmentsSize = dirBytes(ctx.attachmentsDir)
  const reportsSize = dirBytes(ctx.reportsDir)
  const qmsSize = dirBytes(ctx.qmsDir)

  return {
    checkedAt: new Date().toISOString(),
    schemaVersion: currentSchemaVersion(db),
    databaseIntegrity,
    foreignKeys,
    auditChain,
    attachments,
    reports,
    storageBytes: {
      database,
      backups,
      attachments: attachmentsSize,
      reports: reportsSize,
      total: database + backups + attachmentsSize + reportsSize + qmsSize
    },
    runtime: {
      appVersion,
      nodeVersion: process.version,
      platform: `${process.platform} (${process.arch})`
    }
  }
}
