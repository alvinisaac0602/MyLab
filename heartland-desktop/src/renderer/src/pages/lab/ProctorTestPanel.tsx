import { useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { Plus, Trash2 } from 'lucide-react'
import {
  CartesianGrid,
  ComposedChart,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Scatter,
  Tooltip,
  XAxis,
  YAxis
} from 'recharts'
import type { ProctorPointInput, ProctorRawInput, ProctorResult } from '@shared/lab'
import { numOrNull, toStr } from '../../hooks'
import { StatusBadge } from '../../components/ui'

const emptyProctorPt = (n: number): ProctorPointInput => ({
  pointId: String(n),
  waterAddedMl: null,
  containerId: '',
  wetSoilPlusMouldG: 0,
  moistureMode: 'OVEN_DRY',
  directMoisturePct: null,
  containerMassG: 0,
  wetSoilPlusContainerG: 0,
  drySoilPlusContainerG: 0
})

export const DEFAULT_PROCTOR_INPUT: ProctorRawInput = {
  compactionEffort: 'MODIFIED',
  mouldVolumeCm3: 2086.8,
  mouldMassG: 5390.0,
  specificGravityGs: null,
  points: [1, 2, 3, 4, 5].map(emptyProctorPt)
}

function solve3x3(A: number[][], b: number[]): [number, number, number] | null {
  const m = A.map((row, i) => [...row, b[i]])
  for (let col = 0; col < 3; col++) {
    let pivot = col
    for (let r = col + 1; r < 3; r++) {
      if (Math.abs(m[r][col]) > Math.abs(m[pivot][col])) pivot = r
    }
    if (Math.abs(m[pivot][col]) < 1e-12) return null
    ;[m[col], m[pivot]] = [m[pivot], m[col]]
    const div = m[col][col]
    for (let j = col; j < 4; j++) m[col][j] /= div
    for (let r = 0; r < 3; r++) {
      if (r === col) continue
      const factor = m[r][col]
      for (let j = col; j < 4; j++) m[r][j] -= factor * m[col][j]
    }
  }
  return [m[0][3], m[1][3], m[2][3]]
}

export function ProctorTestPanel({
  initialInput,
  result,
  canEdit,
  busy,
  onSave
}: {
  initialInput: ProctorRawInput | null
  result: ProctorResult | null
  canEdit: boolean
  busy: boolean
  onSave: (input: ProctorRawInput) => Promise<void>
}) {
  const gridRef = useRef<HTMLDivElement>(null)
  const init = initialInput ?? DEFAULT_PROCTOR_INPUT
  const [compactionEffort, setCompactionEffort] = useState<'STANDARD' | 'MODIFIED'>(init.compactionEffort)
  const [mouldVolumeCm3, setMouldVolumeCm3] = useState(init.mouldVolumeCm3)
  const [mouldMassG, setMouldMassG] = useState(init.mouldMassG)
  const [specificGravityGs, setSpecificGravityGs] = useState(toStr(init.specificGravityGs))
  const [points, setPoints] = useState<ProctorPointInput[]>(init.points)

  const updatePt = (idx: number, patch: Partial<ProctorPointInput>) =>
    setPoints((p) => p.map((pt, i) => (i === idx ? { ...pt, ...patch } : pt)))

  const live = useMemo(() => {
    const evalPts = points.map((pt) => {
      const wetSoilG = pt.wetSoilPlusMouldG - mouldMassG
      const wetDenMg = mouldVolumeCm3 > 0 && wetSoilG > 0 ? wetSoilG / mouldVolumeCm3 : null
      const wetDenKg = wetDenMg != null ? Math.round(wetDenMg * 1000) : null

      let waterG: number | null = null
      let dryG: number | null = null
      let wPct: number | null = null

      if (pt.moistureMode === 'DIRECT') {
        wPct = pt.directMoisturePct != null && pt.directMoisturePct >= 0 ? pt.directMoisturePct : null
      } else if (pt.containerMassG != null && pt.wetSoilPlusContainerG != null && pt.drySoilPlusContainerG != null) {
        const w = pt.wetSoilPlusContainerG - pt.drySoilPlusContainerG
        const d = pt.drySoilPlusContainerG - pt.containerMassG
        if (d > 0 && w >= 0) {
          waterG = w
          dryG = d
          wPct = (w / d) * 100
        }
      }

      const dryDenMg = wetDenMg != null && wPct != null ? wetDenMg / (1 + wPct / 100) : null
      const dryDenKg = dryDenMg != null ? dryDenMg * 1000 : null

      return { wetSoilG, wetDenKg, waterG, dryG, wPct, dryDenKg }
    })

    const validPts = evalPts
      .filter((e): e is typeof e & { wPct: number; dryDenKg: number } => e.wPct != null && e.dryDenKg != null)
      .map((e) => ({ w: e.wPct, yd: e.dryDenKg }))
      .sort((a, b) => a.w - b.w)

    let mddKg: number | null = null
    let omcPct: number | null = null
    let methodUsed: 'QUADRATIC_FIT' | 'PEAK_MEASURED' | null = null
    let curveData: { moisturePct: number; fittedKgM3?: number; measuredKgM3?: number }[] = []

    if (validPts.length >= 3) {
      const n = validPts.length
      let s1 = 0, s2 = 0, s3 = 0, s4 = 0, sy = 0, sxy = 0, sx2y = 0
      for (const p of validPts) {
        const x = p.w
        const x2 = x * x
        s1 += x
        s2 += x2
        s3 += x2 * x
        s4 += x2 * x2
        sy += p.yd
        sxy += x * p.yd
        sx2y += x2 * p.yd
      }
      const coeff = solve3x3(
        [
          [s4, s3, s2],
          [s3, s2, s1],
          [s2, s1, n]
        ],
        [sx2y, sxy, sy]
      )
      const minW = validPts[0].w
      const maxW = validPts[validPts.length - 1].w

      if (coeff && coeff[0] < -1e-9) {
        const [a, b, c] = coeff
        const wOpt = -b / (2 * a)
        if (wOpt >= minW && wOpt <= maxW) {
          omcPct = Number(wOpt.toFixed(1))
          mddKg = Number((a * wOpt * wOpt + b * wOpt + c).toFixed(1))
          methodUsed = 'QUADRATIC_FIT'
          const steps = 24
          for (let i = 0; i <= steps; i++) {
            const w = minW + ((maxW - minW) * i) / steps
            curveData.push({
              moisturePct: Number(w.toFixed(2)),
              fittedKgM3: Number((a * w * w + b * w + c).toFixed(1))
            })
          }
        }
      }
      if (mddKg == null) {
        const peak = validPts.reduce((best, cur) => (cur.yd > best.yd ? cur : best), validPts[0])
        omcPct = Number(peak.w.toFixed(1))
        mddKg = Number(peak.yd.toFixed(1))
        methodUsed = 'PEAK_MEASURED'
        curveData = validPts.map((p) => ({
          moisturePct: Number(p.w.toFixed(1)),
          fittedKgM3: Number(p.yd.toFixed(1))
        }))
      }
      // Merge measured scatter points cleanly on top
      for (const p of validPts) {
        curveData.push({
          moisturePct: Number(p.w.toFixed(2)),
          measuredKgM3: Number(p.yd.toFixed(1))
        })
      }
      curveData.sort((a, b) => a.moisturePct - b.moisturePct)
    }

    return { evalPts, mddKg, omcPct, methodUsed, curveData }
  }, [points, mouldMassG, mouldVolumeCm3])

  const handleCellKey = (e: KeyboardEvent<HTMLInputElement>, sheet: string, col: number, row: number) => {
    if (e.key !== 'Enter' && e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return
    e.preventDefault()
    const nextRow = e.key === 'ArrowUp' ? row - 1 : row + 1
    const target = gridRef.current?.querySelector<HTMLInputElement>(
      `input[data-sheet="${sheet}"][data-col="${col}"][data-row="${nextRow}"]`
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

  const anyDirect = points.some((p) => p.moistureMode === 'DIRECT')

  return (
    <div ref={gridRef} className="space-y-4">
      <div className="card space-y-4 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="flex items-center gap-2">
              <h3 className="text-sm font-bold tracking-wide text-slate-900">
                DETERMINATION OF DRY DENSITY / MOISTURE CONTENT RELATIONSHIP (HEL/TF/1-C)
              </h3>
              <StatusBadge tone={result ? 'green' : 'blue'}>
                {result ? 'Calculated result stored' : 'Live worksheet'}
              </StatusBadge>
            </div>
            <p className="text-xs text-slate-500">
              BS 1377: Part 2:2022 or AASHTO T 180 Excel-style compaction worksheet with live OMC / MDD quadratic fit.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              className="input h-8 py-1 text-xs"
              disabled={!canEdit}
              value={compactionEffort}
              onChange={(e) => setCompactionEffort(e.target.value as 'STANDARD' | 'MODIFIED')}
            >
              <option value="MODIFIED">Modified Proctor (4.5 kg / AASHTO T 180)</option>
              <option value="STANDARD">Standard Proctor (2.5 kg / ASTM D698)</option>
            </select>
            <input
              className="input h-8 w-28 py-1 text-xs"
              type="number"
              step="any"
              min="1.5"
              max="4"
              disabled={!canEdit}
              placeholder="Gs (opt.)"
              title="Specific gravity Gs for Zero Air Voids"
              value={specificGravityGs}
              onChange={(e) => setSpecificGravityGs(e.target.value)}
            />
            {canEdit && (
              <>
                <button
                  className="btn-secondary btn-sm"
                  onClick={() => setPoints((p) => [...p, emptyProctorPt(p.length + 1)])}
                >
                  <Plus className="h-3.5 w-3.5" /> Add test column
                </button>
                <button
                  className="btn-primary btn-sm"
                  disabled={busy}
                  onClick={() =>
                    void onSave({
                      compactionEffort,
                      mouldVolumeCm3,
                      mouldMassG,
                      specificGravityGs: numOrNull(specificGravityGs),
                      points
                    })
                  }
                >
                  Save raw measurements
                </button>
              </>
            )}
          </div>
        </div>

        <div className="overflow-x-auto space-y-4">
          {/* DENSITY DETERMINATION + MOISTURE CONTENT DETERMINATION UNIFIED EXCEL GRID */}
          <table className="w-full border-collapse border border-slate-400 text-xs">
            <thead>
              <tr className="bg-slate-200/70 text-center font-bold text-slate-900">
                <th className="border border-slate-400 px-2 py-1" colSpan={points.length + 2}>
                  DENSITY DETERMINATION
                </th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td className="w-60 border border-slate-300 bg-slate-100 px-2.5 py-1 font-semibold">TEST No.</td>
                <td className="w-14 border border-slate-300 bg-slate-100" />
                {points.map((pt, idx) => (
                  <td key={idx} className="border border-slate-300 bg-slate-50 p-0">
                    <div className="flex items-center justify-center px-1">
                      <input
                        className={txtCls}
                        disabled={!canEdit}
                        data-sheet="pr"
                        data-col={idx}
                        data-row={0}
                        onKeyDown={(e) => handleCellKey(e, 'pr', idx, 0)}
                        value={pt.pointId}
                        onChange={(e) => updatePt(idx, { pointId: e.target.value })}
                      />
                      {canEdit && points.length > 3 && (
                        <button
                          className="pr-1 text-slate-400 hover:text-red-600"
                          title="Remove column"
                          onClick={() => setPoints((p) => p.filter((_, i) => i !== idx))}
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      )}
                    </div>
                  </td>
                ))}
              </tr>
              <tr>
                <td className="border border-slate-300 bg-slate-100 px-2.5 py-1 font-semibold">WATER ADDED</td>
                <td className="border border-slate-300 bg-slate-50 px-2 py-1 text-center font-semibold">(ml)</td>
                {points.map((pt, idx) => (
                  <td key={idx} className={`border border-slate-300 p-0 ${canEdit ? 'bg-sky-50/40' : 'bg-white'}`}>
                    <input
                      className={numCls}
                      type="number"
                      step="any"
                      min="0"
                      disabled={!canEdit}
                      data-sheet="pr"
                      data-col={idx}
                      data-row={1}
                      onKeyDown={(e) => handleCellKey(e, 'pr', idx, 1)}
                      value={toStr(pt.waterAddedMl ?? null)}
                      onChange={(e) => updatePt(idx, { waterAddedMl: numOrNull(e.target.value) })}
                    />
                  </td>
                ))}
              </tr>
              <tr>
                <td className="border border-slate-300 bg-slate-100 px-2.5 py-1 font-semibold">WEIGHT OF MOULD+COMP.SOIL</td>
                <td className="border border-slate-300 bg-slate-50 px-2 py-1 text-center font-semibold">(g)</td>
                {points.map((pt, idx) => (
                  <td key={idx} className={`border border-slate-300 p-0 ${canEdit ? 'bg-sky-50/40' : 'bg-white'}`}>
                    <input
                      className={numCls}
                      type="number"
                      step="any"
                      min="0"
                      disabled={!canEdit}
                      data-sheet="pr"
                      data-col={idx}
                      data-row={2}
                      onKeyDown={(e) => handleCellKey(e, 'pr', idx, 2)}
                      value={pt.wetSoilPlusMouldG}
                      onChange={(e) => updatePt(idx, { wetSoilPlusMouldG: Number(e.target.value) })}
                    />
                  </td>
                ))}
              </tr>
              <tr>
                <td className="border border-slate-300 bg-slate-100 px-2.5 py-1 font-semibold">WEIGHT OF MOULD</td>
                <td className="border border-slate-300 bg-slate-50 px-2 py-1 text-center font-semibold">(g)</td>
                <td colSpan={points.length} className={`border border-slate-300 p-0 ${canEdit ? 'bg-sky-50/40' : 'bg-white'}`}>
                  <input
                    className={`${txtCls} font-semibold`}
                    type="number"
                    step="any"
                    min="0"
                    disabled={!canEdit}
                    value={mouldMassG}
                    onChange={(e) => setMouldMassG(Number(e.target.value))}
                  />
                </td>
              </tr>
              <tr>
                <td className="border border-slate-300 bg-slate-50 px-2.5 py-1">WEIGHT OF COMPACTED SOIL</td>
                <td className="border border-slate-300 bg-slate-50 px-2 py-1 text-center">(g)</td>
                {live.evalPts.map((ev, idx) => (
                  <td key={idx} className="border border-slate-300 bg-white px-2.5 py-1 text-right font-mono">
                    {ev.wetSoilG > 0 ? ev.wetSoilG.toFixed(1) : '—'}
                  </td>
                ))}
              </tr>
              <tr>
                <td className="border border-slate-300 bg-slate-100 px-2.5 py-1 font-semibold">VOLUME OF MOULD</td>
                <td className="border border-slate-300 bg-slate-50 px-2 py-1 text-center font-semibold">(cm³)</td>
                <td colSpan={points.length} className={`border border-slate-300 p-0 ${canEdit ? 'bg-sky-50/40' : 'bg-white'}`}>
                  <input
                    className={`${txtCls} font-semibold`}
                    type="number"
                    step="any"
                    min="1"
                    disabled={!canEdit}
                    value={mouldVolumeCm3}
                    onChange={(e) => setMouldVolumeCm3(Number(e.target.value))}
                  />
                </td>
              </tr>
              <tr className="bg-slate-50 font-semibold">
                <td className="border border-slate-400 px-2.5 py-1">WET DENSITY</td>
                <td className="border border-slate-400 px-2 py-1 text-center">(Kg/m³)</td>
                {live.evalPts.map((ev, idx) => (
                  <td key={idx} className="border border-slate-400 bg-white px-2.5 py-1 text-right font-mono font-bold">
                    {ev.wetDenKg ?? '—'}
                  </td>
                ))}
              </tr>

              {/* MOISTURE CONTENT DETERMINATION HEADER */}
              <tr className="bg-slate-200/70 text-center font-bold text-slate-900">
                <td className="border border-slate-400 px-2 py-1" colSpan={points.length + 2}>
                  MOISTURE CONTENT DETERMINATION
                </td>
              </tr>
              <tr>
                <td className="border border-slate-300 bg-slate-100 px-2.5 py-1 font-semibold">CONTAINER NO.</td>
                <td className="border border-slate-300 bg-slate-100" />
                {points.map((pt, idx) => (
                  <td key={idx} className={`border border-slate-300 p-0 ${canEdit ? 'bg-sky-50/40' : 'bg-white'}`}>
                    <input
                      className={txtCls}
                      disabled={!canEdit}
                      data-sheet="pr"
                      data-col={idx}
                      data-row={3}
                      onKeyDown={(e) => handleCellKey(e, 'pr', idx, 3)}
                      value={pt.containerId ?? ''}
                      onChange={(e) => updatePt(idx, { containerId: e.target.value })}
                    />
                  </td>
                ))}
              </tr>
              {anyDirect && (
                <tr>
                  <td className="border border-slate-300 bg-slate-100 px-2.5 py-1 font-semibold">Moisture Input Mode</td>
                  <td className="border border-slate-300 bg-slate-50" />
                  {points.map((pt, idx) => (
                    <td key={idx} className="border border-slate-300 p-0.5 text-center">
                      <select
                        className="w-full bg-transparent text-xs outline-none"
                        disabled={!canEdit}
                        value={pt.moistureMode}
                        onChange={(e) => updatePt(idx, { moistureMode: e.target.value as 'DIRECT' | 'OVEN_DRY' })}
                      >
                        <option value="OVEN_DRY">Oven-dry</option>
                        <option value="DIRECT">Direct %</option>
                      </select>
                    </td>
                  ))}
                </tr>
              )}
              <tr>
                <td className="border border-slate-300 bg-slate-100 px-2.5 py-1 font-semibold">WEIGHT OF WET SOIL+CONTAINER</td>
                <td className="border border-slate-300 bg-slate-50 px-2 py-1 text-center font-semibold">(g)</td>
                {points.map((pt, idx) => (
                  <td key={idx} className={`border border-slate-300 p-0 ${canEdit ? 'bg-sky-50/40' : 'bg-white'}`}>
                    {pt.moistureMode === 'OVEN_DRY' ? (
                      <input
                        className={numCls}
                        type="number"
                        step="any"
                        min="0"
                        disabled={!canEdit}
                        data-sheet="pr"
                        data-col={idx}
                        data-row={4}
                        onKeyDown={(e) => handleCellKey(e, 'pr', idx, 4)}
                        value={toStr(pt.wetSoilPlusContainerG)}
                        onChange={(e) => updatePt(idx, { wetSoilPlusContainerG: numOrNull(e.target.value) })}
                      />
                    ) : (
                      <div className="px-2 text-center text-slate-400">Direct %</div>
                    )}
                  </td>
                ))}
              </tr>
              <tr>
                <td className="border border-slate-300 bg-slate-100 px-2.5 py-1 font-semibold">WEIGHT OF DRY SOIL+CONTAINER</td>
                <td className="border border-slate-300 bg-slate-50 px-2 py-1 text-center font-semibold">(g)</td>
                {points.map((pt, idx) => (
                  <td key={idx} className={`border border-slate-300 p-0 ${canEdit ? 'bg-sky-50/40' : 'bg-white'}`}>
                    {pt.moistureMode === 'OVEN_DRY' ? (
                      <input
                        className={numCls}
                        type="number"
                        step="any"
                        min="0"
                        disabled={!canEdit}
                        data-sheet="pr"
                        data-col={idx}
                        data-row={5}
                        onKeyDown={(e) => handleCellKey(e, 'pr', idx, 5)}
                        value={toStr(pt.drySoilPlusContainerG)}
                        onChange={(e) => updatePt(idx, { drySoilPlusContainerG: numOrNull(e.target.value) })}
                      />
                    ) : (
                      <div className="px-2 text-center text-slate-400">—</div>
                    )}
                  </td>
                ))}
              </tr>
              <tr>
                <td className="border border-slate-300 bg-slate-100 px-2.5 py-1 font-semibold">WEIGHT OF CONTAINER</td>
                <td className="border border-slate-300 bg-slate-50 px-2 py-1 text-center font-semibold">(g)</td>
                {points.map((pt, idx) => (
                  <td key={idx} className={`border border-slate-300 p-0 ${canEdit ? 'bg-sky-50/40' : 'bg-white'}`}>
                    {pt.moistureMode === 'OVEN_DRY' ? (
                      <input
                        className={numCls}
                        type="number"
                        step="any"
                        min="0"
                        disabled={!canEdit}
                        data-sheet="pr"
                        data-col={idx}
                        data-row={6}
                        onKeyDown={(e) => handleCellKey(e, 'pr', idx, 6)}
                        value={toStr(pt.containerMassG)}
                        onChange={(e) => updatePt(idx, { containerMassG: numOrNull(e.target.value) })}
                      />
                    ) : (
                      <input
                        className={numCls}
                        type="number"
                        step="any"
                        min="0"
                        disabled={!canEdit}
                        placeholder="MC %"
                        value={toStr(pt.directMoisturePct)}
                        onChange={(e) => updatePt(idx, { directMoisturePct: numOrNull(e.target.value) })}
                      />
                    )}
                  </td>
                ))}
              </tr>
              <tr>
                <td className="border border-slate-300 bg-slate-50 px-2.5 py-1">WEIGHT OF WATER</td>
                <td className="border border-slate-300 bg-slate-50 px-2 py-1 text-center">(g)</td>
                {live.evalPts.map((ev, idx) => (
                  <td key={idx} className="border border-slate-300 bg-white px-2.5 py-1 text-right font-mono">
                    {ev.waterG != null ? ev.waterG.toFixed(1) : '—'}
                  </td>
                ))}
              </tr>
              <tr>
                <td className="border border-slate-300 bg-slate-50 px-2.5 py-1">WEIGHT OF DRY SOIL</td>
                <td className="border border-slate-300 bg-slate-50 px-2 py-1 text-center">(g)</td>
                {live.evalPts.map((ev, idx) => (
                  <td key={idx} className="border border-slate-300 bg-white px-2.5 py-1 text-right font-mono">
                    {ev.dryG != null ? ev.dryG.toFixed(1) : '—'}
                  </td>
                ))}
              </tr>
              <tr>
                <td className="border border-slate-300 bg-slate-50 px-2.5 py-1 font-semibold">MOISTURE CONTENT</td>
                <td className="border border-slate-300 bg-slate-50 px-2 py-1 text-center font-semibold">(%)</td>
                {live.evalPts.map((ev, idx) => (
                  <td key={idx} className="border border-slate-300 bg-white px-2.5 py-1 text-right font-mono font-semibold">
                    {ev.wPct != null ? ev.wPct.toFixed(1) : '—'}
                  </td>
                ))}
              </tr>
              <tr className="bg-slate-100 font-bold text-slate-900">
                <td className="border border-slate-400 px-2.5 py-1.5">DRY DENSITY</td>
                <td className="border border-slate-400 px-2 py-1.5 text-center">(Kg/m³)</td>
                {live.evalPts.map((ev, idx) => (
                  <td key={idx} className="border border-slate-400 bg-white px-2.5 py-1.5 text-right font-mono">
                    {ev.dryDenKg != null ? ev.dryDenKg.toFixed(1) : '—'}
                  </td>
                ))}
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      {/* Dry density vs Moisture Content Chart */}
      {live.curveData.length >= 2 && (
        <div className="card p-4">
          <div className="mb-2 flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wide text-slate-700">
              Dry density vs Moisture Content
            </span>
            {live.methodUsed && (
              <StatusBadge tone={live.methodUsed === 'QUADRATIC_FIT' ? 'green' : 'amber'}>
                {live.methodUsed === 'QUADRATIC_FIT' ? 'Quadratic parabolic fit' : 'Peak measured point'}
              </StatusBadge>
            )}
          </div>
          <div className="h-64 rounded border border-slate-300 p-3">
            <ResponsiveContainer>
              <ComposedChart data={live.curveData} margin={{ top: 10, right: 20, bottom: 20, left: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis
                  dataKey="moisturePct"
                  type="number"
                  domain={['auto', 'auto']}
                  tick={{ fontSize: 11 }}
                  label={{ value: 'Moisture content (%)', position: 'insideBottom', offset: -10, fontSize: 11 }}
                />
                <YAxis
                  domain={['auto', 'auto']}
                  tick={{ fontSize: 11 }}
                  label={{ value: 'Dry Density (Kg/m³)', angle: -90, position: 'insideLeft', fontSize: 11 }}
                />
                <Tooltip />
                {live.omcPct != null && <ReferenceLine x={live.omcPct} stroke="#ea580c" strokeWidth={1.5} />}
                {live.mddKg != null && <ReferenceLine y={live.mddKg} stroke="#ea580c" strokeWidth={1.5} />}
                <Line
                  type="monotone"
                  dataKey="fittedKgM3"
                  name="Fitted Dry Density (Kg/m³)"
                  stroke="#0f172a"
                  strokeWidth={2}
                  dot={false}
                  connectNulls
                />
                <Scatter dataKey="measuredKgM3" name="Measured (Kg/m³)" fill="#ea580c" />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}

      {/* Bottom Excel MDD / OMC Strip */}
      <div className="card overflow-hidden p-4">
        <table className="w-full border-collapse border border-slate-400 text-xs">
          <tbody>
            <tr>
              <td className="w-40 border border-slate-400 bg-slate-100 px-3 py-2 font-bold text-slate-900">MDD (Kg/m³)</td>
              <td className="border border-slate-400 bg-white px-3 py-2 text-center font-mono text-base font-bold text-slate-900">
                {live.mddKg != null ? `${live.mddKg.toFixed(1)}` : '—'}
                {live.mddKg != null && (
                  <span className="ml-2 text-xs font-normal text-slate-500">({(live.mddKg / 1000).toFixed(3)} Mg/m³)</span>
                )}
              </td>
              <td className="w-40 border border-slate-400 bg-slate-100 px-3 py-2 font-bold text-slate-900">OMC (%)</td>
              <td className="border border-slate-400 bg-white px-3 py-2 text-center font-mono text-base font-bold text-slate-900">
                {live.omcPct != null ? live.omcPct.toFixed(1) : '—'}
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  )
}
