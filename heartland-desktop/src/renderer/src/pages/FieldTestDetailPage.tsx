import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { ArrowLeft, Calculator, FileCheck2, History, MapPin, Plus, Send, Trash2 } from 'lucide-react'
import type {
  DcpRawInput,
  DcpResult,
  FdtRawInput,
  FdtResult,
  FieldRawInput,
  FieldTestDetail,
  FieldTestSummary,
  FieldTestTypeCode,
  ReboundHammerRawInput,
  ReboundHammerResult,
  SptRawInput,
  SptResult
} from '@shared/field'
import type { ReportRecord, ReportRevisionRecord } from '@shared/reports'
import { call } from '../api'
import { useAuth } from '../auth'
import { useAsync } from '../hooks'
import { Alert, ConfirmDialog, Spinner, StatusBadge, fmtDate, useToast } from '../components/ui'
import { ReportPreviewModal } from '../components/ReportPreviewModal'
import { QaActionBar } from '../components/QaActionBar'
import { TestWorkflowProgress } from '../components/TestWorkflowProgress'
import { clearTestDraft, loadTestDraft, TestDraftProvider } from '../utils/testDrafts'
import { DirectPdfPreviewModal, TestWorkflowBadge } from './LabTestDetailPage'
import { AddProjectTestModal } from './workspace/AddProjectTestModal'
import { SptTestPanel } from './field/SptTestPanel'
import { DcpTestPanel } from './field/DcpTestPanel'
import { FdtTestPanel } from './field/FdtTestPanel'
import { ReboundHammerPanel } from './field/ReboundHammerPanel'

export function FieldTestDetailPage() {
  const { id } = useParams()
  const testId = Number(id)
  const navigate = useNavigate()
  const { can } = useAuth()
  const toast = useToast()

  const { data: test, error, reload } = useAsync(() => call<FieldTestDetail>('field:get', { id: testId }), [testId])
  const [siblings, setSiblings] = useState<FieldTestSummary[]>([])
  const [selectedRunId, setSelectedRunId] = useState<number | null>(null)
  const [busy, setBusy] = useState(false)
  const [draftResetTick, setDraftResetTick] = useState(0)
  const [draftSavedAt, setDraftSavedAt] = useState<string | null>(null)
  const suppressDraftFlushRef = useRef(false)
  const [confirmSubmit, setConfirmSubmit] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [addingPoint, setAddingPoint] = useState(false)
  const [certReportPreview, setCertReportPreview] = useState<{
    report: ReportRecord
    revision: ReportRevisionRecord
  } | null>(null)
  const [certDirectPreview, setCertDirectPreview] = useState<{ fileName: string; base64: string } | null>(null)

  useEffect(() => {
    if (!test) return
    let active = true
    call<FieldTestSummary[]>('field:list', { projectId: test.projectId, testTypeCode: test.testTypeCode })
      .then((list) => {
        if (active) setSiblings([...list].sort((a, b) => a.id - b.id))
      })
      .catch(() => {
        if (active) setSiblings([])
      })
    return () => {
      active = false
    }
  }, [test?.id, test?.projectId, test?.testTypeCode])

  const latestMeasId = test?.measurements[0]?.id ?? null

  useEffect(() => {
    suppressDraftFlushRef.current = false
    setDraftSavedAt(null)
  }, [test?.id, latestMeasId, draftResetTick])

  if (error) {
    return (
      <div className="space-y-4">
        <Link to="/field" className="btn-secondary btn-sm inline-flex">
          <ArrowLeft className="h-4 w-4" /> Field investigations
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
  const storedDraft = canEdit ? loadTestDraft<FieldRawInput>('field', test.id, latestMeas?.id ?? null) : null
  const effectiveRawInput = (storedDraft?.rawInput as FieldRawInput | undefined) ?? latestMeas?.rawInput ?? null
  const activeDraftTimestamp = draftSavedAt ?? storedDraft?.savedAt ?? null
  const panelKey = `${test.id}-${latestMeas?.id ?? 0}-${draftResetTick}`
  const activeRun =
    test.resultsHistory.find((r) => r.id === selectedRunId) ??
    test.resultsHistory.find((r) => r.isCurrent) ??
    test.resultsHistory[0] ??
    null
  const currentRun = test.resultsHistory.find((r) => r.isCurrent) ?? null

  const isStale =
    !!latestMeas &&
    !!test.resultsHistory.find((r) => r.isCurrent) &&
    test.resultsHistory.find((r) => r.isCurrent)!.measurementId !== latestMeas.id

  const handleSave = async (rawInput: FieldRawInput) => {
    setBusy(true)
    try {
      await call('field:saveMeasurements', { id: test.id, rawInput })
      suppressDraftFlushRef.current = true
      clearTestDraft('field', test.id)
      setDraftSavedAt(null)
      if (canCalc) {
        try {
          await call('field:calculate', { id: test.id })
          toast('success', 'Measurements saved & calculated')
        } catch (calcErr) {
          toast('error', `Measurements saved, but calculation reported: ${(calcErr as Error).message}`)
        }
      } else {
        toast('success', 'Field measurements saved')
      }
      setSelectedRunId(null)
      reload()
    } catch (e) {
      toast('error', (e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const openFdtCertificatePreview = async () => {
    if (can('reports.generate')) {
      const report = await call<ReportRecord>('reports:generate', {
        projectId: test.projectId,
        reportKind: 'INDIVIDUAL_FIELD',
        targetId: test.id
      })
      if (report.revisions[0]) {
        setCertReportPreview({ report, revision: report.revisions[0] })
      }
      toast('success', 'FDT Certificate issued')
    } else {
      const res = await call<{ fileName: string; base64: string }>('field:previewFdtCertificatePdf', { id: test.id })
      setCertDirectPreview(res)
    }
  }

  const exportDcpReportPdf = async () => {
    setBusy(true)
    try {
      const report = await call<ReportRecord>('reports:generate', {
        projectId: test.projectId,
        reportKind: 'INDIVIDUAL_FIELD',
        targetId: test.id
      })
      const revision = report.revisions[0]
      if (revision) {
        const saved = await call<{ saved: boolean; path?: string }>('reports:saveAs', { revisionId: revision.id })
        setCertReportPreview({ report, revision })
        if (saved.saved) toast('success', `Saved DCP results PDF to ${saved.path ?? 'selected location'}`)
      }
    } catch (e) {
      toast('error', (e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const handleCalculate = async () => {
    setBusy(true)
    try {
      const updated = await call<FieldTestDetail>('field:calculate', { id: test.id })
      toast('success', 'Calculation completed')
      setSelectedRunId(null)
      reload()
      if (test.testTypeCode === 'FDT') {
        const latestRun = updated.resultsHistory.find((r) => r.isCurrent) ?? updated.resultsHistory[0]
        const hasCalcError = latestRun?.validation.some((v) => v.severity === 'error') ?? false
        if (latestRun && !hasCalcError) {
          await openFdtCertificatePreview()
        }
      }
    } catch (e) {
      toast('error', (e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const handlePreviewFdtCertificate = async () => {
    setBusy(true)
    try {
      await openFdtCertificatePreview()
    } catch (e) {
      toast('error', (e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const handleSaveCalculateAndCertificate = async (rawInput: FieldRawInput) => {
    setBusy(true)
    try {
      await call('field:saveMeasurements', { id: test.id, rawInput })
      suppressDraftFlushRef.current = true
      clearTestDraft('field', test.id)
      setDraftSavedAt(null)
      const updated = await call<FieldTestDetail>('field:calculate', { id: test.id })
      setSelectedRunId(null)
      reload()
      const latestRun = updated.resultsHistory.find((r) => r.isCurrent) ?? updated.resultsHistory[0]
      if (latestRun && !latestRun.validation.some((v) => v.severity === 'error')) {
        await openFdtCertificatePreview()
      } else {
        toast('error', 'Calculation completed with validation errors; fix highlighted errors before issuing certificate')
      }
    } catch (e) {
      toast('error', (e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const handleExportFdtCertificatePdf = async () => {
    setBusy(true)
    try {
      const res = await call<{ saved: boolean; path?: string }>('field:exportFdtCertificatePdf', { id: test.id })
      if (res.saved) toast('success', `Saved FDT Certificate PDF to ${res.path ?? 'selected path'}`)
    } catch (e) {
      toast('error', (e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const hasErrors = activeRun?.validation.some((v) => v.severity === 'error') ?? false
  const canReview = can('results.review') || can('results.approve')
  const canGenerateReport = can('reports.generate')
  const canDelete =
    !isArchived &&
    test.status !== 'APPROVED' &&
    test.status !== 'RELEASED' &&
    (test.status === 'DRAFT' || test.status === 'CORRECTION_REQUESTED'
      ? can('measurements.enter') || canReview || can('projects.edit')
      : canReview || can('projects.edit'))

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="mb-1 flex items-center gap-3 text-xs font-medium text-slate-500">
            <Link to={`/projects/${test.projectId}`} className="inline-flex items-center gap-1 font-semibold text-brand-700 hover:underline">
              <ArrowLeft className="h-3.5 w-3.5" /> Back to {test.projectName}
            </Link>
            <span>·</span>
            <Link to="/field" className="hover:text-slate-800">
              All Field Investigations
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
            Location <span className="font-medium text-slate-700">{test.locationName}</span>
            {test.boreholeReference && (
              <>
                {' '}
                · Borehole <span className="font-mono font-medium text-slate-700">{test.boreholeReference}</span>
              </>
            )}{' '}
            · Standard{' '}
            <span className="font-medium text-slate-700">
              {test.standardCode}:{test.editionYear}
            </span>{' '}
            {test.testDate ? `· Tested ${test.testDate}` : ''}
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          {test.testTypeCode === 'FDT' && activeRun && !isStale && (
            <button className="btn-secondary" disabled={busy} onClick={() => void handlePreviewFdtCertificate()}>
              <FileCheck2 className="h-4 w-4" /> FDT Certificate PDF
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
          {canDelete && (
            <button
              type="button"
              className="btn-ghost text-red-600 hover:bg-red-50 hover:text-red-700"
              disabled={busy}
              onClick={() => setConfirmDelete(true)}
            >
              <Trash2 className="h-4 w-4" /> Delete Test
            </button>
          )}
        </div>
      </div>

      {/* Multi-Position / Trial Pit Switcher for same field test type */}
      {(siblings.length > 0 || (can('measurements.enter') && !isArchived)) && (
        <div className="card flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="mr-1 inline-flex items-center gap-1 text-xs font-semibold uppercase tracking-wide text-slate-500">
              <MapPin className="h-3.5 w-3.5 text-sky-600" /> Test Points ({Math.max(1, siblings.length)}):
            </span>
            {(siblings.length > 0 ? siblings : [test]).map((s) => {
              const active = s.id === test.id
              const label = s.boreholeReference ? `${s.locationName} (${s.boreholeReference})` : s.locationName
              return (
                <Link
                  key={s.id}
                  to={`/field/${s.id}`}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors ${
                    active
                      ? 'border-brand-600 bg-brand-50 text-brand-800 shadow-xs'
                      : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50'
                  }`}
                >
                  <span>{label}</span>
                  <span className="font-mono text-[10px] text-slate-400">{s.testReference}</span>
                </Link>
              )
            })}
          </div>
          {can('measurements.enter') && !isArchived && (
            <button
              type="button"
              className="btn-secondary btn-sm text-brand-700"
              onClick={() => setAddingPoint(true)}
            >
              <Plus className="h-3.5 w-3.5" /> Add Position / Trial Pit
            </button>
          )}
        </div>
      )}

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

      {isArchived && <Alert kind="warning">Parent project is archived. This field investigation is read-only.</Alert>}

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

      {canEdit && activeDraftTimestamp && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-200 bg-amber-50/90 px-3.5 py-2 text-xs text-amber-900">
          <span>
            <strong>Unsaved draft auto-saved locally</strong> ({new Date(activeDraftTimestamp).toLocaleTimeString()}) — your entries stay safe if you leave this page. Click <strong>Save raw measurements</strong> to commit to the field record.
          </span>
          <button
            type="button"
            className="btn-secondary btn-sm bg-white"
            onClick={() => {
              suppressDraftFlushRef.current = true
              clearTestDraft('field', test.id)
              setDraftSavedAt(null)
              setDraftResetTick((t) => t + 1)
              toast('success', 'Discarded local unsaved draft')
            }}
          >
            Discard draft
          </button>
        </div>
      )}

      <TestDraftProvider
        kind="field"
        testId={test.id}
        baseMeasurementId={latestMeas?.id ?? null}
        enabled={canEdit}
        suppressRef={suppressDraftFlushRef}
        onDraftSaved={(ts) => setDraftSavedAt(ts)}
      >
      {test.testTypeCode === 'SPT' && (
        <SptTestPanel
          key={panelKey}
          testId={test.id}
          projectId={test.projectId}
          projectName={test.projectName}
          locationName={test.locationName}
          testReference={test.testReference}
          testDate={test.testDate}
          technicianName={test.technicianName}
          initialInput={(effectiveRawInput as SptRawInput | undefined) ?? null}
          result={(activeRun?.results as SptResult | undefined) ?? null}
          canEdit={canEdit}
          busy={busy}
          onSave={handleSave}
        />
      )}
      {test.testTypeCode === 'DCP' && (
        <DcpTestPanel
          key={panelKey}
          testId={test.id}
          projectId={test.projectId}
          projectName={test.projectName}
          locationName={test.locationName}
          testReference={test.testReference}
          testDate={test.testDate}
          technicianName={test.technicianName}
          initialInput={(effectiveRawInput as DcpRawInput | undefined) ?? null}
          result={(activeRun?.results as DcpResult | undefined) ?? null}
          canEdit={canEdit}
          busy={busy}
          canGenerateReport={
            can('reports.generate') &&
            !!currentRun &&
            !isStale &&
            !currentRun.validation.some((v) => v.severity === 'error')
          }
          reportDisabledReason={
            !can('reports.generate')
              ? 'Your account does not have permission to generate reports.'
              : isStale
                ? 'Save and recalculate the latest measurements before exporting.'
                : !currentRun
                  ? 'Run the DCP calculation before exporting.'
                : currentRun?.validation.some((v) => v.severity === 'error')
                  ? 'Fix the calculation errors before exporting the report.'
                  : undefined
          }
          onExportPdf={exportDcpReportPdf}
          onSave={handleSave}
        />
      )}
      {test.testTypeCode === 'FDT' && (
        <FdtTestPanel
          key={panelKey}
          initialInput={(effectiveRawInput as FdtRawInput | undefined) ?? null}
          result={(activeRun?.results as FdtResult | undefined) ?? null}
          canEdit={canEdit}
          busy={busy}
          onSave={handleSave}
          onSaveCalculateAndCertificate={handleSaveCalculateAndCertificate}
          onPreviewCertificate={handlePreviewFdtCertificate}
          onExportCertificatePdf={handleExportFdtCertificatePdf}
        />
      )}
      {test.testTypeCode === 'REBOUND_HAMMER' && (
        <ReboundHammerPanel
          key={panelKey}
          initialInput={(effectiveRawInput as ReboundHammerRawInput | undefined) ?? null}
          result={(activeRun?.results as ReboundHammerResult | undefined) ?? null}
          canEdit={canEdit}
          busy={busy}
          onSave={handleSave}
        />
      )}
      </TestDraftProvider>

      <QaActionBar testCategory="FIELD" testId={test.id} status={test.status} readOnly={isArchived} onChanged={reload} />

      <details className="card p-4">
        <summary className="cursor-pointer select-none text-sm font-semibold text-slate-800">
          Measurement Revisions &amp; Calculation History ({test.measurements.length} revisions · {test.resultsHistory.length} runs)
        </summary>
        <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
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
      </details>

      {confirmSubmit && (
        <ConfirmDialog
          title="Submit field investigation for review"
          confirmLabel="Submit"
          message={`Submit ${test.testReference} (${test.testTypeName}) for review? Measurements will be locked until an Engineer reviews or requests corrections.`}
          onCancel={() => setConfirmSubmit(false)}
          onConfirm={async () => {
            await call('field:submit', { id: test.id })
            toast('success', 'Field investigation submitted for review')
            setConfirmSubmit(false)
            reload()
          }}
        />
      )}

      {confirmDelete && (
        <ConfirmDialog
          title="Delete field investigation"
          danger
          confirmLabel="Delete test"
          message={`Delete ${test.testReference} (${test.testTypeName} — ${test.locationName})? This removes the test record and any draft measurements, and records the deletion in the audit log.`}
          onCancel={() => setConfirmDelete(false)}
          onConfirm={async (reason) => {
            await call('field:delete', { id: test.id, reason })
            suppressDraftFlushRef.current = true
            clearTestDraft('field', test.id)
            toast('success', `Deleted ${test.testReference}`)
            setConfirmDelete(false)
            navigate(`/projects/${test.projectId}`)
          }}
        />
      )}

      {addingPoint && (
        <AddProjectTestModal
          projectId={test.projectId}
          projectLocation={test.locationName || ''}
          initialChoice={{ kind: 'FIELD', code: test.testTypeCode as FieldTestTypeCode }}
          onClose={() => setAddingPoint(false)}
          onCreatedField={(created) => {
            setAddingPoint(false)
            navigate(`/field/${created.id}`)
          }}
          onCreatedLab={() => setAddingPoint(false)}
          onCreatedMany={({ firstId }) => {
            setAddingPoint(false)
            navigate(`/field/${firstId}`)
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
          title={`FDT Certificate — ${certDirectPreview.fileName}`}
          base64={certDirectPreview.base64}
          busy={busy}
          onSaveCopy={() => void handleExportFdtCertificatePdf()}
          onClose={() => setCertDirectPreview(null)}
        />
      )}
    </div>
  )
}
