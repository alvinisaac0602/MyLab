import { useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { FileSpreadsheet, Plus, RotateCcw, Save, Trash2 } from 'lucide-react'
import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import type { AggregateSieveRawInput, AggregateSieveResult, AggregateSieveRowInput } from '@shared/aggregates'
import { AGG_FA_SIEVE_DOC_META, FA_HEL_TF_3A_SIEVES } from '@shared/aggregates'
import { call } from '../../api'
import { numOrNull, toStr } from '../../hooks'
import { Field, StatusBadge, useToast } from '../../components/ui'

type Bs882Zone = 'OVERALL' | 'C' | 'M' | 'F' | 'CLEAR'

const BS882_TABLE4_LIMITS: Record<Exclude<Bs882Zone, 'CLEAR'>, Record<number, [number, number]>> = {
  OVERALL: {
    10: [100, 100],
    4.75: [89, 100],
    2.36: [60, 100],
    1.18: [30, 100],
    0.6: [15, 100],
    0.3: [5, 70],
    0.15: [0, 15]
  },
  C: {
    10: [100, 100],
    4.75: [89, 100],
    2.36: [60, 100],
    1.18: [30, 90],
    0.6: [15, 54],
    0.3: [5, 40],
    0.15: [0, 15]
  },
  M: {
    10: [100, 100],
    4.75: [89, 100],
    2.36: [65, 100],
    1.18: [45, 100],
    0.6: [25, 80],
    0.3: [5, 48],
    0.15: [0, 15]
  },
  F: {
    10: [100, 100],
    4.75: [89, 100],
    2.36: [80, 100],
    1.18: [70, 100],
    0.6: [55, 100],
    0.3: [5, 70],
    0.15: [0, 15]
  }
}

const FM_STANDARD_SIEVES = [4.75, 2.36, 1.18, 0.6, 0.3, 0.15]

function emptyHelSieves(zone: Exclude<Bs882Zone, 'CLEAR'> | null = 'OVERALL'): AggregateSieveRowInput[] {
  const limMap = zone ? BS882_TABLE4_LIMITS[zone] : null
  return FA_HEL_TF_3A_SIEVES.map((sz) => {
    const lim = limMap?.[sz]
    return {
      sieveSizeMm: sz,
      massRetainedG: 0,
      lowerLimitPct: lim ? lim[0] : null,
      upperLimitPct: lim ? lim[1] : null
    }
  })
}

export const DEFAULT_FA_SIEVE_INPUT: AggregateSieveRawInput = {
  projectName: '',
  clientName: '',
  sampleReference: '',
  samplingDate: '',
  testingDate: '',
  technicianName: '',
  preparedBy: '',
  checkedBy: '',
  approvedBy: AGG_FA_SIEVE_DOC_META.approvedBy,
  sampleDescription: 'Fine Aggregate',
  source: '',
  specTitle: 'BS 882:1992 (Table 4 — Overall)',
  totalDryMassG: 500,
  dryMassAfterWashingG: null,
  panMassG: 0,
  washingUsed: false,
  sieves: emptyHelSieves('OVERALL')
}

export const FA_SIEVE_PRESETS = {
  RIVER_SAND: {
    sampleDescription: 'Natural River Sand (0–5 mm)',
    source: 'River Source',
    specTitle: 'BS 882:1992 (Table 4 — Medium M)',
    totalDryMassG: 500,
    dryMassAfterWashingG: 488,
    panMassG: 5,
    washingUsed: true,
    sieves: [
      { sieveSizeMm: 10, massRetainedG: 0, lowerLimitPct: 100, upperLimitPct: 100 },
      { sieveSizeMm: 6.3, massRetainedG: 0, lowerLimitPct: null, upperLimitPct: null },
      { sieveSizeMm: 4.75, massRetainedG: 15, lowerLimitPct: 89, upperLimitPct: 100 },
      { sieveSizeMm: 3.36, massRetainedG: 18, lowerLimitPct: null, upperLimitPct: null },
      { sieveSizeMm: 2.36, massRetainedG: 37, lowerLimitPct: 65, upperLimitPct: 100 },
      { sieveSizeMm: 2, massRetainedG: 14, lowerLimitPct: null, upperLimitPct: null },
      { sieveSizeMm: 1.18, massRetainedG: 71, lowerLimitPct: 45, upperLimitPct: 100 },
      { sieveSizeMm: 1, massRetainedG: 18, lowerLimitPct: null, upperLimitPct: null },
      { sieveSizeMm: 0.6, massRetainedG: 112, lowerLimitPct: 25, upperLimitPct: 80 },
      { sieveSizeMm: 0.425, massRetainedG: 48, lowerLimitPct: null, upperLimitPct: null },
      { sieveSizeMm: 0.3, massRetainedG: 72, lowerLimitPct: 5, upperLimitPct: 48 },
      { sieveSizeMm: 0.15, massRetainedG: 62, lowerLimitPct: 0, upperLimitPct: 15 },
      { sieveSizeMm: 0.075, massRetainedG: 16, lowerLimitPct: null, upperLimitPct: null }
    ] satisfies AggregateSieveRowInput[]
  },
  QUARRY_DUST: {
    sampleDescription: 'Crushed Quarry Dust (0–5 mm)',
    source: 'JESANI QUARRY',
    specTitle: 'BS 882:1992 (Table 4 — Overall)',
    totalDryMassG: 500,
    dryMassAfterWashingG: 440,
    panMassG: 20,
    washingUsed: true,
    sieves: [
      { sieveSizeMm: 10, massRetainedG: 0, lowerLimitPct: 100, upperLimitPct: 100 },
      { sieveSizeMm: 6.3, massRetainedG: 0, lowerLimitPct: null, upperLimitPct: null },
      { sieveSizeMm: 4.75, massRetainedG: 12, lowerLimitPct: 89, upperLimitPct: 100 },
      { sieveSizeMm: 3.36, massRetainedG: 28, lowerLimitPct: null, upperLimitPct: null },
      { sieveSizeMm: 2.36, massRetainedG: 45, lowerLimitPct: 60, upperLimitPct: 100 },
      { sieveSizeMm: 2, massRetainedG: 20, lowerLimitPct: null, upperLimitPct: null },
      { sieveSizeMm: 1.18, massRetainedG: 62, lowerLimitPct: 30, upperLimitPct: 100 },
      { sieveSizeMm: 1, massRetainedG: 22, lowerLimitPct: null, upperLimitPct: null },
      { sieveSizeMm: 0.6, massRetainedG: 70, lowerLimitPct: 15, upperLimitPct: 100 },
      { sieveSizeMm: 0.425, massRetainedG: 35, lowerLimitPct: null, upperLimitPct: null },
      { sieveSizeMm: 0.3, massRetainedG: 48, lowerLimitPct: 5, upperLimitPct: 70 },
      { sieveSizeMm: 0.15, massRetainedG: 45, lowerLimitPct: 0, upperLimitPct: 15 },
      { sieveSizeMm: 0.075, massRetainedG: 33, lowerLimitPct: null, upperLimitPct: null }
    ] satisfies AggregateSieveRowInput[]
  }
}

export function FineAggregateSievePanel({
  testId,
  initialInput,
  result,
  canEdit,
  busy,
  onSave
}: {
  testId: number
  projectId: number
  initialInput: AggregateSieveRawInput | null
  result: AggregateSieveResult | null
  canEdit: boolean
  busy: boolean
  onSave: (input: AggregateSieveRawInput) => Promise<void>
}) {
  const toast = useToast()
  const gridRef = useRef<HTMLDivElement>(null)
  const init = initialInput ?? DEFAULT_FA_SIEVE_INPUT

  const [projectName, setProjectName] = useState(init.projectName ?? '')
  const [clientName, setClientName] = useState(init.clientName ?? '')
  const [sampleReference, setSampleReference] = useState(init.sampleReference ?? '')
  const [samplingDate, setSamplingDate] = useState(init.samplingDate ?? '')
  const [testingDate, setTestingDate] = useState(init.testingDate ?? '')
  const [technicianName, setTechnicianName] = useState(init.technicianName ?? '')
  const [sampleDescription, setSampleDescription] = useState(init.sampleDescription ?? 'Fine Aggregate')
  const [source, setSource] = useState(init.source ?? '')
  const [specTitle, setSpecTitle] = useState(init.specTitle ?? 'BS 882:1992 (Table 4 — Overall)')
  const [totalDryMassG, setTotalDryMassG] = useState(init.totalDryMassG ?? 500)
  const [dryMassAfterWashingG, setDryMassAfterWashingG] = useState<number | null>(init.dryMassAfterWashingG ?? null)
  const [panMassG, setPanMassG] = useState(init.panMassG ?? 0)
  const [washingUsed, setWashingUsed] = useState(init.washingUsed ?? false)
  const [sieves, setSieves] = useState<AggregateSieveRowInput[]>(
    init.sieves?.length ? init.sieves : emptyHelSieves('OVERALL')
  )
  const [preparedBy, setPreparedBy] = useState(init.preparedBy ?? '')
  const [checkedBy, setCheckedBy] = useState(init.checkedBy ?? '')
  const [approvedBy, setApprovedBy] = useState(init.approvedBy ?? AGG_FA_SIEVE_DOC_META.approvedBy)
  const [exporting, setExporting] = useState(false)

  const updateRow = (idx: number, patch: Partial<AggregateSieveRowInput>) =>
    setSieves((prev) => prev.map((r, i) => (i === idx ? { ...r, ...patch } : r)))

  const applyBs882Zone = (zone: Bs882Zone) => {
    if (zone === 'CLEAR') {
      setSieves((prev) => prev.map((r) => ({ ...r, lowerLimitPct: null, upperLimitPct: null })))
      setSpecTitle('')
      return
    }
    const map = BS882_TABLE4_LIMITS[zone]
    const zoneLabel =
      zone === 'OVERALL' ? 'Overall' : zone === 'C' ? 'Coarse C' : zone === 'M' ? 'Medium M' : 'Fine F'
    setSpecTitle(`BS 882:1992 (Table 4 — ${zoneLabel})`)
    setSieves((prev) =>
      prev.map((r) => {
        const hit = Object.entries(map).find(([k]) => Math.abs(Number(k) - r.sieveSizeMm) < 1e-6)?.[1]
        return {
          ...r,
          lowerLimitPct: hit ? hit[0] : null,
          upperLimitPct: hit ? hit[1] : null
        }
      })
    )
  }

  const resetStandardStack = () => {
    const existing = new Map(sieves.map((r) => [r.sieveSizeMm, r]))
    setSieves(
      FA_HEL_TF_3A_SIEVES.map((sz) => {
        const prev = existing.get(sz)
        const lim = BS882_TABLE4_LIMITS.OVERALL[sz]
        return {
          sieveSizeMm: sz,
          massRetainedG: prev?.massRetainedG ?? 0,
          lowerLimitPct: prev?.lowerLimitPct ?? (lim ? lim[0] : null),
          upperLimitPct: prev?.upperLimitPct ?? (lim ? lim[1] : null)
        }
      })
    )
  }

  const applyPreset = (key: keyof typeof FA_SIEVE_PRESETS) => {
    const p = FA_SIEVE_PRESETS[key]
    setSampleDescription(p.sampleDescription)
    setSource(p.source)
    setSpecTitle(p.specTitle)
    setTotalDryMassG(p.totalDryMassG)
    setDryMassAfterWashingG(p.dryMassAfterWashingG)
    setPanMassG(p.panMassG)
    setWashingUsed(p.washingUsed)
    setSieves(p.sieves)
  }

  const live = useMemo(() => {
    const safeM3 = totalDryMassG > 0 ? totalDryMassG : 0
    const indexed = sieves.map((s, idx) => ({
      idx,
      size: s.sieveSizeMm,
      mass: Math.max(0, s.massRetainedG || 0),
      lower: s.lowerLimitPct ?? null,
      upper: s.upperLimitPct ?? null
    }))
    const sorted = [...indexed].sort((a, b) => b.size - a.size)

    let cum = 0
    const byIdx = new Map<
      number,
      { cumMass: number; pctRet: number; cumPctRet: number; pctPass: number; withinSpec: boolean | null }
    >()
    for (const r of sorted) {
      cum += r.mass
      const pctRet = safeM3 > 0 ? (r.mass / safeM3) * 100 : 0
      const cumPctRet = safeM3 > 0 ? (cum / safeM3) * 100 : 0
      const pctPass = Math.max(0, Math.min(100, 100 - cumPctRet))
      const pctRounded = Number(pctPass.toFixed(2))
      const withinSpec =
        r.lower != null || r.upper != null
          ? (r.lower == null || pctRounded >= r.lower) && (r.upper == null || pctRounded <= r.upper)
          : null
      byIdx.set(r.idx, { cumMass: cum, pctRet, cumPctRet, pctPass, withinSpec })
    }

    const retainedSum = indexed.reduce((a, b) => a + b.mass, 0)
    const recovered = retainedSum + Math.max(0, panMassG || 0)
    const washLossG = dryMassAfterWashingG != null ? safeM3 - dryMassAfterWashingG : null
    const washLossPct = washLossG != null && safeM3 > 0 ? (washLossG / safeM3) * 100 : null
    const dryTarget = dryMassAfterWashingG != null && dryMassAfterWashingG > 0 ? dryMassAfterWashingG : safeM3
    const lossPct = dryTarget > 0 ? (Math.abs(dryTarget - recovered) / dryTarget) * 100 : 0
    const panCumPctRet = safeM3 > 0 ? ((recovered + (washLossG ?? 0)) / safeM3) * 100 : 0
    const totalPctRetained = safeM3 > 0 ? (retainedSum / safeM3) * 100 : 0

    const row75 = sorted.find((r) => Math.abs(r.size - 0.075) < 1e-6)
    const pct75 = row75 ? (byIdx.get(row75.idx)?.pctPass ?? null) : null

    let fm: number | null = null
    if (safeM3 > 0) {
      const matched = FM_STANDARD_SIEVES.map((sz) => sorted.find((r) => Math.abs(r.size - sz) < 1e-6)).filter(Boolean)
      if (matched.length >= 4) {
        fm = matched.reduce((a, r) => a + (byIdx.get(r!.idx)?.cumPctRet ?? 0), 0) / 100
      }
    }

    const specChecked = sorted.filter((r) => byIdx.get(r.idx)?.withinSpec != null)
    const specCompliant =
      specChecked.length > 0 ? specChecked.every((r) => byIdx.get(r.idx)?.withinSpec === true) : null

    const curve = [...sorted]
      .reverse()
      .filter((r) => r.size > 0)
      .map((r) => ({
        sieveSizeMm: r.size,
        pctPassing: Number((byIdx.get(r.idx)?.pctPass ?? 0).toFixed(2)),
        lowerLimitPct: r.lower,
        upperLimitPct: r.upper
      }))
    const hasLimits = curve.some((c) => c.lowerLimitPct != null || c.upperLimitPct != null)

    return {
      byIdx,
      recovered,
      panCumPctRet,
      lossPct,
      totalPctRetained,
      washLossG,
      washLossPct,
      pct75,
      fm,
      specCompliant,
      curve,
      hasLimits
    }
  }, [totalDryMassG, dryMassAfterWashingG, panMassG, sieves])

  const handleKey = (e: KeyboardEvent<HTMLInputElement>, col: string, row: number) => {
    if (e.key !== 'Enter' && e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return
    e.preventDefault()
    const next = e.key === 'ArrowUp' ? row - 1 : row + 1
    const el = gridRef.current?.querySelector<HTMLInputElement>(`input[data-col="${col}"][data-row="${next}"]`)
    if (el) {
      el.focus()
      el.select()
    }
  }

  const handleSaveClick = async () => {
    await onSave({
      projectName,
      clientName,
      sampleReference,
      samplingDate,
      testingDate,
      technicianName,
      preparedBy,
      checkedBy,
      approvedBy,
      sampleDescription,
      source,
      specTitle,
      totalDryMassG,
      dryMassAfterWashingG,
      panMassG,
      washingUsed,
      sieves
    })
  }

  const handleExportXlsx = async () => {
    setExporting(true)
    try {
      const res = await call<{ saved: boolean; filePath?: string; sheetsCount?: number }>(
        'lab:exportAggFaSieveXlsx',
        { id: testId }
      )
      if (res.saved) {
        toast('success', `Exported HEL/TF/3-A workbook (${res.sheetsCount ?? 2} sheets)`)
      }
    } catch (e) {
      toast('error', e instanceof Error ? e.message : 'Excel export failed')
    } finally {
      setExporting(false)
    }
  }

  const numCls =
    'h-7 w-full bg-transparent px-2 text-right font-mono text-xs text-slate-900 outline-none focus:bg-white focus:ring-2 focus:ring-inset focus:ring-brand-600 disabled:text-slate-600'
  const ctrCls =
    'h-7 w-full bg-transparent px-2 text-center font-mono text-xs text-slate-900 outline-none focus:bg-white focus:ring-2 focus:ring-inset focus:ring-brand-600 disabled:text-slate-600'

  return (
    <div ref={gridRef} className="space-y-4">
      {/* Controlled Header Banner */}
      <div className="card overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 bg-slate-900 px-4 py-3 text-white">
          <div className="space-y-0.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded bg-brand-500 px-2 py-0.5 font-mono text-[11px] font-bold tracking-wide text-white">
                {AGG_FA_SIEVE_DOC_META.formCode}
              </span>
              <h3 className="text-sm font-bold tracking-wide">{AGG_FA_SIEVE_DOC_META.title} — FINE AGGREGATE</h3>
              <StatusBadge tone={result ? 'green' : 'blue'}>
                {result ? 'Calculated Result Saved' : 'Live Worksheet'}
              </StatusBadge>
            </div>
            <p className="text-[11px] text-slate-300">
              {AGG_FA_SIEVE_DOC_META.standard} · Spec Ref: {AGG_FA_SIEVE_DOC_META.specStandard} · Rev{' '}
              {AGG_FA_SIEVE_DOC_META.revNo} · Issue {AGG_FA_SIEVE_DOC_META.issueNo} · Effective{' '}
              {AGG_FA_SIEVE_DOC_META.effectiveDate} · Review {AGG_FA_SIEVE_DOC_META.revisionDate}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              className="btn-secondary btn-sm"
              disabled={exporting}
              onClick={() => void handleExportXlsx()}
            >
              <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-700" />
              {exporting ? 'Exporting…' : 'Export HEL/TF/3-A (.xlsx)'}
            </button>
            {canEdit && (
              <button
                type="button"
                className="btn-primary btn-sm"
                disabled={busy}
                onClick={() => void handleSaveClick()}
              >
                <Save className="h-3.5 w-3.5" /> Save raw measurements
              </button>
            )}
          </div>
        </div>

        {/* Project & Specimen Metadata */}
        <div className="grid grid-cols-1 gap-3 border-b border-slate-200 bg-slate-50/70 p-4 sm:grid-cols-2 lg:grid-cols-4">
          <Field label="Project">
            <input
              className="input"
              disabled={!canEdit}
              placeholder="Auto / project name"
              value={projectName}
              onChange={(e) => setProjectName(e.target.value)}
            />
          </Field>
          <Field label="Client">
            <input
              className="input"
              disabled={!canEdit}
              placeholder="Client name"
              value={clientName}
              onChange={(e) => setClientName(e.target.value)}
            />
          </Field>
          <Field label="Sample Reference">
            <input
              className="input"
              disabled={!canEdit}
              placeholder="Sample ref"
              value={sampleReference}
              onChange={(e) => setSampleReference(e.target.value)}
            />
          </Field>
          <Field label="Source">
            <input
              className="input"
              disabled={!canEdit}
              placeholder="e.g. JESANI QUARRY / River Sand"
              value={source}
              onChange={(e) => setSource(e.target.value)}
            />
          </Field>
          <Field label="Material Description">
            <input
              className="input"
              disabled={!canEdit}
              placeholder="e.g. Quarry Dust / Natural Sand"
              value={sampleDescription}
              onChange={(e) => setSampleDescription(e.target.value)}
            />
          </Field>
          <Field label="Sampling Date">
            <input
              className="input"
              type="date"
              disabled={!canEdit}
              value={samplingDate}
              onChange={(e) => setSamplingDate(e.target.value)}
            />
          </Field>
          <Field label="Testing Date">
            <input
              className="input"
              type="date"
              disabled={!canEdit}
              value={testingDate}
              onChange={(e) => setTestingDate(e.target.value)}
            />
          </Field>
          <Field label="Technician">
            <input
              className="input"
              disabled={!canEdit}
              placeholder="Technician name"
              value={technicianName}
              onChange={(e) => setTechnicianName(e.target.value)}
            />
          </Field>
        </div>

        {/* Washing & M3 / M2 Dry Mass Section */}
        <div className="grid grid-cols-1 gap-3 border-b border-slate-200 p-4 sm:grid-cols-2 lg:grid-cols-4">
          <Field label="Initial dry weight before washing, M₃ (g)">
            <input
              className="input font-mono"
              type="number"
              step="any"
              min="0"
              disabled={!canEdit}
              value={totalDryMassG}
              onChange={(e) => setTotalDryMassG(Number(e.target.value))}
            />
          </Field>
          <Field label="Dry mass after washing, M₂ (g)">
            <input
              className="input font-mono"
              type="number"
              step="any"
              min="0"
              placeholder="Optional (BS EN 933-1 wash)"
              disabled={!canEdit}
              value={toStr(dryMassAfterWashingG)}
              onChange={(e) => {
                const next = numOrNull(e.target.value)
                setDryMassAfterWashingG(next)
                if (next != null && next < totalDryMassG) setWashingUsed(true)
              }}
            />
          </Field>
          <Field label="Wash Loss (M₃ − M₂)">
            <div className="flex h-9 items-center justify-between rounded-md border border-slate-200 bg-amber-50/60 px-3 font-mono text-xs font-semibold text-slate-800">
              <span>{live.washLossG != null ? `${live.washLossG.toFixed(2)} g` : '—'}</span>
              {live.washLossPct != null && (
                <span className="text-[11px] text-amber-800">{live.washLossPct.toFixed(2)}%</span>
              )}
            </div>
          </Field>
          <Field label="Specification Reference">
            <input
              className="input"
              disabled={!canEdit}
              placeholder="BS 882:1992 (Table 4)"
              value={specTitle}
              onChange={(e) => setSpecTitle(e.target.value)}
            />
          </Field>
        </div>

        {/* Toolbar: BS 882 Zone Limits + Presets */}
        <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-50 px-4 py-2.5">
          <label className="flex items-center gap-2 text-xs font-medium text-slate-700">
            <input
              type="checkbox"
              disabled={!canEdit}
              checked={washingUsed}
              onChange={(e) => setWashingUsed(e.target.checked)}
            />
            Sample washed prior to dry sieving (BS EN 933-1)
          </label>
          {canEdit && (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="mr-1 text-[11px] font-semibold uppercase text-slate-500">BS 882 Table 4:</span>
              {([
                ['OVERALL', 'Overall'],
                ['C', 'Coarse (C)'],
                ['M', 'Medium (M)'],
                ['F', 'Fine (F)'],
                ['CLEAR', 'Clear Limits']
              ] as const).map(([zone, lbl]) => (
                <button
                  key={zone}
                  type="button"
                  className="btn-secondary btn-sm text-[11px]"
                  onClick={() => applyBs882Zone(zone)}
                >
                  {lbl}
                </button>
              ))}
              <span className="mx-1 h-4 w-px bg-slate-300" />
              <button type="button" className="btn-secondary btn-sm text-[11px]" onClick={resetStandardStack}>
                <RotateCcw className="h-3 w-3" /> HEL/TF/3-A 13 Sieves
              </button>
              <button
                type="button"
                className="btn-secondary btn-sm text-[11px]"
                onClick={() => applyPreset('RIVER_SAND')}
              >
                River Sand Sample
              </button>
              <button
                type="button"
                className="btn-secondary btn-sm text-[11px]"
                onClick={() => applyPreset('QUARRY_DUST')}
              >
                Quarry Dust Sample
              </button>
              <button
                type="button"
                className="btn-secondary btn-sm text-[11px]"
                onClick={() =>
                  setSieves((p) => [...p, { sieveSizeMm: 0.212, massRetainedG: 0, lowerLimitPct: null, upperLimitPct: null }])
                }
              >
                <Plus className="h-3 w-3" /> Add Sieve
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Sieve Table */}
      <div className="card overflow-hidden p-4">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[880px] border-collapse border border-slate-400 text-xs">
            <thead>
              <tr className="bg-slate-800 text-center font-semibold text-white">
                <th rowSpan={2} className="w-8 border border-slate-600 px-1 py-1.5">
                  #
                </th>
                <th rowSpan={2} className="border border-slate-600 px-2 py-1.5">
                  Sieve Size (mm)
                </th>
                <th rowSpan={2} className="border border-slate-600 px-2 py-1.5">
                  Mass Retained (g)
                </th>
                <th rowSpan={2} className="border border-slate-600 px-2 py-1.5">
                  Cum. Mass Retained (g)
                </th>
                <th rowSpan={2} className="border border-slate-600 px-2 py-1.5">
                  % Retained
                </th>
                <th rowSpan={2} className="border border-slate-600 px-2 py-1.5">
                  Cum. % Retained
                </th>
                <th rowSpan={2} className="border border-slate-600 px-2 py-1.5">
                  % Passing
                </th>
                <th colSpan={2} className="border border-slate-600 px-2 py-1">
                  Specification Limits {specTitle ? `— ${specTitle}` : ''}
                </th>
                {canEdit && <th rowSpan={2} className="w-8 border border-slate-600 px-1" />}
              </tr>
              <tr className="bg-slate-700 text-center text-[11px] font-semibold text-slate-100">
                <th className="w-24 border border-slate-600 px-2 py-1">Lower (%)</th>
                <th className="w-24 border border-slate-600 px-2 py-1">Upper (%)</th>
              </tr>
            </thead>
            <tbody>
              {sieves.map((s, idx) => {
                const row = live.byIdx.get(idx)
                const passColor =
                  row?.withinSpec === false
                    ? 'bg-red-50 text-red-700'
                    : row?.withinSpec === true
                      ? 'bg-emerald-50/60 text-emerald-800'
                      : 'bg-amber-50/40 text-slate-900'
                return (
                  <tr key={idx}>
                    <td className="border border-slate-300 bg-slate-50 px-1 text-center font-mono text-[11px] text-slate-400">
                      {idx + 1}
                    </td>
                    <td className={`border border-slate-300 p-0 ${canEdit ? 'bg-sky-50/40' : 'bg-white'}`}>
                      <input
                        className={`${ctrCls} font-semibold`}
                        type="number"
                        step="any"
                        min="0"
                        disabled={!canEdit}
                        data-col="size"
                        data-row={idx}
                        onKeyDown={(e) => handleKey(e, 'size', idx)}
                        value={s.sieveSizeMm}
                        onChange={(e) => updateRow(idx, { sieveSizeMm: Number(e.target.value) })}
                      />
                    </td>
                    <td className={`border border-slate-300 p-0 ${canEdit ? 'bg-sky-50/40' : 'bg-white'}`}>
                      <input
                        className={numCls}
                        type="number"
                        step="any"
                        min="0"
                        disabled={!canEdit}
                        data-col="mass"
                        data-row={idx}
                        onKeyDown={(e) => handleKey(e, 'mass', idx)}
                        value={s.massRetainedG}
                        onChange={(e) => updateRow(idx, { massRetainedG: Number(e.target.value) })}
                      />
                    </td>
                    <td className="border border-slate-300 bg-white px-2.5 py-1 text-right font-mono">
                      {(row?.cumMass ?? 0).toFixed(1)}
                    </td>
                    <td className="border border-slate-300 bg-white px-2.5 py-1 text-right font-mono text-slate-600">
                      {(row?.pctRet ?? 0).toFixed(1)}
                    </td>
                    <td className="border border-slate-300 bg-white px-2.5 py-1 text-right font-mono">
                      {(row?.cumPctRet ?? 0).toFixed(1)}
                    </td>
                    <td className={`border border-slate-300 px-2.5 py-1 text-right font-mono font-semibold ${passColor}`}>
                      {(row?.pctPass ?? 100).toFixed(1)}
                    </td>
                    <td className={`border border-slate-300 p-0 ${canEdit ? 'bg-sky-50/30' : 'bg-white'}`}>
                      <input
                        className={ctrCls}
                        type="number"
                        step="any"
                        min="0"
                        max="100"
                        disabled={!canEdit}
                        data-col="lower"
                        data-row={idx}
                        onKeyDown={(e) => handleKey(e, 'lower', idx)}
                        value={toStr(s.lowerLimitPct)}
                        onChange={(e) => updateRow(idx, { lowerLimitPct: numOrNull(e.target.value) })}
                      />
                    </td>
                    <td className={`border border-slate-300 p-0 ${canEdit ? 'bg-sky-50/30' : 'bg-white'}`}>
                      <input
                        className={ctrCls}
                        type="number"
                        step="any"
                        min="0"
                        max="100"
                        disabled={!canEdit}
                        data-col="upper"
                        data-row={idx}
                        onKeyDown={(e) => handleKey(e, 'upper', idx)}
                        value={toStr(s.upperLimitPct)}
                        onChange={(e) => updateRow(idx, { upperLimitPct: numOrNull(e.target.value) })}
                      />
                    </td>
                    {canEdit && (
                      <td className="border border-slate-300 text-center">
                        {sieves.length > 1 && (
                          <button
                            type="button"
                            className="text-slate-400 hover:text-red-600"
                            onClick={() => setSieves((p) => p.filter((_, i) => i !== idx))}
                          >
                            <Trash2 className="inline h-3.5 w-3.5" />
                          </button>
                        )}
                      </td>
                    )}
                  </tr>
                )
              })}
              <tr className="bg-slate-50 font-semibold">
                <td className="border border-slate-300" />
                <td className="border border-slate-300 px-2.5 py-1 text-center">Pan</td>
                <td className={`border border-slate-300 p-0 ${canEdit ? 'bg-sky-50/40' : 'bg-white'}`}>
                  <input
                    className={numCls}
                    type="number"
                    step="any"
                    min="0"
                    disabled={!canEdit}
                    value={panMassG}
                    onChange={(e) => setPanMassG(Number(e.target.value))}
                  />
                </td>
                <td className="border border-slate-300 px-2.5 py-1 text-right font-mono">{live.recovered.toFixed(1)}</td>
                <td className="border border-slate-300 px-2.5 py-1 text-right font-mono text-slate-600">
                  {totalDryMassG > 0 ? ((panMassG / totalDryMassG) * 100).toFixed(1) : '0.0'}
                </td>
                <td className="border border-slate-300 px-2.5 py-1 text-right font-mono">
                  {live.panCumPctRet.toFixed(1)}
                </td>
                <td className="border border-slate-300 px-2.5 py-1 text-center text-slate-400">—</td>
                <td className="border border-slate-300" colSpan={canEdit ? 3 : 2} />
              </tr>
              <tr className="bg-slate-100 font-bold">
                <td className="border border-slate-400" />
                <td className="border border-slate-400 px-2.5 py-1.5 text-center">Total Dry Recovered</td>
                <td className="border border-slate-400 px-2.5 py-1.5 text-right font-mono">{live.recovered.toFixed(1)} g</td>
                <td className="border border-slate-400 px-2.5 py-1.5 text-center" colSpan={canEdit ? 7 : 6}>
                  Sieve Retained: {live.totalPctRetained.toFixed(2)}% · Dry Mass Balance Loss:{' '}
                  <span className={live.lossPct > 1 ? 'text-amber-700' : 'text-emerald-700'}>
                    {live.lossPct.toFixed(2)}%
                  </span>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      {/* KPI Summary Cards */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        <div className="card p-3">
          <div className="text-[11px] font-semibold uppercase text-slate-500">Fineness Modulus</div>
          <div className="mt-1 font-mono text-lg font-bold text-slate-900">
            {live.fm != null ? live.fm.toFixed(2) : '—'}
          </div>
          <div className="text-[11px] text-slate-500">4.75 – 0.15 mm</div>
        </div>
        <div className="card p-3">
          <div className="text-[11px] font-semibold uppercase text-slate-500">% Passing 0.075 mm</div>
          <div className="mt-1 font-mono text-lg font-bold text-slate-900">
            {live.pct75 != null ? `${live.pct75.toFixed(2)}%` : '—'}
          </div>
          <div className="text-[11px] text-slate-500">Fines fraction</div>
        </div>
        <div className="card p-3">
          <div className="text-[11px] font-semibold uppercase text-slate-500">Wash Loss (M₃ − M₂)</div>
          <div className="mt-1 font-mono text-lg font-bold text-slate-900">
            {live.washLossG != null ? `${live.washLossG.toFixed(1)} g` : '—'}
          </div>
          <div className="text-[11px] text-slate-500">
            {live.washLossPct != null ? `${live.washLossPct.toFixed(2)}% of M₃` : 'Dry sieving'}
          </div>
        </div>
        <div className="card p-3">
          <div className="text-[11px] font-semibold uppercase text-slate-500">Dry Sieve Balance</div>
          <div className={`mt-1 font-mono text-lg font-bold ${live.lossPct > 1 ? 'text-amber-700' : 'text-emerald-700'}`}>
            {live.lossPct.toFixed(2)}%
          </div>
          <div className="text-[11px] text-slate-500">Limit ≤ 1.0%</div>
        </div>
        <div className="card p-3">
          <div className="text-[11px] font-semibold uppercase text-slate-500">BS 882 Spec Status</div>
          <div className="mt-1">
            {live.specCompliant === true ? (
              <StatusBadge tone="green">COMPLIANT</StatusBadge>
            ) : live.specCompliant === false ? (
              <StatusBadge tone="red">OUT OF SPEC</StatusBadge>
            ) : (
              <StatusBadge tone="slate">NO LIMITS SET</StatusBadge>
            )}
          </div>
          <div className="mt-1 text-[11px] text-slate-500 truncate">{specTitle || 'Custom / Unset'}</div>
        </div>
        <div className="card p-3">
          <div className="text-[11px] font-semibold uppercase text-slate-500">D₁₀ / D₃₀ / D₆₀</div>
          <div className="mt-1 font-mono text-xs font-bold text-slate-900">
            {result ? `${result.d10Mm ?? '—'} / ${result.d30Mm ?? '—'} / ${result.d60Mm ?? '—'}` : 'Calculate to view'}
          </div>
          <div className="text-[11px] text-slate-500">
            {result ? `Cu ${result.cu ?? '—'} · Cc ${result.cc ?? '—'}` : 'mm (log interp.)'}
          </div>
        </div>
      </div>

      {/* Gradation Curve */}
      {live.curve.length >= 2 && (
        <div className="card p-4">
          <div className="mb-2 flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wide text-slate-700">
              Particle Size Distribution Curve (Log Sieve Scale)
            </span>
            {specTitle && <span className="text-xs text-slate-500">{specTitle}</span>}
          </div>
          <div className="h-64 rounded border border-slate-200 p-3">
            <ResponsiveContainer>
              <LineChart data={live.curve} margin={{ top: 10, right: 20, bottom: 20, left: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis
                  dataKey="sieveSizeMm"
                  type="number"
                  scale="log"
                  domain={['dataMin', 'dataMax']}
                  tick={{ fontSize: 11 }}
                  label={{ value: 'Sieve Size (mm)', position: 'insideBottom', offset: -10, fontSize: 11 }}
                />
                <YAxis
                  domain={[0, 100]}
                  tick={{ fontSize: 11 }}
                  label={{ value: 'Percentage Passing (%)', angle: -90, position: 'insideLeft', fontSize: 11 }}
                />
                <Tooltip />
                <Legend />
                <Line type="monotone" dataKey="pctPassing" name="% Passing" stroke="#2f6fd6" strokeWidth={2.5} dot={{ r: 3 }} />
                {live.hasLimits && (
                  <Line
                    type="monotone"
                    dataKey="lowerLimitPct"
                    name="Lower Limit"
                    stroke="#059669"
                    strokeWidth={1.5}
                    strokeDasharray="4 4"
                    dot={{ r: 2 }}
                    connectNulls
                  />
                )}
                {live.hasLimits && (
                  <Line
                    type="monotone"
                    dataKey="upperLimitPct"
                    name="Upper Limit"
                    stroke="#d97706"
                    strokeWidth={1.5}
                    strokeDasharray="4 4"
                    dot={{ r: 2 }}
                    connectNulls
                  />
                )}
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}

      {/* Controlled Sign-off Footer */}
      <div className="card grid grid-cols-1 gap-3 p-4 sm:grid-cols-3">
        <Field label="Prepared by">
          <input
            className="input"
            disabled={!canEdit}
            placeholder="Technician / Engineer"
            value={preparedBy}
            onChange={(e) => setPreparedBy(e.target.value)}
          />
        </Field>
        <Field label="Checked by">
          <input
            className="input"
            disabled={!canEdit}
            placeholder="Senior Technician / QC"
            value={checkedBy}
            onChange={(e) => setCheckedBy(e.target.value)}
          />
        </Field>
        <Field label="Approved by">
          <input
            className="input"
            disabled={!canEdit}
            placeholder={AGG_FA_SIEVE_DOC_META.approvedBy}
            value={approvedBy}
            onChange={(e) => setApprovedBy(e.target.value)}
          />
        </Field>
      </div>
    </div>
  )
}
