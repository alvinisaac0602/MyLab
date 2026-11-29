import { useState } from 'react'
import { ExternalLink, Link2, Plus, Trash2 } from 'lucide-react'
import {
  QMS_EVIDENCE_CATEGORIES,
  QMS_EVIDENCE_CATEGORY_LABELS,
  QMS_EVIDENCE_STATUSES,
  type ComplianceRequirementRecord,
  type EquipmentRecord,
  type QmsDocumentSummary,
  type QmsEvidenceCategory,
  type QmsEvidenceRecord,
  type QmsEvidenceStatus
} from '@shared/qms'
import { call } from '../../api'
import { useAuth } from '../../auth'
import { useAsync } from '../../hooks'
import { DataTable } from '../../components/DataTable'
import { Alert, Field, Modal, Spinner, StatusBadge, useToast } from '../../components/ui'

const EV_TONE: Record<QmsEvidenceStatus, 'green' | 'amber' | 'red' | 'slate'> = {
  APPROVED: 'green',
  DRAFT: 'amber',
  EXPIRED: 'red',
  ARCHIVED: 'slate'
}

export function EvidenceRepositoryTab() {
  const { can } = useAuth()
  const toast = useToast()
  const canManage = can('qms.evidence.manage')

  const [category, setCategory] = useState('')
  const [showCreate, setShowCreate] = useState(false)
  const [linkingEv, setLinkingEv] = useState<QmsEvidenceRecord | null>(null)

  const {
    data: items,
    loading,
    error,
    reload
  } = useAsync(
    () => call<QmsEvidenceRecord[]>('qms:evidence:list', { category: (category as QmsEvidenceCategory) || undefined }),
    [category]
  )

  return (
    <div className="space-y-4">
      <div className="card flex flex-wrap items-end justify-between gap-3 p-3.5">
        <div>
          <label className="label">Evidence Category</label>
          <select className="input w-64" value={category} onChange={(e) => setCategory(e.target.value)}>
            <option value="">All evidence categories</option>
            {QMS_EVIDENCE_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {QMS_EVIDENCE_CATEGORY_LABELS[c]}
              </option>
            ))}
          </select>
        </div>
        {canManage && (
          <button className="btn-primary btn-sm" onClick={() => setShowCreate(true)}>
            <Plus className="h-3.5 w-3.5" /> Add compliance evidence
          </button>
        )}
      </div>

      <Alert kind="info">
        Evidence records can support multiple ISO/IEC 17025 clauses, UNBS LRS requirements, and equipment assets simultaneously. Uploading evidence demonstrates document availability only—verify effectiveness separately in the Requirements Register.
      </Alert>

      {error && <Alert>{error}</Alert>}
      {loading && !items ? (
        <Spinner />
      ) : (
        <DataTable
          rows={items ?? []}
          rowKey={(e) => e.id}
          searchText={(e) => `${e.evidenceCode} ${e.title} ${e.notes} ${e.links.map((l) => l.targetCode).join(' ')}`}
          emptyTitle="No compliance evidence uploaded"
          emptyHint="Upload calibration certificates, training proofs, QC records or link controlled documents to requirements."
          columns={[
            {
              key: 'code',
              header: 'Evidence ID',
              sortValue: (e) => e.evidenceCode,
              render: (e) => <span className="font-mono text-xs font-semibold text-brand-700">{e.evidenceCode}</span>
            },
            {
              key: 'title',
              header: 'Title & Source',
              sortValue: (e) => e.title,
              render: (e) => (
                <div>
                  <div className="font-medium text-slate-900">{e.title}</div>
                  <div className="text-xs text-slate-500">
                    {QMS_EVIDENCE_CATEGORY_LABELS[e.category]}
                    {e.linkedDocumentNo ? ` · Linked Doc: ${e.linkedDocumentNo}` : ''}
                    {e.fileName ? ` · File: ${e.fileName}` : ''}
                  </div>
                </div>
              )
            },
            {
              key: 'status',
              header: 'Status',
              render: (e) => <StatusBadge tone={EV_TONE[e.approvalStatus]}>{e.approvalStatus}</StatusBadge>
            },
            {
              key: 'review',
              header: 'Review Date',
              render: (e) => <span className="text-xs text-slate-600">{e.reviewDate ?? '—'}</span>
            },
            {
              key: 'links',
              header: 'Mapped To',
              render: (e) => (
                <div className="flex max-w-xs flex-wrap gap-1">
                  {e.links.slice(0, 4).map((l) => (
                    <span key={l.id} className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] text-slate-700">
                      {l.targetCode}
                    </span>
                  ))}
                  {e.links.length > 4 && <span className="text-[10px] text-slate-400">+{e.links.length - 4} more</span>}
                  {e.links.length === 0 && <span className="text-xs text-amber-700">Unmapped</span>}
                </div>
              )
            },
            {
              key: 'actions',
              header: '',
              render: (e) => (
                <div className="flex gap-1.5">
                  {(e.fileName || e.linkedDocumentId || e.linkedCalibrationId) && (
                    <button
                      className="btn-secondary btn-sm"
                      onClick={() => void call('qms:evidence:openFile', { id: e.id }).catch((err) => toast('error', (err as Error).message))}
                    >
                      <ExternalLink className="h-3.5 w-3.5" /> Open
                    </button>
                  )}
                  {canManage && (
                    <button className="btn-secondary btn-sm" onClick={() => setLinkingEv(e)}>
                      <Link2 className="h-3.5 w-3.5" /> Map
                    </button>
                  )}
                </div>
              )
            }
          ]}
        />
      )}

      {showCreate && (
        <CreateEvidenceModal
          onClose={() => setShowCreate(false)}
          onCreated={() => {
            setShowCreate(false)
            reload()
          }}
        />
      )}

      {linkingEv && (
        <MapEvidenceModal
          ev={linkingEv}
          onClose={() => {
            setLinkingEv(null)
            reload()
          }}
        />
      )}
    </div>
  )
}

function CreateEvidenceModal({ onClose, onCreated }: { onClose: () => void; onCreated: () => void }) {
  const toast = useToast()
  const { data: reqs } = useAsync(() => call<ComplianceRequirementRecord[]>('qms:requirements:list', {}), [])
  const { data: docs } = useAsync(() => call<QmsDocumentSummary[]>('qms:documents:list', {}), [])
  const { data: equipment } = useAsync(() => call<EquipmentRecord[]>('qms:equipment:list', {}), [])

  const [evidenceCode, setEvidenceCode] = useState('')
  const [title, setTitle] = useState('')
  const [category, setCategory] = useState<QmsEvidenceCategory>('CALIBRATION_CERTIFICATE')
  const [approvalStatus, setApprovalStatus] = useState<QmsEvidenceStatus>('APPROVED')
  const [reviewDate, setReviewDate] = useState('')
  const [linkedDocumentId, setLinkedDocumentId] = useState('')
  const [selectedReqs, setSelectedReqs] = useState<number[]>([])
  const [selectedEqs, setSelectedEqs] = useState<number[]>([])
  const [notes, setNotes] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)

  const toggleReq = (id: number) => setSelectedReqs((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]))
  const toggleEq = (id: number) => setSelectedEqs((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]))

  const submit = async (attachFile: boolean) => {
    setBusy(true)
    setErr(null)
    try {
      await call('qms:evidence:create', {
        evidenceCode,
        title,
        category,
        approvalStatus,
        reviewDate: reviewDate || null,
        linkedDocumentId: linkedDocumentId ? Number(linkedDocumentId) : null,
        requirementIds: selectedReqs,
        equipmentIds: selectedEqs,
        notes,
        attachFile
      })
      toast('success', 'Compliance evidence recorded')
      onCreated()
    } catch (e) {
      setErr((e as Error).message)
      setBusy(false)
    }
  }

  return (
    <Modal
      title="Add Compliance Evidence"
      wide
      onClose={onClose}
      footer={
        <>
          <button className="btn-secondary" onClick={onClose}>
            Cancel
          </button>
          <button className="btn-secondary" disabled={busy || !evidenceCode.trim() || !title.trim()} onClick={() => void submit(false)}>
            Save without file
          </button>
          <button className="btn-primary" disabled={busy || !evidenceCode.trim() || !title.trim()} onClick={() => void submit(true)}>
            Save &amp; upload file
          </button>
        </>
      }
    >
      <div className="space-y-3 text-xs">
        <div className="grid grid-cols-3 gap-3">
          <Field label="Evidence Code">
            <input className="input" placeholder="e.g. EV-CAL-2026-01" value={evidenceCode} onChange={(e) => setEvidenceCode(e.target.value)} />
          </Field>
          <Field label="Category">
            <select className="input" value={category} onChange={(e) => setCategory(e.target.value as QmsEvidenceCategory)}>
              {QMS_EVIDENCE_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {QMS_EVIDENCE_CATEGORY_LABELS[c]}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Approval Status">
            <select className="input" value={approvalStatus} onChange={(e) => setApprovalStatus(e.target.value as QmsEvidenceStatus)}>
              {QMS_EVIDENCE_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </Field>
        </div>
        <Field label="Evidence Title">
          <input className="input" value={title} onChange={(e) => setTitle(e.target.value)} />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Link Controlled Document (optional)">
            <select className="input" value={linkedDocumentId} onChange={(e) => setLinkedDocumentId(e.target.value)}>
              <option value="">None</option>
              {(docs ?? []).map((d) => (
                <option key={d.id} value={d.id}>
                  {d.documentNumber} — {d.title}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Review / Expiry Date">
            <input className="input" type="date" value={reviewDate} onChange={(e) => setReviewDate(e.target.value)} />
          </Field>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <span className="label">Map to Standard Requirements</span>
            <div className="max-h-32 space-y-1 overflow-y-auto rounded border border-slate-200 p-2">
              {(reqs ?? []).map((r) => (
                <label key={r.id} className="flex cursor-pointer items-center gap-1.5 text-[11px]">
                  <input type="checkbox" checked={selectedReqs.includes(r.id)} onChange={() => toggleReq(r.id)} />
                  <span className="font-mono font-semibold text-brand-700">{r.clauseRef}</span>
                  <span className="truncate">{r.title}</span>
                </label>
              ))}
            </div>
          </div>
          <div>
            <span className="label">Map to Equipment (optional)</span>
            <div className="max-h-32 space-y-1 overflow-y-auto rounded border border-slate-200 p-2">
              {(equipment ?? []).map((eq) => (
                <label key={eq.id} className="flex cursor-pointer items-center gap-1.5 text-[11px]">
                  <input type="checkbox" checked={selectedEqs.includes(eq.id)} onChange={() => toggleEq(eq.id)} />
                  <span className="font-mono font-semibold">{eq.equipmentCode}</span>
                  <span className="truncate">{eq.name}</span>
                </label>
              ))}
              {(equipment ?? []).length === 0 && <div className="text-slate-400">No equipment registered.</div>}
            </div>
          </div>
        </div>
        <Field label="Notes">
          <textarea className="input" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} />
        </Field>
        {err && <Alert>{err}</Alert>}
      </div>
    </Modal>
  )
}

function MapEvidenceModal({ ev: initialEv, onClose }: { ev: QmsEvidenceRecord; onClose: () => void }) {
  const toast = useToast()
  const [ev, setEv] = useState(initialEv)
  const { data: reqs } = useAsync(() => call<ComplianceRequirementRecord[]>('qms:requirements:list', {}), [])
  const { data: equipment } = useAsync(() => call<EquipmentRecord[]>('qms:equipment:list', {}), [])
  const [targetType, setTargetType] = useState<'REQUIREMENT' | 'EQUIPMENT'>('REQUIREMENT')
  const [targetId, setTargetId] = useState<string>('')

  const addLink = async () => {
    if (!targetId) return
    try {
      const updated = await call<QmsEvidenceRecord>('qms:evidence:link', {
        evidenceId: ev.id,
        targetType,
        targetId: Number(targetId),
        targetCode: ''
      })
      setEv(updated)
      setTargetId('')
      toast('success', 'Evidence mapped')
    } catch (e) {
      toast('error', (e as Error).message)
    }
  }

  const removeLink = async (linkId: number) => {
    try {
      await call('qms:evidence:unlink', { linkId })
      setEv((p) => ({ ...p, links: p.links.filter((l) => l.id !== linkId) }))
    } catch (e) {
      toast('error', (e as Error).message)
    }
  }

  return (
    <Modal title={`Map Evidence — ${ev.evidenceCode}`} wide onClose={onClose}>
      <div className="space-y-4 text-xs">
        <div className="flex items-end gap-2 rounded border border-slate-200 bg-slate-50 p-3">
          <div>
            <label className="label">Target Type</label>
            <select className="input w-40" value={targetType} onChange={(e) => (setTargetType(e.target.value as 'REQUIREMENT' | 'EQUIPMENT'), setTargetId(''))}>
              <option value="REQUIREMENT">Requirement</option>
              <option value="EQUIPMENT">Equipment</option>
            </select>
          </div>
          <div className="flex-1">
            <label className="label">Select Record</label>
            <select className="input" value={targetId} onChange={(e) => setTargetId(e.target.value)}>
              <option value="">Choose…</option>
              {targetType === 'REQUIREMENT'
                ? (reqs ?? []).map((r) => (
                    <option key={r.id} value={r.id}>
                      [{r.frameworkCode}] {r.clauseRef} — {r.title}
                    </option>
                  ))
                : (equipment ?? []).map((eq) => (
                    <option key={eq.id} value={eq.id}>
                      {eq.equipmentCode} — {eq.name}
                    </option>
                  ))}
            </select>
          </div>
          <button className="btn-primary btn-sm" disabled={!targetId} onClick={() => void addLink()}>
            <Link2 className="h-3.5 w-3.5" /> Add link
          </button>
        </div>

        <ul className="divide-y divide-slate-200 rounded border border-slate-200">
          {ev.links.map((l) => (
            <li key={l.id} className="flex items-center justify-between px-3 py-2">
              <div>
                <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600">{l.targetType}</span>{' '}
                <span className="font-medium text-slate-900">{l.targetLabel}</span>
              </div>
              <button className="text-slate-400 hover:text-red-600" onClick={() => void removeLink(l.id)}>
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </li>
          ))}
          {ev.links.length === 0 && <li className="py-4 text-center text-slate-400">No mappings yet.</li>}
        </ul>
      </div>
    </Modal>
  )
}
