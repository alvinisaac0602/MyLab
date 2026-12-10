import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import {
  Archive,
  ArrowLeft,
  ArrowRight,
  BarChart3,
  CheckCircle2,
  ChevronDown,
  Clock,
  CloudOff,
  FileText,
  FlaskConical,
  History,
  MoreHorizontal,
  Pencil,
  Plus,
  RefreshCw,
  RotateCcw,
  Wrench
} from 'lucide-react'
import clsx from 'clsx'
import type { FieldTestSummary, FieldTestTypeCode } from '@shared/field'
import type { ImplementedLabTestCode, LabTestSummary } from '@shared/lab'
import type { ProjectDetail } from '@shared/types'
import type { ProjectActivityRecord, ProjectWorkflowDashboard, SyncExportBatch } from '@shared/workflow'
import { call } from '../api'
import { useAuth } from '../auth'
import { useAsync } from '../hooks'
import { ProgressBar, ProjectStatusBadge } from '../components/ProjectParts'
import { Alert, ConfirmDialog, Spinner, fmtDate, useToast } from '../components/ui'
import { recordRecentProject } from './ProjectsPage'
import { ProjectFormModal } from './workspace/ProjectFormModal'
import { ProjectTestsTab } from './workspace/ProjectTestsTab'
import { ProjectEquipmentTab } from './workspace/ProjectEquipmentTab'
import { AnalysisWorkspace } from '../components/analysis/AnalysisWorkspace'
import { AddProjectTestModal, type SelectedTestChoice } from './workspace/AddProjectTestModal'
import { ReportsTab } from './workspace/ReportsTab'
import { LocationsTab } from './workspace/LocationsTab'
import { BoreholesTab } from './workspace/BoreholesTab'
import { SamplesTab } from './workspace/SamplesTab'
import { DocumentsTab } from './workspace/DocumentsTab'
import { ActivityTab } from './workspace/ActivityTab'
import { WorkflowStepper } from './workspace/workflow/WorkflowStepper'
import { WorkflowActivityList } from './workspace/workflow/WorkflowActivityList'
import { ActivityFormModal } from './workspace/workflow/ActivityFormModal'
import { ActivityDetailModal } from './workspace/workflow/ActivityDetailModal'
import { FieldTestCreateModal } from './field/FieldTestCreateModal'
import { LabTestCreateModal } from './lab/LabTestCreateModal'

type PrimarySectionId = 'tests' | 'analysis' | 'equipment' | 'reports'
type AdvancedToolId = 'locations' | 'boreholes' | 'samples' | 'documents' | 'workflow7' | 'activity'

const ADVANCED_TOOL_LABELS: Record<AdvancedToolId, string> = {
  locations: 'Site Locations',
  boreholes: 'Boreholes',
  samples: 'Sample Register',
  documents: 'Project Documents',
  workflow7: 'Project Execution Workflow',
  activity: 'Full Activity & Audit History'
}

export function ProjectWorkspacePage() {
  const { id } = useParams()
  const projectId = Number(id)
  const navigate = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()
  const { user, can } = useAuth()
  const toast = useToast()

  const initialTabParam = searchParams.get('tab')
  const [activeSection, setActiveSection] = useState<PrimarySectionId>(
    initialTabParam === 'analysis' || initialTabParam === 'equipment' || initialTabParam === 'reports'
      ? initialTabParam
      : 'tests'
  )
  const [advancedTool, setAdvancedTool] = useState<AdvancedToolId | null>(null)
  const [selectedStageNumber, setSelectedStageNumber] = useState<number | null>(1)
  const [moreOpen, setMoreOpen] = useState(false)
  const [showActivity, setShowActivity] = useState(false)

  const [addingTest, setAddingTest] = useState<{ preselect?: SelectedTestChoice } | null>(null)
  const [editing, setEditing] = useState(false)
  const [archiving, setArchiving] = useState(false)
  const [syncingBatch, setSyncingBatch] = useState(false)

  // Preserved 7-stage workflow modals
  const [activityModal, setActivityModal] = useState<{ activity?: ProjectActivityRecord; defaultStageId?: number } | null>(null)
  const [inspectingId, setInspectingId] = useState<number | null>(null)
  const [launchFieldAct, setLaunchFieldAct] = useState<ProjectActivityRecord | null>(null)
  const [launchLabAct, setLaunchLabAct] = useState<ProjectActivityRecord | null>(null)

  const { data, error, reload } = useAsync(
    async () => {
      const [project, workflow, fieldTests, labTests] = await Promise.all([
        call<ProjectDetail>('projects:get', { id: projectId }),
        call<ProjectWorkflowDashboard>('workflow:get', { projectId }),
        call<FieldTestSummary[]>('field:list', { projectId }),
        call<LabTestSummary[]>('lab:list', { projectId })
      ])
      return { project, workflow, fieldTests, labTests }
    },
    [projectId]
  )

  useEffect(() => {
    if (user?.id && Number.isFinite(projectId) && projectId > 0) {
      recordRecentProject(user.id, projectId)
    }
  }, [user?.id, projectId])

  const selectSection = (sec: PrimarySectionId) => {
    setAdvancedTool(null)
    setActiveSection(sec)
    setSearchParams(sec === 'tests' ? {} : { tab: sec }, { replace: true })
  }

  if (error) {
    return (
      <div className="space-y-4">
        <Link to="/projects" className="btn-secondary btn-sm inline-flex">
          <ArrowLeft className="h-4 w-4" /> Back to Projects
        </Link>
        <Alert>{error}</Alert>
      </div>
    )
  }
  if (!data) return <Spinner label="Loading project workspace…" />

  const { project, workflow, fieldTests, labTests } = data
  const isArchived = project.status === 'ARCHIVED'
  const canEnter = can('measurements.enter') && !isArchived
  const canEdit = can('projects.edit')
  const canReview = can('results.review') || can('results.approve')
  const canGenerateReport = can('reports.generate') && !isArchived

  const allTests = [...fieldTests, ...labTests]
  const totalTests = allTests.length
  const completedTests = allTests.filter((t) => t.status === 'APPROVED' || t.status === 'RELEASED').length
  const awaitingReviewTests = allTests.filter((t) => t.status === 'SUBMITTED' || t.status === 'UNDER_REVIEW').length
  const pendingTests = totalTests - completedTests
  const draftOrCorrectionCount = allTests.filter((t) => t.status === 'DRAFT' || t.status === 'CORRECTION_REQUESTED').length
  const progressPct = totalTests > 0 ? Math.round((completedTests / totalTests) * 100) : workflow.overallCompletionPct

  const allActivities = workflow.stages.flatMap((s) => s.activities)
  const inspectingActivity = inspectingId ? allActivities.find((a) => a.id === inspectingId) ?? null : null

  const firstDraftOrFix =
    fieldTests.find((t) => t.status === 'CORRECTION_REQUESTED' || t.status === 'DRAFT')
      ? { route: `/field/${fieldTests.find((t) => t.status === 'CORRECTION_REQUESTED' || t.status === 'DRAFT')!.id}` }
      : labTests.find((t) => t.status === 'CORRECTION_REQUESTED' || t.status === 'DRAFT')
        ? { route: `/laboratory/${labTests.find((t) => t.status === 'CORRECTION_REQUESTED' || t.status === 'DRAFT')!.id}` }
        : null

  const firstToReview =
    fieldTests.find((t) => t.status === 'SUBMITTED' || t.status === 'UNDER_REVIEW')
      ? { route: `/field/${fieldTests.find((t) => t.status === 'SUBMITTED' || t.status === 'UNDER_REVIEW')!.id}` }
      : labTests.find((t) => t.status === 'SUBMITTED' || t.status === 'UNDER_REVIEW')
        ? { route: `/laboratory/${labTests.find((t) => t.status === 'SUBMITTED' || t.status === 'UNDER_REVIEW')!.id}` }
        : null

  const nextGuidance = (() => {
    if (isArchived) {
      return {
        tone: 'amber' as const,
        text: 'This project is archived and read-only.',
        ctaLabel: undefined,
        onCta: undefined
      }
    }
    if (totalTests === 0) {
      return {
        tone: 'blue' as const,
        text: canEnter
          ? 'Step 1: Add your first field or laboratory test to begin recording results.'
          : 'No tests have been added to this project yet.',
        ctaLabel: canEnter ? 'Add First Test' : undefined,
        onCta: canEnter ? () => setAddingTest({}) : undefined
      }
    }
    if (awaitingReviewTests > 0 && canReview && firstToReview) {
      return {
        tone: 'blue' as const,
        text: `${awaitingReviewTests} test${awaitingReviewTests === 1 ? ' is' : 's are'} submitted and ready for engineering review.`,
        ctaLabel: 'Review Next Test',
        onCta: () => navigate(firstToReview.route)
      }
    }
    if (draftOrCorrectionCount > 0 && canEnter && firstDraftOrFix) {
      return {
        tone: 'blue' as const,
        text: `${draftOrCorrectionCount} test${draftOrCorrectionCount === 1 ? ' needs' : 's need'} results entered or submission for review.`,
        ctaLabel: 'Continue Test Entry',
        onCta: () => navigate(firstDraftOrFix.route)
      }
    }
    if (awaitingReviewTests > 0) {
      return {
        tone: 'amber' as const,
        text: `${awaitingReviewTests} test${awaitingReviewTests === 1 ? ' is' : 's are'} awaiting engineering review and approval.`,
        ctaLabel: undefined,
        onCta: undefined
      }
    }
    return {
      tone: 'green' as const,
      text: `All ${completedTests} project test${completedTests === 1 ? ' is' : 's are'} approved. ${canGenerateReport ? 'You can now generate a PDF Report.' : 'Project testing is complete.'}`,
      ctaLabel: canGenerateReport ? 'Open Reports' : undefined,
      onCta: canGenerateReport ? () => selectSection('reports') : undefined
    }
  })()

  const handleSyncExport = async () => {
    setSyncingBatch(true)
    try {
      const batch = await call<SyncExportBatch>('sync:exportBatch', { projectId: project.id })
      if (batch.itemCount === 0) {
        toast('success', 'All project changes are already synced')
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

  const primaryTabs: { id: PrimarySectionId; label: string; count?: number; icon: typeof FlaskConical }[] = [
    { id: 'tests', label: 'Tests', count: totalTests, icon: FlaskConical },
    { id: 'analysis', label: 'Engineering Analysis', icon: BarChart3 },
    { id: 'equipment', label: 'Equipment', icon: Wrench },
    { id: 'reports', label: 'Reports', icon: FileText }
  ]

  return (
    <div className="space-y-5">
      {/* Clean Project Overview Card */}
      <div className="card p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1.5">
            <Link
              to="/projects"
              className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-slate-900"
            >
              <ArrowLeft className="h-3.5 w-3.5" /> Back to Projects
            </Link>
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="text-xl font-bold text-slate-900">{project.name}</h1>
              <span className="rounded bg-slate-100 px-2 py-0.5 font-mono text-xs font-medium text-slate-700">
                {project.reference}
              </span>
              <ProjectStatusBadge status={project.status} />
            </div>
            <p className="text-sm text-slate-500">
              {project.clientName} · {project.location}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {canEnter && (
              <button type="button" className="btn-primary" onClick={() => setAddingTest({})}>
                <Plus className="h-4 w-4" /> Add Test
              </button>
            )}

            {canEdit && !isArchived && (
              <button type="button" className="btn-secondary" onClick={() => setEditing(true)}>
                <Pencil className="h-4 w-4" /> Edit Project
              </button>
            )}

            <div className="relative">
              <button
                type="button"
                className="btn-secondary"
                onClick={() => setMoreOpen((v) => !v)}
                aria-expanded={moreOpen}
              >
                <MoreHorizontal className="h-4 w-4" /> More
              </button>

              {moreOpen && (
                <>
                  <div className="fixed inset-0 z-20" onClick={() => setMoreOpen(false)} />
                  <div className="absolute right-0 z-30 mt-1.5 w-60 rounded-xl border border-slate-200 bg-white py-1.5 text-xs shadow-lg">
                    <div className="px-3 py-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                      Project Records &amp; Setup
                    </div>
                    {(
                      [
                        { id: 'locations', label: `Site Locations (${project.counts.locations})` },
                        { id: 'boreholes', label: `Boreholes (${project.counts.boreholes})` },
                        { id: 'samples', label: `Sample Register (${project.counts.samples})` },
                        { id: 'documents', label: `Documents (${project.counts.attachments})` },
                        { id: 'workflow7', label: '7-Stage Workflow Planner' },
                        { id: 'activity', label: 'Full Activity & Audit History' }
                      ] as const
                    ).map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => {
                          setAdvancedTool(item.id)
                          setMoreOpen(false)
                        }}
                        className="block w-full px-3.5 py-2 text-left font-medium text-slate-700 hover:bg-slate-50 hover:text-brand-700"
                      >
                        {item.label}
                      </button>
                    ))}
                    <div className="my-1 border-t border-slate-100" />
                    <button
                      type="button"
                      disabled={syncingBatch}
                      onClick={() => {
                        setMoreOpen(false)
                        void handleSyncExport()
                      }}
                      className="flex w-full items-center gap-2 px-3.5 py-2 text-left text-slate-700 hover:bg-slate-50"
                    >
                      {syncingBatch ? <RefreshCw className="h-3.5 w-3.5 animate-spin" /> : <CloudOff className="h-3.5 w-3.5" />}
                      <span>
                        {workflow.syncStatus.pendingCount > 0
                          ? `Sync Offline Queue (${workflow.syncStatus.pendingCount})`
                          : 'Offline Ready'}
                      </span>
                    </button>
                    {canEdit && (
                      <button
                        type="button"
                        onClick={() => {
                          setMoreOpen(false)
                          setArchiving(true)
                        }}
                        className="flex w-full items-center gap-2 px-3.5 py-2 text-left text-slate-700 hover:bg-slate-50"
                      >
                        {isArchived ? <RotateCcw className="h-3.5 w-3.5" /> : <Archive className="h-3.5 w-3.5" />}
                        <span>{isArchived ? 'Restore Project' : 'Archive Project'}</span>
                      </button>
                    )}
                  </div>
                </>
              )}
            </div>
          </div>
        </div>

        {/* Simple Overview Strip */}
        <div className="mt-4 grid grid-cols-2 gap-3 border-t border-slate-100 pt-4 sm:grid-cols-4">
          <div className="rounded-lg bg-slate-50 p-3">
            <div className="flex items-center justify-between text-xs text-slate-500">
              <span>Project Progress</span>
              <span className="font-mono font-bold text-slate-900">{progressPct}%</span>
            </div>
            <div className="mt-2">
              <ProgressBar pct={progressPct} />
            </div>
          </div>
          <div className="rounded-lg bg-slate-50 p-3">
            <div className="text-xs text-slate-500">Total Tests</div>
            <div className="mt-1 text-xl font-bold text-slate-900">{totalTests}</div>
          </div>
          <div className="rounded-lg bg-emerald-50/70 p-3">
            <div className="flex items-center gap-1 text-xs font-medium text-emerald-700">
              <CheckCircle2 className="h-3.5 w-3.5" /> Completed
            </div>
            <div className="mt-1 text-xl font-bold text-emerald-900">{completedTests}</div>
          </div>
          <div className="rounded-lg bg-amber-50/70 p-3">
            <div className="flex items-center gap-1 text-xs font-medium text-amber-700">
              <Clock className="h-3.5 w-3.5" /> Pending
            </div>
            <div className="mt-1 text-xl font-bold text-amber-900">{pendingTests}</div>
          </div>
        </div>

        {/* Role-Aware Guided Next Step + Recent Activity Toggle */}
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50/80 px-3.5 py-2.5">
          <div className="flex flex-wrap items-center gap-3 text-xs">
            <span
              className={clsx(
                'rounded px-2 py-0.5 font-semibold',
                nextGuidance.tone === 'green'
                  ? 'bg-emerald-100 text-emerald-800'
                  : nextGuidance.tone === 'amber'
                    ? 'bg-amber-100 text-amber-800'
                    : 'bg-brand-100 text-brand-800'
              )}
            >
              Next Step
            </span>
            <span className="font-medium text-slate-700">{nextGuidance.text}</span>
          </div>

          <div className="flex items-center gap-2">
            {workflow.history.length > 0 && (
              <button
                type="button"
                onClick={() => setShowActivity((v) => !v)}
                className="btn-ghost btn-sm text-xs text-slate-600"
              >
                <History className="h-3.5 w-3.5" /> Recent Activity
                <ChevronDown className={clsx('h-3.5 w-3.5 transition-transform', showActivity && 'rotate-180')} />
              </button>
            )}
            {nextGuidance.ctaLabel && nextGuidance.onCta && (
              <button type="button" className="btn-secondary btn-sm text-brand-700" onClick={nextGuidance.onCta}>
                {nextGuidance.ctaLabel} <ArrowRight className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>

        {showActivity && workflow.history.length > 0 && (
          <div className="mt-3 rounded-lg border border-slate-200 bg-white p-3">
            <div className="mb-2 flex items-center justify-between text-xs font-semibold uppercase tracking-wide text-slate-500">
              <span>Recent Project Activity</span>
              <button
                type="button"
                className="text-brand-700 hover:underline"
                onClick={() => {
                  setShowActivity(false)
                  setAdvancedTool('activity')
                }}
              >
                View full history
              </button>
            </div>
            <ul className="divide-y divide-slate-100 text-xs">
              {workflow.history.slice(0, 5).map((h) => (
                <li key={h.id} className="flex flex-wrap items-center justify-between gap-2 py-1.5">
                  <div>
                    <span className="font-medium text-slate-800">{h.activityName || h.eventType.replace(/_/g, ' ')}</span>
                    {h.activityCode && <span className="ml-2 font-mono text-slate-400">{h.activityCode}</span>}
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

      {/* Four Primary Sections */}
      {!advancedTool ? (
        <>
          <div className="flex items-center gap-1 border-b border-slate-200">
            {primaryTabs.map((tab) => {
              const active = activeSection === tab.id
              const Icon = tab.icon
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => selectSection(tab.id)}
                  className={clsx(
                    'flex items-center gap-2 border-b-2 px-4 py-2.5 text-sm font-medium transition-colors',
                    active
                      ? 'border-brand-600 text-brand-700'
                      : 'border-transparent text-slate-500 hover:text-slate-900'
                  )}
                >
                  <Icon className="h-4 w-4" />
                  <span>{tab.label}</span>
                  {tab.count !== undefined && (
                    <span className={clsx('rounded-full px-2 py-0.5 text-xs', active ? 'bg-brand-50 text-brand-700' : 'bg-slate-100 text-slate-600')}>
                      {tab.count}
                    </span>
                  )}
                </button>
              )
            })}
          </div>

          {activeSection === 'tests' && (
            <ProjectTestsTab
              fieldTests={fieldTests}
              labTests={labTests}
              readOnly={isArchived}
              onAddTest={(preselect) => setAddingTest({ preselect })}
              onDeleted={reload}
            />
          )}
          {activeSection === 'analysis' && (
            <AnalysisWorkspace projectId={project.id} readOnly={isArchived} />
          )}
          {activeSection === 'equipment' && <ProjectEquipmentTab labTests={labTests} />}
          {activeSection === 'reports' && (
            <ReportsTab
              projectId={project.id}
              project={project}
              completedTestCount={completedTests}
              totalTestCount={totalTests}
              readOnly={isArchived}
            />
          )}
        </>
      ) : (
        <div className="space-y-4">
          <div className="flex items-center justify-between rounded-lg border border-slate-200 bg-white px-4 py-2.5">
            <div className="text-sm font-semibold text-slate-900">{ADVANCED_TOOL_LABELS[advancedTool]}</div>
            <button type="button" className="btn-secondary btn-sm" onClick={() => setAdvancedTool(null)}>
              <ArrowLeft className="h-3.5 w-3.5" /> Return to Project Sections
            </button>
          </div>

          {advancedTool === 'locations' && <LocationsTab projectId={project.id} readOnly={isArchived} onChanged={reload} />}
          {advancedTool === 'boreholes' && <BoreholesTab projectId={project.id} readOnly={isArchived} onChanged={reload} />}
          {advancedTool === 'samples' && <SamplesTab projectId={project.id} readOnly={isArchived} onChanged={reload} />}
          {advancedTool === 'documents' && <DocumentsTab projectId={project.id} readOnly={isArchived} onChanged={reload} />}
          {advancedTool === 'activity' && <ActivityTab projectId={project.id} />}
          {advancedTool === 'workflow7' && (
            <div className="space-y-4">
              <WorkflowStepper
                stages={workflow.stages}
                selectedStageNumber={selectedStageNumber}
                onSelectStage={(n) => setSelectedStageNumber(n)}
              />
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
            </div>
          )}
        </div>
      )}

      {addingTest && (
        <AddProjectTestModal
          projectId={project.id}
          projectLocation={project.location}
          initialChoice={addingTest.preselect ?? null}
          onClose={() => setAddingTest(null)}
          onCreatedField={(created) => {
            setAddingTest(null)
            reload()
            navigate(`/field/${created.id}`)
          }}
          onCreatedLab={(created) => {
            setAddingTest(null)
            reload()
            navigate(`/laboratory/${created.id}`)
          }}
          onCreatedMany={({ kind, firstId }) => {
            setAddingTest(null)
            reload()
            navigate(kind === 'FIELD' ? `/field/${firstId}` : `/laboratory/${firstId}`)
          }}
        />
      )}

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
