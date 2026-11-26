import { useState } from 'react'
import { Plus, Trash2 } from 'lucide-react'
import type { MoistureRawInput, MoistureResult, MoistureTrialInput } from '@shared/lab'
import { EmptyState } from '../../components/ui'

export const DEFAULT_MOISTURE_INPUT: MoistureRawInput = {
  trials: [
    { containerId: 'Tin 1', containerMassG: 20, wetSoilPlusContainerG: 140, drySoilPlusContainerG: 120 },
    { containerId: 'Tin 2', containerMassG: 20, wetSoilPlusContainerG: 140, drySoilPlusContainerG: 120 }
  ]
}

export function MoistureTestPanel({
  initialInput,
  result,
  canEdit,
  busy,
  onSave
}: {
  initialInput: MoistureRawInput | null
  result: MoistureResult | null
  canEdit: boolean
  busy: boolean
  onSave: (input: MoistureRawInput) => Promise<void>
}) {
  const [trials, setTrials] = useState<MoistureTrialInput[]>(() => initialInput?.trials ?? DEFAULT_MOISTURE_INPUT.trials)

  const update = (idx: number, patch: Partial<MoistureTrialInput>) => {
    setTrials((prev) => prev.map((t, i) => (i === idx ? { ...t, ...patch } : t)))
  }

  return (
    <div className="space-y-5">
      <div className="card p-4">
        <div className="mb-3 flex items-center justify-between">
          <h3 className="text-sm font-semibold text-slate-900">Raw mass measurements (g)</h3>
          {canEdit && (
            <div className="flex gap-2">
              <button
                className="btn-secondary btn-sm"
                onClick={() =>
                  setTrials((p) => [
                    ...p,
                    { containerId: `Tin ${p.length + 1}`, containerMassG: 20, wetSoilPlusContainerG: 0, drySoilPlusContainerG: 0 }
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
              <th className="px-3 py-2">Container ID</th>
              <th className="px-3 py-2">Container mass (g)</th>
              <th className="px-3 py-2">Wet soil + container (g)</th>
              <th className="px-3 py-2">Dry soil + container (g)</th>
              <th className="px-3 py-2" />
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {trials.map((t, idx) => (
              <tr key={idx}>
                <td className="px-3 py-2">
                  <input
                    className="input"
                    disabled={!canEdit}
                    value={t.containerId}
                    onChange={(e) => update(idx, { containerId: e.target.value })}
                  />
                </td>
                <td className="px-3 py-2">
                  <input
                    className="input"
                    type="number"
                    step="any"
                    min="0"
                    disabled={!canEdit}
                    value={t.containerMassG}
                    onChange={(e) => update(idx, { containerMassG: Number(e.target.value) })}
                  />
                </td>
                <td className="px-3 py-2">
                  <input
                    className="input"
                    type="number"
                    step="any"
                    min="0"
                    disabled={!canEdit}
                    value={t.wetSoilPlusContainerG}
                    onChange={(e) => update(idx, { wetSoilPlusContainerG: Number(e.target.value) })}
                  />
                </td>
                <td className="px-3 py-2">
                  <input
                    className="input"
                    type="number"
                    step="any"
                    min="0"
                    disabled={!canEdit}
                    value={t.drySoilPlusContainerG}
                    onChange={(e) => update(idx, { drySoilPlusContainerG: Number(e.target.value) })}
                  />
                </td>
                <td className="px-3 py-2 text-right">
                  {canEdit && trials.length > 1 && (
                    <button
                      className="btn-secondary btn-sm"
                      onClick={() => setTrials((p) => p.filter((_, i) => i !== idx))}
                      title="Remove trial"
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
        <h3 className="mb-3 text-sm font-semibold text-slate-900">Calculated moisture content</h3>
        {!result ? (
          <EmptyState title="No calculated results yet" hint="Save raw measurements and click Calculate." />
        ) : (
          <div className="space-y-4">
            <div className="inline-block rounded-md bg-brand-50 px-4 py-2">
              <div className="text-xs font-semibold uppercase tracking-wide text-brand-700">Average moisture content</div>
              <div className="text-2xl font-semibold text-slate-900">
                {result.averageMoisturePct != null ? `${result.averageMoisturePct.toFixed(1)}%` : '—'}
              </div>
            </div>
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                <tr>
                  <th className="px-3 py-2">Container</th>
                  <th className="px-3 py-2">Water mass (g)</th>
                  <th className="px-3 py-2">Dry soil mass (g)</th>
                  <th className="px-3 py-2">Moisture (%)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {result.trials.map((r, i) => (
                  <tr key={i}>
                    <td className="px-3 py-2 font-medium">{r.containerId}</td>
                    <td className="px-3 py-2 font-mono">{r.waterMassG.toFixed(2)}</td>
                    <td className="px-3 py-2 font-mono">{r.drySoilMassG.toFixed(2)}</td>
                    <td className="px-3 py-2 font-mono font-semibold">{r.moisturePct.toFixed(1)}%</td>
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
