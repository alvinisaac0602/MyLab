import { useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { Plus, Trash2 } from 'lucide-react'
import {
  CartesianGrid,
  ComposedChart,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Scatter,
  Tooltip,
  XAxis,
  YAxis
} from 'recharts'
import type {
  AtterbergConePointInput,
  AtterbergConeReadingInput,
  AtterbergLlTrialInput,
  AtterbergMethod,
  AtterbergRawInput,
  AtterbergResult,
  LinkedSievePassing425,
  MoistureTrialInput
} from '@shared/lab'
import { NumInput, StatusBadge } from '../../components/ui'
import { useDraftAutosave } from '../../utils/testDrafts'

const emptyConeReading = (id: string): AtterbergConeReadingInput => ({
  initialDialMm: 0,
  finalDialMm: 0,
  containerId: id,
  containerMassG: 0,
  wetSoilPlusContainerG: 0,
  drySoilPlusContainerG: 0
})

export const DEFAULT_ATTERBERG_INPUT: AtterbergRawInput = {
  method: 'CONE_PENETROMETER',
  nonPlastic: false,
  llTrials: [
    { containerId: 'LL1', blows: 0, containerMassG: 0, wetSoilPlusContainerG: 0, drySoilPlusContainerG: 0 },
    { containerId: 'LL2', blows: 0, containerMassG: 0, wetSoilPlusContainerG: 0, drySoilPlusContainerG: 0 },
    { containerId: 'LL3', blows: 0, containerMassG: 0, wetSoilPlusContainerG: 0, drySoilPlusContainerG: 0 },
    { containerId: 'LL4', blows: 0, containerMassG: 0, wetSoilPlusContainerG: 0, drySoilPlusContainerG: 0 }
  ],
  plTrials: [
    { containerId: '001', containerMassG: 0, wetSoilPlusContainerG: 0, drySoilPlusContainerG: 0 },
    { containerId: '002', containerMassG: 0, wetSoilPlusContainerG: 0, drySoilPlusContainerG: 0 }
  ],
  conePoints: [
    { readings: [emptyConeReading('A1'), emptyConeReading('A2')] },
    { readings: [emptyConeReading('B1'), emptyConeReading('B2')] },
    { readings: [emptyConeReading('C1'), emptyConeReading('C2')] },
    { readings: [emptyConeReading('D1'), emptyConeReading('D2')] }
  ],
  pctPassing425Um: null,
  mouldNo: '',
  initialLengthMm: 140,
  finalLengthMm: null
}

function evalMoisture(t: { containerMassG: number; wetSoilPlusContainerG: number; drySoilPlusContainerG: number }) {
  const water = t.wetSoilPlusContainerG - t.drySoilPlusContainerG
  const dry = t.drySoilPlusContainerG - t.containerMassG
  const w = dry > 0 && water >= 0 ? (water / dry) * 100 : null
  return {
    water: Number.isFinite(water) ? water : null,
    dry: Number.isFinite(dry) ? dry : null,
    w
  }
}

export function AtterbergTestPanel({
  initialInput,
  result,
  linkedSievePassing425,
  canEdit,
  busy,
  onSave
}: {
  initialInput: AtterbergRawInput | null
  result: AtterbergResult | null
  linkedSievePassing425?: LinkedSievePassing425 | null
  canEdit: boolean
  busy: boolean
  onSave: (input: AtterbergRawInput) => Promise<void>
}) {
  const gridRef = useRef<HTMLDivElement>(null)
  const inferredMethod: AtterbergMethod =
    initialInput?.method ??
    (initialInput?.conePoints && initialInput.conePoints.length > 0
      ? 'CONE_PENETROMETER'
      : initialInput && initialInput.llTrials.length > 0
        ? 'CASAGRANDE'
        : 'CONE_PENETROMETER')

  const [method, setMethod] = useState<AtterbergMethod>(inferredMethod)
  const [nonPlastic, setNonPlastic] = useState(initialInput?.nonPlastic ?? false)
  const [llTrials, setLlTrials] = useState<AtterbergLlTrialInput[]>(
    () =>
      initialInput?.llTrials && initialInput.llTrials.length > 0
        ? initialInput.llTrials
        : DEFAULT_ATTERBERG_INPUT.llTrials
  )
  const [plTrials, setPlTrials] = useState<MoistureTrialInput[]>(
    () =>
      initialInput?.plTrials && initialInput.plTrials.length > 0
        ? initialInput.plTrials
        : DEFAULT_ATTERBERG_INPUT.plTrials
  )
  const [conePoints, setConePoints] = useState<AtterbergConePointInput[]>(
    () =>
      initialInput?.conePoints && initialInput.conePoints.length > 0
        ? initialInput.conePoints
        : DEFAULT_ATTERBERG_INPUT.conePoints!
  )
  const [pctPassing425Um, setPctPassing425Um] = useState<string>(
    initialInput?.pctPassing425Um != null
      ? String(initialInput.pctPassing425Um)
      : linkedSievePassing425 != null
        ? String(linkedSievePassing425.pctPassing425Um)
        : ''
  )
  const [mouldNo, setMouldNo] = useState<string>(initialInput?.mouldNo ?? '')
  const [initialLengthMm, setInitialLengthMm] = useState<string>(
    initialInput?.initialLengthMm != null ? String(initialInput.initialLengthMm) : '140.0'
  )
  const [finalLengthMm, setFinalLengthMm] = useState<string>(
    initialInput?.finalLengthMm != null ? String(initialInput.finalLengthMm) : ''
  )

  const updatePl = (idx: number, patch: Partial<MoistureTrialInput>) =>
    setPlTrials((p) => p.map((t, i) => (i === idx ? { ...t, ...patch } : t)))
  const updateLl = (idx: number, patch: Partial<AtterbergLlTrialInput>) =>
    setLlTrials((p) => p.map((t, i) => (i === idx ? { ...t, ...patch } : t)))
  const updateCone = (pIdx: number, rIdx: number, patch: Partial<AtterbergConeReadingInput>) =>
    setConePoints((pts) =>
      pts.map((pt, i) =>
        i === pIdx
          ? { readings: pt.readings.map((r, j) => (j === rIdx ? { ...r, ...patch } : r)) }
          : pt
      )
    )

  const live = useMemo(() => {
    const plCalcs = plTrials.map((t) => evalMoisture(t))
    const validPls = plCalcs.map((c) => c.w).filter((w): w is number => w != null)
    const avgPl = validPls.length > 0 ? validPls.reduce((a, b) => a + b, 0) / validPls.length : null

    let ll: number | null = null
    let r2: number | null = null
    let slope: number | null = null
    let intercept: number | null = null
    let casagrandeCurve: { blows: number; moisturePct: number; fittedPct: number }[] = []

    const coneEval = conePoints.map((pt) => {
      const rCalcs = pt.readings.map((r) => {
        const pen = r.finalDialMm - r.initialDialMm
        const m = evalMoisture(r)
        return {
          pen: Number.isFinite(pen) && pen >= 0 ? pen : null,
          water: m.water,
          dry: m.dry,
          w: m.w
        }
      })
      const validPens = rCalcs.map((x) => x.pen).filter((v): v is number => v != null)
      const validWs = rCalcs.map((x) => x.w).filter((v): v is number => v != null)
      const avgPen = validPens.length === rCalcs.length && validPens.length > 0
        ? validPens.reduce((a, b) => a + b, 0) / validPens.length
        : null
      const avgW = validWs.length === rCalcs.length && validWs.length > 0
        ? validWs.reduce((a, b) => a + b, 0) / validWs.length
        : null
      return { rCalcs, avgPen, avgW }
    })

    if (!nonPlastic) {
      if (method === 'CONE_PENETROMETER') {
        const validPts = coneEval.filter((p): p is { rCalcs: typeof p.rCalcs; avgPen: number; avgW: number } => p.avgPen != null && p.avgW != null)
        if (validPts.length >= 3) {
          const xs = validPts.map((p) => p.avgW)
          const ys = validPts.map((p) => p.avgPen)
          const mx = xs.reduce((a, b) => a + b, 0) / xs.length
          const my = ys.reduce((a, b) => a + b, 0) / ys.length
          let sxx = 0
          let sxy = 0
          let sst = 0
          for (let i = 0; i < xs.length; i++) {
            sxx += (xs[i] - mx) ** 2
            sxy += (xs[i] - mx) * (ys[i] - my)
            sst += (ys[i] - my) ** 2
          }
          if (sxx > 0) {
            const m = sxy / sxx
            const b = my - m * mx
            slope = m
            intercept = b
            if (m > 0) ll = (20 - b) / m
            let ssRes = 0
            for (let i = 0; i < xs.length; i++) ssRes += (ys[i] - (m * xs[i] + b)) ** 2
            r2 = sst === 0 ? 1 : Math.max(0, 1 - ssRes / sst)
          }
        }
      } else {
        const llCalcs = llTrials
          .map((t) => ({ blows: t.blows, w: evalMoisture(t).w }))
          .filter((p): p is { blows: number; w: number } => p.blows >= 1 && p.w != null)
        if (llCalcs.length >= 3) {
          const xs = llCalcs.map((p) => Math.log10(p.blows))
          const ys = llCalcs.map((p) => p.w)
          const mx = xs.reduce((a, b) => a + b, 0) / xs.length
          const my = ys.reduce((a, b) => a + b, 0) / ys.length
          let sxx = 0
          let sxy = 0
          let sst = 0
          for (let i = 0; i < xs.length; i++) {
            sxx += (xs[i] - mx) ** 2
            sxy += (xs[i] - mx) * (ys[i] - my)
            sst += (ys[i] - my) ** 2
          }
          if (sxx > 0) {
            const b = sxy / sxx
            const a = my - b * mx
            ll = a + b * Math.log10(25)
            let ssRes = 0
            for (let i = 0; i < xs.length; i++) ssRes += (ys[i] - (a + b * xs[i])) ** 2
            r2 = sst === 0 ? 1 : Math.max(0, 1 - ssRes / sst)
            casagrandeCurve = [...llCalcs]
              .sort((p1, p2) => p1.blows - p2.blows)
              .map((p) => ({
                blows: p.blows,
                moisturePct: Number(p.w.toFixed(1)),
                fittedPct: Number((a + b * Math.log10(p.blows)).toFixed(2))
              }))
          }
        }
      }
    }

    const llRounded = ll != null ? Number(ll.toFixed(1)) : null
    const plRounded = avgPl != null ? Number(avgPl.toFixed(1)) : null
    const piRounded = llRounded != null && plRounded != null ? Number((llRounded - plRounded).toFixed(1)) : null

    const initL = initialLengthMm.trim() !== '' && Number.isFinite(Number(initialLengthMm)) ? Number(initialLengthMm) : null
    const finL = finalLengthMm.trim() !== '' && Number.isFinite(Number(finalLengthMm)) ? Number(finalLengthMm) : null
    const lsRounded =
      initL != null && initL > 0 && finL != null && finL >= 0 && finL <= initL
        ? Number((((initL - finL) / initL) * 100).toFixed(1))
        : null
    const p425 = pctPassing425Um.trim() !== '' && Number.isFinite(Number(pctPassing425Um)) ? Number(pctPassing425Um) : null

    const plasticModulus = piRounded != null && p425 != null ? Math.round(piRounded * p425) : null
    const shrinkageProduct = lsRounded != null && p425 != null ? Math.round(lsRounded * p425) : null

    const coneChartData = coneEval
      .filter((p): p is { rCalcs: typeof p.rCalcs; avgPen: number; avgW: number } => p.avgPen != null && p.avgW != null)
      .sort((a, b) => a.avgW - b.avgW)
      .map((p) => ({
        moisturePct: Number(p.avgW.toFixed(2)),
        penetrationMm: Number(p.avgPen.toFixed(2)),
        fittedMm: slope != null && intercept != null ? Number((slope * p.avgW + intercept).toFixed(2)) : undefined
      }))

    return {
      plCalcs,
      avgPl: plRounded,
      coneEval,
      ll: llRounded,
      pi: piRounded,
      r2,
      slope,
      intercept,
      ls: lsRounded,
      p425,
      plasticModulus,
      shrinkageProduct,
      coneChartData,
      casagrandeCurve
    }
  }, [plTrials, llTrials, conePoints, method, nonPlastic, pctPassing425Um, initialLengthMm, finalLengthMm])

  const buildPayload = (): AtterbergRawInput => {
    const p425 = pctPassing425Um.trim() !== '' && Number.isFinite(Number(pctPassing425Um)) ? Number(pctPassing425Um) : null
    const initL = initialLengthMm.trim() !== '' && Number.isFinite(Number(initialLengthMm)) ? Number(initialLengthMm) : null
    const finL = finalLengthMm.trim() !== '' && Number.isFinite(Number(finalLengthMm)) ? Number(finalLengthMm) : null
    const activeLlTrials = llTrials.filter(
      (t) => t.blows > 0 || t.wetSoilPlusContainerG > 0 || t.drySoilPlusContainerG > 0 || t.containerMassG > 0
    )
    return {
      method,
      nonPlastic,
      llTrials: method === 'CASAGRANDE' ? (activeLlTrials.length > 0 ? activeLlTrials : llTrials) : [],
      plTrials,
      conePoints: method === 'CONE_PENETROMETER' ? conePoints : undefined,
      pctPassing425Um: p425,
      mouldNo: mouldNo.trim(),
      initialLengthMm: initL,
      finalLengthMm: finL
    }
  }

  useDraftAutosave(buildPayload, canEdit)

  const save = () => {
    void onSave(buildPayload())
  }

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

  const numInputCls =
    'w-full h-7 bg-transparent px-2 text-right font-mono text-xs text-slate-900 outline-none focus:bg-white focus:ring-2 focus:ring-inset focus:ring-brand-600 disabled:text-slate-600'
  const textInputCls =
    'w-full h-7 bg-transparent px-2 text-center font-mono text-xs text-slate-900 outline-none focus:bg-white focus:ring-2 focus:ring-inset focus:ring-brand-600 disabled:text-slate-600'

  const flatConeCols = conePoints.flatMap((pt, pIdx) =>
    pt.readings.map((r, rIdx) => ({ pIdx, rIdx, r, eval: live.coneEval[pIdx]?.rCalcs[rIdx] }))
  )

  return (
    <div ref={gridRef} className="space-y-4">
      <div className="card space-y-4 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="flex items-center gap-2">
              <h3 className="text-sm font-bold tracking-wide text-slate-900">
                LIQUID LIMIT, PLASTIC LIMIT &amp; LINEAR SHRINKAGE (HEL/TF/1-B)
              </h3>
              <StatusBadge tone={result ? 'green' : 'blue'}>
                {result ? 'Calculated result stored' : 'Live worksheet'}
              </StatusBadge>
            </div>
            <p className="text-xs text-slate-500">
              Excel-style worksheet supporting Cone Penetrometer (BS EN ISO 17892-12:2018) and Casagrande Percussion.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              className="input h-8 py-1 text-xs"
              disabled={!canEdit}
              value={method}
              onChange={(e) => setMethod(e.target.value as AtterbergMethod)}
            >
              <option value="CONE_PENETROMETER">Cone Penetrometer (BS EN ISO 17892-12)</option>
              <option value="CASAGRANDE">Casagrande Percussion (ASTM D4318 / BS 1377-2)</option>
            </select>
            <label className="mx-1 flex items-center gap-1.5 text-xs font-medium text-slate-800">
              <input
                type="checkbox"
                disabled={!canEdit}
                checked={nonPlastic}
                onChange={(e) => setNonPlastic(e.target.checked)}
              />
              Non-Plastic (NP)
            </label>
            {canEdit && (
              <button className="btn-primary btn-sm" disabled={busy} onClick={save}>
                Save raw measurements
              </button>
            )}
          </div>
        </div>

        {!nonPlastic && (
          <div className="space-y-4 overflow-x-auto">
            {/* PLASTIC LIMIT TRANSPOSED EXCEL TABLE */}
            <div>
              <div className="mb-1.5 flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-slate-700">Plastic Limit</span>
                {canEdit && (
                  <button
                    className="btn-secondary btn-sm"
                    onClick={() =>
                      setPlTrials((p) => [
                        ...p,
                        { containerId: `P${p.length + 1}`, containerMassG: 20, wetSoilPlusContainerG: 0, drySoilPlusContainerG: 0 }
                      ])
                    }
                  >
                    <Plus className="h-3.5 w-3.5" /> Add PL column
                  </button>
                )}
              </div>
              <table className="w-full border-collapse border border-slate-400 text-xs">
                <thead>
                  <tr className="bg-slate-200/70 text-center font-bold text-slate-900">
                    <th className="border border-slate-400 px-2 py-1" colSpan={plTrials.length + 2}>
                      PLASTIC LIMIT
                    </th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td className="w-56 border border-slate-300 bg-slate-100 px-2.5 py-1 font-semibold">Test no</td>
                    <td className="w-10 border border-slate-300 bg-slate-100" />
                    {plTrials.map((_, idx) => (
                      <td key={idx} className="border border-slate-300 bg-slate-50 px-2 py-1 text-center font-mono font-semibold">
                        <div className="flex items-center justify-center gap-2">
                          <span>{idx + 1}</span>
                          {canEdit && plTrials.length > 1 && (
                            <button
                              className="text-slate-400 hover:text-red-600"
                              title="Remove column"
                              onClick={() => setPlTrials((p) => p.filter((_, i) => i !== idx))}
                            >
                              <Trash2 className="h-3 w-3" />
                            </button>
                          )}
                        </div>
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <td className="border border-slate-300 bg-slate-100 px-2.5 py-1 font-semibold">Container no</td>
                    <td className="border border-slate-300 bg-slate-100" />
                    {plTrials.map((t, idx) => (
                      <td key={idx} className={`border border-slate-300 p-0 ${canEdit ? 'bg-sky-50/40' : 'bg-white'}`}>
                        <input
                          className={textInputCls}
                          disabled={!canEdit}
                          data-sheet="pl"
                          data-col={idx}
                          data-row={0}
                          onKeyDown={(e) => handleCellKey(e, 'pl', idx, 0)}
                          value={t.containerId}
                          onChange={(e) => updatePl(idx, { containerId: e.target.value })}
                        />
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <td className="border border-slate-300 bg-slate-100 px-2.5 py-1 font-semibold">Mass of wet soil+container</td>
                    <td className="border border-slate-300 bg-slate-50 px-2 py-1 text-center font-semibold">g</td>
                    {plTrials.map((t, idx) => (
                      <td key={idx} className={`border border-slate-300 p-0 ${canEdit ? 'bg-sky-50/40' : 'bg-white'}`}>
                        <NumInput
                          className={numInputCls}
                          disabled={!canEdit}
                          data-sheet="pl"
                          data-col={idx}
                          data-row={1}
                          onKeyDown={(e) => handleCellKey(e, 'pl', idx, 1)}
                          value={t.wetSoilPlusContainerG}
                          onChangeNumber={(n) => updatePl(idx, { wetSoilPlusContainerG: n })}
                        />
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <td className="border border-slate-300 bg-slate-100 px-2.5 py-1 font-semibold">Mass of dry soil+container</td>
                    <td className="border border-slate-300 bg-slate-50 px-2 py-1 text-center font-semibold">g</td>
                    {plTrials.map((t, idx) => (
                      <td key={idx} className={`border border-slate-300 p-0 ${canEdit ? 'bg-sky-50/40' : 'bg-white'}`}>
                        <NumInput
                          className={numInputCls}
                          disabled={!canEdit}
                          data-sheet="pl"
                          data-col={idx}
                          data-row={2}
                          onKeyDown={(e) => handleCellKey(e, 'pl', idx, 2)}
                          value={t.drySoilPlusContainerG}
                          onChangeNumber={(n) => updatePl(idx, { drySoilPlusContainerG: n })}
                        />
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <td className="border border-slate-300 bg-slate-100 px-2.5 py-1 font-semibold">Mass of container</td>
                    <td className="border border-slate-300 bg-slate-50 px-2 py-1 text-center font-semibold">g</td>
                    {plTrials.map((t, idx) => (
                      <td key={idx} className={`border border-slate-300 p-0 ${canEdit ? 'bg-sky-50/40' : 'bg-white'}`}>
                        <NumInput
                          className={numInputCls}
                          disabled={!canEdit}
                          data-sheet="pl"
                          data-col={idx}
                          data-row={3}
                          onKeyDown={(e) => handleCellKey(e, 'pl', idx, 3)}
                          value={t.containerMassG}
                          onChangeNumber={(n) => updatePl(idx, { containerMassG: n })}
                        />
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <td className="border border-slate-300 bg-slate-50 px-2.5 py-1">Mass of moisture</td>
                    <td className="border border-slate-300 bg-slate-50 px-2 py-1 text-center">g</td>
                    {live.plCalcs.map((c, idx) => (
                      <td key={idx} className="border border-slate-300 bg-white px-2.5 py-1 text-right font-mono">
                        {c.water != null ? c.water.toFixed(1) : '—'}
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <td className="border border-slate-300 bg-slate-50 px-2.5 py-1">Mass of dry soil</td>
                    <td className="border border-slate-300 bg-slate-50 px-2 py-1 text-center">g</td>
                    {live.plCalcs.map((c, idx) => (
                      <td key={idx} className="border border-slate-300 bg-white px-2.5 py-1 text-right font-mono">
                        {c.dry != null ? c.dry.toFixed(1) : '—'}
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <td className="border border-slate-300 bg-slate-50 px-2.5 py-1 font-semibold">Moisture content</td>
                    <td className="border border-slate-300 bg-slate-50 px-2 py-1 text-center font-semibold">%</td>
                    {live.plCalcs.map((c, idx) => (
                      <td key={idx} className="border border-slate-300 bg-white px-2.5 py-1 text-right font-mono font-semibold">
                        {c.w != null ? c.w.toFixed(1) : '—'}
                      </td>
                    ))}
                  </tr>
                  <tr className="bg-slate-100 font-bold text-slate-900">
                    <td className="border border-slate-400 px-2.5 py-1.5" colSpan={2}>
                      Average (Plastic Limit)
                    </td>
                    <td className="border border-slate-400 px-2.5 py-1.5 text-center font-mono" colSpan={plTrials.length}>
                      {live.avgPl != null ? live.avgPl.toFixed(1) : '—'}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>

            {/* LIQUID LIMIT SECTION */}
            {method === 'CONE_PENETROMETER' ? (
              <div>
                <div className="mb-1.5 flex items-center justify-between">
                  <span className="text-xs font-bold uppercase tracking-wider text-slate-700">
                    Liquid Limit — Cone Penetrometer (BS EN ISO 17892-12)
                  </span>
                  {canEdit && (
                    <button
                      className="btn-secondary btn-sm"
                      onClick={() =>
                        setConePoints((p) => [
                          ...p,
                          { readings: [emptyConeReading(`P${p.length + 1}A`), emptyConeReading(`P${p.length + 1}B`)] }
                        ])
                      }
                    >
                      <Plus className="h-3.5 w-3.5" /> Add cone point pair
                    </button>
                  )}
                </div>
                <table className="w-full border-collapse border border-slate-400 text-xs">
                  <thead>
                    <tr className="bg-slate-200/70 text-center font-bold text-slate-900">
                      <th className="border border-slate-400 px-2 py-1" colSpan={flatConeCols.length + 2}>
                        LIQUID LIMIT
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <td className="w-56 border border-slate-300 bg-slate-100 px-2.5 py-1 font-semibold">Initial Dial reading</td>
                      <td className="w-10 border border-slate-300 bg-slate-100" />
                      {flatConeCols.map(({ pIdx, rIdx, r }, cIdx) => (
                        <td key={`${pIdx}-${rIdx}`} className={`border border-slate-300 p-0 ${canEdit ? 'bg-sky-50/40' : 'bg-white'}`}>
                          <NumInput
                            className={numInputCls}
                            disabled={!canEdit}
                            data-sheet="cone"
                            data-col={cIdx}
                            data-row={0}
                            onKeyDown={(e) => handleCellKey(e, 'cone', cIdx, 0)}
                            value={r.initialDialMm}
                            onChangeNumber={(n) => updateCone(pIdx, rIdx, { initialDialMm: n })}
                          />
                        </td>
                      ))}
                    </tr>
                    <tr>
                      <td className="border border-slate-300 bg-slate-100 px-2.5 py-1 font-semibold">Final Dial reading</td>
                      <td className="border border-slate-300 bg-slate-100" />
                      {flatConeCols.map(({ pIdx, rIdx, r }, cIdx) => (
                        <td key={`${pIdx}-${rIdx}`} className={`border border-slate-300 p-0 ${canEdit ? 'bg-sky-50/40' : 'bg-white'}`}>
                          <NumInput
                            className={numInputCls}
                            disabled={!canEdit}
                            data-sheet="cone"
                            data-col={cIdx}
                            data-row={1}
                            onKeyDown={(e) => handleCellKey(e, 'cone', cIdx, 1)}
                            value={r.finalDialMm}
                            onChangeNumber={(n) => updateCone(pIdx, rIdx, { finalDialMm: n })}
                          />
                        </td>
                      ))}
                    </tr>
                    <tr>
                      <td className="border border-slate-300 bg-slate-50 px-2.5 py-1 font-semibold">Final Penetration</td>
                      <td className="border border-slate-300 bg-slate-50 px-2 py-1 text-center">mm</td>
                      {flatConeCols.map(({ pIdx, rIdx, eval: ev }) => (
                        <td key={`${pIdx}-${rIdx}`} className="border border-slate-300 bg-white px-2 py-1 text-right font-mono">
                          {ev?.pen != null ? ev.pen.toFixed(2) : '—'}
                        </td>
                      ))}
                    </tr>
                    <tr className="bg-slate-50 font-bold text-slate-900">
                      <td className="border border-slate-400 px-2.5 py-1.5" colSpan={2}>
                        Average Final Penetration
                      </td>
                      {conePoints.map((pt, pIdx) => (
                        <td key={pIdx} colSpan={pt.readings.length} className="border border-slate-400 px-2 py-1 text-center font-mono">
                          {live.coneEval[pIdx]?.avgPen != null ? live.coneEval[pIdx].avgPen!.toFixed(2) : '—'}
                        </td>
                      ))}
                    </tr>
                    <tr>
                      <td className="border border-slate-300 bg-slate-100 px-2.5 py-1 font-semibold">Container no</td>
                      <td className="border border-slate-300 bg-slate-100" />
                      {flatConeCols.map(({ pIdx, rIdx, r }, cIdx) => (
                        <td key={`${pIdx}-${rIdx}`} className={`border border-slate-300 p-0 ${canEdit ? 'bg-sky-50/40' : 'bg-white'}`}>
                          <input
                            className={textInputCls}
                            disabled={!canEdit}
                            data-sheet="cone"
                            data-col={cIdx}
                            data-row={2}
                            onKeyDown={(e) => handleCellKey(e, 'cone', cIdx, 2)}
                            value={r.containerId}
                            onChange={(e) => updateCone(pIdx, rIdx, { containerId: e.target.value })}
                          />
                        </td>
                      ))}
                    </tr>
                    <tr>
                      <td className="border border-slate-300 bg-slate-100 px-2.5 py-1 font-semibold">Mass of wet soil+container</td>
                      <td className="border border-slate-300 bg-slate-50 px-2 py-1 text-center font-semibold">g</td>
                      {flatConeCols.map(({ pIdx, rIdx, r }, cIdx) => (
                        <td key={`${pIdx}-${rIdx}`} className={`border border-slate-300 p-0 ${canEdit ? 'bg-sky-50/40' : 'bg-white'}`}>
                          <NumInput
                            className={numInputCls}
                            disabled={!canEdit}
                            data-sheet="cone"
                            data-col={cIdx}
                            data-row={3}
                            onKeyDown={(e) => handleCellKey(e, 'cone', cIdx, 3)}
                            value={r.wetSoilPlusContainerG}
                            onChangeNumber={(n) => updateCone(pIdx, rIdx, { wetSoilPlusContainerG: n })}
                          />
                        </td>
                      ))}
                    </tr>
                    <tr>
                      <td className="border border-slate-300 bg-slate-100 px-2.5 py-1 font-semibold">Mass of dry soil+container</td>
                      <td className="border border-slate-300 bg-slate-50 px-2 py-1 text-center font-semibold">g</td>
                      {flatConeCols.map(({ pIdx, rIdx, r }, cIdx) => (
                        <td key={`${pIdx}-${rIdx}`} className={`border border-slate-300 p-0 ${canEdit ? 'bg-sky-50/40' : 'bg-white'}`}>
                          <NumInput
                            className={numInputCls}
                            disabled={!canEdit}
                            data-sheet="cone"
                            data-col={cIdx}
                            data-row={4}
                            onKeyDown={(e) => handleCellKey(e, 'cone', cIdx, 4)}
                            value={r.drySoilPlusContainerG}
                            onChangeNumber={(n) => updateCone(pIdx, rIdx, { drySoilPlusContainerG: n })}
                          />
                        </td>
                      ))}
                    </tr>
                    <tr>
                      <td className="border border-slate-300 bg-slate-100 px-2.5 py-1 font-semibold">Mass of container</td>
                      <td className="border border-slate-300 bg-slate-50 px-2 py-1 text-center font-semibold">g</td>
                      {flatConeCols.map(({ pIdx, rIdx, r }, cIdx) => (
                        <td key={`${pIdx}-${rIdx}`} className={`border border-slate-300 p-0 ${canEdit ? 'bg-sky-50/40' : 'bg-white'}`}>
                          <NumInput
                            className={numInputCls}
                            disabled={!canEdit}
                            data-sheet="cone"
                            data-col={cIdx}
                            data-row={5}
                            onKeyDown={(e) => handleCellKey(e, 'cone', cIdx, 5)}
                            value={r.containerMassG}
                            onChangeNumber={(n) => updateCone(pIdx, rIdx, { containerMassG: n })}
                          />
                        </td>
                      ))}
                    </tr>
                    <tr>
                      <td className="border border-slate-300 bg-slate-50 px-2.5 py-1">Mass of moisture</td>
                      <td className="border border-slate-300 bg-slate-50 px-2 py-1 text-center">g</td>
                      {flatConeCols.map(({ pIdx, rIdx, eval: ev }) => (
                        <td key={`${pIdx}-${rIdx}`} className="border border-slate-300 bg-white px-2 py-1 text-right font-mono">
                          {ev?.water != null ? ev.water.toFixed(1) : '—'}
                        </td>
                      ))}
                    </tr>
                    <tr>
                      <td className="border border-slate-300 bg-slate-50 px-2.5 py-1">Mass of dry soil</td>
                      <td className="border border-slate-300 bg-slate-50 px-2 py-1 text-center">g</td>
                      {flatConeCols.map(({ pIdx, rIdx, eval: ev }) => (
                        <td key={`${pIdx}-${rIdx}`} className="border border-slate-300 bg-white px-2 py-1 text-right font-mono">
                          {ev?.dry != null ? ev.dry.toFixed(1) : '—'}
                        </td>
                      ))}
                    </tr>
                    <tr>
                      <td className="border border-slate-300 bg-slate-50 px-2.5 py-1 font-semibold">Moisture content</td>
                      <td className="border border-slate-300 bg-slate-50 px-2 py-1 text-center font-semibold">%</td>
                      {flatConeCols.map(({ pIdx, rIdx, eval: ev }) => (
                        <td key={`${pIdx}-${rIdx}`} className="border border-slate-300 bg-white px-2 py-1 text-right font-mono font-semibold">
                          {ev?.w != null ? ev.w.toFixed(1) : '—'}
                        </td>
                      ))}
                    </tr>
                    <tr className="bg-slate-100 font-bold text-slate-900">
                      <td className="border border-slate-400 px-2.5 py-1.5" colSpan={2}>
                        Average Moisture Content
                      </td>
                      {conePoints.map((pt, pIdx) => (
                        <td key={pIdx} colSpan={pt.readings.length} className="border border-slate-400 px-2 py-1.5 text-center font-mono">
                          {live.coneEval[pIdx]?.avgW != null ? live.coneEval[pIdx].avgW!.toFixed(2) : '—'}
                        </td>
                      ))}
                    </tr>
                  </tbody>
                </table>
              </div>
            ) : (
              <div>
                <div className="mb-1.5 flex items-center justify-between">
                  <span className="text-xs font-bold uppercase tracking-wider text-slate-700">
                    Liquid Limit — Casagrande Percussion
                  </span>
                  {canEdit && (
                    <button
                      className="btn-secondary btn-sm"
                      onClick={() =>
                        setLlTrials((p) => [
                          ...p,
                          { containerId: `LL${p.length + 1}`, blows: 25, containerMassG: 20, wetSoilPlusContainerG: 0, drySoilPlusContainerG: 0 }
                        ])
                      }
                    >
                      <Plus className="h-3.5 w-3.5" /> Add LL column
                    </button>
                  )}
                </div>
                <table className="w-full border-collapse border border-slate-400 text-xs">
                  <thead>
                    <tr className="bg-slate-200/70 text-center font-bold text-slate-900">
                      <th className="border border-slate-400 px-2 py-1" colSpan={llTrials.length + 2}>
                        CASAGRANDE LIQUID LIMIT
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <td className="w-56 border border-slate-300 bg-slate-100 px-2.5 py-1 font-semibold">Container no</td>
                      <td className="w-10 border border-slate-300 bg-slate-100" />
                      {llTrials.map((t, idx) => (
                        <td key={idx} className={`border border-slate-300 p-0 ${canEdit ? 'bg-sky-50/40' : 'bg-white'}`}>
                          <input
                            className={textInputCls}
                            disabled={!canEdit}
                            data-sheet="casa"
                            data-col={idx}
                            data-row={0}
                            onKeyDown={(e) => handleCellKey(e, 'casa', idx, 0)}
                            value={t.containerId}
                            onChange={(e) => updateLl(idx, { containerId: e.target.value })}
                          />
                        </td>
                      ))}
                    </tr>
                    <tr>
                      <td className="border border-slate-300 bg-slate-100 px-2.5 py-1 font-semibold">Blows (N)</td>
                      <td className="border border-slate-300 bg-slate-100" />
                      {llTrials.map((t, idx) => (
                        <td key={idx} className={`border border-slate-300 p-0 ${canEdit ? 'bg-sky-50/40' : 'bg-white'}`}>
                          <NumInput
                            className={numInputCls}
                            disabled={!canEdit}
                            data-sheet="casa"
                            data-col={idx}
                            data-row={1}
                            onKeyDown={(e) => handleCellKey(e, 'casa', idx, 1)}
                            value={t.blows}
                            onChangeNumber={(n) => updateLl(idx, { blows: n })}
                          />
                        </td>
                      ))}
                    </tr>
                    <tr>
                      <td className="border border-slate-300 bg-slate-100 px-2.5 py-1 font-semibold">Mass of wet soil+container</td>
                      <td className="border border-slate-300 bg-slate-50 px-2 py-1 text-center">g</td>
                      {llTrials.map((t, idx) => (
                        <td key={idx} className={`border border-slate-300 p-0 ${canEdit ? 'bg-sky-50/40' : 'bg-white'}`}>
                          <NumInput
                            className={numInputCls}
                            disabled={!canEdit}
                            data-sheet="casa"
                            data-col={idx}
                            data-row={2}
                            onKeyDown={(e) => handleCellKey(e, 'casa', idx, 2)}
                            value={t.wetSoilPlusContainerG}
                            onChangeNumber={(n) => updateLl(idx, { wetSoilPlusContainerG: n })}
                          />
                        </td>
                      ))}
                    </tr>
                    <tr>
                      <td className="border border-slate-300 bg-slate-100 px-2.5 py-1 font-semibold">Mass of dry soil+container</td>
                      <td className="border border-slate-300 bg-slate-50 px-2 py-1 text-center">g</td>
                      {llTrials.map((t, idx) => (
                        <td key={idx} className={`border border-slate-300 p-0 ${canEdit ? 'bg-sky-50/40' : 'bg-white'}`}>
                          <NumInput
                            className={numInputCls}
                            disabled={!canEdit}
                            data-sheet="casa"
                            data-col={idx}
                            data-row={3}
                            onKeyDown={(e) => handleCellKey(e, 'casa', idx, 3)}
                            value={t.drySoilPlusContainerG}
                            onChangeNumber={(n) => updateLl(idx, { drySoilPlusContainerG: n })}
                          />
                        </td>
                      ))}
                    </tr>
                    <tr>
                      <td className="border border-slate-300 bg-slate-100 px-2.5 py-1 font-semibold">Mass of container</td>
                      <td className="border border-slate-300 bg-slate-50 px-2 py-1 text-center">g</td>
                      {llTrials.map((t, idx) => (
                        <td key={idx} className={`border border-slate-300 p-0 ${canEdit ? 'bg-sky-50/40' : 'bg-white'}`}>
                          <NumInput
                            className={numInputCls}
                            disabled={!canEdit}
                            data-sheet="casa"
                            data-col={idx}
                            data-row={4}
                            onKeyDown={(e) => handleCellKey(e, 'casa', idx, 4)}
                            value={t.containerMassG}
                            onChangeNumber={(n) => updateLl(idx, { containerMassG: n })}
                          />
                        </td>
                      ))}
                    </tr>
                    <tr>
                      <td className="border border-slate-300 bg-slate-50 px-2.5 py-1 font-semibold">Moisture content</td>
                      <td className="border border-slate-300 bg-slate-50 px-2 py-1 text-center font-semibold">%</td>
                      {llTrials.map((t, idx) => {
                        const w = evalMoisture(t).w
                        return (
                          <td key={idx} className="border border-slate-300 bg-white px-2.5 py-1 text-right font-mono font-semibold">
                            {w != null ? w.toFixed(1) : '—'}
                          </td>
                        )
                      })}
                    </tr>
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Live Chart */}
      {!nonPlastic && method === 'CONE_PENETROMETER' && live.coneChartData.length >= 2 && (
        <div className="card p-4">
          <div className="mb-2 flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wide text-slate-700">
              Penetration Vs Moisture Content
            </span>
            {live.slope != null && live.intercept != null && (
              <span className="font-mono text-xs text-slate-700">
                y = {live.slope.toFixed(4)}x {live.intercept >= 0 ? `+ ${live.intercept.toFixed(4)}` : `- ${Math.abs(live.intercept).toFixed(4)}`}
                {live.r2 != null ? `  (R² = ${live.r2.toFixed(4)})` : ''}
              </span>
            )}
          </div>
          <div className="h-64 rounded border border-slate-300 p-3">
            <ResponsiveContainer>
              <ComposedChart data={live.coneChartData} margin={{ top: 10, right: 20, bottom: 20, left: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis
                  dataKey="moisturePct"
                  type="number"
                  domain={['auto', 'auto']}
                  tick={{ fontSize: 11 }}
                  label={{ value: 'Moisture content %', position: 'insideBottom', offset: -10, fontSize: 11 }}
                />
                <YAxis
                  domain={[14, 24]}
                  tick={{ fontSize: 11 }}
                  label={{ value: 'Penetration (mm)', angle: -90, position: 'insideLeft', fontSize: 11 }}
                />
                <Tooltip />
                <ReferenceLine y={20} stroke="#ea580c" strokeWidth={1.5} />
                {live.ll != null && <ReferenceLine x={live.ll} stroke="#ea580c" strokeWidth={1.5} />}
                <Line type="linear" dataKey="fittedMm" name="Regression line" stroke="#0f172a" strokeWidth={2} dot={false} />
                <Scatter dataKey="penetrationMm" name="Measured avg" fill="#2563eb" />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}

      {!nonPlastic && method === 'CASAGRANDE' && live.casagrandeCurve.length >= 2 && (
        <div className="card p-4">
          <div className="mb-2 text-xs font-bold uppercase tracking-wide text-slate-700">Casagrande Flow Curve</div>
          <div className="h-60 rounded border border-slate-300 p-3">
            <ResponsiveContainer>
              <LineChart data={live.casagrandeCurve} margin={{ top: 10, right: 20, bottom: 20, left: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis
                  dataKey="blows"
                  type="number"
                  scale="log"
                  domain={['dataMin', 'dataMax']}
                  tick={{ fontSize: 11 }}
                  label={{ value: 'Number of blows (log scale)', position: 'insideBottom', offset: -10, fontSize: 11 }}
                />
                <YAxis
                  domain={['auto', 'auto']}
                  tick={{ fontSize: 11 }}
                  label={{ value: 'Moisture (%)', angle: -90, position: 'insideLeft', fontSize: 11 }}
                />
                <Tooltip />
                <ReferenceLine x={25} stroke="#94a3b8" strokeDasharray="3 3" />
                <Line type="monotone" dataKey="fittedPct" name="Fitted flow line" stroke="#2f6fd6" strokeWidth={2} dot={false} />
                <Line type="monotone" dataKey="moisturePct" name="Measured" stroke="transparent" dot={{ r: 4, fill: '#0f172a' }} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}

      {/* Bottom 2-side Excel Summary & Linear Shrinkage Grid (matches HEL/TF/1-B) */}
      <div className="card overflow-hidden p-4">
        <table className="w-full border-collapse border border-slate-400 text-xs">
          <tbody>
            <tr>
              <td className="w-60 border border-slate-300 bg-slate-100 px-2.5 py-1.5 font-semibold">
                <div>As received / washed on 425 µm sieve (% passing 425 µm)</div>
                {linkedSievePassing425 && (
                  <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] font-normal">
                    {Number(pctPassing425Um) === linkedSievePassing425.pctPassing425Um ? (
                      <span className="text-emerald-700">
                        Auto-filled from Sieve {linkedSievePassing425.sieveTestReference}
                        {linkedSievePassing425.locationName ? ` (${linkedSievePassing425.locationName})` : ''} · editable
                      </span>
                    ) : (
                      <>
                        <span className="text-slate-500">
                          Linked Sieve {linkedSievePassing425.sieveTestReference}: {linkedSievePassing425.pctPassing425Um}%
                        </span>
                        {canEdit && (
                          <button
                            type="button"
                            className="font-medium text-brand-700 hover:underline"
                            onClick={() => setPctPassing425Um(String(linkedSievePassing425.pctPassing425Um))}
                          >
                            Sync from Sieve
                          </button>
                        )}
                      </>
                    )}
                  </div>
                )}
              </td>
              <td className={`w-28 border border-slate-300 p-0 ${canEdit ? 'bg-sky-50/40' : 'bg-white'}`}>
                <NumInput
                  className={numInputCls}
                  disabled={!canEdit}
                  placeholder="% passing 0.425 mm"
                  data-sheet="sum"
                  data-col={0}
                  data-row={0}
                  onKeyDown={(e) => handleCellKey(e, 'sum', 0, 0)}
                  value={pctPassing425Um}
                  onChangeText={(v) => setPctPassing425Um(v)}
                />
              </td>
              <td className="w-60 border border-slate-300 bg-slate-100 px-2.5 py-1.5 font-semibold">Mould No.</td>
              <td className={`w-32 border border-slate-300 p-0 ${canEdit ? 'bg-sky-50/40' : 'bg-white'}`}>
                <input
                  className={textInputCls}
                  disabled={!canEdit}
                  placeholder="e.g. 007"
                  data-sheet="sum"
                  data-col={1}
                  data-row={0}
                  onKeyDown={(e) => handleCellKey(e, 'sum', 1, 0)}
                  value={mouldNo}
                  onChange={(e) => setMouldNo(e.target.value)}
                />
              </td>
            </tr>
            <tr>
              <td className="border border-slate-300 bg-slate-100 px-2.5 py-1.5 font-semibold">Liquid Limit, LL (%)</td>
              <td className="border border-slate-300 bg-white px-2.5 py-1.5 text-center font-mono font-bold text-slate-900">
                {nonPlastic ? 'NP' : live.ll != null ? live.ll.toFixed(1) : '—'}
              </td>
              <td className="border border-slate-300 bg-slate-100 px-2.5 py-1.5 font-semibold">
                Initial length of specimen (mm)
              </td>
              <td className={`border border-slate-300 p-0 ${canEdit ? 'bg-sky-50/40' : 'bg-white'}`}>
                <NumInput
                  className={numInputCls}
                  disabled={!canEdit}
                  data-sheet="sum"
                  data-col={1}
                  data-row={1}
                  onKeyDown={(e) => handleCellKey(e, 'sum', 1, 1)}
                  value={initialLengthMm}
                  onChangeText={(v) => setInitialLengthMm(v)}
                />
              </td>
            </tr>
            <tr>
              <td className="border border-slate-300 bg-slate-100 px-2.5 py-1.5 font-semibold">Plastic Limit, PL (%)</td>
              <td className="border border-slate-300 bg-white px-2.5 py-1.5 text-center font-mono font-bold text-slate-900">
                {nonPlastic ? 'NP' : live.avgPl != null ? live.avgPl.toFixed(1) : '—'}
              </td>
              <td className="border border-slate-300 bg-slate-100 px-2.5 py-1.5 font-semibold">
                Final length of specimen (mm)
              </td>
              <td className={`border border-slate-300 p-0 ${canEdit ? 'bg-sky-50/40' : 'bg-white'}`}>
                <NumInput
                  className={numInputCls}
                  disabled={!canEdit}
                  placeholder="e.g. 126.5"
                  data-sheet="sum"
                  data-col={1}
                  data-row={2}
                  onKeyDown={(e) => handleCellKey(e, 'sum', 1, 2)}
                  value={finalLengthMm}
                  onChangeText={(v) => setFinalLengthMm(v)}
                />
              </td>
            </tr>
            <tr>
              <td className="border border-slate-300 bg-slate-100 px-2.5 py-1.5 font-semibold">Plasticity Index, PI (%)</td>
              <td className="border border-slate-300 bg-white px-2.5 py-1.5 text-center font-mono font-bold text-slate-900">
                {nonPlastic ? 'NP' : live.pi != null ? live.pi.toFixed(1) : '—'}
              </td>
              <td className="border border-slate-300 bg-slate-100 px-2.5 py-1.5 font-semibold">Linear shrinkage (%)</td>
              <td className="border border-slate-300 bg-white px-2.5 py-1.5 text-center font-mono font-bold text-slate-900">
                {live.ls != null ? live.ls.toFixed(1) : '—'}
              </td>
            </tr>
            <tr>
              <td className="border border-slate-400 bg-slate-100 px-2.5 py-1.5 font-semibold">
                Plastic Modulus (PI × % passing 425 µm)
              </td>
              <td className="border border-slate-400 bg-white px-2.5 py-1.5 text-center font-mono font-bold text-slate-900">
                {live.plasticModulus ?? '—'}
              </td>
              <td className="border border-slate-400 bg-slate-100 px-2.5 py-1.5 font-semibold">
                Shrinkage Product (LS × % &lt; 425 µm)
              </td>
              <td className="border border-slate-400 bg-white px-2.5 py-1.5 text-center font-mono font-bold text-slate-900">
                {live.shrinkageProduct ?? '—'}
              </td>
            </tr>
          </tbody>
        </table>

        {result && (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
            <span>{result.classificationNote}</span>
            {result.uscsPlasticityClass && (
              <span>
                Plasticity chart: <StatusBadge tone="blue">{result.uscsPlasticityClass}</StatusBadge>
              </span>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
