import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { Activity, Building2, DatabaseBackup, FolderKanban, HardDrive, ShieldCheck, TestTubes, Users } from 'lucide-react'
import type { DashboardData } from '@shared/types'
import { call } from '../api'
import { Alert, EmptyState, PageHeader, Spinner, fmtDate } from '../components/ui'
import { useAuth } from '../auth'

function Stat({ icon: Icon, label, value, sub }: { icon: typeof Users; label: string; value: React.ReactNode; sub?: React.ReactNode }) {
  return (
    <div className="card flex items-start gap-3 p-4">
      <div className="rounded-md bg-brand-50 p-2 text-brand-600"><Icon className="h-5 w-5" /></div>
      <div className="min-w-0">
        <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">{label}</div>
        <div className="text-xl font-semibold text-slate-900">{value}</div>
        {sub && <div className="truncate text-xs text-slate-500">{sub}</div>}
      </div>
    </div>
  )
}

export function DashboardPage() {
  const { user, can } = useAuth()
  const [d, setD] = useState<DashboardData | null>(null)
  const [err, setErr] = useState<string | null>(null)
  useEffect(() => {
    call<DashboardData>('dashboard:get').then(setD).catch((e) => setErr(e.message))
  }, [])
  if (err) return <Alert>{err}</Alert>
  if (!d) return <Spinner />

  const backupAge = d.lastBackupAt ? (Date.now() - new Date(d.lastBackupAt).getTime()) / 3_600_000 : null
  return (
    <>
      <PageHeader title={`Welcome, ${user?.fullName}`} subtitle="Laboratory and workstation overview" />
      <div className="mb-4 grid grid-cols-3 gap-4">
        <Stat
          icon={FolderKanban}
          label="Active projects"
          value={d.projects.active}
          sub={`${d.projects.planned} planned · ${d.projects.completed} completed`}
        />
        <Stat
          icon={TestTubes}
          label="Samples"
          value={d.samples.total}
          sub={`${d.samples.awaitingTest} awaiting · ${d.samples.inTesting} testing · ${d.samples.tested} tested`}
        />
        <Stat icon={Building2} label="Active clients" value={d.activeClients} sub="Client directory" />
      </div>
      <div className="mb-5 grid grid-cols-4 gap-4">
        <Stat icon={Users} label="Active users" value={d.activeUsers} sub={`${d.totalUsers} accounts total`} />
        <Stat
          icon={DatabaseBackup}
          label="Last backup"
          value={d.lastBackupAt ? fmtDate(d.lastBackupAt) : 'Never'}
          sub={backupAge !== null && backupAge > 48 ? 'Older than 48 hours' : 'Verified'}
        />
        <Stat icon={HardDrive} label="Database schema" value={`v${d.schemaVersion}`} sub={d.dataDirectory} />
        <Stat
          icon={ShieldCheck}
          label="Audit trail"
          value={d.auditChainValid ? 'Intact' : 'TAMPERED'}
          sub="Hash-chain verification"
        />
      </div>
      {!d.auditChainValid && <div className="mb-5"><Alert>The audit log failed integrity verification. Restore from a verified backup and contact a Director.</Alert></div>}
      {can('backups.manage') && (!d.lastBackupAt || (backupAge ?? 0) > 48) && (
        <div className="mb-5"><Alert kind="warning">No recent verified backup. Open Backup and Restore to create one.</Alert></div>
      )}
      <div className="grid grid-cols-5 gap-4">
        <div className="card col-span-3 p-4">
          <div className="mb-3 flex items-center gap-2 text-sm font-semibold"><Activity className="h-4 w-4 text-brand-600" /> System activity — last 14 days</div>
          <div className="h-56">
            <ResponsiveContainer>
              <BarChart data={d.activity}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="day" tickFormatter={(v: string) => v.slice(5)} tick={{ fontSize: 11 }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                <Tooltip />
                <Bar dataKey="count" name="Audited events" fill="#2f6fd6" radius={[3, 3, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
        <div className="card col-span-2 p-4">
          <div className="mb-3 text-sm font-semibold">Testing & Reporting Pipeline</div>
          <div className="space-y-2.5 text-sm">
            <div className="flex items-center justify-between border-b border-slate-100 pb-2">
              <Link to="/laboratory" className="font-medium text-brand-700 hover:underline">Laboratory Tests</Link>
              <span className="text-xs text-slate-600">
                <b>{d.testing.labTotal}</b> total · {d.testing.labPendingQa} pending QA · {d.testing.labApproved} approved
              </span>
            </div>
            <div className="flex items-center justify-between border-b border-slate-100 pb-2">
              <Link to="/field" className="font-medium text-brand-700 hover:underline">Field Investigations</Link>
              <span className="text-xs text-slate-600">
                <b>{d.testing.fieldTotal}</b> total · {d.testing.fieldPendingQa} pending QA · {d.testing.fieldApproved} approved
              </span>
            </div>
            <div className="flex items-center justify-between border-b border-slate-100 pb-2">
              <Link to="/qa" className="font-medium text-brand-700 hover:underline">QA Review Queue</Link>
              <span className="text-xs text-slate-600">
                <b>{d.testing.labPendingQa + d.testing.fieldPendingQa}</b> awaiting engineering review
              </span>
            </div>
            <div className="flex items-center justify-between">
              <Link to="/reports" className="font-medium text-brand-700 hover:underline">Engineering Reports</Link>
              <span className="text-xs text-slate-600">
                <b>{d.testing.reportsTotal}</b> total · {d.testing.reportsIssued} issued
              </span>
            </div>
          </div>
        </div>
        <div className="card col-span-5 p-4">
          <div className="mb-2 text-sm font-semibold">Recent activity</div>
          {d.recent.length === 0 ? (
            <EmptyState title="No activity yet" />
          ) : (
            <ul className="divide-y divide-slate-100 text-sm">
              {d.recent.map((r) => (
                <li key={r.id} className="flex justify-between py-1.5">
                  <span><span className="font-mono text-xs text-brand-700">{r.action}</span> · {r.username ?? 'system'}</span>
                  <span className="text-xs text-slate-500">{fmtDate(r.createdAt)}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </>
  )
}
