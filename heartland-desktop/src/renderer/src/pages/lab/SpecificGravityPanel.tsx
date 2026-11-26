import { useState } from 'react'
import { Plus, Trash2 } from 'lucide-react'
import type { SpecificGravityRawInput, SpecificGravityResult, SpecificGravityTrialInput } from '@shared/lab'
import { numOrNull, toStr } from '../../hooks'
import { EmptyState } from '../../components/ui'

export const DEFAULT_SG_INPUT: SpecificGravityRawInput = {
  trials: [
    { pycnometerId: 'Pyc 1', m1PycnometerEmptyG: 50, m2PycnometerDrySoilG: 100, m3PycnometerSoilWaterG: 181.48, m4PycnometerWaterG: 150, testTemperatureC: 20 }
  ]
}

export function SpecificGravityPanel({
  initialInput,
  result,
  canEdit,
  busy,
  onSave
}: {
  initialInput: SpecificGravityRawInput | null
  result: SpecificGravityResult | null
  canEdit: boolean
  busy: boolean
  onSave: (input: SpecificGravityRawInput) => Promise<void>
}) {
  const [trials, setTrials] = useState<SpecificGravityTrialInput[]>(() => initialInput?.trials ?? DEFAULT_SG_INPUT.trials)
  const update = (idx: number, patch: Partial<SpecificGravityTrialInput>) =>
    setTrials((p) => p.map((t, i) => (i === idx ? { ...t, ...patch } : t)))

  return (
    <div className="space-y-5">
      <div className="card p-4">
        <div className="mb-3 flex items-center justify-between">
          <h3 className="text-sm font-semibold text-slate-900">Pycnometer mass measurements (g)</h3>
          {canEdit && (
            <div className="flex gap-2">
              <button
                className="btn-secondary btn-sm"
                onClick={() =>
                  setTrials((p) => [
                    ...p,
                    { pycnometerId: `Pyc ${p.length + 1}`, m1PycnometerEmptyG: 50, m2PycnometerDrySoilG: 100, m3PycnometerSoilWaterG: 181, m4PycnometerWaterG: 150, testTemperatureC: 20 }
                  ])
                }
              >
                <Plus className="h-3.5 w-3.5" /> Add trial
              </button>
              <button className="btn-primary btn-sm" disabled={busy} onClick={() => void onSave({ trials })}>
                Save raw measurements
              </button>
            </div>
          )}
        </div>

        <table className="w-full text-left text-sm">
          <thead className="bg-slate-50 text-xs uppercase text-slate-500">
            <tr>
              <th className="px-2 py-2">Pycnometer</th>
              <th className="px-2 py-2">m1 Empty (g)</th>
              <th className="px-2 py-2">m2 + Dry soil (g)</th>
              <th className="px-2 py-2">m3 + Soil + Water (g)</th>
              <th className="px-2 py-2">m4 + Water (g)</th>
              <th className="px-2 py-2">Temp (°C)</th>
              <th className="px-2 py-2" />
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {trials.map((t, idx) => (
              <tr key={idx}>
                <td className="px-2 py-1.5">
                  <input className="input" disabled={!canEdit} value={t.pycnometerId} onChange={(e) => update(idx, { pycnometerId: e.target.value })} />
                </td>
                <td className="px-2 py-1.5">
                  <input className="input" type="number" step="any" min="0" disabled={!canEdit} value={t.m1PycnometerEmptyG} onChange={(e) => update(idx, { m1PycnometerEmptyG: Number(e.target.value) })} />
                </td>
                <td className="px-2 py-1.5">
                  <input className="input" type="number" step="any" min="0" disabled={!canEdit} value={t.m2PycnometerDrySoilG} onChange={(e) => update(idx, { m2PycnometerDrySoilG: Number(e.target.value) })} />
                </td>
                <td className="px-2 py-1.5">
                  <input className="input" type="number" step="any" min="0" disabled={!canEdit} value={t.m3PycnometerSoilWaterG} onChange={(e) => update(idx, { m3PycnometerSoilWaterG: Number(e.target.value) })} />
                </td>
                <td className="px-2 py-1.5">
                  <input className="input" type="number" step="any" min="0" disabled={!canEdit} value={t.m4PycnometerWaterG} onChange={(e) => update(idx, { m4PycnometerWaterG: Number(e.target.value) })} />
                </td>
                <td className="px-2 py-1.5">
                  <input className="input w-20" type="number" step="any" disabled={!canEdit} value={toStr(t.testTemperatureC)} onChange={(e) => update(idx, { testTemperatureC: numOrNull(e.target.value) })} />
                </td>
                <td className="px-2 py-1.5 text-right">
                  {canEdit && trials.length > 1 && (
                    <button className="btn-secondary btn-sm" onClick={() => setTrials((p) => p.filter((_, i) => i !== idx))}>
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
        <h3 className="mb-3 text-sm font-semibold text-slate-900">Calculated specific gravity (Gs)</h3>
        {!result ? (
          <EmptyState title="No calculated results yet" hint="Save raw measurements and click Calculate." />
        ) : (
          <div className="space-y-4">
            <div className="inline-block rounded-md bg-brand-50 px-4 py-2">
              <div className="text-xs font-semibold uppercase tracking-wide text-brand-700">Average specific gravity (Gs)</div>
              <div className="text-2xl font-semibold text-slate-900">
                {result.averageGs != null ? result.averageGs.toFixed(3) : '—'}
              </div>
            </div>
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                <tr>
                  <th className="px-3 py-2">Pycnometer</th>
                  <th className="px-3 py-2">Dry soil mass (g)</th>
                  <th className="px-3 py-2">Displaced water mass (g)</th>
                  <th className="px-3 py-2">Gs</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {result.trials.map((r, i) => (
                  <tr key={i}>
                    <td className="px-3 py-1.5 font-medium">{r.pycnometerId}</td>
                    <td className="px-3 py-1.5 font-mono">{r.drySoilMassG.toFixed(2)}</td>
                    <td className="px-3 py-1.5 font-mono">{r.displacedWaterMassG.toFixed(2)}</td>
                    <td className="px-3 py-1.5 font-mono font-semibold">{r.specificGravity.toFixed(3)}</td>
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
