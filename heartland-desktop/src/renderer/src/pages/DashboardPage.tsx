import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis
} from 'recharts'
import {
  Activity,
  ArrowUpRight,
  Building2,
  CheckCircle2,
  ClipboardCheck,
  DatabaseBackup,
  FolderKanban,
  HardDrive,
  ShieldAlert,
  ShieldCheck,
  TestTubes,
  Users
} from 'lucide-react'
import type { DashboardData } from '@shared/types'
import { call } from '../api'
import { Alert, EmptyState, PageHeader, Spinner, StatusBadge, fmtDateTime } from '../components/ui'
import { useAuth } from '../auth'

function ModernKpiCard({
  icon: Icon,
  label,
  value,
  sub,
  gradient = 'from-brand-600 to-sky-500',
  linkTo
}: {
  icon: React.ComponentType<{ className?: string }>
  label: string
  value: React.ReactNode
  sub?: React.ReactNode
  gradient?: string
  linkTo?: string
}) {
  const content = (
    <div className="kpi-card group flex items-start justify-between">
      <div className="space-y-1.5 min-w-0">
        <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
          {label}
        </div>
        <div className="text-2xl font-bold tracking-tight text-slate-900 group-hover:text-brand-600 transition-colors">
          {value}
        </div>
        {sub && <div className="truncate text-xs text-slate-500">{sub}</div>}
      </div>
      <div
        className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-tr ${gradient} text-white shadow-xs group-hover:scale-105 transition-transform`}
      >
        <Icon className="h-5 w-5" />
      </div>
    </div>
  )

  return linkTo ? (
    <Link to={linkTo} className="block focus:outline-none">
      {content}
    </Link>
  ) : (
    content
  )
}

export function DashboardPage() {
  const { user, can } = useAuth()
  const [d, setD] = useState<DashboardData | null>(null)
  const [err, setErr] = useState<string | null>(null)

  useEffect(() => {
    call<DashboardData>('dashboard:get')
      .then(setD)
      .catch((e) => setErr(e.message))
  }, [])

  if (err) return <Alert kind="error">{err}</Alert>
  if (!d) return <Spinner label="Loading Heartland laboratory metrics..." />

  const backupAge = d.lastBackupAt ? (Date.now() - new Date(d.lastBackupAt).getTime()) / 3_600_000 : null

  return (
    <div className="space-y-6">
      <PageHeader
        title={`Welcome back, ${user?.fullName || user?.username}`}
        subtitle="Civil Engineering Laboratory Information Management System · Executive Workstation"
        badge={
          <StatusBadge tone="green">
            System Online
          </StatusBadge>
        }
        actions={
          <div className="flex items-center gap-2">
            <Link to="/projects" className={can('results.review') || can('results.approve') ? 'btn-secondary btn-sm' : 'btn-primary btn-sm'}>
              <FolderKanban className="h-3.5 w-3.5" />
              Open Projects
            </Link>
            {(can('results.review') || can('results.approve')) && (
              <Link to="/qa" className="btn-primary btn-sm">
                <ClipboardCheck className="h-3.5 w-3.5" />
                Review Queue
              </Link>
            )}
            {can('reports.generate') && (
              <Link to="/reports" className="btn-secondary btn-sm">
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                Reports
              </Link>
            )}
          </div>
        }
      />

      {/* Row 1: Core Operations KPIs */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <ModernKpiCard
          icon={FolderKanban}
          label="Active Projects"
          value={d.projects.active}
          sub={`${d.projects.planned} planned · ${d.projects.completed} completed`}
          gradient="from-brand-600 to-indigo-600"
          linkTo="/projects"
        />
        <ModernKpiCard
          icon={TestTubes}
          label="Material Samples"
          value={d.samples.total}
          sub={`${d.samples.awaitingTest} awaiting · ${d.samples.inTesting} in testing`}
          gradient="from-sky-500 to-cyan-500"
          linkTo="/samples"
        />
        <ModernKpiCard
          icon={Building2}
          label="Active Clients"
          value={d.activeClients}
          sub="Authority & contractor directory"
          gradient="from-emerald-600 to-teal-500"
          linkTo="/clients"
        />
        <ModernKpiCard
          icon={Users}
          label="Workstation Users"
          value={d.activeUsers}
          sub={`${d.totalUsers} registered accounts`}
          gradient="from-purple-600 to-indigo-500"
          linkTo="/users"
        />
      </div>

      {/* Row 2: Metrology, Backup & Security Strip */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <ModernKpiCard
          icon={DatabaseBackup}
          label="Verified Backup"
          value={d.lastBackupAt ? new Date(d.lastBackupAt).toLocaleDateString() : 'Never'}
          sub={backupAge !== null && backupAge > 48 ? 'Warning: >48 hours old' : 'Encrypted & verified'}
          gradient={backupAge !== null && backupAge > 48 ? 'from-amber-500 to-orange-500' : 'from-emerald-600 to-green-500'}
          linkTo="/backup"
        />
        <ModernKpiCard
          icon={HardDrive}
          label="Database Schema"
          value={`v${d.schemaVersion}`}
          sub="SQLite local transactional engine"
          gradient="from-slate-700 to-slate-900"
        />
        <ModernKpiCard
          icon={d.auditChainValid ? ShieldCheck : ShieldAlert}
          label="Audit Hash-Chain"
          value={d.auditChainValid ? 'Cryptographic Intact' : 'TAMPERED'}
          sub="SHA-256 tamper-evident ledger"
          gradient={d.auditChainValid ? 'from-blue-600 to-sky-600' : 'from-rose-600 to-red-600'}
          linkTo="/users"
        />
        <ModernKpiCard
          icon={ClipboardCheck}
          label="QA Review Pipeline"
          value={d.testing.labPendingQa + d.testing.fieldPendingQa}
          sub="Tests awaiting engineering approval"
          gradient="from-amber-500 to-yellow-500"
          linkTo="/qa"
        />
      </div>

      {/* Security alerts if needed */}
      {!d.auditChainValid && (
        <Alert kind="error">
          <b>CRITICAL SECURITY ALERT:</b> The audit log hash chain failed integrity verification. Please restore from a verified backup and notify a Director.
        </Alert>
      )}
      {can('backups.manage') && (!d.lastBackupAt || (backupAge ?? 0) > 48) && (
        <Alert kind="warning">
          No recent verified backup was found within the last 48 hours. Please open <b>Backup & Restore</b> to snapshot the local database.
        </Alert>
      )}

      {/* Row 3: Activity Chart & Testing Pipeline Progress */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-5">
        {/* Activity Chart (3 cols) */}
        <div className="card lg:col-span-3 p-5">
          <div className="mb-4 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-brand-50 text-brand-600">
                <Activity className="h-4 w-4" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-slate-900">Workstation Audit Activity</h3>
                <p className="text-[11px] text-slate-500">Audited transactional events over the last 14 days</p>
              </div>
            </div>
            <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold text-slate-600">
              Last 14 Days
            </span>
          </div>

          <div className="h-60 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={d.activity} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" vertical={false} />
                <XAxis dataKey="day" tickFormatter={(v: string) => v.slice(5)} tick={{ fontSize: 10, fill: '#64748b' }} axisLine={false} tickLine={false} />
                <YAxis allowDecimals={false} tick={{ fontSize: 10, fill: '#64748b' }} axisLine={false} tickLine={false} />
                <Tooltip
                  cursor={{ fill: '#f8fafc' }}
                  formatter={(val: unknown) => [`${Number(val ?? 0)} event(s)`, 'Audited Actions']}
                  labelFormatter={(lbl: unknown) => `Date: ${String(lbl ?? '')}`}
                  contentStyle={{ borderRadius: '0.75rem', border: '1px solid #e2e8f0', boxShadow: '0 4px 6px -1px rgba(0,0,0,0.1)' }}
                />
                <Bar dataKey="count" name="Audited events" fill="#2563eb" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Testing Pipeline Progress (2 cols) */}
        <div className="card lg:col-span-2 p-5 flex flex-col justify-between">
          <div>
            <div className="mb-4 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-sky-50 text-sky-600">
                  <CheckCircle2 className="h-4 w-4" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900">Testing & Review Pipeline</h3>
                  <p className="text-[11px] text-slate-500">Real-time status across technical departments</p>
                </div>
              </div>
            </div>

            <div className="space-y-3.5">
              <Link
                to="/laboratory"
                className="group flex items-center justify-between rounded-xl border border-slate-100 bg-slate-50/50 p-3 hover:border-brand-300 hover:bg-brand-50/30 transition-all"
              >
                <div>
                  <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900 group-hover:text-brand-600">
                    Laboratory Tests
                    <ArrowUpRight className="h-3 w-3 opacity-0 group-hover:opacity-100 transition-opacity" />
                  </div>
                  <div className="text-[11px] text-slate-500 mt-0.5">
                    {d.testing.labPendingQa} pending QA · {d.testing.labApproved} approved
                  </div>
                </div>
                <span className="text-sm font-bold text-slate-900 font-mono">
                  {d.testing.labTotal}
                </span>
              </Link>

              <Link
                to="/field"
                className="group flex items-center justify-between rounded-xl border border-slate-100 bg-slate-50/50 p-3 hover:border-brand-300 hover:bg-brand-50/30 transition-all"
              >
                <div>
                  <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900 group-hover:text-brand-600">
                    Field Investigations (SPT/DCP/FDT)
                    <ArrowUpRight className="h-3 w-3 opacity-0 group-hover:opacity-100 transition-opacity" />
                  </div>
                  <div className="text-[11px] text-slate-500 mt-0.5">
                    {d.testing.fieldPendingQa} pending QA · {d.testing.fieldApproved} approved
                  </div>
                </div>
                <span className="text-sm font-bold text-slate-900 font-mono">
                  {d.testing.fieldTotal}
                </span>
              </Link>

              <Link
                to="/reports"
                className="group flex items-center justify-between rounded-xl border border-slate-100 bg-slate-50/50 p-3 hover:border-brand-300 hover:bg-brand-50/30 transition-all"
              >
                <div>
                  <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900 group-hover:text-brand-600">
                    Certificates & PDF Reports
                    <ArrowUpRight className="h-3 w-3 opacity-0 group-hover:opacity-100 transition-opacity" />
                  </div>
                  <div className="text-[11px] text-slate-500 mt-0.5">
                    {d.testing.reportsIssued} formally issued to clients
                  </div>
                </div>
                <span className="text-sm font-bold text-slate-900 font-mono">
                  {d.testing.reportsTotal}
                </span>
              </Link>
            </div>
          </div>

          <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
            <span>Overall Review Queue:</span>
            <span className="font-semibold text-amber-700 bg-amber-50 px-2 py-0.5 rounded-full">
              {d.testing.labPendingQa + d.testing.fieldPendingQa} awaiting sign-off
            </span>
          </div>
        </div>

        {/* Row 4: Recent Audited Ledger (5 cols) */}
        <div className="card lg:col-span-5 p-5">
          <div className="mb-4 flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-900">Recent Immutable Audit Activity</h3>
            <span className="text-[11px] text-slate-500">Chronological transaction log</span>
          </div>

          {d.recent.length === 0 ? (
            <EmptyState title="No recent activity logged" hint="Actions taken by laboratory users will be displayed here." />
          ) : (
            <div className="divide-y divide-slate-100">
              {d.recent.slice(0, 8).map((r) => (
                <div key={r.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-xs">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="rounded bg-slate-100 px-2 py-0.5 font-mono text-[10px] font-semibold text-slate-700">
                      {r.action}
                    </span>
                    <span className="font-medium text-slate-800">
                      by <span className="font-semibold text-brand-700">@{r.username ?? 'system'}</span>
                    </span>
                  </div>
                  <span className="text-[11px] font-medium text-slate-400">
                    {fmtDateTime(r.createdAt)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
