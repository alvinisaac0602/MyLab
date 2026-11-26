import { useState } from 'react'
import { Plus, Trash2 } from 'lucide-react'
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import type { SieveRawInput, SieveResult, SieveRowInput } from '@shared/lab'
import { EmptyState, Field } from '../../components/ui'

export const DEFAULT_SIEVE_INPUT: SieveRawInput = {
  totalDryMassG: 1000,
  panMassG: 0,
  washingUsed: false,
  sieves: [
    { sieveSizeMm: 19.0, massRetainedG: 0 },
    { sieveSizeMm: 9.5, massRetainedG: 0 },
    { sieveSizeMm: 4.75, massRetainedG: 0 },
    { sieveSizeMm: 2.0, massRetainedG: 0 },
    { sieveSizeMm: 0.425, massRetainedG: 0 },
    { sieveSizeMm: 0.075, massRetainedG: 0 }
  ]
}

export function SieveTestPanel({
  initialInput,
  result,
  canEdit,
  busy,
  onSave
}: {
  initialInput: SieveRawInput | null
  result: SieveResult | null
  canEdit: boolean
  busy: boolean
  onSave: (input: SieveRawInput) => Promise<void>
}) {
  const [totalDryMassG, setTotalDryMassG] = useState(initialInput?.totalDryMassG ?? DEFAULT_SIEVE_INPUT.totalDryMassG)
  const [panMassG, setPanMassG] = useState(initialInput?.panMassG ?? DEFAULT_SIEVE_INPUT.panMassG)
  const [washingUsed, setWashingUsed] = useState(initialInput?.washingUsed ?? false)
  const [sieves, setSieves] = useState<SieveRowInput[]>(() => initialInput?.sieves ?? DEFAULT_SIEVE_INPUT.sieves)

  const updateRow = (idx: number, patch: Partial<SieveRowInput>) => {
    setSieves((prev) => prev.map((r, i) => (i === idx ? { ...r, ...patch } : r)))
  }

  return (
    <div className="space-y-5">
      <div className="card space-y-4 p-4">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold text-slate-900">Sieve raw measurements</h3>
          {canEdit && (
            <div className="flex gap-2">
              <button
                className="btn-secondary btn-sm"
                onClick={() => setSieves((p) => [...p, { sieveSizeMm: 0.15, massRetainedG: 0 }])}
              >
                <Plus className="h-3.5 w-3.5" /> Add sieve
              </button>
              <button
                className="btn-primary btn-sm"
                disabled={busy}
                onClick={() => void onSave({ totalDryMassG, panMassG, washingUsed, sieves })}
              >
                Save raw measurements
              </button>
            </div>
          )}
        </div>

        <div className="grid grid-cols-3 gap-4">
          <Field label="Total dry sample mass (g)">
            <input
              className="input"
              type="number"
              step="any"
              min="0"
              disabled={!canEdit}
              value={totalDryMassG}
              onChange={(e) => setTotalDryMassG(Number(e.target.value))}
            />
          </Field>
          <Field label="Pan mass (g)">
            <input
              className="input"
              type="number"
              step="any"
              min="0"
              disabled={!canEdit}
              value={panMassG}
              onChange={(e) => setPanMassG(Number(e.target.value))}
            />
          </Field>
          <div className="flex items-end pb-2">
            <label className="flex items-center gap-2 text-sm text-slate-700">
              <input
                type="checkbox"
                disabled={!canEdit}
                checked={washingUsed}
                onChange={(e) => setWashingUsed(e.target.checked)}
              />
              Washed on 0.075 mm sieve
            </label>
          </div>
        </div>

        <table className="w-full text-left text-sm">
          <thead className="bg-slate-50 text-xs uppercase text-slate-500">
            <tr>
              <th className="px-3 py-2">Sieve aperture (mm)</th>
              <th className="px-3 py-2">Mass retained (g)</th>
              <th className="px-3 py-2" />
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {sieves.map((s, idx) => (
              <tr key={idx}>
                <td className="px-3 py-1.5">
                  <input
                    className="input w-40"
                    type="number"
                    step="any"
                    min="0"
                    disabled={!canEdit}
                    value={s.sieveSizeMm}
                    onChange={(e) => updateRow(idx, { sieveSizeMm: Number(e.target.value) })}
                  />
                </td>
                <td className="px-3 py-1.5">
                  <input
                    className="input w-40"
                    type="number"
                    step="any"
                    min="0"
                    disabled={!canEdit}
                    value={s.massRetainedG}
                    onChange={(e) => updateRow(idx, { massRetainedG: Number(e.target.value) })}
                  />
                </td>
                <td className="px-3 py-1.5 text-right">
                  {canEdit && sieves.length > 1 && (
                    <button
                      className="btn-secondary btn-sm"
                      onClick={() => setSieves((p) => p.filter((_, i) => i !== idx))}
                    >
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
        <h3 className="mb-3 text-sm font-semibold text-slate-900">Gradation results & particle-size curve</h3>
        {!result ? (
          <EmptyState title="No calculated results yet" hint="Save raw measurements and click Calculate." />
        ) : (
          <div className="space-y-5">
            <div className="grid grid-cols-6 gap-3">
              <div className="rounded bg-slate-50 p-3">
                <div className="text-xs text-slate-500">Sum mass</div>
                <div className="font-mono text-base font-semibold">{result.sumMassG.toFixed(1)} g</div>
              </div>
              <div className="rounded bg-slate-50 p-3">
                <div className="text-xs text-slate-500">Mass discrepancy</div>
                <div className="font-mono text-base font-semibold">{result.massLossPct.toFixed(2)}%</div>
              </div>
              <div className="rounded bg-slate-50 p-3">
                <div className="text-xs text-slate-500">D10</div>
                <div className="font-mono text-base font-semibold">{result.d10Mm != null ? `${result.d10Mm} mm` : '—'}</div>
              </div>
              <div className="rounded bg-slate-50 p-3">
                <div className="text-xs text-slate-500">D30</div>
                <div className="font-mono text-base font-semibold">{result.d30Mm != null ? `${result.d30Mm} mm` : '—'}</div>
              </div>
              <div className="rounded bg-slate-50 p-3">
                <div className="text-xs text-slate-500">D60</div>
                <div className="font-mono text-base font-semibold">{result.d60Mm != null ? `${result.d60Mm} mm` : '—'}</div>
              </div>
              <div className="rounded bg-slate-50 p-3">
                <div className="text-xs text-slate-500">Cu / Cc</div>
                <div className="font-mono text-base font-semibold">
                  {result.cu ?? '—'} / {result.cc ?? '—'}
                </div>
              </div>
            </div>

            {result.curve.filter((c) => c.sieveSizeMm > 0).length >= 2 && (
              <div className="h-64 rounded border border-slate-200 p-3">
                <ResponsiveContainer>
                  <LineChart data={result.curve.filter((c) => c.sieveSizeMm > 0)} margin={{ top: 10, right: 20, bottom: 20, left: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis
                      dataKey="sieveSizeMm"
                      type="number"
                      scale="log"
                      domain={['dataMin', 'dataMax']}
                      tick={{ fontSize: 11 }}
                      label={{ value: 'Particle diameter (mm, log)', position: 'insideBottom', offset: -10, fontSize: 11 }}
                    />
                    <YAxis
                      domain={[0, 100]}
                      tick={{ fontSize: 11 }}
                      label={{ value: '% Passing', angle: -90, position: 'insideLeft', fontSize: 11 }}
                    />
                    <Tooltip />
                    <Line type="monotone" dataKey="pctPassing" name="% Passing" stroke="#2f6fd6" strokeWidth={2} dot={{ r: 3 }} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            )}

            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                <tr>
                  <th className="px-3 py-2">Sieve (mm)</th>
                  <th className="px-3 py-2">Retained (g)</th>
                  <th className="px-3 py-2">% Retained</th>
                  <th className="px-3 py-2">Cum. % Retained</th>
                  <th className="px-3 py-2">% Passing</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {result.rows.map((r) => (
                  <tr key={r.sieveSizeMm}>
                    <td className="px-3 py-1.5 font-mono">{r.sieveSizeMm}</td>
                    <td className="px-3 py-1.5 font-mono">{r.massRetainedG.toFixed(2)}</td>
                    <td className="px-3 py-1.5 font-mono">{r.pctRetained.toFixed(2)}%</td>
                    <td className="px-3 py-1.5 font-mono">{r.cumPctRetained.toFixed(2)}%</td>
                    <td className="px-3 py-1.5 font-mono font-semibold">{r.pctPassing.toFixed(2)}%</td>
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
