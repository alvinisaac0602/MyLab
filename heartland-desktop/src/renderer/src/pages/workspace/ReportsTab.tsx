import { useState } from 'react'
import { CheckCircle2, Download, ExternalLink, Eye, FilePlus2, FileText, RefreshCw } from 'lucide-react'
import type { FieldTestSummary } from '@shared/field'
import type { LabTestSummary } from '@shared/lab'
import type { EngineeringAssessmentRecord, SpecificationSetRecord } from '@shared/engineeringAnalysis'
import type { ProjectDetail } from '@shared/types'
import { REPORT_KINDS, REPORT_KIND_LABELS, type ReportKind, type ReportRecord, type ReportRevisionRecord } from '@shared/reports'
import { call } from '../../api'
import { useAuth } from '../../auth'
import { useAsync } from '../../hooks'
import { ReportPreviewModal, ReportStatusBadge } from '../../components/ReportPreviewModal'
import { Alert, ConfirmDialog, EmptyState, Field, Modal, Spinner, StatusBadge, fmtDate, useToast } from '../../components/ui'

export function GenerateReportModal({
  projectId,
  defaultKind = 'SOIL_SUMMARY',
  defaultSpecSetId = null,
  defaultApprovedOnly = true,
  onClose,
  onGenerated
}: {
  projectId: number
  defaultKind?: ReportKind
  defaultSpecSetId?: number | null
  defaultApprovedOnly?: boolean
  onClose: () => void
  onGenerated: (report: ReportRecord) => void
}) {
  const toast = useToast()
  const [reportKind, setReportKind] = useState<ReportKind>(defaultKind)
  const [targetId, setTargetId] = useState<string>('')
  const [approvedOnly, setApprovedOnly] = useState(defaultApprovedOnly)
  const [specificationSetId, setSpecificationSetId] = useState<string>(defaultSpecSetId != null ? String(defaultSpecSetId) : '')
  const [assessmentId, setAssessmentId] = useState<string>('')
  const [title, setTitle] = useState('')
  const [notes, setNotes] = useState('')
  const [certificateNo, setCertificateNo] = useState('')
  const [testMethod, setTestMethod] = useState('')
  const [quantityReceived, setQuantityReceived] = useState('')
  const [sampler, setSampler] = useState('')
  const [sampleReceptionDate, setSampleReceptionDate] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const { data: labTests } = useAsync(() => call<LabTestSummary[]>('lab:list', { projectId }), [projectId])
  const { data: fieldTests } = useAsync(() => call<FieldTestSummary[]>('field:list', { projectId }), [projectId])
  const { data: specSets } = useAsync(
    () => call<SpecificationSetRecord[]>('analysis:specSets:list', { projectId }),
    [projectId]
  )
  const { data: assessments } = useAsync(
    () => call<EngineeringAssessmentRecord[]>('analysis:assessments:list', { projectId }),
    [projectId]
  )

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    const needsTarget = reportKind === 'INDIVIDUAL_LAB' || reportKind === 'INDIVIDUAL_FIELD'
    if (needsTarget && !targetId) {
      setError('Select a test to report.')
      return
    }
    setBusy(true)
    setError(null)
    try {
      const report = await call<ReportRecord>('reports:generate', {
        projectId,
        reportKind,
        targetId: needsTarget ? Number(targetId) : null,
        approvedOnly: reportKind === 'CONSOLIDATED_PROJECT' || reportKind === 'ENGINEERING_ANALYSIS' ? approvedOnly : false,
        specificationSetId:
          reportKind === 'ENGINEERING_ANALYSIS' && specificationSetId ? Number(specificationSetId) : null,
        assessmentId: reportKind === 'ENGINEERING_ANALYSIS' && assessmentId ? Number(assessmentId) : null,
        title: title.trim() || undefined,
        notes: notes.trim() || undefined,
        certificateNo: certificateNo.trim() || undefined,
        testMethod: testMethod.trim() || undefined,
        quantityReceived: quantityReceived.trim() || undefined,
        sampler: sampler.trim() || undefined,
        sampleReceptionDate: sampleReceptionDate.trim() || undefined
      })
      toast('success', `Generated ${report.reportReference} (Rev ${report.revisions[0]?.revisionNo ?? 1})`)
      onGenerated(report)
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal
      title="Generate Engineering Report"
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn-secondary" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" form="generate-report-form" className="btn-primary" disabled={busy}>
            {busy ? 'Generating PDF…' : 'Generate PDF'}
          </button>
        </>
      }
    >
      <form id="generate-report-form" onSubmit={submit} className="space-y-4">
        {error && <Alert>{error}</Alert>}
        <Field label="Report Type">
          <select
            className="input"
            value={reportKind}
            onChange={(e) => {
              setReportKind(e.target.value as ReportKind)
              setTargetId('')
            }}
          >
            {REPORT_KINDS.map((k) => (
              <option key={k} value={k}>
                {REPORT_KIND_LABELS[k]}
              </option>
            ))}
          </select>
        </Field>

        {reportKind === 'INDIVIDUAL_LAB' && (
          <Field label="Laboratory Test">
            <select className="input" value={targetId} onChange={(e) => setTargetId(e.target.value)}>
              <option value="">Select laboratory test…</option>
              {(labTests ?? []).map((t) => (
                <option key={t.id} value={t.id}>
                  {t.testReference} — {t.testTypeName} ({t.sampleReference}) [{t.status}]
                </option>
              ))}
            </select>
          </Field>
        )}

        {reportKind === 'INDIVIDUAL_FIELD' && (
          <Field label="Field Investigation">
            <select className="input" value={targetId} onChange={(e) => setTargetId(e.target.value)}>
              <option value="">Select field investigation…</option>
              {(fieldTests ?? []).map((t) => (
                <option key={t.id} value={t.id}>
                  {t.testReference} — {t.testTypeName} ({t.locationName}) [{t.status}]
                </option>
              ))}
            </select>
          </Field>
        )}

        {reportKind === 'CONSOLIDATED_PROJECT' && (
          <div className="space-y-2">
            <p className="rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-700">
              Generates the Landscape Summary Sheet <strong>TEST REPORT</strong> certificate combining PSD, Atterberg, Bulk Density, NMC, USCS, plus Compaction/CBR/Field summaries when present.
            </p>
            <label className="flex items-center gap-2 rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-700">
              <input
                type="checkbox"
                checked={approvedOnly}
                onChange={(e) => setApprovedOnly(e.target.checked)}
              />
              <span>Include strictly approved field &amp; laboratory tests</span>
            </label>
          </div>
        )}

        {reportKind === 'COARSE_AGGREGATE_CERTIFICATE' && (
          <p className="rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-700">
            Combines the latest approved coarse-aggregate test results for each sample in this project.
          </p>
        )}

        {reportKind === 'FINE_AGGREGATE_CERTIFICATE' && (
          <p className="rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-700">
            Combines the latest approved fine-aggregate test results for each sample in this project.
          </p>
        )}

        {reportKind === 'SOIL_SUMMARY' && (
          <p className="rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-700">
            Generates the Summary Sheet <strong>TEST REPORT</strong> certificate combining QA-approved PSD (75–0.075 mm), Atterberg (LL/PL/PI/LS/PM/SP), BD, NMC, USCS, plus Compaction/CBR/Particle Density when tested.
          </p>
        )}

        {reportKind === 'ENGINEERING_ANALYSIS' && (
          <div className="space-y-3 rounded-lg border border-slate-200 bg-slate-50/70 p-3">
            <p className="text-xs text-slate-700">
              Generates a technical Engineering Analysis report synthesizing material compliance, site-wide variations, engineering charts, unsuitable material flags, investigation gaps, and authorised engineer assessment sign-off.
            </p>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Field label="Specification Set" hint="Applies project or global standard limits">
                <select
                  className="input bg-white"
                  value={specificationSetId}
                  onChange={(e) => setSpecificationSetId(e.target.value)}
                >
                  <option value="">Default (All applicable limits)</option>
                  {(specSets ?? []).map((ss) => (
                    <option key={ss.id} value={ss.id}>
                      {ss.name} ({ss.projectId == null ? 'Global' : 'Project'})
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Engineering Assessment" hint="Defaults to latest approved / project-wide">
                <select
                  className="input bg-white"
                  value={assessmentId}
                  onChange={(e) => setAssessmentId(e.target.value)}
                >
                  <option value="">Auto-select preferred assessment</option>
                  {(assessments ?? []).map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.title} [{a.status}]
                    </option>
                  ))}
                </select>
              </Field>
            </div>
            <label className="flex items-center gap-2 rounded-md border border-slate-200 bg-white px-3 py-2 text-xs text-slate-700">
              <input
                type="checkbox"
                checked={approvedOnly}
                onChange={(e) => setApprovedOnly(e.target.checked)}
              />
              <span>Include strictly QA-approved field &amp; laboratory test results only</span>
            </label>
          </div>
        )}

        {(reportKind === 'SOIL_SUMMARY' || reportKind === 'CONSOLIDATED_PROJECT' || reportKind === 'INDIVIDUAL_LAB') && (
          <details className="rounded-lg border border-slate-200 bg-slate-50/70 p-3">
            <summary className="cursor-pointer select-none text-xs font-semibold uppercase tracking-wide text-slate-600">
              Certificate Metadata (Optional)
            </summary>
            <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Field label="Certificate No." hint="Defaults to report reference">
                <input
                  className="input bg-white"
                  value={certificateNo}
                  onChange={(e) => setCertificateNo(e.target.value)}
                  placeholder="e.g. LAB-CERT/26/02/09"
                />
              </Field>
              <Field label="Test Method" hint="Auto-filled from test standards">
                <input
                  className="input bg-white"
                  value={testMethod}
                  onChange={(e) => setTestMethod(e.target.value)}
                  placeholder="e.g. BS 1377: PART 2:2022"
                />
              </Field>
              <Field label="Quantity of Sample Received">
                <input
                  className="input bg-white"
                  value={quantityReceived}
                  onChange={(e) => setQuantityReceived(e.target.value)}
                  placeholder="e.g. 3 Bags @ 10 kg"
                />
              </Field>
              <Field label="Sampler">
                <input
                  className="input bg-white"
                  value={sampler}
                  onChange={(e) => setSampler(e.target.value)}
                  placeholder="e.g. CLIENT"
                />
              </Field>
              <Field label="Date of Reception of Sample">
                <input
                  type="date"
                  className="input bg-white"
                  value={sampleReceptionDate}
                  onChange={(e) => setSampleReceptionDate(e.target.value)}
                />
              </Field>
            </div>
          </details>
        )}

        <details className="rounded-lg border border-slate-200 bg-slate-50/70 p-3">
          <summary className="cursor-pointer select-none text-xs font-semibold uppercase tracking-wide text-slate-600">
            Optional Report Title &amp; Revision Notes
          </summary>
          <div className="mt-3 space-y-3">
            <Field label="Report Title" hint="Leave blank to use the standard report title.">
              <input
                className="input bg-white"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Optional custom title"
              />
            </Field>
            <Field label="Revision Notes">
              <textarea
                className="input min-h-[64px] bg-white"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Optional notes recorded on this revision"
              />
            </Field>
          </div>
        </details>
      </form>
    </Modal>
  )
}

export function ReportsTab({
  projectId,
  project,
  completedTestCount,
  totalTestCount,
  readOnly
}: {
  projectId: number
  project?: ProjectDetail
  completedTestCount?: number
  totalTestCount?: number
  readOnly?: boolean
}) {
  const { can } = useAuth()
  const toast = useToast()
  const canGenerate = can('reports.generate') && !readOnly
  const canApprove = can('reports.approve') && !readOnly

  const { data: reports, error, loading, reload } = useAsync(
    () => call<ReportRecord[]>('reports:list', { projectId }),
    [projectId]
  )

  const [creating, setCreating] = useState(false)
  const [preview, setPreview] = useState<{ report: ReportRecord; revision: ReportRevisionRecord } | null>(null)
  const [issuing, setIssuing] = useState<{ report: ReportRecord; revision: ReportRevisionRecord } | null>(null)
  const [busyRevId, setBusyRevId] = useState<number | null>(null)

  const regenerate = async (r: ReportRecord) => {
    try {
      const updated = await call<ReportRecord>('reports:generate', {
        projectId: r.projectId,
        reportKind: r.reportKind,
        targetId: r.targetId,
        approvedOnly: r.reportKind === 'CONSOLIDATED_PROJECT',
        title: r.title
      })
      toast('success', `Generated Revision ${updated.revisions[0]?.revisionNo ?? ''} for ${r.reportReference}`)
      reload()
    } catch (e) {
      toast('error', e instanceof Error ? e.message : String(e))
    }
  }

  const saveAs = async (revisionId: number) => {
    setBusyRevId(revisionId)
    try {
      const res = await call<{ saved: boolean; path?: string }>('reports:saveAs', { revisionId })
      if (res.saved) toast('success', `Saved PDF to ${res.path ?? 'selected path'}`)
    } catch (e) {
      toast('error', e instanceof Error ? e.message : String(e))
    } finally {
      setBusyRevId(null)
    }
  }

  const openExternal = async (revisionId: number) => {
    setBusyRevId(revisionId)
    try {
      await call('reports:open', { revisionId })
    } catch (e) {
      toast('error', e instanceof Error ? e.message : String(e))
    } finally {
      setBusyRevId(null)
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-slate-900">Project Reports &amp; Certificates</h2>
          <p className="text-xs text-slate-500">
            Select completed tests or generate a consolidated PDF report with preview, sign-off blocks, and revision history.
          </p>
        </div>
        {canGenerate && (
          <button className="btn-primary" onClick={() => setCreating(true)}>
            <FilePlus2 className="h-4 w-4" /> Generate PDF Report
          </button>
        )}
      </div>

      {project && (
        <div className="card grid grid-cols-1 gap-3 bg-slate-50/70 p-3.5 text-xs sm:grid-cols-4">
          <div>
            <div className="text-slate-400">Project</div>
            <div className="font-semibold text-slate-900">{project.name}</div>
          </div>
          <div>
            <div className="text-slate-400">Client</div>
            <div className="font-medium text-slate-800">{project.clientName}</div>
          </div>
          <div>
            <div className="text-slate-400">Location</div>
            <div className="font-medium text-slate-800">{project.location}</div>
          </div>
          <div>
            <div className="text-slate-400">Approved Tests Ready</div>
            <div className="font-semibold text-emerald-700">
              {completedTestCount ?? 0} of {totalTestCount ?? 0} tests approved
            </div>
          </div>
        </div>
      )}

      {error && <Alert>{error}</Alert>}
      {loading && !reports && <Spinner />}

      {reports && reports.length === 0 && (
        <div className="card p-6">
          <EmptyState
            title="No reports generated yet"
            hint="Generate an individual lab/field report or a consolidated project PDF report."
          />
        </div>
      )}

      {reports &&
        reports.map((report) => (
          <div key={report.id} className="card overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-slate-50 px-4 py-3">
              <div className="flex items-center gap-3">
                <FileText className="h-5 w-5 text-brand-700" />
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-xs font-semibold text-brand-700">{report.reportReference}</span>
                    <StatusBadge tone="blue">{REPORT_KIND_LABELS[report.reportKind]}</StatusBadge>
                    {report.revisions[0] && <ReportStatusBadge status={report.revisions[0].status} />}
                  </div>
                  <div className="font-medium text-slate-900">{report.title}</div>
                </div>
              </div>
              {canGenerate && (
                <button className="btn-secondary text-xs" onClick={() => regenerate(report)}>
                  <RefreshCw className="h-3.5 w-3.5" /> New Revision
                </button>
              )}
            </div>

            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 text-xs uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-2 font-semibold">Revision</th>
                  <th className="px-4 py-2 font-semibold">Status</th>
                  <th className="px-4 py-2 font-semibold">Generated</th>
                  <th className="px-4 py-2 font-semibold">Issued</th>
                  <th className="px-4 py-2 font-semibold">Integrity (SHA-256)</th>
                  <th className="px-4 py-2 text-right font-semibold">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {report.revisions.map((rev) => (
                  <tr key={rev.id}>
                    <td className="px-4 py-2.5">
                      <div className="font-mono text-xs font-semibold">Rev {rev.revisionNo}</div>
                      {rev.notes && <div className="text-xs text-slate-500">{rev.notes}</div>}
                    </td>
                    <td className="px-4 py-2.5">
                      <ReportStatusBadge status={rev.status} />
                    </td>
                    <td className="px-4 py-2.5 text-xs text-slate-600">
                      <div>{rev.generatedByName ?? '—'}</div>
                      <div className="text-slate-400">{fmtDate(rev.generatedAt)}</div>
                    </td>
                    <td className="px-4 py-2.5 text-xs text-slate-600">
                      {rev.issuedAt ? (
                        <>
                          <div>{rev.issuedByName ?? '—'}</div>
                          <div className="text-slate-400">{fmtDate(rev.issuedAt)}</div>
                        </>
                      ) : (
                        '—'
                      )}
                    </td>
                    <td className="px-4 py-2.5 font-mono text-xs text-slate-500">{rev.sha256.slice(0, 12)}</td>
                    <td className="px-4 py-2.5">
                      <div className="flex justify-end gap-1.5">
                        <button
                          className="btn-secondary px-2 py-1 text-xs"
                          onClick={() => setPreview({ report, revision: rev })}
                        >
                          <Eye className="h-3.5 w-3.5" /> Preview
                        </button>
                        <button
                          className="btn-secondary px-2 py-1 text-xs"
                          disabled={busyRevId === rev.id}
                          onClick={() => saveAs(rev.id)}
                        >
                          <Download className="h-3.5 w-3.5" /> Save
                        </button>
                        <button
                          className="btn-secondary px-2 py-1 text-xs"
                          disabled={busyRevId === rev.id}
                          onClick={() => openExternal(rev.id)}
                        >
                          <ExternalLink className="h-3.5 w-3.5" /> Open
                        </button>
                        {canApprove && rev.status === 'DRAFT' && (
                          <button
                            className="btn-primary px-2 py-1 text-xs"
                            onClick={() => setIssuing({ report, revision: rev })}
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" /> Issue
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ))}

      {creating && (
        <GenerateReportModal
          projectId={projectId}
          onClose={() => setCreating(false)}
          onGenerated={(r) => {
            setCreating(false)
            reload()
            if (r.revisions[0]) setPreview({ report: r, revision: r.revisions[0] })
          }}
        />
      )}

      {preview && (
        <ReportPreviewModal
          reportReference={preview.report.reportReference}
          reportTitle={preview.report.title}
          revision={preview.revision}
          onClose={() => setPreview(null)}
        />
      )}

      {issuing && (
        <ConfirmDialog
          title={`Issue ${issuing.report.reportReference} Rev ${issuing.revision.revisionNo}`}
          message="Issuing marks this revision as official and supersedes any previously issued revision for this report. Issued revisions remain permanently archived."
          confirmLabel="Issue Revision"
          onCancel={() => setIssuing(null)}
          onConfirm={async (reason) => {
            await call('reports:issue', { revisionId: issuing.revision.id, notes: reason || undefined })
            toast('success', `Issued ${issuing.report.reportReference} Rev ${issuing.revision.revisionNo}`)
            setIssuing(null)
            reload()
          }}
        />
      )}
    </div>
  )
}
