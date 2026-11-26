import type { AppContext } from '../context'
import { currentSchemaVersion } from '../db/database'
import type { DashboardData, SessionUser } from '@shared/types'
import { listAudit, verifyAuditChain } from './audit'
import { listFieldTests } from './fieldTests'
import { listLabTests } from './labTests'
import { listProjects } from './projects'
import { listReports } from './reports'
import { listSamples } from './samples'

export function getDashboard(ctx: AppContext, user: SessionUser): DashboardData {
  const db = ctx.db
  const mine = listProjects(db, user, { includeArchived: true })
  const sampleRows = listSamples(db, user)
  const labRows = listLabTests(db, user)
  const fieldRows = listFieldTests(db, user)
  const reportRows = listReports(db, user)
  const byStatus = (s: string) => mine.filter((p) => p.status === s).length
  const clientCount = (db.prepare('SELECT COUNT(*) AS c FROM clients WHERE is_active = 1').get() as unknown as { c: number }).c
  const users = db.prepare('SELECT COUNT(*) AS total, COALESCE(SUM(is_active),0) AS active FROM users').get() as {
    total: number
    active: number
  }
  const last = db
    .prepare("SELECT created_at FROM backup_records WHERE status = 'VERIFIED' ORDER BY id DESC LIMIT 1")
    .get() as { created_at: string } | undefined
  const since = new Date(Date.now() - 13 * 86_400_000).toISOString().slice(0, 10)
  const counts = db
    .prepare(
      `SELECT substr(created_at,1,10) AS day, COUNT(*) AS c FROM audit_logs
       WHERE created_at >= ? GROUP BY day`
    )
    .all(since) as { day: string; c: number }[]
  const map = new Map(counts.map((c) => [c.day, c.c]))
  const activity = Array.from({ length: 14 }, (_, i) => {
    const day = new Date(Date.now() - (13 - i) * 86_400_000).toISOString().slice(0, 10)
    return { day, count: map.get(day) ?? 0 }
  })
  return {
    projects: {
      active: byStatus('ACTIVE'),
      planned: byStatus('PLANNED'),
      onHold: byStatus('ON_HOLD'),
      completed: byStatus('COMPLETED'),
      archived: byStatus('ARCHIVED')
    },
    samples: {
      total: sampleRows.length,
      awaitingTest: sampleRows.filter((s) => s.status === 'REGISTERED').length,
      inTesting: sampleRows.filter((s) => s.status === 'IN_TESTING').length,
      tested: sampleRows.filter((s) => s.status === 'TESTED').length
    },
    activeClients: clientCount,
    activeUsers: users.active,
    totalUsers: users.total,
    schemaVersion: currentSchemaVersion(db),
    lastBackupAt: last?.created_at ?? null,
    dataDirectory: ctx.dataDir,
    activity,
    recent: listAudit(db, { limit: 8, offset: 0 }),
    auditChainValid: verifyAuditChain(db).valid,
    testing: {
      labTotal: labRows.length,
      labPendingQa: labRows.filter((t) => t.status === 'SUBMITTED' || t.status === 'UNDER_REVIEW').length,
      labApproved: labRows.filter((t) => t.status === 'APPROVED' || t.status === 'RELEASED').length,
      fieldTotal: fieldRows.length,
      fieldPendingQa: fieldRows.filter((t) => t.status === 'SUBMITTED' || t.status === 'UNDER_REVIEW').length,
      fieldApproved: fieldRows.filter((t) => t.status === 'APPROVED' || t.status === 'RELEASED').length,
      reportsTotal: reportRows.length,
      reportsIssued: reportRows.filter((r) => r.revisions.some((rev) => rev.status === 'ISSUED')).length
    }
  }
}
