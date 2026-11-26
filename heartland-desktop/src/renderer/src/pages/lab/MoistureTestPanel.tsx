import { useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { Plus, Trash2 } from 'lucide-react'
import type { MoistureRawInput, MoistureResult, MoistureTrialInput } from '@shared/lab'
import { StatusBadge } from '../../components/ui'

export const DEFAULT_MOISTURE_INPUT: MoistureRawInput = {
  trials: [
    { containerId: 'Tin 1', containerMassG: 15, wetSoilPlusContainerG: 0, drySoilPlusContainerG: 0 },
    { containerId: 'Tin 2', containerMassG: 15, wetSoilPlusContainerG: 0, drySoilPlusContainerG: 0 }
  ]
}

export function MoistureTestPanel({
  initialInput,
  result,
  canEdit,
  busy,
  onSave
}: {
  initialInput: MoistureRawInput | null
  result: MoistureResult | null
  canEdit: boolean
  busy: boolean
  onSave: (input: MoistureRawInput) => Promise<void>
}) {
  const gridRef = useRef<HTMLDivElement>(null)
  const [trials, setTrials] = useState<MoistureTrialInput[]>(() => initialInput?.trials ?? DEFAULT_MOISTURE_INPUT.trials)

  const update = (idx: number, patch: Partial<MoistureTrialInput>) => {
    setTrials((prev) => prev.map((t, i) => (i === idx ? { ...t, ...patch } : t)))
  }

  const live = useMemo(() => {
    const evals = trials.map((t) => {
      const water = t.wetSoilPlusContainerG - t.drySoilPlusContainerG
      const dry = t.drySoilPlusContainerG - t.containerMassG
      const pct = dry > 0 && water >= 0 ? (water / dry) * 100 : null
      return {
        water: Number.isFinite(water) ? water : null,
        dry: Number.isFinite(dry) ? dry : null,
        pct
      }
    })
    const valid = evals.map((e) => e.pct).filter((p): p is number => p != null)
    const avg = valid.length > 0 ? valid.reduce((a, b) => a + b, 0) / valid.length : null
    return { evals, avg }
  }, [trials])

  const handleCellKey = (e: KeyboardEvent<HTMLInputElement>, col: number, row: number) => {
    if (e.key !== 'Enter' && e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return
    e.preventDefault()
    const nextRow = e.key === 'ArrowUp' ? row - 1 : row + 1
    const target = gridRef.current?.querySelector<HTMLInputElement>(
      `input[data-sheet="mc"][data-col="${col}"][data-row="${nextRow}"]`
    )
    if (target) {
      target.focus()
      target.select()
    }
  }

  const numCls =
    'w-full h-7 bg-transparent px-2 text-right font-mono text-xs text-slate-900 outline-none focus:bg-white focus:ring-2 focus:ring-inset focus:ring-brand-600 disabled:text-slate-600'
  const txtCls =
    'w-full h-7 bg-transparent px-2 text-center font-mono text-xs text-slate-900 outline-none focus:bg-white focus:ring-2 focus:ring-inset focus:ring-brand-600 disabled:text-slate-600'

  return (
    <div ref={gridRef} className="space-y-4">
      <div className="card space-y-4 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="flex items-center gap-2">
              <h3 className="text-sm font-bold tracking-wide text-slate-900">
                DETERMINATION OF NATURAL MOISTURE CONTENT — BS 1377: Part 2:2022
              </h3>
              <StatusBadge tone={result ? 'green' : 'blue'}>
                {result ? 'Calculated result stored' : 'Live worksheet'}
              </StatusBadge>
            </div>
            <p className="text-xs text-slate-500">
              Excel-style worksheet: use Tab / Enter / ↑ ↓ arrows between cells, then click Save raw measurements &amp; Calculate.
            </p>
          </div>
          {canEdit && (
            <div className="flex gap-2">
              <button
                className="btn-secondary btn-sm"
                onClick={() =>
                  setTrials((p) => [
                    ...p,
                    { containerId: `Tin ${p.length + 1}`, containerMassG: 15, wetSoilPlusContainerG: 0, drySoilPlusContainerG: 0 }
                  ])
                }
              >
                <Plus className="h-3.5 w-3.5" /> Add test column
              </button>
              <button className="btn-primary btn-sm" disabled={busy} onClick={() => void onSave({ trials })}>
                Save raw measurements
              </button>
            </div>
          )}
        </div>

        <div className="overflow-x-auto">
          <table className="w-full border-collapse border border-slate-400 text-xs">
            <thead>
              <tr className="bg-slate-100 text-center font-bold text-slate-900">
                <th className="w-64 border border-slate-400 px-2.5 py-1.5 text-left">TEST No.</th>
                <th className="w-16 border border-slate-400 px-2 py-1.5">UNITS</th>
                {trials.map((_, idx) => (
                  <th key={idx} className="border border-slate-400 px-2 py-1.5 font-mono">
                    <div className="flex items-center justify-center gap-2">
                      <span>{idx + 1}</span>
                      {canEdit && trials.length > 1 && (
                        <button
                          className="text-slate-400 hover:text-red-600"
                          title="Remove column"
                          onClick={() => setTrials((p) => p.filter((_, i) => i !== idx))}
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      )}
                    </div>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              <tr>
                <td className="border border-slate-300 bg-slate-100 px-2.5 py-1 font-semibold">CONTAINER NO.</td>
                <td className="border border-slate-300 bg-slate-50 px-2 py-1 text-center text-slate-500">—</td>
                {trials.map((t, idx) => (
                  <td key={idx} className={`border border-slate-300 p-0 ${canEdit ? 'bg-sky-50/40' : 'bg-white'}`}>
                    <input
                      className={txtCls}
                      disabled={!canEdit}
                      data-sheet="mc"
                      data-col={idx}
                      data-row={0}
                      onKeyDown={(e) => handleCellKey(e, idx, 0)}
                      value={t.containerId}
                      onChange={(e) => update(idx, { containerId: e.target.value })}
                    />
                  </td>
                ))}
              </tr>
              <tr>
                <td className="border border-slate-300 bg-slate-100 px-2.5 py-1 font-semibold">WEIGHT OF WET SOIL+CONTAINER</td>
                <td className="border border-slate-300 bg-slate-50 px-2 py-1 text-center font-semibold">(g)</td>
                {trials.map((t, idx) => (
                  <td key={idx} className={`border border-slate-300 p-0 ${canEdit ? 'bg-sky-50/40' : 'bg-white'}`}>
                    <input
                      className={numCls}
                      type="number"
                      step="any"
                      min="0"
                      disabled={!canEdit}
                      data-sheet="mc"
                      data-col={idx}
                      data-row={1}
                      onKeyDown={(e) => handleCellKey(e, idx, 1)}
                      value={t.wetSoilPlusContainerG}
                      onChange={(e) => update(idx, { wetSoilPlusContainerG: Number(e.target.value) })}
                    />
                  </td>
                ))}
              </tr>
              <tr>
                <td className="border border-slate-300 bg-slate-100 px-2.5 py-1 font-semibold">WEIGHT OF DRY SOIL+CONTAINER</td>
                <td className="border border-slate-300 bg-slate-50 px-2 py-1 text-center font-semibold">(g)</td>
                {trials.map((t, idx) => (
                  <td key={idx} className={`border border-slate-300 p-0 ${canEdit ? 'bg-sky-50/40' : 'bg-white'}`}>
                    <input
                      className={numCls}
                      type="number"
                      step="any"
                      min="0"
                      disabled={!canEdit}
                      data-sheet="mc"
                      data-col={idx}
                      data-row={2}
                      onKeyDown={(e) => handleCellKey(e, idx, 2)}
                      value={t.drySoilPlusContainerG}
                      onChange={(e) => update(idx, { drySoilPlusContainerG: Number(e.target.value) })}
                    />
                  </td>
                ))}
              </tr>
              <tr>
                <td className="border border-slate-300 bg-slate-100 px-2.5 py-1 font-semibold">WEIGHT OF CONTAINER</td>
                <td className="border border-slate-300 bg-slate-50 px-2 py-1 text-center font-semibold">(g)</td>
                {trials.map((t, idx) => (
                  <td key={idx} className={`border border-slate-300 p-0 ${canEdit ? 'bg-sky-50/40' : 'bg-white'}`}>
                    <input
                      className={numCls}
                      type="number"
                      step="any"
                      min="0"
                      disabled={!canEdit}
                      data-sheet="mc"
                      data-col={idx}
                      data-row={3}
                      onKeyDown={(e) => handleCellKey(e, idx, 3)}
                      value={t.containerMassG}
                      onChange={(e) => update(idx, { containerMassG: Number(e.target.value) })}
                    />
                  </td>
                ))}
              </tr>
              <tr>
                <td className="border border-slate-300 bg-slate-50 px-2.5 py-1">WEIGHT OF WATER</td>
                <td className="border border-slate-300 bg-slate-50 px-2 py-1 text-center">(g)</td>
                {live.evals.map((ev, idx) => (
                  <td key={idx} className="border border-slate-300 bg-white px-2.5 py-1 text-right font-mono">
                    {ev.water != null ? ev.water.toFixed(1) : '—'}
                  </td>
                ))}
              </tr>
              <tr>
                <td className="border border-slate-300 bg-slate-50 px-2.5 py-1">WEIGHT OF DRY SOIL</td>
                <td className="border border-slate-300 bg-slate-50 px-2 py-1 text-center">(g)</td>
                {live.evals.map((ev, idx) => (
                  <td key={idx} className="border border-slate-300 bg-white px-2.5 py-1 text-right font-mono">
                    {ev.dry != null ? ev.dry.toFixed(1) : '—'}
                  </td>
                ))}
              </tr>
              <tr>
                <td className="border border-slate-300 bg-slate-50 px-2.5 py-1 font-semibold">MOISTURE CONTENT</td>
                <td className="border border-slate-300 bg-slate-50 px-2 py-1 text-center font-semibold">%</td>
                {live.evals.map((ev, idx) => (
                  <td key={idx} className="border border-slate-300 bg-white px-2.5 py-1 text-right font-mono font-semibold">
                    {ev.pct != null ? ev.pct.toFixed(1) : '—'}
                  </td>
                ))}
              </tr>
              <tr className="bg-slate-100 font-bold text-slate-900">
                <td className="border border-slate-400 px-2.5 py-1.5">AVERAGE MOISTURE CONTENT</td>
                <td className="border border-slate-400 px-2 py-1.5 text-center">%</td>
                <td className="border border-slate-400 bg-white px-2.5 py-1.5 text-center font-mono text-sm" colSpan={trials.length}>
                  {live.avg != null ? live.avg.toFixed(2) : '—'}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}
