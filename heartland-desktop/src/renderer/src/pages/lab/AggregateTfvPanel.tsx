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
  AggregateTfvRawInput,
  AggregateTfvResult,
  TfvTrialInput
} from '@shared/aggregates'
import { AGG_TFV_DOC_META } from '@shared/aggregates'
import { call } from '../../api'
import { numOrNull, toStr } from '../../hooks'
import { Field, StatusBadge, useToast } from '../../components/ui'

export const DEFAULT_TFV_INPUT: AggregateTfvRawInput = {
  sampleDescription: 'Crushed Granite 10–14 mm',
  source: 'GLA QUARRY',
  testSieveMm: 2.36,
  specMinTfvKn: 110,
  specMinWetDryPct: 75,
  approvedBy: AGG_TFV_DOC_META.approvedBy,
  observations: '',
  dryTrials: [
    { trialId: '1', crushingForceKn: 215, massAfterCrushingM1G: 2910, massRetainedM3G: 2622, massPassingM2G: 288, discarded: false },
    { trialId: '2', crushingForceKn: 215, massAfterCrushingM1G: 2905, massRetainedM3G: 2612, massPassingM2G: 293, discarded: false },
    { trialId: '3', crushingForceKn: 0, massAfterCrushingM1G: 0, massRetainedM3G: null, massPassingM2G: 0, discarded: false }
  ],
  soakedTrials: [
    { trialId: '1', crushingForceKn: 190, massAfterCrushingM1G: 2900, massRetainedM3G: 2605, massPassingM2G: 295, discarded: false },
    { trialId: '2', crushingForceKn: 190, massAfterCrushingM1G: 2895, massRetainedM3G: 2602, massPassingM2G: 293, discarded: false },
    { trialId: '3', crushingForceKn: 0, massAfterCrushingM1G: 0, massRetainedM3G: null, massPassingM2G: 0, discarded: false }
  ]
}

interface TfvPreset {
  name: string
  sampleDescription: string
  source: string
  specMinTfvKn: number
  specMinWetDryPct: number
  dryTrials: TfvTrialInput[]
  soakedTrials: TfvTrialInput[]
}

export const TFV_PRESETS: readonly TfvPreset[] = [
  {
    name: 'GLA QUARRY — 10–14 mm Granite (Dry 215 kN, Soaked 188 kN, Wet/Dry 87%)',
    sampleDescription: 'Crushed Granite 10–14 mm',
    source: 'GLA QUARRY',
    specMinTfvKn: 110,
    specMinWetDryPct: 75,
    dryTrials: DEFAULT_TFV_INPUT.dryTrials,
    soakedTrials: DEFAULT_TFV_INPUT.soakedTrials
  },
  {
    name: 'Marginal Aggregate (Dry 135 kN, Soaked 96 kN, Wet/Dry 71% — Spec Alert)',
    sampleDescription: 'Weathered Granitic Aggregate 10–14 mm',
    source: 'Trial Borrow Pit',
    specMinTfvKn: 110,
    specMinWetDryPct: 75,
    dryTrials: [
      { trialId: '1', crushingForceKn: 140, massAfterCrushingM1G: 2850, massRetainedM3G: 2550, massPassingM2G: 299, discarded: false },
      { trialId: '2', crushingForceKn: 135, massAfterCrushingM1G: 2840, massRetainedM3G: 2545, massPassingM2G: 295, discarded: false },
      { trialId: '3', crushingForceKn: 0, massAfterCrushingM1G: 0, massRetainedM3G: null, massPassingM2G: 0, discarded: false }
    ],
    soakedTrials: [
      { trialId: '1', crushingForceKn: 100, massAfterCrushingM1G: 2830, massRetainedM3G: 2530, massPassingM2G: 300, discarded: false },
      { trialId: '2', crushingForceKn: 98, massAfterCrushingM1G: 2825, massRetainedM3G: 2528, massPassingM2G: 297, discarded: false },
      { trialId: '3', crushingForceKn: 0, massAfterCrushingM1G: 0, massRetainedM3G: null, massPassingM2G: 0, discarded: false }
    ]
  },
  {
    name: 'Blank HEL/TF/2-F Template',
    sampleDescription: '',
    source: '',
    specMinTfvKn: 110,
    specMinWetDryPct: 75,
    dryTrials: [
      { trialId: '1', crushingForceKn: 0, massAfterCrushingM1G: 0, massRetainedM3G: null, massPassingM2G: 0, discarded: false },
      { trialId: '2', crushingForceKn: 0, massAfterCrushingM1G: 0, massRetainedM3G: null, massPassingM2G: 0, discarded: false },
      { trialId: '3', crushingForceKn: 0, massAfterCrushingM1G: 0, massRetainedM3G: null, massPassingM2G: 0, discarded: false }
    ],
    soakedTrials: [
      { trialId: '1', crushingForceKn: 0, massAfterCrushingM1G: 0, massRetainedM3G: null, massPassingM2G: 0, discarded: false },
      { trialId: '2', crushingForceKn: 0, massAfterCrushingM1G: 0, massRetainedM3G: null, massPassingM2G: 0, discarded: false },
      { trialId: '3', crushingForceKn: 0, massAfterCrushingM1G: 0, massRetainedM3G: null, massPassingM2G: 0, discarded: false }
    ]
  }
]

function evalTfvSection(trials: TfvTrialInput[]) {
  const perTrial = trials.map((t) => {
    const active = t.crushingForceKn > 0 || t.massAfterCrushingM1G > 0 || t.massPassingM2G > 0
    const mPct =
      active && t.massAfterCrushingM1G > 0 && t.massPassingM2G <= t.massAfterCrushingM1G
        ? (t.massPassingM2G / t.massAfterCrushingM1G) * 100
        : null
    const inRange = mPct != null && mPct >= 7.5 && mPct <= 12.5
    const diff =
      active && t.massRetainedM3G != null && t.massAfterCrushingM1G > 0
        ? t.massRetainedM3G + t.massPassingM2G - t.massAfterCrushingM1G
        : null
    return { active, mPct, inRange, diff }
  })

  const included = trials.filter((_, i) => {
    const p = perTrial[i]
    return p.active && !trials[i].discarded && p.mPct != null && trials[i].crushingForceKn > 0
  })

  const avgM =
    included.length > 0
      ? included.reduce((acc, t) => acc + (t.massPassingM2G / t.massAfterCrushingM1G) * 100, 0) / included.length
      : null
  const avgForce =
    included.length > 0
      ? included.reduce((acc, t) => acc + t.crushingForceKn, 0) / included.length
      : null
  const tfvKn = avgM != null && avgForce != null && avgM + 4 > 0 ? (14 * avgForce) / (avgM + 4) : null
  const anyOutOfRange = trials.some((t, i) => perTrial[i].active && !t.discarded && !perTrial[i].inRange)

  return { perTrial, avgM, avgForce, tfvKn, anyOutOfRange, includedCount: included.length }
}

const txtCls =
  'w-full h-7 bg-transparent px-2 text-center font-mono text-xs text-slate-900 outline-none focus:bg-white focus:ring-2 focus:ring-inset focus:ring-brand-600'

export function AggregateTfvPanel({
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
  initialInput: AggregateTfvRawInput | null
  result: AggregateTfvResult | null
  canEdit: boolean
  busy: boolean
  onSave: (input: AggregateTfvRawInput) => Promise<void>
}) {
  const toast = useToast()
  const gridRef = useRef<HTMLDivElement>(null)
  const [exporting, setExporting] = useState(false)

  const init = initialInput ?? DEFAULT_TFV_INPUT
  const [projectName, setProjectName] = useState(init.projectName ?? '')
  const [clientName, setClientName] = useState(init.clientName ?? '')
  const [sampleReference, setSampleReference] = useState(init.sampleReference ?? '')
  const [samplingDate, setSamplingDate] = useState(init.samplingDate ?? '')
  const [testingDate, setTestingDate] = useState(init.testingDate ?? '')
  const [source, setSource] = useState(init.source ?? 'GLA QUARRY')
  const [technicianName, setTechnicianName] = useState(init.technicianName ?? '')
  const [sampleDescription, setSampleDescription] = useState(init.sampleDescription ?? 'Crushed Granite 10–14 mm')
  const [testSieveMm, setTestSieveMm] = useState<number>(init.testSieveMm ?? 2.36)
  const [specMinTfvKn, setSpecMinTfvKn] = useState<number>(init.specMinTfvKn ?? 110)
  const [specMinWetDryPct, setSpecMinWetDryPct] = useState<number>(init.specMinWetDryPct ?? 75)
  const [testedBy, setTestedBy] = useState(init.testedBy ?? '')
  const [checkedBy, setCheckedBy] = useState(init.checkedBy ?? '')
  const [approvedBy, setApprovedBy] = useState(init.approvedBy ?? AGG_TFV_DOC_META.approvedBy)
  const [observations, setObservations] = useState(init.observations ?? '')

  const [dryTrials, setDryTrials] = useState<TfvTrialInput[]>(() =>
    init.dryTrials?.length ? init.dryTrials : DEFAULT_TFV_INPUT.dryTrials
  )
  const [soakedTrials, setSoakedTrials] = useState<TfvTrialInput[]>(() =>
    init.soakedTrials?.length ? init.soakedTrials : DEFAULT_TFV_INPUT.soakedTrials
  )

  const dryEval = useMemo(() => evalTfvSection(dryTrials), [dryTrials])
  const soakedEval = useMemo(() => evalTfvSection(soakedTrials), [soakedTrials])

  const wetDryRatioPct =
    dryEval.tfvKn != null && dryEval.tfvKn > 0 && soakedEval.tfvKn != null
      ? (soakedEval.tfvKn / dryEval.tfvKn) * 100
      : null

  const drySpecPass = dryEval.tfvKn != null ? dryEval.tfvKn >= specMinTfvKn : null
  const soakedSpecPass = soakedEval.tfvKn != null ? soakedEval.tfvKn >= specMinTfvKn : null
  const wetDrySpecPass = wetDryRatioPct != null ? wetDryRatioPct >= specMinWetDryPct : null

  const handleKey = (e: KeyboardEvent<HTMLInputElement>, sec: 'dry' | 'soaked', col: number, row: number) => {
    if (e.key !== 'Enter' && e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return
    e.preventDefault()
    const nextRow = e.key === 'ArrowUp' ? row - 1 : row + 1
    const el = gridRef.current?.querySelector<HTMLInputElement>(
      `input[data-sec="${sec}"][data-col="${col}"][data-row="${nextRow}"]`
    )
    if (el) {
      el.focus()
      el.select()
    }
  }

  const applyPreset = (preset: TfvPreset) => {
    setSampleDescription(preset.sampleDescription)
    setSource(preset.source)
    setSpecMinTfvKn(preset.specMinTfvKn)
    setSpecMinWetDryPct(preset.specMinWetDryPct)
    setDryTrials(preset.dryTrials)
    setSoakedTrials(preset.soakedTrials)
    toast('success', `Loaded ${preset.name}`)
  }

  const handleSave = () => {
    void onSave({
      projectName,
      clientName,
      sampleReference,
      samplingDate,
      testingDate,
      source,
      technicianName,
      sampleDescription,
      testSieveMm,
      specMinTfvKn,
      specMinWetDryPct,
      testedBy,
      checkedBy,
      approvedBy,
      observations,
      dryTrials,
      soakedTrials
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
        'lab:exportAggTfvXlsx',
        { id: testId, projectId }
      )
      if (res.saved) {
        toast('success', `Exported HEL/TF/2-F TFV workbook (${res.sheetsCount ?? 2} sheets) successfully!`)
      }
    } catch (err) {
      toast('error', `Failed to export Excel: ${(err as Error).message}`)
    } finally {
      setExporting(false)
    }
  }

  const renderSection = (
    sec: 'dry' | 'soaked',
    title: string,
    trials: TfvTrialInput[],
    setTrials: React.Dispatch<React.SetStateAction<TfvTrialInput[]>>,
    ev: ReturnType<typeof evalTfvSection>
  ) => {
    const updateRow = (idx: number, patch: Partial<TfvTrialInput>) =>
      setTrials((p) => p.map((x, i) => (i === idx ? { ...x, ...patch } : x)))

    return (
      <div className="card space-y-3 border border-slate-300 p-4 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2">
          <div className="flex items-center gap-2">
            <h3 className="text-sm font-bold tracking-wide text-slate-900">{title}</h3>
            <span className="rounded border border-sky-200 bg-sky-50 px-2 py-0.5 text-[11px] font-semibold text-sky-700">
              F = (14 × f) / (m + 4)
            </span>
          </div>
          {canEdit && trials.length < 6 && (
            <button
              type="button"
              className="btn-secondary btn-sm flex items-center gap-1 text-xs"
              onClick={() =>
                setTrials((p) => [
                  ...p,
                  {
                    trialId: String(p.length + 1),
                    crushingForceKn: 0,
                    massAfterCrushingM1G: 0,
                    massRetainedM3G: null,
                    massPassingM2G: 0,
                    discarded: false
                  }
                ])
              }
            >
              <Plus className="h-3 w-3" /> Add Test Column
            </button>
          )}
        </div>

        <div className="overflow-x-auto rounded border border-slate-300">
          <table className="w-full min-w-[680px] border-collapse text-xs">
            <thead>
              <tr className="bg-slate-100 font-bold text-slate-800">
                <th className="w-80 border-b border-r border-slate-300 px-3 py-2 text-left">TEST NO</th>
                {trials.map((t, i) => (
                  <th key={i} className="min-w-[140px] border-b border-r border-slate-300 p-0">
                    <div className="flex items-center justify-between bg-slate-100 px-1.5 py-1">
                      <input
                        className={`${txtCls} font-bold text-brand-900`}
                        disabled={!canEdit}
                        value={t.trialId}
                        onChange={(e) => updateRow(i, { trialId: e.target.value })}
                      />
                      <div className="flex items-center gap-1 pr-1">
                        {canEdit && (
                          <button
                            type="button"
                            title={t.discarded ? 'Include test column' : 'Discard test column (outside 7.5%–12.5%)'}
                            onClick={() => updateRow(i, { discarded: !t.discarded })}
                            className={`rounded px-1.5 py-0.5 text-[10px] font-bold transition ${
                              t.discarded
                                ? 'bg-rose-100 text-rose-800 hover:bg-rose-200'
                                : 'bg-slate-200 text-slate-600 hover:bg-slate-300'
                            }`}
                          >
                            {t.discarded ? 'Discarded' : 'Use'}
                          </button>
                        )}
                        {canEdit && trials.length > 1 && (
                          <button
                            type="button"
                            className="p-0.5 text-slate-400 hover:text-rose-600"
                            onClick={() => setTrials((p) => p.filter((_, idx) => idx !== i))}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              <tr>
                <td className="border-r border-slate-300 bg-slate-50 px-3 py-1.5 font-semibold text-slate-800">
                  CRUSHING FORCE (KN) — f
                </td>
                {trials.map((t, i) => (
                  <td key={i} className={`border-r border-slate-300 p-0 ${canEdit ? 'bg-sky-50/40' : 'bg-white'} ${t.discarded ? 'opacity-50' : ''}`}>
                    <input
                      data-sec={sec}
                      data-col={i}
                      data-row={0}
                      className={txtCls}
                      type="number"
                      step="0.5"
                      min="0"
                      disabled={!canEdit}
                      value={t.crushingForceKn || ''}
                      placeholder="0"
                      onKeyDown={(e) => handleKey(e, sec, i, 0)}
                      onChange={(e) => updateRow(i, { crushingForceKn: Number(e.target.value) })}
                    />
                  </td>
                ))}
              </tr>
              <tr>
                <td className="border-r border-slate-300 bg-slate-50 px-3 py-1.5 font-semibold text-slate-800">
                  WT. OF AGGREG (gm) after crushing (M1)
                </td>
                {trials.map((t, i) => (
                  <td key={i} className={`border-r border-slate-300 p-0 ${canEdit ? 'bg-sky-50/40' : 'bg-white'} ${t.discarded ? 'opacity-50' : ''}`}>
                    <input
                      data-sec={sec}
                      data-col={i}
                      data-row={1}
                      className={txtCls}
                      type="number"
                      step="0.5"
                      min="0"
                      disabled={!canEdit}
                      value={t.massAfterCrushingM1G || ''}
                      placeholder="0"
                      onKeyDown={(e) => handleKey(e, sec, i, 1)}
                      onChange={(e) => updateRow(i, { massAfterCrushingM1G: Number(e.target.value) })}
                    />
                  </td>
                ))}
              </tr>
              <tr>
                <td className="border-r border-slate-300 bg-slate-50 px-3 py-1.5 font-semibold text-slate-800">
                  WT. OF AGGREG. RETAINED ON SIEVE {testSieveMm} mm (M3)
                </td>
                {trials.map((t, i) => (
                  <td key={i} className={`border-r border-slate-300 p-0 ${canEdit ? 'bg-sky-50/40' : 'bg-white'} ${t.discarded ? 'opacity-50' : ''}`}>
                    <input
                      data-sec={sec}
                      data-col={i}
                      data-row={2}
                      className={txtCls}
                      type="number"
                      step="0.5"
                      min="0"
                      disabled={!canEdit}
                      value={toStr(t.massRetainedM3G)}
                      placeholder="Optional"
                      onKeyDown={(e) => handleKey(e, sec, i, 2)}
                      onChange={(e) => updateRow(i, { massRetainedM3G: numOrNull(e.target.value) })}
                    />
                  </td>
                ))}
              </tr>
              <tr>
                <td className="border-r border-slate-300 bg-slate-50 px-3 py-1.5 font-semibold text-slate-800">
                  WT. AGGREG. (gm) PASSING SIEVE {testSieveMm} mm (M2)
                </td>
                {trials.map((t, i) => (
                  <td key={i} className={`border-r border-slate-300 p-0 ${canEdit ? 'bg-sky-50/40' : 'bg-white'} ${t.discarded ? 'opacity-50' : ''}`}>
                    <input
                      data-sec={sec}
                      data-col={i}
                      data-row={3}
                      className={txtCls}
                      type="number"
                      step="0.5"
                      min="0"
                      disabled={!canEdit}
                      value={t.massPassingM2G || ''}
                      placeholder="0"
                      onKeyDown={(e) => handleKey(e, sec, i, 3)}
                      onChange={(e) => updateRow(i, { massPassingM2G: Number(e.target.value) })}
                    />
                  </td>
                ))}
              </tr>
              <tr className="bg-amber-50/40 font-semibold">
                <td className="border-r border-slate-300 px-3 py-1.5 text-slate-900">
                  TEN % FINE VALUE &nbsp;(M = M2 / M1 × 100)
                </td>
                {ev.perTrial.map((p, i) => (
                  <td key={i} className="border-r border-slate-300 px-2 py-1.5 text-center font-mono">
                    {p.mPct == null ? (
                      '—'
                    ) : (
                      <div className="flex flex-col items-center gap-0.5">
                        <span className={trials[i].discarded ? 'line-through text-slate-400' : 'font-bold text-slate-900'}>
                          {p.mPct.toFixed(2)}%
                        </span>
                        <span
                          className={`rounded px-1.5 py-0.5 text-[9px] font-bold ${
                            trials[i].discarded
                              ? 'bg-slate-200 text-slate-600'
                              : p.inRange
                                ? 'bg-emerald-100 text-emerald-800'
                                : 'bg-rose-100 text-rose-800'
                          }`}
                        >
                          {trials[i].discarded ? 'DISCARDED' : p.inRange ? 'OK (7.5–12.5%)' : 'OUT OF RANGE'}
                        </span>
                      </div>
                    )}
                  </td>
                ))}
              </tr>
              <tr className="bg-slate-50 font-semibold">
                <td className="border-r border-slate-300 px-3 py-1.5">AVERAGE RESULTS % (m)</td>
                <td colSpan={trials.length} className="px-3 py-1.5 text-center font-mono text-slate-900">
                  {ev.avgM != null ? `${ev.avgM.toFixed(2)}%` : '—'}
                </td>
              </tr>
              <tr className="bg-slate-50 font-semibold">
                <td className="border-r border-slate-300 px-3 py-1.5">AVERAGE CRUSHING FORCE (f)</td>
                <td colSpan={trials.length} className="px-3 py-1.5 text-center font-mono text-slate-900">
                  {ev.avgForce != null ? `${ev.avgForce.toFixed(1)} kN` : '—'}
                </td>
              </tr>
              <tr className="bg-brand-50 font-bold text-brand-950">
                <td className="border-r border-slate-300 px-3 py-2">
                  F = (14 × f) / (m + 4) &nbsp;[{sec === 'dry' ? 'DRY' : 'SOAKED'}]
                </td>
                <td colSpan={trials.length} className="px-3 py-2 text-center font-mono text-sm">
                  {ev.tfvKn != null ? `${ev.tfvKn.toFixed(1)} kN` : '—'}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    )
  }

  return (
    <div ref={gridRef} className="space-y-4">
      {/* Controlled Banner */}
      <div className="card overflow-hidden border border-slate-300 p-0 shadow-sm">
        <div className="border-b border-slate-200 bg-gradient-to-r from-slate-900 via-slate-800 to-brand-900 px-4 py-3 text-white">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded border border-brand-400/40 bg-brand-500/30 px-2 py-0.5 font-mono text-xs font-bold text-brand-200">
                  {AGG_TFV_DOC_META.formCode}
                </span>
                <span className="rounded bg-slate-700/60 px-2 py-0.5 text-[11px] text-slate-300">
                  Rev. {AGG_TFV_DOC_META.revNo} | Issue {AGG_TFV_DOC_META.issueNo}
                </span>
                <span className="rounded bg-slate-700/60 px-2 py-0.5 text-[11px] text-slate-300">
                  Effective: {AGG_TFV_DOC_META.effectiveDate}
                </span>
                <StatusBadge tone={result ? 'green' : 'blue'}>
                  {result ? 'Calculated Result Stored' : 'Live Worksheet'}
                </StatusBadge>
              </div>
              <h2 className="text-base font-bold tracking-tight text-white">
                {AGG_TFV_DOC_META.title} — {AGG_TFV_DOC_META.standard}
              </h2>
              <p className="text-xs text-slate-300">
                Dry &amp; 24-hour Soaked Ten Per Cent Fines Value with 7.5%–12.5% fines validity window, F = (14f)/(m+4), and Wet/Dry (%) retention check.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {canEdit && (
                <select
                  aria-label="Load TFV preset"
                  className="rounded border border-amber-500/60 bg-amber-950/80 px-2.5 py-1 text-xs font-semibold text-amber-200 outline-none hover:bg-amber-900/90 focus:border-amber-400"
                  defaultValue=""
                  onChange={(e) => {
                    const sel = TFV_PRESETS.find((p) => p.name === e.target.value)
                    if (sel) applyPreset(sel)
                    e.target.value = ''
                  }}
                >
                  <option value="" disabled>
                    ⚡ Load Preset / Benchmark...
                  </option>
                  {TFV_PRESETS.map((p) => (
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
              <input className="input mt-0.5 h-7 w-full bg-white py-1 text-xs font-medium" disabled={!canEdit} value={projectName} onChange={(e) => setProjectName(e.target.value)} />
            </div>
            <div>
              <label className="font-semibold text-slate-600">Client</label>
              <input className="input mt-0.5 h-7 w-full bg-white py-1 text-xs font-medium" disabled={!canEdit} value={clientName} onChange={(e) => setClientName(e.target.value)} />
            </div>
            <div>
              <label className="font-semibold text-slate-600">Sample Reference</label>
              <input className="input mt-0.5 h-7 w-full bg-white py-1 font-mono text-xs font-medium" disabled={!canEdit} value={sampleReference} onChange={(e) => setSampleReference(e.target.value)} />
            </div>
            <div>
              <label className="font-semibold text-slate-600">Source</label>
              <input className="input mt-0.5 h-7 w-full bg-white py-1 text-xs font-medium" disabled={!canEdit} value={source} onChange={(e) => setSource(e.target.value)} />
            </div>
            <div>
              <label className="font-semibold text-slate-600">Sample Description</label>
              <input className="input mt-0.5 h-7 w-full bg-white py-1 text-xs font-medium" disabled={!canEdit} value={sampleDescription} onChange={(e) => setSampleDescription(e.target.value)} />
            </div>
            <div>
              <label className="font-semibold text-slate-600">Sampling Date</label>
              <input className="input mt-0.5 h-7 w-full bg-white py-1 text-xs" type="date" disabled={!canEdit} value={samplingDate} onChange={(e) => setSamplingDate(e.target.value)} />
            </div>
            <div>
              <label className="font-semibold text-slate-600">Testing Date</label>
              <input className="input mt-0.5 h-7 w-full bg-white py-1 text-xs" type="date" disabled={!canEdit} value={testingDate} onChange={(e) => setTestingDate(e.target.value)} />
            </div>
            <div>
              <label className="font-semibold text-slate-600">Technician</label>
              <input className="input mt-0.5 h-7 w-full bg-white py-1 text-xs font-medium" disabled={!canEdit} value={technicianName} onChange={(e) => setTechnicianName(e.target.value)} />
            </div>
          </div>

          <div className="mt-2.5 grid grid-cols-1 gap-2.5 border-t border-slate-200 pt-2.5 text-xs sm:grid-cols-3">
            <div>
              <label className="font-semibold text-slate-600">Test Sieve (mm)</label>
              <input className="input mt-0.5 h-7 w-full bg-white py-1 text-right font-mono text-xs" type="number" step="0.01" min="0.1" disabled={!canEdit} value={testSieveMm} onChange={(e) => setTestSieveMm(Number(e.target.value) || 2.36)} />
            </div>
            <div>
              <label className="font-semibold text-slate-600">Min TFV Spec (kN)</label>
              <input className="input mt-0.5 h-7 w-full bg-white py-1 text-right font-mono text-xs" type="number" step="1" min="1" disabled={!canEdit} value={specMinTfvKn} onChange={(e) => setSpecMinTfvKn(Number(e.target.value) || 110)} />
            </div>
            <div>
              <label className="font-semibold text-slate-600">Min Wet / Dry Ratio Spec (%)</label>
              <input className="input mt-0.5 h-7 w-full bg-white py-1 text-right font-mono text-xs" type="number" step="1" min="1" max="100" disabled={!canEdit} value={specMinWetDryPct} onChange={(e) => setSpecMinWetDryPct(Number(e.target.value) || 75)} />
            </div>
          </div>
        </div>
      </div>

      {/* DRY SECTION */}
      {renderSection('dry', '10% FINE VALUE DRY', dryTrials, setDryTrials, dryEval)}

      {/* SOAKED SECTION */}
      {renderSection('soaked', '10% FINE VALUE SOAKED', soakedTrials, setSoakedTrials, soakedEval)}

      {/* Legend & Spec Requirement Note */}
      <div className="rounded-lg border border-amber-200 bg-amber-50/60 px-4 py-2.5 text-xs text-slate-700 space-y-1">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span>
            <strong className="text-amber-900">SPEC REQUIREMENT:</strong> 7.5%–12.5% (BS 812-111) — if &lt; 7.5% or &gt; 12.5%, discard specimen and adjust force.
          </span>
          <span className="font-mono text-[11px] font-semibold text-slate-600">
            SPEC &gt; {specMinTfvKn} kN | WET/DRY SPEC &gt; {specMinWetDryPct}%
          </span>
        </div>
        <p className="text-[11px] text-slate-500">
          <strong>f</strong> = Maximum force (kN) &nbsp;·&nbsp; <strong>m</strong> = percentage of material passing the {testSieveMm} mm sieve at maximum force &nbsp;·&nbsp; <strong>F</strong> = (14 × f) / (m + 4)
        </p>
      </div>

      {/* Bottom KPI Cards */}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <div className="rounded-lg border border-brand-200 bg-brand-50/40 p-3 shadow-xs">
          <span className="text-[11px] font-medium uppercase tracking-wider text-brand-800">TFV Dry</span>
          <p className="mt-1 font-mono text-xl font-bold text-brand-950">
            {dryEval.tfvKn != null ? `${dryEval.tfvKn.toFixed(1)} kN` : '—'}
          </p>
          <span className="text-[10px] font-semibold text-slate-500">
            {drySpecPass == null ? 'Awaiting data' : drySpecPass ? `PASS (≥ ${specMinTfvKn} kN)` : `BELOW SPEC (< ${specMinTfvKn} kN)`}
          </span>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-3 shadow-xs">
          <span className="text-[11px] font-medium uppercase tracking-wider text-slate-500">TFV Soaked</span>
          <p className="mt-1 font-mono text-xl font-bold text-slate-900">
            {soakedEval.tfvKn != null ? `${soakedEval.tfvKn.toFixed(1)} kN` : '—'}
          </p>
          <span className={`text-[10px] font-semibold ${soakedSpecPass === false ? 'text-rose-700' : 'text-emerald-700'}`}>
            {soakedSpecPass == null ? 'Optional soaked' : soakedSpecPass ? `PASS (> ${specMinTfvKn} kN)` : `FAIL (< ${specMinTfvKn} kN)`}
          </span>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-3 shadow-xs">
          <span className="text-[11px] font-medium uppercase tracking-wider text-slate-500">Wet / Dry Ratio</span>
          <p className="mt-1 font-mono text-xl font-bold text-slate-900">
            {wetDryRatioPct != null ? `${wetDryRatioPct.toFixed(1)}%` : '—'}
          </p>
          <span className={`text-[10px] font-semibold ${wetDrySpecPass === false ? 'text-rose-700' : 'text-emerald-700'}`}>
            {wetDrySpecPass == null ? 'Requires Dry + Soaked' : wetDrySpecPass ? `PASS (> ${specMinWetDryPct}%)` : `BELOW SPEC (< ${specMinWetDryPct}%)`}
          </span>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-3 shadow-xs">
          <span className="text-[11px] font-medium uppercase tracking-wider text-slate-500">BS 812-111 Fines (7.5–12.5%)</span>
          <div className="mt-1.5 flex items-center gap-1.5">
            {dryEval.anyOutOfRange || soakedEval.anyOutOfRange ? (
              <span className="flex items-center gap-1 text-sm font-bold text-rose-700">
                <AlertTriangle className="h-4 w-4" /> Discard Out-of-Range
              </span>
            ) : (
              <span className="flex items-center gap-1 text-sm font-bold text-emerald-700">
                <CheckCircle2 className="h-4 w-4" /> Within Window
              </span>
            )}
          </div>
          <span className="text-[10px] text-slate-400">Active runs: {dryEval.includedCount} Dry, {soakedEval.includedCount} Soaked</span>
        </div>
      </div>

      {/* Sign-offs & Observations */}
      <div className="card space-y-3 border border-slate-300 p-4 shadow-sm">
        <div className="grid grid-cols-1 gap-3 text-xs sm:grid-cols-3">
          <div>
            <label className="font-semibold text-slate-600">Tested By</label>
            <input className="input mt-1 h-7 w-full bg-white py-1 text-xs" disabled={!canEdit} value={testedBy} onChange={(e) => setTestedBy(e.target.value)} />
          </div>
          <div>
            <label className="font-semibold text-slate-600">Checked By</label>
            <input className="input mt-1 h-7 w-full bg-white py-1 text-xs" disabled={!canEdit} value={checkedBy} onChange={(e) => setCheckedBy(e.target.value)} />
          </div>
          <div>
            <label className="font-semibold text-slate-600">Approved By</label>
            <input className="input mt-1 h-7 w-full bg-white py-1 text-xs font-semibold text-brand-900" disabled={!canEdit} value={approvedBy} onChange={(e) => setApprovedBy(e.target.value)} />
          </div>
        </div>
        <Field label="Observations">
          <textarea className="input text-xs" rows={2} disabled={!canEdit} value={observations} onChange={(e) => setObservations(e.target.value)} />
        </Field>
      </div>
    </div>
  )
}
