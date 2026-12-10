import { useState } from 'react'
import { Link } from 'react-router-dom'
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardList,
  FileText,
  Layers,
  Loader2,
  MapPin,
  Plus,
  Settings2,
  ShieldCheck
} from 'lucide-react'
import clsx from 'clsx'
import type {
  AnalysisMaterialCategory,
  ComplianceStatus,
  EngineeringAnalysisWorkspaceData,
  EngineeringAssessmentRecord
} from '@shared/engineeringAnalysis'
import type { ReportRecord, ReportRevisionRecord } from '@shared/reports'
import { call } from '../../api'
import { useAuth } from '../../auth'
import { useAsync } from '../../hooks'
import { GenerateReportModal } from '../../pages/workspace/ReportsTab'
import { ReportPreviewModal } from '../ReportPreviewModal'
import { Alert, ConfirmDialog, Field, Modal, Spinner, StatusBadge, fmtDate, useToast } from '../ui'
import { CoarseAggregateAnalysisPanel, FineAggregateAnalysisPanel } from './AggregateAnalysisPanel'
import { CementReadinessPanel, ConcreteAnalysisPanel } from './ConcreteAnalysisPanel'
import {
  BituminousReadinessPanel,
  OtherMaterialsReadinessPanel,
  RoadMaterialsAnalysisPanel
} from './OtherMaterialsPanel'
import { ProjectAssessmentPanel, type ProjectAssessmentDraftSeed } from './ProjectAssessmentPanel'
import { SoilAnalysisPanel } from './SoilAnalysisPanel'
import { SpecificationManager } from './SpecificationManager'

function complianceTone(status: ComplianceStatus): 'green' | 'red' | 'amber' | 'slate' {
  if (status === 'PASS') return 'green'
  if (status === 'FAIL') return 'red'
  if (status === 'WARNING') return 'amber'
  return 'slate'
}

function assessmentStatusTone(status: EngineeringAssessmentRecord['status']): 'slate' | 'blue' | 'amber' | 'green' {
  if (status === 'APPROVED') return 'green'
  if (status === 'UNDER_REVIEW') return 'blue'
  if (status === 'REVISION_REQUESTED') return 'amber'
  return 'slate'
}

function AssessmentModal({
  projectId,
  defaultScope,
  defaultCategory,
  defaultSpecSetId,
  initial,
  prefill,
  snapshotData,
  calcVersions,
  onClose,
  onSaved
}: {
  projectId: number
  defaultScope: 'MATERIAL' | 'PROJECT_WIDE'
  defaultCategory: string
  defaultSpecSetId: number | null
  initial?: EngineeringAssessmentRecord
  prefill?: Partial<ProjectAssessmentDraftSeed>
  snapshotData: Record<string, unknown>
  calcVersions: Record<string, string>
  onClose: () => void
  onSaved: () => void
}) {
  const toast = useToast()
  const [title, setTitle] = useState(
    initial?.title ??
      prefill?.title ??
      (defaultScope === 'PROJECT_WIDE'
        ? 'Project-Wide Engineering Assessment'
        : `${defaultCategory.replace(/_/g, ' ')} Engineering Assessment`)
  )
  const [scope, setScope] = useState<'MATERIAL' | 'PROJECT_WIDE'>(initial?.scope ?? defaultScope)
  const [materialCategory, setMaterialCategory] = useState(initial?.materialCategory ?? defaultCategory)
  const [observations, setObservations] = useState(initial?.observations ?? prefill?.observations ?? '')
  const [findings, setFindings] = useState(initial?.findings ?? prefill?.findings ?? '')
  const [recommendations, setRecommendations] = useState(initial?.recommendations ?? '')
  const [limitations, setLimitations] = useState(initial?.limitations ?? prefill?.limitations ?? '')
  const [unsuitableMaterialsNote, setUnsuitableMaterialsNote] = useState(
    initial?.unsuitableMaterialsNote ?? prefill?.unsuitableMaterialsNote ?? ''
  )
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)

  const submit = async () => {
    setBusy(true)
    setErr(null)
    try {
      await call('analysis:assessments:save', {
        id: initial?.id,
        projectId,
        scope,
        materialCategory: scope === 'PROJECT_WIDE' ? 'PROJECT_WIDE' : materialCategory,
        specificationSetId: initial?.specificationSetId ?? defaultSpecSetId,
        title: title.trim(),
        observations: observations.trim(),
        findings: findings.trim(),
        recommendations: recommendations.trim(),
        limitations: limitations.trim(),
        unsuitableMaterialsNote: unsuitableMaterialsNote.trim(),
        sourceSnapshot: snapshotData,
        calculationVersions: calcVersions
      })
      toast('success', initial ? 'Assessment draft updated' : 'Engineering assessment saved')
      onSaved()
    } catch (e) {
      setErr((e as Error).message)
      setBusy(false)
    }
  }

  return (
    <Modal
      wide
      title={initial ? `Edit Assessment — ${initial.title}` : 'New Engineering Assessment'}
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn-secondary" onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button type="button" className="btn-primary" onClick={submit} disabled={busy}>
            {busy && <Loader2 className="h-4 w-4 animate-spin" />} Save Draft Assessment
          </button>
        </>
      }
    >
      <div className="space-y-3">
        <div className="grid grid-cols-2 gap-3">
          <Field label="Scope">
            <select
              className="input"
              value={scope}
              onChange={(e) => setScope(e.target.value as 'MATERIAL' | 'PROJECT_WIDE')}
            >
              <option value="MATERIAL">Material-Level Assessment</option>
              <option value="PROJECT_WIDE">Project-Wide Assessment</option>
            </select>
          </Field>
          {scope === 'MATERIAL' && (
            <Field label="Material Category">
              <select className="input" value={materialCategory} onChange={(e) => setMaterialCategory(e.target.value)}>
                <option value="SOIL">Geotechnical &amp; Soil</option>
                <option value="FINE_AGGREGATE">Fine Aggregates</option>
                <option value="COARSE_AGGREGATE">Coarse Aggregates</option>
                <option value="CONCRETE">Concrete</option>
                <option value="ROAD_MATERIALS">Road Base, Sub-base &amp; Earthworks</option>
              </select>
            </Field>
          )}
        </div>
        <Field label="Assessment Title">
          <input className="input" value={title} onChange={(e) => setTitle(e.target.value)} autoFocus />
        </Field>
        <Field label="Engineering Observations">
          <textarea className="input" rows={3} value={observations} onChange={(e) => setObservations(e.target.value)} />
        </Field>
        <Field label="Technical Findings & Compliance Interpretation">
          <textarea className="input" rows={3} value={findings} onChange={(e) => setFindings(e.target.value)} />
        </Field>
        <Field label="Recommendations">
          <textarea className="input" rows={2} value={recommendations} onChange={(e) => setRecommendations(e.target.value)} />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Assumptions & Limitations">
            <textarea className="input" rows={2} value={limitations} onChange={(e) => setLimitations(e.target.value)} />
          </Field>
          <Field label="Unsuitable Materials / Non-Conformities Noted">
            <textarea
              className="input"
              rows={2}
              value={unsuitableMaterialsNote}
              onChange={(e) => setUnsuitableMaterialsNote(e.target.value)}
            />
          </Field>
        </div>
        {err && <Alert>{err}</Alert>}
      </div>
    </Modal>
  )
}

function AssessmentDetailModal({
  assessmentId,
  canReview,
  canApprove,
  readOnly,
  onClose,
  onChanged
}: {
  assessmentId: number
  canReview: boolean
  canApprove: boolean
  readOnly: boolean
  onClose: () => void
  onChanged: () => void
}) {
  const toast = useToast()
  const { data: detail, error, reload } = useAsync(
    () => call<EngineeringAssessmentRecord>('analysis:assessments:get', { id: assessmentId }),
    [assessmentId]
  )
  const [transitionDialog, setTransitionDialog] = useState<{
    action: 'REVISION_REQUESTED' | 'REOPENED'
    title: string
  } | null>(null)
  const [busy, setBusy] = useState(false)

  const runAction = async (
    action: 'SUBMITTED' | 'REVIEW_STARTED' | 'REVISION_REQUESTED' | 'APPROVED' | 'REOPENED',
    comments = ''
  ) => {
    setBusy(true)
    try {
      await call('analysis:assessments:transition', { id: assessmentId, action, comments })
      toast('success', `Assessment status updated (${action.replace(/_/g, ' ').toLowerCase()})`)
      reload()
      onChanged()
    } catch (e) {
      toast('error', (e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal wide title="Engineering Assessment Review & History" onClose={onClose}>
      {error && <Alert>{error}</Alert>}
      {!detail ? (
        <Spinner />
      ) : (
        <div className="space-y-4 text-xs">
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-3">
            <div>
              <div className="flex items-center gap-2">
                <h4 className="text-sm font-bold text-slate-900">{detail.title}</h4>
                <StatusBadge tone={assessmentStatusTone(detail.status)}>{detail.status}</StatusBadge>
              </div>
              <div className="mt-1 text-slate-500">
                Scope: {detail.scope} · Material: {detail.materialCategory} · Prepared by {detail.preparedByName || '—'} on{' '}
                {fmtDate(detail.createdAt)}
              </div>
            </div>
            {!readOnly && (
              <div className="flex flex-wrap gap-2">
                {(detail.status === 'DRAFT' || detail.status === 'REVISION_REQUESTED') && canReview && (
                  <button
                    type="button"
                    className="btn-primary btn-sm"
                    disabled={busy}
                    onClick={() => runAction('SUBMITTED')}
                  >
                    Submit for Review
                  </button>
                )}
                {detail.status === 'UNDER_REVIEW' && canReview && (
                  <button
                    type="button"
                    className="btn-secondary btn-sm text-amber-700"
                    disabled={busy}
                    onClick={() =>
                      setTransitionDialog({ action: 'REVISION_REQUESTED', title: 'Request Assessment Revision' })
                    }
                  >
                    Request Revision
                  </button>
                )}
                {detail.status === 'UNDER_REVIEW' && canApprove && (
                  <button
                    type="button"
                    className="btn-primary btn-sm bg-emerald-600 hover:bg-emerald-700"
                    disabled={busy}
                    onClick={() => runAction('APPROVED')}
                  >
                    <ShieldCheck className="h-3.5 w-3.5" /> Approve Assessment
                  </button>
                )}
                {detail.status === 'APPROVED' && canApprove && (
                  <button
                    type="button"
                    className="btn-secondary btn-sm"
                    disabled={busy}
                    onClick={() => setTransitionDialog({ action: 'REOPENED', title: 'Reopen Approved Assessment' })}
                  >
                    Reopen Draft
                  </button>
                )}
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <div className="rounded-lg border border-slate-200 p-3">
              <div className="font-semibold text-slate-700">Observations</div>
              <div className="mt-1 whitespace-pre-wrap text-slate-600">{detail.observations || '—'}</div>
            </div>
            <div className="rounded-lg border border-slate-200 p-3">
              <div className="font-semibold text-slate-700">Findings &amp; Compliance</div>
              <div className="mt-1 whitespace-pre-wrap text-slate-600">{detail.findings || '—'}</div>
            </div>
            <div className="rounded-lg border border-slate-200 p-3">
              <div className="font-semibold text-slate-700">Recommendations</div>
              <div className="mt-1 whitespace-pre-wrap text-slate-600">{detail.recommendations || '—'}</div>
            </div>
            <div className="rounded-lg border border-slate-200 p-3">
              <div className="font-semibold text-slate-700">Limitations &amp; Unsuitable Materials</div>
              <div className="mt-1 whitespace-pre-wrap text-slate-600">
                {[detail.limitations, detail.unsuitableMaterialsNote].filter(Boolean).join('\n\n') || '—'}
              </div>
            </div>
          </div>

          <div>
            <div className="mb-2 font-semibold uppercase tracking-wide text-slate-500">
              Append-Only Review &amp; Approval Audit Trail
            </div>
            <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200">
              {(detail.reviews ?? []).map((rv) => (
                <li key={rv.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
                  <div>
                    <span className="font-semibold text-slate-800">{rv.action}</span>{' '}
                    <span className="text-slate-500">
                      ({rv.fromStatus} → {rv.toStatus})
                    </span>
                    {rv.comments && <div className="text-slate-600">{rv.comments}</div>}
                  </div>
                  <div className="text-slate-400">
                    {rv.actedByName || 'System'} · {fmtDate(rv.actedAt)}
                  </div>
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}

      {transitionDialog && (
        <ConfirmDialog
          title={transitionDialog.title}
          message="This action is logged to the immutable engineering assessment audit trail."
          requireReason
          confirmLabel="Confirm"
          onCancel={() => setTransitionDialog(null)}
          onConfirm={async (reason) => {
            await runAction(transitionDialog.action, reason)
            setTransitionDialog(null)
          }}
        />
      )}
    </Modal>
  )
}

export function AnalysisWorkspace({
  projectId,
  readOnly = false
}: {
  projectId: number
  readOnly?: boolean
}) {
  const { can } = useAuth()
  const [approvedOnly, setApprovedOnly] = useState(false)
  const [specificationSetId, setSpecificationSetId] = useState<number | null>(null)
  const [locationId, setLocationId] = useState<number | null>(null)
  const [sampleId, setSampleId] = useState<number | null>(null)
  const [selectedCategory, setSelectedCategory] = useState<AnalysisMaterialCategory | 'ALL'>('ALL')
  const [showSpecsModal, setShowSpecsModal] = useState(false)
  const [showReportModal, setShowReportModal] = useState(false)
  const [reportPreview, setReportPreview] = useState<{ report: ReportRecord; revision: ReportRevisionRecord } | null>(null)
  const [assessModal, setAssessModal] = useState<{
    initial?: EngineeringAssessmentRecord
    prefill?: Partial<ProjectAssessmentDraftSeed>
  } | null>(null)
  const [inspectAssessmentId, setInspectAssessmentId] = useState<number | null>(null)

  const canReview = can('results.review') && !readOnly
  const canApprove = can('results.approve') && !readOnly
  const canGenerateReport = can('reports.generate') && !readOnly

  const { data, error, reload } = useAsync(
    () =>
      call<EngineeringAnalysisWorkspaceData>('analysis:workspace', {
        projectId,
        approvedOnly,
        specificationSetId,
        locationId,
        sampleId,
        materialCategory: null
      }),
    [projectId, approvedOnly, specificationSetId, locationId, sampleId]
  )

  if (error) return <Alert>{error}</Alert>
  if (!data) return <Spinner label="Loading engineering analysis workspace…" />

  const visibleCategories =
    selectedCategory === 'ALL' ? data.categories : data.categories.filter((c) => c.category === selectedCategory)
  const activeCategoryObj = selectedCategory === 'ALL' ? null : data.categories.find((c) => c.category === selectedCategory) ?? null

  const totalPass = visibleCategories.reduce((s, c) => s + c.passCount, 0)
  const totalFail = visibleCategories.reduce((s, c) => s + c.failCount, 0)
  const totalNotConfigured = visibleCategories.reduce((s, c) => s + c.notConfiguredCount, 0)

  const calcVersionsMap: Record<string, string> = {}
  for (const cv of data.calculationVersions) calcVersionsMap[cv.moduleCode] = cv.version

  return (
    <div className="space-y-5">
      {/* Control Bar */}
      <div className="card flex flex-wrap items-center justify-between gap-3 p-4">
        <div className="flex flex-wrap items-center gap-3">
          <div>
            <label className="block text-[10px] font-semibold uppercase tracking-wide text-slate-400">
              Specification Set
            </label>
            <select
              className="input mt-0.5 min-w-[220px] text-xs"
              value={specificationSetId ?? ''}
              onChange={(e) => setSpecificationSetId(e.target.value ? Number(e.target.value) : null)}
            >
              <option value="">All applicable project &amp; global limits</option>
              {data.availableSpecificationSets.map((ss) => (
                <option key={ss.id} value={ss.id}>
                  {ss.name} ({ss.projectId == null ? 'Global' : 'Project'})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[10px] font-semibold uppercase tracking-wide text-slate-400">Location</label>
            <select
              className="input mt-0.5 text-xs"
              value={locationId ?? ''}
              onChange={(e) => setLocationId(e.target.value ? Number(e.target.value) : null)}
            >
              <option value="">All Locations ({data.counts.totalLocations})</option>
              {data.locations
                .filter((l) => l.locationId != null)
                .map((l) => (
                  <option key={l.locationId!} value={l.locationId!}>
                    {l.locationName}
                  </option>
                ))}
            </select>
          </div>

          <div>
            <label className="block text-[10px] font-semibold uppercase tracking-wide text-slate-400">Sample</label>
            <select
              className="input mt-0.5 text-xs"
              value={sampleId ?? ''}
              onChange={(e) => setSampleId(e.target.value ? Number(e.target.value) : null)}
            >
              <option value="">All Samples ({data.counts.totalSamples})</option>
              {data.samples.map((s) => (
                <option key={s.sampleId} value={s.sampleId}>
                  {s.sampleReference} ({s.sampleType})
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700">
            <input
              type="checkbox"
              checked={approvedOnly}
              onChange={(e) => setApprovedOnly(e.target.checked)}
            />
            QA-approved results only
          </label>
          <button type="button" className="btn-secondary btn-sm" onClick={() => setShowSpecsModal(true)}>
            <Settings2 className="h-3.5 w-3.5" /> Configure Specifications
          </button>
          {canGenerateReport && (
            <button type="button" className="btn-secondary btn-sm" onClick={() => setShowReportModal(true)}>
              <FileText className="h-3.5 w-3.5" /> Generate Analysis PDF
            </button>
          )}
          {canReview && (
            <button type="button" className="btn-primary btn-sm" onClick={() => setAssessModal({})}>
              <Plus className="h-3.5 w-3.5" /> New Assessment
            </button>
          )}
        </div>
      </div>

      {/* Material Category Selector Pills */}
      <div className="flex flex-wrap gap-1.5">
        <button
          type="button"
          onClick={() => setSelectedCategory('ALL')}
          className={clsx(
            'rounded-lg border px-3 py-1.5 text-xs font-semibold transition',
            selectedCategory === 'ALL'
              ? 'border-brand-600 bg-brand-600 text-white shadow-xs'
              : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
          )}
        >
          All Materials
        </button>
        {data.categories.map((c) => {
          const active = selectedCategory === c.category
          const isWaiting = c.availability === 'AWAITING_TEST_MODULES'
          return (
            <button
              key={c.category}
              type="button"
              onClick={() => setSelectedCategory(c.category)}
              className={clsx(
                'inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition',
                active
                  ? 'border-brand-600 bg-brand-600 text-white shadow-xs'
                  : isWaiting
                    ? 'border-dashed border-slate-200 bg-slate-50 text-slate-500 hover:bg-slate-100'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              )}
            >
              <span>{c.shortLabel}</span>
              {!isWaiting && (
                <span
                  className={clsx(
                    'rounded-full px-1.5 py-0.5 text-[10px]',
                    active ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-600'
                  )}
                >
                  {c.testCount}
                </span>
              )}
            </button>
          )
        })}
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <div className="card p-3.5">
          <div className="text-[11px] font-medium text-slate-500">Lab &amp; Field Tests</div>
          <div className="mt-1 text-lg font-bold text-slate-900">
            {data.counts.totalLabTests + data.counts.totalFieldTests}
          </div>
          <div className="text-[11px] text-slate-500">
            {data.counts.approvedLabTests + data.counts.approvedFieldTests} QA-approved ·{' '}
            {data.counts.unapprovedLabTests + data.counts.unapprovedFieldTests} in progress
          </div>
        </div>
        <div className="card p-3.5">
          <div className="text-[11px] font-medium text-slate-500">Samples &amp; Locations</div>
          <div className="mt-1 text-lg font-bold text-slate-900">
            {data.counts.totalSamples} / {data.counts.totalLocations}
          </div>
          <div className="text-[11px] text-slate-500">Traceable samples / site locations</div>
        </div>
        <div className="card p-3.5">
          <div className="text-[11px] font-medium text-slate-500">Specification Checks</div>
          <div className="mt-1 flex items-center gap-2 text-lg font-bold">
            <span className="text-emerald-700">{totalPass} Pass</span>
            <span className="text-slate-300">·</span>
            <span className={totalFail > 0 ? 'text-rose-600' : 'text-slate-700'}>{totalFail} Fail</span>
          </div>
          <div className="text-[11px] text-slate-500">{totalNotConfigured} parameters without configured limit</div>
        </div>
        <div className="card p-3.5">
          <div className="text-[11px] font-medium text-slate-500">Data Quality &amp; Assessments</div>
          <div className="mt-1 text-lg font-bold text-slate-900">
            {data.allFlags.length} flags · {data.assessments.length} assessments
          </div>
          <div className="text-[11px] text-slate-500">Engineer review required for sign-off</div>
        </div>
      </div>

      {/* Project-Wide Assessment Synthesis */}
      {selectedCategory === 'ALL' && (
        <ProjectAssessmentPanel
          data={data.projectAssessment}
          canDraft={canReview}
          onDraftAssessmentFromFindings={(prefill) => setAssessModal({ prefill })}
        />
      )}

      {/* Category Details */}
      <div className="space-y-4">
        {visibleCategories.map((cat) => (
          <div key={cat.category} className="card p-4 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-2 border-b border-slate-100 pb-3">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <Layers className="h-4 w-4 text-brand-600" />
                  <h3 className="text-sm font-bold text-slate-900">{cat.label}</h3>
                  <StatusBadge tone={cat.availability === 'ACTIVE' ? 'green' : 'slate'}>
                    {cat.availability === 'ACTIVE' ? `${cat.testCount} Tests` : 'Awaiting Lab Modules'}
                  </StatusBadge>
                </div>
                <p className="mt-0.5 text-xs text-slate-500">{cat.description}</p>
              </div>
              {cat.availability === 'ACTIVE' && (
                <div className="flex items-center gap-2 text-xs">
                  <StatusBadge tone="green">{cat.passCount} Pass</StatusBadge>
                  {cat.failCount > 0 && <StatusBadge tone="red">{cat.failCount} Fail</StatusBadge>}
                  <StatusBadge tone="slate">{cat.notConfiguredCount} Unconfigured</StatusBadge>
                </div>
              )}
            </div>

            {cat.availability === 'AWAITING_TEST_MODULES' ? (
              <div className="space-y-3">
                <Alert kind="info">{cat.plannedTestsNote}</Alert>
                {cat.cementReadiness && <CementReadinessPanel data={cat.cementReadiness} />}
                {cat.bituminousReadiness && <BituminousReadinessPanel data={cat.bituminousReadiness} />}
                {cat.otherMaterialsReadiness && <OtherMaterialsReadinessPanel data={cat.otherMaterialsReadiness} />}
              </div>
            ) : cat.tests.length === 0 ? (
              <div className="rounded-lg border border-dashed border-slate-200 p-4 text-xs text-slate-500">
                No {cat.shortLabel} tests recorded under the current filters.
              </div>
            ) : (
              <>
                {/* Flags */}
                {cat.flags.length > 0 && (
                  <div className="space-y-1.5">
                    {cat.flags.map((f) => (
                      <Alert key={f.id} kind={f.severity === 'warning' ? 'warning' : f.severity === 'error' ? 'error' : 'info'}>
                        {f.message}
                      </Alert>
                    ))}
                  </div>
                )}

                {cat.soilAnalysis && <SoilAnalysisPanel data={cat.soilAnalysis} />}
                {cat.fineAggregateAnalysis && <FineAggregateAnalysisPanel data={cat.fineAggregateAnalysis} />}
                {cat.coarseAggregateAnalysis && <CoarseAggregateAnalysisPanel data={cat.coarseAggregateAnalysis} />}
                {cat.concreteAnalysis && <ConcreteAnalysisPanel data={cat.concreteAnalysis} />}
                {cat.roadMaterialsAnalysis && <RoadMaterialsAnalysisPanel data={cat.roadMaterialsAnalysis} />}

                {/* Traceable Metrics Table */}
                {cat.metrics.length > 0 && (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold text-slate-600">
                          <th className="px-2.5 py-2">Source Test</th>
                          <th className="px-2.5 py-2">Sample / Location</th>
                          <th className="px-2.5 py-2">Parameter</th>
                          <th className="px-2.5 py-2">Calculated Result</th>
                          <th className="px-2.5 py-2">Standard &amp; Version</th>
                          <th className="px-2.5 py-2">Acceptance Limit</th>
                          <th className="px-2.5 py-2">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {cat.metrics.map((m) => (
                          <tr key={m.id} className="hover:bg-slate-50/60">
                            <td className="px-2.5 py-2 font-mono">
                              <Link
                                to={
                                  m.source.testCategory === 'LAB'
                                    ? `/laboratory/${m.source.testId}`
                                    : `/field/${m.source.testId}`
                                }
                                className="font-medium text-brand-700 hover:underline"
                              >
                                {m.source.testReference}
                              </Link>
                              <div className="text-[10px] text-slate-400">{m.source.testStatus}</div>
                            </td>
                            <td className="px-2.5 py-2 text-slate-600">
                              <div>{m.source.sampleReference || 'Field Point'}</div>
                              <div className="text-[10px] text-slate-400">{m.source.locationName || '—'}</div>
                            </td>
                            <td className="px-2.5 py-2 font-medium text-slate-800">{m.parameterLabel}</td>
                            <td className="px-2.5 py-2 font-mono font-semibold text-slate-900">
                              {m.calculatedValue != null ? `${m.calculatedValue} ${m.unit}`.trim() : '—'}
                            </td>
                            <td className="px-2.5 py-2 text-slate-600">
                              <div>{m.standardReference}</div>
                              <div className="text-[10px] text-slate-400">v{m.engineVersion}</div>
                            </td>
                            <td className="px-2.5 py-2 font-mono text-slate-600">{m.acceptanceLimitsText}</td>
                            <td className="px-2.5 py-2">
                              <StatusBadge tone={complianceTone(m.complianceStatus)}>{m.complianceStatus}</StatusBadge>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}

                {/* Grading Envelope Evaluations */}
                {cat.gradingEvaluations.length > 0 && (
                  <div className="space-y-2">
                    <div className="text-xs font-semibold text-slate-800">Grading Envelope Evaluations</div>
                    {cat.gradingEvaluations.map((ge) => (
                      <div key={`${ge.source.testId}-${ge.specificationSetId}`} className="rounded-lg border border-slate-200 p-3">
                        <div className="mb-2 flex items-center justify-between text-xs">
                          <span className="font-medium">
                            {ge.source.testReference} ({ge.source.sampleReference}) — {ge.specificationSetName}
                          </span>
                          <StatusBadge tone={complianceTone(ge.overallStatus)}>{ge.overallStatus}</StatusBadge>
                        </div>
                        <div className="overflow-x-auto">
                          <table className="w-full text-left text-[11px]">
                            <thead>
                              <tr className="border-b border-slate-100 text-slate-500">
                                <th className="py-1 pr-3">Sieve (mm)</th>
                                <th className="py-1 pr-3">Actual % Passing</th>
                                <th className="py-1 pr-3">Spec Range (%)</th>
                                <th className="py-1">Status</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                              {ge.rows.map((row) => (
                                <tr key={row.sieveSizeMm}>
                                  <td className="py-1 pr-3 font-mono">{row.sieveSizeMm} mm</td>
                                  <td className="py-1 pr-3 font-mono">{row.actualPctPassing ?? 'Missing'}</td>
                                  <td className="py-1 pr-3 font-mono">
                                    {row.minPassingPct ?? '0'} – {row.maxPassingPct ?? '100'}%
                                  </td>
                                  <td className="py-1">
                                    <StatusBadge tone={complianceTone(row.status)}>{row.status}</StatusBadge>
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </>
            )}
          </div>
        ))}
      </div>

      {/* Location & Sample Grouping Summary */}
      <div className="card p-4 space-y-3">
        <div className="flex items-center gap-2">
          <MapPin className="h-4 w-4 text-brand-600" />
          <h3 className="text-sm font-bold text-slate-900">Sample &amp; Location Grouping ({data.samples.length} samples)</h3>
        </div>
        {data.samples.length === 0 && data.locations.length === 0 ? (
          <div className="text-xs text-slate-500">No samples or field locations match the active filter.</div>
        ) : (
          <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2 lg:grid-cols-3">
            {data.samples.map((s) => (
              <div key={s.sampleId} className="rounded-lg border border-slate-200 p-3 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-mono font-semibold text-brand-700">{s.sampleReference}</span>
                  <StatusBadge tone="slate">{s.sampleType}</StatusBadge>
                </div>
                <div className="mt-1 text-slate-500">
                  {s.locationName || 'Unassigned location'}
                  {s.boreholeReference ? ` · ${s.boreholeReference}` : ''}
                  {s.depthFromM != null ? ` · ${s.depthFromM}–${s.depthToM ?? s.depthFromM} m` : ''}
                </div>
                <div className="mt-2 flex flex-wrap gap-1">
                  {s.tests.map((t) => (
                    <Link
                      key={t.testId}
                      to={`/laboratory/${t.testId}`}
                      className="rounded bg-slate-100 px-2 py-0.5 font-mono text-[10px] text-slate-700 hover:bg-brand-50 hover:text-brand-700"
                    >
                      {t.testReference}
                    </Link>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Engineering Assessments & Review Workflow */}
      <div className="card p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ClipboardList className="h-4 w-4 text-brand-600" />
            <h3 className="text-sm font-bold text-slate-900">
              Engineering Assessments &amp; Approvals ({data.assessments.length})
            </h3>
          </div>
          {canReview && (
            <button type="button" className="btn-secondary btn-sm" onClick={() => setAssessModal({})}>
              <Plus className="h-3.5 w-3.5" /> Record Assessment
            </button>
          )}
        </div>

        {data.assessments.length === 0 ? (
          <div className="text-xs text-slate-500">
            No formal engineering assessments recorded yet. Engineers can prepare material-level or project-wide assessments for QA review and sign-off.
          </div>
        ) : (
          <div className="divide-y divide-slate-100 rounded-lg border border-slate-200">
            {data.assessments.map((a) => (
              <div key={a.id} className="flex flex-wrap items-center justify-between gap-3 p-3 text-xs">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-slate-900">{a.title}</span>
                    <StatusBadge tone={assessmentStatusTone(a.status)}>{a.status}</StatusBadge>
                    <StatusBadge tone="slate">{a.materialCategory}</StatusBadge>
                  </div>
                  <div className="mt-1 text-slate-500">
                    Prepared by {a.preparedByName || '—'} · Updated {fmtDate(a.updatedAt)}
                    {a.approvedByName ? ` · Approved by ${a.approvedByName}` : ''}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  {(a.status === 'DRAFT' || a.status === 'REVISION_REQUESTED') && canReview && (
                    <button
                      type="button"
                      className="btn-secondary btn-sm"
                      onClick={() => setAssessModal({ initial: a })}
                    >
                      Edit Draft
                    </button>
                  )}
                  <button
                    type="button"
                    className="btn-primary btn-sm"
                    onClick={() => setInspectAssessmentId(a.id)}
                  >
                    {a.status === 'APPROVED' ? (
                      <>
                        <CheckCircle2 className="h-3.5 w-3.5" /> View Approval
                      </>
                    ) : (
                      <>
                        <AlertTriangle className="h-3.5 w-3.5" /> Review / History
                      </>
                    )}
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {showSpecsModal && (
        <Modal wide title="Project & Global Specification Sets" onClose={() => setShowSpecsModal(false)}>
          <SpecificationManager projectId={projectId} readOnly={readOnly} onChanged={reload} />
        </Modal>
      )}

      {assessModal && (
        <AssessmentModal
          projectId={projectId}
          defaultScope={assessModal.prefill ? 'PROJECT_WIDE' : activeCategoryObj ? 'MATERIAL' : 'PROJECT_WIDE'}
          defaultCategory={assessModal.prefill ? 'PROJECT_WIDE' : activeCategoryObj ? activeCategoryObj.category : 'PROJECT_WIDE'}
          defaultSpecSetId={data.selectedSpecificationSetId}
          initial={assessModal.initial}
          prefill={assessModal.prefill}
          snapshotData={{
            approvedOnly: data.approvedOnly,
            totalPass,
            totalFail,
            totalNotConfigured,
            counts: data.counts,
            capturedAt: new Date().toISOString()
          }}
          calcVersions={calcVersionsMap}
          onClose={() => setAssessModal(null)}
          onSaved={() => {
            setAssessModal(null)
            reload()
          }}
        />
      )}

      {inspectAssessmentId != null && (
        <AssessmentDetailModal
          assessmentId={inspectAssessmentId}
          canReview={canReview}
          canApprove={canApprove}
          readOnly={readOnly}
          onClose={() => setInspectAssessmentId(null)}
          onChanged={reload}
        />
      )}

      {showReportModal && (
        <GenerateReportModal
          projectId={projectId}
          defaultKind="ENGINEERING_ANALYSIS"
          defaultSpecSetId={data.selectedSpecificationSetId}
          defaultApprovedOnly={data.approvedOnly}
          onClose={() => setShowReportModal(false)}
          onGenerated={(r) => {
            setShowReportModal(false)
            if (r.revisions[0]) setReportPreview({ report: r, revision: r.revisions[0] })
          }}
        />
      )}

      {reportPreview && (
        <ReportPreviewModal
          reportReference={reportPreview.report.reportReference}
          reportTitle={reportPreview.report.title}
          revision={reportPreview.revision}
          onClose={() => setReportPreview(null)}
        />
      )}
    </div>
  )
}
