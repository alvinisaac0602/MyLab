import { useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { Plus, RotateCcw, Trash2 } from 'lucide-react'
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import type { MoistureTrialInput, SieveRawInput, SieveResult, SieveRowInput } from '@shared/lab'
import { StatusBadge } from '../../components/ui'

const DEFAULT_PRE_SOAK_TRIALS: MoistureTrialInput[] = [
  { containerId: 'Tin 1', containerMassG: 0, wetSoilPlusContainerG: 0, drySoilPlusContainerG: 0 },
  { containerId: 'Tin 2', containerMassG: 0, wetSoilPlusContainerG: 0, drySoilPlusContainerG: 0 }
]

export const BS_EN_ISO_17892_4_SIEVES = [
  75.0, 63.0, 50.0, 37.5, 28.0, 19.0, 9.5, 6.3, 4.75, 2.0, 1.18, 0.6, 0.425, 0.3, 0.15, 0.075
]

export const DEFAULT_SIEVE_INPUT: SieveRawInput = {
  totalDryMassG: 1000,
  dryMassAfterWashingG: null,
  panMassG: 0,
  washingUsed: true,
  sieves: BS_EN_ISO_17892_4_SIEVES.map((sieveSizeMm) => ({ sieveSizeMm, massRetainedG: 0 }))
}

interface LiveRow {
  idx: number
  sieveSizeMm: number
  massRetainedG: number
  cumMassRetainedG: number
  cumPctRetained: number
  pctPassing: number
}

function computeLivePreview(
  totalDryMassG: number,
  dryMassAfterWashingG: number | null,
  panMassG: number,
  washingUsed: boolean,
  sieves: SieveRowInput[]
) {
  const safeInitial = Number.isFinite(totalDryMassG) && totalDryMassG > 0 ? totalDryMassG : 0
  const afterWash =
    washingUsed && dryMassAfterWashingG != null && Number.isFinite(dryMassAfterWashingG) && dryMassAfterWashingG > 0
      ? dryMassAfterWashingG
      : null

  // Accumulate in descending sieve aperture order while preserving row indices in the sheet.
  const indexed = sieves.map((s, idx) => ({
    idx,
    sieveSizeMm: Number.isFinite(s.sieveSizeMm) ? s.sieveSizeMm : 0,
    massRetainedG: Number.isFinite(s.massRetainedG) && s.massRetainedG >= 0 ? s.massRetainedG : 0
  }))
  const sorted = [...indexed].sort((a, b) => b.sieveSizeMm - a.sieveSizeMm)

  let cumMass = 0
  let cumPctSumRaw = 0
  const byIdx = new Map<number, LiveRow>()
  const rawPassingBySize: { size: number; pctPassing: number }[] = []

  for (const item of sorted) {
    cumMass += item.massRetainedG
    const cumPctRaw = safeInitial > 0 ? (cumMass / safeInitial) * 100 : 0
    const pctPassingRaw = Math.max(0, Math.min(100, 100 - cumPctRaw))
    cumPctSumRaw += cumPctRaw
    rawPassingBySize.push({ size: item.sieveSizeMm, pctPassing: pctPassingRaw })
    byIdx.set(item.idx, {
      idx: item.idx,
      sieveSizeMm: item.sieveSizeMm,
      massRetainedG: item.massRetainedG,
      cumMassRetainedG: cumMass,
      cumPctRetained: cumPctRaw,
      pctPassing: pctPassingRaw
    })
  }

  const rows = indexed.map((item) => byIdx.get(item.idx)!)
  const safePan = Number.isFinite(panMassG) && panMassG >= 0 ? panMassG : 0
  const retainedSum = indexed.reduce((acc, s) => acc + s.massRetainedG, 0)
  const sumMassG = retainedSum + safePan
  const washLossG = afterWash != null ? Math.max(0, safeInitial - afterWash) : 0
  const balanceRef = afterWash ?? safeInitial
  const massLossPct = balanceRef > 0 ? (Math.abs(balanceRef - sumMassG) / balanceRef) * 100 : 0
  const gradingErrorPass = balanceRef > 0 && massLossPct < 1

  const panCumMassRetainedG = sumMassG
  const panCumPctRetained = safeInitial > 0 ? (sumMassG / safeInitial) * 100 : 0
  const panPctPassing = Math.max(0, Math.min(100, 100 - panCumPctRetained))

  const findPassing = (targetMm: number): number | null =>
    rawPassingBySize.find((r) => Math.abs(r.size - targetMm) < 1e-6)?.pctPassing ?? null

  const p2 = findPassing(2.0)
  const p0425 = findPassing(0.425)
  const p0075 = findPassing(0.075)

  const gravelPct = p2 != null ? 100 - p2 : null
  const sandPct = p2 != null && p0075 != null ? Math.max(0, p2 - p0075) : null
  const finesPct = p0075 != null ? p0075 : null
  const gradingModulus =
    p2 != null && p0425 != null && p0075 != null ? (300 - p2 - p0425 - p0075) / 100 : null
  const finenessModulus = rows.length > 0 && safeInitial > 0 ? cumPctSumRaw / 100 : null

  const curve = [...sorted]
    .reverse()
    .filter((r) => r.sieveSizeMm > 0)
    .map((r) => ({
      sieveSizeMm: r.sieveSizeMm,
      pctPassing: Number((byIdx.get(r.idx)?.pctPassing ?? 0).toFixed(2))
    }))

  return {
    rows,
    sumMassG,
    washLossG,
    massLossPct,
    gradingErrorPass,
    panCumMassRetainedG,
    panCumPctRetained,
    panPctPassing,
    gravelPct,
    sandPct,
    finesPct,
    gradingModulus,
    finenessModulus,
    curve
  }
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
  const gridRef = useRef<HTMLDivElement>(null)
  const [totalDryMassG, setTotalDryMassG] = useState(initialInput?.totalDryMassG ?? DEFAULT_SIEVE_INPUT.totalDryMassG)
  const [dryMassAfterWashingG, setDryMassAfterWashingG] = useState<string>(
    initialInput?.dryMassAfterWashingG != null ? String(initialInput.dryMassAfterWashingG) : ''
  )
  const [panMassG, setPanMassG] = useState(initialInput?.panMassG ?? DEFAULT_SIEVE_INPUT.panMassG)
  const [washingUsed, setWashingUsed] = useState(initialInput?.washingUsed ?? DEFAULT_SIEVE_INPUT.washingUsed)
  const [sieves, setSieves] = useState<SieveRowInput[]>(() => initialInput?.sieves ?? DEFAULT_SIEVE_INPUT.sieves)
  const [usePreSoakMoisture, setUsePreSoakMoisture] = useState<boolean>(
    () => Boolean(initialInput?.wetSoilBeforeSoakingMassG != null && initialInput.wetSoilBeforeSoakingMassG > 0)
  )
  const [wetSoilBeforeSoakingLabel, setWetSoilBeforeSoakingLabel] = useState<string>(
    initialInput?.wetSoilBeforeSoakingLabel ?? ''
  )
  const [wetSoilBeforeSoakingMassG, setWetSoilBeforeSoakingMassG] = useState<string>(
    initialInput?.wetSoilBeforeSoakingMassG != null ? String(initialInput.wetSoilBeforeSoakingMassG) : ''
  )
  const [preSoakMoistureTrials, setPreSoakMoistureTrials] = useState<MoistureTrialInput[]>(() =>
    initialInput?.preSoakMoistureTrials && initialInput.preSoakMoistureTrials.length > 0
      ? initialInput.preSoakMoistureTrials
      : DEFAULT_PRE_SOAK_TRIALS.map((t) => ({ ...t }))
  )

  const parsedWetMass =
    usePreSoakMoisture && wetSoilBeforeSoakingMassG.trim() !== '' && Number.isFinite(Number(wetSoilBeforeSoakingMassG))
      ? Number(wetSoilBeforeSoakingMassG)
      : null

  const preSoakLive = useMemo(() => {
    const trialStats = preSoakMoistureTrials.map((t) => {
      const populated = t.wetSoilPlusContainerG > 0 || t.drySoilPlusContainerG > 0 || t.containerMassG > 0
      const waterMassG = t.wetSoilPlusContainerG - t.drySoilPlusContainerG
      const drySoilMassG = t.drySoilPlusContainerG - t.containerMassG
      const valid = populated && drySoilMassG > 0 && waterMassG >= 0
      const mcRaw = valid ? (waterMassG / drySoilMassG) * 100 : null
      return {
        populated,
        waterMassG,
        drySoilMassG,
        mcRaw,
        mcDisplay: mcRaw != null ? mcRaw.toFixed(1) : '—'
      }
    })
    const validMcs = trialStats.map((s) => s.mcRaw).filter((v): v is number => v != null)
    const anyPopulatedInvalid = trialStats.some((s) => s.populated && s.mcRaw == null)
    const avgMcRaw =
      !anyPopulatedInvalid && validMcs.length > 0
        ? validMcs.reduce((a, b) => a + b, 0) / validMcs.length
        : null
    const initialDryMassRaw =
      usePreSoakMoisture && parsedWetMass != null && parsedWetMass > 0 && avgMcRaw != null
        ? parsedWetMass / (1 + avgMcRaw / 100)
        : null
    return {
      trialStats,
      avgMcRaw,
      avgMcDisplay: avgMcRaw != null ? avgMcRaw.toFixed(1) : '—',
      initialDryMassRaw
    }
  }, [preSoakMoistureTrials, usePreSoakMoisture, parsedWetMass])

  const effectiveTotalDryMassG = preSoakLive.initialDryMassRaw ?? totalDryMassG

  const parsedAfterWash =
    washingUsed && dryMassAfterWashingG.trim() !== '' && Number.isFinite(Number(dryMassAfterWashingG))
      ? Number(dryMassAfterWashingG)
      : null

  const live = useMemo(
    () => computeLivePreview(effectiveTotalDryMassG, parsedAfterWash, panMassG, washingUsed, sieves),
    [effectiveTotalDryMassG, parsedAfterWash, panMassG, washingUsed, sieves]
  )

  const updateRow = (idx: number, patch: Partial<SieveRowInput>) => {
    setSieves((prev) => prev.map((r, i) => (i === idx ? { ...r, ...patch } : r)))
  }

  const updatePreSoakTrial = (idx: number, patch: Partial<MoistureTrialInput>) => {
    setPreSoakMoistureTrials((prev) => prev.map((t, i) => (i === idx ? { ...t, ...patch } : t)))
  }

  const loadStandardStack = () => {
    setSieves((prev) => {
      const existing = new Map(prev.map((r) => [r.sieveSizeMm, r.massRetainedG]))
      return BS_EN_ISO_17892_4_SIEVES.map((sieveSizeMm) => ({
        sieveSizeMm,
        massRetainedG: existing.get(sieveSizeMm) ?? 0
      }))
    })
  }

  const save = () => {
    const populatedPreSoak = preSoakMoistureTrials.filter(
      (t) => t.wetSoilPlusContainerG > 0 || t.drySoilPlusContainerG > 0 || t.containerMassG > 0
    )
    const derivedDry =
      usePreSoakMoisture && preSoakLive.initialDryMassRaw != null
        ? Number(preSoakLive.initialDryMassRaw.toFixed(2))
        : totalDryMassG
    void onSave({
      totalDryMassG: derivedDry,
      dryMassAfterWashingG: parsedAfterWash,
      panMassG,
      washingUsed,
      sieves,
      wetSoilBeforeSoakingLabel: usePreSoakMoisture ? wetSoilBeforeSoakingLabel.trim() : '',
      wetSoilBeforeSoakingMassG:
        usePreSoakMoisture && parsedWetMass != null && parsedWetMass > 0 ? parsedWetMass : null,
      preSoakMoistureTrials: usePreSoakMoisture ? populatedPreSoak : []
    })
  }

  const handleCellKey = (e: KeyboardEvent<HTMLInputElement>, col: string, row: number) => {
    if (e.key !== 'Enter' && e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return
    e.preventDefault()
    const nextRow = e.key === 'ArrowUp' ? row - 1 : row + 1
    let target = gridRef.current?.querySelector<HTMLInputElement>(
      `input[data-grid-col="${col}"][data-grid-row="${nextRow}"]`
    )
    if (!target && col === 'mass' && e.key !== 'ArrowUp') {
      target = gridRef.current?.querySelector<HTMLInputElement>('input[data-grid-col="retained"][data-grid-row="0"]')
    }
    if (target) {
      target.focus()
      target.select()
    }
  }

  const cellInputCls =
    'w-full h-7 bg-transparent px-2 text-right font-mono text-xs text-slate-900 outline-none focus:bg-white focus:ring-2 focus:ring-inset focus:ring-brand-600 disabled:text-slate-600'

  return (
    <div className="space-y-4">
      <div ref={gridRef} className="card overflow-hidden p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="flex items-center gap-2">
              <h3 className="text-sm font-bold tracking-wide text-slate-900">
                PARTICLE SIZE DISTRIBUTION — BS EN ISO 17892-4
              </h3>
              <StatusBadge tone={result ? 'green' : 'blue'}>
                {result ? 'Calculated result stored' : 'Live worksheet'}
              </StatusBadge>
            </div>
            <p className="text-xs text-slate-500">
              Excel-style entry grid: use Tab / Enter / ↑ ↓ arrows between cells, then click Save raw measurements &amp; Calculate.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <label className="mr-2 flex items-center gap-1.5 text-xs font-medium text-slate-700">
              <input
                type="checkbox"
                disabled={!canEdit}
                checked={usePreSoakMoisture}
                onChange={(e) => setUsePreSoakMoisture(e.target.checked)}
              />
              Wet soil &amp; moisture before soaking
            </label>
            <label className="mr-2 flex items-center gap-1.5 text-xs font-medium text-slate-700">
              <input
                type="checkbox"
                disabled={!canEdit}
                checked={washingUsed}
                onChange={(e) => setWashingUsed(e.target.checked)}
              />
              Washed on 0.075 mm
            </label>
            {canEdit && (
              <>
                <button className="btn-secondary btn-sm" onClick={loadStandardStack}>
                  <RotateCcw className="h-3.5 w-3.5" /> BS EN ISO 17892-4 stack
                </button>
                <button
                  className="btn-secondary btn-sm"
                  onClick={() => setSieves((p) => [...p, { sieveSizeMm: 0.15, massRetainedG: 0 }])}
                >
                  <Plus className="h-3.5 w-3.5" /> Add row
                </button>
                <button className="btn-primary btn-sm" disabled={busy} onClick={save}>
                  Save raw measurements
                </button>
              </>
            )}
          </div>
        </div>

        {/* Excel-style worksheet block */}
        <div className="overflow-x-auto">
          {usePreSoakMoisture && (
            <div className="mb-3 rounded border border-slate-400 bg-white">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-300 bg-slate-100 px-2.5 py-1.5">
                <span className="text-xs font-semibold text-slate-800">
                  Pre-Soaking Wet Soil Mass &amp; Moisture Content Determination
                </span>
                {canEdit && preSoakMoistureTrials.length < 6 && (
                  <button
                    type="button"
                    className="btn-secondary btn-sm"
                    onClick={() =>
                      setPreSoakMoistureTrials((prev) => [
                        ...prev,
                        {
                          containerId: `Tin ${prev.length + 1}`,
                          containerMassG: 0,
                          wetSoilPlusContainerG: 0,
                          drySoilPlusContainerG: 0
                        }
                      ])
                    }
                  >
                    <Plus className="h-3 w-3" /> Add tin
                  </button>
                )}
              </div>
              <table className="w-full border-collapse text-xs">
                <tbody>
                  <tr>
                    <td
                      rowSpan={2}
                      className="w-60 border border-slate-300 bg-slate-100 px-2.5 py-1.5 font-semibold text-slate-800"
                    >
                      Mass of wet soil before soaking
                    </td>
                    <td
                      rowSpan={2}
                      className="w-12 border border-slate-300 bg-slate-50 px-2 py-1.5 text-center font-semibold text-slate-600"
                    >
                      g
                    </td>
                    <td
                      colSpan={preSoakMoistureTrials.length}
                      className={`border border-slate-300 p-0 ${canEdit ? 'bg-sky-50/50' : 'bg-white'}`}
                    >
                      <input
                        className="h-7 w-full bg-transparent px-2 text-center text-xs font-semibold text-slate-800 outline-none focus:bg-white focus:ring-2 focus:ring-inset focus:ring-brand-600 disabled:text-slate-600"
                        type="text"
                        maxLength={40}
                        disabled={!canEdit}
                        placeholder="Tray / Pan ID (e.g. KSBP)"
                        value={wetSoilBeforeSoakingLabel}
                        onChange={(e) => setWetSoilBeforeSoakingLabel(e.target.value)}
                      />
                    </td>
                  </tr>
                  <tr>
                    <td
                      colSpan={preSoakMoistureTrials.length}
                      className={`border border-slate-300 p-0 ${canEdit ? 'bg-sky-50/50' : 'bg-white'}`}
                    >
                      <input
                        className="h-7 w-full bg-transparent px-2 text-center font-mono text-xs font-semibold text-slate-900 outline-none focus:bg-white focus:ring-2 focus:ring-inset focus:ring-brand-600 disabled:text-slate-600"
                        type="number"
                        step="any"
                        min="0"
                        disabled={!canEdit}
                        placeholder="e.g. 2214.61"
                        value={wetSoilBeforeSoakingMassG}
                        onChange={(e) => setWetSoilBeforeSoakingMassG(e.target.value)}
                      />
                    </td>
                  </tr>
                  <tr className="bg-slate-50/80">
                    <td className="border border-slate-300 bg-slate-100 px-2.5 py-1 font-medium text-slate-600">
                      Moisture container ID
                    </td>
                    <td className="border border-slate-300 px-2 py-1 text-center text-slate-400">—</td>
                    {preSoakMoistureTrials.map((trial, idx) => (
                      <td key={idx} className="border border-slate-300 p-0">
                        <div className="flex items-center">
                          <input
                            className="h-7 w-full bg-transparent px-2 text-center text-xs font-medium text-slate-700 outline-none focus:bg-white focus:ring-2 focus:ring-inset focus:ring-brand-600 disabled:text-slate-600"
                            type="text"
                            maxLength={40}
                            disabled={!canEdit}
                            value={trial.containerId}
                            onChange={(e) => updatePreSoakTrial(idx, { containerId: e.target.value })}
                          />
                          {canEdit && preSoakMoistureTrials.length > 1 && (
                            <button
                              type="button"
                              className="px-1.5 text-slate-400 hover:text-red-600"
                              title="Remove tin"
                              onClick={() =>
                                setPreSoakMoistureTrials((prev) => prev.filter((_, i) => i !== idx))
                              }
                            >
                              <Trash2 className="h-3 w-3" />
                            </button>
                          )}
                        </div>
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <td className="border border-slate-300 bg-slate-100 px-2.5 py-1.5 font-semibold text-slate-800">
                      Mass of wet soil + container
                    </td>
                    <td className="border border-slate-300 bg-slate-50 px-2 py-1.5 text-center font-semibold text-slate-600">
                      g
                    </td>
                    {preSoakMoistureTrials.map((trial, idx) => (
                      <td
                        key={idx}
                        className={`border border-slate-300 p-0 ${canEdit ? 'bg-sky-50/40' : 'bg-white'}`}
                      >
                        <input
                          className={`${cellInputCls} text-center`}
                          type="number"
                          step="any"
                          min="0"
                          disabled={!canEdit}
                          value={trial.wetSoilPlusContainerG}
                          onChange={(e) =>
                            updatePreSoakTrial(idx, { wetSoilPlusContainerG: Number(e.target.value) })
                          }
                        />
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <td className="border border-slate-300 bg-slate-100 px-2.5 py-1.5 font-semibold text-slate-800">
                      Mass of dry soil + container
                    </td>
                    <td className="border border-slate-300 bg-slate-50 px-2 py-1.5 text-center font-semibold text-slate-600">
                      g
                    </td>
                    {preSoakMoistureTrials.map((trial, idx) => (
                      <td
                        key={idx}
                        className={`border border-slate-300 p-0 ${canEdit ? 'bg-sky-50/40' : 'bg-white'}`}
                      >
                        <input
                          className={`${cellInputCls} text-center`}
                          type="number"
                          step="any"
                          min="0"
                          disabled={!canEdit}
                          value={trial.drySoilPlusContainerG}
                          onChange={(e) =>
                            updatePreSoakTrial(idx, { drySoilPlusContainerG: Number(e.target.value) })
                          }
                        />
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <td className="border border-slate-300 bg-slate-100 px-2.5 py-1.5 font-semibold text-slate-800">
                      Mass of container
                    </td>
                    <td className="border border-slate-300 bg-slate-50 px-2 py-1.5 text-center font-semibold text-slate-600">
                      g
                    </td>
                    {preSoakMoistureTrials.map((trial, idx) => (
                      <td
                        key={idx}
                        className={`border border-slate-300 p-0 ${canEdit ? 'bg-sky-50/40' : 'bg-white'}`}
                      >
                        <input
                          className={`${cellInputCls} text-center`}
                          type="number"
                          step="any"
                          min="0"
                          disabled={!canEdit}
                          value={trial.containerMassG}
                          onChange={(e) => updatePreSoakTrial(idx, { containerMassG: Number(e.target.value) })}
                        />
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <td className="border border-slate-300 bg-slate-100 px-2.5 py-1.5 font-semibold text-slate-800">
                      Moisture content (per tin)
                    </td>
                    <td className="border border-slate-300 bg-slate-50 px-2 py-1.5 text-center font-semibold text-slate-600">
                      %
                    </td>
                    {preSoakLive.trialStats.map((stat, idx) => (
                      <td
                        key={idx}
                        title={
                          stat.mcRaw != null
                            ? `Water: ${stat.waterMassG.toFixed(2)} g | Dry soil: ${stat.drySoilMassG.toFixed(2)} g`
                            : undefined
                        }
                        className="border border-slate-300 bg-white px-2.5 py-1.5 text-center font-mono font-semibold text-slate-800"
                      >
                        {stat.mcDisplay}
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <td className="border border-slate-300 bg-slate-100 px-2.5 py-1.5 font-semibold text-slate-800">
                      Average moisture content
                    </td>
                    <td className="border border-slate-300 bg-slate-50 px-2 py-1.5 text-center font-semibold text-slate-600">
                      %
                    </td>
                    <td
                      colSpan={preSoakMoistureTrials.length}
                      className="border border-slate-300 bg-white px-2.5 py-1.5 text-center font-mono font-bold text-slate-900"
                    >
                      {preSoakLive.avgMcDisplay}
                    </td>
                  </tr>
                  <tr className="bg-emerald-50/60">
                    <td className="border border-slate-300 bg-slate-100 px-2.5 py-1.5 font-semibold text-slate-900">
                      Initial Dry Mass of soil before soaking
                    </td>
                    <td className="border border-slate-300 bg-slate-50 px-2 py-1.5 text-center font-semibold text-slate-600">
                      g
                    </td>
                    <td
                      colSpan={preSoakMoistureTrials.length}
                      className="border border-slate-300 px-2.5 py-1.5 text-center font-mono text-sm font-bold text-emerald-800"
                    >
                      {preSoakLive.initialDryMassRaw != null ? preSoakLive.initialDryMassRaw.toFixed(2) : '—'}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          )}

          {/* Specimen dry masses table */}
          <table className="mb-3 w-full border-collapse border border-slate-400 text-xs">
            <tbody>
              <tr>
                <td className="w-60 border border-slate-300 bg-slate-100 px-2.5 py-1.5 font-semibold text-slate-800">
                  {washingUsed ? 'Initial wt. before washing (g)' : 'Total dry sample mass (g)'}
                </td>
                <td
                  className={`w-40 border border-slate-300 p-0 ${
                    usePreSoakMoisture && preSoakLive.initialDryMassRaw != null
                      ? 'bg-emerald-50/40'
                      : canEdit
                        ? 'bg-sky-50/50'
                        : 'bg-white'
                  }`}
                >
                  {usePreSoakMoisture && preSoakLive.initialDryMassRaw != null ? (
                    <div className="px-2 py-1.5 text-right font-mono text-xs font-bold text-emerald-800">
                      {preSoakLive.initialDryMassRaw.toFixed(2)}
                    </div>
                  ) : (
                    <input
                      className={cellInputCls}
                      type="number"
                      step="any"
                      min="0"
                      disabled={!canEdit}
                      data-grid-col="mass"
                      data-grid-row={0}
                      onKeyDown={(e) => handleCellKey(e, 'mass', 0)}
                      value={totalDryMassG}
                      onChange={(e) => setTotalDryMassG(Number(e.target.value))}
                    />
                  )}
                </td>
                <td className="border border-slate-300 bg-slate-50 px-2.5 py-1.5 text-slate-500">
                  {usePreSoakMoisture && preSoakLive.initialDryMassRaw != null
                    ? 'Auto-calculated from wet soil mass & average moisture content above'
                    : 'Reference dry mass for % Retained / % Passing calculations'}
                </td>
              </tr>
              {washingUsed && (
                <tr>
                  <td className="border border-slate-300 bg-slate-100 px-2.5 py-1.5 font-semibold text-slate-800">
                    Dry wt. after washing (g)
                  </td>
                  <td className={`border border-slate-300 p-0 ${canEdit ? 'bg-sky-50/50' : 'bg-white'}`}>
                    <input
                      className={cellInputCls}
                      type="number"
                      step="any"
                      min="0"
                      disabled={!canEdit}
                      placeholder="e.g. 1607.70"
                      data-grid-col="mass"
                      data-grid-row={1}
                      onKeyDown={(e) => handleCellKey(e, 'mass', 1)}
                      value={dryMassAfterWashingG}
                      onChange={(e) => setDryMassAfterWashingG(e.target.value)}
                    />
                  </td>
                  <td className="border border-slate-300 bg-slate-50 px-2.5 py-1.5 text-slate-600">
                    Computed Wash Loss:{' '}
                    <span className="font-mono font-semibold text-slate-900">
                      {parsedAfterWash != null ? `${live.washLossG.toFixed(2)} g` : '—'}
                    </span>
                  </td>
                </tr>
              )}
            </tbody>
          </table>

          {/* Main Excel sieve gradation sheet */}
          <table className="w-full border-collapse border border-slate-400 text-xs">
            <thead>
              <tr className="bg-slate-100 text-center font-semibold text-slate-800">
                <th className="w-8 border border-slate-400 px-1 py-1.5 text-[11px] text-slate-500">#</th>
                <th className="border border-slate-400 px-2 py-1.5">Sieve size Standard</th>
                <th className="border border-slate-400 px-2 py-1.5">Partial Retained</th>
                <th className="border border-slate-400 px-2 py-1.5">Cumulative Retained</th>
                <th className="border border-slate-400 px-2 py-1.5">Cumulative Retained %age</th>
                <th className="border border-slate-400 px-2 py-1.5">Passing</th>
                {canEdit && <th className="w-8 border border-slate-400 px-1 py-1.5" />}
              </tr>
              <tr className="bg-slate-50 text-center font-semibold text-slate-600">
                <th className="border border-slate-300 px-1 py-1" />
                <th className="border border-slate-300 px-2 py-1">mm</th>
                <th className="border border-slate-300 px-2 py-1">g</th>
                <th className="border border-slate-300 px-2 py-1">g</th>
                <th className="border border-slate-300 px-2 py-1">%</th>
                <th className="border border-slate-300 px-2 py-1">%</th>
                {canEdit && <th className="border border-slate-300 px-1 py-1" />}
              </tr>
            </thead>
            <tbody>
              {live.rows.map((r, idx) => (
                <tr key={idx} className="hover:bg-slate-50/70">
                  <td className="border border-slate-300 bg-slate-50 px-1 py-0.5 text-center font-mono text-[11px] text-slate-400">
                    {idx + 1}
                  </td>
                  <td className={`border border-slate-300 p-0 ${canEdit ? 'bg-sky-50/40' : 'bg-white'}`}>
                    <input
                      className={`${cellInputCls} font-semibold`}
                      type="number"
                      step="any"
                      min="0"
                      disabled={!canEdit}
                      data-grid-col="size"
                      data-grid-row={idx}
                      onKeyDown={(e) => handleCellKey(e, 'size', idx)}
                      value={sieves[idx].sieveSizeMm}
                      onChange={(e) => updateRow(idx, { sieveSizeMm: Number(e.target.value) })}
                    />
                  </td>
                  <td className={`border border-slate-300 p-0 ${canEdit ? 'bg-sky-50/40' : 'bg-white'}`}>
                    <input
                      className={cellInputCls}
                      type="number"
                      step="any"
                      min="0"
                      disabled={!canEdit}
                      data-grid-col="retained"
                      data-grid-row={idx}
                      onKeyDown={(e) => handleCellKey(e, 'retained', idx)}
                      value={sieves[idx].massRetainedG}
                      onChange={(e) => updateRow(idx, { massRetainedG: Number(e.target.value) })}
                    />
                  </td>
                  <td className="border border-slate-300 bg-white px-2.5 py-1 text-right font-mono text-slate-800">
                    {r.cumMassRetainedG.toFixed(1)}
                  </td>
                  <td className="border border-slate-300 bg-white px-2.5 py-1 text-right font-mono text-slate-800">
                    {r.cumPctRetained.toFixed(1)}
                  </td>
                  <td className="border border-slate-300 bg-white px-2.5 py-1 text-right font-mono font-semibold text-slate-900">
                    {r.pctPassing.toFixed(1)}
                  </td>
                  {canEdit && (
                    <td className="border border-slate-300 bg-white px-1 text-center">
                      {sieves.length > 1 && (
                        <button
                          className="text-slate-400 hover:text-red-600"
                          title="Remove row"
                          onClick={() => setSieves((p) => p.filter((_, i) => i !== idx))}
                        >
                          <Trash2 className="inline h-3.5 w-3.5" />
                        </button>
                      )}
                    </td>
                  )}
                </tr>
              ))}

              {/* Pan row */}
              <tr>
                <td className="border border-slate-300 bg-slate-50 px-1 py-1 text-center font-mono text-[11px] text-slate-400">
                  {live.rows.length + 1}
                </td>
                <td className="border border-slate-300 bg-slate-50 px-2.5 py-1 text-center font-semibold text-slate-800">
                  Pan
                </td>
                <td className={`border border-slate-300 p-0 ${canEdit ? 'bg-sky-50/40' : 'bg-white'}`}>
                  <input
                    className={cellInputCls}
                    type="number"
                    step="any"
                    min="0"
                    disabled={!canEdit}
                    data-grid-col="retained"
                    data-grid-row={live.rows.length}
                    onKeyDown={(e) => handleCellKey(e, 'retained', live.rows.length)}
                    value={panMassG}
                    onChange={(e) => setPanMassG(Number(e.target.value))}
                  />
                </td>
                <td className="border border-slate-300 bg-white px-2.5 py-1 text-right font-mono text-slate-800">
                  {live.panCumMassRetainedG.toFixed(1)}
                </td>
                <td className="border border-slate-300 bg-white px-2.5 py-1 text-right font-mono text-slate-800">
                  {live.panCumPctRetained.toFixed(1)}
                </td>
                <td className="border border-slate-300 bg-white px-2.5 py-1 text-right font-mono text-slate-800">
                  {live.panPctPassing.toFixed(1)}
                </td>
                {canEdit && <td className="border border-slate-300 bg-slate-50" />}
              </tr>

              {/* Wash Loss row */}
              {washingUsed && parsedAfterWash != null && (
                <tr>
                  <td className="border border-slate-300 bg-slate-50" />
                  <td className="border border-slate-300 bg-slate-50 px-2.5 py-1 text-center font-semibold text-slate-800">
                    Wash Loss
                  </td>
                  <td className="border border-slate-300 bg-white px-2.5 py-1 text-right font-mono text-slate-800">
                    {live.washLossG.toFixed(1)}
                  </td>
                  <td className="border border-slate-300 bg-slate-50" colSpan={canEdit ? 4 : 3} />
                </tr>
              )}

              {/* Total row */}
              <tr className="bg-slate-100 font-semibold text-slate-900">
                <td className="border border-slate-400" />
                <td className="border border-slate-400 px-2.5 py-1.5 text-center">Total</td>
                <td className="border border-slate-400 px-2.5 py-1.5 text-right font-mono">
                  {live.sumMassG.toFixed(1)}
                </td>
                <td className="border border-slate-400" colSpan={canEdit ? 4 : 3} />
              </tr>

              {/* % Grading Error row */}
              <tr className="bg-slate-50">
                <td className="border border-slate-300" />
                <td className="border border-slate-300 px-2.5 py-1 text-center font-semibold text-slate-800">
                  % Grading Error [g]:
                </td>
                <td className="border border-slate-300 px-2.5 py-1 text-center font-mono font-semibold text-slate-700">
                  &lt;1% ({live.massLossPct.toFixed(2)}%)
                </td>
                <td
                  className={`border border-slate-300 px-2.5 py-1 text-center font-mono font-bold ${
                    live.gradingErrorPass ? 'text-emerald-700' : 'text-amber-700'
                  }`}
                >
                  {live.gradingErrorPass ? 'TRUE' : 'FALSE'}
                </td>
                <td
                  className="border border-slate-300 px-2.5 py-1 text-center text-slate-600"
                  colSpan={canEdit ? 3 : 2}
                >
                  Equals weight loss/gain during grading.
                </td>
              </tr>

              {/* Grading Modulus formula row */}
              <tr className="bg-white">
                <td className="border border-slate-400 bg-slate-50" />
                <td
                  className="border border-slate-400 bg-slate-50 px-2.5 py-1.5 text-center font-semibold text-slate-700"
                  colSpan={4}
                >
                  Grading Modulus (GM) = (300 - %passing 2mm - %passing 0.425mm - %passing 0.075mm) / 100
                </td>
                <td className="border border-slate-400 px-2.5 py-1.5 text-right font-mono font-bold text-slate-900">
                  {live.gradingModulus != null ? live.gradingModulus.toFixed(3) : '—'}
                </td>
                {canEdit && <td className="border border-slate-400 bg-slate-50" />}
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      {/* Particle Size Distribution Chart */}
      {live.curve.length >= 2 && (
        <div className="card p-4">
          <div className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-600">
            Particle-Size Distribution Curve
          </div>
          <div className="h-64 rounded border border-slate-300 p-3">
            <ResponsiveContainer>
              <LineChart data={live.curve} margin={{ top: 10, right: 20, bottom: 20, left: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis
                  dataKey="sieveSizeMm"
                  type="number"
                  scale="log"
                  domain={['dataMin', 'dataMax']}
                  tick={{ fontSize: 11 }}
                  label={{ value: 'Sieves (mm, log scale)', position: 'insideBottom', offset: -10, fontSize: 11 }}
                />
                <YAxis
                  domain={[0, 100]}
                  tick={{ fontSize: 11 }}
                  label={{ value: 'Passing in %', angle: -90, position: 'insideLeft', fontSize: 11 }}
                />
                <Tooltip />
                <Line
                  type="monotone"
                  dataKey="pctPassing"
                  name="% Passing"
                  stroke="#ea580c"
                  strokeWidth={2}
                  dot={{ r: 3 }}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}

      {/* Bottom Excel Summary Strip matching HEL/TF/1-A */}
      <div className="card overflow-hidden p-4">
        <table className="w-full border-collapse border border-slate-400 text-xs">
          <thead>
            <tr className="bg-slate-100 text-center font-semibold text-slate-800">
              <th className="border border-slate-400 px-2 py-1.5">Gravel (%)</th>
              <th className="border border-slate-400 px-2 py-1.5">Sand (%)</th>
              <th className="border border-slate-400 px-2 py-1.5">Clay &amp; Silt (%)</th>
              <th className="border border-slate-400 px-2 py-1.5">Grading Modulus</th>
              <th className="border border-slate-400 px-2 py-1.5">Fineness Modulus</th>
            </tr>
          </thead>
          <tbody>
            <tr className="bg-white text-center font-mono text-sm font-bold text-slate-900">
              <td className="border border-slate-300 px-2 py-2">
                {live.gravelPct != null ? live.gravelPct.toFixed(1) : '—'}
              </td>
              <td className="border border-slate-300 px-2 py-2">
                {live.sandPct != null ? live.sandPct.toFixed(1) : '—'}
              </td>
              <td className="border border-slate-300 px-2 py-2">
                {live.finesPct != null ? live.finesPct.toFixed(1) : '—'}
              </td>
              <td className="border border-slate-300 px-2 py-2">
                {live.gradingModulus != null ? live.gradingModulus.toFixed(2) : '—'}
              </td>
              <td className="border border-slate-300 px-2 py-2">
                {live.finenessModulus != null ? live.finenessModulus.toFixed(2) : '—'}
              </td>
            </tr>
          </tbody>
        </table>

        {result && (
          <table className="mt-3 w-full border-collapse border border-slate-300 text-xs">
            <tbody>
              <tr className="bg-slate-50 text-center text-slate-700">
                <td className="border border-slate-300 px-2 py-1 font-semibold">Saved D10</td>
                <td className="border border-slate-300 px-2 py-1 font-mono">
                  {result.d10Mm != null ? `${result.d10Mm} mm` : '—'}
                </td>
                <td className="border border-slate-300 px-2 py-1 font-semibold">D30</td>
                <td className="border border-slate-300 px-2 py-1 font-mono">
                  {result.d30Mm != null ? `${result.d30Mm} mm` : '—'}
                </td>
                <td className="border border-slate-300 px-2 py-1 font-semibold">D60</td>
                <td className="border border-slate-300 px-2 py-1 font-mono">
                  {result.d60Mm != null ? `${result.d60Mm} mm` : '—'}
                </td>
                <td className="border border-slate-300 px-2 py-1 font-semibold">Cu / Cc</td>
                <td className="border border-slate-300 px-2 py-1 font-mono">
                  {result.cu ?? '—'} / {result.cc ?? '—'}
                </td>
              </tr>
            </tbody>
          </table>
        )}
      </div>
    </div>
  )
}
