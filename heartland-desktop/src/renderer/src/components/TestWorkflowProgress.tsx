import { Link } from 'react-router-dom'
import { CheckCircle2, Circle, AlertTriangle } from 'lucide-react'
import clsx from 'clsx'
import type { TestWorkflowStatus } from '@shared/lab'

export function TestWorkflowProgress({
  status,
  hasMeasurements,
  hasResult,
  isStale,
  hasErrors,
  canEdit,
  canSubmit,
  canReview,
  canGenerateReport,
  projectId
}: {
  status: TestWorkflowStatus
  hasMeasurements: boolean
  hasResult: boolean
  isStale: boolean
  hasErrors: boolean
  canEdit: boolean
  canSubmit: boolean
  canReview: boolean
  canGenerateReport: boolean
  projectId: number
}) {
  const isApproved = status === 'APPROVED' || status === 'RELEASED'
  const isReviewing = status === 'UNDER_REVIEW'
  const isSubmitted = status === 'SUBMITTED' || isReviewing || isApproved
  const isCalculated = hasResult && !isStale && !hasErrors

  const steps = [
    { label: 'Enter Results', done: hasMeasurements && (isCalculated || isSubmitted || isApproved), active: !hasMeasurements || status === 'CORRECTION_REQUESTED' },
    { label: 'Calculated', done: isCalculated || isSubmitted || isApproved, active: hasMeasurements && !isCalculated && !isSubmitted && !isApproved },
    { label: 'Submitted', done: isSubmitted || isApproved, active: isCalculated && status === 'DRAFT' },
    { label: 'Review', done: isApproved, active: status === 'SUBMITTED' || status === 'UNDER_REVIEW' },
    { label: 'Approved', done: isApproved, active: false }
  ]

  const guidance = (() => {
    if (status === 'CORRECTION_REQUESTED') {
      return canEdit
        ? 'Changes requested by an engineer. Update the measurements below, save to recalculate, and resubmit.'
        : 'Correction requested — waiting for updated test measurements.'
    }
    if (isApproved) {
      return canGenerateReport
        ? 'Approved and locked. You can generate an engineering report or certificate from the Project Reports section.'
        : 'This test is approved and complete.'
    }
    if (status === 'SUBMITTED' || status === 'UNDER_REVIEW') {
      return canReview
        ? 'Ready for your engineering review below — verify calculations and Approve or Request Correction.'
        : 'Submitted for engineering review. Measurements are locked while under review.'
    }
    if (!hasMeasurements) {
      return canEdit
        ? 'Enter your test measurements below and click Save — calculations run automatically.'
        : 'Waiting for laboratory or field measurements to be entered.'
    }
    if (hasErrors) {
      return 'Fix the highlighted validation errors above and save again.'
    }
    if (isStale) {
      return 'Measurements were updated — click Recalculate to refresh results.'
    }
    if (canSubmit && isCalculated) {
      return 'Results calculated cleanly. Review the output below and click "Submit for Review" when ready.'
    }
    return 'Calculated results are ready.'
  })()

  return (
    <div className="card space-y-2.5 p-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
          {steps.map((step, idx) => (
            <div key={step.label} className="flex items-center gap-1.5">
              <div
                className={clsx(
                  'inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium',
                  step.done
                    ? 'bg-emerald-50 text-emerald-800'
                    : step.active
                      ? 'bg-brand-50 font-semibold text-brand-800 ring-1 ring-brand-200'
                      : 'bg-slate-100 text-slate-500'
                )}
              >
                {step.done ? (
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                ) : hasErrors && step.active ? (
                  <AlertTriangle className="h-3.5 w-3.5 text-rose-600" />
                ) : (
                  <Circle className={clsx('h-3 w-3', step.active ? 'fill-brand-600 text-brand-600' : 'text-slate-400')} />
                )}
                <span>{step.label}</span>
              </div>
              {idx < steps.length - 1 && <span className="text-slate-300">→</span>}
            </div>
          ))}
        </div>

        {isApproved && canGenerateReport && (
          <Link to={`/projects/${projectId}?tab=reports`} className="text-xs font-semibold text-brand-700 hover:underline">
            Go to Project Reports →
          </Link>
        )}
      </div>

      <p className="text-xs text-slate-600">{guidance}</p>
    </div>
  )
}
