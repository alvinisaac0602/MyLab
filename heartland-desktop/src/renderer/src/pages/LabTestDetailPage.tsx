import { useEffect, useRef, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ArrowLeft, Calculator, Download, FileCheck2, History, Plus, Printer, Send, Trash2, Wrench } from 'lucide-react'
import type { EquipmentRecord, LabTestEquipmentRecord } from '@shared/qms'
import type { ReportRecord, ReportRevisionRecord } from '@shared/reports'
import type {
  AtterbergRawInput,
  AtterbergResult,
  CbrRawInput,
  CbrResult,
  CubeCrushingRawInput,
  CubeCrushingResult,
  LabRawInput,
  LabTestDetail,
  MoistureRawInput,
  MoistureResult,
  ProctorRawInput,
  ProctorResult,
  SieveRawInput,
  SieveResult,
  SpecificGravityRawInput,
  SpecificGravityResult,
  TestWorkflowStatus,
  UcsRawInput,
  UcsResult
} from '@shared/lab'
import { TEST_WORKFLOW_LABELS } from '@shared/lab'
import { call } from '../api'
import { useAuth } from '../auth'
import { useAsync } from '../hooks'
import { Alert, ConfirmDialog, Modal, Spinner, StatusBadge, fmtDate, useToast } from '../components/ui'
import { ReportPreviewModal } from '../components/ReportPreviewModal'
import { QaActionBar } from '../components/QaActionBar'
import { TestWorkflowProgress } from '../components/TestWorkflowProgress'
import { MoistureTestPanel } from './lab/MoistureTestPanel'
import { SieveTestPanel } from './lab/SieveTestPanel'
import { AtterbergTestPanel } from './lab/AtterbergTestPanel'
import { CbrTestPanel } from './lab/CbrTestPanel'
import { CubeCrushingPanel } from './lab/CubeCrushingPanel'
import { ProctorTestPanel } from './lab/ProctorTestPanel'
import { SpecificGravityPanel } from './lab/SpecificGravityPanel'
import { UcsTestPanel } from './lab/UcsTestPanel'
import { AggregateSievePanel } from './lab/AggregateSievePanel'
import { FineAggregateSievePanel } from './lab/FineAggregateSievePanel'
import { AggregatePassing0063Panel } from './lab/AggregatePassing0063Panel'
import { AggregateSgAbsorptionPanel } from './lab/AggregateSgAbsorptionPanel'
import { AggregateAivPanel } from './lab/AggregateAivPanel'
import { AggregateTfvPanel } from './lab/AggregateTfvPanel'
import { BulkDensityVoidsPanel, OrganicImpuritiesPanel, SandBulkingPanel, SiltClayPanel } from './lab/AggregatePhysicalPanel'
import { AcvAivPanel, LaAbrasionPanel, ShapeIndexPanel } from './lab/AggregateMechanicalPanel'
import type {
  AcvAivResult,
  AggregateAcvRawInput,
  AggregateAivRawInput,
  AggregatePassing0063RawInput,
  AggregatePassing0063Result,
  AggregateTfvRawInput,
  AggregateTfvResult,
  AggregateSieveRawInput,
  AggregateSieveResult,
  AggregateSgResult,
  BulkDensityVoidsRawInput,
  BulkDensityVoidsResult,
  CoarseAggSgRawInput,
  ElongationRawInput,
  FineAggSgRawInput,
  FlakinessRawInput,
  LaAbrasionRawInput,
  LaAbrasionResult,
  OrganicImpuritiesRawInput,
  OrganicImpuritiesResult,
  SandBulkingRawInput,
  SandBulkingResult,
  ShapeIndexResult,
  SiltClayRawInput,
  SiltClayResult
} from '@shared/lab'

export const WORKFLOW_TONE: Record<TestWorkflowStatus, 'slate' | 'blue' | 'amber' | 'red' | 'green'> = {
  DRAFT: 'slate',
  SUBMITTED: 'blue',
  UNDER_REVIEW: 'amber',
  CORRECTION_REQUESTED: 'red',
  APPROVED: 'green',
  RELEASED: 'green'
}

export function TestWorkflowBadge({ status }: { status: TestWorkflowStatus }) {
  return <StatusBadge tone={WORKFLOW_TONE[status]}>{TEST_WORKFLOW_LABELS[status]}</StatusBadge>
}

export function LabTestDetailPage() {
  const { id } = useParams()
  const testId = Number(id)
  const { can } = useAuth()
  const toast = useToast()

  const { data: test, error, reload } = useAsync(() => call<LabTestDetail>('lab:get', { id: testId }), [testId])
  const [selectedRunId, setSelectedRunId] = useState<number | null>(null)
  const [busy, setBusy] = useState(false)
  const [confirmSubmit, setConfirmSubmit] = useState(false)
  const [certReportPreview, setCertReportPreview] = useState<{
    report: ReportRecord
    revision: ReportRevisionRecord
  } | null>(null)
  const [certDirectPreview, setCertDirectPreview] = useState<{ fileName: string; base64: string } | null>(null)

  if (error) {
    return (
      <div className="space-y-4">
        <Link to="/laboratory" className="btn-secondary btn-sm inline-flex">
          <ArrowLeft className="h-4 w-4" /> Laboratory tests
        </Link>
        <Alert>{error}</Alert>
      </div>
    )
  }
  if (!test) return <Spinner />

  const isArchived = test.projectStatus === 'ARCHIVED'
  const editableStatus = test.status === 'DRAFT' || test.status === 'CORRECTION_REQUESTED'
  const canEdit = can('measurements.enter') && editableStatus && !isArchived
  const canCalc =
    (can('measurements.enter') || can('results.review')) &&
    test.status !== 'APPROVED' &&
    test.status !== 'RELEASED' &&
    !isArchived
  const canSubmit = can('results.submit') && editableStatus && !isArchived

  const latestMeas = test.measurements[0] ?? null
  const activeRun =
    test.resultsHistory.find((r) => r.id === selectedRunId) ??
    test.resultsHistory.find((r) => r.isCurrent) ??
    test.resultsHistory[0] ??
    null

  const isStale =
    !!latestMeas &&
    !!test.resultsHistory.find((r) => r.isCurrent) &&
    test.resultsHistory.find((r) => r.isCurrent)!.measurementId !== latestMeas.id

  const handleSave = async (rawInput: LabRawInput) => {
    setBusy(true)
    try {
      await call('lab:saveMeasurements', { id: test.id, rawInput })
      if (canCalc) {
        try {
          await call('lab:calculate', { id: test.id })
          toast('success', 'Measurements saved & calculated')
        } catch (calcErr) {
          toast('error', `Measurements saved, but calculation reported: ${(calcErr as Error).message}`)
        }
      } else {
        toast('success', 'Raw measurements saved')
      }
      setSelectedRunId(null)
      reload()
    } catch (e) {
      toast('error', (e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const handleCalculate = async () => {
    setBusy(true)
    try {
      await call('lab:calculate', { id: test.id })
      toast('success', 'Calculation completed')
      setSelectedRunId(null)
      reload()
    } catch (e) {
      toast('error', (e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const openCubeCertificatePreview = async () => {
    if (can('reports.generate')) {
      const report = await call<ReportRecord>('reports:generate', {
        projectId: test.projectId,
        reportKind: 'INDIVIDUAL_LAB',
        targetId: test.id
      })
      if (report.revisions[0]) {
        setCertReportPreview({ report, revision: report.revisions[0] })
      }
      toast('success', 'Concrete Cube Test Certificate generated')
    } else {
      const res = await call<{ fileName: string; base64: string }>('lab:previewCubeCertificatePdf', { id: test.id })
      setCertDirectPreview(res)
    }
  }

  const handlePreviewCubeCertificate = async () => {
    setBusy(true)
    try {
      await openCubeCertificatePreview()
    } catch (e) {
      toast('error', (e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const handleSaveCalculateAndCertificate = async (rawInput: LabRawInput) => {
    setBusy(true)
    try {
      await call('lab:saveMeasurements', { id: test.id, rawInput })
      await call('lab:calculate', { id: test.id })
      setSelectedRunId(null)
      reload()
      await openCubeCertificatePreview()
    } catch (e) {
      toast('error', (e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const handleExportCubeCertificatePdf = async () => {
    setBusy(true)
    try {
      const res = await call<{ saved: boolean; path?: string }>('lab:exportCubeCertificatePdf', { id: test.id })
      if (res.saved) toast('success', `Saved Concrete Cube Certificate PDF to ${res.path ?? 'selected path'}`)
    } catch (e) {
      toast('error', (e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const hasErrors = activeRun?.validation.some((v) => v.severity === 'error') ?? false
  const canReview = can('results.review') || can('results.approve')
  const canGenerateReport = can('reports.generate')

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="mb-1 flex items-center gap-3 text-xs font-medium text-slate-500">
            <Link to={`/projects/${test.projectId}`} className="inline-flex items-center gap-1 font-semibold text-brand-700 hover:underline">
              <ArrowLeft className="h-3.5 w-3.5" /> Back to {test.projectName}
            </Link>
            <span>·</span>
            <Link to="/laboratory" className="hover:text-slate-800">
              All Laboratory Tests
            </Link>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <span className="rounded bg-brand-50 px-2 py-0.5 font-mono text-xs font-semibold text-brand-700">
              {test.testReference}
            </span>
            <h1 className="text-xl font-semibold text-slate-900">{test.testTypeName}</h1>
            <TestWorkflowBadge status={test.status} />
          </div>
          <p className="mt-1 text-sm text-slate-500">
            Sample <span className="font-mono font-medium text-slate-700">{test.sampleReference}</span> · Standard{' '}
            <span className="font-medium text-slate-700">
              {test.standardCode}:{test.editionYear}
            </span>{' '}
            ({test.testMethod}) {test.testDate ? `· Tested ${test.testDate}` : ''}
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          {test.testTypeCode === 'CUBE_CRUSHING' && activeRun && !isStale && (
            <button className="btn-secondary" disabled={busy} onClick={() => void handlePreviewCubeCertificate()}>
              <FileCheck2 className="h-4 w-4" /> Certificate PDF
            </button>
          )}
          {canCalc && latestMeas && (isStale || !activeRun) && (
            <button className="btn-secondary" disabled={busy} onClick={() => void handleCalculate()}>
              <Calculator className="h-4 w-4" /> {isStale ? 'Recalculate' : 'Calculate'}
            </button>
          )}
          {canSubmit && (
            <button className="btn-primary" disabled={busy || !activeRun || isStale || hasErrors} onClick={() => setConfirmSubmit(true)}>
              <Send className="h-4 w-4" /> Submit for review
            </button>
          )}
        </div>
      </div>

      <TestWorkflowProgress
        status={test.status}
        hasMeasurements={Boolean(latestMeas)}
        hasResult={Boolean(activeRun)}
        isStale={isStale}
        hasErrors={hasErrors}
        canEdit={canEdit}
        canSubmit={canSubmit}
        canReview={canReview}
        canGenerateReport={canGenerateReport}
        projectId={test.projectId}
      />

      {isArchived && (
        <Alert kind="warning">Parent project is archived. This test record is read-only.</Alert>
      )}

      {isStale && (
        <Alert kind="warning">
          Raw measurements (Rev {latestMeas.revisionNo}) are newer than the current calculation run. Run Calculate to update results before submitting.
        </Alert>
      )}

      {activeRun && activeRun.validation.length > 0 && (
        <div className="space-y-2">
          {activeRun.validation.map((v, i) => (
            <Alert key={i} kind={v.severity === 'error' ? 'error' : 'warning'}>
              {v.message}
            </Alert>
          ))}
        </div>
      )}

      {test.testTypeCode === 'MOISTURE_CONTENT' && (
        <MoistureTestPanel
          key={`${test.id}-${latestMeas?.id ?? 0}`}
          initialInput={(latestMeas?.rawInput as MoistureRawInput | undefined) ?? null}
          result={(activeRun?.results as MoistureResult | undefined) ?? null}
          canEdit={canEdit}
          busy={busy}
          onSave={handleSave}
        />
      )}
      {test.testTypeCode === 'SIEVE_ANALYSIS' && (
        <SieveTestPanel
          key={`${test.id}-${latestMeas?.id ?? 0}`}
          initialInput={(latestMeas?.rawInput as SieveRawInput | undefined) ?? null}
          result={(activeRun?.results as SieveResult | undefined) ?? null}
          canEdit={canEdit}
          busy={busy}
          onSave={handleSave}
        />
      )}
      {test.testTypeCode === 'ATTERBERG_LIMITS' && (
        <AtterbergTestPanel
          key={`${test.id}-${latestMeas?.id ?? 0}`}
          initialInput={(latestMeas?.rawInput as AtterbergRawInput | undefined) ?? null}
          result={(activeRun?.results as AtterbergResult | undefined) ?? null}
          canEdit={canEdit}
          busy={busy}
          onSave={handleSave}
        />
      )}
      {test.testTypeCode === 'CBR' && (
        <CbrTestPanel
          key={`${test.id}-${latestMeas?.id ?? 0}`}
          initialInput={(latestMeas?.rawInput as CbrRawInput | undefined) ?? null}
          result={(activeRun?.results as CbrResult | undefined) ?? null}
          canEdit={canEdit}
          busy={busy}
          onSave={handleSave}
        />
      )}
      {test.testTypeCode === 'CUBE_CRUSHING' && (
        <CubeCrushingPanel
          key={`${test.id}-${latestMeas?.id ?? 0}`}
          initialInput={(latestMeas?.rawInput as CubeCrushingRawInput | undefined) ?? null}
          result={(activeRun?.results as CubeCrushingResult | undefined) ?? null}
          canEdit={canEdit}
          busy={busy}
          onSave={handleSave}
          onSaveCalculateAndCertificate={handleSaveCalculateAndCertificate}
          onPreviewCertificate={handlePreviewCubeCertificate}
          onExportCertificatePdf={handleExportCubeCertificatePdf}
        />
      )}
      {test.testTypeCode === 'PROCTOR' && (
        <ProctorTestPanel
          key={`${test.id}-${latestMeas?.id ?? 0}`}
          initialInput={(latestMeas?.rawInput as ProctorRawInput | undefined) ?? null}
          result={(activeRun?.results as ProctorResult | undefined) ?? null}
          canEdit={canEdit}
          busy={busy}
          onSave={handleSave}
        />
      )}
      {test.testTypeCode === 'SPECIFIC_GRAVITY' && (
        <SpecificGravityPanel
          key={`${test.id}-${latestMeas?.id ?? 0}`}
          initialInput={(latestMeas?.rawInput as SpecificGravityRawInput | undefined) ?? null}
          result={(activeRun?.results as SpecificGravityResult | undefined) ?? null}
          canEdit={canEdit}
          busy={busy}
          onSave={handleSave}
        />
      )}
      {test.testTypeCode === 'UCS' && (
        <UcsTestPanel
          key={`${test.id}-${latestMeas?.id ?? 0}`}
          initialInput={(latestMeas?.rawInput as UcsRawInput | undefined) ?? null}
          result={(activeRun?.results as UcsResult | undefined) ?? null}
          canEdit={canEdit}
          busy={busy}
          onSave={handleSave}
        />
      )}

      {test.testTypeCode === 'FA_SIEVE_ANALYSIS' && (
        <FineAggregateSievePanel
          key={`${test.id}-${latestMeas?.id ?? 0}`}
          testId={test.id}
          projectId={test.projectId}
          initialInput={(latestMeas?.rawInput as AggregateSieveRawInput | undefined) ?? null}
          result={(activeRun?.results as AggregateSieveResult | undefined) ?? null}
          canEdit={canEdit}
          busy={busy}
          onSave={handleSave}
        />
      )}

      {test.testTypeCode === 'CA_SIEVE_ANALYSIS' && (
        <AggregateSievePanel
          key={`${test.id}-${latestMeas?.id ?? 0}`}
          kind="COARSE"
          initialInput={(latestMeas?.rawInput as AggregateSieveRawInput | undefined) ?? null}
          result={(activeRun?.results as AggregateSieveResult | undefined) ?? null}
          canEdit={canEdit}
          busy={busy}
          onSave={handleSave}
        />
      )}

      {(test.testTypeCode === 'FA_SPECIFIC_GRAVITY' || test.testTypeCode === 'CA_SPECIFIC_GRAVITY') && (
        <AggregateSgAbsorptionPanel
          key={`${test.id}-${latestMeas?.id ?? 0}`}
          testId={test.id}
          projectId={test.projectId}
          kind={test.testTypeCode === 'FA_SPECIFIC_GRAVITY' ? 'FINE' : 'COARSE'}
          initialInput={(latestMeas?.rawInput as FineAggSgRawInput | CoarseAggSgRawInput | undefined) ?? null}
          result={(activeRun?.results as AggregateSgResult | undefined) ?? null}
          canEdit={canEdit}
          busy={busy}
          onSave={handleSave}
        />
      )}

      {(test.testTypeCode === 'FA_MOISTURE_CONTENT' || test.testTypeCode === 'CA_MOISTURE_CONTENT') && (
        <MoistureTestPanel
          key={`${test.id}-${latestMeas?.id ?? 0}`}
          initialInput={(latestMeas?.rawInput as MoistureRawInput | undefined) ?? null}
          result={(activeRun?.results as MoistureResult | undefined) ?? null}
          canEdit={canEdit}
          busy={busy}
          onSave={handleSave}
        />
      )}

      {test.testTypeCode === 'FA_SILT_CLAY' && (
        <SiltClayPanel
          key={`${test.id}-${latestMeas?.id ?? 0}`}
          initialInput={(latestMeas?.rawInput as SiltClayRawInput | undefined) ?? null}
          result={(activeRun?.results as SiltClayResult | undefined) ?? null}
          canEdit={canEdit}
          busy={busy}
          onSave={handleSave}
        />
      )}

      {test.testTypeCode === 'FA_PASSING_0063' && (
        <AggregatePassing0063Panel
          key={`${test.id}-${latestMeas?.id ?? 0}`}
          testId={test.id}
          projectId={test.projectId}
          initialInput={(latestMeas?.rawInput as AggregatePassing0063RawInput | undefined) ?? null}
          result={(activeRun?.results as AggregatePassing0063Result | undefined) ?? null}
          canEdit={canEdit}
          busy={busy}
          onSave={handleSave}
        />
      )}

      {test.testTypeCode === 'FA_BULKING' && (
        <SandBulkingPanel
          key={`${test.id}-${latestMeas?.id ?? 0}`}
          initialInput={(latestMeas?.rawInput as SandBulkingRawInput | undefined) ?? null}
          result={(activeRun?.results as SandBulkingResult | undefined) ?? null}
          canEdit={canEdit}
          busy={busy}
          onSave={handleSave}
        />
      )}

      {test.testTypeCode === 'FA_ORGANIC_IMPURITIES' && (
        <OrganicImpuritiesPanel
          key={`${test.id}-${latestMeas?.id ?? 0}`}
          initialInput={(latestMeas?.rawInput as OrganicImpuritiesRawInput | undefined) ?? null}
          result={(activeRun?.results as OrganicImpuritiesResult | undefined) ?? null}
          canEdit={canEdit}
          busy={busy}
          onSave={handleSave}
        />
      )}

      {test.testTypeCode === 'CA_ACV' && (
        <AcvAivPanel
          key={`${test.id}-${latestMeas?.id ?? 0}`}
          kind="ACV"
          initialInput={(latestMeas?.rawInput as AggregateAcvRawInput | undefined) ?? null}
          result={(activeRun?.results as AcvAivResult | undefined) ?? null}
          canEdit={canEdit}
          busy={busy}
          onSave={handleSave}
        />
      )}

      {test.testTypeCode === 'CA_AIV' && (
        <AggregateAivPanel
          key={`${test.id}-${latestMeas?.id ?? 0}`}
          testId={test.id}
          projectId={test.projectId}
          initialInput={(latestMeas?.rawInput as AggregateAivRawInput | undefined) ?? null}
          result={(activeRun?.results as AcvAivResult | undefined) ?? null}
          canEdit={canEdit}
          busy={busy}
          onSave={handleSave}
        />
      )}

      {test.testTypeCode === 'CA_TFV' && (
        <AggregateTfvPanel
          key={`${test.id}-${latestMeas?.id ?? 0}`}
          testId={test.id}
          projectId={test.projectId}
          initialInput={(latestMeas?.rawInput as AggregateTfvRawInput | undefined) ?? null}
          result={(activeRun?.results as AggregateTfvResult | undefined) ?? null}
          canEdit={canEdit}
          busy={busy}
          onSave={handleSave}
        />
      )}

      {(test.testTypeCode === 'CA_FLAKINESS' || test.testTypeCode === 'CA_ELONGATION') && (
        <ShapeIndexPanel
          key={`${test.id}-${latestMeas?.id ?? 0}`}
          testId={test.id}
          projectId={test.projectId}
          kind={test.testTypeCode === 'CA_FLAKINESS' ? 'FLAKINESS' : 'ELONGATION'}
          initialInput={(latestMeas?.rawInput as FlakinessRawInput | ElongationRawInput | undefined) ?? null}
          result={(activeRun?.results as ShapeIndexResult | undefined) ?? null}
          canEdit={canEdit}
          busy={busy}
          onSave={handleSave}
        />
      )}

      {test.testTypeCode === 'CA_LA_ABRASION' && (
        <LaAbrasionPanel
          key={`${test.id}-${latestMeas?.id ?? 0}`}
          initialInput={(latestMeas?.rawInput as LaAbrasionRawInput | undefined) ?? null}
          result={(activeRun?.results as LaAbrasionResult | undefined) ?? null}
          canEdit={canEdit}
          busy={busy}
          onSave={handleSave}
        />
      )}

      {test.testTypeCode === 'CA_BULK_DENSITY_VOIDS' && (
        <BulkDensityVoidsPanel
          key={`${test.id}-${latestMeas?.id ?? 0}`}
          initialInput={(latestMeas?.rawInput as BulkDensityVoidsRawInput | undefined) ?? null}
          result={(activeRun?.results as BulkDensityVoidsResult | undefined) ?? null}
          canEdit={canEdit}
          busy={busy}
          onSave={handleSave}
        />
      )}

      <QaActionBar testCategory="LAB" testId={test.id} status={test.status} readOnly={isArchived} onChanged={reload} />

      <details className="card p-4">
        <summary className="cursor-pointer select-none text-sm font-semibold text-slate-800">
          Measurement Revisions, Calculation History &amp; Equipment ({test.measurements.length} revisions · {test.resultsHistory.length} runs)
        </summary>
        <div className="mt-4 space-y-4">
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div className="rounded-lg border border-slate-200 p-3.5">
              <div className="mb-2 flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
                <History className="h-4 w-4 text-slate-400" /> Calculation run history
              </div>
              {test.resultsHistory.length === 0 ? (
                <p className="text-xs text-slate-500">No calculations run yet.</p>
              ) : (
                <ul className="divide-y divide-slate-100 text-xs">
                  {test.resultsHistory.map((r) => (
                    <li key={r.id} className="flex items-center justify-between py-2">
                      <div>
                        <span className="font-mono font-medium">Run #{r.runNo}</span> · {r.standardCode}:{r.editionYear} · engine v
                        {r.calculationVersion}
                        <div className="text-slate-400">
                          {r.calculatedByName ?? 'Unknown'} · {fmtDate(r.calculatedAt)}
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        {r.isCurrent && <StatusBadge tone="green">Current</StatusBadge>}
                        <button
                          className={`btn-secondary btn-sm ${activeRun?.id === r.id ? 'border-brand-500 text-brand-700' : ''}`}
                          onClick={() => setSelectedRunId(r.id)}
                        >
                          {activeRun?.id === r.id ? 'Viewing' : 'View'}
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="rounded-lg border border-slate-200 p-3.5">
              <div className="mb-2 flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
                <History className="h-4 w-4 text-slate-400" /> Raw measurement revisions
              </div>
              {test.measurements.length === 0 ? (
                <p className="text-xs text-slate-500">No raw measurements saved yet.</p>
              ) : (
                <ul className="divide-y divide-slate-100 text-xs">
                  {test.measurements.map((m) => (
                    <li key={m.id} className="flex items-center justify-between py-2">
                      <div>
                        <span className="font-mono font-medium">Revision {m.revisionNo}</span>
                        <div className="text-slate-400">
                          {m.enteredByName ?? 'Unknown'} · {fmtDate(m.enteredAt)}
                        </div>
                      </div>
                      {m.id === latestMeas?.id && <StatusBadge tone="blue">Latest</StatusBadge>}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>

          <LabTestEquipmentCard labTestId={test.id} canEdit={canEdit} />
        </div>
      </details>

      {confirmSubmit && (
        <ConfirmDialog
          title="Submit test for engineering review"
          confirmLabel="Submit"
          message={`Submit ${test.testReference} (${test.testTypeName}) for review? Measurements will be locked until an Engineer reviews or requests corrections.`}
          onCancel={() => setConfirmSubmit(false)}
          onConfirm={async () => {
            await call('lab:submit', { id: test.id })
            toast('success', 'Test submitted for review')
            setConfirmSubmit(false)
            reload()
          }}
        />
      )}

      {certReportPreview && (
        <ReportPreviewModal
          reportReference={certReportPreview.report.reportReference}
          reportTitle={certReportPreview.report.title}
          revision={certReportPreview.revision}
          onClose={() => setCertReportPreview(null)}
        />
      )}

      {certDirectPreview && (
        <DirectPdfPreviewModal
          title={`Concrete Cube Test Certificate — ${certDirectPreview.fileName}`}
          base64={certDirectPreview.base64}
          busy={busy}
          onSaveCopy={() => void handleExportCubeCertificatePdf()}
          onClose={() => setCertDirectPreview(null)}
        />
      )}
    </div>
  )
}

export function DirectPdfPreviewModal({
  title,
  base64,
  busy,
  onSaveCopy,
  onClose
}: {
  title: string
  base64: string
  busy: boolean
  onSaveCopy: () => void
  onClose: () => void
}) {
  const iframeRef = useRef<HTMLIFrameElement>(null)
  const [blobUrl, setBlobUrl] = useState<string | null>(null)

  useEffect(() => {
    const bin = atob(base64)
    const bytes = new Uint8Array(bin.length)
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
    const url = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }))
    setBlobUrl(url)
    return () => URL.revokeObjectURL(url)
  }, [base64])

  return (
    <Modal
      wide
      title={title}
      onClose={onClose}
      footer={
        <>
          <button
            className="btn-secondary"
            disabled={!blobUrl || busy}
            onClick={() => {
              iframeRef.current?.contentWindow?.focus()
              iframeRef.current?.contentWindow?.print()
            }}
          >
            <Printer className="h-4 w-4" /> Print
          </button>
          <button className="btn-primary" disabled={busy} onClick={onSaveCopy}>
            <Download className="h-4 w-4" /> Save Certificate PDF
          </button>
        </>
      }
    >
      {blobUrl ? (
        <iframe
          ref={iframeRef}
          src={blobUrl}
          title={title}
          className="h-[70vh] w-full rounded border border-slate-200 bg-slate-100"
        />
      ) : (
        <Spinner label="Rendering PDF preview…" />
      )}
    </Modal>
  )
}

function LabTestEquipmentCard({ labTestId, canEdit }: { labTestId: number; canEdit: boolean }) {
  const { can } = useAuth()
  const toast = useToast()
  const canViewQms = can('qms.view')
  const [selectedEqId, setSelectedEqId] = useState('')
  const [busy, setBusy] = useState(false)

  const { data: linked, reload } = useAsync(
    () => call<LabTestEquipmentRecord[]>('qms:equipment:labTestList', { id: labTestId }),
    [labTestId]
  )
  const { data: allEq } = useAsync(
    () => (canEdit && canViewQms ? call<EquipmentRecord[]>('qms:equipment:list', {}) : Promise.resolve([])),
    [canEdit, canViewQms]
  )

  const assignedIds = new Set((linked ?? []).map((x) => x.equipmentId))
  const availableEq = (allEq ?? []).filter((e) => !assignedIds.has(e.id) && e.status !== 'RETIRED')
  const anyWarnings = (linked ?? []).flatMap((item) => item.warnings.map((w) => `${item.equipmentCode}: ${w}`))

  const assign = async () => {
    if (!selectedEqId) return
    setBusy(true)
    try {
      const res = await call<{ items: LabTestEquipmentRecord[]; warnings: string[] }>('qms:equipment:labTestAssign', {
        labTestId,
        equipmentId: Number(selectedEqId)
      })
      if (res.warnings.length > 0) {
        toast('error', `Equipment linked with warning: ${res.warnings.join('; ')}`)
      } else {
        toast('success', 'Equipment linked to test')
      }
      setSelectedEqId('')
      reload()
    } catch (e) {
      toast('error', (e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const remove = async (equipmentId: number) => {
    setBusy(true)
    try {
      await call('qms:equipment:labTestRemove', { labTestId, equipmentId })
      reload()
    } catch (e) {
      toast('error', (e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="card space-y-3 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
          <Wrench className="h-4 w-4 text-slate-500" /> Equipment Used (Calibration &amp; Suitability)
        </div>
        {canEdit && canViewQms && (
          <div className="flex items-center gap-2">
            <select
              className="input h-8 w-72 py-1 text-xs"
              value={selectedEqId}
              onChange={(e) => setSelectedEqId(e.target.value)}
            >
              <option value="">Select equipment used…</option>
              {availableEq.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.equipmentCode} — {e.name} ({e.complianceFlag.replace(/_/g, ' ')})
                </option>
              ))}
            </select>
            <button className="btn-secondary btn-sm" disabled={busy || !selectedEqId} onClick={() => void assign()}>
              <Plus className="h-3.5 w-3.5" /> Link
            </button>
          </div>
        )}
      </div>

      {anyWarnings.length > 0 && (
        <Alert kind="warning">
          Equipment suitability notice: {anyWarnings.join(' · ')}
        </Alert>
      )}

      {(linked ?? []).length === 0 ? (
        <p className="text-xs text-slate-500">
          No calibrated equipment linked yet. Link balances, sieves, ovens or compression machines from the Equipment Quality register.
        </p>
      ) : (
        <ul className="divide-y divide-slate-100 text-xs">
          {(linked ?? []).map((item) => (
            <li key={item.linkId} className="flex items-center justify-between py-2">
              <div>
                <span className="font-mono font-semibold text-brand-700">{item.equipmentCode}</span> · {item.name}
                <span className="ml-2 text-slate-400">
                  Cal Due: {item.nextCalibrationDate ?? '—'} · Rule: {item.restrictionMode}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <StatusBadge
                  tone={
                    item.complianceFlag === 'OK'
                      ? 'green'
                      : item.complianceFlag === 'CALIBRATION_DUE_SOON' || item.complianceFlag === 'MISSING_CERTIFICATE'
                        ? 'amber'
                        : 'red'
                  }
                >
                  {item.complianceFlag.replace(/_/g, ' ')}
                </StatusBadge>
                {canEdit && (
                  <button
                    className="text-slate-400 hover:text-red-600"
                    disabled={busy}
                    title="Unlink equipment"
                    onClick={() => void remove(item.equipmentId)}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
