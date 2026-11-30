import { useState } from 'react'
import { Loader2 } from 'lucide-react'
import { FIELD_TEST_LABELS, FIELD_TEST_TYPES } from '@shared/field'
import { IMPLEMENTED_LAB_TESTS, LAB_TEST_LABELS } from '@shared/lab'
import type { AssignableUser, BoreholeRecord, LocationRecord, SampleRecord } from '@shared/types'
import {
  ACTIVITY_CATEGORIES,
  ACTIVITY_CATEGORY_LABELS,
  ACTIVITY_PRIORITIES,
  type ActivityCategory,
  type ActivityPriority,
  type ProjectActivityRecord,
  type ProjectWorkflowDashboard,
  type WorkflowStageSummary
} from '@shared/workflow'
import { call } from '../../../api'
import { numOrNull, strOrNull, toStr, useAsync } from '../../../hooks'
import { Alert, Field, Modal, Spinner, useToast } from '../../../components/ui'

export function ActivityFormModal({
  projectId,
  stages,
  defaultStageId,
  activity,
  onClose,
  onSaved
}: {
  projectId: number
  stages: WorkflowStageSummary[]
  defaultStageId?: number
  activity?: ProjectActivityRecord
  onClose: () => void
  onSaved: (wf: ProjectWorkflowDashboard) => void
}) {
  const toast = useToast()
  const { data: refs } = useAsync(async () => {
    const [users, locations, boreholes, samples] = await Promise.all([
      call<AssignableUser[]>('projects:assignableUsers'),
      call<LocationRecord[]>('locations:list', { projectId }),
      call<BoreholeRecord[]>('boreholes:list', { projectId }),
      call<SampleRecord[]>('samples:list', { projectId })
    ])
    return { users, locations, boreholes, samples }
  }, [projectId])

  const [f, setF] = useState({
    stageId: String(activity?.stageId ?? defaultStageId ?? stages[0]?.id ?? ''),
    name: activity?.name ?? '',
    description: activity?.description ?? '',
    category: (activity?.category ?? 'LABORATORY') as ActivityCategory,
    testTypeCode: activity?.testTypeCode ?? '',
    standardLabel: activity?.standardLabel ?? '',
    assignedTechnicianId: toStr(activity?.assignedTechnicianId),
    responsibleEngineerId: toStr(activity?.responsibleEngineerId),
    locationId: toStr(activity?.locationId),
    boreholeId: toStr(activity?.boreholeId),
    sampleId: toStr(activity?.sampleId),
    startDate: activity?.startDate ?? '',
    dueDate: activity?.dueDate ?? '',
    priority: (activity?.priority ?? 'MEDIUM') as ActivityPriority,
    observations: activity?.observations ?? '',
    resultsSummary: activity?.resultsSummary ?? ''
  })
  const [dependsOnIds, setDependsOnIds] = useState<number[]>([])
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)

  const allActivities = stages.flatMap((s) => s.activities).filter((a) => a.id !== activity?.id)
  const technicians = refs?.users.filter((u) => u.role === 'TECHNICIAN' || u.role === 'ENGINEER') ?? []
  const engineers = refs?.users.filter((u) => u.role === 'ENGINEER' || u.role === 'DIRECTOR') ?? []

  const testOptions: { code: string; label: string }[] =
    f.category === 'FIELD'
      ? FIELD_TEST_TYPES.map((c) => ({ code: c, label: FIELD_TEST_LABELS[c] }))
      : f.category === 'LABORATORY'
        ? IMPLEMENTED_LAB_TESTS.map((c) => ({ code: c, label: LAB_TEST_LABELS[c] }))
        : []

  const toggleDep = (id: number) => {
    setDependsOnIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]))
  }

  const submit = async () => {
    if (!f.name.trim()) {
      setErr('Activity name is required')
      return
    }
    setBusy(true)
    setErr(null)
    try {
      const payload = {
        ...(activity ? { id: activity.id } : { projectId, dependsOnActivityIds: dependsOnIds }),
        stageId: Number(f.stageId),
        name: f.name.trim(),
        description: f.description,
        category: f.category,
        testTypeCode: strOrNull(f.testTypeCode),
        standardLabel: f.standardLabel.trim(),
        assignedTechnicianId: numOrNull(f.assignedTechnicianId),
        responsibleEngineerId: numOrNull(f.responsibleEngineerId),
        locationId: numOrNull(f.locationId),
        boreholeId: numOrNull(f.boreholeId),
        sampleId: numOrNull(f.sampleId),
        startDate: strOrNull(f.startDate),
        dueDate: strOrNull(f.dueDate),
        priority: f.priority,
        observations: f.observations,
        ...(activity ? { resultsSummary: f.resultsSummary } : {})
      }
      const wf = await call<ProjectWorkflowDashboard>(
        activity ? 'workflow:activity:update' : 'workflow:activity:create',
        payload
      )
      toast('success', activity ? 'Activity updated' : 'Workflow activity added')
      onSaved(wf)
    } catch (e) {
      setErr((e as Error).message)
      setBusy(false)
    }
  }

  return (
    <Modal
      wide
      title={activity ? `Edit Activity — ${activity.activityCode}` : 'Add Workflow Activity'}
      onClose={onClose}
      footer={
        <>
          <button className="btn-secondary" onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button className="btn-primary" onClick={submit} disabled={busy || !refs}>
            {busy && <Loader2 className="h-4 w-4 animate-spin" />}
            {activity ? 'Save Changes' : 'Add Activity'}
          </button>
        </>
      }
    >
      {!refs ? (
        <Spinner />
      ) : (
        <div className="space-y-3">
          {err && <Alert>{err}</Alert>}
          <div className="grid grid-cols-3 gap-3">
            <Field label="Workflow Stage">
              <select className="input" value={f.stageId} onChange={(e) => setF({ ...f, stageId: e.target.value })}>
                {stages.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.stageNumber}. {s.title}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Category">
              <select
                className="input"
                value={f.category}
                onChange={(e) => setF({ ...f, category: e.target.value as ActivityCategory, testTypeCode: '' })}
              >
                {ACTIVITY_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {ACTIVITY_CATEGORY_LABELS[c]}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Priority">
              <select
                className="input"
                value={f.priority}
                onChange={(e) => setF({ ...f, priority: e.target.value as ActivityPriority })}
              >
                {ACTIVITY_PRIORITIES.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </Field>
          </div>

          <Field label="Activity Name">
            <input
              className="input"
              value={f.name}
              onChange={(e) => setF({ ...f, name: e.target.value })}
              placeholder="e.g. Heavy Proctor Compaction on Subbase Sample"
            />
          </Field>

          <Field label="Description">
            <textarea
              className="input"
              rows={2}
              value={f.description}
              onChange={(e) => setF({ ...f, description: e.target.value })}
            />
          </Field>

          <div className="grid grid-cols-2 gap-3">
            {testOptions.length > 0 && (
              <Field label="Test Type">
                <select
                  className="input"
                  value={f.testTypeCode}
                  onChange={(e) => setF({ ...f, testTypeCode: e.target.value })}
                >
                  <option value="">— Optional —</option>
                  {testOptions.map((o) => (
                    <option key={o.code} value={o.code}>
                      {o.label}
                    </option>
                  ))}
                </select>
              </Field>
            )}
            <Field label="Applicable Standard & Revision">
              <input
                className="input"
                value={f.standardLabel}
                onChange={(e) => setF({ ...f, standardLabel: e.target.value })}
                placeholder="e.g. BS 1377-4:1990 / ASTM D1883:2021"
              />
            </Field>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <Field label="Assigned Technician">
              <select
                className="input"
                value={f.assignedTechnicianId}
                onChange={(e) => setF({ ...f, assignedTechnicianId: e.target.value })}
              >
                <option value="">— Unassigned —</option>
                {technicians.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.fullName} ({u.role.toLowerCase()})
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Responsible Engineer">
              <select
                className="input"
                value={f.responsibleEngineerId}
                onChange={(e) => setF({ ...f, responsibleEngineerId: e.target.value })}
              >
                <option value="">— Unassigned —</option>
                {engineers.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.fullName} ({u.role.toLowerCase()})
                  </option>
                ))}
              </select>
            </Field>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <Field label="Sample Reference">
              <select className="input" value={f.sampleId} onChange={(e) => setF({ ...f, sampleId: e.target.value })}>
                <option value="">— None —</option>
                {refs.samples.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.reference} ({s.sampleType})
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Site Location">
              <select
                className="input"
                value={f.locationId}
                onChange={(e) => setF({ ...f, locationId: e.target.value })}
              >
                <option value="">— None —</option>
                {refs.locations.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.name}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Borehole">
              <select
                className="input"
                value={f.boreholeId}
                onChange={(e) => setF({ ...f, boreholeId: e.target.value })}
              >
                <option value="">— None —</option>
                {refs.boreholes.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.reference}
                  </option>
                ))}
              </select>
            </Field>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <Field label="Start Date">
              <input
                className="input"
                type="date"
                value={f.startDate}
                onChange={(e) => setF({ ...f, startDate: e.target.value })}
              />
            </Field>
            <Field label="Due Date">
              <input
                className="input"
                type="date"
                value={f.dueDate}
                onChange={(e) => setF({ ...f, dueDate: e.target.value })}
              />
            </Field>
          </div>

          {!activity && allActivities.length > 0 && (
            <div>
              <div className="label mb-1">Prerequisites / Dependencies (Optional)</div>
              <div className="max-h-32 space-y-1 overflow-y-auto rounded border border-slate-200 bg-slate-50 p-2">
                {allActivities.map((a) => (
                  <label key={a.id} className="flex items-center gap-2 text-xs text-slate-700">
                    <input
                      type="checkbox"
                      checked={dependsOnIds.includes(a.id)}
                      onChange={() => toggleDep(a.id)}
                    />
                    <span className="font-mono font-semibold text-brand-700">{a.activityCode}</span>
                    <span className="truncate">{a.name}</span>
                  </label>
                ))}
              </div>
            </div>
          )}

          <Field label="Observations / Instructions">
            <textarea
              className="input"
              rows={2}
              value={f.observations}
              onChange={(e) => setF({ ...f, observations: e.target.value })}
            />
          </Field>
        </div>
      )}
    </Modal>
  )
}
