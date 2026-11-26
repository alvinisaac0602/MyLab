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
  sampleDescription: '',
  trials: [
    { trialId: 'T1', ovenDryMassInAirAG: 1980, ssdMassInAirBG: 2000, apparentMassInWaterCG: 1250, waterTempC: 23 },
    { trialId: 'T2', ovenDryMassInAirAG: 1980, ssdMassInAirBG: 2000, apparentMassInWaterCG: 1250, waterTempC: 23 }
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
  const [sampleDescription, setSampleDescription] = useState(initialInput?.sampleDescription ?? '')
  const [fineTrials, setFineTrials] = useState<FineAggSgTrialInput[]>(() =>
    kind === 'FINE' && initialInput ? (initialInput as FineAggSgRawInput).trials : DEFAULT_FINE_AGG_SG.trials
  )
  const [coarseTrials, setCoarseTrials] = useState<CoarseAggSgTrialInput[]>(() =>
    kind === 'COARSE' && initialInput ? (initialInput as CoarseAggSgRawInput).trials : DEFAULT_COARSE_AGG_SG.trials
  )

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
      const db = t.ssdMassInAirBG - t.apparentMassInWaterCG
      const da = t.ovenDryMassInAirAG - t.apparentMassInWaterCG
      const ok = t.ovenDryMassInAirAG > 0 && t.ssdMassInAirBG >= t.ovenDryMassInAirAG && db > 0 && da > 0
      return {
        od: ok ? t.ovenDryMassInAirAG / db : null,
        ssd: ok ? t.ssdMassInAirBG / db : null,
        app: ok ? t.ovenDryMassInAirAG / da : null,
        abs: ok ? ((t.ssdMassInAirBG - t.ovenDryMassInAirAG) / t.ovenDryMassInAirAG) * 100 : null
      }
    })
    const avg = (arr: (number | null)[]) => {
      const v = arr.filter((x): x is number => x != null)
      return v.length > 0 ? v.reduce((a, b) => a + b, 0) / v.length : null
    }
    return { rows, avgOd: avg(rows.map((r) => r.od)), avgSsd: avg(rows.map((r) => r.ssd)), avgApp: avg(rows.map((r) => r.app)), avgAbs: avg(rows.map((r) => r.abs)) }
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

  const colCount = kind === 'FINE' ? fineTrials.length : coarseTrials.length

  return (
    <div ref={gridRef} className="space-y-4">
      <div className="card space-y-4 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="flex items-center gap-2">
              <h3 className="text-sm font-bold tracking-wide text-slate-900">
                {kind === 'FINE' ? 'FINE AGGREGATE PYCNOMETER' : 'COARSE AGGREGATE WIRE BASKET'} SPECIFIC GRAVITY &amp; WATER ABSORPTION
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
                  kind === 'FINE'
                    ? setFineTrials((p) => [...p, { trialId: `T${p.length + 1}`, ovenDryMassAG: 0, ssdMassBG: 0, pycnometerWaterMassCG: 0, pycnometerSampleWaterMassDG: 0, waterTempC: null }])
                    : setCoarseTrials((p) => [...p, { trialId: `T${p.length + 1}`, ovenDryMassInAirAG: 0, ssdMassInAirBG: 0, apparentMassInWaterCG: 0, waterTempC: null }])
                }
              >
                <Plus className="h-3.5 w-3.5" /> Add trial column
              </button>
              <button
                className="btn-primary btn-sm"
                disabled={busy}
                onClick={() =>
                  void onSave(kind === 'FINE' ? { sampleDescription, trials: fineTrials } : { sampleDescription, trials: coarseTrials })
                }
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
              {(kind === 'FINE' ? fineTrials : coarseTrials).map((t, idx) => (
                <th key={idx} className="border border-slate-400 p-0">
                  <div className="flex items-center justify-center px-1">
                    <input
                      className={txtCls}
                      disabled={!canEdit}
                      value={t.trialId}
                      onChange={(e) =>
                        kind === 'FINE'
                          ? setFineTrials((p) => p.map((x, i) => (i === idx ? { ...x, trialId: e.target.value } : x)))
                          : setCoarseTrials((p) => p.map((x, i) => (i === idx ? { ...x, trialId: e.target.value } : x)))
                      }
                    />
                    {canEdit && colCount > 1 && (
                      <button
                        className="pr-1 text-slate-400 hover:text-red-600"
                        onClick={() =>
                          kind === 'FINE'
                            ? setFineTrials((p) => p.filter((_, i) => i !== idx))
                            : setCoarseTrials((p) => p.filter((_, i) => i !== idx))
                        }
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
            {kind === 'FINE' ? (
              <>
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
              </>
            ) : (
              <>
                {(
                  [
                    ['Oven-dry mass in air (A)', 'g', 'ovenDryMassInAirAG', 0],
                    ['SSD mass in air (B)', 'g', 'ssdMassInAirBG', 1],
                    ['Apparent mass in water (C)', 'g', 'apparentMassInWaterCG', 2]
                  ] as const
                ).map(([label, unit, field, rowIdx]) => (
                  <tr key={field}>
                    <td className="border border-slate-300 bg-slate-100 px-2.5 py-1 font-semibold">{label}</td>
                    <td className="border border-slate-300 bg-slate-50 text-center font-semibold">{unit}</td>
                    {coarseTrials.map((t, idx) => (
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
                            setCoarseTrials((p) => p.map((x, i) => (i === idx ? { ...x, [field]: Number(e.target.value) } : x)))
                          }
                        />
                      </td>
                    ))}
                  </tr>
                ))}
                <tr>
                  <td className="border border-slate-300 bg-slate-100 px-2.5 py-1 font-semibold">Water temperature (optional)</td>
                  <td className="border border-slate-300 bg-slate-50 text-center">°C</td>
                  {coarseTrials.map((t, idx) => (
                    <td key={idx} className={`border border-slate-300 p-0 ${canEdit ? 'bg-sky-50/40' : 'bg-white'}`}>
                      <input
                        className={numCls}
                        type="number"
                        step="any"
                        disabled={!canEdit}
                        data-col={idx}
                        data-row={3}
                        onKeyDown={(e) => handleKey(e, idx, 3)}
                        value={toStr(t.waterTempC)}
                        onChange={(e) =>
                          setCoarseTrials((p) =>
                            p.map((x, i) => (i === idx ? { ...x, waterTempC: e.target.value === '' ? null : Number(e.target.value) } : x))
                          )
                        }
                      />
                    </td>
                  ))}
                </tr>
              </>
            )}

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
