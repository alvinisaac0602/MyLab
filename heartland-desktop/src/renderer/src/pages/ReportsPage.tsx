import { useState } from 'react'
import { Link } from 'react-router-dom'
import { CheckCircle2, Download, Eye, FilePlus2, Search } from 'lucide-react'
import { REPORT_KINDS, REPORT_KIND_LABELS, type ReportKind, type ReportRecord, type ReportRevisionRecord } from '@shared/reports'
import type { ProjectSummary } from '@shared/types'
import { call } from '../api'
import { useAuth } from '../auth'
import { useAsync } from '../hooks'
import { DataTable } from '../components/DataTable'
import { ReportPreviewModal, ReportStatusBadge } from '../components/ReportPreviewModal'
import { Alert, ConfirmDialog, Field, Modal, PageHeader, Spinner, StatusBadge, fmtDate, useToast } from '../components/ui'
import { GenerateReportModal } from './workspace/ReportsTab'

export function ReportsPage() {
  const { can } = useAuth()
  const toast = useToast()
  const canGenerate = can('reports.generate')
  const canApprove = can('reports.approve')

  const [projectIdFilter, setProjectIdFilter] = useState('')
  const [kindFilter, setKindFilter] = useState('')
  const [search, setSearch] = useState('')
  const [pickProjectOpen, setPickProjectOpen] = useState(false)
  const [targetProjectId, setTargetProjectId] = useState<number | null>(null)
  const [preview, setPreview] = useState<{ report: ReportRecord; revision: ReportRevisionRecord } | null>(null)
  const [issuing, setIssuing] = useState<{ report: ReportRecord; revision: ReportRevisionRecord } | null>(null)

  const { data: projects } = useAsync(() => call<ProjectSummary[]>('projects:list', { includeArchived: true }), [])
  const { data: reports, error, loading, reload } = useAsync(
    () => call<ReportRecord[]>('reports:list', projectIdFilter ? { projectId: Number(projectIdFilter) } : {}),
    [projectIdFilter]
  )

  const filtered = (reports ?? []).filter((r) => {
    if (kindFilter && r.reportKind !== (kindFilter as ReportKind)) return false
    if (search.trim()) {
      const q = search.trim().toLowerCase()
      return (
        r.reportReference.toLowerCase().includes(q) ||
        r.title.toLowerCase().includes(q) ||
        r.projectReference.toLowerCase().includes(q) ||
        r.projectName.toLowerCase().includes(q)
      )
    }
    return true
  })

  const saveAs = async (revisionId: number) => {
    try {
      const res = await call<{ saved: boolean; path?: string }>('reports:saveAs', { revisionId })
      if (res.saved) toast('success', `Saved PDF to ${res.path ?? 'selected path'}`)
    } catch (e) {
      toast('error', e instanceof Error ? e.message : String(e))
    }
  }

  return (
    <>
      <PageHeader
        title="Reports"
        subtitle="Controlled PDF engineering reports, revisions, and formal release register"
        actions={
          canGenerate && (
            <button className="btn-primary" onClick={() => setPickProjectOpen(true)}>
              <FilePlus2 className="h-4 w-4" /> Generate Report
            </button>
          )
        }
      />

      <div className="card mb-4 flex flex-wrap items-end gap-3 p-3.5">
        <div className="min-w-[220px] flex-1">
          <label className="label">Search</label>
          <div className="relative">
            <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-slate-400" />
            <input
              className="input pl-8"
              placeholder="Report reference, title, or project…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
        </div>
        <div>
          <label className="label">Project</label>
          <select className="input w-56" value={projectIdFilter} onChange={(e) => setProjectIdFilter(e.target.value)}>
            <option value="">All accessible projects</option>
            {(projects ?? []).map((p) => (
              <option key={p.id} value={p.id}>
                {p.reference} — {p.name}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="label">Report Type</label>
          <select className="input w-52" value={kindFilter} onChange={(e) => setKindFilter(e.target.value)}>
            <option value="">All types</option>
            {REPORT_KINDS.map((k) => (
              <option key={k} value={k}>
                {REPORT_KIND_LABELS[k]}
              </option>
            ))}
          </select>
        </div>
      </div>

      {error && <Alert>{error}</Alert>}
      {loading && !reports && <Spinner />}

      {reports && (
        <DataTable
          rows={filtered}
          rowKey={(r) => r.id}
          emptyTitle="No reports found"
          emptyHint="Generate an individual test report or consolidated project report to begin."
          columns={[
            {
              key: 'num',
              header: 'Report',
              sortValue: (r) => r.reportReference,
              render: (r) => (
                <div>
                  <div className="font-mono text-xs font-semibold text-brand-700">{r.reportReference}</div>
                  <div className="font-medium text-slate-900">{r.title}</div>
                </div>
              )
            },
            {
              key: 'proj',
              header: 'Project',
              sortValue: (r) => r.projectReference,
              render: (r) => (
                <Link to={`/projects/${r.projectId}`} className="text-brand-700 hover:underline">
                  <div className="font-mono text-xs font-semibold">{r.projectReference}</div>
                  <div className="text-xs text-slate-600">{r.projectName}</div>
                </Link>
              )
            },
            {
              key: 'kind',
              header: 'Type',
              render: (r) => <StatusBadge tone="blue">{REPORT_KIND_LABELS[r.reportKind]}</StatusBadge>
            },
            {
              key: 'rev',
              header: 'Latest Revision',
              render: (r) => {
                const latest = r.revisions[0]
                if (!latest) return '—'
                return (
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-xs font-semibold">Rev {latest.revisionNo}</span>
                    <ReportStatusBadge status={latest.status} />
                  </div>
                )
              }
            },
            {
              key: 'upd',
              header: 'Generated',
              sortValue: (r) => r.revisions[0]?.generatedAt ?? r.createdAt,
              render: (r) => (
                <span className="text-xs text-slate-500">{fmtDate(r.revisions[0]?.generatedAt ?? r.createdAt)}</span>
              )
            },
            {
              key: 'actions',
              header: '',
              render: (r) => {
                const latest = r.revisions[0]
                if (!latest) return null
                return (
                  <div className="flex justify-end gap-1.5">
                    <button
                      className="btn-secondary px-2 py-1 text-xs"
                      onClick={() => setPreview({ report: r, revision: latest })}
                    >
                      <Eye className="h-3.5 w-3.5" /> Preview
                    </button>
                    <button className="btn-secondary px-2 py-1 text-xs" onClick={() => saveAs(latest.id)}>
                      <Download className="h-3.5 w-3.5" /> Save
                    </button>
                    {canApprove && latest.status === 'DRAFT' && (
                      <button
                        className="btn-primary px-2 py-1 text-xs"
                        onClick={() => setIssuing({ report: r, revision: latest })}
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" /> Issue
                      </button>
                    )}
                  </div>
                )
              }
            }
          ]}
        />
      )}

      {pickProjectOpen && (
        <Modal
          title="Select Project for Report"
          onClose={() => setPickProjectOpen(false)}
          footer={
            <>
              <button className="btn-secondary" onClick={() => setPickProjectOpen(false)}>
                Cancel
              </button>
            </>
          }
        >
          <Field label="Project">
            <select
              className="input"
              value={targetProjectId ?? ''}
              onChange={(e) => {
                const id = Number(e.target.value)
                if (id) {
                  setPickProjectOpen(false)
                  setTargetProjectId(id)
                }
              }}
            >
              <option value="">Choose an active project…</option>
              {(projects ?? [])
                .filter((p) => p.status !== 'ARCHIVED')
                .map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.reference} — {p.name}
                  </option>
                ))}
            </select>
          </Field>
        </Modal>
      )}

      {targetProjectId && (
        <GenerateReportModal
          projectId={targetProjectId}
          onClose={() => setTargetProjectId(null)}
          onGenerated={(r) => {
            setTargetProjectId(null)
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
          message="Issuing marks this revision as official and supersedes any previously issued revision for this report."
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
    </>
  )
}
