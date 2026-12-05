import { Fragment, useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { Plus, Trash2 } from 'lucide-react'
import { CartesianGrid, Legend, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import type { VerifiedMouldOption } from '@shared/equipVerification'
import type {
  CbrEffortSpecimenInput,
  CbrMode,
  CbrRawInput,
  CbrReadingInput,
  CbrResult,
  LinkedProctorReference,
  MoistureTrialInput
} from '@shared/lab'
import { call } from '../../api'
import { numOrNull, toStr } from '../../hooks'
import { NumInput, StatusBadge } from '../../components/ui'
import { useDraftAutosave } from '../../utils/testDrafts'

export const HEL_CBR_PENETRATIONS = [
  0.0, 0.25, 0.5, 0.75, 1.0, 1.5, 2.0, 2.5, 3.0, 3.5, 4.0, 4.5, 5.0, 5.5, 6.0, 6.5, 7.0, 7.5
]

const mkSpec = (label: string, mouldNo: string): CbrEffortSpecimenInput => ({
  label,
  mouldNo,
  mouldPlusWetSoilG: 0,
  mouldMassG: 0,
  mouldVolumeCm3: 0,
  initialSwellDialMm: 0,
  finalSwellDialMm: 0,
  gaugeReadings: HEL_CBR_PENETRATIONS.map(() => 0)
})

export const DEFAULT_CBR_INPUT: CbrRawInput = {
  mode: 'THREE_POINT',
  specimenId: '',
  loadUnit: 'kN',
  soaked: true,
  soakingHours: 96,
  soakingDays: 4,
  swellPct: null,
  applyConcavityCorrection: false,
  zeroOffsetMm: 0,
  provingRingLabel: '30 KN',
  provingRingFactor: 0.1,
  standardLoad25Kn: 13.24,
  standardLoad50Kn: 19.96,
  mddKgM3: null,
  omcPct: null,
  soilBatchMassG: null,
  airDryMoistureTrials: [
    { containerId: 'AD1', containerMassG: 0, wetSoilPlusContainerG: 0, drySoilPlusContainerG: 0 },
    { containerId: 'AD2', containerMassG: 0, wetSoilPlusContainerG: 0, drySoilPlusContainerG: 0 }
  ],
  beforeSoakingMoistureTrials: [
    { containerId: 'BS1', containerMassG: 0, wetSoilPlusContainerG: 0, drySoilPlusContainerG: 0 },
    { containerId: 'BS2', containerMassG: 0, wetSoilPlusContainerG: 0, drySoilPlusContainerG: 0 }
  ],
  penetrationsMm: [...HEL_CBR_PENETRATIONS],
  specimens: [mkSpec('62 Blows 4.5kg', ''), mkSpec('30 Blows 4.5kg', ''), mkSpec('62 Blows 2.5kg', '')],
  readings: [
    { penetrationMm: 0, load: 0 },
    { penetrationMm: 2.5, load: 0 },
    { penetrationMm: 5.0, load: 0 }
  ]
}

function evalTrial(t: MoistureTrialInput) {
  const water = t.wetSoilPlusContainerG - t.drySoilPlusContainerG
  const dry = t.drySoilPlusContainerG - t.containerMassG
  const w = dry > 0 && water >= 0 ? (water / dry) * 100 : null
  return {
    water: Number.isFinite(water) ? water : null,
    dry: Number.isFinite(dry) ? dry : null,
    w
  }
}

function interpLoad(pairs: { pen: number; load: number }[], target: number): number | null {
  for (let i = 0; i < pairs.length - 1; i++) {
    const a = pairs[i]
    const b = pairs[i + 1]
    if (a.pen <= target && b.pen >= target) {
      if (a.pen === target) return a.load
      if (b.pen === target) return b.load
      const span = b.pen - a.pen
      if (span <= 0) continue
      return a.load + ((target - a.pen) / span) * (b.load - a.load)
    }
  }
  return null
}

const SPEC_COLORS = ['#dc2626', '#2563eb', '#0f172a']

export function CbrTestPanel({
  initialInput,
  result,
  linkedProctor,
  canEdit,
  busy,
  onSave
}: {
  initialInput: CbrRawInput | null
  result: CbrResult | null
  linkedProctor?: LinkedProctorReference | null
  canEdit: boolean
  busy: boolean
  onSave: (input: CbrRawInput) => Promise<void>
}) {
  const gridRef = useRef<HTMLDivElement>(null)
  const inferredMode: CbrMode =
    initialInput?.mode ??
    (initialInput?.specimens && initialInput.specimens.length > 0
      ? 'THREE_POINT'
      : initialInput && initialInput.readings.length > 0
        ? 'SINGLE'
        : 'THREE_POINT')

  const init = initialInput ?? DEFAULT_CBR_INPUT
  const [mode, setMode] = useState<CbrMode>(inferredMode)

  // Shared / 3-point header fields
  const [soakingDays, setSoakingDays] = useState<string>(toStr(init.soakingDays ?? 4))
  const [provingRingLabel, setProvingRingLabel] = useState<string>(init.provingRingLabel ?? '30 KN')
  const [provingRingFactor, setProvingRingFactor] = useState<number>(init.provingRingFactor ?? 0.1)
  const [std25Kn, setStd25Kn] = useState<number>(init.standardLoad25Kn ?? 13.24)
  const [std50Kn, setStd50Kn] = useState<number>(init.standardLoad50Kn ?? 19.96)
  const [mddKgM3, setMddKgM3] = useState<string>(
    init.mddKgM3 != null ? toStr(init.mddKgM3) : linkedProctor != null ? String(linkedProctor.mddKgM3) : ''
  )
  const [omcPct, setOmcPct] = useState<string>(
    init.omcPct != null ? toStr(init.omcPct) : linkedProctor != null ? String(linkedProctor.omcPct) : ''
  )
  const [soilBatchMassG, setSoilBatchMassG] = useState<string>(toStr(init.soilBatchMassG ?? null))

  const [airDryTrials, setAirDryTrials] = useState<MoistureTrialInput[]>(
    () => init.airDryMoistureTrials ?? DEFAULT_CBR_INPUT.airDryMoistureTrials!
  )
  const [beforeTrials, setBeforeTrials] = useState<MoistureTrialInput[]>(
    () => init.beforeSoakingMoistureTrials ?? DEFAULT_CBR_INPUT.beforeSoakingMoistureTrials!
  )
  const [verifiedMoulds, setVerifiedMoulds] = useState<VerifiedMouldOption[]>([])

  useEffect(() => {
    let active = true
    call<VerifiedMouldOption[]>('equipVerif:moulds:list', {})
      .then((list) => {
        if (active) setVerifiedMoulds(list)
      })
      .catch(() => {})
    return () => {
      active = false
    }
  }, [])
  const [penetrations] = useState<number[]>(
    () => init.penetrationsMm ?? DEFAULT_CBR_INPUT.penetrationsMm!
  )
  const [specimens, setSpecimens] = useState<CbrEffortSpecimenInput[]>(
    () => init.specimens ?? DEFAULT_CBR_INPUT.specimens!
  )

  // Single-specimen state (for compatibility)
  const [specimenId, setSpecimenId] = useState(init.specimenId)
  const [loadUnit, setLoadUnit] = useState<'kN' | 'N'>(init.loadUnit)
  const [soaked, setSoaked] = useState(init.soaked)
  const [soakingHours, setSoakingHours] = useState(toStr(init.soakingHours))
  const [swellPct, setSwellPct] = useState(toStr(init.swellPct))
  const [applyConcavityCorrection, setApplyConcavityCorrection] = useState(init.applyConcavityCorrection)
  const [zeroOffsetMm, setZeroOffsetMm] = useState(init.zeroOffsetMm)
  const [readings, setReadings] = useState<CbrReadingInput[]>(init.readings)

  const updateAirDry = (idx: number, patch: Partial<MoistureTrialInput>) =>
    setAirDryTrials((p) => p.map((t, i) => (i === idx ? { ...t, ...patch } : t)))
  const updateBefore = (idx: number, patch: Partial<MoistureTrialInput>) =>
    setBeforeTrials((p) => p.map((t, i) => (i === idx ? { ...t, ...patch } : t)))
  const updateSpec = (sIdx: number, patch: Partial<CbrEffortSpecimenInput>) =>
    setSpecimens((p) => p.map((s, i) => (i === sIdx ? { ...s, ...patch } : s)))
  const updateGauge = (sIdx: number, pIdx: number, gauge: number) =>
    setSpecimens((p) =>
      p.map((s, i) => {
        if (i !== sIdx) return s
        const next = [...s.gaugeReadings]
        next[pIdx] = gauge
        return { ...s, gaugeReadings: next }
      })
    )
  const updateReading = (idx: number, patch: Partial<CbrReadingInput>) =>
    setReadings((p) => p.map((r, i) => (i === idx ? { ...r, ...patch } : r)))

  const live = useMemo(() => {
    const adEvals = airDryTrials.map(evalTrial)
    const adValid = adEvals.map((x) => x.w).filter((v): v is number => v != null)
    const airDryAvg = adValid.length > 0 ? adValid.reduce((a, b) => a + b, 0) / adValid.length : null

    const bsEvals = beforeTrials.map(evalTrial)
    const bsValid = bsEvals.map((x) => x.w).filter((v): v is number => v != null)
    const beforeAvg = bsValid.length > 0 ? bsValid.reduce((a, b) => a + b, 0) / bsValid.length : null

    const mdd = numOrNull(mddKgM3)
    const omc = numOrNull(omcPct)
    const batch = numOrNull(soilBatchMassG)
    const airRounded = airDryAvg != null ? Number(airDryAvg.toFixed(1)) : null
    const waterAddedMl =
      batch != null && omc != null && airRounded != null
        ? Math.round((batch * (omc - airRounded)) / (100 + airRounded))
        : null

    const specStats = specimens.map((sp) => {
      const wetSoil = sp.mouldPlusWetSoilG - sp.mouldMassG
      const bulkRaw = sp.mouldVolumeCm3 > 0 && wetSoil > 0 ? (wetSoil / sp.mouldVolumeCm3) * 1000 : null
      const bulk = bulkRaw != null ? Math.round(bulkRaw) : null
      const dryRaw = bulkRaw != null && beforeAvg != null ? bulkRaw / (1 + beforeAvg / 100) : null
      const dry = dryRaw != null ? Math.round(dryRaw) : null
      const relComp = dry != null && mdd != null && mdd > 0 ? Math.round((dry / mdd) * 100) : null
      const swellDiff = Math.max(0, sp.finalSwellDialMm - sp.initialSwellDialMm)
      const swellPctCalc = (swellDiff / 127) * 100

      const pairs = penetrations
        .map((pen, idx) => ({ pen, load: (sp.gaugeReadings[idx] ?? 0) * provingRingFactor }))
        .sort((a, b) => a.pen - b.pen)
      const l25 = interpLoad(pairs, 2.5)
      const l50 = interpLoad(pairs, 5.0)
      const c25 = l25 != null && std25Kn > 0 ? (l25 / std25Kn) * 100 : null
      const c50 = l50 != null && std50Kn > 0 ? (l50 / std50Kn) * 100 : null
      const rep = c25 != null && c50 != null ? Math.max(c25, c50) : null
      return {
        label: sp.label,
        mcPct: sp.afterSoakingMoisturePct ?? beforeAvg,
        wetSoil,
        bulk,
        dryRaw,
        dry,
        relComp,
        swellDiff,
        swellPctCalc,
        l25,
        l50,
        c25,
        c50,
        rep
      }
    })

    const validThreePt = specStats.filter(
      (st): st is typeof st & { dryRaw: number; dry: number; c25: number; c50: number; rep: number } =>
        st.dryRaw != null && st.dry != null && st.c25 != null && st.c50 != null && st.rep != null
    )

    let slope: number | null = null
    let intercept: number | null = null
    let rSquared: number | null = null
    if (validThreePt.length >= 2) {
      const n = validThreePt.length
      const meanX = validThreePt.reduce((a, p) => a + p.rep, 0) / n
      const meanY = validThreePt.reduce((a, p) => a + p.dryRaw, 0) / n
      const ssX = validThreePt.reduce((a, p) => a + (p.rep - meanX) ** 2, 0)
      const ssY = validThreePt.reduce((a, p) => a + (p.dryRaw - meanY) ** 2, 0)
      const spXY = validThreePt.reduce((a, p) => a + (p.rep - meanX) * (p.dryRaw - meanY), 0)
      if (ssX > 0) {
        slope = spXY / ssX
        intercept = meanY - slope * meanX
        rSquared = ssY > 0 ? Math.min(1, Math.max(0, (spXY * spXY) / (ssX * ssY))) : 1
      }
    }

    const targets = [98, 95, 93, 90].map((pctMdd) => {
      if (mdd == null || mdd <= 0) return null
      const targetDryDensityKgM3 = Number(((pctMdd / 100) * mdd).toFixed(2))
      const minDD = validThreePt.length > 0 ? Math.min(...validThreePt.map((p) => p.dryRaw)) : null
      const maxDD = validThreePt.length > 0 ? Math.max(...validThreePt.map((p) => p.dryRaw)) : null
      const extrapolated = minDD == null || maxDD == null || targetDryDensityKgM3 < minDD || targetDryDensityKgM3 > maxDD
      let cbrPct: number | null = null
      if (slope != null && slope > 0 && intercept != null) {
        const fitted = (targetDryDensityKgM3 - intercept) / slope
        if (fitted > 0) cbrPct = Number(fitted.toFixed(1))
      }
      let cbrPiecewisePct: number | null = null
      const sortedByDd = [...validThreePt].sort((a, b) => a.dryRaw - b.dryRaw)
      for (let i = 0; i < sortedByDd.length - 1; i++) {
        const a = sortedByDd[i]
        const b = sortedByDd[i + 1]
        if (a.dryRaw <= targetDryDensityKgM3 && b.dryRaw >= targetDryDensityKgM3 && b.dryRaw > a.dryRaw) {
          const interp = a.rep + ((targetDryDensityKgM3 - a.dryRaw) / (b.dryRaw - a.dryRaw)) * (b.rep - a.rep)
          cbrPiecewisePct = interp > 0 ? Number(interp.toFixed(1)) : null
          break
        }
      }
      return { pctMdd, targetDryDensityKgM3, cbrPct, cbrPiecewisePct, extrapolated }
    }).filter((t): t is NonNullable<typeof t> => t != null)

    const maxMeasCbr = validThreePt.length > 0 ? Math.max(...validThreePt.map((p) => p.rep)) : 0
    const maxTargetCbr = targets.reduce((mx, t) => (t.cbrPct != null && t.cbrPct <= Math.max(maxMeasCbr * 2, 100) ? Math.max(mx, t.cbrPct) : mx), 0)
    const chartMaxX = Math.max(maxMeasCbr * 1.05, maxTargetCbr * 1.05, 10)

    const ddVsCbrChartData: { cbr: number; dryDensity?: number; fittedDryDensity?: number }[] = []
    if (validThreePt.length > 0) {
      if (slope != null && slope > 0 && intercept != null) {
        ddVsCbrChartData.push({ cbr: 0, fittedDryDensity: Number(intercept.toFixed(2)) })
      }
      for (const p of [...validThreePt].sort((a, b) => a.rep - b.rep)) {
        ddVsCbrChartData.push({
          cbr: Number(p.rep.toFixed(2)),
          dryDensity: Number(p.dryRaw.toFixed(2)),
          fittedDryDensity: slope != null && intercept != null ? Number((intercept + slope * p.rep).toFixed(2)) : undefined
        })
      }
      if (slope != null && slope > 0 && intercept != null && chartMaxX > maxMeasCbr) {
        ddVsCbrChartData.push({
          cbr: Number(chartMaxX.toFixed(2)),
          fittedDryDensity: Number((intercept + slope * chartMaxX).toFixed(2))
        })
      }
      ddVsCbrChartData.sort((a, b) => a.cbr - b.cbr)
    }

    const yCandidates = [
      ...validThreePt.map((p) => p.dryRaw),
      ...targets.map((t) => t.targetDryDensityKgM3),
      ...(slope != null && slope > 0 && intercept != null && intercept > 0 ? [intercept] : [])
    ]
    const ddYDomain: [number, number] =
      yCandidates.length > 0
        ? [
            Math.floor((Math.min(...yCandidates) - 50) / 50) * 50,
            Math.ceil((Math.max(...yCandidates) + 50) / 50) * 50
          ]
        : [1200, 2200]

    const chartData = penetrations.map((pen, idx) => {
      const pt: Record<string, number> = { pen }
      specimens.forEach((_, sIdx) => {
        pt[`s${sIdx}`] = Number(((specimens[sIdx].gaugeReadings[idx] ?? 0) * provingRingFactor).toFixed(2))
      })
      return pt
    })

    return {
      adEvals,
      airDryAvg,
      bsEvals,
      beforeAvg,
      waterAddedMl,
      specStats,
      chartData,
      threePoint: {
        mdd,
        omc,
        nmc: airRounded,
        slope,
        intercept,
        rSquared,
        targets,
        ddVsCbrChartData,
        ddYDomain,
        chartMaxX
      }
    }
  }, [airDryTrials, beforeTrials, mddKgM3, omcPct, soilBatchMassG, specimens, penetrations, provingRingFactor, std25Kn, std50Kn])

  const buildPayload = (): CbrRawInput => ({
    mode,
    specimenId: mode === 'THREE_POINT' ? 'CBR-3PT' : specimenId,
    loadUnit,
    soaked: mode === 'THREE_POINT' ? true : soaked,
    soakingHours: soaked ? numOrNull(soakingHours) : null,
    soakingDays: numOrNull(soakingDays),
    swellPct: soaked ? numOrNull(swellPct) : null,
    applyConcavityCorrection,
    zeroOffsetMm: applyConcavityCorrection ? zeroOffsetMm : 0,
    readings,
    provingRingLabel,
    provingRingFactor,
    standardLoad25Kn: std25Kn,
    standardLoad50Kn: std50Kn,
    mddKgM3: numOrNull(mddKgM3),
    omcPct: numOrNull(omcPct),
    soilBatchMassG: numOrNull(soilBatchMassG),
    airDryMoistureTrials: airDryTrials,
    beforeSoakingMoistureTrials: beforeTrials,
    penetrationsMm: penetrations,
    specimens
  })

  useDraftAutosave(buildPayload, canEdit)

  const save = () => {
    void onSave(buildPayload())
  }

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

  const numCls =
    'w-full h-7 bg-transparent px-2 text-right font-mono text-xs text-slate-900 outline-none focus:bg-white focus:ring-2 focus:ring-inset focus:ring-brand-600 disabled:text-slate-600'
  const txtCls =
    'w-full h-7 bg-transparent px-2 text-center font-mono text-xs text-slate-900 outline-none focus:bg-white focus:ring-2 focus:ring-inset focus:ring-brand-600 disabled:text-slate-600'

  const allMcCols = [
    ...airDryTrials.map((t, idx) => ({ group: 'AIR_DRY' as const, idx, t, ev: live.adEvals[idx] })),
    ...beforeTrials.map((t, idx) => ({ group: 'BEFORE' as const, idx, t, ev: live.bsEvals[idx] }))
  ]

  return (
    <div ref={gridRef} className="space-y-4">
      <div className="card space-y-4 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="flex items-center gap-2">
              <h3 className="text-sm font-bold tracking-wide text-slate-900">CALIFORNIA BEARING RATIO (CBR) — HEL/TF/1-D &amp; HEL/TF/1-E</h3>
              <StatusBadge tone={result ? 'green' : 'blue'}>
                {result ? 'Calculated result stored' : 'Live worksheet'}
              </StatusBadge>
            </div>
            <p className="text-xs text-slate-500">
              Excel-style 3-point CBR worksheet (BS 1377: Part 2: 2022) with moisture, density, swell, and proving ring conversion.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              className="input h-8 py-1 text-xs"
              disabled={!canEdit}
              value={mode}
              onChange={(e) => setMode(e.target.value as CbrMode)}
            >
              <option value="THREE_POINT">3-Point CBR (HEL/TF/1-D)</option>
              <option value="SINGLE">Single Specimen CBR</option>
            </select>
            {canEdit && (
              <button className="btn-primary btn-sm" disabled={busy} onClick={save}>
                Save raw measurements
              </button>
            )}
          </div>
        </div>

        {mode === 'THREE_POINT' ? (
          <div className="space-y-4 overflow-x-auto">
            {/* Test Metadata / Proving Ring Strip */}
            <table className="w-full border-collapse border border-slate-400 text-xs">
              <tbody>
                <tr>
                  <td className="border border-slate-300 bg-slate-100 px-2 py-1 font-semibold">SOAKING DAYS</td>
                  <td className={`w-24 border border-slate-300 p-0 ${canEdit ? 'bg-sky-50/40' : 'bg-white'}`}>
                    <NumInput
                      className={numCls}
                      disabled={!canEdit}
                      value={soakingDays}
                      onChangeText={(v) => setSoakingDays(v)}
                    />
                  </td>
                  <td className="border border-slate-300 bg-slate-100 px-2 py-1 font-semibold">PROVING RING</td>
                  <td className={`w-28 border border-slate-300 p-0 ${canEdit ? 'bg-sky-50/40' : 'bg-white'}`}>
                    <input
                      className={txtCls}
                      disabled={!canEdit}
                      value={provingRingLabel}
                      onChange={(e) => setProvingRingLabel(e.target.value)}
                    />
                  </td>
                  <td className="border border-slate-300 bg-slate-100 px-2 py-1 font-semibold">PROVING RING FACTOR</td>
                  <td className={`w-24 border border-slate-300 p-0 ${canEdit ? 'bg-sky-50/40' : 'bg-white'}`}>
                    <NumInput
                      className={numCls}
                      disabled={!canEdit}
                      value={provingRingFactor}
                      onChangeNumber={(n) => setProvingRingFactor(n)}
                    />
                  </td>
                  <td className="border border-slate-300 bg-slate-100 px-2 py-1 font-semibold">MDD (Kg/m³)</td>
                  <td className={`w-24 border border-slate-300 p-0 ${canEdit ? 'bg-sky-50/40' : 'bg-white'}`}>
                    <NumInput
                      className={numCls}
                      disabled={!canEdit}
                      placeholder="kg/m³"
                      value={mddKgM3}
                      onChangeText={(v) => setMddKgM3(v)}
                    />
                  </td>
                  <td className="border border-slate-300 bg-slate-100 px-2 py-1 font-semibold">OMC (%)</td>
                  <td className={`w-20 border border-slate-300 p-0 ${canEdit ? 'bg-sky-50/40' : 'bg-white'}`}>
                    <NumInput
                      className={numCls}
                      disabled={!canEdit}
                      placeholder="%"
                      value={omcPct}
                      onChangeText={(v) => setOmcPct(v)}
                    />
                  </td>
                </tr>
              </tbody>
            </table>

            {linkedProctor && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs">
                {Number(mddKgM3) === linkedProctor.mddKgM3 && Number(omcPct) === linkedProctor.omcPct ? (
                  <span className="text-emerald-700">
                    Auto-filled from Proctor {linkedProctor.proctorTestReference}
                    {linkedProctor.locationName ? ` (${linkedProctor.locationName})` : ''} · MDD {linkedProctor.mddKgM3} kg/m³, OMC{' '}
                    {linkedProctor.omcPct}% · editable
                  </span>
                ) : (
                  <>
                    <span className="text-slate-600">
                      Linked Proctor {linkedProctor.proctorTestReference}
                      {linkedProctor.locationName ? ` (${linkedProctor.locationName})` : ''}: MDD {linkedProctor.mddKgM3} kg/m³, OMC{' '}
                      {linkedProctor.omcPct}%
                    </span>
                    {canEdit && (
                      <button
                        type="button"
                        className="font-medium text-brand-700 hover:underline"
                        onClick={() => {
                          setMddKgM3(String(linkedProctor.mddKgM3))
                          setOmcPct(String(linkedProctor.omcPct))
                        }}
                      >
                        Sync from Proctor
                      </button>
                    )}
                  </>
                )}
              </div>
            )}

            {/* MOISTURE CONTENT & DENSITY DETERMINATION SIDE-BY-SIDE */}
            <div className="grid gap-4 lg:grid-cols-2">
              <table className="w-full border-collapse border border-slate-400 text-xs">
                <thead>
                  <tr className="bg-slate-200/70 text-center font-bold">
                    <th className="border border-slate-400 px-2 py-1" colSpan={allMcCols.length + 1}>
                      MOISTURE CONTENT DETERMINATION
                    </th>
                  </tr>
                  <tr className="bg-slate-100 text-center font-semibold">
                    <th className="border border-slate-300 px-2 py-1" />
                    <th className="border border-slate-300 px-2 py-1" colSpan={airDryTrials.length}>
                      Air Dry Moisture Content
                    </th>
                    <th className="border border-slate-300 px-2 py-1" colSpan={beforeTrials.length}>
                      Before soaking
                    </th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td className="w-40 border border-slate-300 bg-slate-100 px-2 py-1 font-semibold">Tin No.</td>
                    {allMcCols.map((c, colIdx) => (
                      <td key={`${c.group}-${c.idx}`} className={`border border-slate-300 p-0 ${canEdit ? 'bg-sky-50/40' : 'bg-white'}`}>
                        <input
                          className={txtCls}
                          disabled={!canEdit}
                          data-sheet="mc"
                          data-col={colIdx}
                          data-row={0}
                          onKeyDown={(e) => handleCellKey(e, 'mc', colIdx, 0)}
                          value={c.t.containerId}
                          onChange={(e) =>
                            c.group === 'AIR_DRY'
                              ? updateAirDry(c.idx, { containerId: e.target.value })
                              : updateBefore(c.idx, { containerId: e.target.value })
                          }
                        />
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <td className="border border-slate-300 bg-slate-100 px-2 py-1 font-semibold">Tin + wet soil (g)</td>
                    {allMcCols.map((c, colIdx) => (
                      <td key={`${c.group}-${c.idx}`} className={`border border-slate-300 p-0 ${canEdit ? 'bg-sky-50/40' : 'bg-white'}`}>
                        <NumInput
                          className={numCls}
                          disabled={!canEdit}
                          data-sheet="mc"
                          data-col={colIdx}
                          data-row={1}
                          onKeyDown={(e) => handleCellKey(e, 'mc', colIdx, 1)}
                          value={c.t.wetSoilPlusContainerG}
                          onChangeNumber={(n) => c.group === 'AIR_DRY'
                              ? updateAirDry(c.idx, { wetSoilPlusContainerG: n })
                              : updateBefore(c.idx, { wetSoilPlusContainerG: n })}
                        />
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <td className="border border-slate-300 bg-slate-100 px-2 py-1 font-semibold">Tin + dry soil (g)</td>
                    {allMcCols.map((c, colIdx) => (
                      <td key={`${c.group}-${c.idx}`} className={`border border-slate-300 p-0 ${canEdit ? 'bg-sky-50/40' : 'bg-white'}`}>
                        <NumInput
                          className={numCls}
                          disabled={!canEdit}
                          data-sheet="mc"
                          data-col={colIdx}
                          data-row={2}
                          onKeyDown={(e) => handleCellKey(e, 'mc', colIdx, 2)}
                          value={c.t.drySoilPlusContainerG}
                          onChangeNumber={(n) => c.group === 'AIR_DRY'
                              ? updateAirDry(c.idx, { drySoilPlusContainerG: n })
                              : updateBefore(c.idx, { drySoilPlusContainerG: n })}
                        />
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <td className="border border-slate-300 bg-slate-100 px-2 py-1 font-semibold">Tin weight (g)</td>
                    {allMcCols.map((c, colIdx) => (
                      <td key={`${c.group}-${c.idx}`} className={`border border-slate-300 p-0 ${canEdit ? 'bg-sky-50/40' : 'bg-white'}`}>
                        <NumInput
                          className={numCls}
                          disabled={!canEdit}
                          data-sheet="mc"
                          data-col={colIdx}
                          data-row={3}
                          onKeyDown={(e) => handleCellKey(e, 'mc', colIdx, 3)}
                          value={c.t.containerMassG}
                          onChangeNumber={(n) => c.group === 'AIR_DRY'
                              ? updateAirDry(c.idx, { containerMassG: n })
                              : updateBefore(c.idx, { containerMassG: n })}
                        />
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <td className="border border-slate-300 bg-slate-50 px-2 py-1">Mass of Water (g)</td>
                    {allMcCols.map((c) => (
                      <td key={`${c.group}-${c.idx}`} className="border border-slate-300 bg-white px-2 py-1 text-right font-mono">
                        {c.ev.water != null ? c.ev.water.toFixed(1) : '—'}
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <td className="border border-slate-300 bg-slate-50 px-2 py-1">Mass of Dry soil (g)</td>
                    {allMcCols.map((c) => (
                      <td key={`${c.group}-${c.idx}`} className="border border-slate-300 bg-white px-2 py-1 text-right font-mono">
                        {c.ev.dry != null ? c.ev.dry.toFixed(1) : '—'}
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <td className="border border-slate-300 bg-slate-50 px-2 py-1 font-semibold">Moisture Content (%)</td>
                    {allMcCols.map((c) => (
                      <td key={`${c.group}-${c.idx}`} className="border border-slate-300 bg-white px-2 py-1 text-right font-mono font-semibold">
                        {c.ev.w != null ? c.ev.w.toFixed(1) : '—'}
                      </td>
                    ))}
                  </tr>
                  <tr className="bg-slate-100 font-bold">
                    <td className="border border-slate-400 px-2 py-1.5">Average MC (%)</td>
                    <td className="border border-slate-400 px-2 py-1.5 text-center font-mono" colSpan={airDryTrials.length}>
                      {live.airDryAvg != null ? live.airDryAvg.toFixed(1) : '—'}
                    </td>
                    <td className="border border-slate-400 px-2 py-1.5 text-center font-mono" colSpan={beforeTrials.length}>
                      {live.beforeAvg != null ? live.beforeAvg.toFixed(1) : '—'}
                    </td>
                  </tr>
                </tbody>
              </table>

              <table className="w-full border-collapse border border-slate-400 text-xs">
                <thead>
                  <tr className="bg-slate-200/70 text-center font-bold">
                    <th className="border border-slate-400 px-2 py-1" colSpan={specimens.length + 1}>
                      DENSITY DETERMINATION (Before soaking)
                    </th>
                  </tr>
                  <tr className="bg-slate-100 text-center font-semibold">
                    <th className="w-44 border border-slate-300 px-2 py-1 text-left">No. of Blows</th>
                    {specimens.map((sp, sIdx) => (
                      <th key={sIdx} className="border border-slate-300 px-2 py-1">
                        {sp.label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td className="border border-slate-300 bg-slate-100 px-2 py-1 font-semibold">Mould No.</td>
                    {specimens.map((sp, sIdx) => (
                      <td key={sIdx} className={`border border-slate-300 p-0 ${canEdit ? 'bg-sky-50/40' : 'bg-white'}`}>
                        <div className="flex flex-col">
                          <input
                            className={txtCls}
                            disabled={!canEdit}
                            data-sheet="den"
                            data-col={sIdx}
                            data-row={0}
                            onKeyDown={(e) => handleCellKey(e, 'den', sIdx, 0)}
                            value={sp.mouldNo}
                            onChange={(e) => updateSpec(sIdx, { mouldNo: e.target.value })}
                          />
                          {canEdit && verifiedMoulds.length > 0 && (
                            <select
                              className="w-full border-t border-slate-200 bg-slate-50 px-1 py-0.5 text-[10px] text-slate-600 outline-none"
                              value=""
                              title="Pick verified mould (fills label, weight & volume excl. collar)"
                              onChange={(e) => {
                                const m = verifiedMoulds.find((v) => String(v.id) === e.target.value)
                                if (!m) return
                                const patch: Partial<CbrEffortSpecimenInput> = {
                                  mouldNo: m.mouldLabel || m.equipmentCode
                                }
                                if (m.mouldWeightG != null) patch.mouldMassG = m.mouldWeightG
                                if (m.mouldVolumeCm3 != null) patch.mouldVolumeCm3 = m.mouldVolumeCm3
                                updateSpec(sIdx, patch)
                              }}
                            >
                              <option value="">Verified mould…</option>
                              {verifiedMoulds.map((m) => (
                                <option key={m.id} value={String(m.id)}>
                                  {m.mouldLabel ? `${m.mouldLabel} (${m.equipmentCode})` : m.equipmentCode}
                                  {m.mouldWeightG != null ? ` · ${m.mouldWeightG}g` : ''}
                                  {m.mouldVolumeCm3 != null ? ` · ${m.mouldVolumeCm3}cm³` : ''}
                                </option>
                              ))}
                            </select>
                          )}
                        </div>
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <td className="border border-slate-300 bg-slate-100 px-2 py-1 font-semibold">Mould + Wet soil (g)</td>
                    {specimens.map((sp, sIdx) => (
                      <td key={sIdx} className={`border border-slate-300 p-0 ${canEdit ? 'bg-sky-50/40' : 'bg-white'}`}>
                        <NumInput
                          className={numCls}
                          disabled={!canEdit}
                          data-sheet="den"
                          data-col={sIdx}
                          data-row={1}
                          onKeyDown={(e) => handleCellKey(e, 'den', sIdx, 1)}
                          value={sp.mouldPlusWetSoilG}
                          onChangeNumber={(n) => updateSpec(sIdx, { mouldPlusWetSoilG: n })}
                        />
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <td className="border border-slate-300 bg-slate-100 px-2 py-1 font-semibold">Weight of mould (g)</td>
                    {specimens.map((sp, sIdx) => (
                      <td key={sIdx} className={`border border-slate-300 p-0 ${canEdit ? 'bg-sky-50/40' : 'bg-white'}`}>
                        <NumInput
                          className={numCls}
                          disabled={!canEdit}
                          data-sheet="den"
                          data-col={sIdx}
                          data-row={2}
                          onKeyDown={(e) => handleCellKey(e, 'den', sIdx, 2)}
                          value={sp.mouldMassG}
                          onChangeNumber={(n) => updateSpec(sIdx, { mouldMassG: n })}
                        />
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <td className="border border-slate-300 bg-slate-50 px-2 py-1">Mass of Wet Soil (g)</td>
                    {live.specStats.map((st, sIdx) => (
                      <td key={sIdx} className="border border-slate-300 bg-white px-2 py-1 text-right font-mono">
                        {st.wetSoil > 0 ? st.wetSoil.toFixed(0) : '—'}
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <td className="border border-slate-300 bg-slate-100 px-2 py-1 font-semibold">Volume of mould (cm³)</td>
                    {specimens.map((sp, sIdx) => (
                      <td key={sIdx} className={`border border-slate-300 p-0 ${canEdit ? 'bg-sky-50/40' : 'bg-white'}`}>
                        <NumInput
                          className={numCls}
                          disabled={!canEdit}
                          data-sheet="den"
                          data-col={sIdx}
                          data-row={3}
                          onKeyDown={(e) => handleCellKey(e, 'den', sIdx, 3)}
                          value={sp.mouldVolumeCm3}
                          onChangeNumber={(n) => updateSpec(sIdx, { mouldVolumeCm3: n })}
                        />
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <td className="border border-slate-300 bg-slate-50 px-2 py-1">Bulk density (kg/m³)</td>
                    {live.specStats.map((st, sIdx) => (
                      <td key={sIdx} className="border border-slate-300 bg-white px-2 py-1 text-right font-mono">
                        {st.bulk ?? '—'}
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <td className="border border-slate-300 bg-slate-50 px-2 py-1 font-semibold">Dry density (kg/m³)</td>
                    {live.specStats.map((st, sIdx) => (
                      <td key={sIdx} className="border border-slate-300 bg-white px-2 py-1 text-right font-mono font-semibold">
                        {st.dry ?? '—'}
                      </td>
                    ))}
                  </tr>
                  <tr className="bg-slate-100 font-bold">
                    <td className="border border-slate-400 px-2 py-1.5">Relative Compaction (%)</td>
                    {live.specStats.map((st, sIdx) => (
                      <td key={sIdx} className="border border-slate-400 px-2 py-1.5 text-right font-mono">
                        {st.relComp ?? '—'}
                      </td>
                    ))}
                  </tr>
                </tbody>
              </table>
            </div>

            {/* TESTING TABLE + SWELL + WATER TO BE ADDED */}
            <div className="grid gap-4 lg:grid-cols-12">
              <div className="lg:col-span-7">
                <table className="w-full border-collapse border border-slate-400 text-xs">
                  <thead>
                    <tr className="bg-slate-200/70 text-center font-bold">
                      <th className="border border-slate-400 px-2 py-1" colSpan={specimens.length * 3}>
                        TESTING
                      </th>
                    </tr>
                    <tr className="bg-slate-100 text-center font-semibold">
                      {specimens.map((sp, sIdx) => (
                        <th key={sIdx} colSpan={3} className="border border-slate-400 px-2 py-1">
                          {sp.label}
                        </th>
                      ))}
                    </tr>
                    <tr className="bg-slate-50 text-center font-semibold text-slate-700">
                      {specimens.map((_, sIdx) => (
                        <th key={`p-${sIdx}`} className="border border-slate-300 px-1 py-1">
                          PEN (mm)
                        </th>
                      )).flatMap((el, sIdx) => [
                        el,
                        <th key={`g-${sIdx}`} className="border border-slate-300 px-1 py-1">
                          GAUGE
                        </th>,
                        <th key={`l-${sIdx}`} className="border border-slate-400 px-1 py-1">
                          LOAD (kN)
                        </th>
                      ])}
                    </tr>
                  </thead>
                  <tbody>
                    {penetrations.map((pen, pIdx) => (
                      <tr key={pIdx} className="hover:bg-slate-50/70">
                        {specimens.map((sp, sIdx) => {
                          const gVal = sp.gaugeReadings[pIdx] ?? 0
                          const loadVal = gVal * provingRingFactor
                          return (
                            <Fragment key={sIdx}>
                              <td className="border border-slate-300 bg-slate-50 px-2 py-0.5 text-right font-mono">
                                {pen.toFixed(2)}
                              </td>
                              <td
                                className={`border border-slate-300 p-0 ${canEdit ? 'bg-sky-50/40' : 'bg-white'}`}
                              >
                                <NumInput
                                  className={numCls}
                                  disabled={!canEdit}
                                  data-sheet="test"
                                  data-col={sIdx}
                                  data-row={pIdx}
                                  onKeyDown={(e) => handleCellKey(e, 'test', sIdx, pIdx)}
                                  value={gVal}
                                  onChangeNumber={(n) => updateGauge(sIdx, pIdx, n)}
                                />
                              </td>
                              <td
                                className="border border-slate-400 bg-white px-2 py-0.5 text-right font-mono font-semibold"
                              >
                                {loadVal.toFixed(2)}
                              </td>
                            </Fragment>
                          )
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="space-y-4 lg:col-span-5">
                {/* Water to be added & Standard Loads */}
                <table className="w-full border-collapse border border-slate-400 text-xs">
                  <tbody>
                    <tr>
                      <td className="border border-slate-300 bg-slate-100 px-2 py-1 font-semibold">Soil batch mass (g)</td>
                      <td className={`border border-slate-300 p-0 ${canEdit ? 'bg-sky-50/40' : 'bg-white'}`}>
                        <NumInput
                          className={numCls}
                          disabled={!canEdit}
                          placeholder="optional"
                          value={soilBatchMassG}
                          onChangeText={(v) => setSoilBatchMassG(v)}
                        />
                      </td>
                      <td className="border border-slate-300 bg-slate-50 px-2 py-1 font-semibold">Water to add:</td>
                      <td className="border border-slate-300 bg-white px-2 py-1 text-right font-mono font-bold">
                        {live.waterAddedMl != null ? `${live.waterAddedMl} ml` : '—'}
                      </td>
                    </tr>
                    <tr>
                      <td className="border border-slate-300 bg-slate-100 px-2 py-1 font-semibold">Std Load @ 2.5mm (kN)</td>
                      <td className={`border border-slate-300 p-0 ${canEdit ? 'bg-sky-50/40' : 'bg-white'}`}>
                        <NumInput
                          className={numCls}
                          disabled={!canEdit}
                          value={std25Kn}
                          onChangeNumber={(n) => setStd25Kn(n)}
                        />
                      </td>
                      <td className="border border-slate-300 bg-slate-100 px-2 py-1 font-semibold">Std Load @ 5.0mm (kN)</td>
                      <td className={`border border-slate-300 p-0 ${canEdit ? 'bg-sky-50/40' : 'bg-white'}`}>
                        <NumInput
                          className={numCls}
                          disabled={!canEdit}
                          value={std50Kn}
                          onChangeNumber={(n) => setStd50Kn(n)}
                        />
                      </td>
                    </tr>
                  </tbody>
                </table>

                {/* SWELL DETERMINATION */}
                <table className="w-full border-collapse border border-slate-400 text-xs">
                  <thead>
                    <tr className="bg-slate-200/70 text-center font-bold">
                      <th className="border border-slate-400 px-2 py-1" colSpan={specimens.length + 1}>
                        SWELL DETERMINATION
                      </th>
                    </tr>
                    <tr className="bg-slate-100 text-center font-semibold">
                      <th className="border border-slate-300 px-2 py-1 text-left">No. of blows</th>
                      {specimens.map((sp, sIdx) => (
                        <th key={sIdx} className="border border-slate-300 px-2 py-1">
                          {sp.label}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <td className="border border-slate-300 bg-slate-100 px-2 py-1 font-semibold">Initial Dial Gauge (mm)</td>
                      {specimens.map((sp, sIdx) => (
                        <td key={sIdx} className={`border border-slate-300 p-0 ${canEdit ? 'bg-sky-50/40' : 'bg-white'}`}>
                          <NumInput
                            className={numCls}
                            disabled={!canEdit}
                            data-sheet="sw"
                            data-col={sIdx}
                            data-row={0}
                            onKeyDown={(e) => handleCellKey(e, 'sw', sIdx, 0)}
                            value={sp.initialSwellDialMm}
                            onChangeNumber={(n) => updateSpec(sIdx, { initialSwellDialMm: n })}
                          />
                        </td>
                      ))}
                    </tr>
                    <tr>
                      <td className="border border-slate-300 bg-slate-100 px-2 py-1 font-semibold">Final Dial Gauge (mm)</td>
                      {specimens.map((sp, sIdx) => (
                        <td key={sIdx} className={`border border-slate-300 p-0 ${canEdit ? 'bg-sky-50/40' : 'bg-white'}`}>
                          <NumInput
                            className={numCls}
                            disabled={!canEdit}
                            data-sheet="sw"
                            data-col={sIdx}
                            data-row={1}
                            onKeyDown={(e) => handleCellKey(e, 'sw', sIdx, 1)}
                            value={sp.finalSwellDialMm}
                            onChangeNumber={(n) => updateSpec(sIdx, { finalSwellDialMm: n })}
                          />
                        </td>
                      ))}
                    </tr>
                    <tr>
                      <td className="border border-slate-300 bg-slate-50 px-2 py-1">Difference (Swell) (mm)</td>
                      {live.specStats.map((st, sIdx) => (
                        <td key={sIdx} className="border border-slate-300 bg-white px-2 py-1 text-right font-mono">
                          {st.swellDiff.toFixed(2)}
                        </td>
                      ))}
                    </tr>
                    <tr className="bg-slate-100 font-bold">
                      <td className="border border-slate-400 px-2 py-1.5">Percentage Swell (%)</td>
                      {live.specStats.map((st, sIdx) => (
                        <td key={sIdx} className="border border-slate-400 px-2 py-1.5 text-right font-mono">
                          {st.swellPctCalc.toFixed(2)}
                        </td>
                      ))}
                    </tr>
                  </tbody>
                </table>

                {/* Live Force Vs Penetration Graph */}
                <div className="rounded border border-slate-400 bg-white p-3">
                  <div className="mb-1 text-center text-xs font-bold text-slate-800">Force Vs Penetration Graph</div>
                  <div className="h-60">
                    <ResponsiveContainer>
                      <LineChart data={live.chartData} margin={{ top: 8, right: 12, bottom: 16, left: 0 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                        <XAxis
                          dataKey="pen"
                          type="number"
                          domain={[0, 8]}
                          tick={{ fontSize: 10 }}
                          label={{ value: 'Penetration (mm)', position: 'insideBottom', offset: -10, fontSize: 10 }}
                        />
                        <YAxis
                          tick={{ fontSize: 10 }}
                          label={{ value: 'Load (kN)', angle: -90, position: 'insideLeft', fontSize: 10 }}
                        />
                        <Tooltip />
                        <Legend wrapperStyle={{ fontSize: 10 }} />
                        <ReferenceLine x={2.5} stroke="#94a3b8" strokeDasharray="3 3" />
                        <ReferenceLine x={5.0} stroke="#94a3b8" strokeDasharray="3 3" />
                        {specimens.map((sp, sIdx) => (
                          <Line
                            key={sIdx}
                            type="monotone"
                            dataKey={`s${sIdx}`}
                            name={sp.label}
                            stroke={SPEC_COLORS[sIdx % SPEC_COLORS.length]}
                            strokeWidth={2}
                            dot={{ r: 2 }}
                          />
                        ))}
                      </LineChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              </div>
            </div>

            {/* BOTTOM CBR SUMMARY TABLE */}
            <table className="w-full border-collapse border border-slate-400 text-xs">
              <thead>
                <tr className="bg-slate-100 text-center font-bold">
                  <th className="w-40 border border-slate-400 px-2 py-1.5 text-left">No. of Blows</th>
                  {specimens.map((sp, sIdx) => (
                    <th key={sIdx} colSpan={2} className="border border-slate-400 px-2 py-1.5">
                      {sp.label}
                    </th>
                  ))}
                </tr>
                <tr className="bg-slate-50 text-center font-semibold">
                  <th className="border border-slate-300 px-2 py-1 text-left">Penetration</th>
                  {specimens.flatMap((_, sIdx) => [
                    <th key={`p25-${sIdx}`} className="border border-slate-300 px-2 py-1">
                      2.5 mm
                    </th>,
                    <th key={`p50-${sIdx}`} className="border border-slate-400 px-2 py-1">
                      5.0 mm
                    </th>
                  ])}
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td className="border border-slate-300 bg-slate-100 px-2 py-1 font-semibold">Load (kN)</td>
                  {live.specStats.flatMap((st, sIdx) => [
                    <td key={`l25-${sIdx}`} className="border border-slate-300 bg-white px-2 py-1 text-center font-mono">
                      {st.l25 != null ? st.l25.toFixed(1) : '—'}
                    </td>,
                    <td key={`l50-${sIdx}`} className="border border-slate-400 bg-white px-2 py-1 text-center font-mono">
                      {st.l50 != null ? st.l50.toFixed(1) : '—'}
                    </td>
                  ])}
                </tr>
                <tr>
                  <td className="border border-slate-300 bg-slate-100 px-2 py-1 font-semibold">CBR Value (%)</td>
                  {live.specStats.flatMap((st, sIdx) => [
                    <td key={`c25-${sIdx}`} className="border border-slate-300 bg-white px-2 py-1 text-center font-mono font-semibold">
                      {st.c25 != null ? st.c25.toFixed(1) : '—'}
                    </td>,
                    <td key={`c50-${sIdx}`} className="border border-slate-400 bg-white px-2 py-1 text-center font-mono font-semibold">
                      {st.c50 != null ? st.c50.toFixed(1) : '—'}
                    </td>
                  ])}
                </tr>
                <tr className="bg-slate-100 font-bold text-slate-900">
                  <td className="border border-slate-400 px-2 py-1.5">REPORTED CBR (%)</td>
                  {live.specStats.map((st, sIdx) => (
                    <td key={sIdx} colSpan={2} className="border border-slate-400 px-2 py-1.5 text-center font-mono text-sm">
                      {st.rep != null ? st.rep.toFixed(1) : '—'}
                    </td>
                  ))}
                </tr>
              </tbody>
            </table>

            {/* 3 POINT CBR SUMMARY — HEL/TF/1-E */}
            <div className="space-y-4 rounded border border-slate-400 bg-slate-50/40 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-300 pb-2">
                <div>
                  <h4 className="text-xs font-bold uppercase tracking-wide text-slate-900">
                    3 POINT CBR — HEL/TF/1-E (BS 1377: Part 2: 2022)
                  </h4>
                  <p className="text-[11px] text-slate-500">
                    Dry Density vs Reported CBR regression and compaction CBR interpolation at 98% / 95% / 93% / 90% MDD.
                  </p>
                </div>
                {live.threePoint.slope != null && live.threePoint.intercept != null && (
                  <div className="rounded border border-slate-300 bg-white px-2.5 py-1 font-mono text-[11px] text-slate-700">
                    DD = {live.threePoint.intercept.toFixed(1)} + {live.threePoint.slope.toFixed(3)} · CBR
                    {live.threePoint.rSquared != null ? ` (R² = ${live.threePoint.rSquared.toFixed(3)})` : ''}
                  </div>
                )}
              </div>

              {/* COMPACTION TEST DATA + REGRESSION */}
              <table className="w-full border-collapse border border-slate-400 bg-white text-xs">
                <tbody>
                  <tr>
                    <td className="border border-slate-300 bg-slate-100 px-2.5 py-1.5 font-semibold">MDD (kg/m³)</td>
                    <td className="border border-slate-300 px-2.5 py-1.5 text-right font-mono font-semibold">
                      {live.threePoint.mdd != null ? live.threePoint.mdd : '—'}
                    </td>
                    <td className="border border-slate-300 bg-slate-100 px-2.5 py-1.5 font-semibold">OMC (%)</td>
                    <td className="border border-slate-300 px-2.5 py-1.5 text-right font-mono font-semibold">
                      {live.threePoint.omc != null ? live.threePoint.omc.toFixed(1) : '—'}
                    </td>
                    <td className="border border-slate-300 bg-slate-100 px-2.5 py-1.5 font-semibold">NMC (%)</td>
                    <td className="border border-slate-300 px-2.5 py-1.5 text-right font-mono font-semibold">
                      {live.threePoint.nmc != null ? live.threePoint.nmc.toFixed(1) : '—'}
                    </td>
                    <td className="border border-slate-300 bg-slate-100 px-2.5 py-1.5 font-semibold">Slope / Intercept</td>
                    <td className="border border-slate-300 px-2.5 py-1.5 text-right font-mono">
                      {live.threePoint.slope != null && live.threePoint.intercept != null
                        ? `${live.threePoint.slope.toFixed(3)} / ${live.threePoint.intercept.toFixed(1)}`
                        : '—'}
                    </td>
                  </tr>
                </tbody>
              </table>

              {/* DRY DENSITY Vs C.B.R + CHART */}
              <div className="grid gap-4 lg:grid-cols-12">
                <div className="lg:col-span-7">
                  <table className="w-full border-collapse border border-slate-400 bg-white text-xs">
                    <thead>
                      <tr className="bg-slate-200/70 text-center font-bold">
                        <th className="border border-slate-400 px-2 py-1" colSpan={7}>
                          DRY DENSITY Vs C.B.R
                        </th>
                      </tr>
                      <tr className="bg-slate-100 text-center font-semibold">
                        <th className="border border-slate-300 px-2 py-1 text-left">BLOWS</th>
                        <th className="border border-slate-300 px-2 py-1">DRY DENSITY (kg/m³)</th>
                        <th className="border border-slate-300 px-2 py-1">M.C (%)</th>
                        <th className="border border-slate-300 px-2 py-1">SWELLS (%)</th>
                        <th className="border border-slate-300 px-2 py-1">CBR (2.5 mm)</th>
                        <th className="border border-slate-300 px-2 py-1">CBR (5.0 mm)</th>
                        <th className="border border-slate-400 px-2 py-1">Reported CBR</th>
                      </tr>
                    </thead>
                    <tbody>
                      {specimens.map((sp, sIdx) => {
                        const st = live.specStats[sIdx]
                        return (
                          <tr key={sIdx}>
                            <td className="border border-slate-300 bg-slate-50 px-2 py-1 font-semibold">{sp.label}</td>
                            <td className="border border-slate-300 px-2 py-1 text-right font-mono">
                              {st.dry ?? '—'}
                            </td>
                            <td className={`border border-slate-300 p-0 ${canEdit ? 'bg-sky-50/40' : 'bg-white'}`}>
                              <NumInput
                                className={numCls}
                                disabled={!canEdit}
                                placeholder={live.beforeAvg != null ? live.beforeAvg.toFixed(1) : '—'}
                                value={sp.afterSoakingMoisturePct ?? ''}
                                onChangeNullable={(n) => updateSpec(sIdx, {
                                    afterSoakingMoisturePct:
                                      n
                                  })}
                              />
                            </td>
                            <td className="border border-slate-300 px-2 py-1 text-right font-mono">
                              {st.swellPctCalc.toFixed(2)}
                            </td>
                            <td className="border border-slate-300 px-2 py-1 text-right font-mono">
                              {st.c25 != null ? st.c25.toFixed(1) : '—'}
                            </td>
                            <td className="border border-slate-300 px-2 py-1 text-right font-mono">
                              {st.c50 != null ? st.c50.toFixed(1) : '—'}
                            </td>
                            <td className="border border-slate-400 px-2 py-1 text-right font-mono font-bold text-slate-900">
                              {st.rep != null ? st.rep.toFixed(1) : '—'}
                            </td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>

                {/* Live Dry Density vs CBR Chart */}
                <div className="rounded border border-slate-400 bg-white p-3 lg:col-span-5">
                  <div className="mb-1 text-center text-xs font-bold text-slate-800">
                    Dry Density vs Reported CBR
                  </div>
                  {live.threePoint.ddVsCbrChartData.length >= 2 ? (
                    <div className="h-52">
                      <ResponsiveContainer>
                        <LineChart
                          data={live.threePoint.ddVsCbrChartData}
                          margin={{ top: 8, right: 14, bottom: 16, left: 6 }}
                        >
                          <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                          <XAxis
                            dataKey="cbr"
                            type="number"
                            domain={[0, 'dataMax']}
                            tick={{ fontSize: 10 }}
                            label={{ value: 'CBR (%)', position: 'insideBottom', offset: -10, fontSize: 10 }}
                          />
                          <YAxis
                            domain={live.threePoint.ddYDomain}
                            tick={{ fontSize: 10 }}
                            width={52}
                            label={{ value: 'Dry Density (kg/m³)', angle: -90, position: 'insideLeft', fontSize: 10 }}
                          />
                          <Tooltip />
                          <Legend wrapperStyle={{ fontSize: 10 }} />
                          {live.threePoint.targets.map((t) => (
                            <ReferenceLine
                              key={`y-${t.pctMdd}`}
                              y={t.targetDryDensityKgM3}
                              stroke="#cbd5e1"
                              strokeDasharray="3 3"
                            />
                          ))}
                          {live.threePoint.targets
                            .filter((t) => t.cbrPct != null && t.cbrPct > 0 && t.cbrPct <= live.threePoint.chartMaxX)
                            .map((t) => (
                              <ReferenceLine
                                key={`x-${t.pctMdd}`}
                                x={t.cbrPct!}
                                stroke="#16a34a"
                                strokeDasharray="3 3"
                              />
                            ))}
                          <Line
                            type="linear"
                            dataKey="dryDensity"
                            name="Measured"
                            stroke="#2563eb"
                            strokeWidth={2}
                            connectNulls
                            dot={{ r: 4 }}
                          />
                          {live.threePoint.slope != null && live.threePoint.slope > 0 && (
                            <Line
                              type="linear"
                              dataKey="fittedDryDensity"
                              name="Linear fit"
                              stroke="#dc2626"
                              strokeWidth={1.5}
                              strokeDasharray="5 5"
                              connectNulls
                              dot={false}
                            />
                          )}
                        </LineChart>
                      </ResponsiveContainer>
                    </div>
                  ) : (
                    <div className="flex h-44 items-center justify-center text-xs text-slate-400">
                      Enter mould densities, moisture, and gauge readings for at least 2 efforts to plot.
                    </div>
                  )}
                </div>
              </div>

              {/* Compaction at 98% / 95% / 93% / 90% of MDD */}
              <table className="w-full border-collapse border border-slate-400 bg-white text-xs">
                <tbody>
                  {live.threePoint.targets.length > 0 ? (
                    <>
                      <tr className="bg-slate-100 font-semibold text-slate-800">
                        <td className="w-48 border border-slate-300 px-2.5 py-1.5">Compaction at</td>
                        {live.threePoint.targets.map((t) => (
                          <td key={t.pctMdd} className="border border-slate-300 px-2.5 py-1.5 text-center">
                            {t.pctMdd}% of MDD
                          </td>
                        ))}
                      </tr>
                      <tr>
                        <td className="border border-slate-300 bg-slate-50 px-2.5 py-1.5 font-semibold">
                          Dry density (kg/m³)
                        </td>
                        {live.threePoint.targets.map((t) => (
                          <td key={t.pctMdd} className="border border-slate-300 px-2.5 py-1.5 text-center font-mono">
                            {t.targetDryDensityKgM3.toFixed(2)}
                          </td>
                        ))}
                      </tr>
                      <tr className="bg-emerald-50/40 font-bold text-slate-900">
                        <td className="border border-slate-300 bg-slate-100 px-2.5 py-1.5">
                          CBR Values — Linear Fit (%)
                        </td>
                        {live.threePoint.targets.map((t) => (
                          <td key={t.pctMdd} className="border border-slate-300 px-2.5 py-1.5 text-center font-mono">
                            {t.cbrPct != null ? (
                              <span>
                                {t.cbrPct.toFixed(1)}
                                {t.extrapolated && (
                                  <span className="ml-1 text-[10px] font-normal text-amber-700">(extrap.)</span>
                                )}
                              </span>
                            ) : (
                              <span className="text-[11px] font-normal text-slate-400">Below range</span>
                            )}
                          </td>
                        ))}
                      </tr>
                      <tr>
                        <td className="border border-slate-400 bg-slate-50 px-2.5 py-1.5 font-semibold text-slate-700">
                          CBR Values — Curve Interp. (%)
                        </td>
                        {live.threePoint.targets.map((t) => (
                          <td key={t.pctMdd} className="border border-slate-400 px-2.5 py-1.5 text-center font-mono">
                            {t.cbrPiecewisePct != null ? t.cbrPiecewisePct.toFixed(1) : '—'}
                          </td>
                        ))}
                      </tr>
                    </>
                  ) : (
                    <tr>
                      <td className="px-3 py-2 text-center text-slate-500">
                        Enter <span className="font-semibold">MDD (Kg/m³)</span> above to calculate CBR values at 98%, 95%, 93%, and 90% compaction.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        ) : (
          /* Single Specimen Excel Mode */
          <div className="space-y-4">
            <div className="grid grid-cols-4 gap-3 text-xs">
              <div>
                <label className="label">Specimen ID</label>
                <input className="input" disabled={!canEdit} value={specimenId} onChange={(e) => setSpecimenId(e.target.value)} />
              </div>
              <div>
                <label className="label">Load unit</label>
                <select className="input" disabled={!canEdit} value={loadUnit} onChange={(e) => setLoadUnit(e.target.value as 'kN' | 'N')}>
                  <option value="kN">kN</option>
                  <option value="N">N</option>
                </select>
              </div>
              <div>
                <label className="label">Soaking (h)</label>
                <NumInput className="input" disabled={!canEdit || !soaked} value={soakingHours} onChangeText={(v) => setSoakingHours(v)} />
              </div>
              <div>
                <label className="label">Swell (%)</label>
                <NumInput className="input" disabled={!canEdit || !soaked} value={swellPct} onChangeText={(v) => setSwellPct(v)} />
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-6 text-xs text-slate-700">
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
                Apply concavity zero-offset
              </label>
              {applyConcavityCorrection && (
                <NumInput
                  className="input w-24"
                  disabled={!canEdit}
                  value={zeroOffsetMm}
                  onChangeNumber={(n) => setZeroOffsetMm(n)}
                />
              )}
              {canEdit && (
                <button className="btn-secondary btn-sm ml-auto" onClick={() => setReadings((p) => [...p, { penetrationMm: 0, load: 0 }])}>
                  <Plus className="h-3.5 w-3.5" /> Add row
                </button>
              )}
            </div>
            <table className="w-full border-collapse border border-slate-400 text-xs">
              <thead>
                <tr className="bg-slate-100 font-semibold">
                  <th className="border border-slate-400 px-2 py-1.5">Penetration (mm)</th>
                  <th className="border border-slate-400 px-2 py-1.5">Load ({loadUnit})</th>
                  {canEdit && <th className="w-10 border border-slate-400 px-1 py-1.5" />}
                </tr>
              </thead>
              <tbody>
                {readings.map((r, idx) => (
                  <tr key={idx}>
                    <td className={`border border-slate-300 p-0 ${canEdit ? 'bg-sky-50/40' : 'bg-white'}`}>
                      <NumInput
                        className={numCls}
                        disabled={!canEdit}
                        value={r.penetrationMm}
                        onChangeNumber={(n) => updateReading(idx, { penetrationMm: n })}
                      />
                    </td>
                    <td className={`border border-slate-300 p-0 ${canEdit ? 'bg-sky-50/40' : 'bg-white'}`}>
                      <NumInput
                        className={numCls}
                        disabled={!canEdit}
                        value={r.load}
                        onChangeNumber={(n) => updateReading(idx, { load: n })}
                      />
                    </td>
                    {canEdit && (
                      <td className="border border-slate-300 text-center">
                        {readings.length > 2 && (
                          <button className="text-slate-400 hover:text-red-600" onClick={() => setReadings((p) => p.filter((_, i) => i !== idx))}>
                            <Trash2 className="inline h-3.5 w-3.5" />
                          </button>
                        )}
                      </td>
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
