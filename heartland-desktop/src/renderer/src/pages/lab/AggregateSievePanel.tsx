import { useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { Plus, RotateCcw, Trash2 } from 'lucide-react'
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import type { AggregateSieveRawInput, AggregateSieveResult, SieveRowInput } from '@shared/lab'
import { StatusBadge } from '../../components/ui'

export const FA_DEFAULT_SIEVES = [4.75, 2.36, 1.18, 0.6, 0.3, 0.15, 0.075]
export const CA_DEFAULT_SIEVES = [75, 63, 50, 37.5, 25, 19, 12.5, 9.5, 4.75, 2.36, 1.18, 0.6, 0.3, 0.15, 0.075]
const FM_SIEVES = [4.75, 2.36, 1.18, 0.6, 0.3, 0.15]

export function defaultAggregateSieveInput(kind: 'FINE' | 'COARSE'): AggregateSieveRawInput {
  const stack = kind === 'FINE' ? FA_DEFAULT_SIEVES : CA_DEFAULT_SIEVES
  return {
    sampleDescription: '',
    totalDryMassG: kind === 'FINE' ? 500 : 5000,
    panMassG: 0,
    washingUsed: false,
    sieves: stack.map((sieveSizeMm) => ({ sieveSizeMm, massRetainedG: 0 }))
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
  const [totalDryMassG, setTotalDryMassG] = useState(init.totalDryMassG)
  const [panMassG, setPanMassG] = useState(init.panMassG)
  const [washingUsed, setWashingUsed] = useState(init.washingUsed)
  const [sieves, setSieves] = useState<SieveRowInput[]>(init.sieves)

  const updateRow = (idx: number, patch: Partial<SieveRowInput>) =>
    setSieves((p) => p.map((r, i) => (i === idx ? { ...r, ...patch } : r)))

  const loadPreset = () => {
    const stack = kind === 'FINE' ? FA_DEFAULT_SIEVES : CA_DEFAULT_SIEVES
    const existing = new Map(sieves.map((r) => [r.sieveSizeMm, r.massRetainedG]))
    setSieves(stack.map((sz) => ({ sieveSizeMm: sz, massRetainedG: existing.get(sz) ?? 0 })))
  }

  const live = useMemo(() => {
    const safeTotal = totalDryMassG > 0 ? totalDryMassG : 0
    const indexed = sieves.map((s, idx) => ({ idx, size: s.sieveSizeMm, mass: Math.max(0, s.massRetainedG) }))
    const sorted = [...indexed].sort((a, b) => b.size - a.size)
    let cum = 0
    const byIdx = new Map<number, { cumMass: number; pctRet: number; cumPctRet: number; pctPass: number }>()
    for (const r of sorted) {
      cum += r.mass
      const pctRet = safeTotal > 0 ? (r.mass / safeTotal) * 100 : 0
      const cumPctRet = safeTotal > 0 ? (cum / safeTotal) * 100 : 0
      const pctPass = Math.max(0, Math.min(100, 100 - cumPctRet))
      byIdx.set(r.idx, { cumMass: cum, pctRet, cumPctRet, pctPass })
    }
    const retainedSum = indexed.reduce((a, b) => a + b.mass, 0)
    const recovered = retainedSum + Math.max(0, panMassG)
    const lossPct = safeTotal > 0 ? (Math.abs(safeTotal - recovered) / safeTotal) * 100 : 0
    const totalPctRetained = safeTotal > 0 ? (retainedSum / safeTotal) * 100 : 0
    const row75 = sorted.find((r) => Math.abs(r.size - 0.075) < 1e-6)
    const pct75 = row75 ? (byIdx.get(row75.idx)?.pctPass ?? null) : null
    let fm: number | null = null
    if (kind === 'FINE' && safeTotal > 0) {
      const matched = FM_SIEVES.map((sz) => sorted.find((r) => Math.abs(r.size - sz) < 1e-6)).filter(Boolean)
      if (matched.length >= 4) {
        fm = matched.reduce((a, r) => a + (byIdx.get(r!.idx)?.cumPctRet ?? 0), 0) / 100
      }
    }
    const curve = [...sorted]
      .reverse()
      .filter((r) => r.size > 0)
      .map((r) => ({ sieveSizeMm: r.size, pctPassing: Number((byIdx.get(r.idx)?.pctPass ?? 0).toFixed(2)) }))
    return { byIdx, recovered, lossPct, totalPctRetained, pct75, fm, curve }
  }, [totalDryMassG, panMassG, sieves, kind])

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

  return (
    <div ref={gridRef} className="space-y-4">
      <div className="card space-y-4 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="flex items-center gap-2">
              <h3 className="text-sm font-bold tracking-wide text-slate-900">
                {kind === 'FINE' ? 'FINE AGGREGATE' : 'COARSE AGGREGATE'} — PARTICLE SIZE DISTRIBUTION
              </h3>
              <StatusBadge tone={result ? 'green' : 'blue'}>{result ? 'Calculated result stored' : 'Live worksheet'}</StatusBadge>
            </div>
            <p className="text-xs text-slate-500">Configurable sieve stack with live gradation, mass recovery check, and PSD curve.</p>
          </div>
          {canEdit && (
            <div className="flex flex-wrap gap-2">
              <button className="btn-secondary btn-sm" onClick={loadPreset}>
                <RotateCcw className="h-3.5 w-3.5" /> Standard {kind === 'FINE' ? 'FA' : 'CA'} stack
              </button>
              <button className="btn-secondary btn-sm" onClick={() => setSieves((p) => [...p, { sieveSizeMm: 0.15, massRetainedG: 0 }])}>
                <Plus className="h-3.5 w-3.5" /> Add sieve
              </button>
              <button
                className="btn-primary btn-sm"
                disabled={busy}
                onClick={() => void onSave({ sampleDescription, totalDryMassG, panMassG, washingUsed, sieves })}
              >
                Save raw measurements
              </button>
            </div>
          )}
        </div>

        <table className="w-full border-collapse border border-slate-400 text-xs">
          <tbody>
            <tr>
              <td className="w-48 border border-slate-300 bg-slate-100 px-2.5 py-1.5 font-semibold">Sample description</td>
              <td className={`border border-slate-300 p-0 ${canEdit ? 'bg-sky-50/40' : 'bg-white'}`} colSpan={3}>
                <input
                  className="h-7 w-full bg-transparent px-2 text-xs text-slate-900 outline-none focus:bg-white focus:ring-2 focus:ring-inset focus:ring-brand-600"
                  disabled={!canEdit}
                  placeholder="Optional aggregate description / source"
                  value={sampleDescription}
                  onChange={(e) => setSampleDescription(e.target.value)}
                />
              </td>
            </tr>
            <tr>
              <td className="border border-slate-300 bg-slate-100 px-2.5 py-1.5 font-semibold">Initial dry sample mass (g)</td>
              <td className={`w-40 border border-slate-300 p-0 ${canEdit ? 'bg-sky-50/40' : 'bg-white'}`}>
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
              <td className="w-48 border border-slate-300 bg-slate-100 px-2.5 py-1.5 font-semibold">Pan mass (g)</td>
              <td className={`w-40 border border-slate-300 p-0 ${canEdit ? 'bg-sky-50/40' : 'bg-white'}`}>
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
            </tr>
          </tbody>
        </table>

        <label className="flex items-center gap-2 text-xs font-medium text-slate-700">
          <input type="checkbox" disabled={!canEdit} checked={washingUsed} onChange={(e) => setWashingUsed(e.target.checked)} />
          Sample washed prior to dry sieving
        </label>

        <table className="w-full border-collapse border border-slate-400 text-xs">
          <thead>
            <tr className="bg-slate-100 text-center font-semibold text-slate-800">
              <th className="w-8 border border-slate-400 px-1 py-1.5">#</th>
              <th className="border border-slate-400 px-2 py-1.5">Sieve Size (mm)</th>
              <th className="border border-slate-400 px-2 py-1.5">Mass Retained (g)</th>
              <th className="border border-slate-400 px-2 py-1.5">% Retained</th>
              <th className="border border-slate-400 px-2 py-1.5">Cum. Retained (g)</th>
              <th className="border border-slate-400 px-2 py-1.5">Cum. % Retained</th>
              <th className="border border-slate-400 px-2 py-1.5">% Passing</th>
              {canEdit && <th className="w-8 border border-slate-400 px-1" />}
            </tr>
          </thead>
          <tbody>
            {sieves.map((s, idx) => {
              const row = live.byIdx.get(idx)
              return (
                <tr key={idx}>
                  <td className="border border-slate-300 bg-slate-50 px-1 text-center font-mono text-[11px] text-slate-400">{idx + 1}</td>
                  <td className={`border border-slate-300 p-0 ${canEdit ? 'bg-sky-50/40' : 'bg-white'}`}>
                    <input
                      className={`${numCls} font-semibold`}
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
                  <td className="border border-slate-300 bg-white px-2.5 py-1 text-right font-mono">{(row?.pctRet ?? 0).toFixed(2)}</td>
                  <td className="border border-slate-300 bg-white px-2.5 py-1 text-right font-mono">{(row?.cumMass ?? 0).toFixed(1)}</td>
                  <td className="border border-slate-300 bg-white px-2.5 py-1 text-right font-mono">{(row?.cumPctRet ?? 0).toFixed(2)}</td>
                  <td className="border border-slate-300 bg-white px-2.5 py-1 text-right font-mono font-semibold">{(row?.pctPass ?? 100).toFixed(2)}</td>
                  {canEdit && (
                    <td className="border border-slate-300 text-center">
                      {sieves.length > 1 && (
                        <button className="text-slate-400 hover:text-red-600" onClick={() => setSieves((p) => p.filter((_, i) => i !== idx))}>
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
              <td className="border border-slate-300 px-2.5 py-1 text-right font-mono">{panMassG.toFixed(1)}</td>
              <td className="border border-slate-300 px-2.5 py-1 text-right font-mono">
                {totalDryMassG > 0 ? ((panMassG / totalDryMassG) * 100).toFixed(2) : '0.00'}
              </td>
              <td className="border border-slate-300 px-2.5 py-1 text-right font-mono">{live.recovered.toFixed(1)}</td>
              <td className="border border-slate-300" colSpan={canEdit ? 3 : 2} />
            </tr>
            <tr className="bg-slate-100 font-bold">
              <td className="border border-slate-400" />
              <td className="border border-slate-400 px-2.5 py-1.5 text-center">Total Recovered</td>
              <td className="border border-slate-400 px-2.5 py-1.5 text-right font-mono">{live.recovered.toFixed(1)} g</td>
              <td className="border border-slate-400 px-2.5 py-1.5 text-center" colSpan={canEdit ? 5 : 4}>
                Total Sieve Retained: {live.totalPctRetained.toFixed(2)}% · Mass Loss: {live.lossPct.toFixed(2)}%
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      {live.curve.length >= 2 && (
        <div className="card p-4">
          <div className="mb-2 text-xs font-bold uppercase text-slate-700">Particle-Size Distribution Curve</div>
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
                  label={{ value: 'Particle Diameter (mm, log scale)', position: 'insideBottom', offset: -10, fontSize: 11 }}
                />
                <YAxis domain={[0, 100]} tick={{ fontSize: 11 }} label={{ value: '% Passing', angle: -90, position: 'insideLeft', fontSize: 11 }} />
                <Tooltip />
                <Line type="monotone" dataKey="pctPassing" name="% Passing" stroke="#2f6fd6" strokeWidth={2} dot={{ r: 3 }} />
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
              {kind === 'FINE' && (
                <td className="border border-slate-300 px-2 py-2">{live.fm != null ? live.fm.toFixed(2) : '—'}</td>
              )}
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
