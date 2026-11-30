import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { LayoutGrid, List, Plus, Search } from 'lucide-react'
import type { ClientRecord, ProjectSummary } from '@shared/types'
import { PROJECT_STATUSES, PROJECT_STATUS_LABELS, type ProjectStatus } from '@shared/projects'
import { call } from '../api'
import { useAuth } from '../auth'
import { useAsync } from '../hooks'
import { DataTable } from '../components/DataTable'
import { ProgressBar, ProjectCard, ProjectStatusBadge } from '../components/ProjectParts'
import { Alert, EmptyState, PageHeader, Spinner } from '../components/ui'
import { ProjectFormModal } from './workspace/ProjectFormModal'

export function ProjectsPage() {
  const { can } = useAuth()
  const navigate = useNavigate()
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState<string>('')
  const [clientId, setClientId] = useState<string>('')
  const [dateFrom, setDateFrom] = useState('')
  const [dateTo, setDateTo] = useState('')
  const [includeArchived, setIncludeArchived] = useState(false)
  const [view, setView] = useState<'table' | 'cards'>('table')
  const [creating, setCreating] = useState(false)

  const { data: clients } = useAsync(() => call<ClientRecord[]>('clients:list'), [])
  const { data: projects, error, loading, reload } = useAsync(
    () =>
      call<ProjectSummary[]>('projects:list', {
        search: search.trim() || undefined,
        status: (status as ProjectStatus) || undefined,
        clientId: clientId ? Number(clientId) : undefined,
        dateFrom: dateFrom || undefined,
        dateTo: dateTo || undefined,
        includeArchived
      }),
    [search, status, clientId, dateFrom, dateTo, includeArchived]
  )

  return (
    <>
      <PageHeader
        title="Projects"
        subtitle="Construction and investigation projects assigned to the laboratory"
        actions={
          can('projects.create') ? (
            <button className="btn-primary" onClick={() => setCreating(true)}>
              <Plus className="h-4 w-4" /> New project
            </button>
          ) : undefined
        }
      />

      <div className="card mb-4 flex flex-wrap items-end gap-3 p-3.5">
        <div className="min-w-[200px] flex-1">
          <label className="label">Search</label>
          <div className="relative">
            <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-slate-400" />
            <input
              className="input pl-8"
              placeholder="Reference, name, client or location…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
        </div>
        <div>
          <label className="label">Status</label>
          <select className="input w-36" value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="">All active</option>
            {PROJECT_STATUSES.map((s) => (
              <option key={s} value={s}>
                {PROJECT_STATUS_LABELS[s]}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="label">Client</label>
          <select className="input w-44" value={clientId} onChange={(e) => setClientId(e.target.value)}>
            <option value="">All clients</option>
            {(clients ?? []).map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="label">Start from</label>
          <input className="input w-36" type="date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} />
        </div>
        <div>
          <label className="label">Start to</label>
          <input className="input w-36" type="date" value={dateTo} onChange={(e) => setDateTo(e.target.value)} />
        </div>
        <label className="flex items-center gap-2 pb-2 text-sm text-slate-600">
          <input type="checkbox" checked={includeArchived} onChange={(e) => setIncludeArchived(e.target.checked)} />
          Include archived
        </label>
        <div className="flex rounded-md border border-slate-300 bg-white p-0.5">
          <button
            className={`rounded px-2 py-1.5 text-xs ${view === 'table' ? 'bg-slate-100 font-medium text-slate-900' : 'text-slate-500'}`}
            onClick={() => setView('table')}
            title="Table view"
          >
            <List className="h-4 w-4" />
          </button>
          <button
            className={`rounded px-2 py-1.5 text-xs ${view === 'cards' ? 'bg-slate-100 font-medium text-slate-900' : 'text-slate-500'}`}
            onClick={() => setView('cards')}
            title="Card view"
          >
            <LayoutGrid className="h-4 w-4" />
          </button>
        </div>
      </div>

      {error && <Alert>{error}</Alert>}
      {loading && !projects && <Spinner />}

      {projects && view === 'cards' && (
        projects.length === 0 ? (
          <div className="card">
            <EmptyState title="No matching projects" hint="Adjust filters or create a new project." />
          </div>
        ) : (
          <div className="grid grid-cols-3 gap-4">
            {projects.map((p) => (
              <ProjectCard key={p.id} p={p} />
            ))}
          </div>
        )
      )}

      {projects && view === 'table' && (
        <DataTable
          rows={projects}
          rowKey={(p) => p.id}
          emptyTitle="No matching projects"
          emptyHint={can('projects.create') ? 'Create a new project or adjust the filters above.' : 'Only assigned projects are shown.'}
          columns={[
            {
              key: 'ref',
              header: 'Project',
              sortValue: (p) => p.reference,
              render: (p) => (
                <Link to={`/projects/${p.id}`} className="group block">
                  <div className="font-mono text-xs font-medium text-brand-700 group-hover:underline">{p.reference}</div>
                  <div className="font-medium text-slate-900 group-hover:text-brand-700">{p.name}</div>
                </Link>
              )
            },
            { key: 'client', header: 'Client', sortValue: (p) => p.clientName, render: (p) => p.clientName },
            { key: 'loc', header: 'Location', render: (p) => p.location },
            { key: 'type', header: 'Type', render: (p) => <span className="text-xs text-slate-600">{p.projectType}</span> },
            { key: 'status', header: 'Status', sortValue: (p) => p.status, render: (p) => <ProjectStatusBadge status={p.status} /> },
            { key: 'start', header: 'Start date', sortValue: (p) => p.startDate ?? '', render: (p) => p.startDate ?? '—' },
            {
              key: 'prog',
              header: 'Workflow',
              sortValue: (p) => p.workflowProgressPct ?? p.progressPct,
              render: (p) => {
                const pct = p.workflowProgressPct ?? p.progressPct
                return (
                  <div className="w-32">
                    <div className="mb-1 flex justify-between text-[11px] text-slate-500">
                      <span>{p.samplesTested}/{p.sampleCount} smp</span>
                      <span className="font-medium text-slate-700">{pct}%</span>
                    </div>
                    <ProgressBar pct={pct} />
                  </div>
                )
              }
            }
          ]}
        />
      )}

      {creating && (
        <ProjectFormModal
          onClose={() => setCreating(false)}
          onSaved={(created) => {
            setCreating(false)
            reload()
            navigate(`/projects/${created.id}`)
          }}
        />
      )}
    </>
  )
}
