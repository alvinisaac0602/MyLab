import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Pencil, Plus, Search } from 'lucide-react'
import type { ProjectSummary, SampleRecord } from '@shared/types'
import { SAMPLE_STATUSES, SAMPLE_STATUS_LABELS, SAMPLE_TYPE_LABELS, type SampleStatus } from '@shared/projects'
import { call } from '../api'
import { useAuth } from '../auth'
import { useAsync } from '../hooks'
import { DataTable } from '../components/DataTable'
import { SampleStatusBadge } from '../components/ProjectParts'
import { Alert, ConfirmDialog, PageHeader, Spinner, useToast } from '../components/ui'
import { SAMPLE_TRANSITIONS, SampleFormModal, fmtDepth } from './workspace/SamplesTab'

export function SamplesPage() {
  const { can } = useAuth()
  const toast = useToast()
  const canRegister = can('samples.register')
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState('')
  const [modal, setModal] = useState<{ sample?: SampleRecord } | null>(null)
  const [disposeTarget, setDisposeTarget] = useState<SampleRecord | null>(null)

  const { data: projects } = useAsync(
    () => call<ProjectSummary[]>('projects:list', { includeArchived: true }),
    []
  )
  const { data: samples, error, loading, reload } = useAsync(
    () =>
      call<SampleRecord[]>('samples:list', {
        search: search.trim() || undefined,
        status: (status as SampleStatus) || undefined
      }),
    [search, status]
  )

  const archivedProjectIds = new Set((projects ?? []).filter((p) => p.status === 'ARCHIVED').map((p) => p.id))
  const hasWritableProjects = (projects ?? []).some((p) => p.status !== 'ARCHIVED')

  const changeStatus = async (s: SampleRecord, next: SampleStatus) => {
    if (next === 'DISPOSED') {
      setDisposeTarget(s)
      return
    }
    try {
      await call('samples:setStatus', { id: s.id, status: next, reason: '' })
      toast('success', `Sample ${s.reference} marked ${SAMPLE_STATUS_LABELS[next].toLowerCase()}`)
      reload()
    } catch (e) {
      toast('error', (e as Error).message)
    }
  }

  return (
    <>
      <PageHeader
        title="Samples"
        subtitle="Laboratory sample register across accessible projects"
        actions={
          canRegister ? (
            <button className="btn-primary" disabled={!hasWritableProjects} onClick={() => setModal({})}>
              <Plus className="h-4 w-4" /> Register sample
            </button>
          ) : undefined
        }
      />

      <div className="card mb-4 flex flex-wrap items-end gap-3 p-3.5">
        <div className="min-w-[240px] flex-1">
          <label className="label">Search</label>
          <div className="relative">
            <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-slate-400" />
            <input
              className="input pl-8"
              placeholder="Sample reference, project reference or description…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
        </div>
        <div>
          <label className="label">Status</label>
          <select className="input w-40" value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="">All statuses</option>
            {SAMPLE_STATUSES.map((s) => (
              <option key={s} value={s}>
                {SAMPLE_STATUS_LABELS[s]}
              </option>
            ))}
          </select>
        </div>
      </div>

      {error && <Alert>{error}</Alert>}
      {loading && !samples && <Spinner />}

      {samples && (
        <DataTable
          rows={samples}
          rowKey={(s) => s.id}
          emptyTitle="No samples found"
          emptyHint={canRegister ? 'Register a sample here or from inside a project workspace.' : undefined}
          columns={[
            {
              key: 'ref',
              header: 'Sample',
              sortValue: (s) => s.reference,
              render: (s) => (
                <div>
                  <div className="font-mono font-medium text-brand-700">{s.reference}</div>
                  <div className="text-xs text-slate-500">{SAMPLE_TYPE_LABELS[s.sampleType]}</div>
                </div>
              )
            },
            {
              key: 'proj',
              header: 'Project',
              sortValue: (s) => s.projectReference,
              render: (s) => (
                <Link to={`/projects/${s.projectId}`} className="group block">
                  <div className="font-mono text-xs text-brand-700 group-hover:underline">{s.projectReference}</div>
                  <div className="max-w-[200px] truncate text-xs text-slate-600">{s.projectName}</div>
                </Link>
              )
            },
            {
              key: 'loc',
              header: 'Location / Borehole',
              render: (s) => (
                <div className="text-sm">
                  {s.boreholeReference ? <span className="font-mono">{s.boreholeReference}</span> : '—'}
                  {s.locationName && <div className="text-xs text-slate-500">{s.locationName}</div>}
                </div>
              )
            },
            { key: 'depth', header: 'Depth', render: (s) => fmtDepth(s.depthFromM, s.depthToM) },
            { key: 'sampled', header: 'Sampled', render: (s) => (
              <div className="text-xs text-slate-600">
                <div>{s.dateSampled ?? '—'}</div>
                {s.sampledByName && <div className="text-slate-400">{s.sampledByName}</div>}
              </div>
            ) },
            { key: 'storage', header: 'Storage', render: (s) => s.storageLocation || '—' },
            { key: 'status', header: 'Status', render: (s) => <SampleStatusBadge status={s.status} /> },
            {
              key: 'act',
              header: '',
              className: 'text-right',
              render: (s) =>
                canRegister &&
                !archivedProjectIds.has(s.projectId) && (
                  <div className="flex justify-end gap-1">
                    {SAMPLE_TRANSITIONS[s.status].length > 0 && (
                      <select
                        aria-label={`Change status for ${s.reference}`}
                        className="rounded border border-slate-300 bg-white px-2 py-1 text-xs text-slate-700"
                        value=""
                        onChange={(e) => {
                          const v = e.target.value as SampleStatus
                          if (v) void changeStatus(s, v)
                        }}
                      >
                        <option value="">Set status…</option>
                        {SAMPLE_TRANSITIONS[s.status].map((st) => (
                          <option key={st} value={st}>
                            {SAMPLE_STATUS_LABELS[st]}
                          </option>
                        ))}
                      </select>
                    )}
                    <button
                      className="btn-secondary btn-sm"
                      title="Edit sample"
                      disabled={s.status === 'DISPOSED'}
                      onClick={() => setModal({ sample: s })}
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                  </div>
                )
            }
          ]}
        />
      )}

      {modal && (
        <SampleFormModal
          sample={modal.sample}
          onClose={() => setModal(null)}
          onSaved={() => {
            setModal(null)
            reload()
          }}
        />
      )}

      {disposeTarget && (
        <ConfirmDialog
          title={`Dispose sample — ${disposeTarget.reference}`}
          danger
          requireReason
          confirmLabel="Mark disposed"
          message="Disposed samples become read-only. Provide a reason for disposal."
          onCancel={() => setDisposeTarget(null)}
          onConfirm={async (reason) => {
            await call('samples:setStatus', { id: disposeTarget.id, status: 'DISPOSED', reason })
            toast('success', `Sample ${disposeTarget.reference} marked disposed`)
            setDisposeTarget(null)
            reload()
          }}
        />
      )}
    </>
  )
}
