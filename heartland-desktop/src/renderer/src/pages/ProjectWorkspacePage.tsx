import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import {
  Archive,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Clock,
  CloudOff,
  FileText,
  Layers,
  Pencil,
  RefreshCw,
  RotateCcw,
  ShieldAlert
} from 'lucide-react'
import clsx from 'clsx'
import type { FieldTestTypeCode } from '@shared/field'
import type { ImplementedLabTestCode } from '@shared/lab'
import type { ProjectDetail } from '@shared/types'
import type { ProjectActivityRecord, ProjectWorkflowDashboard, SyncExportBatch } from '@shared/workflow'
import { call } from '../api'
import { useAuth } from '../auth'
import { useAsync } from '../hooks'
import { ProgressBar, ProjectStatusBadge } from '../components/ProjectParts'
import { Alert, ConfirmDialog, Spinner, StatusBadge, fmtDate, useToast } from '../components/ui'
import { ProjectFormModal } from './workspace/ProjectFormModal'
import { LocationsTab } from './workspace/LocationsTab'
import { BoreholesTab } from './workspace/BoreholesTab'
import { SamplesTab } from './workspace/SamplesTab'
import { DocumentsTab } from './workspace/DocumentsTab'
import { ActivityTab } from './workspace/ActivityTab'
import { LabTestsTab } from './workspace/LabTestsTab'
import { FieldTestsTab } from './workspace/FieldTestsTab'
import { AnalysisTab } from './workspace/AnalysisTab'
import { QaTab } from './workspace/QaTab'
import { ReportsTab } from './workspace/ReportsTab'
import { FieldTestCreateModal } from './field/FieldTestCreateModal'
import { LabTestCreateModal } from './lab/LabTestCreateModal'
import { WorkflowStepper } from './workspace/workflow/WorkflowStepper'
import { WorkflowActivityList } from './workspace/workflow/WorkflowActivityList'
import { ActivityFormModal } from './workspace/workflow/ActivityFormModal'
import { ActivityDetailModal } from './workspace/workflow/ActivityDetailModal'
import { ProjectSetupStagePanel } from './workspace/workflow/ProjectSetupStagePanel'

type SecondaryModuleId =
  | 'workflow'
  | 'site'
  | 'field'
  | 'boreholes'
  | 'samples'
  | 'lab'
  | 'qa'
  | 'analysis'
  | 'documents'
  | 'reports'
  | 'activity'

const SECONDARY_MODULES: { id: SecondaryModuleId; label: string }[] = [
  { id: 'workflow', label: 'Workflow Dashboard' },
  { id: 'site', label: 'Site Information' },
  { id: 'field', label: 'Field Investigations' },
  { id: 'boreholes', label: 'Boreholes' },
  { id: 'samples', label: 'Sample Register' },
  { id: 'lab', label: 'Laboratory Tests' },
  { id: 'qa', label: 'Quality Assurance' },
  { id: 'analysis', label: 'Engineering Analysis' },
  { id: 'documents', label: 'Documents' },
  { id: 'reports', label: 'Reports' },
  { id: 'activity', label: 'Activity History' }
]

export function ProjectWorkspacePage() {
  const { id } = useParams()
  const projectId = Number(id)
  const navigate = useNavigate()
  const { can } = useAuth()
  const toast = useToast()

  const [activeModule, setActiveModule] = useState<SecondaryModuleId>('workflow')
  const [selectedStageNumber, setSelectedStageNumber] = useState<number | null>(1)
  const [stageSubView, setStageSubView] = useState<Record<number, string>>({
    1: 'setup',
    2: 'field',
    7: 'reports'
  })

  const [editing, setEditing] = useState(false)
  const [archiving, setArchiving] = useState(false)
  const [activityModal, setActivityModal] = useState<{ activity?: ProjectActivityRecord; defaultStageId?: number } | null>(
    null
  )
  const [inspectingId, setInspectingId] = useState<number | null>(null)
  const [launchFieldAct, setLaunchFieldAct] = useState<ProjectActivityRecord | null>(null)
  const [launchLabAct, setLaunchLabAct] = useState<ProjectActivityRecord | null>(null)
  const [syncingBatch, setSyncingBatch] = useState(false)

  const { data, error, reload } = useAsync(
    async () => {
      const [project, workflow] = await Promise.all([
        call<ProjectDetail>('projects:get', { id: projectId }),
        call<ProjectWorkflowDashboard>('workflow:get', { projectId })
      ])
      return { project, workflow }
    },
    [projectId]
  )

  if (error) {
    return (
      <div className="space-y-4">
        <Link to="/projects" className="btn-secondary btn-sm inline-flex">
          <ArrowLeft className="h-4 w-4" /> Back to projects
        </Link>
        <Alert>{error}</Alert>
      </div>
    )
  }
  if (!data) return <Spinner />

  const { project, workflow } = data
  const isArchived = project.status === 'ARCHIVED'
  const canEdit = can('projects.edit')
  const allActivities = workflow.stages.flatMap((s) => s.activities)
  const inspectingActivity = inspectingId ? allActivities.find((a) => a.id === inspectingId) ?? null : null
  const activeStage = selectedStageNumber ? workflow.stages.find((s) => s.stageNumber === selectedStageNumber) ?? null : null

  const handleContinueWorkflow = () => {
    const rec = workflow.nextRecommendedAction
    if (!rec) {
      setActiveModule('workflow')
      setSelectedStageNumber(7)
      return
    }
    if (rec.routePath) {
      navigate(rec.routePath)
      return
    }
    setActiveModule('workflow')
    setSelectedStageNumber(rec.stageNumber)
    const targetAct = allActivities.find((a) => a.id === rec.activityId)
    if (targetAct) setInspectingId(targetAct.id)
  }

  const handleSyncExport = async () => {
    setSyncingBatch(true)
    try {
      const batch = await call<SyncExportBatch>('sync:exportBatch', { projectId: project.id })
      if (batch.itemCount === 0) {
        toast('success', 'All project workflow changes are already synchronized')
      } else {
        await call('sync:ackBatch', {
          outboxUuids: batch.items.map((i) => i.outboxUuid),
          status: 'SYNCED'
        })
        toast('success', `Prepared & verified ${batch.itemCount} queued offline sync item(s)`)
        reload()
      }
    } catch (e) {
      toast('error', (e as Error).message)
    } finally {
      setSyncingBatch(false)
    }
  }

  const renderContextualStageModule = () => {
    if (!activeStage) return null
    switch (activeStage.stageKey) {
      case 'PROJECT_SETUP': {
        const sub = stageSubView[1] ?? 'setup'
        return (
          <div className="space-y-3">
            <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-2">
              <button
                type="button"
                className={clsx('rounded px-3 py-1 text-xs font-medium', sub === 'setup' ? 'bg-brand-600 text-white' : 'bg-slate-100 text-slate-600')}
                onClick={() => setStageSubView((p) => ({ ...p, 1: 'setup' }))}
              >
                Scope, Standards &amp; Schedule
              </button>
              <button
                type="button"
                className={clsx('rounded px-3 py-1 text-xs font-medium', sub === 'locations' ? 'bg-brand-600 text-white' : 'bg-slate-100 text-slate-600')}
                onClick={() => setStageSubView((p) => ({ ...p, 1: 'locations' }))}
              >
                Site Locations ({project.counts.locations})
              </button>
              <button
                type="button"
                className={clsx('rounded px-3 py-1 text-xs font-medium', sub === 'docs' ? 'bg-brand-600 text-white' : 'bg-slate-100 text-slate-600')}
                onClick={() => setStageSubView((p) => ({ ...p, 1: 'docs' }))}
              >
                Project Documents ({project.counts.attachments})
              </button>
            </div>
            {sub === 'setup' && (
              <ProjectSetupStagePanel project={project} readOnly={isArchived} onSetupSaved={() => reload()} />
            )}
            {sub === 'locations' && <LocationsTab projectId={project.id} readOnly={isArchived} onChanged={reload} />}
            {sub === 'docs' && <DocumentsTab projectId={project.id} readOnly={isArchived} onChanged={reload} />}
          </div>
        )
      }
      case 'FIELD_INVESTIGATIONS': {
        const sub = stageSubView[2] ?? 'field'
        return (
          <div className="space-y-3">
            <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-2">
              <button
                type="button"
                className={clsx('rounded px-3 py-1 text-xs font-medium', sub === 'field' ? 'bg-brand-600 text-white' : 'bg-slate-100 text-slate-600')}
                onClick={() => setStageSubView((p) => ({ ...p, 2: 'field' }))}
              >
                Field Investigations (DCP, SPT, FDT, Rebound Hammer)
              </button>
              <button
                type="button"
                className={clsx('rounded px-3 py-1 text-xs font-medium', sub === 'boreholes' ? 'bg-brand-600 text-white' : 'bg-slate-100 text-slate-600')}
                onClick={() => setStageSubView((p) => ({ ...p, 2: 'boreholes' }))}
              >
                Boreholes ({project.counts.boreholes})
              </button>
            </div>
            {sub === 'field' ? (
              <FieldTestsTab projectId={project.id} readOnly={isArchived} onChanged={reload} />
            ) : (
              <BoreholesTab projectId={project.id} readOnly={isArchived} onChanged={reload} />
            )}
          </div>
        )
      }
      case 'SAMPLE_COLLECTION':
        return <SamplesTab projectId={project.id} readOnly={isArchived} onChanged={reload} />
      case 'LABORATORY_TESTING':
        return <LabTestsTab projectId={project.id} readOnly={isArchived} onChanged={reload} />
      case 'QUALITY_ASSURANCE':
        return <QaTab projectId={project.id} />
      case 'ENGINEERING_ANALYSIS':
        return <AnalysisTab projectId={project.id} readOnly={isArchived} defaultApprovedOnly />
      case 'FINAL_REPORT': {
        const sub = stageSubView[7] ?? 'reports'
        return (
          <div className="space-y-3">
            <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-2">
              <button
                type="button"
                className={clsx('rounded px-3 py-1 text-xs font-medium', sub === 'reports' ? 'bg-brand-600 text-white' : 'bg-slate-100 text-slate-600')}
                onClick={() => setStageSubView((p) => ({ ...p, 7: 'reports' }))}
              >
                Consolidated &amp; Test Reports
              </button>
              <button
                type="button"
                className={clsx('rounded px-3 py-1 text-xs font-medium', sub === 'docs' ? 'bg-brand-600 text-white' : 'bg-slate-100 text-slate-600')}
                onClick={() => setStageSubView((p) => ({ ...p, 7: 'docs' }))}
              >
                Appendices &amp; Documents ({project.counts.attachments})
              </button>
              <button
                type="button"
                className={clsx('rounded px-3 py-1 text-xs font-medium', sub === 'history' ? 'bg-brand-600 text-white' : 'bg-slate-100 text-slate-600')}
                onClick={() => setStageSubView((p) => ({ ...p, 7: 'history' }))}
              >
                Workflow &amp; Audit History
              </button>
            </div>
            {sub === 'reports' && <ReportsTab projectId={project.id} readOnly={isArchived} />}
            {sub === 'docs' && <DocumentsTab projectId={project.id} readOnly={isArchived} onChanged={reload} />}
            {sub === 'history' && <ActivityTab projectId={project.id} />}
          </div>
        )
      }
    }
  }

  return (
    <div className="space-y-4">
      {/* Project Header + Continue Workflow CTA */}
      <div className="card p-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1">
            <Link
              to="/projects"
              className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-slate-800"
            >
              <ArrowLeft className="h-3.5 w-3.5" /> Projects
            </Link>
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="rounded bg-brand-50 px-2 py-0.5 font-mono text-xs font-semibold text-brand-700">
                {project.reference}
              </span>
              <h1 className="text-xl font-semibold text-slate-900">{project.name}</h1>
              <ProjectStatusBadge status={project.status} />
              <StatusBadge tone="blue">{project.projectType}</StatusBadge>
            </div>
            <p className="text-sm text-slate-500">
              {project.clientName} · {project.location}
              {project.consultingEngineerName ? ` · Lead Engineer: ${project.consultingEngineerName}` : ''}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              className="btn-secondary btn-sm"
              disabled={syncingBatch}
              onClick={() => void handleSyncExport()}
              title="Offline desktop sync outbox queue"
            >
              {syncingBatch ? (
                <RefreshCw className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <CloudOff className="h-3.5 w-3.5" />
              )}
              {workflow.syncStatus.pendingCount > 0
                ? `${workflow.syncStatus.pendingCount} Offline Queued`
                : 'Offline Ready'}
            </button>

            {!isArchived && (
              <button type="button" className="btn-primary" onClick={handleContinueWorkflow}>
                Continue Workflow <ArrowRight className="h-4 w-4" />
              </button>
            )}

            {canEdit && (
              <>
                {!isArchived && (
                  <button type="button" className="btn-secondary" onClick={() => setEditing(true)}>
                    <Pencil className="h-4 w-4" /> Edit
                  </button>
                )}
                <button type="button" className="btn-secondary" onClick={() => setArchiving(true)}>
                  {isArchived ? <RotateCcw className="h-4 w-4" /> : <Archive className="h-4 w-4" />}
                  {isArchived ? 'Restore' : 'Archive'}
                </button>
              </>
            )}
          </div>
        </div>

        {/* Overall completion + KPI strip + Next Recommended Action */}
        <div className="mt-4 grid grid-cols-1 gap-3 border-t border-slate-100 pt-4 lg:grid-cols-12">
          <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 lg:col-span-3">
            <div className="flex items-center justify-between text-xs text-slate-500">
              <span className="font-semibold uppercase tracking-wide">Overall Progress</span>
              <span className="font-mono text-sm font-bold text-brand-700">{workflow.overallCompletionPct}%</span>
            </div>
            <div className="mt-2">
              <ProgressBar pct={workflow.overallCompletionPct} />
            </div>
            <div className="mt-1.5 text-[11px] text-slate-500">
              {workflow.counts.completed} of {workflow.counts.total} workflow activities approved
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:col-span-5">
            <div className="rounded-lg border border-emerald-200 bg-emerald-50/50 p-2.5">
              <div className="flex items-center gap-1 text-[11px] font-medium text-emerald-700">
                <CheckCircle2 className="h-3.5 w-3.5" /> Completed
              </div>
              <div className="mt-1 text-lg font-bold text-emerald-900">{workflow.counts.completed}</div>
            </div>
            <div className="rounded-lg border border-amber-200 bg-amber-50/50 p-2.5">
              <div className="flex items-center gap-1 text-[11px] font-medium text-amber-700">
                <Clock className="h-3.5 w-3.5" /> In Progress
              </div>
              <div className="mt-1 text-lg font-bold text-amber-900">{workflow.counts.inProgress}</div>
            </div>
            <div className="rounded-lg border border-blue-200 bg-blue-50/50 p-2.5">
              <div className="flex items-center gap-1 text-[11px] font-medium text-blue-700">
                <ShieldAlert className="h-3.5 w-3.5" /> Awaiting Review
              </div>
              <div className="mt-1 text-lg font-bold text-blue-900">{workflow.counts.awaitingReview}</div>
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-2.5">
              <div className="flex items-center gap-1 text-[11px] font-medium text-slate-600">
                <Layers className="h-3.5 w-3.5" /> Pending
              </div>
              <div className="mt-1 text-lg font-bold text-slate-900">{workflow.counts.pending}</div>
            </div>
          </div>

          <div className="rounded-lg border border-brand-200 bg-brand-50/50 p-3 lg:col-span-4">
            <div className="text-[11px] font-semibold uppercase tracking-wide text-brand-700">
              Next Recommended Action
            </div>
            {workflow.nextRecommendedAction ? (
              <div className="mt-1 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="truncate text-xs font-semibold text-slate-900">
                    Stage {workflow.nextRecommendedAction.stageNumber}: {workflow.nextRecommendedAction.activityName}
                  </div>
                  <div className="truncate text-[11px] text-slate-600">
                    {workflow.nextRecommendedAction.rationale}
                  </div>
                </div>
                <button
                  type="button"
                  className="btn-primary btn-sm shrink-0"
                  onClick={handleContinueWorkflow}
                >
                  {workflow.nextRecommendedAction.actionLabel}
                </button>
              </div>
            ) : (
              <div className="mt-1 text-xs font-medium text-emerald-700">
                All project workflow stages are completed and approved.
              </div>
            )}
          </div>
        </div>
      </div>

      {isArchived && (
        <Alert kind="warning">
          This project is archived and read-only. Restore it before adding or modifying workflow activities, tests or documents.
        </Alert>
      )}

      {/* Contextual Secondary Navigation Preserving All Modules */}
      <div className="flex items-center gap-1 overflow-x-auto border-b border-slate-200 pb-1">
        {SECONDARY_MODULES.map((m) => (
          <button
            key={m.id}
            type="button"
            onClick={() => setActiveModule(m.id)}
            className={clsx(
              'whitespace-nowrap rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors',
              activeModule === m.id
                ? 'bg-slate-900 text-white'
                : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
            )}
          >
            {m.label}
          </button>
        ))}
      </div>

      {/* Primary Workflow View vs Contextual Direct Module View */}
      {activeModule === 'workflow' && (
        <div className="space-y-4">
          <WorkflowStepper
            stages={workflow.stages}
            selectedStageNumber={selectedStageNumber}
            onSelectStage={(n) => setSelectedStageNumber(n)}
          />

          {activeStage && (
            <div className="card border-l-4 border-l-brand-600 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="text-xs font-semibold uppercase tracking-wide text-brand-700">
                    Stage {activeStage.stageNumber} of 7
                  </div>
                  <h2 className="text-base font-semibold text-slate-900">{activeStage.title}</h2>
                  <p className="text-xs text-slate-600">{activeStage.description}</p>
                </div>
                <div className="flex items-center gap-3 text-xs text-slate-600">
                  <span>
                    Completed:{' '}
                    <strong>
                      {activeStage.completedCount}/{activeStage.totalCount}
                    </strong>
                  </span>
                  {activeStage.blockedCount > 0 && (
                    <StatusBadge tone="amber">{activeStage.blockedCount} blocked by prerequisites</StatusBadge>
                  )}
                </div>
              </div>
            </div>
          )}

          <WorkflowActivityList
            workflow={workflow}
            selectedStageNumber={selectedStageNumber}
            readOnly={isArchived}
            onWorkflowUpdated={() => reload()}
            onAddActivity={(stageId) => setActivityModal({ defaultStageId: stageId })}
            onEditActivity={(act) => setActivityModal({ activity: act })}
            onInspectActivity={(act) => setInspectingId(act.id)}
            onLaunchFieldTest={(act) => setLaunchFieldAct(act)}
            onLaunchLabTest={(act) => setLaunchLabAct(act)}
          />

          {activeStage && (
            <div className="space-y-3 pt-2">
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
                <FileText className="h-4 w-4" />
                <span>Stage {activeStage.stageNumber} Module Workspace</span>
              </div>
              {renderContextualStageModule()}
            </div>
          )}

          {workflow.history.length > 0 && (
            <div className="card p-4">
              <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
                Recent Workflow History
              </h3>
              <ul className="divide-y divide-slate-100 text-xs">
                {workflow.history.slice(0, 8).map((h) => (
                  <li key={h.id} className="flex flex-wrap items-center justify-between gap-2 py-1.5">
                    <div>
                      <span className="font-mono font-semibold text-slate-700">{h.eventType}</span>
                      {h.activityCode && (
                        <span className="ml-2 text-brand-700">
                          {h.activityCode} — {h.activityName}
                        </span>
                      )}
                    </div>
                    <span className="text-slate-400">
                      {h.actedByName ?? 'System'} · {fmtDate(h.actedAt)}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}

      {activeModule === 'site' && <LocationsTab projectId={project.id} readOnly={isArchived} onChanged={reload} />}
      {activeModule === 'field' && <FieldTestsTab projectId={project.id} readOnly={isArchived} onChanged={reload} />}
      {activeModule === 'boreholes' && <BoreholesTab projectId={project.id} readOnly={isArchived} onChanged={reload} />}
      {activeModule === 'samples' && <SamplesTab projectId={project.id} readOnly={isArchived} onChanged={reload} />}
      {activeModule === 'lab' && <LabTestsTab projectId={project.id} readOnly={isArchived} onChanged={reload} />}
      {activeModule === 'qa' && <QaTab projectId={project.id} />}
      {activeModule === 'analysis' && <AnalysisTab projectId={project.id} readOnly={isArchived} />}
      {activeModule === 'documents' && <DocumentsTab projectId={project.id} readOnly={isArchived} onChanged={reload} />}
      {activeModule === 'reports' && <ReportsTab projectId={project.id} readOnly={isArchived} />}
      {activeModule === 'activity' && <ActivityTab projectId={project.id} />}

      {activityModal && (
        <ActivityFormModal
          projectId={project.id}
          stages={workflow.stages}
          defaultStageId={activityModal.defaultStageId}
          activity={activityModal.activity}
          onClose={() => setActivityModal(null)}
          onSaved={() => {
            setActivityModal(null)
            reload()
          }}
        />
      )}

      {inspectingActivity && (
        <ActivityDetailModal
          activity={inspectingActivity}
          allActivities={allActivities}
          readOnly={isArchived}
          onClose={() => setInspectingId(null)}
          onUpdated={() => reload()}
        />
      )}

      {launchFieldAct && (
        <FieldTestCreateModal
          fixedProjectId={project.id}
          initialTestTypeCode={(launchFieldAct.testTypeCode as FieldTestTypeCode | null) ?? undefined}
          onClose={() => setLaunchFieldAct(null)}
          onCreated={(created) => {
            setLaunchFieldAct(null)
            reload()
            navigate(`/field/${created.id}`)
          }}
        />
      )}

      {launchLabAct && (
        <LabTestCreateModal
          fixedProjectId={project.id}
          initialTestTypeCode={(launchLabAct.testTypeCode as ImplementedLabTestCode | null) ?? undefined}
          initialSampleId={launchLabAct.sampleId ?? undefined}
          onClose={() => setLaunchLabAct(null)}
          onCreated={(created) => {
            setLaunchLabAct(null)
            reload()
            navigate(`/laboratory/${created.id}`)
          }}
        />
      )}

      {editing && (
        <ProjectFormModal
          project={project}
          onClose={() => setEditing(false)}
          onSaved={() => {
            setEditing(false)
            reload()
          }}
        />
      )}

      {archiving && (
        <ConfirmDialog
          title={isArchived ? 'Restore project' : 'Archive project'}
          danger={!isArchived}
          requireReason
          confirmLabel={isArchived ? 'Restore' : 'Archive'}
          message={
            isArchived
              ? `Restore "${project.reference} — ${project.name}" to its previous status?`
              : `Archive "${project.reference} — ${project.name}"? Archived projects become read-only and are hidden from the default project list.`
          }
          onCancel={() => setArchiving(false)}
          onConfirm={async (reason) => {
            await call('projects:setArchived', { id: project.id, archived: !isArchived, reason })
            toast('success', isArchived ? 'Project restored' : 'Project archived')
            setArchiving(false)
            reload()
          }}
        />
      )}
    </div>
  )
}
