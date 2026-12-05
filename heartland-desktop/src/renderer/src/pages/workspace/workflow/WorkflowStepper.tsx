import clsx from 'clsx'
import { CheckCircle2, Clock, AlertCircle } from 'lucide-react'
import type { WorkflowStageSummary } from '@shared/workflow'

export function WorkflowStepper({
  stages,
  selectedStageNumber,
  onSelectStage
}: {
  stages: WorkflowStageSummary[]
  selectedStageNumber: number | null
  onSelectStage: (stageNumber: number | null) => void
}) {
  return (
    <div className="card p-3.5">
      <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">
          Project Execution Workflow Stages
        </span>
        <button
          type="button"
          onClick={() => onSelectStage(null)}
          className={clsx(
            'rounded px-2.5 py-1 text-xs font-medium transition-colors',
            selectedStageNumber === null
              ? 'bg-brand-600 text-white'
              : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
          )}
        >
          View All Stages
        </button>
      </div>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-6">
        {stages
          .filter((s) => s.stageKey !== 'ENGINEERING_ANALYSIS')
          .map((s, idx) => {
          const isSelected = selectedStageNumber === s.stageNumber
          const isComplete = s.totalCount > 0 && s.completedCount === s.totalCount
          const hasReview = s.awaitingReviewCount > 0
          const hasActive = s.inProgressCount > 0
          return (
            <button
              key={s.id}
              type="button"
              onClick={() => onSelectStage(s.stageNumber)}
              className={clsx(
                'flex flex-col justify-between rounded-lg border p-2.5 text-left transition-all',
                isSelected
                  ? 'border-brand-600 bg-brand-50/70 ring-1 ring-brand-600'
                  : isComplete
                    ? 'border-emerald-200 bg-emerald-50/40 hover:border-emerald-300'
                    : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50/70'
              )}
            >
              <div>
                <div className="flex items-center justify-between gap-1">
                  <span
                    className={clsx(
                      'inline-flex h-5 w-5 items-center justify-center rounded-full text-[11px] font-bold',
                      isComplete
                        ? 'bg-emerald-600 text-white'
                        : isSelected
                          ? 'bg-brand-600 text-white'
                          : hasActive || hasReview
                            ? 'bg-amber-100 text-amber-800'
                            : 'bg-slate-200 text-slate-700'
                    )}
                  >
                    {idx + 1}
                  </span>
                  {isComplete ? (
                    <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                  ) : hasReview ? (
                    <AlertCircle className="h-4 w-4 text-amber-600" />
                  ) : hasActive ? (
                    <Clock className="h-4 w-4 text-brand-600" />
                  ) : null}
                </div>
                <div className="mt-1.5 text-xs font-semibold leading-snug text-slate-900">{s.title}</div>
              </div>

              <div className="mt-2.5">
                <div className="mb-1 flex items-center justify-between text-[11px] text-slate-500">
                  <span>
                    {s.completedCount}/{s.totalCount}
                  </span>
                  <span className="font-medium text-slate-700">{s.progressPct}%</span>
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200">
                  <div
                    className={clsx(
                      'h-full rounded-full transition-all',
                      isComplete ? 'bg-emerald-500' : 'bg-brand-500'
                    )}
                    style={{ width: `${s.progressPct}%` }}
                  />
                </div>
                {s.awaitingReviewCount > 0 && (
                  <div className="mt-1 text-[10px] font-medium text-amber-700">
                    {s.awaitingReviewCount} awaiting review
                  </div>
                )}
              </div>
            </button>
          )
        })}
      </div>
    </div>
  )
}
