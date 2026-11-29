import { useState } from 'react'
import { AlertTriangle, CheckCircle2, FileText, FolderCheck, Info, ShieldAlert, Wrench } from 'lucide-react'
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import type { ComplianceFrameworkRecord, QmsDashboardSummary } from '@shared/qms'
import { call } from '../../api'
import { useAsync } from '../../hooks'
import { Alert, Spinner } from '../../components/ui'

export function QmsDashboardTab({
  onNavigateTab
}: {
  onNavigateTab: (tab: 'requirements' | 'documents' | 'equipment' | 'evidence') => void
}) {
  const [frameworkId, setFrameworkId] = useState<number | null>(null)
  const { data: frameworks } = useAsync(() => call<ComplianceFrameworkRecord[]>('qms:frameworks:list'), [])
  const { data: summary, error, loading } = useAsync(
    () => call<QmsDashboardSummary>('qms:dashboard', { frameworkId }),
    [frameworkId]
  )

  if (loading && !summary) return <Spinner />
  if (error) return <Alert>{error}</Alert>
  if (!summary) return null

  const impl = summary.implementationCounts
  const eff = summary.effectivenessCounts
  const formal = summary.formalOutcomeCounts
  const chartData = summary.clauseGroupBreakdown.map((g) => ({
    name: g.clauseGroup.length > 22 ? `${g.clauseGroup.slice(0, 20)}…` : g.clauseGroup,
    Compliant: g.compliant,
    Partial: g.partiallyCompliant,
    Noncompliant: g.noncompliant,
    NotAssessed: g.notAssessed,
    WithEvidence: g.withEvidence
  }))

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-blue-200 bg-blue-50 px-4 py-3 text-xs text-blue-950">
        <div className="flex items-start gap-2.5">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-blue-700" />
          <div>
            <span className="font-semibold">Assessment Readiness Notice: </span>
            {summary.disclaimer}
          </div>
        </div>
        <div className="flex items-center gap-2">
          <label className="font-semibold text-blue-900">Framework:</label>
          <select
            className="input h-8 w-72 bg-white py-1 text-xs"
            value={frameworkId ?? ''}
            onChange={(e) => setFrameworkId(e.target.value ? Number(e.target.value) : null)}
          >
            <option value="">All Applicable Frameworks</option>
            {(frameworks ?? []).map((f) => (
              <option key={f.id} value={f.id}>
                {f.code} — {f.name} {!f.isApplicable ? '(Disabled)' : ''}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Four distinct compliance dimensions — never conflated */}
      <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-4">
        <button
          onClick={() => onNavigateTab('evidence')}
          className="card p-4 text-left transition-colors hover:bg-slate-50"
        >
          <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wide text-slate-500">
            <span>Evidence Availability</span>
            <FolderCheck className="h-4 w-4 text-brand-600" />
          </div>
          <div className="mt-2 text-2xl font-bold text-slate-900">{summary.evidenceCompletenessPct}%</div>
          <div className="mt-1 text-xs text-slate-500">
            {summary.requirementsWithEvidence} of {summary.applicableRequirements} applicable requirements linked to active evidence
          </div>
        </button>

        <button
          onClick={() => onNavigateTab('requirements')}
          className="card p-4 text-left transition-colors hover:bg-slate-50"
        >
          <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wide text-slate-500">
            <span>Implementation Status</span>
            <CheckCircle2 className="h-4 w-4 text-emerald-600" />
          </div>
          <div className="mt-2 text-2xl font-bold text-slate-900">
            {impl.COMPLIANT} <span className="text-sm font-normal text-slate-500">/ {summary.applicableRequirements} Compliant</span>
          </div>
          <div className="mt-1 flex flex-wrap gap-x-2 text-xs text-slate-500">
            <span>Partial: {impl.PARTIALLY_COMPLIANT}</span>
            <span>· Noncomp: {impl.NONCOMPLIANT}</span>
            <span>· Unassessed: {impl.NOT_ASSESSED}</span>
          </div>
        </button>

        <button
          onClick={() => onNavigateTab('requirements')}
          className="card p-4 text-left transition-colors hover:bg-slate-50"
        >
          <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wide text-slate-500">
            <span>Verified Effectiveness</span>
            <ShieldAlert className="h-4 w-4 text-amber-600" />
          </div>
          <div className="mt-2 text-2xl font-bold text-slate-900">
            {eff.INTERNALLY_VERIFIED + eff.EXTERNALLY_VERIFIED}{' '}
            <span className="text-sm font-normal text-slate-500">Verified</span>
          </div>
          <div className="mt-1 text-xs text-slate-500">
            Internal: {eff.INTERNALLY_VERIFIED} · External: {eff.EXTERNALLY_VERIFIED} · Unverified: {eff.UNVERIFIED}
          </div>
        </button>

        <button
          onClick={() => onNavigateTab('requirements')}
          className="card p-4 text-left transition-colors hover:bg-slate-50"
        >
          <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wide text-slate-500">
            <span>Formal Assessment</span>
            <AlertTriangle className="h-4 w-4 text-slate-600" />
          </div>
          <div className="mt-2 text-2xl font-bold text-slate-900">
            {formal.CONFORMING} <span className="text-sm font-normal text-slate-500">Conforming</span>
          </div>
          <div className="mt-1 text-xs text-slate-500">
            Obs: {formal.OBSERVATION} · Minor NC: {formal.MINOR_NC} · Major NC: {formal.MAJOR_NC}
          </div>
        </button>
      </div>

      {/* Operational Monitoring Cards */}
      <div className="grid gap-4 lg:grid-cols-12">
        <div className="card p-4 lg:col-span-7">
          <div className="mb-2 text-sm font-semibold text-slate-900">
            Clause Group Implementation &amp; Evidence Coverage ({summary.frameworkName})
          </div>
          {chartData.length === 0 ? (
            <div className="py-12 text-center text-xs text-slate-400">No applicable requirements in the selected framework.</div>
          ) : (
            <div className="h-72">
              <ResponsiveContainer>
                <BarChart data={chartData} margin={{ top: 10, right: 12, bottom: 38, left: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="name" tick={{ fontSize: 10 }} angle={-18} textAnchor="end" interval={0} height={54} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                  <Bar dataKey="WithEvidence" name="With Evidence" fill="#2563eb" />
                  <Bar dataKey="Compliant" stackId="s" fill="#16a34a" />
                  <Bar dataKey="Partial" stackId="s" fill="#f59e0b" />
                  <Bar dataKey="Noncompliant" stackId="s" fill="#dc2626" />
                  <Bar dataKey="NotAssessed" name="Not Assessed" stackId="s" fill="#94a3b8" />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <div className="space-y-3 lg:col-span-5">
          {/* Document Control Watchlist */}
          <div className="card p-4">
            <div className="mb-2 flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                <FileText className="h-4 w-4 text-brand-600" /> Document Control
              </div>
              <button className="text-xs font-medium text-brand-700 hover:underline" onClick={() => onNavigateTab('documents')}>
                Open module →
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2 text-xs">
              <div className="rounded border border-slate-200 bg-slate-50 px-3 py-2">
                <div className="text-slate-500">Published / Active</div>
                <div className="mt-0.5 text-base font-bold text-slate-900">
                  {summary.documents.published} / {summary.documents.totalActive}
                </div>
              </div>
              <div className="rounded border border-slate-200 bg-slate-50 px-3 py-2">
                <div className="text-slate-500">Awaiting Approval</div>
                <div className="mt-0.5 text-base font-bold text-amber-700">
                  {summary.documents.awaitingReviewOrApproval}
                </div>
              </div>
              <div className="rounded border border-slate-200 bg-slate-50 px-3 py-2">
                <div className="text-slate-500">Due / Overdue Review</div>
                <div className="mt-0.5 text-base font-bold text-slate-900">
                  {summary.documents.dueForReviewWithin30Days}{' '}
                  <span className="text-xs font-semibold text-red-600">({summary.documents.overdueReview} overdue)</span>
                </div>
              </div>
              <div className="rounded border border-slate-200 bg-slate-50 px-3 py-2">
                <div className="text-slate-500">My Pending Read Acks</div>
                <div className="mt-0.5 text-base font-bold text-brand-700">
                  {summary.documents.pendingAcknowledgementsForUser}
                </div>
              </div>
            </div>
          </div>

          {/* Equipment Calibration & Suitability Watchlist */}
          <div className="card p-4">
            <div className="mb-2 flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                <Wrench className="h-4 w-4 text-brand-600" /> Equipment Quality Status
              </div>
              <button className="text-xs font-medium text-brand-700 hover:underline" onClick={() => onNavigateTab('equipment')}>
                Open module →
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2 text-xs">
              <div className="rounded border border-slate-200 bg-slate-50 px-3 py-2">
                <div className="text-slate-500">In Service / Out of Service</div>
                <div className="mt-0.5 text-base font-bold text-slate-900">
                  {summary.equipment.inService}{' '}
                  <span className="text-xs font-semibold text-red-600">({summary.equipment.outOfService} OOS)</span>
                </div>
              </div>
              <div className="rounded border border-slate-200 bg-slate-50 px-3 py-2">
                <div className="text-slate-500">Calibration Expired / Due 30d</div>
                <div className="mt-0.5 text-base font-bold text-red-700">
                  {summary.equipment.calibrationExpired}{' '}
                  <span className="text-xs font-semibold text-amber-700">({summary.equipment.calibrationDueSoon} due)</span>
                </div>
              </div>
              <div className="rounded border border-slate-200 bg-slate-50 px-3 py-2">
                <div className="text-slate-500">Verification / Missing Cert</div>
                <div className="mt-0.5 text-base font-bold text-amber-700">
                  {summary.equipment.verificationExpired} / {summary.equipment.missingCertificate}
                </div>
              </div>
              <div className="rounded border border-slate-200 bg-slate-50 px-3 py-2">
                <div className="text-slate-500">Pending Impact Reviews</div>
                <div className="mt-0.5 text-base font-bold text-red-700">
                  {summary.equipment.pendingIncidentImpactReviews}
                </div>
              </div>
            </div>
          </div>

          <div className="card px-4 py-3 text-xs text-slate-600">
            <span className="font-semibold text-slate-900">Phase 1 Scope Active: </span>
            Compliance Dashboard, Standards &amp; Requirements Register, Document Control, Equipment Quality Management, and Evidence Repository.{' '}
            <span className="text-slate-400">(Personnel Competence, QC, Nonconformities, Internal Audits, Risk &amp; Management Review planned for Phases 2–4.)</span>
          </div>
        </div>
      </div>
    </div>
  )
}
