import { useState } from 'react'
import { Plus, Trash2 } from 'lucide-react'
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import type { ProctorPointInput, ProctorRawInput, ProctorResult } from '@shared/lab'
import { numOrNull, toStr } from '../../hooks'
import { EmptyState, Field, StatusBadge } from '../../components/ui'

export const DEFAULT_PROCTOR_INPUT: ProctorRawInput = {
  compactionEffort: 'STANDARD',
  mouldVolumeCm3: 1000,
  mouldMassG: 4000,
  specificGravityGs: 2.7,
  points: [
    { pointId: 'P1', wetSoilPlusMouldG: 5914, moistureMode: 'DIRECT', directMoisturePct: 10, containerMassG: null, wetSoilPlusContainerG: null, drySoilPlusContainerG: null },
    { pointId: 'P2', wetSoilPlusMouldG: 6083, moistureMode: 'DIRECT', directMoisturePct: 12, containerMassG: null, wetSoilPlusContainerG: null, drySoilPlusContainerG: null },
    { pointId: 'P3', wetSoilPlusMouldG: 6166, moistureMode: 'DIRECT', directMoisturePct: 14, containerMassG: null, wetSoilPlusContainerG: null, drySoilPlusContainerG: null },
    { pointId: 'P4', wetSoilPlusMouldG: 6158, moistureMode: 'DIRECT', directMoisturePct: 16, containerMassG: null, wetSoilPlusContainerG: null, drySoilPlusContainerG: null },
    { pointId: 'P5', wetSoilPlusMouldG: 6053, moistureMode: 'DIRECT', directMoisturePct: 18, containerMassG: null, wetSoilPlusContainerG: null, drySoilPlusContainerG: null }
  ]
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
  const init = initialInput ?? DEFAULT_PROCTOR_INPUT
  const [compactionEffort, setCompactionEffort] = useState<'STANDARD' | 'MODIFIED'>(init.compactionEffort)
  const [mouldVolumeCm3, setMouldVolumeCm3] = useState(init.mouldVolumeCm3)
  const [mouldMassG, setMouldMassG] = useState(init.mouldMassG)
  const [specificGravityGs, setSpecificGravityGs] = useState(toStr(init.specificGravityGs))
  const [points, setPoints] = useState<ProctorPointInput[]>(init.points)

  const updatePt = (idx: number, patch: Partial<ProctorPointInput>) =>
    setPoints((p) => p.map((pt, i) => (i === idx ? { ...pt, ...patch } : pt)))

  return (
    <div className="space-y-5">
      <div className="card space-y-4 p-4">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold text-slate-900">Mould calibration & compaction points</h3>
          {canEdit && (
            <div className="flex gap-2">
              <button
                className="btn-secondary btn-sm"
                onClick={() =>
                  setPoints((p) => [
                    ...p,
                    {
                      pointId: `P${p.length + 1}`,
                      wetSoilPlusMouldG: 6000,
                      moistureMode: 'DIRECT',
                      directMoisturePct: 10,
                      containerMassG: 20,
                      wetSoilPlusContainerG: 120,
                      drySoilPlusContainerG: 110
                    }
                  ])
                }
              >
                <Plus className="h-3.5 w-3.5" /> Add point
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
            </div>
          )}
        </div>

        <div className="grid grid-cols-4 gap-3">
          <Field label="Compaction effort">
            <select
              className="input"
              disabled={!canEdit}
              value={compactionEffort}
              onChange={(e) => setCompactionEffort(e.target.value as 'STANDARD' | 'MODIFIED')}
            >
              <option value="STANDARD">Standard Proctor</option>
              <option value="MODIFIED">Modified Proctor</option>
            </select>
          </Field>
          <Field label="Mould volume (cm³)">
            <input className="input" type="number" step="any" min="0" disabled={!canEdit} value={mouldVolumeCm3} onChange={(e) => setMouldVolumeCm3(Number(e.target.value))} />
          </Field>
          <Field label="Empty mould mass (g)">
            <input className="input" type="number" step="any" min="0" disabled={!canEdit} value={mouldMassG} onChange={(e) => setMouldMassG(Number(e.target.value))} />
          </Field>
          <Field label="Specific gravity Gs (optional)" hint="For Zero Air Voids curve">
            <input className="input" type="number" step="any" min="1.5" max="4" disabled={!canEdit} value={specificGravityGs} onChange={(e) => setSpecificGravityGs(e.target.value)} />
          </Field>
        </div>

        <table className="w-full text-left text-sm">
          <thead className="bg-slate-50 text-xs uppercase text-slate-500">
            <tr>
              <th className="px-2 py-2">Point</th>
              <th className="px-2 py-2">Wet soil + mould (g)</th>
              <th className="px-2 py-2">Moisture input</th>
              <th className="px-2 py-2">Moisture details</th>
              <th className="px-2 py-2" />
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {points.map((pt, idx) => (
              <tr key={idx}>
                <td className="px-2 py-1.5">
                  <input className="input w-24" disabled={!canEdit} value={pt.pointId} onChange={(e) => updatePt(idx, { pointId: e.target.value })} />
                </td>
                <td className="px-2 py-1.5">
                  <input className="input w-32" type="number" step="any" min="0" disabled={!canEdit} value={pt.wetSoilPlusMouldG} onChange={(e) => updatePt(idx, { wetSoilPlusMouldG: Number(e.target.value) })} />
                </td>
                <td className="px-2 py-1.5">
                  <select
                    className="input w-32"
                    disabled={!canEdit}
                    value={pt.moistureMode}
                    onChange={(e) => updatePt(idx, { moistureMode: e.target.value as 'DIRECT' | 'OVEN_DRY' })}
                  >
                    <option value="DIRECT">Direct (%)</option>
                    <option value="OVEN_DRY">Oven-dry</option>
                  </select>
                </td>
                <td className="px-2 py-1.5">
                  {pt.moistureMode === 'DIRECT' ? (
                    <input
                      className="input w-28"
                      type="number"
                      step="any"
                      min="0"
                      disabled={!canEdit}
                      placeholder="w (%)"
                      value={toStr(pt.directMoisturePct)}
                      onChange={(e) => updatePt(idx, { directMoisturePct: numOrNull(e.target.value) })}
                    />
                  ) : (
                    <div className="flex gap-1.5">
                      <input className="input w-20" type="number" step="any" disabled={!canEdit} placeholder="Tin" value={toStr(pt.containerMassG)} onChange={(e) => updatePt(idx, { containerMassG: numOrNull(e.target.value) })} />
                      <input className="input w-20" type="number" step="any" disabled={!canEdit} placeholder="Wet" value={toStr(pt.wetSoilPlusContainerG)} onChange={(e) => updatePt(idx, { wetSoilPlusContainerG: numOrNull(e.target.value) })} />
                      <input className="input w-20" type="number" step="any" disabled={!canEdit} placeholder="Dry" value={toStr(pt.drySoilPlusContainerG)} onChange={(e) => updatePt(idx, { drySoilPlusContainerG: numOrNull(e.target.value) })} />
                    </div>
                  )}
                </td>
                <td className="px-2 py-1.5 text-right">
                  {canEdit && points.length > 3 && (
                    <button className="btn-secondary btn-sm" onClick={() => setPoints((p) => p.filter((_, i) => i !== idx))}>
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="card p-4">
        <h3 className="mb-3 text-sm font-semibold text-slate-900">Compaction results & moisture-density curve</h3>
        {!result ? (
          <EmptyState title="No calculated results yet" hint="Save raw measurements and click Calculate." />
        ) : (
          <div className="space-y-4">
            <div className="grid grid-cols-3 gap-3">
              <div className="rounded bg-brand-50 p-3">
                <div className="text-xs text-brand-700">Maximum Dry Density (MDD)</div>
                <div className="font-mono text-lg font-semibold">
                  {result.mddMgM3 != null ? `${result.mddMgM3.toFixed(3)} Mg/m³` : '—'}
                </div>
              </div>
              <div className="rounded bg-brand-50 p-3">
                <div className="text-xs text-brand-700">Optimum Moisture Content (OMC)</div>
                <div className="font-mono text-lg font-semibold">
                  {result.omcPct != null ? `${result.omcPct.toFixed(1)}%` : '—'}
                </div>
              </div>
              <div className="rounded bg-slate-50 p-3">
                <div className="text-xs text-slate-500">Curve method</div>
                <div className="mt-1">
                  {result.methodUsed && (
                    <StatusBadge tone={result.methodUsed === 'QUADRATIC_FIT' ? 'green' : 'amber'}>
                      {result.methodUsed === 'QUADRATIC_FIT' ? 'Quadratic fit' : 'Peak measured'}
                    </StatusBadge>
                  )}
                </div>
              </div>
            </div>

            {result.fittedCurve.length >= 2 && (
              <div className="h-64 rounded border border-slate-200 p-3">
                <ResponsiveContainer>
                  <LineChart data={result.fittedCurve} margin={{ top: 10, right: 20, bottom: 20, left: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis
                      dataKey="moisturePct"
                      type="number"
                      domain={['dataMin', 'dataMax']}
                      tick={{ fontSize: 11 }}
                      label={{ value: 'Moisture content (%)', position: 'insideBottom', offset: -10, fontSize: 11 }}
                    />
                    <YAxis
                      domain={['auto', 'auto']}
                      tick={{ fontSize: 11 }}
                      label={{ value: 'Dry density (Mg/m³)', angle: -90, position: 'insideLeft', fontSize: 11 }}
                    />
                    <Tooltip />
                    <Line type="monotone" dataKey="fittedDryDensityMgM3" name="Dry density" stroke="#2f6fd6" strokeWidth={2} dot={false} />
                    {result.fittedCurve.some((c) => c.zavDryDensityMgM3 != null) && (
                      <Line type="monotone" dataKey="zavDryDensityMgM3" name="Zero air voids" stroke="#94a3b8" strokeDasharray="4 4" dot={false} />
                    )}
                  </LineChart>
                </ResponsiveContainer>
              </div>
            )}

            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                <tr>
                  <th className="px-3 py-2">Point</th>
                  <th className="px-3 py-2">Moisture (%)</th>
                  <th className="px-3 py-2">Wet density (Mg/m³)</th>
                  <th className="px-3 py-2">Dry density (Mg/m³)</th>
                  <th className="px-3 py-2">ZAV (Mg/m³)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {result.points.map((pt, i) => (
                  <tr key={i}>
                    <td className="px-3 py-1.5 font-medium">{pt.pointId}</td>
                    <td className="px-3 py-1.5 font-mono">{pt.moisturePct.toFixed(1)}%</td>
                    <td className="px-3 py-1.5 font-mono">{pt.wetDensityMgM3.toFixed(3)}</td>
                    <td className="px-3 py-1.5 font-mono font-semibold">{pt.dryDensityMgM3.toFixed(3)}</td>
                    <td className="px-3 py-1.5 font-mono">{pt.zavDryDensityMgM3 != null ? pt.zavDryDensityMgM3.toFixed(3) : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  )
}
