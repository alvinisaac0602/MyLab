import { useEffect, useState } from 'react'
import { ChevronDown, ChevronRight, Loader2, Plus } from 'lucide-react'
import type { AssignableUser, ClientRecord, ProjectDetail } from '@shared/types'
import { PROJECT_STATUSES, PROJECT_STATUS_LABELS, PROJECT_TYPES, type AssignmentRole } from '@shared/projects'
import { call } from '../../api'
import { useAuth } from '../../auth'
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
  const { can } = useAuth()
  const toast = useToast()
  const canManageClients = can('clients.manage')
  const { data: refs, error: loadErr, reload } = useAsync(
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
    status: project && project.status !== 'ARCHIVED' ? project.status : 'ACTIVE',
    reason: ''
  })

  const [assignments, setAssignments] = useState<Map<number, AssignmentRole>>(() => {
    const m = new Map<number, AssignmentRole>()
    for (const a of project?.assignments ?? []) m.set(a.userId, a.role)
    return m
  })

  const [showAdvanced, setShowAdvanced] = useState(
    Boolean(
      project &&
        (project.description ||
          project.startDate ||
          project.completionDate ||
          project.consultingEngineerId ||
          project.projectManagerId ||
          project.assignments.length > 0 ||
          project.scopeOfWork ||
          project.clientRequirements ||
          project.projectSpecifications)
    )
  )
  const [err, setErr] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const [createdClients, setCreatedClients] = useState<ClientRecord[]>([])
  const [addingClient, setAddingClient] = useState(false)
  const [clientForm, setClientForm] = useState({
    name: '',
    contactPerson: '',
    phone: '',
    email: '',
    address: '',
    notes: ''
  })
  const [clientBusy, setClientBusy] = useState(false)
  const [clientErr, setClientErr] = useState<string | null>(null)

  const mergedClients = [
    ...(refs?.clients ?? []),
    ...createdClients.filter((c) => !(refs?.clients ?? []).some((r) => r.id === c.id))
  ]
  const availableClients = mergedClients.filter((c) => c.isActive || c.id === project?.clientId)

  useEffect(() => {
    if (!project && refs && !f.clientId) {
      const firstActive = mergedClients.find((c) => c.isActive)
      if (firstActive) setF((prev) => ({ ...prev, clientId: String(firstActive.id) }))
    }
  }, [project, refs, f.clientId, createdClients])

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

  const handleCreateClient = async () => {
    if (clientForm.name.trim().length < 2) {
      setClientErr('Client name is required (at least 2 characters)')
      return
    }
    setClientBusy(true)
    setClientErr(null)
    try {
      const created = await call<ClientRecord>('clients:create', {
        name: clientForm.name.trim(),
        contactPerson: clientForm.contactPerson.trim(),
        phone: clientForm.phone.trim(),
        email: clientForm.email.trim(),
        address: clientForm.address.trim(),
        notes: clientForm.notes.trim()
      })
      setCreatedClients((prev) => [...prev, created])
      setF((prev) => ({ ...prev, clientId: String(created.id) }))
      setClientForm({ name: '', contactPerson: '', phone: '', email: '', address: '', notes: '' })
      setAddingClient(false)
      reload()
      toast('success', `Client "${created.name}" created and selected`)
    } catch (e) {
      setClientErr((e as Error).message)
    } finally {
      setClientBusy(false)
    }
  }

  const engineers = refs?.users.filter((u) => u.role === 'ENGINEER' || u.role === 'DIRECTOR') ?? []
  const technicians = refs?.users.filter((u) => u.role === 'TECHNICIAN') ?? []

  const inlineClientCard = (
    <div className="space-y-3 rounded-md border border-brand-200 bg-brand-50/40 p-3">
      <div className="flex items-center justify-between">
        <span className="text-xs font-semibold uppercase tracking-wide text-brand-800">Add New Client</span>
        {availableClients.length > 0 && (
          <button
            type="button"
            className="text-xs text-slate-500 hover:text-slate-800"
            onClick={() => {
              setAddingClient(false)
              setClientErr(null)
            }}
          >
            Cancel
          </button>
        )}
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Client name *">
          <input
            className="input bg-white"
            value={clientForm.name}
            onChange={(e) => setClientForm((p) => ({ ...p, name: e.target.value }))}
            placeholder="e.g. National Roads Authority"
          />
        </Field>
        <Field label="Contact person">
          <input
            className="input bg-white"
            value={clientForm.contactPerson}
            onChange={(e) => setClientForm((p) => ({ ...p, contactPerson: e.target.value }))}
          />
        </Field>
        <Field label="Phone">
          <input
            className="input bg-white"
            value={clientForm.phone}
            onChange={(e) => setClientForm((p) => ({ ...p, phone: e.target.value }))}
          />
        </Field>
        <Field label="Email">
          <input
            className="input bg-white"
            value={clientForm.email}
            onChange={(e) => setClientForm((p) => ({ ...p, email: e.target.value }))}
          />
        </Field>
      </div>
      <Field label="Address">
        <input
          className="input bg-white"
          value={clientForm.address}
          onChange={(e) => setClientForm((p) => ({ ...p, address: e.target.value }))}
        />
      </Field>
      {clientErr && <Alert>{clientErr}</Alert>}
      <div className="flex justify-end gap-2">
        {availableClients.length > 0 && (
          <button
            type="button"
            className="btn-secondary btn-sm"
            disabled={clientBusy}
            onClick={() => {
              setAddingClient(false)
              setClientErr(null)
            }}
          >
            Cancel
          </button>
        )}
        <button type="button" className="btn-primary btn-sm" disabled={clientBusy} onClick={() => void handleCreateClient()}>
          {clientBusy && <Loader2 className="h-3.5 w-3.5 animate-spin" />} Save &amp; select client
        </button>
      </div>
    </div>
  )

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
        <div className="space-y-3">
          <Alert kind="warning">
            No active clients exist yet.{canManageClients ? ' Add the client below to continue creating your project.' : ' A user with client management permission must create a client first.'}
          </Alert>
          {canManageClients && inlineClientCard}
        </div>
      ) : (
        <div className="space-y-4">
          <Field label="Project name *">
            <input
              className="input"
              value={f.name}
              onChange={set('name')}
              autoFocus
              placeholder="e.g. Nakayomba Bridge Geotechnical Investigation"
            />
          </Field>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <div className="mb-1 flex items-center justify-between gap-2">
                <label className="label mb-0">Client *</label>
                {canManageClients && (
                  <button
                    type="button"
                    className="inline-flex items-center gap-0.5 text-xs font-medium text-brand-700 hover:text-brand-800 hover:underline"
                    onClick={() => {
                      setAddingClient((v) => !v)
                      setClientErr(null)
                    }}
                  >
                    <Plus className="h-3 w-3" /> {addingClient ? 'Close' : 'Add client'}
                  </button>
                )}
              </div>
              <select className="input" value={f.clientId} onChange={set('clientId')}>
                <option value="">Select client…</option>
                {availableClients.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                    {!c.isActive ? ' (Inactive)' : ''}
                  </option>
                ))}
              </select>
            </div>

            <Field label="Project location *">
              <input
                className="input"
                value={f.location}
                onChange={set('location')}
                placeholder="Site address, town, or route"
              />
            </Field>
          </div>

          {addingClient && canManageClients && inlineClientCard}

          <Field label="Project type">
            <select className="input" value={f.projectType} onChange={set('projectType')}>
              {PROJECT_TYPES.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </Field>

          {/* Expandable Advanced Details */}
          <div className="rounded-lg border border-slate-200 bg-slate-50/70">
            <button
              type="button"
              className="flex w-full items-center justify-between px-3.5 py-2.5 text-left text-xs font-semibold uppercase tracking-wide text-slate-600 hover:text-slate-900"
              onClick={() => setShowAdvanced((v) => !v)}
            >
              <span className="flex items-center gap-1.5">
                {showAdvanced ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
                Advanced Details (Reference, Schedule, Team &amp; Standards)
              </span>
              <span className="text-brand-700">{showAdvanced ? 'Hide' : 'Optional'}</span>
            </button>

            {showAdvanced && (
              <div className="space-y-3 border-t border-slate-200 p-3.5">
                <div className="grid grid-cols-2 gap-3">
                  <Field label="Reference number" hint={project ? undefined : 'Leave blank to auto-generate'}>
                    <input className="input font-mono" value={f.reference} onChange={set('reference')} placeholder="HL-2026-001" />
                  </Field>
                  <Field label="Project status">
                    <select className="input" value={f.status} onChange={set('status')}>
                      {EDITABLE_STATUSES.map((s) => (
                        <option key={s} value={s}>
                          {PROJECT_STATUS_LABELS[s]}
                        </option>
                      ))}
                    </select>
                  </Field>
                </div>

                <Field label="Description">
                  <textarea className="input" rows={2} value={f.description} onChange={set('description')} placeholder="Brief summary of investigation scope…" />
                </Field>

                <div className="grid grid-cols-2 gap-3">
                  <Field label="Start date">
                    <input className="input" type="date" value={f.startDate} onChange={set('startDate')} />
                  </Field>
                  <Field label="Completion date">
                    <input className="input" type="date" value={f.completionDate} onChange={set('completionDate')} />
                  </Field>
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

                <div className="grid grid-cols-2 gap-4 rounded-md border border-slate-200 bg-white p-3">
                  <div>
                    <div className="label mb-2">Assigned engineers</div>
                    {engineers.length === 0 ? (
                      <div className="text-xs text-slate-400">No active engineers or directors</div>
                    ) : (
                      <div className="max-h-32 space-y-1 overflow-y-auto">
                        {engineers.map((u) => (
                          <label key={u.id} className="flex items-center gap-2 rounded px-1.5 py-1 text-sm hover:bg-slate-50">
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
                      <div className="max-h-32 space-y-1 overflow-y-auto">
                        {technicians.map((u) => (
                          <label key={u.id} className="flex items-center gap-2 rounded px-1.5 py-1 text-sm hover:bg-slate-50">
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
