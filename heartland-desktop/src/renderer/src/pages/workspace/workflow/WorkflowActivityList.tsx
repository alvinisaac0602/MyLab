import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import clsx from 'clsx'
import {
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  Eye,
  FlaskConical,
  Lock,
  Pencil,
  Play,
  Plus,
  RotateCcw,
  Search,
  Send,
  Trash2,
  XCircle
} from 'lucide-react'
import {
  ACTIVITY_CATEGORY_LABELS,
  ACTIVITY_STATUS_LABELS,
  type ActivityPriority,
  type ActivityStatus,
  type ProjectActivityRecord,
  type ProjectWorkflowDashboard
} from '@shared/workflow'
import { call } from '../../../api'
import { useAuth } from '../../../auth'
import { ConfirmDialog, StatusBadge, useToast } from '../../../components/ui'

export type WorkflowFilter =
  | 'ALL'
  | 'FIELD'
  | 'LAB'
  | 'PENDING'
  | 'IN_PROGRESS'
  | 'AWAITING_APPROVAL'
  | 'COMPLETED'

const FILTER_OPTIONS: { id: WorkflowFilter; label: string }[] = [
  { id: 'ALL', label: 'All activities' },
  { id: 'FIELD', label: 'Field tests' },
  { id: 'LAB', label: 'Laboratory tests' },
  { id: 'PENDING', label: 'Pending' },
  { id: 'IN_PROGRESS', label: 'In-progress' },
  { id: 'AWAITING_APPROVAL', label: 'Awaiting approval' },
  { id: 'COMPLETED', label: 'Completed' }
]

const STATUS_TONE: Record<ActivityStatus, 'slate' | 'blue' | 'amber' | 'green' | 'red'> = {
  NOT_STARTED: 'slate',
  ASSIGNED: 'blue',
  IN_PROGRESS: 'amber',
  SUBMITTED: 'amber',
  UNDER_REVIEW: 'blue',
  APPROVED: 'green',
  REJECTED: 'red'
}

const PRIORITY_TONE: Record<ActivityPriority, 'slate' | 'blue' | 'amber' | 'red'> = {
  LOW: 'slate',
  MEDIUM: 'blue',
  HIGH: 'amber',
  CRITICAL: 'red'
}

export function WorkflowActivityList({
  workflow,
  selectedStageNumber,
  readOnly,
  onWorkflowUpdated,
  onAddActivity,
  onEditActivity,
  onInspectActivity,
  onLaunchFieldTest,
  onLaunchLabTest
}: {
  workflow: ProjectWorkflowDashboard
  selectedStageNumber: number | null
  readOnly: boolean
  onWorkflowUpdated: (wf: ProjectWorkflowDashboard) => void
  onAddActivity: (stageId?: number) => void
  onEditActivity: (act: ProjectActivityRecord) => void
  onInspectActivity: (act: ProjectActivityRecord) => void
  onLaunchFieldTest?: (act: ProjectActivityRecord) => void
  onLaunchLabTest?: (act: ProjectActivityRecord) => void
}) {
  const { can } = useAuth()
  const toast = useToast()
  const [filter, setFilter] = useState<WorkflowFilter>('ALL')
  const [search, setSearch] = useState('')
  const [rejectTarget, setRejectTarget] = useState<ProjectActivityRecord | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<ProjectActivityRecord | null>(null)
  const [reopenTarget, setReopenTarget] = useState<ProjectActivityRecord | null>(null)
  const [busyId, setBusyId] = useState<number | null>(null)

  const canManage = can('workflow.manage') && !readOnly
  const canExecute =
    (can('measurements.enter') || can('samples.register') || can('locations.register') || can('workflow.manage')) &&
    !readOnly
  const canSubmit = (can('results.submit') || canExecute) && !readOnly
  const canReview = can('results.review') && !readOnly
  const canApprove = can('results.approve') && !readOnly
  const canReject = (can('results.approve') || can('results.requestCorrection')) && !readOnly

  const baseActivities = useMemo(() => {
    if (selectedStageNumber === null) return workflow.stages.flatMap((s) => s.activities)
    return workflow.stages.find((s) => s.stageNumber === selectedStageNumber)?.activities ?? []
  }, [workflow, selectedStageNumber])

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    return baseActivities.filter((a) => {
      if (filter === 'FIELD' && a.category !== 'FIELD') return false
      if (filter === 'LAB' && a.category !== 'LABORATORY') return false
      if (filter === 'PENDING' && a.status !== 'NOT_STARTED' && a.status !== 'ASSIGNED') return false
      if (filter === 'IN_PROGRESS' && a.status !== 'IN_PROGRESS' && a.status !== 'REJECTED') return false
      if (filter === 'AWAITING_APPROVAL' && a.status !== 'SUBMITTED' && a.status !== 'UNDER_REVIEW') return false
      if (filter === 'COMPLETED' && a.status !== 'APPROVED') return false
      if (!q) return true
      return (
        a.activityCode.toLowerCase().includes(q) ||
        a.name.toLowerCase().includes(q) ||
        a.description.toLowerCase().includes(q) ||
        (a.sampleReference ?? '').toLowerCase().includes(q) ||
        (a.assignedTechnicianName ?? '').toLowerCase().includes(q)
      )
    })
  }, [baseActivities, filter, search])

  const transition = async (
    act: ProjectActivityRecord,
    toStatus: ActivityStatus,
    extra: { comments?: string; rejectionReason?: string } = {}
  ) => {
    setBusyId(act.id)
    try {
      const wf = await call<ProjectWorkflowDashboard>('workflow:activity:transition', {
        id: act.id,
        toStatus,
        ...extra
      })
      toast('success', `${act.activityCode} updated to ${ACTIVITY_STATUS_LABELS[toStatus]}`)
      onWorkflowUpdated(wf)
    } catch (e) {
      toast('error', (e as Error).message)
    } finally {
      setBusyId(null)
    }
  }

  const moveInStage = async (act: ProjectActivityRecord, dir: -1 | 1) => {
    const stage = workflow.stages.find((s) => s.id === act.stageId)
    if (!stage) return
    const ids = stage.activities.map((a) => a.id)
    const idx = ids.indexOf(act.id)
    const targetIdx = idx + dir
    if (idx < 0 || targetIdx < 0 || targetIdx >= ids.length) return
    const copy = [...ids]
    const [removed] = copy.splice(idx, 1)
    copy.splice(targetIdx, 0, removed)
    setBusyId(act.id)
    try {
      const wf = await call<ProjectWorkflowDashboard>('workflow:activity:reorder', {
        stageId: stage.id,
        orderedActivityIds: copy
      })
      onWorkflowUpdated(wf)
    } catch (e) {
      toast('error', (e as Error).message)
    } finally {
      setBusyId(null)
    }
  }

  const activeStageObj = selectedStageNumber
    ? workflow.stages.find((s) => s.stageNumber === selectedStageNumber)
    : undefined

  return (
    <div className="space-y-3">
      <div className="card flex flex-wrap items-center justify-between gap-3 p-3">
        <div className="flex flex-wrap gap-1.5">
          {FILTER_OPTIONS.map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setFilter(opt.id)}
              className={clsx(
                'rounded-md px-2.5 py-1 text-xs font-medium transition-colors',
                filter === opt.id
                  ? 'bg-brand-600 text-white'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              )}
            >
              {opt.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-400" />
            <input
              className="input h-8 w-52 pl-8 text-xs"
              placeholder="Filter activities or sample…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          {canManage && (
            <button
              type="button"
              className="btn-primary btn-sm"
              onClick={() => onAddActivity(activeStageObj?.id)}
            >
              <Plus className="h-3.5 w-3.5" /> Add Activity
            </button>
          )}
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="card p-6 text-center text-sm text-slate-500">
          No activities match the current stage or filter.
        </div>
      ) : (
        <div className="space-y-2.5">
          {filtered.map((act) => {
            const busy = busyId === act.id
            const canMoveUp =
              canManage &&
              selectedStageNumber !== null &&
              filtered[0]?.id !== act.id &&
              filter === 'ALL' &&
              !search
            const canMoveDown =
              canManage &&
              selectedStageNumber !== null &&
              filtered[filtered.length - 1]?.id !== act.id &&
              filter === 'ALL' &&
              !search

            return (
              <div
                key={act.id}
                className={clsx(
                  'card p-3.5 transition-colors',
                  act.status === 'REJECTED' && 'border-red-300 bg-red-50/30',
                  act.isBlocked && 'bg-slate-50/80'
                )}
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs font-semibold text-brand-700">{act.activityCode}</span>
                      <button
                        type="button"
                        onClick={() => onInspectActivity(act)}
                        className="text-left text-sm font-semibold text-slate-900 hover:text-brand-700 hover:underline"
                      >
                        {act.name}
                      </button>
                      <StatusBadge tone={STATUS_TONE[act.status]}>{ACTIVITY_STATUS_LABELS[act.status]}</StatusBadge>
                      <StatusBadge tone="slate">{ACTIVITY_CATEGORY_LABELS[act.category]}</StatusBadge>
                      <StatusBadge tone={PRIORITY_TONE[act.priority]}>{act.priority}</StatusBadge>
                      {act.isBlocked && (
                        <span
                          className="inline-flex items-center gap-1 rounded bg-amber-100 px-2 py-0.5 text-[11px] font-medium text-amber-800"
                          title={act.blockingReasons.join(' | ')}
                        >
                          <Lock className="h-3 w-3" /> Waiting prerequisite
                        </span>
                      )}
                    </div>

                    {act.description && <p className="text-xs text-slate-600">{act.description}</p>}

                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500">
                      <span>Stage {act.stageNumber}</span>
                      {act.standardLabel && (
                        <span>
                          Std: <span className="font-mono text-slate-700">{act.standardLabel}</span>
                        </span>
                      )}
                      <span>
                        Technician:{' '}
                        <span className="font-medium text-slate-700">{act.assignedTechnicianName ?? 'Unassigned'}</span>
                      </span>
                      <span>
                        Engineer:{' '}
                        <span className="font-medium text-slate-700">{act.responsibleEngineerName ?? 'Unassigned'}</span>
                      </span>
                      {act.sampleReference && (
                        <span>
                          Sample: <span className="font-mono font-medium text-slate-800">{act.sampleReference}</span>
                        </span>
                      )}
                      {act.dueDate && <span>Due: {act.dueDate}</span>}
                    </div>

                    {act.isBlocked && act.blockingReasons.length > 0 && (
                      <div className="text-[11px] text-amber-700">Prerequisite: {act.blockingReasons[0]}</div>
                    )}

                    {act.rejectionReason && (
                      <div className="mt-1 rounded border border-red-200 bg-red-50 px-2.5 py-1 text-xs text-red-800">
                        <span className="font-semibold">Correction required:</span> {act.rejectionReason}
                      </div>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    {act.fieldTestId && (
                      <Link to={`/field/${act.fieldTestId}`} className="btn-secondary btn-sm">
                        Open {act.fieldTestReference}
                      </Link>
                    )}
                    {!act.fieldTestId && act.category === 'FIELD' && canExecute && !act.isBlocked && onLaunchFieldTest && (
                      <button
                        type="button"
                        className="btn-secondary btn-sm"
                        onClick={() => onLaunchFieldTest(act)}
                      >
                        <Plus className="h-3.5 w-3.5" /> Record Field Test
                      </button>
                    )}

                    {act.labTestId && (
                      <Link to={`/laboratory/${act.labTestId}`} className="btn-secondary btn-sm">
                        Open {act.labTestReference}
                      </Link>
                    )}
                    {!act.labTestId &&
                      act.category === 'LABORATORY' &&
                      canExecute &&
                      !act.isBlocked &&
                      onLaunchLabTest && (
                        <button
                          type="button"
                          className="btn-secondary btn-sm"
                          onClick={() => onLaunchLabTest(act)}
                        >
                          <FlaskConical className="h-3.5 w-3.5" /> Create Lab Test
                        </button>
                      )}

                    {(act.status === 'NOT_STARTED' || act.status === 'ASSIGNED') && canExecute && !act.isBlocked && (
                      <button
                        type="button"
                        disabled={busy}
                        className="btn-primary btn-sm"
                        onClick={() => void transition(act, 'IN_PROGRESS')}
                      >
                        <Play className="h-3.5 w-3.5" /> Start
                      </button>
                    )}

                    {(act.status === 'IN_PROGRESS' || act.status === 'REJECTED') && canSubmit && !act.isBlocked && (
                      <button
                        type="button"
                        disabled={busy}
                        className="btn-primary btn-sm"
                        onClick={() => void transition(act, 'SUBMITTED')}
                      >
                        <Send className="h-3.5 w-3.5" /> Submit
                      </button>
                    )}

                    {act.status === 'SUBMITTED' && canReview && (
                      <button
                        type="button"
                        disabled={busy}
                        className="btn-secondary btn-sm"
                        onClick={() => void transition(act, 'UNDER_REVIEW')}
                      >
                        Review
                      </button>
                    )}

                    {(act.status === 'SUBMITTED' || act.status === 'UNDER_REVIEW') && canApprove && (
                      <button
                        type="button"
                        disabled={busy}
                        className="btn-primary btn-sm"
                        onClick={() => void transition(act, 'APPROVED', { comments: 'Approved via workflow' })}
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" /> Approve
                      </button>
                    )}

                    {(act.status === 'SUBMITTED' || act.status === 'UNDER_REVIEW') && canReject && (
                      <button
                        type="button"
                        disabled={busy}
                        className="btn-secondary btn-sm text-red-700 hover:bg-red-50"
                        onClick={() => setRejectTarget(act)}
                      >
                        <XCircle className="h-3.5 w-3.5" /> Return
                      </button>
                    )}

                    {act.status === 'APPROVED' && (canManage || canApprove) && (
                      <button
                        type="button"
                        disabled={busy}
                        className="btn-secondary btn-sm"
                        title="Reopen activity for correction"
                        onClick={() => setReopenTarget(act)}
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                      </button>
                    )}

                    <button
                      type="button"
                      className="btn-secondary btn-sm"
                      title="Inspect activity details & history"
                      onClick={() => onInspectActivity(act)}
                    >
                      <Eye className="h-3.5 w-3.5" />
                    </button>

                    {canManage && (
                      <>
                        {canMoveUp && (
                          <button
                            type="button"
                            className="btn-secondary btn-sm"
                            title="Move up"
                            onClick={() => void moveInStage(act, -1)}
                          >
                            <ArrowUp className="h-3.5 w-3.5" />
                          </button>
                        )}
                        {canMoveDown && (
                          <button
                            type="button"
                            className="btn-secondary btn-sm"
                            title="Move down"
                            onClick={() => void moveInStage(act, 1)}
                          >
                            <ArrowDown className="h-3.5 w-3.5" />
                          </button>
                        )}
                        <button
                          type="button"
                          className="btn-secondary btn-sm"
                          title="Edit activity"
                          onClick={() => onEditActivity(act)}
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        {act.status !== 'APPROVED' && (
                          <button
                            type="button"
                            className="btn-secondary btn-sm text-red-600 hover:bg-red-50"
                            title="Remove activity"
                            onClick={() => setDeleteTarget(act)}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </>
                    )}
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      )}

      {rejectTarget && (
        <ConfirmDialog
          title={`Return Activity — ${rejectTarget.activityCode}`}
          danger
          requireReason
          confirmLabel="Return to Technician"
          message={`Return "${rejectTarget.name}" for correction. Enter the rejection reason so the technician knows what to fix.`}
          onCancel={() => setRejectTarget(null)}
          onConfirm={async (reason) => {
            await transition(rejectTarget, 'REJECTED', { rejectionReason: reason })
            setRejectTarget(null)
          }}
        />
      )}

      {reopenTarget && (
        <ConfirmDialog
          title={`Reopen Approved Activity — ${reopenTarget.activityCode}`}
          requireReason
          confirmLabel="Reopen Activity"
          message={`Reopen "${reopenTarget.name}" to In Progress?`}
          onCancel={() => setReopenTarget(null)}
          onConfirm={async (reason) => {
            await transition(reopenTarget, 'IN_PROGRESS', { comments: reason })
            setReopenTarget(null)
          }}
        />
      )}

      {deleteTarget && (
        <ConfirmDialog
          title={`Remove Activity — ${deleteTarget.activityCode}`}
          danger
          requireReason
          confirmLabel="Remove Activity"
          message={`Remove "${deleteTarget.name}" from the project workflow? Historical audit logs remain preserved.`}
          onCancel={() => setDeleteTarget(null)}
          onConfirm={async (reason) => {
            const wf = await call<ProjectWorkflowDashboard>('workflow:activity:delete', {
              id: deleteTarget.id,
              reason
            })
            toast('success', `Removed ${deleteTarget.activityCode}`)
            setDeleteTarget(null)
            onWorkflowUpdated(wf)
          }}
        />
      )}
    </div>
  )
}
