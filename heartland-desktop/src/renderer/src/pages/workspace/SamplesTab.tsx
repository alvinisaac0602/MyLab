import { useState } from 'react'
import { FlaskConical, Loader2, Pencil, Plus } from 'lucide-react'
import type { FieldTestSummary } from '@shared/field'
import type { AssignableUser, BoreholeRecord, LocationRecord, ProjectSummary, SampleRecord } from '@shared/types'
import { SAMPLE_STATUS_LABELS, SAMPLE_TYPES, SAMPLE_TYPE_LABELS, type SampleStatus, type SampleType } from '@shared/projects'
import { call } from '../../api'
import { useAuth } from '../../auth'
import { numOrNull, strOrNull, toStr, useAsync } from '../../hooks'
import { DataTable } from '../../components/DataTable'
import { SampleStatusBadge } from '../../components/ProjectParts'
import { Alert, ConfirmDialog, Field, Modal, Spinner, useToast } from '../../components/ui'

export const SAMPLE_TRANSITIONS: Record<SampleStatus, SampleStatus[]> = {
  REGISTERED: ['IN_TESTING', 'DISPOSED'],
  IN_TESTING: ['REGISTERED', 'TESTED', 'DISPOSED'],
  TESTED: ['IN_TESTING', 'DISPOSED'],
  DISPOSED: []
}

export function SampleFormModal({
  fixedProjectId,
  sample,
  onClose,
  onSaved
}: {
  fixedProjectId?: number
  sample?: SampleRecord
  onClose: () => void
  onSaved: () => void
}) {
  const { user: me } = useAuth()
  const toast = useToast()

  const { data: projects } = useAsync(
    async () =>
      fixedProjectId || sample
        ? []
        : (await call<ProjectSummary[]>('projects:list', { includeArchived: false })).filter((p) => p.status !== 'ARCHIVED'),
    [fixedProjectId, sample]
  )

  const [projectId, setProjectId] = useState<string>(
    sample ? String(sample.projectId) : fixedProjectId ? String(fixedProjectId) : ''
  )

  const activePid = projectId ? Number(projectId) : null

  const { data: refs } = useAsync(
    async () => {
      const users = await call<AssignableUser[]>('projects:assignableUsers')
      if (!activePid) {
        return {
          locations: [] as LocationRecord[],
          boreholes: [] as BoreholeRecord[],
          fieldTests: [] as FieldTestSummary[],
          users
        }
      }
      const [locations, boreholes, fieldTests] = await Promise.all([
        call<LocationRecord[]>('locations:list', { projectId: activePid }),
        call<BoreholeRecord[]>('boreholes:list', { projectId: activePid }),
        call<FieldTestSummary[]>('field:list', { projectId: activePid })
      ])
      return { locations, boreholes, fieldTests, users }
    },
    [activePid]
  )

  const [f, setF] = useState({
    reference: sample?.reference ?? '',
    sampleType: (sample?.sampleType ?? 'DISTURBED') as SampleType,
    locationId: toStr(sample?.locationId),
    boreholeId: toStr(sample?.boreholeId),
    originFieldTestId: toStr(sample?.originFieldTestId),
    depthFromM: toStr(sample?.depthFromM),
    depthToM: toStr(sample?.depthToM),
    dateSampled: sample?.dateSampled ?? '',
    sampledById: toStr(sample?.sampledById ?? me?.id),
    receivedAt: sample?.receivedAt ?? '',
    assignedLabUserId: toStr(sample?.assignedLabUserId),
    storageLocation: sample?.storageLocation ?? '',
    description: sample?.description ?? ''
  })
  const [err, setErr] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const handleProjectChange = (pid: string) => {
    setProjectId(pid)
    setF((prev) => ({ ...prev, locationId: '', boreholeId: '' }))
  }

  const handleLocationChange = (locId: string) => {
    setF((prev) => {
      const bh = refs?.boreholes.find((b) => String(b.id) === prev.boreholeId)
      const clearBh = bh && locId && String(bh.locationId) !== locId
      return { ...prev, locationId: locId, boreholeId: clearBh ? '' : prev.boreholeId }
    })
  }

  const handleBoreholeChange = (bhId: string) => {
    const bh = refs?.boreholes.find((b) => String(b.id) === bhId)
    setF((prev) => ({
      ...prev,
      boreholeId: bhId,
      locationId: bh ? String(bh.locationId) : prev.locationId
    }))
  }

  const handleFieldTestChange = (ftId: string) => {
    const ft = refs?.fieldTests.find((x) => String(x.id) === ftId)
    setF((prev) => ({
      ...prev,
      originFieldTestId: ftId,
      locationId: ft ? String(ft.locationId) : prev.locationId,
      boreholeId: ft?.boreholeId ? String(ft.boreholeId) : prev.boreholeId
    }))
  }

  const submit = async () => {
    if (!activePid) {
      setErr('Select a project')
      return
    }
    setBusy(true)
    setErr(null)
    try {
      const payload = {
        ...(sample ? { id: sample.id } : {}),
        projectId: activePid,
        reference: f.reference.trim(),
        sampleType: f.sampleType,
        locationId: numOrNull(f.locationId),
        boreholeId: numOrNull(f.boreholeId),
        originFieldTestId: numOrNull(f.originFieldTestId),
        depthFromM: numOrNull(f.depthFromM),
        depthToM: numOrNull(f.depthToM),
        dateSampled: strOrNull(f.dateSampled),
        sampledById: numOrNull(f.sampledById),
        receivedAt: strOrNull(f.receivedAt),
        assignedLabUserId: numOrNull(f.assignedLabUserId),
        storageLocation: f.storageLocation,
        description: f.description
      }
      await call(sample ? 'samples:update' : 'samples:create', payload)
      toast('success', sample ? 'Sample updated' : 'Sample registered')
      onSaved()
    } catch (e) {
      setErr((e as Error).message)
      setBusy(false)
    }
  }

  const boreholes = refs?.boreholes.filter((b) => !f.locationId || String(b.locationId) === f.locationId) ?? []

  return (
    <Modal
      wide
      title={sample ? `Edit sample — ${sample.reference}` : 'Register sample'}
      onClose={onClose}
      footer={
        <>
          <button className="btn-secondary" onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button className="btn-primary" onClick={submit} disabled={busy || !activePid}>
            {busy && <Loader2 className="h-4 w-4 animate-spin" />} {sample ? 'Save changes' : 'Register sample'}
          </button>
        </>
      }
    >
      <div className="space-y-3">
        {!fixedProjectId && !sample && (
          <Field label="Project">
            <select className="input" value={projectId} onChange={(e) => handleProjectChange(e.target.value)}>
              <option value="">Select project…</option>
              {(projects ?? []).map((p) => (
                <option key={p.id} value={p.id}>
                  {p.reference} — {p.name}
                </option>
              ))}
            </select>
          </Field>
        )}

        <div className="grid grid-cols-2 gap-3">
          <Field label="Sample reference" hint={sample ? 'Reference is immutable' : 'Leave blank to auto-number'}>
            <input
              className="input font-mono"
              value={f.reference}
              disabled={!!sample}
              onChange={(e) => setF({ ...f, reference: e.target.value })}
              placeholder="S-0001"
            />
          </Field>
          <Field label="Sample type">
            <select
              className="input"
              value={f.sampleType}
              onChange={(e) => setF({ ...f, sampleType: e.target.value as SampleType })}
            >
              {SAMPLE_TYPES.map((t) => (
                <option key={t} value={t}>
                  {SAMPLE_TYPE_LABELS[t]}
                </option>
              ))}
            </select>
          </Field>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <Field label="Location (optional)">
            <select
              className="input"
              value={f.locationId}
              disabled={!activePid}
              onChange={(e) => handleLocationChange(e.target.value)}
            >
              <option value="">— Unspecified —</option>
              {(refs?.locations ?? []).map((l) => (
                <option key={l.id} value={l.id}>
                  {l.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Borehole (optional)">
            <select
              className="input"
              value={f.boreholeId}
              disabled={!activePid}
              onChange={(e) => handleBoreholeChange(e.target.value)}
            >
              <option value="">— Unspecified —</option>
              {boreholes.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.reference} ({b.locationName})
                </option>
              ))}
            </select>
          </Field>
        </div>

        <div className="grid grid-cols-4 gap-3">
          <Field label="Depth from (m)">
            <input
              className="input"
              type="number"
              step="any"
              min="0"
              value={f.depthFromM}
              onChange={(e) => setF({ ...f, depthFromM: e.target.value })}
            />
          </Field>
          <Field label="Depth to (m)">
            <input
              className="input"
              type="number"
              step="any"
              min="0"
              value={f.depthToM}
              onChange={(e) => setF({ ...f, depthToM: e.target.value })}
            />
          </Field>
          <Field label="Date sampled">
            <input
              className="input"
              type="date"
              value={f.dateSampled}
              onChange={(e) => setF({ ...f, dateSampled: e.target.value })}
            />
          </Field>
          <Field label="Sampled by">
            <select
              className="input"
              value={f.sampledById}
              onChange={(e) => setF({ ...f, sampledById: e.target.value })}
            >
              <option value="">— Unspecified —</option>
              {(refs?.users ?? []).map((u) => (
                <option key={u.id} value={u.id}>
                  {u.fullName}
                </option>
              ))}
            </select>
          </Field>
        </div>

        <div className="grid grid-cols-3 gap-3">
          <Field label="Originating field investigation">
            <select
              className="input"
              value={f.originFieldTestId}
              disabled={!activePid}
              onChange={(e) => handleFieldTestChange(e.target.value)}
            >
              <option value="">— Direct / None —</option>
              {(refs?.fieldTests ?? []).map((ft) => (
                <option key={ft.id} value={ft.id}>
                  {ft.testReference} — {ft.testTypeCode} ({ft.locationName})
                </option>
              ))}
            </select>
          </Field>
          <Field label="Lab receipt date">
            <input
              className="input"
              type="date"
              value={f.receivedAt}
              onChange={(e) => setF({ ...f, receivedAt: e.target.value })}
            />
          </Field>
          <Field label="Assigned lab technician">
            <select
              className="input"
              value={f.assignedLabUserId}
              onChange={(e) => setF({ ...f, assignedLabUserId: e.target.value })}
            >
              <option value="">— Unassigned —</option>
              {(refs?.users ?? []).map((u) => (
                <option key={u.id} value={u.id}>
                  {u.fullName}
                </option>
              ))}
            </select>
          </Field>
        </div>

        <Field label="Storage location">
          <input
            className="input"
            value={f.storageLocation}
            onChange={(e) => setF({ ...f, storageLocation: e.target.value })}
            placeholder="e.g. Rack B, Shelf 3"
          />
        </Field>

        <Field label="Visual description">
          <textarea
            className="input"
            rows={2}
            value={f.description}
            onChange={(e) => setF({ ...f, description: e.target.value })}
          />
        </Field>

        {err && <Alert>{err}</Alert>}
      </div>
    </Modal>
  )
}

export function fmtDepth(from: number | null, to: number | null): string {
  if (from == null && to == null) return '—'
  if (from != null && to != null) return `${from.toFixed(2)}–${to.toFixed(2)} m`
  return `${(from ?? to)!.toFixed(2)} m`
}

export function SamplesTab({
  projectId,
  readOnly,
  onChanged
}: {
  projectId: number
  readOnly: boolean
  onChanged: () => void
}) {
  const { can } = useAuth()
  const toast = useToast()
  const canRegister = can('samples.register') && !readOnly
  const { data, error, reload } = useAsync(() => call<SampleRecord[]>('samples:list', { projectId }), [projectId])
  const [modal, setModal] = useState<{ sample?: SampleRecord } | null>(null)
  const [disposeTarget, setDisposeTarget] = useState<SampleRecord | null>(null)

  if (error) return <Alert>{error}</Alert>
  if (!data) return <Spinner />

  const refresh = () => {
    reload()
    onChanged()
  }

  const changeStatus = async (s: SampleRecord, status: SampleStatus) => {
    if (status === 'DISPOSED') {
      setDisposeTarget(s)
      return
    }
    try {
      await call('samples:setStatus', { id: s.id, status, reason: '' })
      toast('success', `Sample ${s.reference} marked ${SAMPLE_STATUS_LABELS[status].toLowerCase()}`)
      refresh()
    } catch (e) {
      toast('error', (e as Error).message)
    }
  }

  return (
    <>
      <DataTable
        rows={data}
        rowKey={(s) => s.id}
        searchText={(s) => `${s.reference} ${s.description} ${s.boreholeReference ?? ''} ${s.locationName ?? ''} ${s.storageLocation}`}
        emptyTitle="No samples registered for this project"
        toolbar={
          canRegister ? (
            <button className="btn-primary" onClick={() => setModal({})}>
              <Plus className="h-4 w-4" /> Register sample
            </button>
          ) : undefined
        }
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
            key: 'src',
            header: 'Location / Origin',
            render: (s) => (
              <div className="text-sm">
                {s.boreholeReference ? <span className="font-mono">{s.boreholeReference}</span> : '—'}
                {s.locationName && <div className="text-xs text-slate-500">{s.locationName}</div>}
                {s.originFieldTestRef && (
                  <div className="font-mono text-[11px] text-brand-700">Origin: {s.originFieldTestRef}</div>
                )}
              </div>
            )
          },
          { key: 'depth', header: 'Depth', render: (s) => fmtDepth(s.depthFromM, s.depthToM) },
          {
            key: 'date',
            header: 'Sampled / Receipt',
            render: (s) => (
              <div className="text-xs">
                <div>{s.dateSampled ?? '—'}</div>
                {s.receivedAt && <div className="text-slate-500">Lab: {s.receivedAt}</div>}
              </div>
            )
          },
          { key: 'storage', header: 'Storage', render: (s) => s.storageLocation || '—' },
          { key: 'status', header: 'Status', render: (s) => <SampleStatusBadge status={s.status} /> },
          {
            key: 'act',
            header: '',
            className: 'text-right',
            render: (s) =>
              canRegister && (
                <div className="flex justify-end gap-1">
                  {s.status !== 'DISPOSED' && (
                    <button
                      type="button"
                      className="btn-secondary btn-sm"
                      title="Generate recommended laboratory test workflow activities for this sample"
                      onClick={async () => {
                        try {
                          await call('workflow:sample:generateLabActivities', { projectId: s.projectId, sampleId: s.id })
                          toast('success', `Generated Stage 4 lab assignments for ${s.reference}`)
                          refresh()
                        } catch (e) {
                          toast('error', (e as Error).message)
                        }
                      }}
                    >
                      <FlaskConical className="h-3.5 w-3.5" />
                    </button>
                  )}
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
      {modal && (
        <SampleFormModal
          fixedProjectId={projectId}
          sample={modal.sample}
          onClose={() => setModal(null)}
          onSaved={() => {
            setModal(null)
            refresh()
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
            refresh()
          }}
        />
      )}
    </>
  )
}
