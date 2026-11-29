import { useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { Plus, Trash2 } from 'lucide-react'
import type {
  AggregateSgResult,
  CoarseAggSgRawInput,
  CoarseAggSgTrialInput,
  FineAggSgRawInput,
  FineAggSgTrialInput
} from '@shared/lab'
import { toStr } from '../../hooks'
import { StatusBadge } from '../../components/ui'

export const DEFAULT_FINE_AGG_SG: FineAggSgRawInput = {
  sampleDescription: '',
  trials: [
    { trialId: 'T1', ovenDryMassAG: 492, ssdMassBG: 500, pycnometerWaterMassCG: 650, pycnometerSampleWaterMassDG: 960, waterTempC: 23 },
    { trialId: 'T2', ovenDryMassAG: 492, ssdMassBG: 500, pycnometerWaterMassCG: 650, pycnometerSampleWaterMassDG: 960, waterTempC: 23 }
  ]
}

export const DEFAULT_COARSE_AGG_SG: CoarseAggSgRawInput = {
  sampleDescription: 'Sample 3',
  method: 'WIRE_BASKET',
  source: '',
  materialDescription: '',
  trials: [
    {
      trialId: 'Test 1',
      ssdMassInAirBG: 1801.9,
      basketSampleInWaterBG: 1416.5,
      emptyBasketInWaterCG: 287.8,
      ovenDryMassInAirAG: 1798.2,
      apparentMassInWaterCG: 1128.7,
      waterTempC: 23
    },
    {
      trialId: 'Test 2',
      ssdMassInAirBG: 1810.9,
      basketSampleInWaterBG: 1417.5,
      emptyBasketInWaterCG: 287.8,
      ovenDryMassInAirAG: 1807.2,
      apparentMassInWaterCG: 1129.7,
      waterTempC: 23
    }
  ]
}

export function AggregateSgAbsorptionPanel({
  kind,
  initialInput,
  result,
  canEdit,
  busy,
  onSave
}: {
  kind: 'FINE' | 'COARSE'
  initialInput: FineAggSgRawInput | CoarseAggSgRawInput | null
  result: AggregateSgResult | null
  canEdit: boolean
  busy: boolean
  onSave: (input: FineAggSgRawInput | CoarseAggSgRawInput) => Promise<void>
}) {
  const gridRef = useRef<HTMLDivElement>(null)
  const initCoarse = kind === 'COARSE' ? (initialInput as CoarseAggSgRawInput | null) : null
  const [sampleDescription, setSampleDescription] = useState(initialInput?.sampleDescription ?? (kind === 'COARSE' ? DEFAULT_COARSE_AGG_SG.sampleDescription : ''))
  const [coarseMethod, setCoarseMethod] = useState<'WIRE_BASKET' | 'VESSEL'>(initCoarse?.method ?? 'WIRE_BASKET')
  const [source, setSource] = useState(initCoarse?.source ?? '')
  const [materialDescription, setMaterialDescription] = useState(initCoarse?.materialDescription ?? '')
  const [fineTrials, setFineTrials] = useState<FineAggSgTrialInput[]>(() =>
    kind === 'FINE' && initialInput ? (initialInput as FineAggSgRawInput).trials : DEFAULT_FINE_AGG_SG.trials
  )
  const [coarseTrials, setCoarseTrials] = useState<CoarseAggSgTrialInput[]>(() => {
    const base = kind === 'COARSE' && initialInput ? (initialInput as CoarseAggSgRawInput).trials : DEFAULT_COARSE_AGG_SG.trials
    return base.map((t) => ({
      ...t,
      basketSampleInWaterBG: t.basketSampleInWaterBG ?? t.apparentMassInWaterCG,
      emptyBasketInWaterCG: t.emptyBasketInWaterCG ?? 0
    }))
  })

  const live = useMemo(() => {
    if (kind === 'FINE') {
      const rows = fineTrials.map((t) => {
        const db = t.ssdMassBG + t.pycnometerWaterMassCG - t.pycnometerSampleWaterMassDG
        const da = t.ovenDryMassAG + t.pycnometerWaterMassCG - t.pycnometerSampleWaterMassDG
        const ok = t.ovenDryMassAG > 0 && t.ssdMassBG >= t.ovenDryMassAG && db > 0 && da > 0
        return {
          od: ok ? t.ovenDryMassAG / db : null,
          ssd: ok ? t.ssdMassBG / db : null,
          app: ok ? t.ovenDryMassAG / da : null,
          abs: ok ? ((t.ssdMassBG - t.ovenDryMassAG) / t.ovenDryMassAG) * 100 : null
        }
      })
      const avg = (arr: (number | null)[]) => {
        const v = arr.filter((x): x is number => x != null)
        return v.length > 0 ? v.reduce((a, b) => a + b, 0) / v.length : null
      }
      return { rows, avgOd: avg(rows.map((r) => r.od)), avgSsd: avg(rows.map((r) => r.ssd)), avgApp: avg(rows.map((r) => r.app)), avgAbs: avg(rows.map((r) => r.abs)) }
    }
    const rows = coarseTrials.map((t) => {
      const bVal = t.basketSampleInWaterBG ?? t.apparentMassInWaterCG
      const cVal = t.emptyBasketInWaterCG ?? 0
      const submerged = bVal - cVal
      const a = t.ssdMassInAirBG
      const d = t.ovenDryMassInAirAG
      const db = a - submerged
      const da = d - submerged
      const ok = d > 0 && a >= d && db > 0 && da > 0
      return {
        od: ok ? d / db : null,
        ssd: ok ? a / db : null,
        app: ok ? d / da : null,
        abs: ok ? ((a - d) / d) * 100 : null
      }
    })
    const avg = (arr: (number | null)[]) => {
      const v = arr.filter((x): x is number => x != null)
      return v.length > 0 ? v.reduce((a, b) => a + b, 0) / v.length : null
    }
    return {
      rows,
      avgA: avg(coarseTrials.map((t) => t.ssdMassInAirBG)),
      avgB: avg(coarseTrials.map((t) => t.basketSampleInWaterBG ?? t.apparentMassInWaterCG)),
      avgC: avg(coarseTrials.map((t) => t.emptyBasketInWaterCG ?? 0)),
      avgD: avg(coarseTrials.map((t) => t.ovenDryMassInAirAG)),
      avgOd: avg(rows.map((r) => r.od)),
      avgSsd: avg(rows.map((r) => r.ssd)),
      avgApp: avg(rows.map((r) => r.app)),
      avgAbs: avg(rows.map((r) => r.abs))
    }
  }, [kind, fineTrials, coarseTrials])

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

  const numCls =
    'w-full h-7 bg-transparent px-2 text-right font-mono text-xs text-slate-900 outline-none focus:bg-white focus:ring-2 focus:ring-inset focus:ring-brand-600'
  const txtCls =
    'w-full h-7 bg-transparent px-2 text-center font-mono text-xs text-slate-900 outline-none focus:bg-white focus:ring-2 focus:ring-inset focus:ring-brand-600'

  if (kind === 'COARSE') {
    const isVessel = coarseMethod === 'VESSEL'
    const updateCoarse = (idx: number, patch: Partial<CoarseAggSgTrialInput>) =>
      setCoarseTrials((p) =>
        p.map((x, i) => {
          if (i !== idx) return x
          const merged = { ...x, ...patch }
          const bVal = merged.basketSampleInWaterBG ?? merged.apparentMassInWaterCG
          const cVal = merged.emptyBasketInWaterCG ?? 0
          return { ...merged, apparentMassInWaterCG: Math.max(0, bVal - cVal) }
        })
      )
    const handleCoarseSave = () => {
      void onSave({
        sampleDescription,
        method: coarseMethod,
        source,
        materialDescription,
        trials: coarseTrials.map((t) => {
          const bVal = t.basketSampleInWaterBG ?? t.apparentMassInWaterCG
          const cVal = t.emptyBasketInWaterCG ?? 0
          return { ...t, apparentMassInWaterCG: Math.max(0, bVal - cVal) }
        })
      })
    }

    return (
      <div ref={gridRef} className="space-y-4">
        <div className="card space-y-4 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-sm font-bold tracking-wide text-slate-900">
                  SPECIFIC GRAVITY &amp; WATER ABSORPTION — REF : BS 812: PART 2: 1975 (HLE/TF/CA/4)
                </h3>
                <StatusBadge tone={result ? 'green' : 'blue'}>{result ? 'Calculated result stored' : 'Live worksheet'}</StatusBadge>
              </div>
              <p className="text-xs text-slate-500">
                Transposed Wire Basket / Vessel worksheet with BS 812 relative densities and water absorption (%).
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <select
                className="input h-8 py-1 text-xs"
                disabled={!canEdit}
                value={coarseMethod}
                onChange={(e) => setCoarseMethod(e.target.value as 'WIRE_BASKET' | 'VESSEL')}
              >
                <option value="WIRE_BASKET">Wire Basket</option>
                <option value="VESSEL">Vessel</option>
              </select>
              {canEdit && (
                <>
                  <button
                    type="button"
                    className="btn-secondary btn-sm"
                    onClick={() =>
                      setCoarseTrials((p) => [
                        ...p,
                        {
                          trialId: `Test ${p.length + 1}`,
                          ssdMassInAirBG: 0,
                          basketSampleInWaterBG: 0,
                          emptyBasketInWaterCG: p[0]?.emptyBasketInWaterCG ?? 0,
                          ovenDryMassInAirAG: 0,
                          apparentMassInWaterCG: 0,
                          waterTempC: 23
                        }
                      ])
                    }
                  >
                    <Plus className="h-3.5 w-3.5" /> Add test column
                  </button>
                  <button type="button" className="btn-primary btn-sm" disabled={busy} onClick={handleCoarseSave}>
                    Save raw measurements
                  </button>
                </>
              )}
            </div>
          </div>

          <table className="w-full border-collapse border border-slate-400 text-xs">
            <tbody>
              <tr>
                <td className="w-40 border border-slate-300 bg-slate-100 px-2.5 py-1.5 font-semibold">Sample Description</td>
                <td className={`border border-slate-300 p-0 ${canEdit ? 'bg-sky-50/40' : 'bg-white'}`}>
                  <input
                    className="h-7 w-full bg-transparent px-2 text-xs outline-none focus:bg-white focus:ring-2 focus:ring-inset focus:ring-brand-600"
                    disabled={!canEdit}
                    value={sampleDescription}
                    onChange={(e) => setSampleDescription(e.target.value)}
                  />
                </td>
                <td className="w-40 border border-slate-300 bg-slate-100 px-2.5 py-1.5 font-semibold">Material Description</td>
                <td className={`border border-slate-300 p-0 ${canEdit ? 'bg-sky-50/40' : 'bg-white'}`}>
                  <input
                    className="h-7 w-full bg-transparent px-2 text-xs outline-none focus:bg-white focus:ring-2 focus:ring-inset focus:ring-brand-600"
                    disabled={!canEdit}
                    value={materialDescription}
                    onChange={(e) => setMaterialDescription(e.target.value)}
                  />
                </td>
                <td className="w-28 border border-slate-300 bg-slate-100 px-2.5 py-1.5 font-semibold">Source</td>
                <td className={`border border-slate-300 p-0 ${canEdit ? 'bg-sky-50/40' : 'bg-white'}`}>
                  <input
                    className="h-7 w-full bg-transparent px-2 text-xs outline-none focus:bg-white focus:ring-2 focus:ring-inset focus:ring-brand-600"
                    disabled={!canEdit}
                    value={source}
                    onChange={(e) => setSource(e.target.value)}
                  />
                </td>
              </tr>
            </tbody>
          </table>

          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] border-collapse border border-slate-400 text-xs">
              <thead>
                <tr className="bg-slate-100 text-center font-bold">
                  <th className="w-80 border border-slate-400 px-2.5 py-1.5 text-left">
                    {isVessel ? 'Vessel' : 'Wire Basket'}
                  </th>
                  <th className="w-28 border border-slate-400 px-2 py-1.5">Symbol / Formula</th>
                  {coarseTrials.map((t, idx) => (
                    <th key={idx} className="min-w-[110px] border border-slate-400 p-0">
                      <div className="flex items-center justify-center px-1">
                        <input
                          className={`${txtCls} font-bold`}
                          disabled={!canEdit}
                          value={t.trialId}
                          onChange={(e) => updateCoarse(idx, { trialId: e.target.value })}
                        />
                        {canEdit && coarseTrials.length > 1 && (
                          <button
                            type="button"
                            className="pr-1 text-slate-400 hover:text-red-600"
                            onClick={() => setCoarseTrials((p) => p.filter((_, i) => i !== idx))}
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        )}
                      </div>
                    </th>
                  ))}
                  <th className="w-24 border border-slate-400 bg-slate-200 px-2 py-1.5">Mean</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td className="border border-slate-300 bg-slate-50 px-2.5 py-1 font-medium">
                    Mass of saturated surface-dry aggregate in air, g
                  </td>
                  <td className="border border-slate-300 text-center font-mono font-semibold">A</td>
                  {coarseTrials.map((t, idx) => (
                    <td key={idx} className={`border border-slate-300 p-0 ${canEdit ? 'bg-sky-50/40' : 'bg-white'}`}>
                      <input
                        className={txtCls}
                        type="number"
                        step="0.1"
                        min="0"
                        disabled={!canEdit}
                        data-col={idx}
                        data-row={0}
                        onKeyDown={(e) => handleKey(e, idx, 0)}
                        value={t.ssdMassInAirBG}
                        onChange={(e) => updateCoarse(idx, { ssdMassInAirBG: Number(e.target.value) })}
                      />
                    </td>
                  ))}
                  <td className="border border-slate-300 bg-slate-50 px-2 py-1 text-center font-mono font-semibold">
                    {live.avgA != null ? live.avgA.toFixed(1) : '—'}
                  </td>
                </tr>
                <tr>
                  <td className="border border-slate-300 bg-slate-50 px-2.5 py-1 font-medium">
                    {isVessel ? 'Mass of Vessel + sample filled with water, g' : 'Mass of basket + sample in water, g'}
                  </td>
                  <td className="border border-slate-300 text-center font-mono font-semibold">B</td>
                  {coarseTrials.map((t, idx) => (
                    <td key={idx} className={`border border-slate-300 p-0 ${canEdit ? 'bg-sky-50/40' : 'bg-white'}`}>
                      <input
                        className={txtCls}
                        type="number"
                        step="0.1"
                        min="0"
                        disabled={!canEdit}
                        data-col={idx}
                        data-row={1}
                        onKeyDown={(e) => handleKey(e, idx, 1)}
                        value={t.basketSampleInWaterBG ?? t.apparentMassInWaterCG}
                        onChange={(e) => updateCoarse(idx, { basketSampleInWaterBG: Number(e.target.value) })}
                      />
                    </td>
                  ))}
                  <td className="border border-slate-300 bg-slate-50 px-2 py-1 text-center font-mono font-semibold">
                    {live.avgB != null ? live.avgB.toFixed(1) : '—'}
                  </td>
                </tr>
                <tr>
                  <td className="border border-slate-300 bg-slate-50 px-2.5 py-1 font-medium">
                    {isVessel ? 'Mass of Vessel filled with water only, g' : 'Mass of empty basket in water, g'}
                  </td>
                  <td className="border border-slate-300 text-center font-mono font-semibold">C</td>
                  {coarseTrials.map((t, idx) => (
                    <td key={idx} className={`border border-slate-300 p-0 ${canEdit ? 'bg-sky-50/40' : 'bg-white'}`}>
                      <input
                        className={txtCls}
                        type="number"
                        step="0.1"
                        min="0"
                        disabled={!canEdit}
                        data-col={idx}
                        data-row={2}
                        onKeyDown={(e) => handleKey(e, idx, 2)}
                        value={t.emptyBasketInWaterCG ?? 0}
                        onChange={(e) => updateCoarse(idx, { emptyBasketInWaterCG: Number(e.target.value) })}
                      />
                    </td>
                  ))}
                  <td className="border border-slate-300 bg-slate-50 px-2 py-1 text-center font-mono font-semibold">
                    {live.avgC != null ? live.avgC.toFixed(1) : '—'}
                  </td>
                </tr>
                <tr>
                  <td className="border border-slate-300 bg-slate-50 px-2.5 py-1 font-medium">
                    Mass of oven-dry aggregate in air, g
                  </td>
                  <td className="border border-slate-300 text-center font-mono font-semibold">D</td>
                  {coarseTrials.map((t, idx) => (
                    <td key={idx} className={`border border-slate-300 p-0 ${canEdit ? 'bg-sky-50/40' : 'bg-white'}`}>
                      <input
                        className={txtCls}
                        type="number"
                        step="0.1"
                        min="0"
                        disabled={!canEdit}
                        data-col={idx}
                        data-row={3}
                        onKeyDown={(e) => handleKey(e, idx, 3)}
                        value={t.ovenDryMassInAirAG}
                        onChange={(e) => updateCoarse(idx, { ovenDryMassInAirAG: Number(e.target.value) })}
                      />
                    </td>
                  ))}
                  <td className="border border-slate-300 bg-slate-50 px-2 py-1 text-center font-mono font-semibold">
                    {live.avgD != null ? live.avgD.toFixed(1) : '—'}
                  </td>
                </tr>

                <tr className="bg-amber-50/40">
                  <td className="border border-slate-300 px-2.5 py-1.5 font-semibold">
                    Relative density on an oven-dry basis, kg/m³
                  </td>
                  <td className="border border-slate-300 text-center font-mono text-[11px]">D / [A − (B − C)]</td>
                  {live.rows.map((r, idx) => (
                    <td key={idx} className="border border-slate-300 px-2 py-1.5 text-center font-mono font-semibold">
                      {r.od != null ? r.od.toFixed(3) : '—'}
                    </td>
                  ))}
                  <td className="border border-slate-300 bg-amber-100/60 px-2 py-1.5 text-center font-mono font-bold text-slate-900">
                    {live.avgOd != null ? live.avgOd.toFixed(3) : '—'}
                  </td>
                </tr>
                <tr className="bg-amber-50/40">
                  <td className="border border-slate-300 px-2.5 py-1.5 font-semibold">
                    Relative Density on a saturated and surface-dry basis, kg/m³
                  </td>
                  <td className="border border-slate-300 text-center font-mono text-[11px]">A / [A − (B − C)]</td>
                  {live.rows.map((r, idx) => (
                    <td key={idx} className="border border-slate-300 px-2 py-1.5 text-center font-mono font-semibold">
                      {r.ssd != null ? r.ssd.toFixed(3) : '—'}
                    </td>
                  ))}
                  <td className="border border-slate-300 bg-amber-100/60 px-2 py-1.5 text-center font-mono font-bold text-slate-900">
                    {live.avgSsd != null ? live.avgSsd.toFixed(3) : '—'}
                  </td>
                </tr>
                <tr className="bg-amber-50/40">
                  <td className="border border-slate-300 px-2.5 py-1.5 font-semibold">
                    Apparent Relative Density, kg/m³
                  </td>
                  <td className="border border-slate-300 text-center font-mono text-[11px]">D / [D − (B − C)]</td>
                  {live.rows.map((r, idx) => (
                    <td key={idx} className="border border-slate-300 px-2 py-1.5 text-center font-mono font-semibold">
                      {r.app != null ? r.app.toFixed(3) : '—'}
                    </td>
                  ))}
                  <td className="border border-slate-300 bg-amber-100/60 px-2 py-1.5 text-center font-mono font-bold text-slate-900">
                    {live.avgApp != null ? live.avgApp.toFixed(3) : '—'}
                  </td>
                </tr>
                <tr className="bg-slate-100 font-bold">
                  <td className="border border-slate-400 px-2.5 py-1.5">Water Absorption, %</td>
                  <td className="border border-slate-400 text-center font-mono text-[11px]">((A − D) × 100) / D</td>
                  {live.rows.map((r, idx) => (
                    <td key={idx} className="border border-slate-400 bg-white px-2 py-1.5 text-center font-mono">
                      {r.abs != null ? r.abs.toFixed(3) : '—'}
                    </td>
                  ))}
                  <td className="border border-slate-400 bg-brand-50 px-2 py-1.5 text-center font-mono text-brand-700">
                    {live.avgAbs != null ? live.avgAbs.toFixed(3) : '—'}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </div>
    )
  }

  const colCount = fineTrials.length

  return (
    <div ref={gridRef} className="space-y-4">
      <div className="card space-y-4 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="flex items-center gap-2">
              <h3 className="text-sm font-bold tracking-wide text-slate-900">
                FINE AGGREGATE PYCNOMETER SPECIFIC GRAVITY &amp; WATER ABSORPTION
              </h3>
              <StatusBadge tone={result ? 'green' : 'blue'}>{result ? 'Calculated result stored' : 'Live worksheet'}</StatusBadge>
            </div>
            <p className="text-xs text-slate-500">Bulk SG (OD), Bulk SG (SSD), Apparent SG, and Water Absorption (%).</p>
          </div>
          {canEdit && (
            <div className="flex gap-2">
              <button
                className="btn-secondary btn-sm"
                onClick={() =>
                  setFineTrials((p) => [...p, { trialId: `T${p.length + 1}`, ovenDryMassAG: 0, ssdMassBG: 0, pycnometerWaterMassCG: 0, pycnometerSampleWaterMassDG: 0, waterTempC: null }])
                }
              >
                <Plus className="h-3.5 w-3.5" /> Add trial column
              </button>
              <button
                className="btn-primary btn-sm"
                disabled={busy}
                onClick={() => void onSave({ sampleDescription, trials: fineTrials })}
              >
                Save raw measurements
              </button>
            </div>
          )}
        </div>

        <table className="w-full border-collapse border border-slate-400 text-xs">
          <thead>
            <tr className="bg-slate-100 text-center font-bold">
              <th className="w-64 border border-slate-400 px-2.5 py-1.5 text-left">Measurement / Output</th>
              <th className="w-16 border border-slate-400 px-2 py-1.5">Units</th>
              {fineTrials.map((t, idx) => (
                <th key={idx} className="border border-slate-400 p-0">
                  <div className="flex items-center justify-center px-1">
                    <input
                      className={txtCls}
                      disabled={!canEdit}
                      value={t.trialId}
                      onChange={(e) =>
                        setFineTrials((p) => p.map((x, i) => (i === idx ? { ...x, trialId: e.target.value } : x)))
                      }
                    />
                    {canEdit && colCount > 1 && (
                      <button
                        className="pr-1 text-slate-400 hover:text-red-600"
                        onClick={() => setFineTrials((p) => p.filter((_, i) => i !== idx))}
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
              <td className="border border-slate-300 bg-slate-100 px-2.5 py-1 font-semibold">Sample description</td>
              <td className="border border-slate-300 bg-slate-50 text-center">—</td>
              <td colSpan={colCount} className={`border border-slate-300 p-0 ${canEdit ? 'bg-sky-50/40' : 'bg-white'}`}>
                <input
                  className="h-7 w-full bg-transparent px-2 text-xs outline-none focus:bg-white focus:ring-2 focus:ring-inset focus:ring-brand-600"
                  disabled={!canEdit}
                  value={sampleDescription}
                  onChange={(e) => setSampleDescription(e.target.value)}
                />
              </td>
            </tr>
            {(
              [
                ['Oven-dry sample mass (A)', 'g', 'ovenDryMassAG', 0],
                ['Saturated surface-dry (SSD) mass (B)', 'g', 'ssdMassBG', 1],
                ['Pycnometer + water mass (C)', 'g', 'pycnometerWaterMassCG', 2],
                ['Pycnometer + sample + water mass (D)', 'g', 'pycnometerSampleWaterMassDG', 3]
              ] as const
            ).map(([label, unit, field, rowIdx]) => (
              <tr key={field}>
                <td className="border border-slate-300 bg-slate-100 px-2.5 py-1 font-semibold">{label}</td>
                <td className="border border-slate-300 bg-slate-50 text-center font-semibold">{unit}</td>
                {fineTrials.map((t, idx) => (
                  <td key={idx} className={`border border-slate-300 p-0 ${canEdit ? 'bg-sky-50/40' : 'bg-white'}`}>
                    <input
                      className={numCls}
                      type="number"
                      step="any"
                      min="0"
                      disabled={!canEdit}
                      data-col={idx}
                      data-row={rowIdx}
                      onKeyDown={(e) => handleKey(e, idx, rowIdx)}
                      value={t[field]}
                      onChange={(e) =>
                        setFineTrials((p) => p.map((x, i) => (i === idx ? { ...x, [field]: Number(e.target.value) } : x)))
                      }
                    />
                  </td>
                ))}
              </tr>
            ))}
            <tr>
              <td className="border border-slate-300 bg-slate-100 px-2.5 py-1 font-semibold">Water temperature (optional)</td>
              <td className="border border-slate-300 bg-slate-50 text-center">°C</td>
              {fineTrials.map((t, idx) => (
                <td key={idx} className={`border border-slate-300 p-0 ${canEdit ? 'bg-sky-50/40' : 'bg-white'}`}>
                  <input
                    className={numCls}
                    type="number"
                    step="any"
                    disabled={!canEdit}
                    data-col={idx}
                    data-row={4}
                    onKeyDown={(e) => handleKey(e, idx, 4)}
                    value={toStr(t.waterTempC)}
                    onChange={(e) =>
                      setFineTrials((p) =>
                        p.map((x, i) => (i === idx ? { ...x, waterTempC: e.target.value === '' ? null : Number(e.target.value) } : x))
                      )
                    }
                  />
                </td>
              ))}
            </tr>

            {/* Calculated rows */}
            <tr>
              <td className="border border-slate-300 bg-slate-50 px-2.5 py-1 font-semibold">Bulk Specific Gravity (Oven Dry)</td>
              <td className="border border-slate-300 bg-slate-50 text-center">—</td>
              {live.rows.map((r, idx) => (
                <td key={idx} className="border border-slate-300 bg-white px-2.5 py-1 text-right font-mono font-semibold">
                  {r.od != null ? r.od.toFixed(3) : '—'}
                </td>
              ))}
            </tr>
            <tr>
              <td className="border border-slate-300 bg-slate-50 px-2.5 py-1 font-semibold">Bulk Specific Gravity (SSD)</td>
              <td className="border border-slate-300 bg-slate-50 text-center">—</td>
              {live.rows.map((r, idx) => (
                <td key={idx} className="border border-slate-300 bg-white px-2.5 py-1 text-right font-mono font-semibold">
                  {r.ssd != null ? r.ssd.toFixed(3) : '—'}
                </td>
              ))}
            </tr>
            <tr>
              <td className="border border-slate-300 bg-slate-50 px-2.5 py-1 font-semibold">Apparent Specific Gravity</td>
              <td className="border border-slate-300 bg-slate-50 text-center">—</td>
              {live.rows.map((r, idx) => (
                <td key={idx} className="border border-slate-300 bg-white px-2.5 py-1 text-right font-mono font-semibold">
                  {r.app != null ? r.app.toFixed(3) : '—'}
                </td>
              ))}
            </tr>
            <tr className="bg-slate-100 font-bold">
              <td className="border border-slate-400 px-2.5 py-1.5">Water Absorption</td>
              <td className="border border-slate-400 text-center">%</td>
              {live.rows.map((r, idx) => (
                <td key={idx} className="border border-slate-400 bg-white px-2.5 py-1.5 text-right font-mono">
                  {r.abs != null ? `${r.abs.toFixed(2)}%` : '—'}
                </td>
              ))}
            </tr>
          </tbody>
        </table>

        <table className="w-full border-collapse border border-slate-400 text-xs">
          <thead>
            <tr className="bg-slate-100 text-center font-semibold">
              <th className="border border-slate-400 px-2 py-1">Avg Bulk SG (OD)</th>
              <th className="border border-slate-400 px-2 py-1">Avg Bulk SG (SSD)</th>
              <th className="border border-slate-400 px-2 py-1">Avg Apparent SG</th>
              <th className="border border-slate-400 px-2 py-1">Avg Water Absorption (%)</th>
            </tr>
          </thead>
          <tbody>
            <tr className="bg-white text-center font-mono text-sm font-bold">
              <td className="border border-slate-300 py-2">{live.avgOd != null ? live.avgOd.toFixed(3) : '—'}</td>
              <td className="border border-slate-300 py-2">{live.avgSsd != null ? live.avgSsd.toFixed(3) : '—'}</td>
              <td className="border border-slate-300 py-2">{live.avgApp != null ? live.avgApp.toFixed(3) : '—'}</td>
              <td className="border border-slate-300 py-2">{live.avgAbs != null ? `${live.avgAbs.toFixed(2)}%` : '—'}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  )
}
