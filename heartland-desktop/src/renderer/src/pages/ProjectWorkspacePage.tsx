import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { Archive, ArrowLeft, Hammer, Pencil, RotateCcw } from 'lucide-react'
import clsx from 'clsx'
import type { ProjectDetail } from '@shared/types'
import { SAMPLE_STATUSES, SAMPLE_STATUS_LABELS } from '@shared/projects'
import { call } from '../api'
import { useAuth } from '../auth'
import { useAsync } from '../hooks'
import { ProgressBar, ProjectStatusBadge } from '../components/ProjectParts'
import { Alert, ConfirmDialog, Spinner, StatusBadge, useToast } from '../components/ui'
import { ProjectFormModal } from './workspace/ProjectFormModal'
import { LocationsTab } from './workspace/LocationsTab'
import { BoreholesTab } from './workspace/BoreholesTab'
import { SamplesTab } from './workspace/SamplesTab'
import { DocumentsTab } from './workspace/DocumentsTab'
import { ActivityTab } from './workspace/ActivityTab'
import { LabTestsTab } from './workspace/LabTestsTab'
import { FieldTestsTab } from './workspace/FieldTestsTab'
import { AnalysisTab } from './workspace/AnalysisTab'
import { QaTab } from './workspace/QaTab'
import { ReportsTab } from './workspace/ReportsTab'

type TabId =
  | 'overview'
  | 'site'
  | 'field'
  | 'boreholes'
  | 'samples'
  | 'lab'
  | 'analysis'
  | 'qa'
  | 'documents'
  | 'reports'
  | 'activity'

const TABS: { id: TabId; label: string; phase?: number; desc?: string }[] = [
  { id: 'overview', label: 'Overview' },
  { id: 'site', label: 'Site Information' },
  { id: 'field', label: 'Field Investigations' },
  { id: 'boreholes', label: 'Boreholes' },
  { id: 'samples', label: 'Sample Register' },
  { id: 'lab', label: 'Laboratory Tests' },
  { id: 'analysis', label: 'Engineering Analysis' },
  { id: 'qa', label: 'Quality Assurance' },
  { id: 'documents', label: 'Documents' },
  { id: 'reports', label: 'Reports' },
  { id: 'activity', label: 'Activity History' }
]

function PhaseNotice({ title, phase, desc }: { title: string; phase: number; desc: string }) {
  return (
    <div className="card flex max-w-xl flex-col items-start gap-3 p-6">
      <Hammer className="h-6 w-6 text-slate-400" />
      <StatusBadge tone="amber">Scheduled for Phase {phase}</StatusBadge>
      <div className="text-base font-semibold text-slate-900">{title}</div>
      <p className="text-sm text-slate-600">{desc}</p>
      <p className="text-xs text-slate-500">This workspace section is not implemented yet. Heartland does not display placeholder or sample engineering data.</p>
    </div>
  )
}

function OverviewTab({ p }: { p: ProjectDetail }) {
  return (
    <div className="grid grid-cols-3 gap-5">
      <div className="col-span-2 space-y-5">
        <div className="card p-5">
          <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-slate-500">Project details</h2>
          <dl className="grid grid-cols-2 gap-x-6 gap-y-3 text-sm">
            <div>
              <dt className="text-xs text-slate-400">Client</dt>
              <dd className="font-medium text-slate-900">{p.clientName}</dd>
            </div>
            <div>
              <dt className="text-xs text-slate-400">Project type</dt>
              <dd className="font-medium text-slate-900">{p.projectType}</dd>
            </div>
            <div>
              <dt className="text-xs text-slate-400">Location</dt>
              <dd className="text-slate-800">{p.location}</dd>
            </div>
            <div>
              <dt className="text-xs text-slate-400">Dates</dt>
              <dd className="text-slate-800">
                {p.startDate ?? '—'} → {p.completionDate ?? '—'}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-slate-400">Consulting engineer</dt>
              <dd className="text-slate-800">{p.consultingEngineerName ?? '—'}</dd>
            </div>
            <div>
              <dt className="text-xs text-slate-400">Project manager</dt>
              <dd className="text-slate-800">{p.projectManagerName ?? '—'}</dd>
            </div>
          </dl>
          {p.description && (
            <div className="mt-4 border-t border-slate-100 pt-3">
              <div className="text-xs text-slate-400">Description</div>
              <p className="mt-1 whitespace-pre-wrap text-sm text-slate-700">{p.description}</p>
            </div>
          )}
        </div>

        <div className="card p-5">
          <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-slate-500">Assigned team</h2>
          {p.assignments.length === 0 ? (
            <p className="text-sm text-slate-500">No team members explicitly assigned.</p>
          ) : (
            <ul className="divide-y divide-slate-100 text-sm">
              {p.assignments.map((a) => (
                <li key={a.userId} className="flex items-center justify-between py-2">
                  <span className="font-medium text-slate-900">{a.fullName}</span>
                  <StatusBadge tone={a.role === 'ENGINEER' ? 'blue' : 'slate'}>
                    {a.role === 'ENGINEER' ? 'Engineer' : 'Technician'}
                  </StatusBadge>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      <div className="space-y-5">
        <div className="card p-5">
          <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-slate-500">Register summary</h2>
          <dl className="grid grid-cols-2 gap-3 text-sm">
            <div className="rounded-md bg-slate-50 p-3">
              <dt className="text-xs text-slate-500">Locations</dt>
              <dd className="text-lg font-semibold text-slate-900">{p.counts.locations}</dd>
            </div>
            <div className="rounded-md bg-slate-50 p-3">
              <dt className="text-xs text-slate-500">Boreholes</dt>
              <dd className="text-lg font-semibold text-slate-900">{p.counts.boreholes}</dd>
            </div>
            <div className="rounded-md bg-slate-50 p-3">
              <dt className="text-xs text-slate-500">Samples</dt>
              <dd className="text-lg font-semibold text-slate-900">{p.counts.samples}</dd>
            </div>
            <div className="rounded-md bg-slate-50 p-3">
              <dt className="text-xs text-slate-500">Documents</dt>
              <dd className="text-lg font-semibold text-slate-900">{p.counts.attachments}</dd>
            </div>
          </dl>
        </div>

        <div className="card p-5">
          <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-slate-500">Sample testing progress</h2>
          <div className="mb-2 flex justify-between text-xs text-slate-600">
            <span>Tested / active samples</span>
            <span className="font-medium">{p.progressPct}%</span>
          </div>
          <ProgressBar pct={p.progressPct} />
          <ul className="mt-4 space-y-1.5 text-sm">
            {SAMPLE_STATUSES.map((s) => (
              <li key={s} className="flex items-center justify-between text-slate-600">
                <span>{SAMPLE_STATUS_LABELS[s]}</span>
                <span className="font-medium text-slate-900">{p.sampleStatus[s]}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  )
}

export function ProjectWorkspacePage() {
  const { id } = useParams()
  const projectId = Number(id)
  const { can } = useAuth()
  const toast = useToast()
  const [tab, setTab] = useState<TabId>('overview')
  const [editing, setEditing] = useState(false)
  const [archiving, setArchiving] = useState(false)

  const { data: project, error, reload } = useAsync(
    () => call<ProjectDetail>('projects:get', { id: projectId }),
    [projectId]
  )

  if (error) {
    return (
      <div className="space-y-4">
        <Link to="/projects" className="btn-secondary btn-sm inline-flex">
          <ArrowLeft className="h-4 w-4" /> Back to projects
        </Link>
        <Alert>{error}</Alert>
      </div>
    )
  }
  if (!project) return <Spinner />

  const isArchived = project.status === 'ARCHIVED'
  const canEdit = can('projects.edit')
  const activeTabDef = TABS.find((t) => t.id === tab)!

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <Link to="/projects" className="mb-1 inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-slate-800">
            <ArrowLeft className="h-3.5 w-3.5" /> Projects
          </Link>
          <div className="flex items-center gap-3">
            <span className="rounded bg-brand-50 px-2 py-0.5 font-mono text-xs font-semibold text-brand-700">
              {project.reference}
            </span>
            <h1 className="text-xl font-semibold text-slate-900">{project.name}</h1>
            <ProjectStatusBadge status={project.status} />
          </div>
          <p className="mt-0.5 text-sm text-slate-500">
            {project.clientName} · {project.location}
          </p>
        </div>

        {canEdit && (
          <div className="flex gap-2">
            {!isArchived && (
              <button className="btn-secondary" onClick={() => setEditing(true)}>
                <Pencil className="h-4 w-4" /> Edit project
              </button>
            )}
            <button className="btn-secondary" onClick={() => setArchiving(true)}>
              {isArchived ? <RotateCcw className="h-4 w-4" /> : <Archive className="h-4 w-4" />}
              {isArchived ? 'Restore project' : 'Archive project'}
            </button>
          </div>
        )}
      </div>

      {isArchived && (
        <Alert kind="warning">
          This project is archived and read-only. Restore it before adding or editing locations, boreholes, samples or documents.
        </Alert>
      )}

      <div className="flex gap-1 overflow-x-auto border-b border-slate-200">
        {TABS.map((t) => {
          const badgeCount =
            t.id === 'site'
              ? project.counts.locations
              : t.id === 'boreholes'
                ? project.counts.boreholes
                : t.id === 'samples'
                  ? project.counts.samples
                  : t.id === 'documents'
                    ? project.counts.attachments
                    : null
          return (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              className={clsx(
                '-mb-px flex items-center gap-1.5 whitespace-nowrap border-b-2 px-3 py-2 text-sm font-medium transition-colors',
                tab === t.id
                  ? 'border-brand-600 text-brand-700'
                  : 'border-transparent text-slate-500 hover:text-slate-800'
              )}
            >
              <span>{t.label}</span>
              {badgeCount !== null && (
                <span className="rounded-full bg-slate-100 px-1.5 py-0.5 text-[11px] text-slate-600">{badgeCount}</span>
              )}
            </button>
          )
        })}
      </div>

      {tab === 'overview' && <OverviewTab p={project} />}
      {tab === 'site' && <LocationsTab projectId={project.id} readOnly={isArchived} onChanged={reload} />}
      {tab === 'field' && <FieldTestsTab projectId={project.id} readOnly={isArchived} onChanged={reload} />}
      {tab === 'boreholes' && <BoreholesTab projectId={project.id} readOnly={isArchived} onChanged={reload} />}
      {tab === 'samples' && <SamplesTab projectId={project.id} readOnly={isArchived} onChanged={reload} />}
      {tab === 'lab' && <LabTestsTab projectId={project.id} readOnly={isArchived} onChanged={reload} />}
      {tab === 'analysis' && <AnalysisTab projectId={project.id} readOnly={isArchived} />}
      {tab === 'qa' && <QaTab projectId={project.id} />}
      {tab === 'documents' && <DocumentsTab projectId={project.id} readOnly={isArchived} onChanged={reload} />}
      {tab === 'reports' && <ReportsTab projectId={project.id} readOnly={isArchived} />}
      {tab === 'activity' && <ActivityTab projectId={project.id} />}
      {activeTabDef.phase && (
        <PhaseNotice title={activeTabDef.label} phase={activeTabDef.phase} desc={activeTabDef.desc ?? ''} />
      )}

      {editing && (
        <ProjectFormModal
          project={project}
          onClose={() => setEditing(false)}
          onSaved={() => {
            setEditing(false)
            reload()
          }}
        />
      )}

      {archiving && (
        <ConfirmDialog
          title={isArchived ? 'Restore project' : 'Archive project'}
          danger={!isArchived}
          requireReason
          confirmLabel={isArchived ? 'Restore' : 'Archive'}
          message={
            isArchived
              ? `Restore "${project.reference} — ${project.name}" to its previous status?`
              : `Archive "${project.reference} — ${project.name}"? Archived projects become read-only and are hidden from the default project list.`
          }
          onCancel={() => setArchiving(false)}
          onConfirm={async (reason) => {
            await call('projects:setArchived', { id: project.id, archived: !isArchived, reason })
            toast('success', isArchived ? 'Project restored' : 'Project archived')
            setArchiving(false)
            reload()
          }}
        />
      )}
    </div>
  )
}
