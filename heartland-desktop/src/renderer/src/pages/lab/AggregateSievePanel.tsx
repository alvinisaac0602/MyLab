import { useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { Plus, RotateCcw, Trash2 } from 'lucide-react'
import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import type { AggregateSieveRawInput, AggregateSieveResult, AggregateSieveRowInput } from '@shared/lab'
import { numOrNull, toStr } from '../../hooks'
import { StatusBadge } from '../../components/ui'

export const FA_DEFAULT_SIEVES = [4.75, 2.36, 1.18, 0.6, 0.3, 0.15, 0.075]
export const CA_DEFAULT_SIEVES = [50.0, 37.5, 20.0, 14.0, 10.0, 4.75, 2.36, 0.075]
export const CA_HLE_DEFAULT_SIEVES = CA_DEFAULT_SIEVES
const FM_SIEVES = [4.75, 2.36, 1.18, 0.6, 0.3, 0.15]

const BS882_10_20_LIMITS: Record<number, [number, number]> = {
  50: [100, 100],
  37.5: [100, 100],
  20: [85, 100],
  14: [0, 70],
  10: [0, 25],
  4.75: [0, 5]
}

export function defaultAggregateSieveInput(kind: 'FINE' | 'COARSE'): AggregateSieveRawInput {
  const stack = kind === 'FINE' ? FA_DEFAULT_SIEVES : CA_DEFAULT_SIEVES
  return {
    sampleDescription: kind === 'COARSE' ? 'C/Agg 10-20mm' : '',
    source: '',
    specTitle: kind === 'COARSE' ? 'BS 882 : 1992 : TABLE 3' : '',
    totalDryMassG: kind === 'FINE' ? 500 : 2900,
    dryMassAfterWashingG: null,
    panMassG: 0,
    washingUsed: false,
    sieves: stack.map((sieveSizeMm) => {
      const lim = kind === 'COARSE' ? BS882_10_20_LIMITS[sieveSizeMm] : undefined
      return {
        sieveSizeMm,
        massRetainedG: 0,
        lowerLimitPct: lim ? lim[0] : null,
        upperLimitPct: lim ? lim[1] : null
      }
    })
  }
}

export function AggregateSievePanel({
  kind,
  initialInput,
  result,
  canEdit,
  busy,
  onSave
}: {
  kind: 'FINE' | 'COARSE'
  initialInput: AggregateSieveRawInput | null
  result: AggregateSieveResult | null
  canEdit: boolean
  busy: boolean
  onSave: (input: AggregateSieveRawInput) => Promise<void>
}) {
  const gridRef = useRef<HTMLDivElement>(null)
  const init = initialInput ?? defaultAggregateSieveInput(kind)
  const [sampleDescription, setSampleDescription] = useState(init.sampleDescription)
  const [source, setSource] = useState(init.source ?? '')
  const [specTitle, setSpecTitle] = useState(init.specTitle ?? '')
  const [totalDryMassG, setTotalDryMassG] = useState(init.totalDryMassG)
  const [dryMassAfterWashingG, setDryMassAfterWashingG] = useState<number | null>(init.dryMassAfterWashingG ?? null)
  const [panMassG, setPanMassG] = useState(init.panMassG)
  const [washingUsed, setWashingUsed] = useState(init.washingUsed)
  const [sieves, setSieves] = useState<AggregateSieveRowInput[]>(init.sieves)

  const updateRow = (idx: number, patch: Partial<AggregateSieveRowInput>) =>
    setSieves((p) => p.map((r, i) => (i === idx ? { ...r, ...patch } : r)))

  const loadPreset = (stack: number[], withBs882Limits: boolean) => {
    const existing = new Map(sieves.map((r) => [r.sieveSizeMm, r]))
    setSieves(
      stack.map((sz) => {
        const prev = existing.get(sz)
        const lim = withBs882Limits ? BS882_10_20_LIMITS[sz] : undefined
        return {
          sieveSizeMm: sz,
          massRetainedG: prev?.massRetainedG ?? 0,
          lowerLimitPct: lim ? lim[0] : (prev?.lowerLimitPct ?? null),
          upperLimitPct: lim ? lim[1] : (prev?.upperLimitPct ?? null)
        }
      })
    )
    if (withBs882Limits && !specTitle.trim()) {
      setSpecTitle('BS 882 : 1992 : TABLE 3')
    }
  }

  const live = useMemo(() => {
    const safeTotal = totalDryMassG > 0 ? totalDryMassG : 0
    const indexed = sieves.map((s, idx) => ({
      idx,
      size: s.sieveSizeMm,
      mass: Math.max(0, s.massRetainedG),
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
      const pctRet = safeTotal > 0 ? (r.mass / safeTotal) * 100 : 0
      const cumPctRet = safeTotal > 0 ? (cum / safeTotal) * 100 : 0
      const pctPass = Math.max(0, Math.min(100, 100 - cumPctRet))
      const withinSpec =
        r.lower != null || r.upper != null
          ? (r.lower == null || Number(pctPass.toFixed(1)) >= r.lower) &&
            (r.upper == null || Number(pctPass.toFixed(1)) <= r.upper)
          : null
      byIdx.set(r.idx, { cumMass: cum, pctRet, cumPctRet, pctPass, withinSpec })
    }
    const retainedSum = indexed.reduce((a, b) => a + b.mass, 0)
    const recovered = retainedSum + Math.max(0, panMassG)
    const panCumPctRetained = safeTotal > 0 ? (recovered / safeTotal) * 100 : 0
    const lossPct = safeTotal > 0 ? (Math.abs(safeTotal - recovered) / safeTotal) * 100 : 0
    const totalPctRetained = safeTotal > 0 ? (retainedSum / safeTotal) * 100 : 0
    const washLossG = dryMassAfterWashingG != null ? totalDryMassG - dryMassAfterWashingG : null
    const row75 = sorted.find((r) => Math.abs(r.size - 0.075) < 1e-6)
    const pct75 = row75 ? (byIdx.get(row75.idx)?.pctPass ?? null) : null
    let fm: number | null = null
    if (kind === 'FINE' && safeTotal > 0) {
      const matched = FM_SIEVES.map((sz) => sorted.find((r) => Math.abs(r.size - sz) < 1e-6)).filter(Boolean)
      if (matched.length >= 4) {
        fm = matched.reduce((a, r) => a + (byIdx.get(r!.idx)?.cumPctRet ?? 0), 0) / 100
      }
    } else if (kind === 'COARSE' && safeTotal > 0 && sorted.length > 0) {
      fm = sorted.reduce((a, r) => a + (byIdx.get(r.idx)?.cumPctRet ?? 0), 0) / 1000
    }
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
    return { byIdx, recovered, panCumPctRetained, lossPct, totalPctRetained, washLossG, pct75, fm, curve, hasLimits }
  }, [totalDryMassG, dryMassAfterWashingG, panMassG, sieves, kind])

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

  const numCls =
    'w-full h-7 bg-transparent px-2 text-right font-mono text-xs text-slate-900 outline-none focus:bg-white focus:ring-2 focus:ring-inset focus:ring-brand-600 disabled:text-slate-600'
  const ctrCls =
    'w-full h-7 bg-transparent px-2 text-center font-mono text-xs text-slate-900 outline-none focus:bg-white focus:ring-2 focus:ring-inset focus:ring-brand-600 disabled:text-slate-600'

  return (
    <div ref={gridRef} className="space-y-4">
      <div className="card space-y-4 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="flex items-center gap-2">
              <h3 className="text-sm font-bold tracking-wide text-slate-900">
                {kind === 'FINE'
                  ? 'FINE AGGREGATE — PARTICLE SIZE DISTRIBUTION'
                  : 'SIEVE ANALYSIS OF COARSE AGGREGATES — REF : BS EN 933-1:2012 (HLE/TF/CA/1)'}
              </h3>
              <StatusBadge tone={result ? 'green' : 'blue'}>{result ? 'Calculated result stored' : 'Live worksheet'}</StatusBadge>
            </div>
            <p className="text-xs text-slate-500">
              Excel-style worksheet with M₁/M₂ washing check, configurable specification limits, and logarithmic gradation curve.
            </p>
          </div>
          {canEdit && (
            <div className="flex flex-wrap gap-2">
              {kind === 'COARSE' ? (
                <button type="button" className="btn-secondary btn-sm" onClick={() => loadPreset(CA_DEFAULT_SIEVES, true)}>
                  <RotateCcw className="h-3.5 w-3.5" /> Reset 50 mm – Pan (HLE/TF/CA/1)
                </button>
              ) : (
                <button type="button" className="btn-secondary btn-sm" onClick={() => loadPreset(FA_DEFAULT_SIEVES, false)}>
                  <RotateCcw className="h-3.5 w-3.5" /> Standard FA stack
                </button>
              )}
              <button
                type="button"
                className="btn-secondary btn-sm"
                onClick={() =>
                  setSieves((p) => [...p, { sieveSizeMm: 0.15, massRetainedG: 0, lowerLimitPct: null, upperLimitPct: null }])
                }
              >
                <Plus className="h-3.5 w-3.5" /> Add sieve
              </button>
              <button
                type="button"
                className="btn-primary btn-sm"
                disabled={busy}
                onClick={() =>
                  void onSave({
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
              >
                Save raw measurements
              </button>
            </div>
          )}
        </div>

        <table className="w-full border-collapse border border-slate-400 text-xs">
          <tbody>
            <tr>
              <td className="w-48 border border-slate-300 bg-slate-100 px-2.5 py-1.5 font-semibold">Source</td>
              <td className={`border border-slate-300 p-0 ${canEdit ? 'bg-sky-50/40' : 'bg-white'}`}>
                <input
                  className="h-7 w-full bg-transparent px-2 text-xs text-slate-900 outline-none focus:bg-white focus:ring-2 focus:ring-inset focus:ring-brand-600"
                  disabled={!canEdit}
                  placeholder="Quarry / supplier / N/A"
                  value={source}
                  onChange={(e) => setSource(e.target.value)}
                />
              </td>
              <td className="w-48 border border-slate-300 bg-slate-100 px-2.5 py-1.5 font-semibold">Description</td>
              <td className={`border border-slate-300 p-0 ${canEdit ? 'bg-sky-50/40' : 'bg-white'}`}>
                <input
                  className="h-7 w-full bg-transparent px-2 text-xs text-slate-900 outline-none focus:bg-white focus:ring-2 focus:ring-inset focus:ring-brand-600"
                  disabled={!canEdit}
                  placeholder="e.g. C/Agg 10-20mm"
                  value={sampleDescription}
                  onChange={(e) => setSampleDescription(e.target.value)}
                />
              </td>
            </tr>
            <tr>
              <td className="border border-slate-300 bg-slate-100 px-2.5 py-1.5 font-semibold">
                Initial dry weight before washing, M₁ (g)
              </td>
              <td className={`border border-slate-300 p-0 ${canEdit ? 'bg-sky-50/40' : 'bg-white'}`}>
                <input
                  className={numCls}
                  type="number"
                  step="any"
                  min="0"
                  disabled={!canEdit}
                  value={totalDryMassG}
                  onChange={(e) => setTotalDryMassG(Number(e.target.value))}
                />
              </td>
              <td className="border border-slate-300 bg-slate-100 px-2.5 py-1.5 font-semibold">Dry mass after washing, M₂ (g)</td>
              <td className={`border border-slate-300 p-0 ${canEdit ? 'bg-sky-50/40' : 'bg-white'}`}>
                <input
                  className={numCls}
                  type="number"
                  step="any"
                  min="0"
                  placeholder="Optional"
                  disabled={!canEdit}
                  value={toStr(dryMassAfterWashingG)}
                  onChange={(e) => {
                    const next = numOrNull(e.target.value)
                    setDryMassAfterWashingG(next)
                    if (next != null && next < totalDryMassG) setWashingUsed(true)
                  }}
                />
              </td>
            </tr>
            <tr>
              <td className="border border-slate-300 bg-slate-100 px-2.5 py-1.5 font-semibold">Wash (M₁ − M₂) (g)</td>
              <td className="border border-slate-300 bg-amber-50/50 px-2.5 py-1.5 text-right font-mono font-semibold text-slate-800">
                {live.washLossG != null ? live.washLossG.toFixed(1) : '—'}
              </td>
              <td className="border border-slate-300 bg-slate-100 px-2.5 py-1.5 font-semibold">Specification reference</td>
              <td className={`border border-slate-300 p-0 ${canEdit ? 'bg-sky-50/40' : 'bg-white'}`}>
                <input
                  className="h-7 w-full bg-transparent px-2 text-xs text-slate-900 outline-none focus:bg-white focus:ring-2 focus:ring-inset focus:ring-brand-600"
                  disabled={!canEdit}
                  placeholder="e.g. BS 882 : 1992 : TABLE 3"
                  value={specTitle}
                  onChange={(e) => setSpecTitle(e.target.value)}
                />
              </td>
            </tr>
          </tbody>
        </table>

        <label className="flex items-center gap-2 text-xs font-medium text-slate-700">
          <input type="checkbox" disabled={!canEdit} checked={washingUsed} onChange={(e) => setWashingUsed(e.target.checked)} />
          Sample washed prior to dry sieving
        </label>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[820px] border-collapse border border-slate-400 text-xs">
            <thead>
              <tr className="bg-slate-100 text-center font-semibold text-slate-800">
                <th rowSpan={2} className="w-8 border border-slate-400 px-1 py-1.5">
                  #
                </th>
                <th rowSpan={2} className="border border-slate-400 px-2 py-1.5">
                  sieve size (mm)
                </th>
                <th rowSpan={2} className="border border-slate-400 px-2 py-1.5">
                  Mass Retained (g)
                </th>
                <th rowSpan={2} className="border border-slate-400 px-2 py-1.5">
                  Cumulative Mass Retained (g)
                </th>
                <th rowSpan={2} className="border border-slate-400 px-2 py-1.5">
                  Cumulative %ge retained (%)
                </th>
                <th rowSpan={2} className="border border-slate-400 px-2 py-1.5">
                  %ge passing (%)
                </th>
                <th colSpan={2} className="border border-slate-400 px-2 py-1">
                  Specification Limits {specTitle ? `— ${specTitle}` : ''}
                </th>
                {canEdit && <th rowSpan={2} className="w-8 border border-slate-400 px-1" />}
              </tr>
              <tr className="bg-slate-100 text-center text-[11px] font-semibold text-slate-700">
                <th className="w-24 border border-slate-400 px-2 py-1">Lower limit</th>
                <th className="w-24 border border-slate-400 px-2 py-1">Upper limit</th>
              </tr>
            </thead>
            <tbody>
              {sieves.map((s, idx) => {
                const row = live.byIdx.get(idx)
                const passColor =
                  row?.withinSpec === false
                    ? 'bg-red-50 text-red-700'
                    : row?.withinSpec === true
                      ? 'bg-emerald-50/50 text-emerald-800'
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
                <td className="border border-slate-300 px-2.5 py-1 text-right font-mono">{live.panCumPctRetained.toFixed(1)}</td>
                <td className="border border-slate-300 px-2.5 py-1 text-center text-slate-400">—</td>
                <td className="border border-slate-300" colSpan={canEdit ? 3 : 2} />
              </tr>
              <tr className="bg-slate-100 font-bold">
                <td className="border border-slate-400" />
                <td className="border border-slate-400 px-2.5 py-1.5 text-center">Total Recovered</td>
                <td className="border border-slate-400 px-2.5 py-1.5 text-right font-mono">{live.recovered.toFixed(1)} g</td>
                <td className="border border-slate-400 px-2.5 py-1.5 text-center" colSpan={canEdit ? 6 : 5}>
                  Total Sieve Retained: {live.totalPctRetained.toFixed(2)}% · Mass Loss: {live.lossPct.toFixed(2)}%
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        {kind === 'COARSE' && (
          <div className="flex items-center justify-between rounded border border-slate-300 bg-slate-50 px-3 py-1.5 text-xs">
            <span className="font-semibold text-slate-700">Fines Modulus</span>
            <span className="font-mono font-bold text-slate-900">{live.fm != null ? live.fm.toFixed(3) : '—'}</span>
          </div>
        )}
      </div>

      {live.curve.length >= 2 && (
        <div className="card p-4">
          <div className="mb-2 text-xs font-bold uppercase text-slate-700">Gradation Curve</div>
          <div className="h-64 rounded border border-slate-300 p-3">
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
                <Line type="monotone" dataKey="pctPassing" name="% Passing" stroke="#2f6fd6" strokeWidth={2} dot={{ r: 3 }} />
                {live.hasLimits && (
                  <Line
                    type="monotone"
                    dataKey="lowerLimitPct"
                    name="Lower limit"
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
                    name="Upper limit"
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

      <div className="card overflow-hidden p-4">
        <table className="w-full border-collapse border border-slate-400 text-xs">
          <thead>
            <tr className="bg-slate-100 text-center font-semibold">
              <th className="border border-slate-400 px-2 py-1.5">Total % Retained</th>
              <th className="border border-slate-400 px-2 py-1.5">% Passing 75 µm</th>
              {kind === 'FINE' && <th className="border border-slate-400 px-2 py-1.5">Fineness Modulus</th>}
              <th className="border border-slate-400 px-2 py-1.5">Mass Discrepancy (%)</th>
              <th className="border border-slate-400 px-2 py-1.5">Saved D10 / D30 / D60</th>
            </tr>
          </thead>
          <tbody>
            <tr className="bg-white text-center font-mono text-sm font-bold">
              <td className="border border-slate-300 px-2 py-2">{live.totalPctRetained.toFixed(2)}%</td>
              <td className="border border-slate-300 px-2 py-2">{live.pct75 != null ? `${live.pct75.toFixed(2)}%` : '—'}</td>
              {kind === 'FINE' && <td className="border border-slate-300 px-2 py-2">{live.fm != null ? live.fm.toFixed(2) : '—'}</td>}
              <td className="border border-slate-300 px-2 py-2">{live.lossPct.toFixed(2)}%</td>
              <td className="border border-slate-300 px-2 py-2 text-xs">
                {result ? `${result.d10Mm ?? '—'} / ${result.d30Mm ?? '—'} / ${result.d60Mm ?? '—'} mm` : '—'}
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  )
}
