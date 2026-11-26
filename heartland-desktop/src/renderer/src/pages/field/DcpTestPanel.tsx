import { useState } from 'react'
import { Plus, Trash2 } from 'lucide-react'
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import type { DcpRawInput, DcpReadingInput, DcpResult } from '@shared/field'
import { EmptyState, Field } from '../../components/ui'

export const DEFAULT_DCP_INPUT: DcpRawInput = {
  initialDepthMm: 0,
  soilProfileNotes: '',
  includeEmpiricalCbrEstimate: false,
  readings: [
    { cumulativeBlows: 0, penetrationMm: 0 },
    { cumulativeBlows: 5, penetrationMm: 85 },
    { cumulativeBlows: 10, penetrationMm: 165 },
    { cumulativeBlows: 15, penetrationMm: 235 },
    { cumulativeBlows: 20, penetrationMm: 295 }
  ]
}

export function DcpTestPanel({
  initialInput,
  result,
  canEdit,
  busy,
  onSave
}: {
  initialInput: DcpRawInput | null
  result: DcpResult | null
  canEdit: boolean
  busy: boolean
  onSave: (input: DcpRawInput) => Promise<void>
}) {
  const init = initialInput ?? DEFAULT_DCP_INPUT
  const [initialDepthMm, setInitialDepthMm] = useState(init.initialDepthMm)
  const [soilProfileNotes, setSoilProfileNotes] = useState(init.soilProfileNotes)
  const [includeEmpiricalCbrEstimate, setIncludeEmpiricalCbrEstimate] = useState(init.includeEmpiricalCbrEstimate)
  const [readings, setReadings] = useState<DcpReadingInput[]>(init.readings)

  const updateRow = (idx: number, patch: Partial<DcpReadingInput>) =>
    setReadings((p) => p.map((r, i) => (i === idx ? { ...r, ...patch } : r)))

  return (
    <div className="space-y-5">
      <div className="card space-y-4 p-4">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold text-slate-900">DCP readings</h3>
          {canEdit && (
            <div className="flex gap-2">
              <button
                className="btn-secondary btn-sm"
                onClick={() => {
                  const last = readings[readings.length - 1]
                  setReadings((p) => [
                    ...p,
                    { cumulativeBlows: (last?.cumulativeBlows ?? 0) + 5, penetrationMm: last?.penetrationMm ?? 0 }
                  ])
                }}
              >
                <Plus className="h-3.5 w-3.5" /> Add reading
              </button>
              <button
                className="btn-primary btn-sm"
                disabled={busy}
                onClick={() =>
                  void onSave({ initialDepthMm, soilProfileNotes, includeEmpiricalCbrEstimate, readings })
                }
              >
                Save raw measurements
              </button>
            </div>
          )}
        </div>

        <div className="grid grid-cols-3 gap-4">
          <Field label="Initial zero depth (mm)">
            <input
              className="input"
              type="number"
              step="any"
              min="0"
              disabled={!canEdit}
              value={initialDepthMm}
              onChange={(e) => setInitialDepthMm(Number(e.target.value))}
            />
          </Field>
          <div className="col-span-2 flex items-end pb-2">
            <label className="flex items-center gap-2 text-sm text-slate-700">
              <input
                type="checkbox"
                disabled={!canEdit}
                checked={includeEmpiricalCbrEstimate}
                onChange={(e) => setIncludeEmpiricalCbrEstimate(e.target.checked)}
              />
              Include optional ASTM D6951 / USACE empirical CBR estimate (correlation only)
            </label>
          </div>
        </div>

        <Field label="Soil profile notes">
          <textarea
            className="input"
            rows={2}
            disabled={!canEdit}
            value={soilProfileNotes}
            onChange={(e) => setSoilProfileNotes(e.target.value)}
          />
        </Field>

        <table className="w-full text-left text-sm">
          <thead className="bg-slate-50 text-xs uppercase text-slate-500">
            <tr>
              <th className="px-3 py-2">Cumulative blows</th>
              <th className="px-3 py-2">Penetration reading (mm)</th>
              <th className="px-3 py-2" />
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {readings.map((r, idx) => (
              <tr key={idx}>
                <td className="px-3 py-1.5">
                  <input
                    className="input w-40"
                    type="number"
                    min="0"
                    disabled={!canEdit}
                    value={r.cumulativeBlows}
                    onChange={(e) => updateRow(idx, { cumulativeBlows: Number(e.target.value) })}
                  />
                </td>
                <td className="px-3 py-1.5">
                  <input
                    className="input w-40"
                    type="number"
                    step="any"
                    min="0"
                    disabled={!canEdit}
                    value={r.penetrationMm}
                    onChange={(e) => updateRow(idx, { penetrationMm: Number(e.target.value) })}
                  />
                </td>
                <td className="px-3 py-1.5 text-right">
                  {canEdit && readings.length > 2 && (
                    <button className="btn-secondary btn-sm" onClick={() => setReadings((p) => p.filter((_, i) => i !== idx))}>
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
        <h3 className="mb-3 text-sm font-semibold text-slate-900">DCP penetration profile & DPI</h3>
        {!result ? (
          <EmptyState title="No calculated results yet" hint="Save raw measurements and click Calculate." />
        ) : (
          <div className="space-y-5">
            <div className="grid grid-cols-4 gap-3">
              <div className="rounded bg-brand-50 p-3">
                <div className="text-xs text-brand-700">Average DPI</div>
                <div className="font-mono text-lg font-semibold">
                  {result.averageDpiMmPerBlow != null ? `${result.averageDpiMmPerBlow} mm/blow` : '—'}
                </div>
              </div>
              <div className="rounded bg-slate-50 p-3">
                <div className="text-xs text-slate-500">Total blows</div>
                <div className="font-mono text-base font-semibold">{result.totalBlows}</div>
              </div>
              <div className="rounded bg-slate-50 p-3">
                <div className="text-xs text-slate-500">Total penetration</div>
                <div className="font-mono text-base font-semibold">{result.totalPenetrationMm} mm</div>
              </div>
              <div className="rounded bg-slate-50 p-3">
                <div className="text-xs text-slate-500">Depth span</div>
                <div className="font-mono text-base font-semibold">
                  {result.initialDepthMm}–{result.finalDepthMm} mm
                </div>
              </div>
            </div>
            <p className="text-xs text-slate-600">{result.correlationNote}</p>

            {result.penetrationCurve.length >= 2 && (
              <div className="grid grid-cols-2 gap-4">
                <div className="h-64 rounded border border-slate-200 p-3">
                  <div className="mb-1 text-xs font-semibold text-slate-600">Penetration depth vs cumulative blows</div>
                  <ResponsiveContainer>
                    <LineChart data={result.penetrationCurve} margin={{ top: 10, right: 15, bottom: 20, left: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                      <XAxis dataKey="cumulativeBlows" type="number" tick={{ fontSize: 11 }} label={{ value: 'Blows', position: 'insideBottom', offset: -10, fontSize: 11 }} />
                      <YAxis reversed tick={{ fontSize: 11 }} label={{ value: 'Depth (mm)', angle: -90, position: 'insideLeft', fontSize: 11 }} />
                      <Tooltip />
                      <Line type="monotone" dataKey="depthMm" name="Depth (mm)" stroke="#2f6fd6" strokeWidth={2} dot={{ r: 3 }} />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
                <div className="h-64 rounded border border-slate-200 p-3">
                  <div className="mb-1 text-xs font-semibold text-slate-600">Penetration index (DPI) vs depth</div>
                  <ResponsiveContainer>
                    <LineChart data={result.dpiCurve} margin={{ top: 10, right: 15, bottom: 20, left: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                      <XAxis dataKey="depthMidMm" type="number" tick={{ fontSize: 11 }} label={{ value: 'Mid-depth (mm)', position: 'insideBottom', offset: -10, fontSize: 11 }} />
                      <YAxis tick={{ fontSize: 11 }} label={{ value: 'DPI (mm/blow)', angle: -90, position: 'insideLeft', fontSize: 11 }} />
                      <Tooltip />
                      <Line type="monotone" dataKey="dpiMmPerBlow" name="DPI (mm/blow)" stroke="#0f766e" strokeWidth={2} dot={{ r: 3 }} />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              </div>
            )}

            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                <tr>
                  <th className="px-3 py-2">Depth interval (mm)</th>
                  <th className="px-3 py-2">Δ Blows</th>
                  <th className="px-3 py-2">Δ Penetration (mm)</th>
                  <th className="px-3 py-2">DPI (mm/blow)</th>
                  {result.includeEmpiricalCbrEstimate && <th className="px-3 py-2">Est. CBR (%)</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {result.intervals.map((iv, i) => (
                  <tr key={i}>
                    <td className="px-3 py-1.5 font-mono">
                      {iv.fromDepthMm}–{iv.toDepthMm}
                    </td>
                    <td className="px-3 py-1.5 font-mono">{iv.deltaBlows}</td>
                    <td className="px-3 py-1.5 font-mono">{iv.deltaPenetrationMm}</td>
                    <td className="px-3 py-1.5 font-mono font-semibold">{iv.dpiMmPerBlow.toFixed(2)}</td>
                    {result.includeEmpiricalCbrEstimate && (
                      <td className="px-3 py-1.5 font-mono">{iv.empiricalCbrEstimatePct != null ? `${iv.empiricalCbrEstimatePct}%` : '—'}</td>
                    )}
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
