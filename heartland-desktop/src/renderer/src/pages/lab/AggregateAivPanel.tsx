import { useMemo, useRef, useState, type KeyboardEvent } from 'react'
import {
  AlertTriangle,
  CheckCircle2,
  FileSpreadsheet,
  Plus,
  Save,
  Trash2
} from 'lucide-react'
import type {
  AcvAivResult,
  AggregateAivRawInput,
  AggregateFractionLossTrialInput
} from '@shared/aggregates'
import { AGG_AIV_DOC_META } from '@shared/aggregates'
import { call } from '../../api'
import { numOrNull, toStr } from '../../hooks'
import { Field, StatusBadge, useToast } from '../../components/ui'

export const DEFAULT_HEL_AIV_INPUT: AggregateAivRawInput = {
  sampleDescription: 'Crushed Granite 10–14 mm',
  source: 'GLA QUARRY',
  specifiedLimit: '≤ 30% Wearing Surface / ≤ 45% Other Concrete',
  approvedBy: AGG_AIV_DOC_META.approvedBy,
  observations: '',
  trials: [
    {
      trialId: 'Run 1',
      aggregateFraction: '10–14 mm',
      testSieveMm: 2.36,
      initialMassG: 350.0,
      massAfterCrushingG: 350.0,
      retainedMassG: 292.2,
      passingMassG: 57.6,
      appliedLoadKn: null,
      blows: 15
    },
    {
      trialId: 'Run 2',
      aggregateFraction: '10–14 mm',
      testSieveMm: 2.36,
      initialMassG: 352.0,
      massAfterCrushingG: 351.8,
      retainedMassG: 293.8,
      passingMassG: 57.8,
      appliedLoadKn: null,
      blows: 15
    },
    {
      trialId: 'Run 3',
      aggregateFraction: '10–14 mm',
      testSieveMm: 2.36,
      initialMassG: 348.5,
      massAfterCrushingG: 348.4,
      retainedMassG: 290.5,
      passingMassG: 57.7,
      appliedLoadKn: null,
      blows: 15
    }
  ]
}

interface AivPreset {
  name: string
  sampleDescription: string
  source: string
  specifiedLimit: string
  trials: AggregateFractionLossTrialInput[]
}

export const AIV_PRESETS: readonly AivPreset[] = [
  {
    name: 'GLA QUARRY — 10–14 mm Granite (AIV 16.5%)',
    sampleDescription: 'Crushed Granite 10–14 mm',
    source: 'GLA QUARRY',
    specifiedLimit: '≤ 30% Wearing Surface / ≤ 45% Other Concrete',
    trials: DEFAULT_HEL_AIV_INPUT.trials
  },
  {
    name: 'Heavy Duty Wearing Surface (AIV 12.0%)',
    sampleDescription: 'Crushed Basalt 10–14 mm',
    source: 'High-Strength Quarry',
    specifiedLimit: '≤ 25% Heavy Duty Concrete & Bituminous Surfacing',
    trials: [
      { trialId: 'Run 1', aggregateFraction: '10–14 mm', testSieveMm: 2.36, initialMassG: 360.0, massAfterCrushingG: 359.8, retainedMassG: 316.6, passingMassG: 43.0, appliedLoadKn: null, blows: 15 },
      { trialId: 'Run 2', aggregateFraction: '10–14 mm', testSieveMm: 2.36, initialMassG: 358.0, massAfterCrushingG: 357.9, retainedMassG: 314.8, passingMassG: 43.0, appliedLoadKn: null, blows: 15 },
      { trialId: 'Run 3', aggregateFraction: '10–14 mm', testSieveMm: 2.36, initialMassG: 362.0, massAfterCrushingG: 361.9, retainedMassG: 318.2, passingMassG: 43.5, appliedLoadKn: null, blows: 15 }
    ]
  },
  {
    name: 'Blank HEL/TF/2-G (3 runs)',
    sampleDescription: '',
    source: '',
    specifiedLimit: '',
    trials: [
      { trialId: 'Run 1', aggregateFraction: '10–14 mm', testSieveMm: 2.36, initialMassG: 0, massAfterCrushingG: 0, retainedMassG: 0, passingMassG: 0, appliedLoadKn: null, blows: 15 },
      { trialId: 'Run 2', aggregateFraction: '10–14 mm', testSieveMm: 2.36, initialMassG: 0, massAfterCrushingG: 0, retainedMassG: 0, passingMassG: 0, appliedLoadKn: null, blows: 15 },
      { trialId: 'Run 3', aggregateFraction: '10–14 mm', testSieveMm: 2.36, initialMassG: 0, massAfterCrushingG: 0, retainedMassG: 0, passingMassG: 0, appliedLoadKn: null, blows: 15 }
    ]
  }
]

const SPEC_QUICK_BUTTONS = [
  { label: '≤ 25% Heavy Duty', value: '≤ 25% Heavy Duty Wearing Surface' },
  { label: '≤ 30% Wearing Surface', value: '≤ 30% Wearing Surface / Road Base' },
  { label: '≤ 45% Other Concrete', value: '≤ 45% General Concrete Aggregate' }
] as const

function toughnessRating(avg: number | null): { label: string; tone: 'emerald' | 'sky' | 'amber' | 'rose' | 'slate' } {
  if (avg == null) return { label: 'Awaiting input', tone: 'slate' }
  if (avg < 10) return { label: 'Exceptionally Strong (<10%)', tone: 'emerald' }
  if (avg <= 20) return { label: 'Strong (10–20%)', tone: 'sky' }
  if (avg <= 30) return { label: 'Satisfactory for Road Surfacing (20–30%)', tone: 'amber' }
  return { label: 'Weak for Wearing Surfaces (>30%)', tone: 'rose' }
}

const txtCls =
  'w-full h-7 bg-transparent px-2 text-center font-mono text-xs text-slate-900 outline-none focus:bg-white focus:ring-2 focus:ring-inset focus:ring-brand-600'

export function AggregateAivPanel({
  testId,
  projectId,
  initialInput,
  result,
  canEdit,
  busy,
  onSave
}: {
  testId?: number
  projectId?: number
  initialInput: AggregateAivRawInput | null
  result: AcvAivResult | null
  canEdit: boolean
  busy: boolean
  onSave: (input: AggregateAivRawInput) => Promise<void>
}) {
  const toast = useToast()
  const gridRef = useRef<HTMLDivElement>(null)
  const [exporting, setExporting] = useState(false)

  const init = initialInput ?? DEFAULT_HEL_AIV_INPUT
  const [projectName, setProjectName] = useState(init.projectName ?? '')
  const [clientName, setClientName] = useState(init.clientName ?? '')
  const [sampleReference, setSampleReference] = useState(init.sampleReference ?? '')
  const [samplingDate, setSamplingDate] = useState(init.samplingDate ?? '')
  const [testingDate, setTestingDate] = useState(init.testingDate ?? '')
  const [technicianName, setTechnicianName] = useState(init.technicianName ?? '')
  const [sampleDescription, setSampleDescription] = useState(init.sampleDescription ?? '')
  const [source, setSource] = useState(init.source ?? '')
  const [specifiedLimit, setSpecifiedLimit] = useState(
    init.specifiedLimit ?? '≤ 30% Wearing Surface / ≤ 45% Other Concrete'
  )
  const [preparedBy, setPreparedBy] = useState(init.preparedBy ?? '')
  const [checkedBy, setCheckedBy] = useState(init.checkedBy ?? '')
  const [approvedBy, setApprovedBy] = useState(init.approvedBy ?? AGG_AIV_DOC_META.approvedBy)
  const [observations, setObservations] = useState(init.observations ?? '')

  const [trials, setTrials] = useState<AggregateFractionLossTrialInput[]>(() =>
    init.trials.map((t) => ({
      ...t,
      massAfterCrushingG: t.massAfterCrushingG ?? t.initialMassG,
      retainedMassG: t.retainedMassG ?? null,
      blows: t.blows ?? 15
    }))
  )

  const commonFraction = trials[0]?.aggregateFraction ?? '10–14 mm'
  const commonSieve = trials[0]?.testSieveMm ?? 2.36
  const commonBlows = trials[0]?.blows ?? 15

  const aivEval = useMemo(() => {
    const perTrial = trials.map((t) => {
      const baseB = t.massAfterCrushingG != null ? t.massAfterCrushingG : t.initialMassG
      const pct = baseB > 0 && t.passingMassG <= baseB ? (t.passingMassG / baseB) * 100 : null
      const diff = t.retainedMassG != null ? t.retainedMassG + t.passingMassG - baseB : null
      const over1 = diff != null && Math.abs(diff) > AGG_AIV_DOC_META.massBalanceLimitG
      return { baseB, pct, diff, over1 }
    })
    const valid = perTrial.map((x) => x.pct).filter((v): v is number => v != null)
    const avg = valid.length > 0 ? valid.reduce((a, b) => a + b, 0) / valid.length : null
    const spread = valid.length > 1 ? Math.max(...valid) - Math.min(...valid) : valid.length === 1 ? 0 : null
    const anyOver1 = perTrial.some((x) => x.over1)
    const anyChecked = perTrial.some((x) => x.diff != null)
    return { perTrial, avg, spread, anyOver1, anyChecked }
  }, [trials])

  const handleCellKey = (e: KeyboardEvent<HTMLInputElement>, col: number, row: number) => {
    if (e.key !== 'Enter' && e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return
    e.preventDefault()
    const nextRow = e.key === 'ArrowUp' ? row - 1 : row + 1
    const el = gridRef.current?.querySelector<HTMLInputElement>(
      `input[data-sheet="aiv"][data-col="${col}"][data-row="${nextRow}"]`
    )
    if (el) {
      el.focus()
      el.select()
    }
  }

  const updateTrial = (idx: number, patch: Partial<AggregateFractionLossTrialInput>) =>
    setTrials((p) => p.map((x, i) => (i === idx ? { ...x, ...patch } : x)))

  const applyPreset = (preset: AivPreset) => {
    setSampleDescription(preset.sampleDescription)
    setSource(preset.source)
    setSpecifiedLimit(preset.specifiedLimit)
    setTrials(preset.trials)
    toast('success', `Loaded ${preset.name}`)
  }

  const handleSave = () => {
    void onSave({
      projectName,
      clientName,
      sampleReference,
      samplingDate,
      testingDate,
      technicianName,
      sampleDescription,
      source,
      specifiedLimit,
      preparedBy,
      checkedBy,
      approvedBy,
      observations,
      trials
    })
  }

  const handleExportXlsx = async () => {
    if (!testId && !projectId) {
      toast('error', 'Please save the test before exporting Excel')
      return
    }
    setExporting(true)
    try {
      const res = await call<{ saved: boolean; filePath?: string; sheetsCount?: number }>(
        'lab:exportAggAivXlsx',
        { id: testId, projectId }
      )
      if (res.saved) {
        toast('success', `Exported HEL/TF/2-G A.I.V. workbook (${res.sheetsCount ?? 2} sheets) successfully!`)
      }
    } catch (err) {
      toast('error', `Failed to export Excel: ${(err as Error).message}`)
    } finally {
      setExporting(false)
    }
  }

  const rating = toughnessRating(aivEval.avg)

  return (
    <div ref={gridRef} className="space-y-4">
      {/* Controlled Document Header Banner */}
      <div className="card overflow-hidden border border-slate-300 p-0 shadow-sm">
        <div className="border-b border-slate-200 bg-gradient-to-r from-slate-900 via-slate-800 to-brand-900 px-4 py-3 text-white">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded border border-brand-400/40 bg-brand-500/30 px-2 py-0.5 font-mono text-xs font-bold text-brand-200">
                  {AGG_AIV_DOC_META.formCode}
                </span>
                <span className="rounded bg-slate-700/60 px-2 py-0.5 text-[11px] text-slate-300">
                  Rev. {AGG_AIV_DOC_META.revNo} | Issue {AGG_AIV_DOC_META.issueNo}
                </span>
                <span className="rounded bg-slate-700/60 px-2 py-0.5 text-[11px] text-slate-300">
                  Effective: {AGG_AIV_DOC_META.effectiveDate}
                </span>
                <StatusBadge tone={result ? 'green' : 'blue'}>
                  {result ? 'Calculated Result Stored' : 'Live Worksheet'}
                </StatusBadge>
              </div>
              <h2 className="text-base font-bold tracking-tight text-white">
                {AGG_AIV_DOC_META.title} — {AGG_AIV_DOC_META.standard}
              </h2>
              <p className="text-xs text-slate-300">
                Transposed BS 812 impact resistance worksheet: 15 hammer blows on 10–14 mm fraction, passing 2.36 mm sieve, with 1 gm mass balance check.
              </p>
            </div>

            {/* Action Toolbar */}
            <div className="flex flex-wrap items-center gap-2">
              {canEdit && (
                <select
                  aria-label="Load AIV preset"
                  className="rounded border border-amber-500/60 bg-amber-950/80 px-2.5 py-1 text-xs font-semibold text-amber-200 outline-none hover:bg-amber-900/90 focus:border-amber-400"
                  defaultValue=""
                  onChange={(e) => {
                    const sel = AIV_PRESETS.find((p) => p.name === e.target.value)
                    if (sel) applyPreset(sel)
                    e.target.value = ''
                  }}
                >
                  <option value="" disabled>
                    ⚡ Load Preset / Benchmark...
                  </option>
                  {AIV_PRESETS.map((p) => (
                    <option key={p.name} value={p.name}>
                      {p.name}
                    </option>
                  ))}
                </select>
              )}

              <button
                type="button"
                className="btn-secondary btn-sm flex items-center gap-1.5 border-slate-600 bg-slate-800 text-xs text-white hover:bg-slate-700"
                disabled={exporting}
                onClick={handleExportXlsx}
              >
                <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-400" />
                <span>{exporting ? 'Exporting...' : 'Export Excel (.xlsx)'}</span>
              </button>

              {canEdit && (
                <button
                  type="button"
                  className="btn-primary btn-sm flex items-center gap-1.5 text-xs shadow-md"
                  disabled={busy}
                  onClick={handleSave}
                >
                  <Save className="h-3.5 w-3.5" />
                  <span>Save Measurements</span>
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Metadata Grid */}
        <div className="bg-slate-50 p-3">
          <div className="grid grid-cols-1 gap-2.5 text-xs sm:grid-cols-2 md:grid-cols-4">
            <div>
              <label className="font-semibold text-slate-600">Project</label>
              <input
                className="input mt-0.5 h-7 w-full bg-white py-1 text-xs font-medium"
                disabled={!canEdit}
                value={projectName}
                placeholder="Project name"
                onChange={(e) => setProjectName(e.target.value)}
              />
            </div>
            <div>
              <label className="font-semibold text-slate-600">Client</label>
              <input
                className="input mt-0.5 h-7 w-full bg-white py-1 text-xs font-medium"
                disabled={!canEdit}
                value={clientName}
                placeholder="Client name"
                onChange={(e) => setClientName(e.target.value)}
              />
            </div>
            <div>
              <label className="font-semibold text-slate-600">Sample Reference</label>
              <input
                className="input mt-0.5 h-7 w-full bg-white py-1 font-mono text-xs font-medium"
                disabled={!canEdit}
                value={sampleReference}
                placeholder="e.g. CA-001"
                onChange={(e) => setSampleReference(e.target.value)}
              />
            </div>
            <div>
              <label className="font-semibold text-slate-600">Source / Quarry</label>
              <input
                className="input mt-0.5 h-7 w-full bg-white py-1 text-xs font-medium"
                disabled={!canEdit}
                value={source}
                placeholder="e.g. GLA QUARRY"
                onChange={(e) => setSource(e.target.value)}
              />
            </div>
            <div>
              <label className="font-semibold text-slate-600">Sample Description</label>
              <input
                className="input mt-0.5 h-7 w-full bg-white py-1 text-xs font-medium"
                disabled={!canEdit}
                value={sampleDescription}
                placeholder="e.g. Crushed Granite 10–14 mm"
                onChange={(e) => setSampleDescription(e.target.value)}
              />
            </div>
            <div>
              <label className="font-semibold text-slate-600">Sampling Date</label>
              <input
                className="input mt-0.5 h-7 w-full bg-white py-1 text-xs"
                type="date"
                disabled={!canEdit}
                value={samplingDate}
                onChange={(e) => setSamplingDate(e.target.value)}
              />
            </div>
            <div>
              <label className="font-semibold text-slate-600">Testing Date</label>
              <input
                className="input mt-0.5 h-7 w-full bg-white py-1 text-xs"
                type="date"
                disabled={!canEdit}
                value={testingDate}
                onChange={(e) => setTestingDate(e.target.value)}
              />
            </div>
            <div>
              <label className="font-semibold text-slate-600">Technician</label>
              <input
                className="input mt-0.5 h-7 w-full bg-white py-1 text-xs font-medium"
                disabled={!canEdit}
                value={technicianName}
                placeholder="Laboratory Technician"
                onChange={(e) => setTechnicianName(e.target.value)}
              />
            </div>
          </div>

          <div className="mt-2.5 grid grid-cols-1 gap-2.5 border-t border-slate-200 pt-2.5 text-xs sm:grid-cols-3">
            <div>
              <label className="font-semibold text-slate-600">Aggregate Fraction</label>
              <input
                className="input mt-0.5 h-7 w-full bg-white py-1 text-xs font-medium"
                disabled={!canEdit}
                value={commonFraction}
                onChange={(e) => setTrials((p) => p.map((x) => ({ ...x, aggregateFraction: e.target.value })))}
              />
            </div>
            <div>
              <label className="font-semibold text-slate-600">Test Sieve (mm)</label>
              <input
                className="input mt-0.5 h-7 w-full bg-white py-1 text-right font-mono text-xs"
                type="number"
                step="any"
                min="0"
                disabled={!canEdit}
                value={commonSieve}
                onChange={(e) => setTrials((p) => p.map((x) => ({ ...x, testSieveMm: Number(e.target.value) })))}
              />
            </div>
            <div>
              <label className="font-semibold text-slate-600">Hammer Blows</label>
              <input
                className="input mt-0.5 h-7 w-full bg-white py-1 text-right font-mono text-xs"
                type="number"
                min="1"
                disabled={!canEdit}
                value={commonBlows}
                onChange={(e) => setTrials((p) => p.map((x) => ({ ...x, blows: Number(e.target.value) })))}
              />
            </div>
          </div>
        </div>
      </div>

      {/* Transposed HEL/TF/2-G AIV Measurement Worksheet */}
      <div className="card space-y-3 border border-slate-300 p-4 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2">
          <div className="flex items-center gap-2">
            <h3 className="text-sm font-bold tracking-wide text-slate-900">
              A.I.V. TEST WORKSHEET ({trials.length} Replicate Runs)
            </h3>
            <span className="rounded border border-sky-200 bg-sky-50 px-2 py-0.5 text-[11px] font-semibold text-sky-700">
              A.I.V (%) = (D / B) × 100
            </span>
          </div>
          {canEdit && (
            <button
              type="button"
              className="btn-secondary btn-sm flex items-center gap-1 text-xs"
              onClick={() =>
                setTrials((p) => [
                  ...p,
                  {
                    trialId: `Run ${p.length + 1}`,
                    aggregateFraction: commonFraction,
                    testSieveMm: commonSieve,
                    initialMassG: 0,
                    massAfterCrushingG: 0,
                    retainedMassG: 0,
                    passingMassG: 0,
                    appliedLoadKn: null,
                    blows: commonBlows
                  }
                ])
              }
            >
              <Plus className="h-3 w-3" /> Add Run Column
            </button>
          )}
        </div>

        <div className="overflow-x-auto rounded border border-slate-300">
          <table className="w-full min-w-[680px] border-collapse text-xs">
            <thead>
              <tr className="bg-slate-100 font-bold text-slate-800">
                <th className="w-72 border-b border-r border-slate-300 px-3 py-2 text-left">
                  Measurement / Parameter
                </th>
                {trials.map((t, i) => (
                  <th key={i} className="min-w-[130px] border-b border-r border-slate-300 p-0">
                    <div className="flex items-center justify-between bg-slate-100 px-1.5 py-1">
                      <input
                        className={`${txtCls} font-bold text-brand-900`}
                        disabled={!canEdit}
                        value={t.trialId}
                        onChange={(e) => updateTrial(i, { trialId: e.target.value })}
                      />
                      {canEdit && trials.length > 1 && (
                        <button
                          type="button"
                          className="p-1 text-slate-400 transition-colors hover:text-rose-600"
                          onClick={() => setTrials((p) => p.filter((_, idx) => idx !== i))}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              <tr>
                <td className="border-r border-slate-300 bg-slate-50 px-3 py-1.5 font-semibold text-slate-800">
                  (A) Wt Before Test (Gm)
                </td>
                {trials.map((t, i) => (
                  <td key={i} className={`border-r border-slate-300 p-0 ${canEdit ? 'bg-sky-50/40' : 'bg-white'}`}>
                    <input
                      data-sheet="aiv"
                      data-col={i}
                      data-row={0}
                      className={txtCls}
                      type="number"
                      step="0.1"
                      min="0"
                      disabled={!canEdit}
                      value={t.initialMassG}
                      onKeyDown={(e) => handleCellKey(e, i, 0)}
                      onChange={(e) => updateTrial(i, { initialMassG: Number(e.target.value) })}
                    />
                  </td>
                ))}
              </tr>
              <tr>
                <td className="border-r border-slate-300 bg-slate-50 px-3 py-1.5 font-semibold text-slate-800">
                  (B) Wt After Test (Gm)
                </td>
                {trials.map((t, i) => (
                  <td key={i} className={`border-r border-slate-300 p-0 ${canEdit ? 'bg-sky-50/40' : 'bg-white'}`}>
                    <input
                      data-sheet="aiv"
                      data-col={i}
                      data-row={1}
                      className={txtCls}
                      type="number"
                      step="0.1"
                      min="0"
                      disabled={!canEdit}
                      value={toStr(t.massAfterCrushingG)}
                      onKeyDown={(e) => handleCellKey(e, i, 1)}
                      onChange={(e) => updateTrial(i, { massAfterCrushingG: numOrNull(e.target.value) })}
                    />
                  </td>
                ))}
              </tr>
              <tr>
                <td className="border-r border-slate-300 bg-slate-50 px-3 py-1.5 font-semibold text-slate-800">
                  (C) Wt Retained After Test (Gm)
                </td>
                {trials.map((t, i) => (
                  <td key={i} className={`border-r border-slate-300 p-0 ${canEdit ? 'bg-sky-50/40' : 'bg-white'}`}>
                    <input
                      data-sheet="aiv"
                      data-col={i}
                      data-row={2}
                      className={txtCls}
                      type="number"
                      step="0.1"
                      min="0"
                      disabled={!canEdit}
                      value={toStr(t.retainedMassG)}
                      onKeyDown={(e) => handleCellKey(e, i, 2)}
                      onChange={(e) => updateTrial(i, { retainedMassG: numOrNull(e.target.value) })}
                    />
                  </td>
                ))}
              </tr>
              <tr>
                <td className="border-r border-slate-300 bg-slate-50 px-3 py-1.5 font-semibold text-slate-800">
                  (D) Wt Passing Sieve {commonSieve} Mm
                </td>
                {trials.map((t, i) => (
                  <td key={i} className={`border-r border-slate-300 p-0 ${canEdit ? 'bg-sky-50/40' : 'bg-white'}`}>
                    <input
                      data-sheet="aiv"
                      data-col={i}
                      data-row={3}
                      className={txtCls}
                      type="number"
                      step="0.1"
                      min="0"
                      disabled={!canEdit}
                      value={t.passingMassG}
                      onKeyDown={(e) => handleCellKey(e, i, 3)}
                      onChange={(e) => updateTrial(i, { passingMassG: Number(e.target.value) })}
                    />
                  </td>
                ))}
              </tr>
              <tr className="bg-amber-50/50 font-semibold">
                <td className="border-r border-slate-300 px-3 py-1.5 text-slate-900">
                  A.I.V (%) &nbsp;(D / B) × 100
                </td>
                {aivEval.perTrial.map((ev, i) => (
                  <td key={i} className="border-r border-slate-300 px-2 py-1.5 text-center font-mono text-slate-900">
                    {ev.pct != null ? `${ev.pct.toFixed(1)}%` : '—'}
                  </td>
                ))}
              </tr>
              <tr className="bg-brand-50 font-bold">
                <td className="border-r border-slate-300 px-3 py-2 text-brand-950">Average Results %</td>
                <td colSpan={trials.length} className="px-3 py-2 text-center font-mono text-sm text-brand-950">
                  {aivEval.avg != null ? `${aivEval.avg.toFixed(1)}%` : '—'}
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        {/* NB Mass Check Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-amber-200 bg-amber-50/60 px-3 py-2 text-xs text-slate-700">
          <span>
            <strong className="text-amber-900">NB:</strong> If (C + D) differs from B by more than <strong>1 gm</strong>, repeat the test.
          </span>
          <div className="flex flex-wrap gap-2">
            {aivEval.perTrial.map((ev, i) =>
              ev.diff == null ? null : (
                <StatusBadge key={i} tone={ev.over1 ? 'red' : 'green'}>
                  {trials[i].trialId}: Δ={ev.diff >= 0 ? '+' : ''}
                  {ev.diff.toFixed(1)} g {ev.over1 ? '(>1g Repeat)' : '(OK)'}
                </StatusBadge>
              )
            )}
          </div>
        </div>

        {/* Specified Limits Field */}
        <div className="rounded-md border border-slate-200 bg-slate-50/80 p-3 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="font-bold uppercase tracking-wide text-slate-700">
              Specified Limits in Accordance with Type of Material
            </label>
            {canEdit && (
              <div className="flex flex-wrap gap-1.5">
                {SPEC_QUICK_BUTTONS.map((btn) => (
                  <button
                    key={btn.label}
                    type="button"
                    onClick={() => setSpecifiedLimit(btn.value)}
                    className="rounded border border-slate-300 bg-white px-2 py-0.5 text-[11px] font-medium text-slate-700 hover:border-brand-400 hover:bg-brand-50 hover:text-brand-800"
                  >
                    {btn.label}
                  </button>
                ))}
              </div>
            )}
          </div>
          <input
            className="input mt-1.5 h-7 w-full bg-white py-1 text-xs"
            disabled={!canEdit}
            value={specifiedLimit}
            placeholder="Specify limit (e.g. ≤ 30% Wearing Surface / ≤ 45% Other Concrete)"
            onChange={(e) => setSpecifiedLimit(e.target.value)}
          />
        </div>
      </div>

      {/* Bottom KPI Cards */}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <div className="rounded-lg border border-brand-200 bg-brand-50/40 p-3 shadow-xs">
          <span className="text-[11px] font-medium uppercase tracking-wider text-brand-800">Average A.I.V</span>
          <p className="mt-1 font-mono text-xl font-bold text-brand-950">
            {aivEval.avg != null ? `${aivEval.avg.toFixed(1)}%` : '—'}
          </p>
          <span className="text-[10px] text-slate-500">BS 812: Part 112: 1990</span>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-3 shadow-xs">
          <span className="text-[11px] font-medium uppercase tracking-wider text-slate-500">Replicate Spread</span>
          <p className="mt-1 font-mono text-xl font-bold text-slate-900">
            {aivEval.spread != null ? `${aivEval.spread.toFixed(1)}%` : '—'}
          </p>
          <span className="text-[10px] text-slate-400">Target: &le; 2.0%</span>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-3 shadow-xs">
          <span className="text-[11px] font-medium uppercase tracking-wider text-slate-500">Mass Balance (&le; 1.0 g)</span>
          <div className="mt-1.5 flex items-center gap-1.5">
            {!aivEval.anyChecked ? (
              <span className="font-mono text-sm font-semibold text-slate-500">Pending C &amp; D</span>
            ) : aivEval.anyOver1 ? (
              <span className="flex items-center gap-1 text-sm font-bold text-rose-700">
                <AlertTriangle className="h-4 w-4" /> Repeat Needed
              </span>
            ) : (
              <span className="flex items-center gap-1 text-sm font-bold text-emerald-700">
                <CheckCircle2 className="h-4 w-4" /> All Runs Pass
              </span>
            )}
          </div>
          <span className="text-[10px] text-slate-400">|(C + D) − B| &le; 1.0 g</span>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-3 shadow-xs">
          <span className="text-[11px] font-medium uppercase tracking-wider text-slate-500">BS 812 Toughness</span>
          <p
            className={`mt-1 text-xs font-bold ${
              rating.tone === 'emerald'
                ? 'text-emerald-700'
                : rating.tone === 'sky'
                  ? 'text-sky-700'
                  : rating.tone === 'amber'
                    ? 'text-amber-700'
                    : rating.tone === 'rose'
                      ? 'text-rose-700'
                      : 'text-slate-500'
            }`}
          >
            {rating.label}
          </p>
          <span className="text-[10px] text-slate-400">&lt;10 Exc. | 10–20 Strong | 20–30 Road</span>
        </div>
      </div>

      {/* Sign-offs & Observations */}
      <div className="card space-y-3 border border-slate-300 p-4 shadow-sm">
        <div className="grid grid-cols-1 gap-3 text-xs sm:grid-cols-3">
          <div>
            <label className="font-semibold text-slate-600">Prepared By</label>
            <input
              className="input mt-1 h-7 w-full bg-white py-1 text-xs"
              disabled={!canEdit}
              placeholder="Technician name"
              value={preparedBy}
              onChange={(e) => setPreparedBy(e.target.value)}
            />
          </div>
          <div>
            <label className="font-semibold text-slate-600">Checked By</label>
            <input
              className="input mt-1 h-7 w-full bg-white py-1 text-xs"
              disabled={!canEdit}
              placeholder="Reviewer name"
              value={checkedBy}
              onChange={(e) => setCheckedBy(e.target.value)}
            />
          </div>
          <div>
            <label className="font-semibold text-slate-600">Approved By</label>
            <input
              className="input mt-1 h-7 w-full bg-white py-1 text-xs font-semibold text-brand-900"
              disabled={!canEdit}
              value={approvedBy}
              onChange={(e) => setApprovedBy(e.target.value)}
            />
          </div>
        </div>
        <Field label="Observations">
          <textarea
            className="input text-xs"
            rows={2}
            disabled={!canEdit}
            value={observations}
            onChange={(e) => setObservations(e.target.value)}
          />
        </Field>
      </div>
    </div>
  )
}
