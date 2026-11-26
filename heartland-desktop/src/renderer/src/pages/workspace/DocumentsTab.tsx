import { useState } from 'react'
import { ExternalLink, Paperclip, Trash2 } from 'lucide-react'
import type { AttachmentRecord, BoreholeRecord, LocationRecord, SampleRecord } from '@shared/types'
import type { AttachmentEntity } from '@shared/projects'
import { call } from '../../api'
import { useAuth } from '../../auth'
import { useAsync } from '../../hooks'
import { DataTable } from '../../components/DataTable'
import { Alert, ConfirmDialog, Spinner, StatusBadge, fmtDate, useToast } from '../../components/ui'

const formatSize = (n: number) =>
  n >= 1_048_576 ? `${(n / 1_048_576).toFixed(1)} MB` : n >= 1024 ? `${Math.ceil(n / 1024)} KB` : `${n} B`

export function DocumentsTab({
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
  const canUpload = can('attachments.upload') && !readOnly
  const [entityType, setEntityType] = useState<AttachmentEntity>('PROJECT')
  const [entityId, setEntityId] = useState<string>('')
  const [description, setDescription] = useState('')
  const [busy, setBusy] = useState(false)
  const [removeTarget, setRemoveTarget] = useState<AttachmentRecord | null>(null)

  const { data, error, reload } = useAsync(
    async () => {
      const [attachments, locations, boreholes, samples] = await Promise.all([
        call<AttachmentRecord[]>('attachments:list', { projectId }),
        call<LocationRecord[]>('locations:list', { projectId }),
        call<BoreholeRecord[]>('boreholes:list', { projectId }),
        call<SampleRecord[]>('samples:list', { projectId })
      ])
      return { attachments, locations, boreholes, samples }
    },
    [projectId]
  )

  if (error) return <Alert>{error}</Alert>
  if (!data) return <Spinner />

  const targets =
    entityType === 'LOCATION'
      ? data.locations.map((l) => ({ id: l.id, label: l.name }))
      : entityType === 'BOREHOLE'
        ? data.boreholes.map((b) => ({ id: b.id, label: `${b.reference} (${b.locationName})` }))
        : entityType === 'SAMPLE'
          ? data.samples.map((s) => ({ id: s.id, label: s.reference }))
          : []

  const effectiveTargetId = entityType === 'PROJECT' ? projectId : Number(entityId || targets[0]?.id || 0)

  const attach = async () => {
    if (!effectiveTargetId) return
    setBusy(true)
    try {
      const added = await call<AttachmentRecord[]>('attachments:add', {
        projectId,
        entityType,
        entityId: effectiveTargetId,
        description
      })
      if (added.length > 0) {
        toast('success', `Attached ${added.length} file${added.length > 1 ? 's' : ''}`)
        setDescription('')
        reload()
        onChanged()
      }
    } catch (e) {
      toast('error', (e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const openFile = async (a: AttachmentRecord) => {
    try {
      await call('attachments:open', { id: a.id })
    } catch (e) {
      toast('error', (e as Error).message)
    }
  }

  return (
    <div className="space-y-4">
      {canUpload && (
        <div className="card flex flex-wrap items-end gap-3 p-4">
          <div>
            <label className="label">Attach to</label>
            <select
              className="input w-40"
              value={entityType}
              onChange={(e) => {
                setEntityType(e.target.value as AttachmentEntity)
                setEntityId('')
              }}
            >
              <option value="PROJECT">Project</option>
              <option value="LOCATION">Location</option>
              <option value="BOREHOLE">Borehole</option>
              <option value="SAMPLE">Sample</option>
            </select>
          </div>
          {entityType !== 'PROJECT' && (
            <div>
              <label className="label">{entityType.toLowerCase()}</label>
              <select
                className="input w-56"
                value={entityId || (targets[0]?.id ? String(targets[0].id) : '')}
                onChange={(e) => setEntityId(e.target.value)}
              >
                {targets.length === 0 ? (
                  <option value="">None registered</option>
                ) : (
                  targets.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.label}
                    </option>
                  ))
                )}
              </select>
            </div>
          )}
          <div className="min-w-[220px] flex-1">
            <label className="label">Description (optional)</label>
            <input
              className="input"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="e.g. Site borehole photo or core box log"
            />
          </div>
          <button className="btn-primary" disabled={busy || !effectiveTargetId} onClick={() => void attach()}>
            <Paperclip className="h-4 w-4" /> Attach file(s)
          </button>
        </div>
      )}

      <DataTable
        rows={data.attachments}
        rowKey={(a) => a.id}
        searchText={(a) => `${a.fileName} ${a.entityLabel} ${a.description} ${a.uploadedByName ?? ''}`}
        emptyTitle="No documents or photographs attached"
        emptyHint="Attached files are copied to local managed storage and verified with SHA-256 checksums."
        columns={[
          {
            key: 'file',
            header: 'File',
            sortValue: (a) => a.fileName,
            render: (a) => (
              <div>
                <div className="font-medium text-slate-900">{a.fileName}</div>
                {a.description && <div className="text-xs text-slate-500">{a.description}</div>}
              </div>
            )
          },
          {
            key: 'target',
            header: 'Linked to',
            render: (a) => <StatusBadge tone="slate">{a.entityLabel}</StatusBadge>
          },
          { key: 'size', header: 'Size', render: (a) => formatSize(a.sizeBytes) },
          {
            key: 'by',
            header: 'Uploaded',
            sortValue: (a) => a.uploadedAt,
            render: (a) => (
              <div className="text-xs text-slate-600">
                <div>{a.uploadedByName ?? 'Unknown'}</div>
                <div className="text-slate-400">{fmtDate(a.uploadedAt)}</div>
              </div>
            )
          },
          {
            key: 'act',
            header: '',
            className: 'text-right',
            render: (a) => (
              <div className="flex justify-end gap-1">
                <button className="btn-secondary btn-sm" onClick={() => void openFile(a)}>
                  <ExternalLink className="h-3.5 w-3.5" /> Open
                </button>
                {canUpload && (
                  <button className="btn-secondary btn-sm" title="Remove" onClick={() => setRemoveTarget(a)}>
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            )
          }
        ]}
      />

      {removeTarget && (
        <ConfirmDialog
          title="Remove attachment"
          danger
          requireReason
          confirmLabel="Remove"
          message={`Hide "${removeTarget.fileName}" from the project? The record and file are retained in storage for audit traceability.`}
          onCancel={() => setRemoveTarget(null)}
          onConfirm={async (reason) => {
            await call('attachments:remove', { id: removeTarget.id, reason })
            toast('success', 'Attachment removed')
            setRemoveTarget(null)
            reload()
            onChanged()
          }}
        />
      )}
    </div>
  )
}
