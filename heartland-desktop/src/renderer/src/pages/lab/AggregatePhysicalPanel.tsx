import { useMemo, useState } from 'react'
import { Plus, Trash2 } from 'lucide-react'
import type {
  BulkDensityTrialInput,
  BulkDensityVoidsRawInput,
  BulkDensityVoidsResult,
  OrganicColourPlate,
  OrganicImpuritiesRawInput,
  OrganicImpuritiesResult,
  SandBulkingRawInput,
  SandBulkingResult,
  SandBulkingTrialInput,
  SiltClayRawInput,
  SiltClayResult,
  SiltClayTrialInput
} from '@shared/lab'
import { toStr } from '../../hooks'
import { Field, StatusBadge } from '../../components/ui'

export const DEFAULT_SILT_CLAY: SiltClayRawInput = {
  washingMethod: 'Decantation washing over 0.075 mm sieve (ASTM C117)',
  observations: '',
  trials: [
    { trialId: 'T1', initialDryMassG: 500, finalDryMassG: 485 },
    { trialId: 'T2', initialDryMassG: 500, finalDryMassG: 486 }
  ]
}

export const DEFAULT_SAND_BULKING: SandBulkingRawInput = {
  moistureCondition: 'As-received damp sand',
  observations: '',
  trials: [{ trialId: 'T1', initialWetVolumeMl: 240, saturatedVolumeMl: 200 }]
}

export const DEFAULT_ORGANIC: OrganicImpuritiesRawInput = {
  preparationMethod: '3% NaOH solution shaken and allowed to stand 24 h (ASTM C40)',
  colourObserved: 'PLATE_2',
  standardReference: 'ASTM C40 Gardner Colour Standard No. 11 (Organic Plate No. 3)',
  observations: '',
  conclusion: 'SATISFACTORY'
}

export const DEFAULT_BULK_DENSITY_VOIDS: BulkDensityVoidsRawInput = {
  compactionMethod: 'COMPACTED',
  observations: '',
  trials: [{ trialId: 'T1', measureMassG: 5200, measurePlusAggMassG: 20700, measureVolumeL: 10, aggregateSg: 2.65 }]
}

const numCls =
  'w-full h-7 bg-transparent px-2 text-right font-mono text-xs text-slate-900 outline-none focus:bg-white focus:ring-2 focus:ring-inset focus:ring-brand-600'
const txtCls =
  'w-full h-7 bg-transparent px-2 text-center font-mono text-xs text-slate-900 outline-none focus:bg-white focus:ring-2 focus:ring-inset focus:ring-brand-600'

export function SiltClayPanel({
  initialInput,
  result,
  canEdit,
  busy,
  onSave
}: {
  initialInput: SiltClayRawInput | null
  result: SiltClayResult | null
  canEdit: boolean
  busy: boolean
  onSave: (input: SiltClayRawInput) => Promise<void>
}) {
  const init = initialInput ?? DEFAULT_SILT_CLAY
  const [washingMethod, setWashingMethod] = useState(init.washingMethod)
  const [observations, setObservations] = useState(init.observations)
  const [trials, setTrials] = useState<SiltClayTrialInput[]>(init.trials)

  const avg = useMemo(() => {
    const vals = trials
      .filter((t) => t.initialDryMassG > 0 && t.finalDryMassG <= t.initialDryMassG)
      .map((t) => ((t.initialDryMassG - t.finalDryMassG) / t.initialDryMassG) * 100)
    return vals.length > 0 ? vals.reduce((a, b) => a + b, 0) / vals.length : null
  }, [trials])

  return (
    <div className="card space-y-4 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <h3 className="text-sm font-bold text-slate-900">FINE AGGREGATE — SILT &amp; CLAY (&lt; 75 µm)</h3>
          <StatusBadge tone={result ? 'green' : 'blue'}>{result ? 'Calculated result stored' : 'Live worksheet'}</StatusBadge>
        </div>
        {canEdit && (
          <div className="flex gap-2">
            <button
              className="btn-secondary btn-sm"
              onClick={() => setTrials((p) => [...p, { trialId: `T${p.length + 1}`, initialDryMassG: 500, finalDryMassG: 0 }])}
            >
              <Plus className="h-3.5 w-3.5" /> Add trial
            </button>
            <button className="btn-primary btn-sm" disabled={busy} onClick={() => void onSave({ washingMethod, observations, trials })}>
              Save raw measurements
            </button>
          </div>
        )}
      </div>

      <Field label="Washing method">
        <input className="input" disabled={!canEdit} value={washingMethod} onChange={(e) => setWashingMethod(e.target.value)} />
      </Field>

      <table className="w-full border-collapse border border-slate-400 text-xs">
        <thead>
          <tr className="bg-slate-100 font-semibold">
            <th className="border border-slate-400 px-2 py-1.5">Trial</th>
            <th className="border border-slate-400 px-2 py-1.5">Initial dry mass (g)</th>
            <th className="border border-slate-400 px-2 py-1.5">Mass after washing &amp; drying (g)</th>
            <th className="border border-slate-400 px-2 py-1.5">Loss (g)</th>
            <th className="border border-slate-400 px-2 py-1.5">% Finer than 75 µm</th>
            {canEdit && <th className="w-8 border border-slate-400" />}
          </tr>
        </thead>
        <tbody>
          {trials.map((t, i) => {
            const ok = t.initialDryMassG > 0 && t.finalDryMassG <= t.initialDryMassG
            const loss = ok ? t.initialDryMassG - t.finalDryMassG : null
            const pct = loss != null ? (loss / t.initialDryMassG) * 100 : null
            return (
              <tr key={i}>
                <td className="border border-slate-300 bg-sky-50/40 p-0">
                  <input className={txtCls} disabled={!canEdit} value={t.trialId} onChange={(e) => setTrials((p) => p.map((x, idx) => (idx === i ? { ...x, trialId: e.target.value } : x)))} />
                </td>
                <td className="border border-slate-300 bg-sky-50/40 p-0">
                  <input className={numCls} type="number" step="any" min="0" disabled={!canEdit} value={t.initialDryMassG} onChange={(e) => setTrials((p) => p.map((x, idx) => (idx === i ? { ...x, initialDryMassG: Number(e.target.value) } : x)))} />
                </td>
                <td className="border border-slate-300 bg-sky-50/40 p-0">
                  <input className={numCls} type="number" step="any" min="0" disabled={!canEdit} value={t.finalDryMassG} onChange={(e) => setTrials((p) => p.map((x, idx) => (idx === i ? { ...x, finalDryMassG: Number(e.target.value) } : x)))} />
                </td>
                <td className="border border-slate-300 px-2 text-right font-mono">{loss != null ? loss.toFixed(2) : '—'}</td>
                <td className="border border-slate-300 px-2 text-right font-mono font-semibold">{pct != null ? `${pct.toFixed(2)}%` : '—'}</td>
                {canEdit && (
                  <td className="border border-slate-300 text-center">
                    {trials.length > 1 && (
                      <button className="text-slate-400 hover:text-red-600" onClick={() => setTrials((p) => p.filter((_, idx) => idx !== i))}>
                        <Trash2 className="inline h-3.5 w-3.5" />
                      </button>
                    )}
                  </td>
                )}
              </tr>
            )
          })}
          <tr className="bg-slate-100 font-bold">
            <td colSpan={4} className="border border-slate-400 px-2.5 py-1.5">Average Material Finer Than 75 µm (%)</td>
            <td className="border border-slate-400 px-2 py-1.5 text-right font-mono">{avg != null ? `${avg.toFixed(2)}%` : '—'}</td>
            {canEdit && <td className="border border-slate-400" />}
          </tr>
        </tbody>
      </table>

      <Field label="Observations">
        <textarea className="input" rows={2} disabled={!canEdit} value={observations} onChange={(e) => setObservations(e.target.value)} />
      </Field>
    </div>
  )
}

export function SandBulkingPanel({
  initialInput,
  result,
  canEdit,
  busy,
  onSave
}: {
  initialInput: SandBulkingRawInput | null
  result: SandBulkingResult | null
  canEdit: boolean
  busy: boolean
  onSave: (input: SandBulkingRawInput) => Promise<void>
}) {
  const init = initialInput ?? DEFAULT_SAND_BULKING
  const [moistureCondition, setMoistureCondition] = useState(init.moistureCondition)
  const [observations, setObservations] = useState(init.observations)
  const [trials, setTrials] = useState<SandBulkingTrialInput[]>(init.trials)

  const avg = useMemo(() => {
    const vals = trials.filter((t) => t.saturatedVolumeMl > 0).map((t) => ((t.initialWetVolumeMl - t.saturatedVolumeMl) / t.saturatedVolumeMl) * 100)
    return vals.length > 0 ? vals.reduce((a, b) => a + b, 0) / vals.length : null
  }, [trials])

  return (
    <div className="card space-y-4 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <h3 className="text-sm font-bold text-slate-900">FINE AGGREGATE — BULKING OF SAND</h3>
          <StatusBadge tone={result ? 'green' : 'blue'}>{result ? 'Calculated result stored' : 'Live worksheet'}</StatusBadge>
        </div>
        {canEdit && (
          <div className="flex gap-2">
            <button
              className="btn-secondary btn-sm"
              onClick={() => setTrials((p) => [...p, { trialId: `T${p.length + 1}`, initialWetVolumeMl: 200, saturatedVolumeMl: 180 }])}
            >
              <Plus className="h-3.5 w-3.5" /> Add trial
            </button>
            <button className="btn-primary btn-sm" disabled={busy} onClick={() => void onSave({ moistureCondition, observations, trials })}>
              Save raw measurements
            </button>
          </div>
        )}
      </div>

      <Field label="Sample moisture condition">
        <input className="input" disabled={!canEdit} value={moistureCondition} onChange={(e) => setMoistureCondition(e.target.value)} />
      </Field>

      <table className="w-full border-collapse border border-slate-400 text-xs">
        <thead>
          <tr className="bg-slate-100 font-semibold">
            <th className="border border-slate-400 px-2 py-1.5">Trial</th>
            <th className="border border-slate-400 px-2 py-1.5">Initial wet sand volume (ml)</th>
            <th className="border border-slate-400 px-2 py-1.5">Volume after saturation (ml)</th>
            <th className="border border-slate-400 px-2 py-1.5">Bulking (%)</th>
            {canEdit && <th className="w-8 border border-slate-400" />}
          </tr>
        </thead>
        <tbody>
          {trials.map((t, i) => {
            const pct = t.saturatedVolumeMl > 0 ? ((t.initialWetVolumeMl - t.saturatedVolumeMl) / t.saturatedVolumeMl) * 100 : null
            return (
              <tr key={i}>
                <td className="border border-slate-300 bg-sky-50/40 p-0">
                  <input className={txtCls} disabled={!canEdit} value={t.trialId} onChange={(e) => setTrials((p) => p.map((x, idx) => (idx === i ? { ...x, trialId: e.target.value } : x)))} />
                </td>
                <td className="border border-slate-300 bg-sky-50/40 p-0">
                  <input className={numCls} type="number" step="any" min="0" disabled={!canEdit} value={t.initialWetVolumeMl} onChange={(e) => setTrials((p) => p.map((x, idx) => (idx === i ? { ...x, initialWetVolumeMl: Number(e.target.value) } : x)))} />
                </td>
                <td className="border border-slate-300 bg-sky-50/40 p-0">
                  <input className={numCls} type="number" step="any" min="0" disabled={!canEdit} value={t.saturatedVolumeMl} onChange={(e) => setTrials((p) => p.map((x, idx) => (idx === i ? { ...x, saturatedVolumeMl: Number(e.target.value) } : x)))} />
                </td>
                <td className="border border-slate-300 px-2 text-right font-mono font-semibold">{pct != null ? `${pct.toFixed(1)}%` : '—'}</td>
                {canEdit && (
                  <td className="border border-slate-300 text-center">
                    {trials.length > 1 && (
                      <button className="text-slate-400 hover:text-red-600" onClick={() => setTrials((p) => p.filter((_, idx) => idx !== i))}>
                        <Trash2 className="inline h-3.5 w-3.5" />
                      </button>
                    )}
                  </td>
                )}
              </tr>
            )
          })}
          <tr className="bg-slate-100 font-bold">
            <td colSpan={3} className="border border-slate-400 px-2.5 py-1.5">Average Bulking (%)</td>
            <td className="border border-slate-400 px-2 py-1.5 text-right font-mono">{avg != null ? `${avg.toFixed(1)}%` : '—'}</td>
            {canEdit && <td className="border border-slate-400" />}
          </tr>
        </tbody>
      </table>

      <Field label="Observations">
        <textarea className="input" rows={2} disabled={!canEdit} value={observations} onChange={(e) => setObservations(e.target.value)} />
      </Field>
    </div>
  )
}

export function OrganicImpuritiesPanel({
  initialInput,
  result,
  canEdit,
  busy,
  onSave
}: {
  initialInput: OrganicImpuritiesRawInput | null
  result: OrganicImpuritiesResult | null
  canEdit: boolean
  busy: boolean
  onSave: (input: OrganicImpuritiesRawInput) => Promise<void>
}) {
  const init = initialInput ?? DEFAULT_ORGANIC
  const [preparationMethod, setPreparationMethod] = useState(init.preparationMethod)
  const [colourObserved, setColourObserved] = useState<OrganicColourPlate>(init.colourObserved)
  const [standardReference, setStandardReference] = useState(init.standardReference)
  const [observations, setObservations] = useState(init.observations)
  const [conclusion, setConclusion] = useState<OrganicImpuritiesRawInput['conclusion']>(init.conclusion)

  return (
    <div className="card space-y-4 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <h3 className="text-sm font-bold text-slate-900">FINE AGGREGATE — ORGANIC IMPURITIES (QUALITATIVE)</h3>
          <StatusBadge tone={result ? 'green' : 'blue'}>{result ? 'Calculated result stored' : 'Qualitative worksheet'}</StatusBadge>
        </div>
        {canEdit && (
          <button
            className="btn-primary btn-sm"
            disabled={busy}
            onClick={() => void onSave({ preparationMethod, colourObserved, standardReference, observations, conclusion })}
          >
            Save raw observations
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        <Field label="Sample preparation & reagent">
          <input className="input" disabled={!canEdit} value={preparationMethod} onChange={(e) => setPreparationMethod(e.target.value)} />
        </Field>
        <Field label="Standard colour reference">
          <input className="input" disabled={!canEdit} value={standardReference} onChange={(e) => setStandardReference(e.target.value)} />
        </Field>
        <Field label="Colour comparison observation">
          <select className="input" disabled={!canEdit} value={colourObserved} onChange={(e) => setColourObserved(e.target.value as OrganicColourPlate)}>
            <option value="PLATE_1">Organic Plate No. 1 (Clear / Very Light)</option>
            <option value="PLATE_2">Organic Plate No. 2 (Light Straw)</option>
            <option value="PLATE_3">Organic Plate No. 3 (Gardner Standard No. 11)</option>
            <option value="PLATE_4">Organic Plate No. 4 (Amber / Darker)</option>
            <option value="PLATE_5">Organic Plate No. 5 (Dark Brown)</option>
            <option value="LIGHTER_THAN_STANDARD">Lighter than Standard Reference</option>
            <option value="EQUAL_TO_STANDARD">Equal to Standard Reference</option>
            <option value="DARKER_THAN_STANDARD">Darker than Standard Reference</option>
          </select>
        </Field>
        <Field label="Technician qualitative conclusion">
          <select
            className="input"
            disabled={!canEdit}
            value={conclusion}
            onChange={(e) => setConclusion(e.target.value as OrganicImpuritiesRawInput['conclusion'])}
          >
            <option value="SATISFACTORY">Satisfactory (Lighter than or equal to reference)</option>
            <option value="REQUIRES_FURTHER_TESTING">Darker — Requires Mortar-Strength Testing (ASTM C87)</option>
            <option value="UNSATISFACTORY">Unsatisfactory (Excessive Organic Impurities)</option>
          </select>
        </Field>
      </div>

      <Field label="Observations & remarks">
        <textarea className="input" rows={2} disabled={!canEdit} value={observations} onChange={(e) => setObservations(e.target.value)} />
      </Field>

      {result && (
        <div className="rounded border border-slate-300 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-800">
          {result.qualitativeSummary}
        </div>
      )}
    </div>
  )
}

export function BulkDensityVoidsPanel({
  initialInput,
  result,
  canEdit,
  busy,
  onSave
}: {
  initialInput: BulkDensityVoidsRawInput | null
  result: BulkDensityVoidsResult | null
  canEdit: boolean
  busy: boolean
  onSave: (input: BulkDensityVoidsRawInput) => Promise<void>
}) {
  const init = initialInput ?? DEFAULT_BULK_DENSITY_VOIDS
  const [compactionMethod, setCompactionMethod] = useState<'LOOSE' | 'COMPACTED'>(init.compactionMethod)
  const [observations, setObservations] = useState(init.observations)
  const [trials, setTrials] = useState<BulkDensityTrialInput[]>(init.trials)

  const live = useMemo(() => {
    const rows = trials.map((t) => {
      const net = t.measurePlusAggMassG - t.measureMassG
      const bd = t.measureVolumeL > 0 && net > 0 ? net / t.measureVolumeL : null
      const voids = bd != null && t.aggregateSg != null && t.aggregateSg > 0 ? (1 - bd / (t.aggregateSg * 1000)) * 100 : null
      return { net: net > 0 ? net : null, bd, voids }
    })
    const validBd = rows.map((r) => r.bd).filter((v): v is number => v != null)
    const validVoids = rows.map((r) => r.voids).filter((v): v is number => v != null)
    return {
      rows,
      avgBd: validBd.length > 0 ? Math.round(validBd.reduce((a, b) => a + b, 0) / validBd.length) : null,
      avgVoids: validVoids.length > 0 ? validVoids.reduce((a, b) => a + b, 0) / validVoids.length : null
    }
  }, [trials])

  return (
    <div className="card space-y-4 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <h3 className="text-sm font-bold text-slate-900">COARSE AGGREGATE — BULK DENSITY &amp; VOIDS</h3>
          <StatusBadge tone={result ? 'green' : 'blue'}>{result ? 'Calculated result stored' : 'Live worksheet'}</StatusBadge>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select
            className="input h-8 py-1 text-xs"
            disabled={!canEdit}
            value={compactionMethod}
            onChange={(e) => setCompactionMethod(e.target.value as 'LOOSE' | 'COMPACTED')}
          >
            <option value="COMPACTED">Compacted (Rodded / Jigged)</option>
            <option value="LOOSE">Loose (Shoveling / Pouring)</option>
          </select>
          {canEdit && (
            <>
              <button
                className="btn-secondary btn-sm"
                onClick={() => setTrials((p) => [...p, { trialId: `T${p.length + 1}`, measureMassG: 5200, measurePlusAggMassG: 0, measureVolumeL: 10, aggregateSg: 2.65 }])}
              >
                <Plus className="h-3.5 w-3.5" /> Add trial
              </button>
              <button className="btn-primary btn-sm" disabled={busy} onClick={() => void onSave({ compactionMethod, observations, trials })}>
                Save raw measurements
              </button>
            </>
          )}
        </div>
      </div>

      <table className="w-full border-collapse border border-slate-400 text-xs">
        <thead>
          <tr className="bg-slate-100 font-semibold">
            <th className="border border-slate-400 px-2 py-1.5">Trial</th>
            <th className="border border-slate-400 px-2 py-1.5">Measure mass (g)</th>
            <th className="border border-slate-400 px-2 py-1.5">Measure + Agg (g)</th>
            <th className="border border-slate-400 px-2 py-1.5">Volume (L)</th>
            <th className="border border-slate-400 px-2 py-1.5">Agg SG (opt.)</th>
            <th className="border border-slate-400 px-2 py-1.5">Bulk Density (kg/m³)</th>
            <th className="border border-slate-400 px-2 py-1.5">Voids (%)</th>
            {canEdit && <th className="w-8 border border-slate-400" />}
          </tr>
        </thead>
        <tbody>
          {trials.map((t, i) => {
            const row = live.rows[i]
            return (
              <tr key={i}>
                <td className="border border-slate-300 bg-sky-50/40 p-0">
                  <input className={txtCls} disabled={!canEdit} value={t.trialId} onChange={(e) => setTrials((p) => p.map((x, idx) => (idx === i ? { ...x, trialId: e.target.value } : x)))} />
                </td>
                <td className="border border-slate-300 bg-sky-50/40 p-0">
                  <input className={numCls} type="number" step="any" min="0" disabled={!canEdit} value={t.measureMassG} onChange={(e) => setTrials((p) => p.map((x, idx) => (idx === i ? { ...x, measureMassG: Number(e.target.value) } : x)))} />
                </td>
                <td className="border border-slate-300 bg-sky-50/40 p-0">
                  <input className={numCls} type="number" step="any" min="0" disabled={!canEdit} value={t.measurePlusAggMassG} onChange={(e) => setTrials((p) => p.map((x, idx) => (idx === i ? { ...x, measurePlusAggMassG: Number(e.target.value) } : x)))} />
                </td>
                <td className="border border-slate-300 bg-sky-50/40 p-0">
                  <input className={numCls} type="number" step="any" min="0" disabled={!canEdit} value={t.measureVolumeL} onChange={(e) => setTrials((p) => p.map((x, idx) => (idx === i ? { ...x, measureVolumeL: Number(e.target.value) } : x)))} />
                </td>
                <td className="border border-slate-300 bg-sky-50/40 p-0">
                  <input className={numCls} type="number" step="any" min="1.5" max="4" disabled={!canEdit} value={toStr(t.aggregateSg)} onChange={(e) => setTrials((p) => p.map((x, idx) => (idx === i ? { ...x, aggregateSg: e.target.value === '' ? null : Number(e.target.value) } : x)))} />
                </td>
                <td className="border border-slate-300 px-2 text-right font-mono font-semibold">{row.bd != null ? Math.round(row.bd) : '—'}</td>
                <td className="border border-slate-300 px-2 text-right font-mono font-semibold">{row.voids != null ? `${row.voids.toFixed(1)}%` : '—'}</td>
                {canEdit && (
                  <td className="border border-slate-300 text-center">
                    {trials.length > 1 && (
                      <button className="text-slate-400 hover:text-red-600" onClick={() => setTrials((p) => p.filter((_, idx) => idx !== i))}>
                        <Trash2 className="inline h-3.5 w-3.5" />
                      </button>
                    )}
                  </td>
                )}
              </tr>
            )
          })}
          <tr className="bg-slate-100 font-bold">
            <td colSpan={5} className="border border-slate-400 px-2.5 py-1.5">Average ({compactionMethod})</td>
            <td className="border border-slate-400 px-2 py-1.5 text-right font-mono">
              {live.avgBd != null ? `${live.avgBd} kg/m³` : '—'}
            </td>
            <td className="border border-slate-400 px-2 py-1.5 text-right font-mono">
              {live.avgVoids != null ? `${live.avgVoids.toFixed(1)}%` : '—'}
            </td>
            {canEdit && <td className="border border-slate-400" />}
          </tr>
        </tbody>
      </table>

      <Field label="Observations">
        <textarea className="input" rows={2} disabled={!canEdit} value={observations} onChange={(e) => setObservations(e.target.value)} />
      </Field>
    </div>
  )
}
