import { useState } from 'react'
import { Loader2, Pencil, Plus, Trash2 } from 'lucide-react'
import type { BoreholeRecord, LocationRecord } from '@shared/types'
import { call } from '../../api'
import { useAuth } from '../../auth'
import { numOrNull, strOrNull, toStr, useAsync } from '../../hooks'
import { DataTable } from '../../components/DataTable'
import { Alert, ConfirmDialog, Field, Modal, Spinner, useToast } from '../../components/ui'

function BoreholeModal({
  projectId,
  locations,
  borehole,
  onClose,
  onSaved
}: {
  projectId: number
  locations: LocationRecord[]
  borehole?: BoreholeRecord
  onClose: () => void
  onSaved: () => void
}) {
  const toast = useToast()
  const [f, setF] = useState({
    locationId: String(borehole?.locationId ?? locations[0]?.id ?? ''),
    reference: borehole?.reference ?? '',
    depthM: toStr(borehole?.depthM),
    diameterMm: toStr(borehole?.diameterMm),
    drillingMethod: borehole?.drillingMethod ?? '',
    groundLevelM: toStr(borehole?.groundLevelM),
    groundwaterDepthM: toStr(borehole?.groundwaterDepthM),
    startDate: borehole?.startDate ?? '',
    endDate: borehole?.endDate ?? '',
    notes: borehole?.notes ?? ''
  })
  const [err, setErr] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const set =
    (k: keyof typeof f) =>
    (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) =>
      setF((prev) => ({ ...prev, [k]: e.target.value }))

  const submit = async () => {
    const depth = Number(f.depthM)
    if (!f.depthM.trim() || Number.isNaN(depth)) {
      setErr('Depth (m) is required')
      return
    }
    setBusy(true)
    setErr(null)
    try {
      const payload = {
        ...(borehole ? { id: borehole.id } : {}),
        projectId,
        locationId: Number(f.locationId),
        reference: f.reference.trim(),
        depthM: depth,
        diameterMm: numOrNull(f.diameterMm),
        drillingMethod: f.drillingMethod,
        groundLevelM: numOrNull(f.groundLevelM),
        groundwaterDepthM: numOrNull(f.groundwaterDepthM),
        startDate: strOrNull(f.startDate),
        endDate: strOrNull(f.endDate),
        notes: f.notes
      }
      await call(borehole ? 'boreholes:update' : 'boreholes:create', payload)
      toast('success', borehole ? 'Borehole updated' : 'Borehole registered')
      onSaved()
    } catch (e) {
      setErr((e as Error).message)
      setBusy(false)
    }
  }

  return (
    <Modal
      wide
      title={borehole ? `Edit borehole — ${borehole.reference}` : 'Register borehole'}
      onClose={onClose}
      footer={
        <>
          <button className="btn-secondary" onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button className="btn-primary" onClick={submit} disabled={busy}>
            {busy && <Loader2 className="h-4 w-4 animate-spin" />} Save borehole
          </button>
        </>
      }
    >
      <div className="space-y-3">
        <div className="grid grid-cols-2 gap-3">
          <Field label="Borehole reference">
            <input className="input font-mono" value={f.reference} onChange={set('reference')} autoFocus placeholder="e.g. BH-01" />
          </Field>
          <Field label="Location">
            <select className="input" value={f.locationId} onChange={set('locationId')}>
              {locations.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.name}
                </option>
              ))}
            </select>
          </Field>
        </div>
        <div className="grid grid-cols-4 gap-3">
          <Field label="Final depth (m)">
            <input className="input" type="number" step="any" min="0" value={f.depthM} onChange={set('depthM')} />
          </Field>
          <Field label="Diameter (mm)">
            <input className="input" type="number" step="any" min="0" value={f.diameterMm} onChange={set('diameterMm')} />
          </Field>
          <Field label="Ground level (m)">
            <input className="input" type="number" step="any" value={f.groundLevelM} onChange={set('groundLevelM')} />
          </Field>
          <Field label="Groundwater depth (m)">
            <input className="input" type="number" step="any" min="0" value={f.groundwaterDepthM} onChange={set('groundwaterDepthM')} />
          </Field>
        </div>
        <div className="grid grid-cols-3 gap-3">
          <Field label="Drilling method">
            <input className="input" value={f.drillingMethod} onChange={set('drillingMethod')} placeholder="e.g. Rotary / Auger" />
          </Field>
          <Field label="Start date">
            <input className="input" type="date" value={f.startDate} onChange={set('startDate')} />
          </Field>
          <Field label="End date">
            <input className="input" type="date" value={f.endDate} onChange={set('endDate')} />
          </Field>
        </div>
        <Field label="Notes">
          <textarea className="input" rows={2} value={f.notes} onChange={set('notes')} />
        </Field>
        {err && <Alert>{err}</Alert>}
      </div>
    </Modal>
  )
}

export function BoreholesTab({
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
  const canEdit = can('locations.register') && !readOnly
  const { data, error, reload } = useAsync(
    async () => {
      const [boreholes, locations] = await Promise.all([
        call<BoreholeRecord[]>('boreholes:list', { projectId }),
        call<LocationRecord[]>('locations:list', { projectId })
      ])
      return { boreholes, locations }
    },
    [projectId]
  )
  const [modal, setModal] = useState<{ bh?: BoreholeRecord } | null>(null)
  const [del, setDel] = useState<BoreholeRecord | null>(null)

  if (error) return <Alert>{error}</Alert>
  if (!data) return <Spinner />

  const refresh = () => {
    reload()
    onChanged()
  }

  return (
    <div className="space-y-3">
      {data.locations.length === 0 && (
        <Alert kind="info">Register at least one site location in the Site Information tab before adding boreholes.</Alert>
      )}
      <DataTable
        rows={data.boreholes}
        rowKey={(b) => b.id}
        searchText={(b) => `${b.reference} ${b.locationName} ${b.drillingMethod}`}
        emptyTitle="No boreholes registered"
        toolbar={
          canEdit ? (
            <button className="btn-primary" disabled={data.locations.length === 0} onClick={() => setModal({})}>
              <Plus className="h-4 w-4" /> Add borehole
            </button>
          ) : undefined
        }
        columns={[
          {
            key: 'ref',
            header: 'Reference',
            sortValue: (b) => b.reference,
            render: (b) => <span className="font-mono font-medium text-brand-700">{b.reference}</span>
          },
          { key: 'loc', header: 'Location', sortValue: (b) => b.locationName, render: (b) => b.locationName },
          { key: 'depth', header: 'Depth (m)', sortValue: (b) => b.depthM, render: (b) => b.depthM.toFixed(2) },
          {
            key: 'gw',
            header: 'Groundwater (m)',
            render: (b) => (b.groundwaterDepthM != null ? b.groundwaterDepthM.toFixed(2) : '—')
          },
          { key: 'method', header: 'Method', render: (b) => b.drillingMethod || '—' },
          { key: 'smp', header: 'Samples', sortValue: (b) => b.sampleCount, render: (b) => b.sampleCount },
          {
            key: 'act',
            header: '',
            className: 'text-right',
            render: (b) =>
              canEdit && (
                <div className="flex justify-end gap-1">
                  <button className="btn-secondary btn-sm" title="Edit" onClick={() => setModal({ bh: b })}>
                    <Pencil className="h-3.5 w-3.5" />
                  </button>
                  <button
                    className="btn-secondary btn-sm"
                    title="Delete"
                    disabled={b.sampleCount > 0}
                    onClick={() => setDel(b)}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              )
          }
        ]}
      />
      {modal && (
        <BoreholeModal
          projectId={projectId}
          locations={data.locations}
          borehole={modal.bh}
          onClose={() => setModal(null)}
          onSaved={() => {
            setModal(null)
            refresh()
          }}
        />
      )}
      {del && (
        <ConfirmDialog
          title="Delete borehole"
          danger
          confirmLabel="Delete"
          message={`Remove borehole "${del.reference}"?`}
          onCancel={() => setDel(null)}
          onConfirm={async () => {
            await call('boreholes:delete', { id: del.id, projectId })
            toast('success', 'Borehole deleted')
            setDel(null)
            refresh()
          }}
        />
      )}
    </div>
  )
}
