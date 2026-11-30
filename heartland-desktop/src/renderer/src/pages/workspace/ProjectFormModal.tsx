import { useEffect, useState } from 'react'
import { Loader2 } from 'lucide-react'
import type { AssignableUser, ClientRecord, ProjectDetail } from '@shared/types'
import { PROJECT_STATUSES, PROJECT_STATUS_LABELS, PROJECT_TYPES, type AssignmentRole } from '@shared/projects'
import { call } from '../../api'
import { useAsync, numOrNull, strOrNull, toStr } from '../../hooks'
import { Alert, Field, Modal, Spinner, useToast } from '../../components/ui'

const EDITABLE_STATUSES = PROJECT_STATUSES.filter((s) => s !== 'ARCHIVED')

export function ProjectFormModal({
  project,
  onClose,
  onSaved
}: {
  project?: ProjectDetail
  onClose: () => void
  onSaved: (p: ProjectDetail) => void
}) {
  const toast = useToast()
  const { data: refs, error: loadErr } = useAsync(
    async () => {
      const [clients, users] = await Promise.all([
        call<ClientRecord[]>('clients:list'),
        call<AssignableUser[]>('projects:assignableUsers')
      ])
      return { clients, users }
    },
    []
  )

  const [f, setF] = useState({
    reference: project?.reference ?? '',
    name: project?.name ?? '',
    clientId: project ? String(project.clientId) : '',
    projectType: (project?.projectType ?? PROJECT_TYPES[0]) as string,
    location: project?.location ?? '',
    description: project?.description ?? '',
    scopeOfWork: project?.scopeOfWork ?? '',
    clientRequirements: project?.clientRequirements ?? '',
    applicableStandardsText: (project?.applicableStandards ?? []).join(', '),
    projectSpecifications: project?.projectSpecifications ?? '',
    consultingEngineerId: toStr(project?.consultingEngineerId),
    projectManagerId: toStr(project?.projectManagerId),
    startDate: project?.startDate ?? '',
    completionDate: project?.completionDate ?? '',
    status: project && project.status !== 'ARCHIVED' ? project.status : 'PLANNED',
    reason: ''
  })

  const [assignments, setAssignments] = useState<Map<number, AssignmentRole>>(() => {
    const m = new Map<number, AssignmentRole>()
    for (const a of project?.assignments ?? []) m.set(a.userId, a.role)
    return m
  })

  const [showSetup, setShowSetup] = useState(
    Boolean(
      project?.scopeOfWork ||
        project?.clientRequirements ||
        (project?.applicableStandards && project.applicableStandards.length > 0) ||
        project?.projectSpecifications
    )
  )
  const [err, setErr] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (!project && refs && !f.clientId) {
      const firstActive = refs.clients.find((c) => c.isActive)
      if (firstActive) setF((prev) => ({ ...prev, clientId: String(firstActive.id) }))
    }
  }, [project, refs, f.clientId])

  const set =
    (k: keyof typeof f) =>
    (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) =>
      setF((prev) => ({ ...prev, [k]: e.target.value }))

  const toggleAssignment = (userId: number, role: AssignmentRole) => {
    setAssignments((prev) => {
      const next = new Map(prev)
      if (next.get(userId) === role) next.delete(userId)
      else next.set(userId, role)
      return next
    })
  }

  const submit = async () => {
    if (!f.clientId) {
      setErr('Please select an active client')
      return
    }
    setBusy(true)
    setErr(null)
    try {
      const payload = {
        ...(project ? { id: project.id, reason: f.reason } : {}),
        reference: f.reference.trim(),
        name: f.name.trim(),
        clientId: Number(f.clientId),
        location: f.location.trim(),
        description: f.description,
        scopeOfWork: f.scopeOfWork.trim(),
        clientRequirements: f.clientRequirements.trim(),
        applicableStandards: f.applicableStandardsText
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
        projectSpecifications: f.projectSpecifications.trim(),
        projectType: f.projectType,
        consultingEngineerId: numOrNull(f.consultingEngineerId),
        projectManagerId: numOrNull(f.projectManagerId),
        startDate: strOrNull(f.startDate),
        completionDate: strOrNull(f.completionDate),
        status: f.status,
        assignments: Array.from(assignments.entries()).map(([userId, role]) => ({ userId, role }))
      }
      const saved = await call<ProjectDetail>(project ? 'projects:update' : 'projects:create', payload)
      toast('success', project ? 'Project updated' : 'Project created')
      onSaved(saved)
    } catch (e) {
      setErr((e as Error).message)
      setBusy(false)
    }
  }

  const availableClients = refs?.clients.filter((c) => c.isActive || c.id === project?.clientId) ?? []
  const engineers = refs?.users.filter((u) => u.role === 'ENGINEER' || u.role === 'DIRECTOR') ?? []
  const technicians = refs?.users.filter((u) => u.role === 'TECHNICIAN') ?? []

  return (
    <Modal
      wide
      title={project ? `Edit project — ${project.reference}` : 'New project'}
      onClose={onClose}
      footer={
        <>
          <button className="btn-secondary" onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button
            className="btn-primary"
            onClick={submit}
            disabled={busy || !refs || availableClients.length === 0}
          >
            {busy && <Loader2 className="h-4 w-4 animate-spin" />} {project ? 'Save changes' : 'Create project'}
          </button>
        </>
      }
    >
      {loadErr ? (
        <Alert>{loadErr}</Alert>
      ) : !refs ? (
        <Spinner />
      ) : availableClients.length === 0 ? (
        <Alert kind="warning">No active clients exist yet. Create a client in the Clients module before creating a project.</Alert>
      ) : (
        <div className="space-y-4">
          <div className="grid grid-cols-3 gap-3">
            <div className="col-span-2">
              <Field label="Project name">
                <input className="input" value={f.name} onChange={set('name')} autoFocus placeholder="e.g. Bridge Foundation Investigation" />
              </Field>
            </div>
            <Field label="Reference number" hint={project ? undefined : 'Leave blank to auto-generate'}>
              <input className="input font-mono" value={f.reference} onChange={set('reference')} placeholder="HL-2026-001" />
            </Field>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <Field label="Client">
              <select className="input" value={f.clientId} onChange={set('clientId')}>
                <option value="">Select client…</option>
                {availableClients.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                    {!c.isActive ? ' (Inactive)' : ''}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Project type">
              <select className="input" value={f.projectType} onChange={set('projectType')}>
                {PROJECT_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Status">
              <select className="input" value={f.status} onChange={set('status')}>
                {EDITABLE_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {PROJECT_STATUS_LABELS[s]}
                  </option>
                ))}
              </select>
            </Field>
          </div>

          <Field label="Project location">
            <input className="input" value={f.location} onChange={set('location')} placeholder="Site address, route or coordinates" />
          </Field>

          <Field label="Description">
            <textarea className="input" rows={2} value={f.description} onChange={set('description')} />
          </Field>

          <div className="rounded-md border border-slate-200 bg-slate-50/70 p-3">
            <button
              type="button"
              className="flex w-full items-center justify-between text-left text-xs font-semibold uppercase tracking-wide text-slate-600"
              onClick={() => setShowSetup((v) => !v)}
            >
              <span>Workflow Setup: Scope, Client Requirements &amp; Standards (Optional)</span>
              <span className="text-brand-700">{showSetup ? 'Hide' : 'Configure'}</span>
            </button>
            {showSetup && (
              <div className="mt-3 space-y-2.5">
                <Field label="Scope of work">
                  <textarea
                    className="input"
                    rows={2}
                    value={f.scopeOfWork}
                    onChange={set('scopeOfWork')}
                    placeholder="Boreholes, field investigations, lab suite and deliverables…"
                  />
                </Field>
                <div className="grid grid-cols-2 gap-3">
                  <Field label="Client requirements">
                    <textarea className="input" rows={2} value={f.clientRequirements} onChange={set('clientRequirements')} />
                  </Field>
                  <Field label="Project specifications">
                    <textarea className="input" rows={2} value={f.projectSpecifications} onChange={set('projectSpecifications')} />
                  </Field>
                </div>
                <Field label="Applicable standards (comma-separated)">
                  <input
                    className="input font-mono text-xs"
                    value={f.applicableStandardsText}
                    onChange={set('applicableStandardsText')}
                    placeholder="e.g. ASTM D1586, BS 1377-4, BS EN 12390-3"
                  />
                </Field>
              </div>
            )}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <Field label="Consulting engineer">
              <select className="input" value={f.consultingEngineerId} onChange={set('consultingEngineerId')}>
                <option value="">— None —</option>
                {engineers.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.fullName} ({u.role.toLowerCase()})
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Project manager">
              <select className="input" value={f.projectManagerId} onChange={set('projectManagerId')}>
                <option value="">— None —</option>
                {engineers.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.fullName} ({u.role.toLowerCase()})
                  </option>
                ))}
              </select>
            </Field>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <Field label="Start date">
              <input className="input" type="date" value={f.startDate} onChange={set('startDate')} />
            </Field>
            <Field label="Completion date">
              <input className="input" type="date" value={f.completionDate} onChange={set('completionDate')} />
            </Field>
          </div>

          <div className="grid grid-cols-2 gap-4 rounded-md border border-slate-200 bg-slate-50/70 p-3">
            <div>
              <div className="label mb-2">Assigned engineers</div>
              {engineers.length === 0 ? (
                <div className="text-xs text-slate-400">No active engineers or directors</div>
              ) : (
                <div className="max-h-36 space-y-1 overflow-y-auto">
                  {engineers.map((u) => (
                    <label key={u.id} className="flex items-center gap-2 rounded px-1.5 py-1 text-sm hover:bg-white">
                      <input
                        type="checkbox"
                        checked={assignments.get(u.id) === 'ENGINEER'}
                        onChange={() => toggleAssignment(u.id, 'ENGINEER')}
                      />
                      <span>{u.fullName}</span>
                      <span className="text-xs text-slate-400">({u.role.toLowerCase()})</span>
                    </label>
                  ))}
                </div>
              )}
            </div>
            <div>
              <div className="label mb-2">Assigned technicians</div>
              {technicians.length === 0 ? (
                <div className="text-xs text-slate-400">No active technicians</div>
              ) : (
                <div className="max-h-36 space-y-1 overflow-y-auto">
                  {technicians.map((u) => (
                    <label key={u.id} className="flex items-center gap-2 rounded px-1.5 py-1 text-sm hover:bg-white">
                      <input
                        type="checkbox"
                        checked={assignments.get(u.id) === 'TECHNICIAN'}
                        onChange={() => toggleAssignment(u.id, 'TECHNICIAN')}
                      />
                      <span>{u.fullName}</span>
                    </label>
                  ))}
                </div>
              )}
            </div>
          </div>

          {project && (
            <Field label="Reason for edit (optional, recorded in audit log)">
              <input className="input" value={f.reason} onChange={set('reason')} placeholder="e.g. Updated completion schedule" />
            </Field>
          )}

          {err && <Alert>{err}</Alert>}
        </div>
      )}
    </Modal>
  )
}
