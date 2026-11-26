import { useState } from 'react'
import { Loader2, Pencil, Plus, Trash2 } from 'lucide-react'
import type { LocationRecord } from '@shared/types'
import { call } from '../../api'
import { useAuth } from '../../auth'
import { numOrNull, toStr, useAsync } from '../../hooks'
import { DataTable } from '../../components/DataTable'
import { Alert, ConfirmDialog, Field, Modal, Spinner, useToast } from '../../components/ui'

function LocationModal({
  projectId,
  location,
  onClose,
  onSaved
}: {
  projectId: number
  location?: LocationRecord
  onClose: () => void
  onSaved: () => void
}) {
  const toast = useToast()
  const [f, setF] = useState({
    name: location?.name ?? '',
    description: location?.description ?? '',
    latitude: toStr(location?.latitude),
    longitude: toStr(location?.longitude),
    elevationM: toStr(location?.elevationM)
  })
  const [err, setErr] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
    setF((prev) => ({ ...prev, [k]: e.target.value }))

  const submit = async () => {
    setBusy(true)
    setErr(null)
    try {
      const payload = {
        ...(location ? { id: location.id } : {}),
        projectId,
        name: f.name.trim(),
        description: f.description,
        latitude: numOrNull(f.latitude),
        longitude: numOrNull(f.longitude),
        elevationM: numOrNull(f.elevationM)
      }
      await call(location ? 'locations:update' : 'locations:create', payload)
      toast('success', location ? 'Location updated' : 'Location added')
      onSaved()
    } catch (e) {
      setErr((e as Error).message)
      setBusy(false)
    }
  }

  return (
    <Modal
      title={location ? `Edit location — ${location.name}` : 'Add investigation location'}
      onClose={onClose}
      footer={
        <>
          <button className="btn-secondary" onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button className="btn-primary" onClick={submit} disabled={busy}>
            {busy && <Loader2 className="h-4 w-4 animate-spin" />} Save location
          </button>
        </>
      }
    >
      <div className="space-y-3">
        <Field label="Location name">
          <input className="input" value={f.name} onChange={set('name')} autoFocus placeholder="e.g. TP-01 or North Abutment" />
        </Field>
        <Field label="Description">
          <textarea className="input" rows={2} value={f.description} onChange={set('description')} />
        </Field>
        <div className="grid grid-cols-3 gap-3">
          <Field label="Latitude">
            <input className="input" type="number" step="any" value={f.latitude} onChange={set('latitude')} placeholder="-90 to 90" />
          </Field>
          <Field label="Longitude">
            <input className="input" type="number" step="any" value={f.longitude} onChange={set('longitude')} placeholder="-180 to 180" />
          </Field>
          <Field label="Elevation (m)">
            <input className="input" type="number" step="any" value={f.elevationM} onChange={set('elevationM')} />
          </Field>
        </div>
        {err && <Alert>{err}</Alert>}
      </div>
    </Modal>
  )
}

export function LocationsTab({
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
  const { data, error, reload } = useAsync(() => call<LocationRecord[]>('locations:list', { projectId }), [projectId])
  const [modal, setModal] = useState<{ loc?: LocationRecord } | null>(null)
  const [del, setDel] = useState<LocationRecord | null>(null)

  if (error) return <Alert>{error}</Alert>
  if (!data) return <Spinner />

  const refresh = () => {
    reload()
    onChanged()
  }

  return (
    <>
      <DataTable
        rows={data}
        rowKey={(l) => l.id}
        searchText={(l) => `${l.name} ${l.description}`}
        emptyTitle="No investigation locations registered"
        emptyHint={canEdit ? 'Add site locations, test pits or zones before registering boreholes.' : undefined}
        toolbar={
          canEdit ? (
            <button className="btn-primary" onClick={() => setModal({})}>
              <Plus className="h-4 w-4" /> Add location
            </button>
          ) : undefined
        }
        columns={[
          {
            key: 'name',
            header: 'Location',
            sortValue: (l) => l.name,
            render: (l) => (
              <div>
                <div className="font-medium text-slate-900">{l.name}</div>
                {l.description && <div className="text-xs text-slate-500">{l.description}</div>}
              </div>
            )
          },
          {
            key: 'coords',
            header: 'Coordinates',
            render: (l) =>
              l.latitude != null && l.longitude != null ? (
                <span className="font-mono text-xs">{l.latitude.toFixed(5)}, {l.longitude.toFixed(5)}</span>
              ) : (
                <span className="text-slate-400">—</span>
              )
          },
          {
            key: 'elev',
            header: 'Elevation (m)',
            render: (l) => (l.elevationM != null ? l.elevationM.toFixed(2) : '—')
          },
          { key: 'bh', header: 'Boreholes', sortValue: (l) => l.boreholeCount, render: (l) => l.boreholeCount },
          { key: 'smp', header: 'Samples', sortValue: (l) => l.sampleCount, render: (l) => l.sampleCount },
          {
            key: 'act',
            header: '',
            className: 'text-right',
            render: (l) =>
              canEdit && (
                <div className="flex justify-end gap-1">
                  <button className="btn-secondary btn-sm" title="Edit" onClick={() => setModal({ loc: l })}>
                    <Pencil className="h-3.5 w-3.5" />
                  </button>
                  <button
                    className="btn-secondary btn-sm"
                    title="Delete"
                    disabled={l.boreholeCount > 0 || l.sampleCount > 0}
                    onClick={() => setDel(l)}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              )
          }
        ]}
      />
      {modal && (
        <LocationModal
          projectId={projectId}
          location={modal.loc}
          onClose={() => setModal(null)}
          onSaved={() => {
            setModal(null)
            refresh()
          }}
        />
      )}
      {del && (
        <ConfirmDialog
          title="Delete location"
          danger
          confirmLabel="Delete"
          message={`Remove location "${del.name}"?`}
          onCancel={() => setDel(null)}
          onConfirm={async () => {
            await call('locations:delete', { id: del.id, projectId })
            toast('success', 'Location deleted')
            setDel(null)
            refresh()
          }}
        />
      )}
    </>
  )
}
