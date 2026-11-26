import { useState } from 'react'
import { Plus, Trash2 } from 'lucide-react'
import { CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import type { CbrRawInput, CbrReadingInput, CbrResult } from '@shared/lab'
import { numOrNull, toStr } from '../../hooks'
import { EmptyState, Field } from '../../components/ui'

export const DEFAULT_CBR_INPUT: CbrRawInput = {
  specimenId: 'CBR-1',
  loadUnit: 'kN',
  soaked: true,
  soakingHours: 96,
  swellPct: 0,
  applyConcavityCorrection: false,
  zeroOffsetMm: 0,
  readings: [
    { penetrationMm: 0, load: 0 },
    { penetrationMm: 0.5, load: 0.4 },
    { penetrationMm: 1.0, load: 0.9 },
    { penetrationMm: 1.5, load: 1.4 },
    { penetrationMm: 2.0, load: 2.0 },
    { penetrationMm: 2.5, load: 2.6 },
    { penetrationMm: 3.0, load: 3.0 },
    { penetrationMm: 4.0, load: 3.6 },
    { penetrationMm: 5.0, load: 4.1 },
    { penetrationMm: 7.5, load: 4.9 }
  ]
}

export function CbrTestPanel({
  initialInput,
  result,
  canEdit,
  busy,
  onSave
}: {
  initialInput: CbrRawInput | null
  result: CbrResult | null
  canEdit: boolean
  busy: boolean
  onSave: (input: CbrRawInput) => Promise<void>
}) {
  const init = initialInput ?? DEFAULT_CBR_INPUT
  const [specimenId, setSpecimenId] = useState(init.specimenId)
  const [loadUnit, setLoadUnit] = useState<'kN' | 'N'>(init.loadUnit)
  const [soaked, setSoaked] = useState(init.soaked)
  const [soakingHours, setSoakingHours] = useState(toStr(init.soakingHours))
  const [swellPct, setSwellPct] = useState(toStr(init.swellPct))
  const [applyConcavityCorrection, setApplyConcavityCorrection] = useState(init.applyConcavityCorrection)
  const [zeroOffsetMm, setZeroOffsetMm] = useState(init.zeroOffsetMm)
  const [readings, setReadings] = useState<CbrReadingInput[]>(init.readings)

  const updateReading = (idx: number, patch: Partial<CbrReadingInput>) =>
    setReadings((p) => p.map((r, i) => (i === idx ? { ...r, ...patch } : r)))

  return (
    <div className="space-y-5">
      <div className="card space-y-4 p-4">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold text-slate-900">CBR specimen & load-penetration readings</h3>
          {canEdit && (
            <div className="flex gap-2">
              <button
                className="btn-secondary btn-sm"
                onClick={() => setReadings((p) => [...p, { penetrationMm: 0, load: 0 }])}
              >
                <Plus className="h-3.5 w-3.5" /> Add reading
              </button>
              <button
                className="btn-primary btn-sm"
                disabled={busy}
                onClick={() =>
                  void onSave({
                    specimenId,
                    loadUnit,
                    soaked,
                    soakingHours: soaked ? numOrNull(soakingHours) : null,
                    swellPct: soaked ? numOrNull(swellPct) : null,
                    applyConcavityCorrection,
                    zeroOffsetMm: applyConcavityCorrection ? zeroOffsetMm : 0,
                    readings
                  })
                }
              >
                Save raw measurements
              </button>
            </div>
          )}
        </div>

        <div className="grid grid-cols-4 gap-3">
          <Field label="Specimen ID">
            <input className="input" disabled={!canEdit} value={specimenId} onChange={(e) => setSpecimenId(e.target.value)} />
          </Field>
          <Field label="Load unit">
            <select className="input" disabled={!canEdit} value={loadUnit} onChange={(e) => setLoadUnit(e.target.value as 'kN' | 'N')}>
              <option value="kN">kN</option>
              <option value="N">N</option>
            </select>
          </Field>
          <Field label="Soaking duration (h)">
            <input className="input" type="number" min="0" disabled={!canEdit || !soaked} value={soakingHours} onChange={(e) => setSoakingHours(e.target.value)} />
          </Field>
          <Field label="Swell (%)">
            <input className="input" type="number" step="any" min="0" disabled={!canEdit || !soaked} value={swellPct} onChange={(e) => setSwellPct(e.target.value)} />
          </Field>
        </div>

        <div className="flex flex-wrap items-center gap-6 text-sm text-slate-700">
          <label className="flex items-center gap-2">
            <input type="checkbox" disabled={!canEdit} checked={soaked} onChange={(e) => setSoaked(e.target.checked)} />
            Soaked specimen
          </label>
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              disabled={!canEdit}
              checked={applyConcavityCorrection}
              onChange={(e) => setApplyConcavityCorrection(e.target.checked)}
            />
            Apply zero-offset concavity correction
          </label>
          {applyConcavityCorrection && (
            <div className="flex items-center gap-2">
              <span className="text-xs text-slate-500">Offset (mm):</span>
              <input
                className="input w-24"
                type="number"
                step="any"
                min="0"
                disabled={!canEdit}
                value={zeroOffsetMm}
                onChange={(e) => setZeroOffsetMm(Number(e.target.value))}
              />
            </div>
          )}
        </div>

        <table className="w-full text-left text-sm">
          <thead className="bg-slate-50 text-xs uppercase text-slate-500">
            <tr>
              <th className="px-3 py-2">Penetration (mm)</th>
              <th className="px-3 py-2">Load ({loadUnit})</th>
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
                    step="any"
                    min="0"
                    disabled={!canEdit}
                    value={r.penetrationMm}
                    onChange={(e) => updateReading(idx, { penetrationMm: Number(e.target.value) })}
                  />
                </td>
                <td className="px-3 py-1.5">
                  <input
                    className="input w-40"
                    type="number"
                    step="any"
                    min="0"
                    disabled={!canEdit}
                    value={r.load}
                    onChange={(e) => updateReading(idx, { load: Number(e.target.value) })}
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
        <h3 className="mb-3 text-sm font-semibold text-slate-900">Calculated CBR & load-penetration curve</h3>
        {!result ? (
          <EmptyState title="No calculated results yet" hint="Save raw measurements and click Calculate." />
        ) : (
          <div className="space-y-4">
            <div className="grid grid-cols-5 gap-3">
              <div className="rounded bg-brand-50 p-3">
                <div className="text-xs text-brand-700">Reported CBR</div>
                <div className="font-mono text-lg font-semibold">
                  {result.reportedCbrPct != null ? `${result.reportedCbrPct.toFixed(1)}%` : '—'}
                </div>
              </div>
              <div className="rounded bg-slate-50 p-3">
                <div className="text-xs text-slate-500">CBR @ 2.5 mm</div>
                <div className="font-mono text-base font-semibold">
                  {result.cbr25Pct != null ? `${result.cbr25Pct.toFixed(1)}%` : '—'}
                </div>
                <div className="text-[11px] text-slate-400">
                  {result.loadAt25Kn != null ? `${result.loadAt25Kn} / ${result.standardRef25Kn} kN` : ''}
                </div>
              </div>
              <div className="rounded bg-slate-50 p-3">
                <div className="text-xs text-slate-500">CBR @ 5.0 mm</div>
                <div className="font-mono text-base font-semibold">
                  {result.cbr50Pct != null ? `${result.cbr50Pct.toFixed(1)}%` : '—'}
                </div>
                <div className="text-[11px] text-slate-400">
                  {result.loadAt50Kn != null ? `${result.loadAt50Kn} / ${result.standardRef50Kn} kN` : ''}
                </div>
              </div>
              <div className="rounded bg-slate-50 p-3">
                <div className="text-xs text-slate-500">Governing penetration</div>
                <div className="font-mono text-base font-semibold">
                  {result.governingPenetrationMm != null ? `${result.governingPenetrationMm.toFixed(1)} mm` : '—'}
                </div>
              </div>
            </div>

            {result.curve.length >= 2 && (
              <div className="h-64 rounded border border-slate-200 p-3">
                <ResponsiveContainer>
                  <LineChart data={result.curve} margin={{ top: 10, right: 20, bottom: 20, left: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis
                      dataKey="correctedPenetrationMm"
                      type="number"
                      domain={[0, 'dataMax']}
                      tick={{ fontSize: 11 }}
                      label={{ value: 'Corrected penetration (mm)', position: 'insideBottom', offset: -10, fontSize: 11 }}
                    />
                    <YAxis
                      tick={{ fontSize: 11 }}
                      label={{ value: 'Load (kN)', angle: -90, position: 'insideLeft', fontSize: 11 }}
                    />
                    <Tooltip />
                    <ReferenceLine x={2.5} stroke="#94a3b8" strokeDasharray="3 3" />
                    <ReferenceLine x={5.0} stroke="#94a3b8" strokeDasharray="3 3" />
                    <Line type="monotone" dataKey="loadKn" name="Load (kN)" stroke="#2f6fd6" strokeWidth={2} dot={{ r: 3 }} />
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
