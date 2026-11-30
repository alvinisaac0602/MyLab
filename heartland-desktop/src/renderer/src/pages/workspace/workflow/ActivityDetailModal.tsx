import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Link2, Loader2, Paperclip, Plus, Trash2 } from 'lucide-react'
import type { AttachmentRecord } from '@shared/types'
import {
  ACTIVITY_CATEGORY_LABELS,
  ACTIVITY_STATUS_LABELS,
  DEPENDENCY_TYPES,
  type DependencyType,
  type ProjectActivityRecord,
  type ProjectWorkflowDashboard
} from '@shared/workflow'
import { call } from '../../../api'
import { useAuth } from '../../../auth'
import { useAsync } from '../../../hooks'
import { Field, Modal, StatusBadge, fmtDate, useToast } from '../../../components/ui'

export function ActivityDetailModal({
  activity,
  allActivities,
  readOnly,
  onClose,
  onUpdated
}: {
  activity: ProjectActivityRecord
  allActivities: ProjectActivityRecord[]
  readOnly: boolean
  onClose: () => void
  onUpdated: (wf: ProjectWorkflowDashboard) => void
}) {
  const { can } = useAuth()
  const toast = useToast()
  const canManage = can('workflow.manage') && !readOnly
  const canAttach = can('attachments.upload') && !readOnly
  const canEditNotes = (can('measurements.enter') || can('workflow.manage') || can('results.review')) && !readOnly

  const { data: projectAttachments } = useAsync(
    () => call<AttachmentRecord[]>('attachments:list', { projectId: activity.projectId }),
    [activity.projectId]
  )

  const [observations, setObservations] = useState(activity.observations)
  const [resultsSummary, setResultsSummary] = useState(activity.resultsSummary)
  const [depTarget, setDepTarget] = useState('')
  const [depType, setDepType] = useState<DependencyType>('FINISH_TO_START')
  const [attachId, setAttachId] = useState('')
  const [busy, setBusy] = useState(false)

  const eligibleUpstreams = allActivities.filter(
    (a) => a.id !== activity.id && !activity.dependencies.some((d) => d.dependsOnActivityId === a.id)
  )
  const unlinkedAttachments = (projectAttachments ?? []).filter(
    (att) => !activity.attachments.some((linked) => linked.attachmentId === att.id)
  )

  const saveNotes = async () => {
    setBusy(true)
    try {
      const wf = await call<ProjectWorkflowDashboard>('workflow:activity:transition', {
        id: activity.id,
        toStatus: activity.status,
        observations,
        resultsSummary
      })
      toast('success', 'Observations & results updated')
      onUpdated(wf)
    } catch (e) {
      toast('error', (e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const addDep = async () => {
    if (!depTarget) return
    setBusy(true)
    try {
      const wf = await call<ProjectWorkflowDashboard>('workflow:dependency:add', {
        activityId: activity.id,
        dependsOnActivityId: Number(depTarget),
        dependencyType: depType
      })
      toast('success', 'Dependency added')
      setDepTarget('')
      onUpdated(wf)
    } catch (e) {
      toast('error', (e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const removeDep = async (depId: number) => {
    setBusy(true)
    try {
      const wf = await call<ProjectWorkflowDashboard>('workflow:dependency:remove', { id: depId })
      toast('success', 'Dependency removed')
      onUpdated(wf)
    } catch (e) {
      toast('error', (e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const linkAttachment = async () => {
    if (!attachId) return
    setBusy(true)
    try {
      const wf = await call<ProjectWorkflowDashboard>('workflow:activity:attach', {
        activityId: activity.id,
        attachmentId: Number(attachId)
      })
      toast('success', 'Attachment linked to activity')
      setAttachId('')
      onUpdated(wf)
    } catch (e) {
      toast('error', (e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal
      wide
      title={`${activity.activityCode} — ${activity.name}`}
      onClose={onClose}
      footer={
        <button className="btn-secondary" onClick={onClose}>
          Close
        </button>
      }
    >
      <div className="space-y-5">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <StatusBadge tone="blue">{ACTIVITY_CATEGORY_LABELS[activity.category]}</StatusBadge>
          <StatusBadge tone={activity.status === 'APPROVED' ? 'green' : activity.status === 'REJECTED' ? 'red' : 'slate'}>
            {ACTIVITY_STATUS_LABELS[activity.status]}
          </StatusBadge>
          {activity.standardLabel && (
            <span className="rounded bg-slate-100 px-2 py-0.5 font-mono text-slate-700">{activity.standardLabel}</span>
          )}
          {activity.fieldTestId && (
            <Link to={`/field/${activity.fieldTestId}`} className="font-mono text-brand-700 hover:underline">
              Field: {activity.fieldTestReference}
            </Link>
          )}
          {activity.labTestId && (
            <Link to={`/laboratory/${activity.labTestId}`} className="font-mono text-brand-700 hover:underline">
              Lab Test: {activity.labTestReference}
            </Link>
          )}
          {activity.sampleReference && (
            <span className="font-mono text-slate-600">Sample: {activity.sampleReference}</span>
          )}
        </div>

        {activity.description && <p className="text-sm text-slate-600">{activity.description}</p>}

        {activity.rejectionReason && (
          <div className="rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-800">
            <span className="font-semibold">Returned for Correction:</span> {activity.rejectionReason}
          </div>
        )}

        <div className="grid grid-cols-2 gap-3 rounded-md border border-slate-200 bg-slate-50/70 p-3 text-xs">
          <div>
            <span className="text-slate-400">Assigned Technician: </span>
            <span className="font-medium text-slate-800">{activity.assignedTechnicianName ?? '—'}</span>
          </div>
          <div>
            <span className="text-slate-400">Responsible Engineer: </span>
            <span className="font-medium text-slate-800">{activity.responsibleEngineerName ?? '—'}</span>
          </div>
          <div>
            <span className="text-slate-400">Start Date: </span>
            <span className="font-medium text-slate-800">{activity.startDate ?? '—'}</span>
          </div>
          <div>
            <span className="text-slate-400">Due Date: </span>
            <span className="font-medium text-slate-800">{activity.dueDate ?? '—'}</span>
          </div>
        </div>

        <div className="space-y-2">
          <Field label="Observations & Field/Lab Notes">
            <textarea
              className="input"
              rows={2}
              disabled={!canEditNotes}
              value={observations}
              onChange={(e) => setObservations(e.target.value)}
            />
          </Field>
          <Field label="Results Summary">
            <textarea
              className="input"
              rows={2}
              disabled={!canEditNotes}
              value={resultsSummary}
              onChange={(e) => setResultsSummary(e.target.value)}
            />
          </Field>
          {canEditNotes && (
            <div className="flex justify-end">
              <button className="btn-secondary btn-sm" disabled={busy} onClick={() => void saveNotes()}>
                {busy && <Loader2 className="h-3.5 w-3.5 animate-spin" />} Save Notes
              </button>
            </div>
          )}
        </div>

        <div>
          <h3 className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">
            <Link2 className="h-3.5 w-3.5" /> Task Dependencies ({activity.dependencies.length})
          </h3>
          {activity.dependencies.length === 0 ? (
            <p className="text-xs text-slate-500">No upstream prerequisites; this activity can run independently.</p>
          ) : (
            <ul className="divide-y divide-slate-100 rounded border border-slate-200 text-xs">
              {activity.dependencies.map((d) => (
                <li key={d.id} className="flex items-center justify-between px-3 py-2">
                  <div>
                    <span className="font-mono font-semibold text-brand-700">{d.dependsOnCode}</span>{' '}
                    <span className="text-slate-800">{d.dependsOnName}</span>{' '}
                    <StatusBadge tone={d.satisfied ? 'green' : 'amber'}>
                      {d.satisfied ? 'Satisfied' : ACTIVITY_STATUS_LABELS[d.dependsOnStatus]}
                    </StatusBadge>
                  </div>
                  {canManage && (
                    <button
                      className="text-slate-400 hover:text-red-600"
                      title="Remove dependency"
                      onClick={() => void removeDep(d.id)}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
          {canManage && eligibleUpstreams.length > 0 && (
            <div className="mt-2 flex flex-wrap gap-2">
              <select className="input flex-1 text-xs" value={depTarget} onChange={(e) => setDepTarget(e.target.value)}>
                <option value="">Add prerequisite activity…</option>
                {eligibleUpstreams.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.activityCode} — {a.name}
                  </option>
                ))}
              </select>
              <select
                className="input w-44 text-xs"
                value={depType}
                onChange={(e) => setDepType(e.target.value as DependencyType)}
              >
                {DEPENDENCY_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
              <button className="btn-secondary btn-sm" disabled={!depTarget || busy} onClick={() => void addDep()}>
                <Plus className="h-3.5 w-3.5" /> Link
              </button>
            </div>
          )}
        </div>

        <div>
          <h3 className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">
            <Paperclip className="h-3.5 w-3.5" /> Attachments ({activity.attachments.length})
          </h3>
          {activity.attachments.length > 0 && (
            <ul className="mb-2 divide-y divide-slate-100 rounded border border-slate-200 text-xs">
              {activity.attachments.map((att) => (
                <li key={att.attachmentId} className="flex items-center justify-between px-3 py-1.5">
                  <button
                    className="font-medium text-brand-700 hover:underline"
                    onClick={() => void call('attachments:open', { id: att.attachmentId })}
                  >
                    {att.fileName}
                  </button>
                  <span className="text-slate-400">{fmtDate(att.uploadedAt)}</span>
                </li>
              ))}
            </ul>
          )}
          {canAttach && unlinkedAttachments.length > 0 && (
            <div className="flex gap-2">
              <select className="input flex-1 text-xs" value={attachId} onChange={(e) => setAttachId(e.target.value)}>
                <option value="">Link existing project document…</option>
                {unlinkedAttachments.map((att) => (
                  <option key={att.id} value={att.id}>
                    {att.fileName} ({att.entityLabel})
                  </option>
                ))}
              </select>
              <button className="btn-secondary btn-sm" disabled={!attachId || busy} onClick={() => void linkAttachment()}>
                Link File
              </button>
            </div>
          )}
        </div>

        <div>
          <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
            Submission & Approval History ({activity.reviews.length})
          </h3>
          {activity.reviews.length === 0 ? (
            <p className="text-xs text-slate-500">No review actions recorded yet.</p>
          ) : (
            <ul className="divide-y divide-slate-100 rounded border border-slate-200 text-xs">
              {activity.reviews.map((r) => (
                <li key={r.id} className="px-3 py-2">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-slate-800">{r.action}</span>
                    <span className="text-slate-400">
                      {r.actedByName} · {fmtDate(r.actedAt)}
                    </span>
                  </div>
                  {(r.comments || r.rejectionReason) && (
                    <div className="mt-0.5 text-slate-600">{r.rejectionReason || r.comments}</div>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </Modal>
  )
}
