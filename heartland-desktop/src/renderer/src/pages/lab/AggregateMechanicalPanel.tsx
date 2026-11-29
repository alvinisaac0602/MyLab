import { useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { Plus, Trash2 } from 'lucide-react'
import type {
  AcvAivResult,
  AggregateAcvRawInput,
  AggregateAivRawInput,
  AggregateFractionLossTrialInput,
  ElongationRawInput,
  FlakinessRawInput,
  LaAbrasionRawInput,
  LaAbrasionResult,
  LaGradingCode,
  ShapeFractionRowInput,
  ShapeIndexResult
} from '@shared/lab'
import { numOrNull, toStr } from '../../hooks'
import { Field, StatusBadge } from '../../components/ui'

export const DEFAULT_ACV_INPUT: AggregateAcvRawInput = {
  sampleDescription: 'C/A 10-14',
  source: '',
  observations: '',
  trials: [
    {
      trialId: 'Run 1',
      aggregateFraction: '10–14 mm',
      testSieveMm: 2.36,
      initialMassG: 2871.0,
      massAfterCrushingG: 2871.0,
      retainedMassG: 2388.7,
      passingMassG: 482.3,
      appliedLoadKn: 400,
      blows: null
    },
    {
      trialId: 'Run 2',
      aggregateFraction: '10–14 mm',
      testSieveMm: 2.36,
      initialMassG: 2876.0,
      massAfterCrushingG: 2876.0,
      retainedMassG: 2393.7,
      passingMassG: 482.3,
      appliedLoadKn: 400,
      blows: null
    },
    {
      trialId: 'Run 3',
      aggregateFraction: '10–14 mm',
      testSieveMm: 2.36,
      initialMassG: 2873.5,
      massAfterCrushingG: 2873.5,
      retainedMassG: 2391.2,
      passingMassG: 482.3,
      appliedLoadKn: 400,
      blows: null
    }
  ]
}

export const DEFAULT_AIV_INPUT: AggregateAivRawInput = {
  observations: '',
  trials: [
    { trialId: 'AIV-1', aggregateFraction: '10–14 mm', testSieveMm: 2.36, initialMassG: 350, passingMassG: 56, appliedLoadKn: null, blows: 15 },
    { trialId: 'AIV-2', aggregateFraction: '10–14 mm', testSieveMm: 2.36, initialMassG: 350, passingMassG: 59, appliedLoadKn: null, blows: 15 }
  ]
}

export const DEFAULT_FLAKINESS_INPUT: FlakinessRawInput = {
  observations: '',
  fractions: [
    { fractionLabel: '20–14 mm', sieveRangeMm: '20 / 14', fractionMassG: 1200, gaugeMassG: 180 },
    { fractionLabel: '14–10 mm', sieveRangeMm: '14 / 10', fractionMassG: 900, gaugeMassG: 145 }
  ]
}

export const DEFAULT_ELONGATION_INPUT: ElongationRawInput = {
  observations: '',
  fractions: [
    { fractionLabel: '20–14 mm', sieveRangeMm: '20 / 14', fractionMassG: 1200, gaugeMassG: 210 },
    { fractionLabel: '14–10 mm', sieveRangeMm: '14 / 10', fractionMassG: 900, gaugeMassG: 165 }
  ]
}

export const DEFAULT_LA_INPUT: LaAbrasionRawInput = {
  grading: 'B',
  revolutions: 500,
  steelBallCount: 11,
  abrasiveChargeMassG: 4584,
  initialMassG: 5000,
  finalRetainedMassG: 3900,
  testSieveMm: 1.7,
  observations: ''
}

const numCls =
  'w-full h-7 bg-transparent px-2 text-right font-mono text-xs text-slate-900 outline-none focus:bg-white focus:ring-2 focus:ring-inset focus:ring-brand-600'
const txtCls =
  'w-full h-7 bg-transparent px-2 text-center font-mono text-xs text-slate-900 outline-none focus:bg-white focus:ring-2 focus:ring-inset focus:ring-brand-600'

export function AcvAivPanel({
  kind,
  initialInput,
  result,
  canEdit,
  busy,
  onSave
}: {
  kind: 'ACV' | 'AIV'
  initialInput: AggregateAcvRawInput | AggregateAivRawInput | null
  result: AcvAivResult | null
  canEdit: boolean
  busy: boolean
  onSave: (input: AggregateAcvRawInput | AggregateAivRawInput) => Promise<void>
}) {
  const gridRef = useRef<HTMLDivElement>(null)
  const init = initialInput ?? (kind === 'ACV' ? DEFAULT_ACV_INPUT : DEFAULT_AIV_INPUT)
  const [sampleDescription, setSampleDescription] = useState(init.sampleDescription ?? '')
  const [source, setSource] = useState(init.source ?? '')
  const [observations, setObservations] = useState(init.observations)
  const [trials, setTrials] = useState<AggregateFractionLossTrialInput[]>(() =>
    init.trials.map((t) => ({
      ...t,
      massAfterCrushingG: t.massAfterCrushingG ?? t.initialMassG,
      retainedMassG: t.retainedMassG ?? null
    }))
  )

  const acvEval = useMemo(() => {
    const perTrial = trials.map((t) => {
      const baseB = t.massAfterCrushingG != null ? t.massAfterCrushingG : t.initialMassG
      const pct = baseB > 0 && t.passingMassG <= baseB ? (t.passingMassG / baseB) * 100 : null
      const diff = t.retainedMassG != null ? t.retainedMassG + t.passingMassG - baseB : null
      const over10 = diff != null && Math.abs(diff) > 10
      return { baseB, pct, diff, over10 }
    })
    const valid = perTrial.map((x) => x.pct).filter((v): v is number => v != null)
    const avg = valid.length > 0 ? valid.reduce((a, b) => a + b, 0) / valid.length : null
    return { perTrial, avg }
  }, [trials])

  const handleAcvCellKey = (e: KeyboardEvent<HTMLInputElement>, col: number, row: number) => {
    if (e.key !== 'Enter' && e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return
    e.preventDefault()
    const nextRow = e.key === 'ArrowUp' ? row - 1 : row + 1
    const el = gridRef.current?.querySelector<HTMLInputElement>(
      `input[data-sheet="acv"][data-col="${col}"][data-row="${nextRow}"]`
    )
    if (el) {
      el.focus()
      el.select()
    }
  }

  const updateTrial = (idx: number, patch: Partial<AggregateFractionLossTrialInput>) =>
    setTrials((p) => p.map((x, i) => (i === idx ? { ...x, ...patch } : x)))

  if (kind === 'ACV') {
    const commonFraction = trials[0]?.aggregateFraction ?? '10–14 mm'
    const commonSieve = trials[0]?.testSieveMm ?? 2.36
    const commonLoad = trials[0]?.appliedLoadKn ?? 400
    return (
      <div ref={gridRef} className="card space-y-4 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="flex items-center gap-2">
              <h3 className="text-sm font-bold tracking-wide text-slate-900">
                A.C.V — BS 812 PART 110:1990 (HLE/TF/CA/6)
              </h3>
              <StatusBadge tone={result ? 'green' : 'blue'}>{result ? 'Calculated result stored' : 'Live worksheet'}</StatusBadge>
            </div>
            <p className="text-xs text-slate-500">
              Excel-style replicate worksheet: enter A, B, C, D weights for each test run, verify |(C + D) − B| ≤ 10 g, then save &amp; calculate.
            </p>
          </div>
          {canEdit && (
            <div className="flex gap-2">
              <button
                type="button"
                className="btn-secondary btn-sm"
                onClick={() =>
                  setTrials((p) => [
                    ...p,
                    {
                      trialId: `Run ${p.length + 1}`,
                      aggregateFraction: commonFraction,
                      testSieveMm: commonSieve,
                      initialMassG: 0,
                      massAfterCrushingG: 0,
                      retainedMassG: 0,
                      passingMassG: 0,
                      appliedLoadKn: commonLoad,
                      blows: null
                    }
                  ])
                }
              >
                <Plus className="h-3.5 w-3.5" /> Add run
              </button>
              <button
                type="button"
                className="btn-primary btn-sm"
                disabled={busy}
                onClick={() => void onSave({ sampleDescription, source, observations, trials })}
              >
                Save raw measurements
              </button>
            </div>
          )}
        </div>

        <table className="w-full border-collapse border border-slate-400 text-xs">
          <tbody>
            <tr>
              <td className="w-44 border border-slate-300 bg-slate-100 px-2.5 py-1.5 font-semibold">Sample Description</td>
              <td className={`border border-slate-300 p-0 ${canEdit ? 'bg-sky-50/40' : 'bg-white'}`}>
                <input
                  className="h-7 w-full bg-transparent px-2 text-xs text-slate-900 outline-none focus:bg-white focus:ring-2 focus:ring-inset focus:ring-brand-600"
                  disabled={!canEdit}
                  value={sampleDescription}
                  onChange={(e) => setSampleDescription(e.target.value)}
                />
              </td>
              <td className="w-40 border border-slate-300 bg-slate-100 px-2.5 py-1.5 font-semibold">Source</td>
              <td className={`border border-slate-300 p-0 ${canEdit ? 'bg-sky-50/40' : 'bg-white'}`}>
                <input
                  className="h-7 w-full bg-transparent px-2 text-xs text-slate-900 outline-none focus:bg-white focus:ring-2 focus:ring-inset focus:ring-brand-600"
                  disabled={!canEdit}
                  value={source}
                  onChange={(e) => setSource(e.target.value)}
                />
              </td>
            </tr>
            <tr>
              <td className="border border-slate-300 bg-slate-100 px-2.5 py-1.5 font-semibold">Aggregate fraction</td>
              <td className={`border border-slate-300 p-0 ${canEdit ? 'bg-sky-50/40' : 'bg-white'}`}>
                <input
                  className="h-7 w-full bg-transparent px-2 text-xs text-slate-900 outline-none focus:bg-white focus:ring-2 focus:ring-inset focus:ring-brand-600"
                  disabled={!canEdit}
                  value={commonFraction}
                  onChange={(e) => setTrials((p) => p.map((x) => ({ ...x, aggregateFraction: e.target.value })))}
                />
              </td>
              <td className="border border-slate-300 bg-slate-100 px-2.5 py-1.5 font-semibold">Test sieve (mm) / Load (kN)</td>
              <td className="border border-slate-300 p-0">
                <div className="flex items-center">
                  <input
                    className={`${numCls} w-24 border-r border-slate-300`}
                    type="number"
                    step="any"
                    min="0"
                    disabled={!canEdit}
                    value={commonSieve}
                    onChange={(e) => setTrials((p) => p.map((x) => ({ ...x, testSieveMm: Number(e.target.value) })))}
                  />
                  <input
                    className={`${numCls} w-24`}
                    type="number"
                    step="any"
                    min="0"
                    disabled={!canEdit}
                    value={commonLoad}
                    onChange={(e) => setTrials((p) => p.map((x) => ({ ...x, appliedLoadKn: Number(e.target.value) })))}
                  />
                </div>
              </td>
            </tr>
          </tbody>
        </table>

        <div className="overflow-x-auto">
          <table className="w-full border-collapse border border-slate-400 text-xs">
            <thead>
              <tr className="bg-slate-100 font-semibold text-slate-800">
                <th className="w-64 border border-slate-400 px-2.5 py-1.5 text-left">Parameter</th>
                {trials.map((t, i) => (
                  <th key={i} className="min-w-[130px] border border-slate-400 p-0">
                    <div className="flex items-center">
                      <input
                        className={`${txtCls} font-semibold`}
                        disabled={!canEdit}
                        value={t.trialId}
                        onChange={(e) => updateTrial(i, { trialId: e.target.value })}
                      />
                      {canEdit && trials.length > 1 && (
                        <button
                          type="button"
                          className="px-1.5 text-slate-400 hover:text-red-600"
                          onClick={() => setTrials((p) => p.filter((_, idx) => idx !== i))}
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
                <td className="border border-slate-300 bg-slate-50 px-2.5 py-1.5 font-semibold">(A) WT BEFORE CRUSHING (gm)</td>
                {trials.map((t, i) => (
                  <td key={i} className={`border border-slate-300 p-0 ${canEdit ? 'bg-sky-50/40' : 'bg-white'}`}>
                    <input
                      data-sheet="acv"
                      data-col={i}
                      data-row={0}
                      className={txtCls}
                      type="number"
                      step="0.1"
                      min="0"
                      disabled={!canEdit}
                      value={t.initialMassG}
                      onKeyDown={(e) => handleAcvCellKey(e, i, 0)}
                      onChange={(e) => updateTrial(i, { initialMassG: Number(e.target.value) })}
                    />
                  </td>
                ))}
              </tr>
              <tr>
                <td className="border border-slate-300 bg-slate-50 px-2.5 py-1.5 font-semibold">(B) WT AFTER CRUSHING (gm)</td>
                {trials.map((t, i) => (
                  <td key={i} className={`border border-slate-300 p-0 ${canEdit ? 'bg-sky-50/40' : 'bg-white'}`}>
                    <input
                      data-sheet="acv"
                      data-col={i}
                      data-row={1}
                      className={txtCls}
                      type="number"
                      step="0.1"
                      min="0"
                      disabled={!canEdit}
                      value={toStr(t.massAfterCrushingG)}
                      onKeyDown={(e) => handleAcvCellKey(e, i, 1)}
                      onChange={(e) => updateTrial(i, { massAfterCrushingG: numOrNull(e.target.value) })}
                    />
                  </td>
                ))}
              </tr>
              <tr>
                <td className="border border-slate-300 bg-slate-50 px-2.5 py-1.5 font-semibold">(C) WT RETAINED AFTER CRUSHING (gm)</td>
                {trials.map((t, i) => (
                  <td key={i} className={`border border-slate-300 p-0 ${canEdit ? 'bg-sky-50/40' : 'bg-white'}`}>
                    <input
                      data-sheet="acv"
                      data-col={i}
                      data-row={2}
                      className={txtCls}
                      type="number"
                      step="0.1"
                      min="0"
                      disabled={!canEdit}
                      value={toStr(t.retainedMassG)}
                      onKeyDown={(e) => handleAcvCellKey(e, i, 2)}
                      onChange={(e) => updateTrial(i, { retainedMassG: numOrNull(e.target.value) })}
                    />
                  </td>
                ))}
              </tr>
              <tr>
                <td className="border border-slate-300 bg-slate-50 px-2.5 py-1.5 font-semibold">
                  (D) WT PASSING SIEVE {commonSieve} mm (gm)
                </td>
                {trials.map((t, i) => (
                  <td key={i} className={`border border-slate-300 p-0 ${canEdit ? 'bg-sky-50/40' : 'bg-white'}`}>
                    <input
                      data-sheet="acv"
                      data-col={i}
                      data-row={3}
                      className={txtCls}
                      type="number"
                      step="0.1"
                      min="0"
                      disabled={!canEdit}
                      value={t.passingMassG}
                      onKeyDown={(e) => handleAcvCellKey(e, i, 3)}
                      onChange={(e) => updateTrial(i, { passingMassG: Number(e.target.value) })}
                    />
                  </td>
                ))}
              </tr>
              <tr className="bg-amber-50/60 font-semibold">
                <td className="border border-slate-300 px-2.5 py-1.5">A.C.V (%)  (D / B) × 100</td>
                {acvEval.perTrial.map((ev, i) => (
                  <td key={i} className="border border-slate-300 px-2 py-1.5 text-center font-mono text-slate-900">
                    {ev.pct != null ? ev.pct.toFixed(1) : '—'}
                  </td>
                ))}
              </tr>
              <tr className="bg-slate-100 font-bold">
                <td className="border border-slate-400 px-2.5 py-1.5">AVERAGE RESULTS %</td>
                <td colSpan={trials.length} className="border border-slate-400 px-2.5 py-1.5 text-center font-mono text-sm text-brand-700">
                  {acvEval.avg != null ? acvEval.avg.toFixed(1) : '—'}
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 rounded border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-600">
          <span>
            <strong>NB:</strong> If (C + D) differs from B by more than 10 gms, repeat the test.
          </span>
          <div className="flex flex-wrap gap-2">
            {acvEval.perTrial.map((ev, i) =>
              ev.diff == null ? null : (
                <StatusBadge key={i} tone={ev.over10 ? 'red' : 'green'}>
                  {trials[i].trialId}: Δ={ev.diff >= 0 ? '+' : ''}
                  {ev.diff.toFixed(1)} g {ev.over10 ? '(>10g Repeat)' : '(OK)'}
                </StatusBadge>
              )
            )}
          </div>
        </div>

        <Field label="Observations">
          <textarea className="input" rows={2} disabled={!canEdit} value={observations} onChange={(e) => setObservations(e.target.value)} />
        </Field>
      </div>
    )
  }

  const avg = acvEval.avg

  return (
    <div className="card space-y-4 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <h3 className="text-sm font-bold text-slate-900">COARSE AGGREGATE — AGGREGATE IMPACT VALUE (AIV)</h3>
          <StatusBadge tone={result ? 'green' : 'blue'}>{result ? 'Calculated result stored' : 'Live worksheet'}</StatusBadge>
        </div>
        {canEdit && (
          <div className="flex gap-2">
            <button
              className="btn-secondary btn-sm"
              onClick={() =>
                setTrials((p) => [
                  ...p,
                  {
                    trialId: `AIV-${p.length + 1}`,
                    aggregateFraction: '10–14 mm',
                    testSieveMm: 2.36,
                    initialMassG: 350,
                    passingMassG: 0,
                    appliedLoadKn: null,
                    blows: 15
                  }
                ])
              }
            >
              <Plus className="h-3.5 w-3.5" /> Add replicate
            </button>
            <button className="btn-primary btn-sm" disabled={busy} onClick={() => void onSave({ observations, trials })}>
              Save raw measurements
            </button>
          </div>
        )}
      </div>

      <table className="w-full border-collapse border border-slate-400 text-xs">
        <thead>
          <tr className="bg-slate-100 font-semibold">
            <th className="border border-slate-400 px-2 py-1.5">Trial</th>
            <th className="border border-slate-400 px-2 py-1.5">Fraction</th>
            <th className="border border-slate-400 px-2 py-1.5">Sieve (mm)</th>
            <th className="border border-slate-400 px-2 py-1.5">Blows</th>
            <th className="border border-slate-400 px-2 py-1.5">Initial mass (g)</th>
            <th className="border border-slate-400 px-2 py-1.5">Passing mass (g)</th>
            <th className="border border-slate-400 px-2 py-1.5">AIV (%)</th>
            {canEdit && <th className="w-8 border border-slate-400" />}
          </tr>
        </thead>
        <tbody>
          {trials.map((t, i) => {
            const pct = t.initialMassG > 0 && t.passingMassG <= t.initialMassG ? (t.passingMassG / t.initialMassG) * 100 : null
            return (
              <tr key={i}>
                <td className="border border-slate-300 bg-sky-50/40 p-0">
                  <input className={txtCls} disabled={!canEdit} value={t.trialId} onChange={(e) => setTrials((p) => p.map((x, idx) => (idx === i ? { ...x, trialId: e.target.value } : x)))} />
                </td>
                <td className="border border-slate-300 bg-sky-50/40 p-0">
                  <input className={txtCls} disabled={!canEdit} value={t.aggregateFraction} onChange={(e) => setTrials((p) => p.map((x, idx) => (idx === i ? { ...x, aggregateFraction: e.target.value } : x)))} />
                </td>
                <td className="border border-slate-300 bg-sky-50/40 p-0">
                  <input className={numCls} type="number" step="any" min="0" disabled={!canEdit} value={t.testSieveMm} onChange={(e) => setTrials((p) => p.map((x, idx) => (idx === i ? { ...x, testSieveMm: Number(e.target.value) } : x)))} />
                </td>
                <td className="border border-slate-300 bg-sky-50/40 p-0">
                  <input className={numCls} type="number" min="1" disabled={!canEdit} value={t.blows ?? 15} onChange={(e) => setTrials((p) => p.map((x, idx) => (idx === i ? { ...x, blows: Number(e.target.value) } : x)))} />
                </td>
                <td className="border border-slate-300 bg-sky-50/40 p-0">
                  <input className={numCls} type="number" step="any" min="0" disabled={!canEdit} value={t.initialMassG} onChange={(e) => setTrials((p) => p.map((x, idx) => (idx === i ? { ...x, initialMassG: Number(e.target.value) } : x)))} />
                </td>
                <td className="border border-slate-300 bg-sky-50/40 p-0">
                  <input className={numCls} type="number" step="any" min="0" disabled={!canEdit} value={t.passingMassG} onChange={(e) => setTrials((p) => p.map((x, idx) => (idx === i ? { ...x, passingMassG: Number(e.target.value) } : x)))} />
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
            <td colSpan={6} className="border border-slate-400 px-2.5 py-1.5">Average {kind} (%)</td>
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

export function ShapeIndexPanel({
  kind,
  initialInput,
  result,
  canEdit,
  busy,
  onSave
}: {
  kind: 'FLAKINESS' | 'ELONGATION'
  initialInput: FlakinessRawInput | ElongationRawInput | null
  result: ShapeIndexResult | null
  canEdit: boolean
  busy: boolean
  onSave: (input: FlakinessRawInput | ElongationRawInput) => Promise<void>
}) {
  const init = initialInput ?? (kind === 'FLAKINESS' ? DEFAULT_FLAKINESS_INPUT : DEFAULT_ELONGATION_INPUT)
  const [observations, setObservations] = useState(init.observations)
  const [fractions, setFractions] = useState<ShapeFractionRowInput[]>(init.fractions)

  const totals = useMemo(() => {
    const tested = fractions.reduce((a, b) => a + Math.max(0, b.fractionMassG), 0)
    const gauged = fractions.reduce((a, b) => a + Math.max(0, b.gaugeMassG), 0)
    return { tested, gauged, pct: tested > 0 ? (gauged / tested) * 100 : null }
  }, [fractions])

  return (
    <div className="card space-y-4 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <h3 className="text-sm font-bold text-slate-900">
            COARSE AGGREGATE — {kind === 'FLAKINESS' ? 'FLAKINESS INDEX' : 'ELONGATION INDEX'}
          </h3>
          <StatusBadge tone={result ? 'green' : 'blue'}>{result ? 'Calculated result stored' : 'Live worksheet'}</StatusBadge>
        </div>
        {canEdit && (
          <div className="flex gap-2">
            <button
              className="btn-secondary btn-sm"
              onClick={() => setFractions((p) => [...p, { fractionLabel: `Fraction ${p.length + 1}`, sieveRangeMm: '', fractionMassG: 500, gaugeMassG: 0 }])}
            >
              <Plus className="h-3.5 w-3.5" /> Add fraction
            </button>
            <button className="btn-primary btn-sm" disabled={busy} onClick={() => void onSave({ observations, fractions })}>
              Save raw measurements
            </button>
          </div>
        )}
      </div>

      <table className="w-full border-collapse border border-slate-400 text-xs">
        <thead>
          <tr className="bg-slate-100 font-semibold">
            <th className="border border-slate-400 px-2 py-1.5">Aggregate fraction</th>
            <th className="border border-slate-400 px-2 py-1.5">Sieve range (mm)</th>
            <th className="border border-slate-400 px-2 py-1.5">Fraction mass (g)</th>
            <th className="border border-slate-400 px-2 py-1.5">
              {kind === 'FLAKINESS' ? 'Passing thickness gauge (g)' : 'Retained on length gauge (g)'}
            </th>
            <th className="border border-slate-400 px-2 py-1.5">% in fraction</th>
            {canEdit && <th className="w-8 border border-slate-400" />}
          </tr>
        </thead>
        <tbody>
          {fractions.map((f, i) => {
            const pct = f.fractionMassG > 0 && f.gaugeMassG <= f.fractionMassG ? (f.gaugeMassG / f.fractionMassG) * 100 : null
            return (
              <tr key={i}>
                <td className="border border-slate-300 bg-sky-50/40 p-0">
                  <input className={txtCls} disabled={!canEdit} value={f.fractionLabel} onChange={(e) => setFractions((p) => p.map((x, idx) => (idx === i ? { ...x, fractionLabel: e.target.value } : x)))} />
                </td>
                <td className="border border-slate-300 bg-sky-50/40 p-0">
                  <input className={txtCls} disabled={!canEdit} value={f.sieveRangeMm} onChange={(e) => setFractions((p) => p.map((x, idx) => (idx === i ? { ...x, sieveRangeMm: e.target.value } : x)))} />
                </td>
                <td className="border border-slate-300 bg-sky-50/40 p-0">
                  <input className={numCls} type="number" step="any" min="0" disabled={!canEdit} value={f.fractionMassG} onChange={(e) => setFractions((p) => p.map((x, idx) => (idx === i ? { ...x, fractionMassG: Number(e.target.value) } : x)))} />
                </td>
                <td className="border border-slate-300 bg-sky-50/40 p-0">
                  <input className={numCls} type="number" step="any" min="0" disabled={!canEdit} value={f.gaugeMassG} onChange={(e) => setFractions((p) => p.map((x, idx) => (idx === i ? { ...x, gaugeMassG: Number(e.target.value) } : x)))} />
                </td>
                <td className="border border-slate-300 px-2 text-right font-mono font-semibold">{pct != null ? `${pct.toFixed(1)}%` : '—'}</td>
                {canEdit && (
                  <td className="border border-slate-300 text-center">
                    {fractions.length > 1 && (
                      <button className="text-slate-400 hover:text-red-600" onClick={() => setFractions((p) => p.filter((_, idx) => idx !== i))}>
                        <Trash2 className="inline h-3.5 w-3.5" />
                      </button>
                    )}
                  </td>
                )}
              </tr>
            )
          })}
          <tr className="bg-slate-100 font-bold">
            <td colSpan={2} className="border border-slate-400 px-2.5 py-1.5">Total / {kind === 'FLAKINESS' ? 'Flakiness Index' : 'Elongation Index'}</td>
            <td className="border border-slate-400 px-2 py-1.5 text-right font-mono">{totals.tested.toFixed(1)} g</td>
            <td className="border border-slate-400 px-2 py-1.5 text-right font-mono">{totals.gauged.toFixed(1)} g</td>
            <td className="border border-slate-400 px-2 py-1.5 text-right font-mono">{totals.pct != null ? `${totals.pct.toFixed(1)}%` : '—'}</td>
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

export function LaAbrasionPanel({
  initialInput,
  result,
  canEdit,
  busy,
  onSave
}: {
  initialInput: LaAbrasionRawInput | null
  result: LaAbrasionResult | null
  canEdit: boolean
  busy: boolean
  onSave: (input: LaAbrasionRawInput) => Promise<void>
}) {
  const init = initialInput ?? DEFAULT_LA_INPUT
  const [grading, setGrading] = useState<LaGradingCode>(init.grading)
  const [revolutions, setRevolutions] = useState(init.revolutions)
  const [steelBallCount, setSteelBallCount] = useState(init.steelBallCount)
  const [abrasiveChargeMassG, setAbrasiveChargeMassG] = useState<string>(init.abrasiveChargeMassG != null ? String(init.abrasiveChargeMassG) : '')
  const [initialMassG, setInitialMassG] = useState(init.initialMassG)
  const [finalRetainedMassG, setFinalRetainedMassG] = useState(init.finalRetainedMassG)
  const [testSieveMm, setTestSieveMm] = useState(init.testSieveMm)
  const [observations, setObservations] = useState(init.observations)

  const lossPct = initialMassG > 0 && finalRetainedMassG <= initialMassG ? ((initialMassG - finalRetainedMassG) / initialMassG) * 100 : null

  return (
    <div className="card space-y-4 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <h3 className="text-sm font-bold text-slate-900">COARSE AGGREGATE — LOS ANGELES ABRASION TEST</h3>
          <StatusBadge tone={result ? 'green' : 'blue'}>{result ? 'Calculated result stored' : 'Live worksheet'}</StatusBadge>
        </div>
        {canEdit && (
          <button
            className="btn-primary btn-sm"
            disabled={busy}
            onClick={() =>
              void onSave({
                grading,
                revolutions,
                steelBallCount,
                abrasiveChargeMassG: abrasiveChargeMassG.trim() === '' ? null : Number(abrasiveChargeMassG),
                initialMassG,
                finalRetainedMassG,
                testSieveMm,
                observations
              })
            }
          >
            Save raw measurements
          </button>
        )}
      </div>

      <table className="w-full border-collapse border border-slate-400 text-xs">
        <tbody>
          <tr>
            <td className="w-48 border border-slate-300 bg-slate-100 px-2.5 py-1.5 font-semibold">Aggregate grading</td>
            <td className="border border-slate-300 bg-sky-50/40 p-0">
              <select
                className="h-7 w-full bg-transparent px-2 font-mono text-xs outline-none"
                disabled={!canEdit}
                value={grading}
                onChange={(e) => setGrading(e.target.value as LaGradingCode)}
              >
                <option value="A">Grading A (500 rev, 12 balls)</option>
                <option value="B">Grading B (500 rev, 11 balls)</option>
                <option value="C">Grading C (500 rev, 8 balls)</option>
                <option value="D">Grading D (500 rev, 6 balls)</option>
                <option value="1">Grading 1 — ASTM C535 (1000 rev, 12 balls)</option>
                <option value="2">Grading 2 — ASTM C535 (1000 rev, 12 balls)</option>
                <option value="3">Grading 3 — ASTM C535 (1000 rev, 12 balls)</option>
              </select>
            </td>
            <td className="w-48 border border-slate-300 bg-slate-100 px-2.5 py-1.5 font-semibold">Revolutions</td>
            <td className="border border-slate-300 bg-sky-50/40 p-0">
              <input className={numCls} type="number" min="1" disabled={!canEdit} value={revolutions} onChange={(e) => setRevolutions(Number(e.target.value))} />
            </td>
          </tr>
          <tr>
            <td className="border border-slate-300 bg-slate-100 px-2.5 py-1.5 font-semibold">Number of steel balls</td>
            <td className="border border-slate-300 bg-sky-50/40 p-0">
              <input className={numCls} type="number" min="0" disabled={!canEdit} value={steelBallCount} onChange={(e) => setSteelBallCount(Number(e.target.value))} />
            </td>
            <td className="border border-slate-300 bg-slate-100 px-2.5 py-1.5 font-semibold">Abrasive charge mass (g)</td>
            <td className="border border-slate-300 bg-sky-50/40 p-0">
              <input className={numCls} type="number" step="any" min="0" disabled={!canEdit} placeholder="optional" value={abrasiveChargeMassG} onChange={(e) => setAbrasiveChargeMassG(e.target.value)} />
            </td>
          </tr>
          <tr>
            <td className="border border-slate-300 bg-slate-100 px-2.5 py-1.5 font-semibold">Initial sample mass (g)</td>
            <td className="border border-slate-300 bg-sky-50/40 p-0">
              <input className={numCls} type="number" step="any" min="0" disabled={!canEdit} value={initialMassG} onChange={(e) => setInitialMassG(Number(e.target.value))} />
            </td>
            <td className="border border-slate-300 bg-slate-100 px-2.5 py-1.5 font-semibold">Final mass retained (g)</td>
            <td className="border border-slate-300 bg-sky-50/40 p-0">
              <input className={numCls} type="number" step="any" min="0" disabled={!canEdit} value={finalRetainedMassG} onChange={(e) => setFinalRetainedMassG(Number(e.target.value))} />
            </td>
          </tr>
          <tr>
            <td className="border border-slate-300 bg-slate-100 px-2.5 py-1.5 font-semibold">Separation sieve (mm)</td>
            <td className="border border-slate-300 bg-sky-50/40 p-0">
              <input className={numCls} type="number" step="any" min="0" disabled={!canEdit} value={testSieveMm} onChange={(e) => setTestSieveMm(Number(e.target.value))} />
            </td>
            <td className="border border-slate-400 bg-slate-100 px-2.5 py-1.5 font-bold">Los Angeles Abrasion Loss (%)</td>
            <td className="border border-slate-400 bg-white px-2.5 py-1.5 text-right font-mono text-sm font-bold">
              {lossPct != null ? `${lossPct.toFixed(1)}%` : '—'}
            </td>
          </tr>
        </tbody>
      </table>

      <Field label="Observations">
        <textarea className="input" rows={2} disabled={!canEdit} value={observations} onChange={(e) => setObservations(e.target.value)} />
      </Field>
    </div>
  )
}
