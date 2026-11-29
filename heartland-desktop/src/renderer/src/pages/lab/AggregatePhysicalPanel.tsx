import { useMemo, useRef, useState, type KeyboardEvent } from 'react'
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
import { numOrNull, toStr } from '../../hooks'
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
  sampleSource: '',
  sampleDescription: 'C/AGGREGATES',
  observations: '',
  trials: [
    { trialId: 'A', measureMassG: 926.7, measurePlusAggMassG: 5131.0, measureVolumeL: 2.659427, volumeCm3: 2659.427, aggregateSg: null },
    { trialId: 'B', measureMassG: 926.7, measurePlusAggMassG: 5103.0, measureVolumeL: 2.659427, volumeCm3: 2659.427, aggregateSg: null },
    { trialId: 'C', measureMassG: 926.7, measurePlusAggMassG: 5117.0, measureVolumeL: 2.659427, volumeCm3: 2659.427, aggregateSg: null }
  ],
  looseTrials: [
    { trialId: 'A', measureMassG: 926.7, measurePlusAggMassG: 4778.1, measureVolumeL: 2.659427, volumeCm3: 2659.427, aggregateSg: null },
    { trialId: 'B', measureMassG: 926.7, measurePlusAggMassG: 4816.1, measureVolumeL: 2.659427, volumeCm3: 2659.427, aggregateSg: null },
    { trialId: 'C', measureMassG: 926.7, measurePlusAggMassG: 4797.1, measureVolumeL: 2.659427, volumeCm3: 2659.427, aggregateSg: null }
  ]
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
  const gridRef = useRef<HTMLDivElement>(null)
  const init = initialInput ?? DEFAULT_BULK_DENSITY_VOIDS
  const normalizeTrials = (list: BulkDensityTrialInput[]) =>
    list.map((t) => ({
      ...t,
      volumeCm3: t.volumeCm3 ?? Number((t.measureVolumeL * 1000).toFixed(3))
    }))

  const [sampleSource, setSampleSource] = useState(init.sampleSource ?? '')
  const [sampleDescription, setSampleDescription] = useState(init.sampleDescription ?? '')
  const [observations, setObservations] = useState(init.observations)
  const [aggregateSg, setAggregateSg] = useState<string>(toStr(init.trials[0]?.aggregateSg ?? null))
  const [roddedTrials, setRoddedTrials] = useState<BulkDensityTrialInput[]>(() => normalizeTrials(init.trials))
  const [looseTrials, setLooseTrials] = useState<BulkDensityTrialInput[]>(() =>
    normalizeTrials(init.looseTrials ?? DEFAULT_BULK_DENSITY_VOIDS.looseTrials!)
  )

  const evalBlock = (list: BulkDensityTrialInput[], sgVal: number | null) => {
    const perTrial = list.map((t) => {
      const volCm3 = t.volumeCm3 ?? t.measureVolumeL * 1000
      const net = t.measurePlusAggMassG - t.measureMassG
      const densityGCm3 = volCm3 > 0 && net > 0 ? net / volCm3 : null
      const bdKg = densityGCm3 != null ? densityGCm3 * 1000 : null
      const voids = bdKg != null && sgVal != null && sgVal > 0 ? (1 - bdKg / (sgVal * 1000)) * 100 : null
      return { volCm3, net: net > 0 ? net : null, densityGCm3, voids }
    })
    const valid = perTrial.map((r) => r.densityGCm3).filter((v): v is number => v != null)
    const validVoids = perTrial.map((r) => r.voids).filter((v): v is number => v != null)
    return {
      perTrial,
      avgG: valid.length > 0 ? valid.reduce((a, b) => a + b, 0) / valid.length : null,
      avgVoids: validVoids.length > 0 ? validVoids.reduce((a, b) => a + b, 0) / validVoids.length : null
    }
  }

  const live = useMemo(() => {
    const sgVal = numOrNull(aggregateSg)
    return {
      rodded: evalBlock(roddedTrials, sgVal),
      loose: evalBlock(looseTrials, sgVal)
    }
  }, [roddedTrials, looseTrials, aggregateSg])

  const handleCellKey = (e: KeyboardEvent<HTMLInputElement>, sheet: string, col: number, row: number) => {
    if (e.key !== 'Enter' && e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return
    e.preventDefault()
    const nextRow = e.key === 'ArrowUp' ? row - 1 : row + 1
    const target = gridRef.current?.querySelector<HTMLInputElement>(
      `input[data-sheet="${sheet}"][data-col="${col}"][data-row="${nextRow}"]`
    )
    if (target) {
      target.focus()
      target.select()
    }
  }

  const handleSave = () => {
    const sgVal = numOrNull(aggregateSg)
    const syncList = (list: BulkDensityTrialInput[]) =>
      list.map((t) => {
        const volCm3 = t.volumeCm3 ?? t.measureVolumeL * 1000
        return {
          ...t,
          volumeCm3: volCm3,
          measureVolumeL: Number((volCm3 / 1000).toFixed(6)),
          aggregateSg: sgVal
        }
      })
    void onSave({
      compactionMethod: 'COMPACTED',
      sampleSource,
      sampleDescription,
      observations,
      trials: syncList(roddedTrials),
      looseTrials: syncList(looseTrials)
    })
  }

  const renderSection = (
    title: string,
    densityLabel: string,
    sheetKey: 'rodded' | 'loose',
    list: BulkDensityTrialInput[],
    setList: React.Dispatch<React.SetStateAction<BulkDensityTrialInput[]>>,
    evalData: ReturnType<typeof evalBlock>
  ) => {
    const updateItem = (idx: number, patch: Partial<BulkDensityTrialInput>) =>
      setList((p) => p.map((x, i) => (i === idx ? { ...x, ...patch } : x)))

    return (
      <div className="space-y-1.5">
        <div className="flex items-center justify-between">
          <div className="text-xs font-bold uppercase tracking-wide text-slate-800">{title}</div>
          {canEdit && (
            <button
              type="button"
              className="btn-secondary btn-sm"
              onClick={() => {
                const last = list[list.length - 1]
                const nextLetter = String.fromCharCode(65 + list.length)
                setList((p) => [
                  ...p,
                  {
                    trialId: nextLetter,
                    measureMassG: last?.measureMassG ?? 926.7,
                    measurePlusAggMassG: 0,
                    measureVolumeL: last?.measureVolumeL ?? 2.659427,
                    volumeCm3: last?.volumeCm3 ?? 2659.427,
                    aggregateSg: numOrNull(aggregateSg)
                  }
                ])
              }}
            >
              <Plus className="h-3.5 w-3.5" /> Add test column
            </button>
          )}
        </div>
        <div className="overflow-x-auto">
          <table className="w-full border-collapse border border-slate-400 text-xs">
            <thead>
              <tr className="bg-slate-100 font-semibold text-slate-800">
                <th className="w-52 border border-slate-400 px-2.5 py-1.5 text-left">Test Number</th>
                <th className="w-16 border border-slate-400 px-2 py-1.5 text-center">Unit</th>
                {list.map((t, idx) => (
                  <th key={idx} className="min-w-[120px] border border-slate-400 p-0">
                    <div className="flex items-center">
                      <input
                        className={`${txtCls} font-bold`}
                        disabled={!canEdit}
                        value={t.trialId}
                        onChange={(e) => updateItem(idx, { trialId: e.target.value })}
                      />
                      {canEdit && list.length > 1 && (
                        <button
                          type="button"
                          className="px-1.5 text-slate-400 hover:text-red-600"
                          onClick={() => setList((p) => p.filter((_, i) => i !== idx))}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              <tr>
                <td className="border border-slate-300 bg-slate-50 px-2.5 py-1.5 font-medium">Mass of can</td>
                <td className="border border-slate-300 px-2 py-1.5 text-center font-mono text-slate-500">g</td>
                {list.map((t, idx) => (
                  <td key={idx} className={`border border-slate-300 p-0 ${canEdit ? 'bg-sky-50/40' : 'bg-white'}`}>
                    <input
                      data-sheet={sheetKey}
                      data-col={idx}
                      data-row={0}
                      className={txtCls}
                      type="number"
                      step="any"
                      min="0"
                      disabled={!canEdit}
                      value={t.measureMassG}
                      onKeyDown={(e) => handleCellKey(e, sheetKey, idx, 0)}
                      onChange={(e) => updateItem(idx, { measureMassG: Number(e.target.value) })}
                    />
                  </td>
                ))}
              </tr>
              <tr>
                <td className="border border-slate-300 bg-slate-50 px-2.5 py-1.5 font-medium">Mass of sample + can</td>
                <td className="border border-slate-300 px-2 py-1.5 text-center font-mono text-slate-500">g</td>
                {list.map((t, idx) => (
                  <td key={idx} className={`border border-slate-300 p-0 ${canEdit ? 'bg-sky-50/40' : 'bg-white'}`}>
                    <input
                      data-sheet={sheetKey}
                      data-col={idx}
                      data-row={1}
                      className={txtCls}
                      type="number"
                      step="any"
                      min="0"
                      disabled={!canEdit}
                      value={t.measurePlusAggMassG}
                      onKeyDown={(e) => handleCellKey(e, sheetKey, idx, 1)}
                      onChange={(e) => updateItem(idx, { measurePlusAggMassG: Number(e.target.value) })}
                    />
                  </td>
                ))}
              </tr>
              <tr>
                <td className="border border-slate-300 bg-slate-50 px-2.5 py-1.5 font-medium">Volume of can</td>
                <td className="border border-slate-300 px-2 py-1.5 text-center font-mono text-slate-500">cm³</td>
                {list.map((t, idx) => {
                  const vol = t.volumeCm3 ?? t.measureVolumeL * 1000
                  return (
                    <td key={idx} className={`border border-slate-300 p-0 ${canEdit ? 'bg-sky-50/40' : 'bg-white'}`}>
                      <input
                        data-sheet={sheetKey}
                        data-col={idx}
                        data-row={2}
                        className={txtCls}
                        type="number"
                        step="any"
                        min="0"
                        disabled={!canEdit}
                        value={vol}
                        onKeyDown={(e) => handleCellKey(e, sheetKey, idx, 2)}
                        onChange={(e) => {
                          const v = Number(e.target.value)
                          updateItem(idx, { volumeCm3: v, measureVolumeL: v / 1000 })
                        }}
                      />
                    </td>
                  )
                })}
              </tr>
              <tr className="bg-amber-50/40">
                <td className="border border-slate-300 px-2.5 py-1.5 font-medium">Mass of Sample</td>
                <td className="border border-slate-300 px-2 py-1.5 text-center font-mono text-slate-500">g</td>
                {evalData.perTrial.map((r, idx) => (
                  <td key={idx} className="border border-slate-300 px-2 py-1.5 text-center font-mono">
                    {r.net != null ? r.net.toFixed(2) : '—'}
                  </td>
                ))}
              </tr>
              <tr className="bg-amber-50/70 font-semibold">
                <td className="border border-slate-300 px-2.5 py-1.5">{densityLabel}</td>
                <td className="border border-slate-300 px-2 py-1.5 text-center font-mono text-slate-500">g/cm³</td>
                {evalData.perTrial.map((r, idx) => (
                  <td key={idx} className="border border-slate-300 px-2 py-1.5 text-center font-mono text-slate-900">
                    {r.densityGCm3 != null ? r.densityGCm3.toFixed(4) : '—'}
                  </td>
                ))}
              </tr>
              <tr className="bg-slate-100 font-bold">
                <td colSpan={2} className="border border-slate-400 px-2.5 py-1.5">
                  Average {evalData.avgVoids != null ? `(Voids: ${evalData.avgVoids.toFixed(1)}%)` : ''}
                </td>
                <td colSpan={list.length} className="border border-slate-400 px-2.5 py-1.5 text-center font-mono text-sm text-brand-700">
                  {evalData.avgG != null
                    ? `${evalData.avgG.toFixed(4)} g/cm³ (${Math.round(evalData.avgG * 1000)} kg/m³)`
                    : '—'}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    )
  }

  return (
    <div ref={gridRef} className="card space-y-4 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="flex items-center gap-2">
            <h3 className="text-sm font-bold tracking-wide text-slate-900">
              BULK DENSITY OF COARSE AGGREGATES — REF: AASHTO T 19 (HLE/TF/CA/5)
            </h3>
            <StatusBadge tone={result ? 'green' : 'blue'}>{result ? 'Calculated result stored' : 'Live worksheet'}</StatusBadge>
          </div>
          <p className="text-xs text-slate-500">
            Transposed Excel worksheet for Rodded and Loose bulk density with live mass, density (g/cm³), and optional voids check.
          </p>
        </div>
        {canEdit && (
          <button type="button" className="btn-primary btn-sm" disabled={busy} onClick={handleSave}>
            Save raw measurements
          </button>
        )}
      </div>

      <table className="w-full border-collapse border border-slate-400 text-xs">
        <tbody>
          <tr>
            <td className="w-40 border border-slate-300 bg-slate-100 px-2.5 py-1.5 font-semibold">Sample Source</td>
            <td className={`border border-slate-300 p-0 ${canEdit ? 'bg-sky-50/40' : 'bg-white'}`}>
              <input
                className="h-7 w-full bg-transparent px-2 text-xs text-slate-900 outline-none focus:bg-white focus:ring-2 focus:ring-inset focus:ring-brand-600"
                disabled={!canEdit}
                value={sampleSource}
                onChange={(e) => setSampleSource(e.target.value)}
              />
            </td>
            <td className="w-40 border border-slate-300 bg-slate-100 px-2.5 py-1.5 font-semibold">Sample Description</td>
            <td className={`border border-slate-300 p-0 ${canEdit ? 'bg-sky-50/40' : 'bg-white'}`}>
              <input
                className="h-7 w-full bg-transparent px-2 text-xs text-slate-900 outline-none focus:bg-white focus:ring-2 focus:ring-inset focus:ring-brand-600"
                disabled={!canEdit}
                value={sampleDescription}
                onChange={(e) => setSampleDescription(e.target.value)}
              />
            </td>
            <td className="w-44 border border-slate-300 bg-slate-100 px-2.5 py-1.5 font-semibold">Agg. SG (for % voids, opt.)</td>
            <td className={`w-28 border border-slate-300 p-0 ${canEdit ? 'bg-sky-50/40' : 'bg-white'}`}>
              <input
                className={numCls}
                type="number"
                step="0.001"
                min="1.5"
                max="4"
                placeholder="Optional"
                disabled={!canEdit}
                value={aggregateSg}
                onChange={(e) => setAggregateSg(e.target.value)}
              />
            </td>
          </tr>
        </tbody>
      </table>

      {renderSection('RODDED BULK DENSITY', 'Rodded Density', 'rodded', roddedTrials, setRoddedTrials, live.rodded)}
      {renderSection('LOOSE BULK DENSITY', 'Loose Density', 'loose', looseTrials, setLooseTrials, live.loose)}

      <Field label="Observations">
        <textarea className="input" rows={2} disabled={!canEdit} value={observations} onChange={(e) => setObservations(e.target.value)} />
      </Field>
    </div>
  )
}
