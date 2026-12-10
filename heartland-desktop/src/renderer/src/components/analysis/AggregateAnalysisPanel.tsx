import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis
} from 'recharts'
import clsx from 'clsx'
import type {
  AggregateSurfaceMoistureState,
  CoarseAggregateAnalysisData,
  ComplianceStatus,
  FineAggregateAnalysisData
} from '@shared/engineeringAnalysis'
import { Alert, StatusBadge } from '../ui'

const PALETTE = ['#2563eb', '#059669', '#d97706', '#dc2626', '#7c3aed', '#0891b2']

function complianceTone(status: ComplianceStatus): 'green' | 'red' | 'amber' | 'slate' {
  if (status === 'PASS') return 'green'
  if (status === 'FAIL') return 'red'
  if (status === 'WARNING') return 'amber'
  return 'slate'
}

function MoistureStateBadge({ state }: { state: AggregateSurfaceMoistureState }) {
  if (state.stateLabel === 'INSUFFICIENT_DATA') {
    return <StatusBadge tone="slate">SSD balance pending</StatusBadge>
  }
  const tone =
    state.stateLabel === 'NEAR_SSD' ? 'green' : state.stateLabel === 'WET_FREE_MOISTURE' ? 'blue' : 'amber'
  const prefix = state.freeSurfaceMoisturePct != null && state.freeSurfaceMoisturePct > 0 ? '+' : ''
  return (
    <StatusBadge tone={tone}>
      {state.stateLabel === 'NEAR_SSD'
        ? 'Near SSD'
        : state.stateLabel === 'WET_FREE_MOISTURE'
          ? `Free Moisture ${prefix}${state.freeSurfaceMoisturePct}%`
          : `Absorptive ${state.freeSurfaceMoisturePct}%`}
    </StatusBadge>
  )
}

export function FineAggregateAnalysisPanel({ data }: { data: FineAggregateAnalysisData }) {
  const [subTab, setSubTab] = useState<'grading' | 'fines' | 'physical'>('grading')

  const psdChart = useMemo(() => {
    const withSieve = data.samples.filter((s) => s.sieveCurve.length > 0).slice(0, 6)
    if (withSieve.length === 0) return { series: [] as string[], rows: [] as Record<string, number | string>[], hasLimits: false }

    const envEval = data.envelopeEvaluations[0]
    const sieveSet = new Set<number>()
    for (const s of withSieve) {
      for (const pt of s.sieveCurve) sieveSet.add(pt.sieveSizeMm)
    }
    if (envEval) {
      for (const r of envEval.rows) sieveSet.add(r.sieveSizeMm)
    }

    let hasLimits = false
    const rows = [...sieveSet]
      .sort((a, b) => a - b)
      .map((mm) => {
        const rec: Record<string, number | string> = { sieveMm: mm }
        for (const s of withSieve) {
          const hit = s.sieveCurve.find((p) => Math.abs(p.sieveSizeMm - mm) <= Math.max(0.004, mm * 0.03))
          if (hit) rec[s.sampleReference] = hit.pctPassing
        }
        const envHit = envEval?.rows.find((r) => Math.abs(r.sieveSizeMm - mm) <= Math.max(0.004, mm * 0.03))
        const wsHit = withSieve[0].sieveCurve.find((p) => Math.abs(p.sieveSizeMm - mm) <= Math.max(0.004, mm * 0.03))
        const low = envHit?.minPassingPct ?? wsHit?.lowerLimitPct ?? null
        const high = envHit?.maxPassingPct ?? wsHit?.upperLimitPct ?? null
        if (low != null) {
          rec.specMin = low
          hasLimits = true
        }
        if (high != null) {
          rec.specMax = high
          hasLimits = true
        }
        return rec
      })

    return { series: withSieve.map((s) => s.sampleReference), rows, hasLimits }
  }, [data.samples, data.envelopeEvaluations])

  return (
    <div className="space-y-4 rounded-xl border border-slate-200 bg-slate-50/50 p-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="text-xs font-semibold text-slate-800">
          Module B — Fine Aggregate Analysis (v{data.engineVersion})
        </div>
        <div className="flex flex-wrap gap-1">
          {(
            [
              ['grading', 'Grading & Fineness Modulus'],
              ['fines', 'Fines (<75 µm / 0.063), Bulking & Organic'],
              ['physical', 'SG, Absorption & Moisture State']
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setSubTab(id)}
              className={clsx(
                'rounded-md border px-2.5 py-1 text-[11px] font-medium transition',
                subTab === id
                  ? 'border-brand-600 bg-brand-600 text-white'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
              )}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {data.engineeringNotes.map((note, idx) => (
        <Alert key={idx} kind="info">
          {note}
        </Alert>
      ))}

      {data.samples.length === 0 ? (
        <div className="rounded-lg border border-dashed border-slate-200 bg-white p-4 text-xs text-slate-500">
          No calculated Fine Aggregate results available under current filters.
        </div>
      ) : (
        <>
          {subTab === 'grading' && (
            <div className="space-y-4">
              <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-[11px] text-slate-600">
                      <th className="px-2.5 py-2">Sample / Source</th>
                      <th className="px-2.5 py-2">Sieve Test</th>
                      <th className="px-2.5 py-2">Fineness Modulus</th>
                      <th className="px-2.5 py-2">4.75 / 2.36 / 1.18 / 0.60 / 0.30 / 0.15 / 0.075</th>
                      <th className="px-2.5 py-2">Cu / Cc (Mass Loss)</th>
                      <th className="px-2.5 py-2">Envelope / Spec</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {data.samples.map((s) => (
                      <tr key={s.sampleId}>
                        <td className="px-2.5 py-2">
                          <div className="font-mono font-semibold text-brand-700">{s.sampleReference}</div>
                          <div className="text-[10px] text-slate-500">{s.source || s.locationName || '—'}</div>
                        </td>
                        <td className="px-2.5 py-2 font-mono">
                          {s.sieveTestId ? (
                            <Link to={`/laboratory/${s.sieveTestId}`} className="text-brand-700 hover:underline">
                              {s.sieveTestRef}
                            </Link>
                          ) : (
                            '—'
                          )}
                        </td>
                        <td className="px-2.5 py-2">
                          <div className="font-mono font-semibold">{s.finenessModulus ?? '—'}</div>
                          <div className="text-[10px] text-slate-500">{s.fmDescriptor}</div>
                        </td>
                        <td className="px-2.5 py-2 font-mono text-[11px]">
                          {[
                            s.pctPassing475,
                            s.pctPassing236,
                            s.pctPassing118,
                            s.pctPassing060,
                            s.pctPassing030,
                            s.pctPassing015,
                            s.pctPassing0075
                          ]
                            .map((v) => (v != null ? `${v}%` : '—'))
                            .join(' / ')}
                        </td>
                        <td className="px-2.5 py-2 font-mono text-[11px]">
                          {s.cu ?? '—'} / {s.cc ?? '—'} ({s.massLossPct != null ? `${s.massLossPct}%` : '—'})
                        </td>
                        <td className="px-2.5 py-2">
                          <StatusBadge tone={complianceTone(s.envelopeStatus !== 'NOT_CONFIGURED' ? s.envelopeStatus : s.overallStatus)}>
                            {s.envelopeStatus !== 'NOT_CONFIGURED' ? `Envelope: ${s.envelopeStatus}` : s.overallStatus}
                          </StatusBadge>
                          {s.worksheetSpecTitle && (
                            <div className="mt-0.5 text-[10px] text-slate-500">
                              Sheet spec: {s.worksheetSpecTitle} (
                              {s.worksheetSpecCompliant === true ? 'Pass' : s.worksheetSpecCompliant === false ? 'Fail' : '—'})
                            </div>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {psdChart.rows.length > 0 && (
                <div className="rounded-lg border border-slate-200 bg-white p-3">
                  <div className="mb-2 text-xs font-semibold text-slate-800">
                    Fine Aggregate Particle-Size Distribution {psdChart.hasLimits ? '& Configured Envelope Bounds' : ''}
                  </div>
                  <div className="h-56 w-full">
                    <ResponsiveContainer>
                      <LineChart data={psdChart.rows} margin={{ top: 10, right: 16, bottom: 16, left: 0 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                        <XAxis dataKey="sieveMm" scale="log" domain={['auto', 'auto']} type="number" tick={{ fontSize: 10 }} />
                        <YAxis domain={[0, 100]} tick={{ fontSize: 10 }} />
                        <Tooltip />
                        <Legend wrapperStyle={{ fontSize: 10 }} />
                        {psdChart.hasLimits && (
                          <>
                            <Line dataKey="specMin" name="Min % Passing" stroke="#94a3b8" strokeDasharray="4 4" dot={false} connectNulls />
                            <Line dataKey="specMax" name="Max % Passing" stroke="#64748b" strokeDasharray="4 4" dot={false} connectNulls />
                          </>
                        )}
                        {psdChart.series.map((sName, idx) => (
                          <Line
                            key={sName}
                            type="monotone"
                            dataKey={sName}
                            stroke={PALETTE[idx % PALETTE.length]}
                            strokeWidth={2}
                            dot={{ r: 2 }}
                            connectNulls
                          />
                        ))}
                      </LineChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              )}
            </div>
          )}

          {subTab === 'fines' && (
            <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-[11px] text-slate-600">
                    <th className="px-2.5 py-2">Sample</th>
                    <th className="px-2.5 py-2">Silt &amp; Clay &lt; 75 µm</th>
                    <th className="px-2.5 py-2">Passing / Retained 0.063 mm</th>
                    <th className="px-2.5 py-2">Sand Bulking (%)</th>
                    <th className="px-2.5 py-2">Organic Impurities</th>
                    <th className="px-2.5 py-2">Organic Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.samples.map((s) => (
                    <tr key={s.sampleId}>
                      <td className="px-2.5 py-2 font-mono font-semibold text-brand-700">{s.sampleReference}</td>
                      <td className="px-2.5 py-2 font-mono">
                        {s.siltClayPct75Um != null ? `${s.siltClayPct75Um}%` : '—'}
                        {s.siltClayRef && <div className="text-[10px] text-slate-400">{s.siltClayRef}</div>}
                      </td>
                      <td className="px-2.5 py-2 font-mono">
                        {s.pctPassing0063 != null ? `${s.pctPassing0063}% passing / ${s.pctRetained0063}% retained` : '—'}
                        {s.passing0063Ref && <div className="text-[10px] text-slate-400">{s.passing0063Ref}</div>}
                      </td>
                      <td className="px-2.5 py-2 font-mono">
                        {s.bulkingPct != null ? `${s.bulkingPct}%` : '—'}
                        {s.bulkingRef && <div className="text-[10px] text-slate-400">{s.bulkingRef}</div>}
                      </td>
                      <td className="px-2.5 py-2">
                        {s.organicColour ? `${s.organicColour} — ${s.organicConclusion}` : '—'}
                        {s.organicRef && <div className="font-mono text-[10px] text-slate-400">{s.organicRef}</div>}
                      </td>
                      <td className="px-2.5 py-2">
                        <StatusBadge tone={complianceTone(s.organicComplianceStatus)}>{s.organicComplianceStatus}</StatusBadge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {subTab === 'physical' && (
            <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-[11px] text-slate-600">
                    <th className="px-2.5 py-2">Sample</th>
                    <th className="px-2.5 py-2">Bulk SG (OD / SSD)</th>
                    <th className="px-2.5 py-2">Apparent SG</th>
                    <th className="px-2.5 py-2">Water Absorption (%)</th>
                    <th className="px-2.5 py-2">Moisture Content (%)</th>
                    <th className="px-2.5 py-2">SSD Surface Moisture Balance</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.samples.map((s) => (
                    <tr key={s.sampleId}>
                      <td className="px-2.5 py-2 font-mono font-semibold text-brand-700">{s.sampleReference}</td>
                      <td className="px-2.5 py-2 font-mono">
                        {s.bulkSgOd ?? '—'} / {s.bulkSgSsd ?? '—'}
                      </td>
                      <td className="px-2.5 py-2 font-mono">{s.apparentSg ?? '—'}</td>
                      <td className="px-2.5 py-2 font-mono">{s.waterAbsorptionPct != null ? `${s.waterAbsorptionPct}%` : '—'}</td>
                      <td className="px-2.5 py-2 font-mono">{s.moisturePct != null ? `${s.moisturePct}%` : '—'}</td>
                      <td className="px-2.5 py-2">
                        <MoistureStateBadge state={s.moistureState} />
                        <div className="mt-0.5 text-[10px] text-slate-500">{s.moistureState.engineeringNote}</div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}

      <div className="text-[11px] text-slate-500 italic">{data.unavailableTestsNote}</div>
    </div>
  )
}

export function CoarseAggregateAnalysisPanel({ data }: { data: CoarseAggregateAnalysisData }) {
  const [subTab, setSubTab] = useState<'grading' | 'physical' | 'strength'>('grading')

  const psdChart = useMemo(() => {
    const withSieve = data.samples.filter((s) => s.sieveCurve.length > 0).slice(0, 6)
    if (withSieve.length === 0) return { series: [] as string[], rows: [] as Record<string, number | string>[], hasLimits: false }

    const envEval = data.envelopeEvaluations[0]
    const sieveSet = new Set<number>()
    for (const s of withSieve) {
      for (const pt of s.sieveCurve) sieveSet.add(pt.sieveSizeMm)
    }
    if (envEval) {
      for (const r of envEval.rows) sieveSet.add(r.sieveSizeMm)
    }

    let hasLimits = false
    const rows = [...sieveSet]
      .sort((a, b) => a - b)
      .map((mm) => {
        const rec: Record<string, number | string> = { sieveMm: mm }
        for (const s of withSieve) {
          const hit = s.sieveCurve.find((p) => Math.abs(p.sieveSizeMm - mm) <= Math.max(0.004, mm * 0.03))
          if (hit) rec[s.sampleReference] = hit.pctPassing
        }
        const envHit = envEval?.rows.find((r) => Math.abs(r.sieveSizeMm - mm) <= Math.max(0.004, mm * 0.03))
        const wsHit = withSieve[0].sieveCurve.find((p) => Math.abs(p.sieveSizeMm - mm) <= Math.max(0.004, mm * 0.03))
        const low = envHit?.minPassingPct ?? wsHit?.lowerLimitPct ?? null
        const high = envHit?.maxPassingPct ?? wsHit?.upperLimitPct ?? null
        if (low != null) {
          rec.specMin = low
          hasLimits = true
        }
        if (high != null) {
          rec.specMax = high
          hasLimits = true
        }
        return rec
      })

    return { series: withSieve.map((s) => s.sampleReference), rows, hasLimits }
  }, [data.samples, data.envelopeEvaluations])

  const comparisonBarData = useMemo(
    () =>
      data.samples
        .filter(
          (s) =>
            s.flakinessIndexPct != null ||
            s.elongationIndexPct != null ||
            s.acvPct != null ||
            s.aivPct != null ||
            s.laAbrasionLossPct != null
        )
        .map((s) => ({
          sample: s.sampleReference,
          FI: s.flakinessIndexPct,
          EI: s.elongationIndexPct,
          ACV: s.acvPct,
          AIV: s.aivPct,
          LA: s.laAbrasionLossPct
        })),
    [data.samples]
  )

  return (
    <div className="space-y-4 rounded-xl border border-slate-200 bg-slate-50/50 p-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="text-xs font-semibold text-slate-800">
          Module C — Coarse Aggregate Analysis (v{data.engineVersion})
        </div>
        <div className="flex flex-wrap gap-1">
          {(
            [
              ['grading', 'Grading & PSD'],
              ['physical', 'SG, Absorption, Bulk Density & Voids'],
              ['strength', 'Shape (FI/EI) & Strength (ACV, AIV, TFV, LA)']
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setSubTab(id)}
              className={clsx(
                'rounded-md border px-2.5 py-1 text-[11px] font-medium transition',
                subTab === id
                  ? 'border-brand-600 bg-brand-600 text-white'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
              )}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {data.engineeringNotes.map((note, idx) => (
        <Alert key={idx} kind="info">
          {note}
        </Alert>
      ))}

      {data.samples.length === 0 ? (
        <div className="rounded-lg border border-dashed border-slate-200 bg-white p-4 text-xs text-slate-500">
          No calculated Coarse Aggregate results available under current filters.
        </div>
      ) : (
        <>
          {subTab === 'grading' && (
            <div className="space-y-4">
              <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-[11px] text-slate-600">
                      <th className="px-2.5 py-2">Sample / Source</th>
                      <th className="px-2.5 py-2">Sieve Test</th>
                      <th className="px-2.5 py-2">Observed Max Size</th>
                      <th className="px-2.5 py-2">Fines &lt; 0.075 mm</th>
                      <th className="px-2.5 py-2">Cu / Cc (Mass Loss)</th>
                      <th className="px-2.5 py-2">Envelope / Spec</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {data.samples.map((s) => (
                      <tr key={s.sampleId}>
                        <td className="px-2.5 py-2">
                          <div className="font-mono font-semibold text-brand-700">{s.sampleReference}</div>
                          <div className="text-[10px] text-slate-500">{s.source || s.locationName || '—'}</div>
                        </td>
                        <td className="px-2.5 py-2 font-mono">
                          {s.sieveTestId ? (
                            <Link to={`/laboratory/${s.sieveTestId}`} className="text-brand-700 hover:underline">
                              {s.sieveTestRef}
                            </Link>
                          ) : (
                            '—'
                          )}
                        </td>
                        <td className="px-2.5 py-2 font-mono">
                          {s.observedNominalMaxMm != null ? `${s.observedNominalMaxMm} mm` : '—'}
                        </td>
                        <td className="px-2.5 py-2 font-mono">
                          {s.pctPassing75Um != null ? `${s.pctPassing75Um}%` : '—'}
                        </td>
                        <td className="px-2.5 py-2 font-mono text-[11px]">
                          {s.cu ?? '—'} / {s.cc ?? '—'} ({s.massLossPct != null ? `${s.massLossPct}%` : '—'})
                        </td>
                        <td className="px-2.5 py-2">
                          <StatusBadge tone={complianceTone(s.envelopeStatus !== 'NOT_CONFIGURED' ? s.envelopeStatus : s.overallStatus)}>
                            {s.envelopeStatus !== 'NOT_CONFIGURED' ? `Envelope: ${s.envelopeStatus}` : s.overallStatus}
                          </StatusBadge>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {psdChart.rows.length > 0 && (
                <div className="rounded-lg border border-slate-200 bg-white p-3">
                  <div className="mb-2 text-xs font-semibold text-slate-800">
                    Coarse Aggregate Particle-Size Distribution {psdChart.hasLimits ? '& Configured Envelope Bounds' : ''}
                  </div>
                  <div className="h-56 w-full">
                    <ResponsiveContainer>
                      <LineChart data={psdChart.rows} margin={{ top: 10, right: 16, bottom: 16, left: 0 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                        <XAxis dataKey="sieveMm" scale="log" domain={['auto', 'auto']} type="number" tick={{ fontSize: 10 }} />
                        <YAxis domain={[0, 100]} tick={{ fontSize: 10 }} />
                        <Tooltip />
                        <Legend wrapperStyle={{ fontSize: 10 }} />
                        {psdChart.hasLimits && (
                          <>
                            <Line dataKey="specMin" name="Min % Passing" stroke="#94a3b8" strokeDasharray="4 4" dot={false} connectNulls />
                            <Line dataKey="specMax" name="Max % Passing" stroke="#64748b" strokeDasharray="4 4" dot={false} connectNulls />
                          </>
                        )}
                        {psdChart.series.map((sName, idx) => (
                          <Line
                            key={sName}
                            type="monotone"
                            dataKey={sName}
                            stroke={PALETTE[idx % PALETTE.length]}
                            strokeWidth={2}
                            dot={{ r: 2 }}
                            connectNulls
                          />
                        ))}
                      </LineChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              )}
            </div>
          )}

          {subTab === 'physical' && (
            <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-[11px] text-slate-600">
                    <th className="px-2.5 py-2">Sample</th>
                    <th className="px-2.5 py-2">Bulk SG (OD / SSD / App)</th>
                    <th className="px-2.5 py-2">Absorption / Moisture (%)</th>
                    <th className="px-2.5 py-2">SSD Surface Moisture Balance</th>
                    <th className="px-2.5 py-2">Rodded Density / Voids</th>
                    <th className="px-2.5 py-2">Loose Density / Voids</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.samples.map((s) => (
                    <tr key={s.sampleId}>
                      <td className="px-2.5 py-2 font-mono font-semibold text-brand-700">{s.sampleReference}</td>
                      <td className="px-2.5 py-2 font-mono">
                        {s.bulkSgOd ?? '—'} / {s.bulkSgSsd ?? '—'} / {s.apparentSg ?? '—'}
                        {s.sgRef && <div className="text-[10px] text-slate-400">{s.sgRef}</div>}
                      </td>
                      <td className="px-2.5 py-2 font-mono">
                        {s.waterAbsorptionPct != null ? `${s.waterAbsorptionPct}%` : '—'} /{' '}
                        {s.moisturePct != null ? `${s.moisturePct}%` : '—'}
                      </td>
                      <td className="px-2.5 py-2">
                        <MoistureStateBadge state={s.moistureState} />
                        <div className="mt-0.5 text-[10px] text-slate-500">{s.moistureState.engineeringNote}</div>
                      </td>
                      <td className="px-2.5 py-2 font-mono">
                        {s.roddedBulkDensityKgM3 != null ? `${s.roddedBulkDensityKgM3} kg/m³` : '—'} ·{' '}
                        {s.roddedVoidsPct != null ? `${s.roddedVoidsPct}%` : '—'}
                      </td>
                      <td className="px-2.5 py-2 font-mono">
                        {s.looseBulkDensityKgM3 != null ? `${s.looseBulkDensityKgM3} kg/m³` : '—'} ·{' '}
                        {s.looseVoidsPct != null ? `${s.looseVoidsPct}%` : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {subTab === 'strength' && (
            <div className="space-y-4">
              <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-[11px] text-slate-600">
                      <th className="px-2.5 py-2">Sample</th>
                      <th className="px-2.5 py-2">Shape (FI / EI / Sum)</th>
                      <th className="px-2.5 py-2">ACV (%)</th>
                      <th className="px-2.5 py-2">AIV (%)</th>
                      <th className="px-2.5 py-2">TFV (Dry / Soaked / W:D %)</th>
                      <th className="px-2.5 py-2">LA Abrasion (%)</th>
                      <th className="px-2.5 py-2">Compliance</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {data.samples.map((s) => (
                      <tr key={s.sampleId}>
                        <td className="px-2.5 py-2 font-mono font-semibold text-brand-700">{s.sampleReference}</td>
                        <td className="px-2.5 py-2 font-mono">
                          {s.flakinessIndexPct ?? '—'}% / {s.elongationIndexPct ?? '—'}%
                          {s.combinedShapeIndexPct != null && (
                            <div className="text-[10px] text-slate-500">FI+EI = {s.combinedShapeIndexPct}%</div>
                          )}
                        </td>
                        <td className="px-2.5 py-2 font-mono">
                          {s.acvPct != null ? `${s.acvPct}%` : '—'}
                          {s.acvRef && <div className="text-[10px] text-slate-400">{s.acvRef}</div>}
                        </td>
                        <td className="px-2.5 py-2 font-mono">
                          {s.aivPct != null ? `${s.aivPct}%` : '—'}
                          {s.aivRef && <div className="text-[10px] text-slate-400">{s.aivRef}</div>}
                        </td>
                        <td className="px-2.5 py-2 font-mono">
                          {s.tfvDryKn ?? '—'} / {s.tfvSoakedKn ?? '—'} kN (
                          {s.tfvWetDryRatioPct != null ? `${s.tfvWetDryRatioPct}%` : '—'})
                          {s.tfvRef && <div className="text-[10px] text-slate-400">{s.tfvRef}</div>}
                        </td>
                        <td className="px-2.5 py-2 font-mono">
                          {s.laAbrasionLossPct != null ? `${s.laAbrasionLossPct}%` : '—'}
                          {s.laGrading && (
                            <div className="text-[10px] text-slate-400">
                              Grading {s.laGrading} ({s.laRevolutions} rev)
                            </div>
                          )}
                        </td>
                        <td className="px-2.5 py-2">
                          <StatusBadge tone={complianceTone(s.overallStatus)}>{s.overallStatus}</StatusBadge>
                          {(s.specPassCount > 0 || s.specFailCount > 0) && (
                            <div className="mt-0.5 text-[10px] text-slate-500">
                              {s.specPassCount} pass · {s.specFailCount} fail
                            </div>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {comparisonBarData.length > 0 && (
                <div className="rounded-lg border border-slate-200 bg-white p-3">
                  <div className="mb-2 text-xs font-semibold text-slate-800">
                    Shape &amp; Mechanical Degradation Indices Across Samples (%)
                  </div>
                  <div className="h-56 w-full">
                    <ResponsiveContainer>
                      <BarChart data={comparisonBarData} margin={{ top: 10, right: 16, bottom: 10, left: 0 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                        <XAxis dataKey="sample" tick={{ fontSize: 10 }} />
                        <YAxis tick={{ fontSize: 10 }} />
                        <Tooltip />
                        <Legend wrapperStyle={{ fontSize: 10 }} />
                        <Bar dataKey="FI" name="Flakiness %" fill="#2563eb" />
                        <Bar dataKey="EI" name="Elongation %" fill="#7c3aed" />
                        <Bar dataKey="ACV" name="ACV %" fill="#059669" />
                        <Bar dataKey="AIV" name="AIV %" fill="#d97706" />
                        <Bar dataKey="LA" name="LA Loss %" fill="#dc2626" />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              )}
            </div>
          )}
        </>
      )}

      <div className="text-[11px] text-slate-500 italic">{data.unavailableTestsNote}</div>
    </div>
  )
}
