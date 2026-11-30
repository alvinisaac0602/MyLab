import { Link } from 'react-router-dom'
import { Calendar, MapPin, User } from 'lucide-react'
import type { ProjectSummary } from '@shared/types'
import { PROJECT_STATUS_LABELS, SAMPLE_STATUS_LABELS, type ProjectStatus, type SampleStatus } from '@shared/projects'
import { StatusBadge } from './ui'

const PROJECT_TONE: Record<ProjectStatus, 'blue' | 'green' | 'amber' | 'slate' | 'red'> = {
  PLANNED: 'blue',
  ACTIVE: 'green',
  ON_HOLD: 'amber',
  COMPLETED: 'slate',
  ARCHIVED: 'slate'
}
export const ProjectStatusBadge = ({ status }: { status: ProjectStatus }) => (
  <StatusBadge tone={PROJECT_TONE[status]}>{PROJECT_STATUS_LABELS[status]}</StatusBadge>
)

const SAMPLE_TONE: Record<SampleStatus, 'blue' | 'amber' | 'green' | 'slate'> = {
  REGISTERED: 'blue',
  IN_TESTING: 'amber',
  TESTED: 'green',
  DISPOSED: 'slate'
}
export const SampleStatusBadge = ({ status }: { status: SampleStatus }) => (
  <StatusBadge tone={SAMPLE_TONE[status]}>{SAMPLE_STATUS_LABELS[status]}</StatusBadge>
)

export function ProgressBar({ pct }: { pct: number }) {
  return (
    <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
      <div className="h-full rounded-full bg-brand-500" style={{ width: `${pct}%` }} />
    </div>
  )
}

export function ProjectCard({ p }: { p: ProjectSummary }) {
  return (
    <Link to={`/projects/${p.id}`} className="card block p-4 transition-shadow hover:shadow-md">
      <div className="mb-2 flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="font-mono text-xs text-brand-700">{p.reference}</div>
          <div className="truncate font-semibold text-slate-900">{p.name}</div>
        </div>
        <ProjectStatusBadge status={p.status} />
      </div>
      <div className="space-y-1 text-xs text-slate-500">
        <div className="flex items-center gap-1.5"><User className="h-3.5 w-3.5" /> {p.clientName}</div>
        <div className="flex items-center gap-1.5"><MapPin className="h-3.5 w-3.5" /> <span className="truncate">{p.location}</span></div>
        <div className="flex items-center gap-1.5"><Calendar className="h-3.5 w-3.5" /> {p.startDate ?? 'No start date'}</div>
      </div>
      <div className="mt-3 space-y-1.5">
        <div>
          <div className="mb-1 flex justify-between text-xs text-slate-500">
            <span>Workflow completion</span>
            <span>{p.workflowProgressPct ?? p.progressPct}%</span>
          </div>
          <ProgressBar pct={p.workflowProgressPct ?? p.progressPct} />
        </div>
        <div className="flex justify-between text-[11px] text-slate-400">
          <span>Samples tested</span>
          <span>
            {p.samplesTested}/{p.sampleCount}
          </span>
        </div>
      </div>
    </Link>
  )
}
