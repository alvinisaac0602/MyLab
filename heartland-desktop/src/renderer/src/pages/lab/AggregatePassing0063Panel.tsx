import { useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { AlertTriangle, CheckCircle2, FileSpreadsheet, Plus, Save, Trash2 } from 'lucide-react'
import type {
  AggregatePassing0063RawInput,
  AggregatePassing0063Result,
  Passing0063TrialInput
} from '@shared/aggregates'
import { AGG_FA_PASSING_0063_DOC_META } from '@shared/aggregates'
import { call } from '../../api'
import { numOrNull, toStr } from '../../hooks'
import { Field, StatusBadge, useToast } from '../../components/ui'

export const DEFAULT_PASSING_0063_INPUT: AggregatePassing0063RawInput = {
  projectName: '',
  clientName: '',
  sampleReference: '',
  samplingDate: '',
  testingDate: '',
  source: 'JESANI QUARRY',
  sampleDescription: 'Quarry Dust (0–5 mm)',
  technicianName: '',
  specMaxPassingPct: 5,
  preparedBy: '',
  checkedBy: '',
  approvedBy: AGG_FA_PASSING_0063_DOC_META.approvedBy,
  observations: '',
  trials: [
    { trialId: '1', initialDryMassAG: 500, dryMassAfterWashingBG: 483.0 },
    { trialId: '2', initialDryMassAG: 500, dryMassAfterWashingBG: 483.0 }
  ]
}

export interface Passing0063Preset {
  name: string
  source: string
  sampleDescription: string
  specMaxPassingPct: number | null
  trials: Passing0063TrialInput[]
}

export const PASSING_0063_PRESETS: readonly Passing0063Preset[] = [
  {
    name: 'JESANI QUARRY — Quarry Dust (3.40% Passing)',
    source: 'JESANI QUARRY',
    sampleDescription: 'Quarry Dust (0–5 mm)',
    specMaxPassingPct: 5,
    trials: DEFAULT_PASSING_0063_INPUT.trials
  },
  {
    name: 'GLA QUARRY — Quarry Dust (6.70% Passing — Spec Alert)',
    source: 'GLA QUARRY',
    sampleDescription: 'Crushed Quarry Dust (0–5 mm)',
    specMaxPassingPct: 5,
    trials: [
      { trialId: '1', initialDryMassAG: 500, dryMassAfterWashingBG: 466.5 },
      { trialId: '2', initialDryMassAG: 500, dryMassAfterWashingBG: 466.5 }
    ]
  },
  {
    name: 'Natural River Sand (2.40% Passing)',
    source: 'River Source',
    sampleDescription: 'Washed Natural River Sand',
    specMaxPassingPct: 3,
    trials: [
      { trialId: '1', initialDryMassAG: 500, dryMassAfterWashingBG: 488.0 },
      { trialId: '2', initialDryMassAG: 500, dryMassAfterWashingBG: 488.0 }
    ]
  },
  {
    name: 'Blank HEL/TF/3-D Template',
    source: '',
    sampleDescription: '',
    specMaxPassingPct: null,
    trials: [
      { trialId: '1', initialDryMassAG: 0, dryMassAfterWashingBG: 0 },
      { trialId: '2', initialDryMassAG: 0, dryMassAfterWashingBG: 0 }
    ]
  }
]

export function AggregatePassing0063Panel({
  testId,
  projectId,
  initialInput,
  result,
  canEdit,
  busy,
  onSave
}: {
  testId: number
  projectId: number
  initialInput: AggregatePassing0063RawInput | null
  result: AggregatePassing0063Result | null
  canEdit: boolean
  busy: boolean
  onSave: (input: AggregatePassing0063RawInput) => Promise<void>
}) {
  const toast = useToast()
  const gridRef = useRef<HTMLDivElement>(null)
  const init = initialInput ?? DEFAULT_PASSING_0063_INPUT

  const [projectName, setProjectName] = useState(init.projectName ?? '')
  const [clientName, setClientName] = useState(init.clientName ?? '')
  const [sampleReference, setSampleReference] = useState(init.sampleReference ?? '')
  const [samplingDate, setSamplingDate] = useState(init.samplingDate ?? '')
  const [testingDate, setTestingDate] = useState(init.testingDate ?? '')
  const [source, setSource] = useState(init.source ?? '')
  const [sampleDescription, setSampleDescription] = useState(init.sampleDescription ?? 'Fine Aggregate')
  const [technicianName, setTechnicianName] = useState(init.technicianName ?? '')
  const [specMaxPassingPct, setSpecMaxPassingPct] = useState<number | null>(init.specMaxPassingPct ?? null)
  const [preparedBy, setPreparedBy] = useState(init.preparedBy ?? '')
  const [checkedBy, setCheckedBy] = useState(init.checkedBy ?? '')
  const [approvedBy, setApprovedBy] = useState(init.approvedBy ?? AGG_FA_PASSING_0063_DOC_META.approvedBy)
  const [observations, setObservations] = useState(init.observations ?? '')
  const [trials, setTrials] = useState<Passing0063TrialInput[]>(
    init.trials?.length ? init.trials : DEFAULT_PASSING_0063_INPUT.trials
  )
  const [exporting, setExporting] = useState(false)

  const live = useMemo(() => {
    const rows = trials.map((t) => {
      const a = t.initialDryMassAG
      const b = t.dryMassAfterWashingBG
      const active = a > 0 || b > 0
      const valid = active && a > 0 && b >= 0 && b <= a
      const errMsg = !active
        ? null
        : a <= 0
          ? 'A must be > 0'
          : b > a
            ? 'B cannot exceed A'
            : null
      const passingG = valid ? a - b : null
      const pctPass = valid ? ((a - b) / a) * 100 : null
      const pctRet = valid ? (b / a) * 100 : null
      return { active, valid, errMsg, a, b, passingG, pctPass, pctRet }
    })

    const avg = (arr: (number | null)[]) => {
      const nums = arr.filter((x): x is number => x != null)
      return nums.length > 0 ? nums.reduce((p, q) => p + q, 0) / nums.length : null
    }

    const avgA = avg(rows.map((r) => (r.active && r.a > 0 ? r.a : null)))
    const avgB = avg(rows.map((r) => (r.active ? r.b : null)))
    const avgPassG = avg(rows.map((r) => r.passingG))
    const avgPctPass = avg(rows.map((r) => r.pctPass))
    const avgPctRet = avg(rows.map((r) => r.pctRet))
    const activeCount = rows.filter((r) => r.active).length
    const hasRowError = rows.some((r) => r.errMsg != null)
    const specPass =
      specMaxPassingPct != null && avgPctPass != null ? Number(avgPctPass.toFixed(2)) <= specMaxPassingPct : null

    return { rows, avgA, avgB, avgPassG, avgPctPass, avgPctRet, activeCount, hasRowError, specPass }
  }, [trials, specMaxPassingPct])

  const handleKey = (e: KeyboardEvent<HTMLInputElement>, col: number, row: number) => {
    if (e.key !== 'Enter' && e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return
    e.preventDefault()
    const next = e.key === 'ArrowUp' ? row - 1 : row + 1
    const el = gridRef.current?.querySelector<HTMLInputElement>(`input[data-col="${col}"][data-row="${next}"]`)
    if (el) {
      el.focus()
      el.select()
    }
  }

  const applyPreset = (p: Passing0063Preset) => {
    setSource(p.source)
    setSampleDescription(p.sampleDescription)
    setSpecMaxPassingPct(p.specMaxPassingPct)
    setTrials(p.trials)
    toast('success', `Loaded ${p.name}`)
  }

  const handleSaveClick = async () => {
    await onSave({
      projectName,
      clientName,
      sampleReference,
      samplingDate,
      testingDate,
      source,
      sampleDescription,
      technicianName,
      specMaxPassingPct,
      preparedBy,
      checkedBy,
      approvedBy,
      observations,
      trials
    })
  }

  const handleExportXlsx = async () => {
    setExporting(true)
    try {
      const res = await call<{ saved: boolean; filePath?: string; sheetsCount?: number }>(
        'lab:exportAggPassing0063Xlsx',
        { id: testId, projectId }
      )
      if (res.saved) {
        toast('success', `Exported HEL/TF/3-D workbook (${res.sheetsCount ?? 2} sheets)`)
      }
    } catch (e) {
      toast('error', e instanceof Error ? e.message : 'Excel export failed')
    } finally {
      setExporting(false)
    }
  }

  const numCls =
    'h-7 w-full bg-transparent px-2 text-right font-mono text-xs text-slate-900 outline-none focus:bg-white focus:ring-2 focus:ring-inset focus:ring-brand-600 disabled:text-slate-600'

  return (
    <div ref={gridRef} className="space-y-4">
      {/* Controlled Header Banner (HEL/TF/3-D) */}
      <div className="card overflow-hidden border border-slate-300">
        <div className="flex flex-wrap items-center justify-between gap-3 bg-gradient-to-r from-slate-900 via-slate-800 to-brand-900 px-4 py-3 text-white">
          <div className="space-y-0.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded border border-brand-400/40 bg-brand-500/30 px-2 py-0.5 font-mono text-xs font-bold text-brand-100">
                {AGG_FA_PASSING_0063_DOC_META.formCode}
              </span>
              <span className="rounded bg-slate-700/70 px-2 py-0.5 text-[11px] text-slate-200">
                Rev. {AGG_FA_PASSING_0063_DOC_META.revNo} · Issue {AGG_FA_PASSING_0063_DOC_META.issueNo}
              </span>
              <StatusBadge tone={result ? 'green' : 'blue'}>
                {result ? 'Calculated Result Saved' : 'Live Worksheet'}
              </StatusBadge>
            </div>
            <h3 className="text-sm font-bold tracking-wide text-white">
              {AGG_FA_PASSING_0063_DOC_META.title} — {AGG_FA_PASSING_0063_DOC_META.standard}
            </h3>
            <p className="text-[11px] text-slate-300">
              Washing over BS 0.063 mm sieve ({AGG_FA_PASSING_0063_DOC_META.bsStandard}) · Effective{' '}
              {AGG_FA_PASSING_0063_DOC_META.effectiveDate} · Review {AGG_FA_PASSING_0063_DOC_META.revisionDate}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              className="btn-secondary btn-sm border-slate-600 bg-slate-800 text-white hover:bg-slate-700"
              disabled={exporting}
              onClick={() => void handleExportXlsx()}
            >
              <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-400" />
              {exporting ? 'Exporting…' : 'Export HEL/TF/3-D (.xlsx)'}
            </button>
            {canEdit && (
              <>
                <button
                  type="button"
                  className="btn-secondary btn-sm"
                  onClick={() =>
                    setTrials((p) => [...p, { trialId: String(p.length + 1), initialDryMassAG: 0, dryMassAfterWashingBG: 0 }])
                  }
                >
                  <Plus className="h-3.5 w-3.5" /> Add Test Column
                </button>
                <button type="button" className="btn-primary btn-sm" disabled={busy} onClick={() => void handleSaveClick()}>
                  <Save className="h-3.5 w-3.5" /> Save Measurements
                </button>
              </>
            )}
          </div>
        </div>

        {/* Presets Bar */}
        {canEdit && (
          <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 bg-slate-100/80 px-4 py-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-600">HEL/TF/3-D Presets:</span>
            {PASSING_0063_PRESETS.map((p) => (
              <button
                key={p.name}
                type="button"
                className="rounded border border-slate-300 bg-white px-2 py-0.5 text-[11px] font-medium text-slate-700 transition hover:border-brand-400 hover:bg-brand-50 hover:text-brand-800"
                onClick={() => applyPreset(p)}
              >
                {p.name}
              </button>
            ))}
          </div>
        )}

        {/* Specimen & Project Metadata */}
        <div className="grid grid-cols-1 gap-3 border-b border-slate-200 bg-slate-50 p-4 sm:grid-cols-3 lg:grid-cols-5">
          <Field label="Project">
            <input className="input" disabled={!canEdit} value={projectName} onChange={(e) => setProjectName(e.target.value)} />
          </Field>
          <Field label="Client">
            <input className="input" disabled={!canEdit} value={clientName} onChange={(e) => setClientName(e.target.value)} />
          </Field>
          <Field label="Sample Reference">
            <input
              className="input"
              disabled={!canEdit}
              value={sampleReference}
              onChange={(e) => setSampleReference(e.target.value)}
            />
          </Field>
          <Field label="Source">
            <input
              className="input"
              disabled={!canEdit}
              placeholder="e.g. JESANI QUARRY"
              value={source}
              onChange={(e) => setSource(e.target.value)}
            />
          </Field>
          <Field label="Sample Description">
            <input
              className="input"
              disabled={!canEdit}
              placeholder="e.g. Quarry Dust (0–5 mm)"
              value={sampleDescription}
              onChange={(e) => setSampleDescription(e.target.value)}
            />
          </Field>
          <Field label="Sampling Date">
            <input className="input" type="date" disabled={!canEdit} value={samplingDate} onChange={(e) => setSamplingDate(e.target.value)} />
          </Field>
          <Field label="Testing Date">
            <input className="input" type="date" disabled={!canEdit} value={testingDate} onChange={(e) => setTestingDate(e.target.value)} />
          </Field>
          <Field label="Technician">
            <input className="input" disabled={!canEdit} value={technicianName} onChange={(e) => setTechnicianName(e.target.value)} />
          </Field>
          <Field label="Max Passing Spec (%)">
            <input
              className="input font-mono"
              type="number"
              step="any"
              min="0"
              max="100"
              placeholder="Optional (e.g. 5)"
              disabled={!canEdit}
              value={toStr(specMaxPassingPct)}
              onChange={(e) => setSpecMaxPassingPct(numOrNull(e.target.value))}
            />
          </Field>
        </div>
      </div>

      {/* Excel-Style Spreadsheet Determination Table */}
      <div className="card space-y-4 border border-slate-300 p-4">
        <div className="overflow-x-auto rounded border border-slate-300">
          <table className="w-full min-w-[700px] border-collapse text-xs">
            <thead>
              <tr className="bg-slate-800 text-center font-bold text-white">
                <th className="w-96 border-b border-r border-slate-600 px-3 py-2 text-left">Test Determination</th>
                <th className="w-32 border-b border-r border-slate-600 px-2 py-2">Symbol / Formula</th>
                {trials.map((t, idx) => (
                  <th key={idx} className="border-b border-r border-slate-600 p-0">
                    <div className="flex items-center justify-between px-2 py-1">
                      <input
                        className="h-7 w-full bg-transparent px-2 text-center font-mono text-xs font-bold text-white outline-none focus:bg-slate-700"
                        disabled={!canEdit}
                        value={t.trialId}
                        onChange={(e) =>
                          setTrials((p) => p.map((x, i) => (i === idx ? { ...x, trialId: e.target.value } : x)))
                        }
                      />
                      {canEdit && trials.length > 1 && (
                        <button
                          type="button"
                          className="p-1 text-slate-300 hover:text-red-300"
                          onClick={() => setTrials((p) => p.filter((_, i) => i !== idx))}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </th>
                ))}
                <th className="w-32 border-b border-slate-600 bg-slate-900 px-2 py-2">Average</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              <tr>
                <td className="border-r border-slate-300 px-3 py-1.5 font-medium text-slate-800">
                  Initial dry weight before washing, A
                </td>
                <td className="border-r border-slate-300 text-center font-mono font-bold text-brand-800">A (g)</td>
                {trials.map((t, idx) => (
                  <td key={idx} className={`border-r border-slate-300 p-0 ${canEdit ? 'bg-sky-50/40' : 'bg-white'}`}>
                    <input
                      className={numCls}
                      type="number"
                      step="any"
                      min="0"
                      disabled={!canEdit}
                      data-col={idx}
                      data-row={0}
                      onKeyDown={(e) => handleKey(e, idx, 0)}
                      value={t.initialDryMassAG}
                      onChange={(e) =>
                        setTrials((p) =>
                          p.map((x, i) => (i === idx ? { ...x, initialDryMassAG: Number(e.target.value) } : x))
                        )
                      }
                    />
                  </td>
                ))}
                <td className="bg-slate-50 px-2 py-1.5 text-right font-mono font-semibold text-slate-700">
                  {live.avgA != null ? live.avgA.toFixed(1) : '—'}
                </td>
              </tr>

              <tr>
                <td className="border-r border-slate-300 px-3 py-1.5 font-medium text-slate-800">
                  Dry weight after washing on BS sieve 0.063mm, B
                </td>
                <td className="border-r border-slate-300 text-center font-mono font-bold text-brand-800">B (g)</td>
                {trials.map((t, idx) => (
                  <td key={idx} className={`border-r border-slate-300 p-0 ${canEdit ? 'bg-sky-50/40' : 'bg-white'}`}>
                    <input
                      className={numCls}
                      type="number"
                      step="any"
                      min="0"
                      disabled={!canEdit}
                      data-col={idx}
                      data-row={1}
                      onKeyDown={(e) => handleKey(e, idx, 1)}
                      value={t.dryMassAfterWashingBG}
                      onChange={(e) =>
                        setTrials((p) =>
                          p.map((x, i) => (i === idx ? { ...x, dryMassAfterWashingBG: Number(e.target.value) } : x))
                        )
                      }
                    />
                  </td>
                ))}
                <td className="bg-slate-50 px-2 py-1.5 text-right font-mono font-semibold text-slate-700">
                  {live.avgB != null ? live.avgB.toFixed(1) : '—'}
                </td>
              </tr>

              <tr className="bg-slate-50">
                <td className="border-r border-slate-300 px-3 py-1.5 font-medium text-slate-800">
                  Weight passing BS test sieve 0.063mm, A − B
                </td>
                <td className="border-r border-slate-300 text-center font-mono text-[11px] text-slate-600">A − B (g)</td>
                {live.rows.map((r, idx) => (
                  <td key={idx} className="border-r border-slate-300 px-2 py-1.5 text-right font-mono text-slate-800">
                    {r.errMsg ? (
                      <span className="text-red-600">{r.errMsg}</span>
                    ) : r.passingG != null ? (
                      r.passingG.toFixed(2)
                    ) : (
                      '—'
                    )}
                  </td>
                ))}
                <td className="bg-slate-100 px-2 py-1.5 text-right font-mono font-semibold text-slate-800">
                  {live.avgPassG != null ? live.avgPassG.toFixed(2) : '—'}
                </td>
              </tr>

              <tr className="bg-amber-50/70 font-bold">
                <td className="border-r border-slate-300 px-3 py-2 text-slate-900">Fine Passing 0.063mm Sieve (%)</td>
                <td className="border-r border-slate-300 text-center font-mono text-[11px] text-amber-900">
                  ((A − B) / A) × 100
                </td>
                {live.rows.map((r, idx) => (
                  <td key={idx} className="border-r border-slate-300 px-2 py-2 text-right font-mono text-amber-950">
                    {r.pctPass != null ? `${r.pctPass.toFixed(2)}%` : '—'}
                  </td>
                ))}
                <td className="bg-amber-200/60 px-2 py-2 text-right font-mono font-bold text-amber-950">
                  {live.avgPctPass != null ? `${live.avgPctPass.toFixed(2)}%` : '—'}
                </td>
              </tr>

              <tr className="bg-sky-50/50 font-semibold">
                <td className="border-r border-slate-300 px-3 py-2 text-slate-900">Fine Retained on 0.063mm Sieve (%)</td>
                <td className="border-r border-slate-300 text-center font-mono text-[11px] text-slate-700">
                  (B / A) × 100
                </td>
                {live.rows.map((r, idx) => (
                  <td key={idx} className="border-r border-slate-300 px-2 py-2 text-right font-mono text-slate-900">
                    {r.pctRet != null ? `${r.pctRet.toFixed(2)}%` : '—'}
                  </td>
                ))}
                <td className="bg-sky-100/70 px-2 py-2 text-right font-mono font-bold text-slate-900">
                  {live.avgPctRet != null ? `${live.avgPctRet.toFixed(2)}%` : '—'}
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        {/* Live Spec & Validation Alerts */}
        {live.hasRowError && (
          <div className="flex items-center gap-2 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>Dry weight after washing (B) cannot exceed initial dry weight before washing (A).</span>
          </div>
        )}
        {live.specPass === false && (
          <div className="flex items-center gap-2 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>
              Average fine passing 0.063 mm ({live.avgPctPass?.toFixed(2)}%) exceeds specified maximum (&le;{' '}
              {specMaxPassingPct}%).
            </span>
          </div>
        )}
        {live.specPass === true && (
          <div className="flex items-center gap-2 rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>
              Material passes specification (&le; {specMaxPassingPct}% finer than 0.063 mm).
            </span>
          </div>
        )}

        {/* KPI Cards */}
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <div className="rounded-lg border border-amber-200 bg-amber-50/50 p-3 shadow-xs">
            <span className="text-[11px] font-medium uppercase tracking-wider text-amber-800">
              Avg Passing 0.063mm
            </span>
            <p className="mt-1 font-mono text-xl font-bold text-amber-950">
              {live.avgPctPass != null ? `${live.avgPctPass.toFixed(2)}%` : '—'}
            </p>
          </div>
          <div className="rounded-lg border border-slate-200 bg-white p-3 shadow-xs">
            <span className="text-[11px] font-medium uppercase tracking-wider text-slate-500">
              Avg Retained 0.063mm
            </span>
            <p className="mt-1 font-mono text-xl font-bold text-brand-700">
              {live.avgPctRet != null ? `${live.avgPctRet.toFixed(2)}%` : '—'}
            </p>
          </div>
          <div className="rounded-lg border border-slate-200 bg-white p-3 shadow-xs">
            <span className="text-[11px] font-medium uppercase tracking-wider text-slate-500">Active Tests</span>
            <p className="mt-1 font-mono text-xl font-bold text-slate-900">{live.activeCount}</p>
          </div>
          <div className="rounded-lg border border-slate-200 bg-white p-3 shadow-xs">
            <span className="text-[11px] font-medium uppercase tracking-wider text-slate-500">Spec Check</span>
            <div className="mt-1.5">
              {live.specPass === true ? (
                <StatusBadge tone="green">PASS (&le; {specMaxPassingPct}%)</StatusBadge>
              ) : live.specPass === false ? (
                <StatusBadge tone="red">FAIL (&gt; {specMaxPassingPct}%)</StatusBadge>
              ) : (
                <StatusBadge tone="slate">NO LIMIT SET</StatusBadge>
              )}
            </div>
          </div>
        </div>

        {/* Observations & Sign-Offs */}
        <Field label="Observations / Washing Notes">
          <input
            className="input"
            disabled={!canEdit}
            placeholder="Washing water clarity, protective 1.18 mm sieve used, remarks..."
            value={observations}
            onChange={(e) => setObservations(e.target.value)}
          />
        </Field>

        <div className="grid grid-cols-1 gap-3 border-t border-slate-200 pt-3 text-xs sm:grid-cols-3">
          <Field label="Prepared by">
            <input className="input" disabled={!canEdit} value={preparedBy} onChange={(e) => setPreparedBy(e.target.value)} />
          </Field>
          <Field label="Checked by">
            <input className="input" disabled={!canEdit} value={checkedBy} onChange={(e) => setCheckedBy(e.target.value)} />
          </Field>
          <Field label="Approved by">
            <input className="input" disabled={!canEdit} value={approvedBy} onChange={(e) => setApprovedBy(e.target.value)} />
          </Field>
        </div>
      </div>
    </div>
  )
}
