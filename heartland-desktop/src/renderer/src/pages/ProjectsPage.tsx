import { useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Clock, LayoutGrid, List, Plus, Search, SlidersHorizontal } from 'lucide-react'
import type { ClientRecord, ProjectSummary } from '@shared/types'
import type { ProjectStatus } from '@shared/projects'
import { call } from '../api'
import { useAuth } from '../auth'
import { useAsync } from '../hooks'
import { DataTable } from '../components/DataTable'
import { ProgressBar, ProjectCard, ProjectStatusBadge } from '../components/ProjectParts'
import { Alert, EmptyState, PageHeader, Spinner } from '../components/ui'
import { ProjectFormModal } from './workspace/ProjectFormModal'

const RECENT_KEY_PREFIX = 'heartland.recentProjects.'

export function getRecentProjectIds(userId: number | undefined): number[] {
  if (!userId) return []
  try {
    const raw = localStorage.getItem(`${RECENT_KEY_PREFIX}${userId}`)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? parsed.filter((n): n is number => typeof n === 'number' && n > 0) : []
  } catch {
    return []
  }
}

export function recordRecentProject(userId: number | undefined, projectId: number): void {
  if (!userId || !projectId) return
  try {
    const current = getRecentProjectIds(userId).filter((id) => id !== projectId)
    const next = [projectId, ...current].slice(0, 4)
    localStorage.setItem(`${RECENT_KEY_PREFIX}${userId}`, JSON.stringify(next))
  } catch {
    /* ignore storage errors */
  }
}

type ProjectScopeTab = 'ACTIVE' | 'COMPLETED' | 'ALL'

const ACTIVE_STATUSES = new Set<ProjectStatus>(['PLANNED', 'ACTIVE', 'ON_HOLD'])

export function ProjectsPage() {
  const { user, can } = useAuth()
  const navigate = useNavigate()
  const [search, setSearch] = useState('')
  const [scopeTab, setScopeTab] = useState<ProjectScopeTab>('ACTIVE')
  const [showMoreFilters, setShowMoreFilters] = useState(false)
  const [clientId, setClientId] = useState<string>('')
  const [dateFrom, setDateFrom] = useState('')
  const [dateTo, setDateTo] = useState('')
  const [includeArchived, setIncludeArchived] = useState(false)
  const [view, setView] = useState<'cards' | 'table'>('cards')
  const [creating, setCreating] = useState(false)

  const { data: clients } = useAsync(() => call<ClientRecord[]>('clients:list'), [])
  const { data: allProjects, error, loading, reload } = useAsync(
    () =>
      call<ProjectSummary[]>('projects:list', {
        search: search.trim() || undefined,
        clientId: clientId ? Number(clientId) : undefined,
        dateFrom: dateFrom || undefined,
        dateTo: dateTo || undefined,
        includeArchived: includeArchived || scopeTab === 'ALL'
      }),
    [search, clientId, dateFrom, dateTo, includeArchived, scopeTab]
  )

  const counts = useMemo(() => {
    const list = allProjects ?? []
    return {
      active: list.filter((p) => ACTIVE_STATUSES.has(p.status)).length,
      completed: list.filter((p) => p.status === 'COMPLETED').length,
      all: list.filter((p) => includeArchived || p.status !== 'ARCHIVED').length
    }
  }, [allProjects, includeArchived])

  const filteredProjects = useMemo(() => {
    const list = allProjects ?? []
    if (scopeTab === 'ACTIVE') return list.filter((p) => ACTIVE_STATUSES.has(p.status))
    if (scopeTab === 'COMPLETED') return list.filter((p) => p.status === 'COMPLETED')
    return list.filter((p) => includeArchived || p.status !== 'ARCHIVED')
  }, [allProjects, scopeTab, includeArchived])

  const recentProjects = useMemo(() => {
    if (!allProjects || search.trim() || clientId || dateFrom || dateTo) return []
    const ids = getRecentProjectIds(user?.id)
    return ids
      .map((id) => allProjects.find((p) => p.id === id))
      .filter((p): p is ProjectSummary => Boolean(p && p.status !== 'ARCHIVED'))
      .slice(0, 4)
  }, [allProjects, user?.id, search, clientId, dateFrom, dateTo])

  const canCreate = can('projects.create')

  return (
    <div className="space-y-5">
      <PageHeader
        title="Projects"
        subtitle="Open an existing project or start a new one to add tests, analyze results, and issue reports"
        actions={
          canCreate ? (
            <button type="button" className="btn-primary" onClick={() => setCreating(true)}>
              <Plus className="h-4 w-4" /> New Project
            </button>
          ) : undefined
        }
      />

      {/* Recently Accessed strip */}
      {recentProjects.length > 0 && (
        <section className="space-y-2">
          <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">
            <Clock className="h-3.5 w-3.5" /> Recently Accessed
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {recentProjects.map((p) => {
              const pct = p.workflowProgressPct ?? p.progressPct
              return (
                <Link
                  key={p.id}
                  to={`/projects/${p.id}`}
                  className="card flex flex-col justify-between p-3.5 transition-all hover:border-brand-300 hover:shadow-md"
                >
                  <div className="space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[11px] font-semibold text-brand-700">{p.reference}</span>
                      <ProjectStatusBadge status={p.status} />
                    </div>
                    <div className="truncate text-sm font-semibold text-slate-900">{p.name}</div>
                    <div className="truncate text-xs text-slate-500">
                      {p.clientName} · {p.location}
                    </div>
                  </div>
                  <div className="mt-3">
                    <div className="mb-1 flex justify-between text-[11px] text-slate-500">
                      <span>Progress</span>
                      <span className="font-semibold text-slate-700">{pct}%</span>
                    </div>
                    <ProgressBar pct={pct} />
                  </div>
                </Link>
              )
            })}
          </div>
        </section>
      )}

      {/* Search & Status Switcher */}
      <div className="card space-y-3 p-3.5">
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative min-w-[240px] flex-1">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <input
              className="input pl-9"
              placeholder="Search projects by name, reference, client, or location…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>

          <div className="flex items-center rounded-lg border border-slate-200 bg-slate-100/70 p-0.5 text-xs font-medium">
            {(
              [
                { id: 'ACTIVE', label: `Active (${counts.active})` },
                { id: 'COMPLETED', label: `Completed (${counts.completed})` },
                { id: 'ALL', label: `All (${counts.all})` }
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setScopeTab(tab.id)}
                className={`rounded-md px-3 py-1.5 transition-colors ${
                  scopeTab === tab.id ? 'bg-white font-semibold text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setShowMoreFilters((v) => !v)}
            className={`btn-secondary btn-sm ${showMoreFilters ? 'border-brand-300 bg-brand-50 text-brand-700' : ''}`}
          >
            <SlidersHorizontal className="h-3.5 w-3.5" /> More filters
          </button>

          <div className="flex rounded-md border border-slate-200 bg-white p-0.5">
            <button
              type="button"
              className={`rounded px-2 py-1.5 text-xs ${view === 'cards' ? 'bg-slate-100 font-medium text-slate-900' : 'text-slate-500'}`}
              onClick={() => setView('cards')}
              title="Card view"
            >
              <LayoutGrid className="h-4 w-4" />
            </button>
            <button
              type="button"
              className={`rounded px-2 py-1.5 text-xs ${view === 'table' ? 'bg-slate-100 font-medium text-slate-900' : 'text-slate-500'}`}
              onClick={() => setView('table')}
              title="List view"
            >
              <List className="h-4 w-4" />
            </button>
          </div>
        </div>

        {showMoreFilters && (
          <div className="flex flex-wrap items-end gap-3 border-t border-slate-100 pt-3">
            <div>
              <label className="label">Client</label>
              <select className="input w-48" value={clientId} onChange={(e) => setClientId(e.target.value)}>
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
            <label className="flex items-center gap-2 pb-2 text-xs text-slate-600">
              <input
                type="checkbox"
                checked={includeArchived}
                onChange={(e) => {
                  setIncludeArchived(e.target.checked)
                  if (e.target.checked) setScopeTab('ALL')
                }}
              />
              Show archived projects
            </label>
            {(clientId || dateFrom || dateTo || includeArchived) && (
              <button
                type="button"
                className="btn-ghost btn-sm text-slate-500"
                onClick={() => {
                  setClientId('')
                  setDateFrom('')
                  setDateTo('')
                  setIncludeArchived(false)
                }}
              >
                Clear filters
              </button>
            )}
          </div>
        )}
      </div>

      {error && <Alert>{error}</Alert>}
      {loading && !allProjects && <Spinner label="Loading projects…" />}

      {allProjects && view === 'cards' && (
        filteredProjects.length === 0 ? (
          <div className="card p-6">
            <EmptyState
              title={
                scopeTab === 'COMPLETED'
                  ? 'No completed projects yet'
                  : search.trim()
                    ? 'No projects match your search'
                    : 'No active projects yet'
              }
              hint={
                search.trim()
                  ? 'Try clearing your search or checking the All tab.'
                  : canCreate
                    ? 'Click "New Project" to create a project and begin adding tests.'
                    : 'Projects assigned to you will appear here automatically.'
              }
              action={
                canCreate && !search.trim() && scopeTab !== 'COMPLETED' ? (
                  <button type="button" className="btn-primary btn-sm" onClick={() => setCreating(true)}>
                    <Plus className="h-4 w-4" /> Create First Project
                  </button>
                ) : undefined
              }
            />
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
            {filteredProjects.map((p) => (
              <ProjectCard key={p.id} p={p} />
            ))}
          </div>
        )
      )}

      {allProjects && view === 'table' && (
        <DataTable
          rows={filteredProjects}
          rowKey={(p) => p.id}
          emptyTitle="No matching projects"
          emptyHint={canCreate ? 'Create a new project or adjust the filters above.' : 'Only assigned projects are shown.'}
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
            { key: 'status', header: 'Status', sortValue: (p) => p.status, render: (p) => <ProjectStatusBadge status={p.status} /> },
            {
              key: 'prog',
              header: 'Progress',
              sortValue: (p) => p.workflowProgressPct ?? p.progressPct,
              render: (p) => {
                const pct = p.workflowProgressPct ?? p.progressPct
                return (
                  <div className="w-32">
                    <div className="mb-1 flex justify-between text-[11px] text-slate-500">
                      <span>{p.samplesTested}/{p.sampleCount} samples</span>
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
    </div>
  )
}
