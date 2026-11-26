import { useState } from 'react'
import { Plus, Trash2 } from 'lucide-react'
import { CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import type { AtterbergLlTrialInput, AtterbergRawInput, AtterbergResult, MoistureTrialInput } from '@shared/lab'
import { EmptyState, StatusBadge } from '../../components/ui'

export const DEFAULT_ATTERBERG_INPUT: AtterbergRawInput = {
  nonPlastic: false,
  llTrials: [
    { containerId: 'LL1', blows: 14, containerMassG: 20, wetSoilPlusContainerG: 50, drySoilPlusContainerG: 40 },
    { containerId: 'LL2', blows: 21, containerMassG: 20, wetSoilPlusContainerG: 49, drySoilPlusContainerG: 40 },
    { containerId: 'LL3', blows: 29, containerMassG: 20, wetSoilPlusContainerG: 48, drySoilPlusContainerG: 40 },
    { containerId: 'LL4', blows: 36, containerMassG: 20, wetSoilPlusContainerG: 47, drySoilPlusContainerG: 40 }
  ],
  plTrials: [{ containerId: 'PL1', containerMassG: 20, wetSoilPlusContainerG: 44, drySoilPlusContainerG: 40 }]
}

export function AtterbergTestPanel({
  initialInput,
  result,
  canEdit,
  busy,
  onSave
}: {
  initialInput: AtterbergRawInput | null
  result: AtterbergResult | null
  canEdit: boolean
  busy: boolean
  onSave: (input: AtterbergRawInput) => Promise<void>
}) {
  const [nonPlastic, setNonPlastic] = useState(initialInput?.nonPlastic ?? false)
  const [llTrials, setLlTrials] = useState<AtterbergLlTrialInput[]>(
    () => initialInput?.llTrials ?? DEFAULT_ATTERBERG_INPUT.llTrials
  )
  const [plTrials, setPlTrials] = useState<MoistureTrialInput[]>(
    () => initialInput?.plTrials ?? DEFAULT_ATTERBERG_INPUT.plTrials
  )

  const updateLl = (idx: number, patch: Partial<AtterbergLlTrialInput>) =>
    setLlTrials((p) => p.map((t, i) => (i === idx ? { ...t, ...patch } : t)))
  const updatePl = (idx: number, patch: Partial<MoistureTrialInput>) =>
    setPlTrials((p) => p.map((t, i) => (i === idx ? { ...t, ...patch } : t)))

  return (
    <div className="space-y-5">
      <div className="card space-y-4 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label className="flex items-center gap-2 text-sm font-medium text-slate-800">
            <input type="checkbox" disabled={!canEdit} checked={nonPlastic} onChange={(e) => setNonPlastic(e.target.checked)} />
            Sample is Non-Plastic (NP)
          </label>
          {canEdit && (
            <button
              className="btn-primary btn-sm"
              disabled={busy}
              onClick={() => void onSave({ nonPlastic, llTrials, plTrials })}
            >
              Save raw measurements
            </button>
          )}
        </div>

        {!nonPlastic && (
          <>
            <div>
              <div className="mb-2 flex items-center justify-between">
                <h3 className="text-sm font-semibold text-slate-900">Liquid Limit (LL) percussion trials</h3>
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
                    <Plus className="h-3.5 w-3.5" /> Add LL trial
                  </button>
                )}
              </div>
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                  <tr>
                    <th className="px-3 py-2">Tin ID</th>
                    <th className="px-3 py-2">Blows (N)</th>
                    <th className="px-3 py-2">Tin (g)</th>
                    <th className="px-3 py-2">Wet + Tin (g)</th>
                    <th className="px-3 py-2">Dry + Tin (g)</th>
                    <th className="px-3 py-2" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {llTrials.map((t, idx) => (
                    <tr key={idx}>
                      <td className="px-3 py-1.5">
                        <input className="input" disabled={!canEdit} value={t.containerId} onChange={(e) => updateLl(idx, { containerId: e.target.value })} />
                      </td>
                      <td className="px-3 py-1.5">
                        <input className="input w-24" type="number" min="1" disabled={!canEdit} value={t.blows} onChange={(e) => updateLl(idx, { blows: Number(e.target.value) })} />
                      </td>
                      <td className="px-3 py-1.5">
                        <input className="input" type="number" step="any" min="0" disabled={!canEdit} value={t.containerMassG} onChange={(e) => updateLl(idx, { containerMassG: Number(e.target.value) })} />
                      </td>
                      <td className="px-3 py-1.5">
                        <input className="input" type="number" step="any" min="0" disabled={!canEdit} value={t.wetSoilPlusContainerG} onChange={(e) => updateLl(idx, { wetSoilPlusContainerG: Number(e.target.value) })} />
                      </td>
                      <td className="px-3 py-1.5">
                        <input className="input" type="number" step="any" min="0" disabled={!canEdit} value={t.drySoilPlusContainerG} onChange={(e) => updateLl(idx, { drySoilPlusContainerG: Number(e.target.value) })} />
                      </td>
                      <td className="px-3 py-1.5 text-right">
                        {canEdit && llTrials.length > 1 && (
                          <button className="btn-secondary btn-sm" onClick={() => setLlTrials((p) => p.filter((_, i) => i !== idx))}>
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div>
              <div className="mb-2 flex items-center justify-between">
                <h3 className="text-sm font-semibold text-slate-900">Plastic Limit (PL) thread trials</h3>
                {canEdit && (
                  <button
                    className="btn-secondary btn-sm"
                    onClick={() =>
                      setPlTrials((p) => [
                        ...p,
                        { containerId: `PL${p.length + 1}`, containerMassG: 20, wetSoilPlusContainerG: 0, drySoilPlusContainerG: 0 }
                      ])
                    }
                  >
                    <Plus className="h-3.5 w-3.5" /> Add PL trial
                  </button>
                )}
              </div>
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                  <tr>
                    <th className="px-3 py-2">Tin ID</th>
                    <th className="px-3 py-2">Tin (g)</th>
                    <th className="px-3 py-2">Wet + Tin (g)</th>
                    <th className="px-3 py-2">Dry + Tin (g)</th>
                    <th className="px-3 py-2" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {plTrials.map((t, idx) => (
                    <tr key={idx}>
                      <td className="px-3 py-1.5">
                        <input className="input" disabled={!canEdit} value={t.containerId} onChange={(e) => updatePl(idx, { containerId: e.target.value })} />
                      </td>
                      <td className="px-3 py-1.5">
                        <input className="input" type="number" step="any" min="0" disabled={!canEdit} value={t.containerMassG} onChange={(e) => updatePl(idx, { containerMassG: Number(e.target.value) })} />
                      </td>
                      <td className="px-3 py-1.5">
                        <input className="input" type="number" step="any" min="0" disabled={!canEdit} value={t.wetSoilPlusContainerG} onChange={(e) => updatePl(idx, { wetSoilPlusContainerG: Number(e.target.value) })} />
                      </td>
                      <td className="px-3 py-1.5">
                        <input className="input" type="number" step="any" min="0" disabled={!canEdit} value={t.drySoilPlusContainerG} onChange={(e) => updatePl(idx, { drySoilPlusContainerG: Number(e.target.value) })} />
                      </td>
                      <td className="px-3 py-1.5 text-right">
                        {canEdit && plTrials.length > 1 && (
                          <button className="btn-secondary btn-sm" onClick={() => setPlTrials((p) => p.filter((_, i) => i !== idx))}>
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>

      <div className="card p-4">
        <h3 className="mb-3 text-sm font-semibold text-slate-900">Calculated Atterberg limits & flow curve</h3>
        {!result ? (
          <EmptyState title="No calculated results yet" hint="Save raw measurements and click Calculate." />
        ) : (
          <div className="space-y-4">
            <div className="grid grid-cols-5 gap-3">
              <div className="rounded bg-brand-50 p-3">
                <div className="text-xs text-brand-700">Liquid Limit (LL)</div>
                <div className="font-mono text-lg font-semibold">
                  {result.liquidLimitPct != null ? `${result.liquidLimitPct.toFixed(1)}%` : '—'}
                </div>
              </div>
              <div className="rounded bg-slate-50 p-3">
                <div className="text-xs text-slate-500">Plastic Limit (PL)</div>
                <div className="font-mono text-lg font-semibold">
                  {result.plasticLimitPct != null ? `${result.plasticLimitPct.toFixed(1)}%` : '—'}
                </div>
              </div>
              <div className="rounded bg-slate-50 p-3">
                <div className="text-xs text-slate-500">Plasticity Index (PI)</div>
                <div className="font-mono text-lg font-semibold">
                  {result.plasticityIndexPct != null ? `${result.plasticityIndexPct.toFixed(1)}%` : '—'}
                </div>
              </div>
              <div className="rounded bg-slate-50 p-3">
                <div className="text-xs text-slate-500">Flow curve R²</div>
                <div className="font-mono text-lg font-semibold">{result.rSquared ?? '—'}</div>
              </div>
              <div className="rounded bg-slate-50 p-3">
                <div className="text-xs text-slate-500">Plasticity chart</div>
                <div className="mt-1">
                  {result.uscsPlasticityClass ? <StatusBadge tone="blue">{result.uscsPlasticityClass}</StatusBadge> : '—'}
                </div>
              </div>
            </div>
            <p className="text-xs text-slate-500">{result.classificationNote}</p>

            {result.flowCurve.length >= 2 && (
              <div className="h-60 rounded border border-slate-200 p-3">
                <ResponsiveContainer>
                  <LineChart data={result.flowCurve} margin={{ top: 10, right: 20, bottom: 20, left: 0 }}>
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
            )}
          </div>
        )}
      </div>
    </div>
  )
}
