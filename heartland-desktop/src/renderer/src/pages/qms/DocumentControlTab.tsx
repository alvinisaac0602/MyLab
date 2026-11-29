import { useState } from 'react'
import { CheckCircle2, Eye, ExternalLink, FilePlus2, FileText, Plus, Upload } from 'lucide-react'
import {
  QMS_DISTRIBUTION_SCOPES,
  QMS_DISTRIBUTION_SCOPE_LABELS,
  QMS_DOCUMENT_CATEGORIES,
  QMS_DOCUMENT_CATEGORY_LABELS,
  QMS_REVISION_STATUSES,
  QMS_REVISION_STATUS_LABELS,
  type QmsDistributionScope,
  type QmsDocumentCategory,
  type QmsDocumentDetail,
  type QmsDocumentSummary,
  type QmsRevisionStatus
} from '@shared/qms'
import { call } from '../../api'
import { useAuth } from '../../auth'
import { useAsync } from '../../hooks'
import { DataTable } from '../../components/DataTable'
import { Alert, Field, Modal, Spinner, StatusBadge, fmtDate, useToast } from '../../components/ui'

const REV_TONE: Record<QmsRevisionStatus, 'slate' | 'blue' | 'amber' | 'green' | 'red'> = {
  DRAFT: 'slate',
  SUBMITTED_FOR_REVIEW: 'blue',
  REVIEWED: 'amber',
  APPROVED: 'blue',
  PUBLISHED: 'green',
  SUPERSEDED: 'slate',
  WITHDRAWN: 'red'
}

export function DocumentControlTab() {
  const { can } = useAuth()
  const toast = useToast()
  const canManage = can('qms.documents.manage')
  const canApprove = can('qms.documents.approve')

  const [category, setCategory] = useState('')
  const [status, setStatus] = useState('')
  const [showCreate, setShowCreate] = useState(false)
  const [activeDocId, setActiveDocId] = useState<number | null>(null)
  const [pdfPreview, setPdfPreview] = useState<{ fileName: string; base64: string } | null>(null)

  const {
    data: docs,
    loading,
    error,
    reload
  } = useAsync(
    () =>
      call<QmsDocumentSummary[]>('qms:documents:list', {
        category: (category as QmsDocumentCategory) || undefined,
        status: status || undefined
      }),
    [category, status]
  )

  const previewPdf = async (revisionId: number) => {
    try {
      const res = await call<{ fileName: string; base64: string }>('qms:documents:previewFile', { id: revisionId })
      setPdfPreview(res)
    } catch (e) {
      toast('error', (e as Error).message)
    }
  }

  return (
    <div className="space-y-4">
      <div className="card flex flex-wrap items-end justify-between gap-3 p-3.5">
        <div className="flex flex-wrap gap-3">
          <div>
            <label className="label">Document Category</label>
            <select className="input w-64" value={category} onChange={(e) => setCategory(e.target.value)}>
              <option value="">All categories</option>
              {QMS_DOCUMENT_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {QMS_DOCUMENT_CATEGORY_LABELS[c]}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="label">Workflow Status</label>
            <select className="input w-48" value={status} onChange={(e) => setStatus(e.target.value)}>
              <option value="">All statuses</option>
              {QMS_REVISION_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {QMS_REVISION_STATUS_LABELS[s]}
                </option>
              ))}
            </select>
          </div>
        </div>
        {canManage && (
          <button className="btn-primary btn-sm" onClick={() => setShowCreate(true)}>
            <Plus className="h-3.5 w-3.5" /> New controlled document
          </button>
        )}
      </div>

      {error && <Alert>{error}</Alert>}
      {loading && !docs ? (
        <Spinner />
      ) : (
        <DataTable
          rows={docs ?? []}
          rowKey={(d) => d.id}
          searchText={(d) => `${d.documentNumber} ${d.title} ${d.department} ${d.ownerName ?? ''}`}
          emptyTitle="No controlled documents"
          emptyHint="Create Quality Manual sections, SOPs, work instructions, calibration procedures and controlled forms here."
          columns={[
            {
              key: 'docNo',
              header: 'Document No.',
              sortValue: (d) => d.documentNumber,
              render: (d) => <span className="font-mono text-xs font-semibold text-brand-700">{d.documentNumber}</span>
            },
            {
              key: 'title',
              header: 'Title',
              sortValue: (d) => d.title,
              render: (d) => (
                <div>
                  <div className="font-medium text-slate-900">{d.title}</div>
                  <div className="text-xs text-slate-500">
                    {QMS_DOCUMENT_CATEGORY_LABELS[d.category]} · {d.department}
                  </div>
                </div>
              )
            },
            {
              key: 'ver',
              header: 'Latest Revision',
              render: (d) => (
                <div className="text-xs">
                  <div className="font-mono font-semibold text-slate-800">{d.latestVersionLabel ?? '—'}</div>
                  {d.publishedVersionLabel && d.publishedVersionLabel !== d.latestVersionLabel && (
                    <div className="text-emerald-700">Published: {d.publishedVersionLabel}</div>
                  )}
                </div>
              )
            },
            {
              key: 'status',
              header: 'Status',
              sortValue: (d) => d.latestStatus ?? '',
              render: (d) =>
                d.latestStatus ? (
                  <StatusBadge tone={REV_TONE[d.latestStatus]}>{QMS_REVISION_STATUS_LABELS[d.latestStatus]}</StatusBadge>
                ) : (
                  '—'
                )
            },
            {
              key: 'review',
              header: 'Review Date',
              render: (d) => <span className="text-xs text-slate-600">{d.reviewDate ?? '—'}</span>
            },
            {
              key: 'acks',
              header: 'Read Acks',
              render: (d) => (
                <div className="text-xs">
                  <span className="font-medium text-slate-700">{d.acknowledgementCount}</span>
                  {d.publishedRevisionId && !d.acknowledgedByCurrentUser && (
                    <span className="ml-1.5 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800">
                      Action needed
                    </span>
                  )}
                </div>
              )
            },
            {
              key: 'actions',
              header: '',
              render: (d) => (
                <button className="btn-secondary btn-sm" onClick={() => setActiveDocId(d.id)}>
                  <FileText className="h-3.5 w-3.5" /> Open
                </button>
              )
            }
          ]}
        />
      )}

      {showCreate && (
        <CreateDocModal
          onClose={() => setShowCreate(false)}
          onCreated={(docId) => {
            setShowCreate(false)
            setActiveDocId(docId)
            reload()
          }}
        />
      )}

      {activeDocId != null && (
        <DocDetailModal
          docId={activeDocId}
          canManage={canManage}
          canApprove={canApprove}
          onPreviewPdf={previewPdf}
          onClose={() => {
            setActiveDocId(null)
            reload()
          }}
        />
      )}

      {pdfPreview && (
        <Modal title={`Document Preview — ${pdfPreview.fileName}`} wide onClose={() => setPdfPreview(null)}>
          <iframe
            title={pdfPreview.fileName}
            src={`data:application/pdf;base64,${pdfPreview.base64}`}
            className="h-[72vh] w-full rounded border border-slate-200"
          />
        </Modal>
      )}
    </div>
  )
}

function CreateDocModal({ onClose, onCreated }: { onClose: () => void; onCreated: (docId: number) => void }) {
  const toast = useToast()
  const [documentNumber, setDocumentNumber] = useState('')
  const [title, setTitle] = useState('')
  const [category, setCategory] = useState<QmsDocumentCategory>('SOP')
  const [department, setDepartment] = useState('Quality')
  const [distributionScope, setDistributionScope] = useState<QmsDistributionScope>('ALL_STAFF')
  const [versionLabel, setVersionLabel] = useState('Rev 1.0')
  const [reviewDate, setReviewDate] = useState('')
  const [changeDescription, setChangeDescription] = useState('Initial controlled release draft')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)

  const submit = async () => {
    setBusy(true)
    setErr(null)
    try {
      const created = await call<QmsDocumentDetail>('qms:documents:create', {
        documentNumber,
        title,
        category,
        department,
        distributionScope,
        versionLabel,
        reviewDate: reviewDate || null,
        changeDescription
      })
      toast('success', `Created ${created.documentNumber}`)
      onCreated(created.id)
    } catch (e) {
      setErr((e as Error).message)
      setBusy(false)
    }
  }

  return (
    <Modal
      title="New Controlled Document"
      wide
      onClose={onClose}
      footer={
        <>
          <button className="btn-secondary" onClick={onClose}>
            Cancel
          </button>
          <button className="btn-primary" disabled={busy || !documentNumber.trim() || !title.trim()} onClick={submit}>
            Create draft
          </button>
        </>
      }
    >
      <div className="space-y-3">
        <div className="grid grid-cols-2 gap-3">
          <Field label="Document Number">
            <input className="input" placeholder="e.g. HEL/QM/01 or HEL/SOP/12" value={documentNumber} onChange={(e) => setDocumentNumber(e.target.value)} />
          </Field>
          <Field label="Category">
            <select className="input" value={category} onChange={(e) => setCategory(e.target.value as QmsDocumentCategory)}>
              {QMS_DOCUMENT_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {QMS_DOCUMENT_CATEGORY_LABELS[c]}
                </option>
              ))}
            </select>
          </Field>
        </div>
        <Field label="Document Title">
          <input className="input" value={title} onChange={(e) => setTitle(e.target.value)} />
        </Field>
        <div className="grid grid-cols-3 gap-3">
          <Field label="Department">
            <input className="input" value={department} onChange={(e) => setDepartment(e.target.value)} />
          </Field>
          <Field label="Distribution">
            <select className="input" value={distributionScope} onChange={(e) => setDistributionScope(e.target.value as QmsDistributionScope)}>
              {QMS_DISTRIBUTION_SCOPES.map((s) => (
                <option key={s} value={s}>
                  {QMS_DISTRIBUTION_SCOPE_LABELS[s]}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Initial Version">
            <input className="input" value={versionLabel} onChange={(e) => setVersionLabel(e.target.value)} />
          </Field>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Next Scheduled Review Date">
            <input className="input" type="date" value={reviewDate} onChange={(e) => setReviewDate(e.target.value)} />
          </Field>
          <Field label="Change Summary">
            <input className="input" value={changeDescription} onChange={(e) => setChangeDescription(e.target.value)} />
          </Field>
        </div>
        {err && <Alert>{err}</Alert>}
      </div>
    </Modal>
  )
}

function DocDetailModal({
  docId,
  canManage,
  canApprove,
  onPreviewPdf,
  onClose
}: {
  docId: number
  canManage: boolean
  canApprove: boolean
  onPreviewPdf: (revisionId: number) => void
  onClose: () => void
}) {
  const toast = useToast()
  const { data: doc, loading, error, reload } = useAsync(() => call<QmsDocumentDetail>('qms:documents:get', { id: docId }), [docId])
  const [newRevOpen, setNewRevOpen] = useState(false)
  const [newVer, setNewVer] = useState('')
  const [newReason, setNewReason] = useState('')
  const [newReviewDate, setNewReviewDate] = useState('')
  const [busy, setBusy] = useState(false)

  const latest = doc?.revisions[0]
  const canStartNewRev =
    canManage &&
    latest &&
    (latest.status === 'PUBLISHED' || latest.status === 'WITHDRAWN' || latest.status === 'SUPERSEDED')

  const runAction = async (
    revisionId: number,
    action: 'SUBMIT_FOR_REVIEW' | 'MARK_REVIEWED' | 'APPROVE' | 'PUBLISH' | 'WITHDRAW'
  ) => {
    setBusy(true)
    try {
      await call('qms:documents:transition', { revisionId, action })
      toast('success', `Document revision updated (${action.replace(/_/g, ' ').toLowerCase()})`)
      reload()
    } catch (e) {
      toast('error', (e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const attachFile = async (revisionId: number) => {
    setBusy(true)
    try {
      const res = await call<QmsDocumentDetail | null>('qms:documents:attachFile', { id: revisionId })
      if (res) {
        toast('success', 'File attached to draft revision')
        reload()
      }
    } catch (e) {
      toast('error', (e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const createRevision = async () => {
    if (!doc) return
    setBusy(true)
    try {
      await call('qms:documents:createRevision', {
        documentId: doc.id,
        versionLabel: newVer || `Rev ${(doc.latestRevisionNo ?? 1) + 1}.0`,
        changeDescription: newReason,
        reviewDate: newReviewDate || null
      })
      toast('success', 'New draft revision created')
      setNewRevOpen(false)
      setNewVer('')
      setNewReason('')
      reload()
    } catch (e) {
      toast('error', (e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const acknowledge = async (revisionId: number) => {
    setBusy(true)
    try {
      await call('qms:documents:acknowledge', { revisionId })
      toast('success', 'Read acknowledgement recorded')
      reload()
    } catch (e) {
      toast('error', (e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal title={doc ? `${doc.documentNumber} — ${doc.title}` : 'Controlled Document'} wide onClose={onClose}>
      {loading && !doc && <Spinner />}
      {error && <Alert>{error}</Alert>}
      {doc && (
        <div className="space-y-4 text-xs">
          <div className="grid grid-cols-3 gap-2 rounded border border-slate-200 bg-slate-50 p-3">
            <div>
              <span className="text-slate-500">Category:</span>{' '}
              <span className="font-semibold text-slate-900">{QMS_DOCUMENT_CATEGORY_LABELS[doc.category]}</span>
            </div>
            <div>
              <span className="text-slate-500">Department:</span>{' '}
              <span className="font-semibold text-slate-900">{doc.department}</span>
            </div>
            <div>
              <span className="text-slate-500">Distribution:</span>{' '}
              <span className="font-semibold text-slate-900">{QMS_DISTRIBUTION_SCOPE_LABELS[doc.distributionScope]}</span>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className="text-sm font-semibold text-slate-900">Revision History &amp; Controlled Workflow</h4>
            <div className="flex gap-2">
              {doc.publishedRevisionId && !doc.acknowledgedByCurrentUser && (
                <button
                  className="btn-primary btn-sm"
                  disabled={busy}
                  onClick={() => void acknowledge(doc.publishedRevisionId!)}
                >
                  <CheckCircle2 className="h-3.5 w-3.5" /> Acknowledge Published Version
                </button>
              )}
              {canStartNewRev && (
                <button className="btn-secondary btn-sm" onClick={() => setNewRevOpen((v) => !v)}>
                  <FilePlus2 className="h-3.5 w-3.5" /> Create New Revision
                </button>
              )}
            </div>
          </div>

          {newRevOpen && (
            <div className="space-y-2 rounded border border-brand-200 bg-brand-50/40 p-3">
              <div className="grid grid-cols-2 gap-2">
                <Field label="New Version Label">
                  <input
                    className="input"
                    placeholder={`Rev ${(doc.latestRevisionNo ?? 1) + 1}.0`}
                    value={newVer}
                    onChange={(e) => setNewVer(e.target.value)}
                  />
                </Field>
                <Field label="Next Review Date">
                  <input className="input" type="date" value={newReviewDate} onChange={(e) => setNewReviewDate(e.target.value)} />
                </Field>
              </div>
              <Field label="Description of Change (required)">
                <input className="input" value={newReason} onChange={(e) => setNewReason(e.target.value)} />
              </Field>
              <div className="flex justify-end gap-2">
                <button className="btn-secondary btn-sm" onClick={() => setNewRevOpen(false)}>
                  Cancel
                </button>
                <button
                  className="btn-primary btn-sm"
                  disabled={busy || newReason.trim().length < 3}
                  onClick={() => void createRevision()}
                >
                  Start Draft Revision
                </button>
              </div>
            </div>
          )}

          <div className="space-y-2">
            {doc.revisions.map((r) => (
              <div key={r.id} className="rounded border border-slate-200 bg-white p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="font-mono font-bold text-slate-900">
                      Rev #{r.revisionNo} ({r.versionLabel})
                    </span>
                    <StatusBadge tone={REV_TONE[r.status]}>{QMS_REVISION_STATUS_LABELS[r.status]}</StatusBadge>
                    {r.effectiveDate && <span className="text-slate-500">Effective: {r.effectiveDate}</span>}
                    {r.reviewDate && <span className="text-slate-500">Review: {r.reviewDate}</span>}
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {canManage && r.status === 'DRAFT' && (
                      <>
                        <button className="btn-secondary btn-sm" disabled={busy} onClick={() => void attachFile(r.id)}>
                          <Upload className="h-3 w-3" /> {r.fileName ? 'Replace File' : 'Attach File'}
                        </button>
                        <button
                          className="btn-primary btn-sm"
                          disabled={busy}
                          onClick={() => void runAction(r.id, 'SUBMIT_FOR_REVIEW')}
                        >
                          Submit for Review
                        </button>
                      </>
                    )}
                    {canManage && r.status === 'SUBMITTED_FOR_REVIEW' && (
                      <button className="btn-secondary btn-sm" disabled={busy} onClick={() => void runAction(r.id, 'MARK_REVIEWED')}>
                        Mark Reviewed
                      </button>
                    )}
                    {canApprove && (r.status === 'SUBMITTED_FOR_REVIEW' || r.status === 'REVIEWED') && (
                      <button className="btn-primary btn-sm" disabled={busy} onClick={() => void runAction(r.id, 'APPROVE')}>
                        Approve
                      </button>
                    )}
                    {canApprove && r.status === 'APPROVED' && (
                      <button className="btn-primary btn-sm" disabled={busy} onClick={() => void runAction(r.id, 'PUBLISH')}>
                        Publish
                      </button>
                    )}
                    {canApprove && r.status !== 'WITHDRAWN' && r.status !== 'SUPERSEDED' && (
                      <button className="btn-secondary btn-sm text-red-700" disabled={busy} onClick={() => void runAction(r.id, 'WITHDRAW')}>
                        Withdraw
                      </button>
                    )}
                    {r.fileName && r.mimeType === 'application/pdf' && (
                      <button className="btn-secondary btn-sm" onClick={() => onPreviewPdf(r.id)}>
                        <Eye className="h-3 w-3" /> Preview PDF
                      </button>
                    )}
                    {r.fileName && (
                      <button
                        className="btn-secondary btn-sm"
                        onClick={() => void call('qms:documents:openFile', { id: r.id })}
                      >
                        <ExternalLink className="h-3 w-3" /> Open ({r.fileName})
                      </button>
                    )}
                  </div>
                </div>
                <p className="mt-1 text-slate-600">{r.changeDescription || '—'}</p>
                <div className="mt-1.5 flex flex-wrap gap-x-4 text-[11px] text-slate-400">
                  <span>Prepared: {r.preparedByName ?? '—'} ({fmtDate(r.preparedAt)})</span>
                  {r.reviewedByName && <span>Reviewed: {r.reviewedByName}</span>}
                  {r.approvedByName && <span>Approved: {r.approvedByName}</span>}
                  {r.publishedByName && <span>Published: {r.publishedByName}</span>}
                </div>
              </div>
            ))}
          </div>

          <div>
            <h4 className="mb-1.5 text-sm font-semibold text-slate-900">
              Personnel Read Acknowledgements ({doc.acknowledgements.length})
            </h4>
            {doc.acknowledgements.length === 0 ? (
              <div className="rounded border border-slate-200 bg-slate-50 px-3 py-2 text-slate-500">
                No read acknowledgements recorded yet.
              </div>
            ) : (
              <ul className="divide-y divide-slate-200 rounded border border-slate-200">
                {doc.acknowledgements.map((a) => (
                  <li key={a.id} className="flex items-center justify-between px-3 py-1.5">
                    <span>
                      <span className="font-medium text-slate-900">{a.fullName}</span> ({a.username} · {a.role})
                    </span>
                    <span className="text-slate-400">{fmtDate(a.acknowledgedAt)}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}
    </Modal>
  )
}
