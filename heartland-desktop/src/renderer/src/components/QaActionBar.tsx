import { useState } from 'react'
import { CheckCircle2, Eye, Loader2, RotateCcw, Send, XCircle } from 'lucide-react'
import type { TestWorkflowStatus } from '@shared/lab'
import type { ApprovalRecord, QaTestCategory } from '@shared/qa'
import { QA_ACTION_LABELS } from '@shared/qa'
import { call } from '../api'
import { useAuth } from '../auth'
import { useAsync } from '../hooks'
import { Alert, Field, Modal, StatusBadge, fmtDate, useToast } from './ui'

export function QaActionBar({
  testCategory,
  testId,
  status,
  readOnly,
  onChanged
}: {
  testCategory: QaTestCategory
  testId: number
  status: TestWorkflowStatus
  readOnly: boolean
  onChanged: () => void
}) {
  const { user, can } = useAuth()
  const toast = useToast()
  const { data: history, reload } = useAsync(
    () => call<ApprovalRecord[]>('qa:history', { testCategory, testId }),
    [testCategory, testId, status]
  )

  const [modal, setModal] = useState<'review' | 'correction' | 'approve' | 'release' | 'reopen' | null>(null)
  const [comments, setComments] = useState('')
  const [selfException, setSelfException] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const openModal = (kind: typeof modal) => {
    setComments('')
    setSelfException(false)
    setErr(null)
    setModal(kind)
  }

  const runAction = async () => {
    if (!modal) return
    setBusy(true)
    setErr(null)
    try {
      if (modal === 'review') {
        await call('qa:startReview', { testCategory, testId, comments })
        toast('success', 'Review started')
      } else if (modal === 'correction') {
        await call('qa:requestCorrection', { testCategory, testId, comments })
        toast('success', 'Correction requested')
      } else if (modal === 'approve') {
        await call('qa:approve', { testCategory, testId, comments, selfApprovalException: selfException })
        toast('success', 'Test approved')
      } else if (modal === 'release') {
        await call('qa:release', { testCategory, testId, comments })
        toast('success', 'Test released')
      } else if (modal === 'reopen') {
        await call('qa:reopen', { testCategory, testId, reason: comments })
        toast('success', 'Test reopened for revision')
      }
      setModal(null)
      reload()
      onChanged()
    } catch (e) {
      setErr((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const canReview = !readOnly && can('results.review') && status === 'SUBMITTED'
  const canCorrect = !readOnly && can('results.requestCorrection') && (status === 'SUBMITTED' || status === 'UNDER_REVIEW')
  const canApprove = !readOnly && can('results.approve') && (status === 'SUBMITTED' || status === 'UNDER_REVIEW')
  const canRelease = !readOnly && can('reports.approve') && status === 'APPROVED'
  const canReopen = !readOnly && can('reports.approve') && (status === 'APPROVED' || status === 'RELEASED')

  const showActions = canReview || canCorrect || canApprove || canRelease || canReopen

  const latestCorrection = history?.find((h) => h.action === 'CORRECTION_REQUESTED' || h.action === 'REOPENED')

  return (
    <div className="space-y-4">
      {status === 'CORRECTION_REQUESTED' && latestCorrection && (
        <Alert kind="warning">
          <b>{QA_ACTION_LABELS[latestCorrection.action]}</b> by {latestCorrection.actedByName}: {latestCorrection.comments}
        </Alert>
      )}

      {showActions && (
        <div className="card flex flex-wrap items-center justify-between gap-3 bg-slate-50/70 p-4">
          <div className="text-sm font-medium text-slate-700">Quality assurance & approval actions</div>
          <div className="flex flex-wrap gap-2">
            {canReview && (
              <button className="btn-secondary btn-sm" onClick={() => openModal('review')}>
                <Eye className="h-3.5 w-3.5" /> Start review
              </button>
            )}
            {canCorrect && (
              <button className="btn-danger btn-sm" onClick={() => openModal('correction')}>
                <XCircle className="h-3.5 w-3.5" /> Request correction
              </button>
            )}
            {canApprove && (
              <button className="btn-primary btn-sm" onClick={() => openModal('approve')}>
                <CheckCircle2 className="h-3.5 w-3.5" /> Approve results
              </button>
            )}
            {canRelease && (
              <button className="btn-primary btn-sm" onClick={() => openModal('release')}>
                <Send className="h-3.5 w-3.5" /> Release
              </button>
            )}
            {canReopen && (
              <button className="btn-secondary btn-sm" onClick={() => openModal('reopen')}>
                <RotateCcw className="h-3.5 w-3.5" /> Reopen for revision
              </button>
            )}
          </div>
        </div>
      )}

      <div className="card p-4">
        <h3 className="mb-2 text-sm font-semibold text-slate-900">Approval & review log</h3>
        {!history || history.length === 0 ? (
          <p className="text-xs text-slate-500">No review or approval events recorded yet.</p>
        ) : (
          <ul className="divide-y divide-slate-100 text-xs">
            {history.map((h) => (
              <li key={h.id} className="flex items-start justify-between gap-4 py-2">
                <div>
                  <span className="font-semibold text-slate-900">{QA_ACTION_LABELS[h.action]}</span> ·{' '}
                  <span className="text-slate-600">
                    {h.fromStatus} → {h.toStatus}
                  </span>
                  {h.selfApprovalException && (
                    <span className="ml-2">
                      <StatusBadge tone="amber">Self-approval exception</StatusBadge>
                    </span>
                  )}
                  {h.comments && <div className="mt-0.5 text-slate-700">{h.comments}</div>}
                </div>
                <div className="whitespace-nowrap text-right text-slate-400">
                  <div>{h.actedByName}</div>
                  <div>{fmtDate(h.actedAt)}</div>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      {modal && (
        <Modal
          title={
            modal === 'review'
              ? 'Start engineering review'
              : modal === 'correction'
                ? 'Request correction'
                : modal === 'approve'
                  ? 'Approve test results'
                  : modal === 'release'
                    ? 'Release approved results'
                    : 'Reopen approved test for revision'
          }
          onClose={() => setModal(null)}
          footer={
            <>
              <button className="btn-secondary" onClick={() => setModal(null)} disabled={busy}>
                Cancel
              </button>
              <button
                className={modal === 'correction' || modal === 'reopen' ? 'btn-danger' : 'btn-primary'}
                disabled={
                  busy ||
                  ((modal === 'correction' || modal === 'reopen') && comments.trim().length < 5) ||
                  (modal === 'approve' && selfException && comments.trim().length < 5)
                }
                onClick={() => void runAction()}
              >
                {busy && <Loader2 className="h-4 w-4 animate-spin" />} Confirm
              </button>
            </>
          }
        >
          <div className="space-y-3">
            <Field
              label={
                modal === 'correction' || modal === 'reopen'
                  ? 'Reason / technical comments (min 5 characters)'
                  : 'Technical comments (optional)'
              }
            >
              <textarea
                className="input"
                rows={3}
                value={comments}
                onChange={(e) => setComments(e.target.value)}
                autoFocus
              />
            </Field>
            {modal === 'approve' && user?.role === 'DIRECTOR' && (
              <label className="flex items-start gap-2 rounded border border-amber-200 bg-amber-50 p-2.5 text-xs text-amber-900">
                <input
                  type="checkbox"
                  checked={selfException}
                  onChange={(e) => setSelfException(e.target.checked)}
                />
                <span>
                  Invoke authorized Director self-approval exception (only if you entered or submitted these measurements; requires justification above).
                </span>
              </label>
            )}
            {err && <Alert>{err}</Alert>}
          </div>
        </Modal>
      )}
    </div>
  )
}
