import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Scatter,
  Tooltip,
  XAxis,
  YAxis
} from 'recharts'
import clsx from 'clsx'
import type { ComplianceStatus, SoilGeotechAnalysisData } from '@shared/engineeringAnalysis'
import { Alert, StatusBadge } from '../ui'

type SoilSubTab = 'classification' | 'properties' | 'compaction' | 'subgrade' | 'dcp' | 'foundation'

function statusTone(status: ComplianceStatus): 'green' | 'red' | 'amber' | 'slate' {
  if (status === 'PASS') return 'green'
  if (status === 'FAIL') return 'red'
  if (status === 'WARNING') return 'amber'
  return 'slate'
}

export function SoilAnalysisPanel({ data }: { data: SoilGeotechAnalysisData }) {
  const [subTab, setSubTab] = useState<SoilSubTab>('classification')
  const [selectedDcpIdx, setSelectedDcpIdx] = useState(0)

  const aLineCurve = useMemo(
    () => [
      { ll: 20, aLine: 0 },
      { ll: 30, aLine: 7.3 },
      { ll: 50, aLine: 21.9 },
      { ll: 70, aLine: 36.5 },
      { ll: 90, aLine: 51.1 },
      { ll: 100, aLine: 58.4 }
    ],
    []
  )

  const plasticityPoints = useMemo(
    () =>
      data.classifications
        .filter((c) => c.liquidLimitPct != null && c.plasticityIndexPct != null && c.nonPlastic === false)
        .map((c) => ({
          sampleReference: c.sampleReference,
          ll: c.liquidLimitPct!,
          pi: c.plasticityIndexPct!,
          uscs: c.uscs.symbol ?? '—'
        })),
    [data.classifications]
  )

  const psdChartRows = useMemo(() => {
    const withSieve = data.classifications.filter((c) => c.sieveCurve.length > 0).slice(0, 6)
    if (withSieve.length === 0) return { series: [] as string[], rows: [] as Record<string, number | string>[] }
    const sieveSet = new Set<number>()
    for (const s of withSieve) {
      for (const pt of s.sieveCurve) sieveSet.add(pt.sieveSizeMm)
    }
    const sortedSieves = [...sieveSet].sort((a, b) => a - b)
    const rows = sortedSieves.map((mm) => {
      const rec: Record<string, number | string> = { sieveMm: mm, label: `${mm} mm` }
      for (const s of withSieve) {
        const hit = s.sieveCurve.find((p) => Math.abs(p.sieveSizeMm - mm) <= 0.002)
        if (hit) rec[s.sampleReference] = hit.pctPassing
      }
      return rec
    })
    return { series: withSieve.map((s) => s.sampleReference), rows }
  }, [data.classifications])

  const activeDcp = data.dcpSubgradeProfiles[selectedDcpIdx] ?? data.dcpSubgradeProfiles[0] ?? null

  const subTabs: { id: SoilSubTab; label: string; count?: number }[] = [
    { id: 'classification', label: 'Classification (USCS & AASHTO)', count: data.classifications.length },
    { id: 'properties', label: 'Soil Properties & Phase', count: data.phaseProperties.length },
    { id: 'compaction', label: 'Compaction (Proctor & FDT)', count: data.proctorSummaries.length + data.fdtComparisons.length },
    { id: 'subgrade', label: 'Subgrade (CBR)', count: data.cbrSubgrade.length },
    { id: 'dcp', label: 'DCP Profiles & Layers', count: data.dcpSubgradeProfiles.length },
    {
      id: 'foundation',
      label: 'Foundation & Boreholes',
      count: data.foundation.boreholes.length + data.foundation.sptAssessments.length + data.foundation.ucsAssessments.length
    }
  ]

  const palette = ['#2563eb', '#059669', '#d97706', '#dc2626', '#7c3aed', '#0891b2']

  return (
    <div className="space-y-4 rounded-xl border border-slate-200 bg-slate-50/50 p-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="text-xs font-semibold text-slate-800">
          Module A — Geotechnical &amp; Soil Analysis Engine (v{data.engineVersion})
        </div>
        <div className="flex flex-wrap gap-1">
          {subTabs.map((st) => (
            <button
              key={st.id}
              type="button"
              onClick={() => setSubTab(st.id)}
              className={clsx(
                'inline-flex items-center gap-1 rounded-md border px-2.5 py-1 text-[11px] font-medium transition',
                subTab === st.id
                  ? 'border-brand-600 bg-brand-600 text-white'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
              )}
            >
              <span>{st.label}</span>
              {st.count !== undefined && (
                <span
                  className={clsx(
                    'rounded-full px-1.5 py-0.2 text-[10px]',
                    subTab === st.id ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-600'
                  )}
                >
                  {st.count}
                </span>
              )}
            </button>
          ))}
        </div>
      </div>

      {/* 1. Soil Classification (USCS & AASHTO) */}
      {subTab === 'classification' && (
        <div className="space-y-4">
          {data.classifications.length === 0 ? (
            <div className="rounded-lg border border-dashed border-slate-200 bg-white p-4 text-xs text-slate-500">
              No Sieve Analysis or Atterberg Limits records found for the active filter.
            </div>
          ) : (
            <>
              <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-[11px] text-slate-600">
                      <th className="px-2.5 py-2">Sample</th>
                      <th className="px-2.5 py-2">Location / Depth</th>
                      <th className="px-2.5 py-2">4.75 / 2.00 / 0.425 / 0.075 mm</th>
                      <th className="px-2.5 py-2">LL / PL / PI (LS)</th>
                      <th className="px-2.5 py-2">USCS (ASTM D2487)</th>
                      <th className="px-2.5 py-2">AASHTO M 145 (GI)</th>
                      <th className="px-2.5 py-2">Hydrometer</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {data.classifications.map((row) => (
                      <tr key={row.sampleId}>
                        <td className="px-2.5 py-2 font-mono font-semibold text-brand-700">{row.sampleReference}</td>
                        <td className="px-2.5 py-2 text-slate-600">
                          <div>{row.locationName || '—'}</div>
                          <div className="text-[10px] text-slate-400">
                            {row.boreholeReference ? `${row.boreholeReference} · ` : ''}
                            {row.depthFromM != null ? `${row.depthFromM}–${row.depthToM ?? row.depthFromM} m` : ''}
                          </div>
                        </td>
                        <td className="px-2.5 py-2 font-mono text-[11px]">
                          {[row.pctPassing475, row.pctPassing2000, row.pctPassing0425, row.pctPassing075]
                            .map((v) => (v != null ? `${v}%` : '—'))
                            .join(' / ')}
                        </td>
                        <td className="px-2.5 py-2 font-mono text-[11px]">
                          {row.nonPlastic
                            ? 'Non-Plastic'
                            : `${row.liquidLimitPct ?? '—'} / ${row.plasticLimitPct ?? '—'} / ${row.plasticityIndexPct ?? '—'}`}
                          {row.linearShrinkagePct != null ? ` (LS ${row.linearShrinkagePct}%)` : ''}
                        </td>
                        <td className="px-2.5 py-2">
                          <StatusBadge tone={row.uscs.status === 'CLASSIFIED' ? 'blue' : 'amber'}>
                            {row.uscs.symbol ?? 'INCOMPLETE'}
                          </StatusBadge>
                          <div className="mt-0.5 text-[10px] text-slate-500">{row.uscs.groupName}</div>
                        </td>
                        <td className="px-2.5 py-2">
                          <StatusBadge tone={row.aashto.status === 'CLASSIFIED' ? 'purple' : 'amber'}>
                            {row.aashto.fullSymbol ?? 'INCOMPLETE'}
                          </StatusBadge>
                          <div className="mt-0.5 text-[10px] text-slate-500">{row.aashto.subgradeRating}</div>
                        </td>
                        <td className="px-2.5 py-2 text-[10px] text-slate-500">{row.hydrometerNote}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                {plasticityPoints.length > 0 && (
                  <div className="rounded-lg border border-slate-200 bg-white p-3">
                    <div className="mb-2 text-xs font-semibold text-slate-800">
                      Casagrande Plasticity Chart (A-Line: PI = 0.73(LL − 20))
                    </div>
                    <div className="h-56 w-full">
                      <ResponsiveContainer>
                        <ComposedChart margin={{ top: 10, right: 16, bottom: 16, left: 0 }}>
                          <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                          <XAxis
                            dataKey="ll"
                            type="number"
                            domain={[0, 100]}
                            tick={{ fontSize: 10 }}
                            label={{ value: 'Liquid Limit LL (%)', position: 'insideBottom', offset: -8, fontSize: 10 }}
                          />
                          <YAxis
                            type="number"
                            domain={[0, 70]}
                            tick={{ fontSize: 10 }}
                            label={{ value: 'PI (%)', angle: -90, position: 'insideLeft', fontSize: 10 }}
                          />
                          <Tooltip />
                          <ReferenceLine x={50} stroke="#94a3b8" strokeDasharray="4 4" />
                          <Line
                            data={aLineCurve}
                            dataKey="aLine"
                            name="A-Line"
                            stroke="#64748b"
                            dot={false}
                            strokeWidth={1.5}
                          />
                          <Scatter data={plasticityPoints} dataKey="pi" name="Samples" fill="#2563eb" />
                        </ComposedChart>
                      </ResponsiveContainer>
                    </div>
                  </div>
                )}

                {psdChartRows.rows.length > 0 && (
                  <div className="rounded-lg border border-slate-200 bg-white p-3">
                    <div className="mb-2 text-xs font-semibold text-slate-800">Particle-Size Distribution Curves</div>
                    <div className="h-56 w-full">
                      <ResponsiveContainer>
                        <LineChart data={psdChartRows.rows} margin={{ top: 10, right: 16, bottom: 16, left: 0 }}>
                          <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                          <XAxis dataKey="sieveMm" scale="log" domain={['auto', 'auto']} type="number" tick={{ fontSize: 10 }} />
                          <YAxis domain={[0, 100]} tick={{ fontSize: 10 }} />
                          <Tooltip />
                          <Legend wrapperStyle={{ fontSize: 10 }} />
                          {psdChartRows.series.map((sName, idx) => (
                            <Line
                              key={sName}
                              type="monotone"
                              dataKey={sName}
                              stroke={palette[idx % palette.length]}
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
            </>
          )}
        </div>
      )}

      {/* 2. Soil Properties & Phase Relations */}
      {subTab === 'properties' && (
        <div className="space-y-3">
          {data.phaseProperties.length === 0 ? (
            <div className="rounded-lg border border-dashed border-slate-200 bg-white p-4 text-xs text-slate-500">
              No Moisture Content, Specific Gravity, or intact/in-situ density records available.
            </div>
          ) : (
            <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-[11px] text-slate-600">
                    <th className="px-2.5 py-2">Sample</th>
                    <th className="px-2.5 py-2">Moisture w (%)</th>
                    <th className="px-2.5 py-2">Bulk / Dry Density (Mg/m³)</th>
                    <th className="px-2.5 py-2">Specific Gravity (Gs)</th>
                    <th className="px-2.5 py-2">Void Ratio (e)</th>
                    <th className="px-2.5 py-2">Porosity (n %)</th>
                    <th className="px-2.5 py-2">Saturation (Sr %)</th>
                    <th className="px-2.5 py-2">Status &amp; Notes</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.phaseProperties.map((p) => (
                    <tr key={p.sampleId}>
                      <td className="px-2.5 py-2">
                        <div className="font-mono font-semibold text-brand-700">{p.sampleReference}</div>
                        <div className="text-[10px] text-slate-400">{p.locationName || '—'}</div>
                      </td>
                      <td className="px-2.5 py-2 font-mono">
                        {p.naturalMoisturePct ?? '—'}
                        {p.moistureSourceRef && <div className="text-[10px] text-slate-400">{p.moistureSourceRef}</div>}
                      </td>
                      <td className="px-2.5 py-2 font-mono">
                        {p.bulkDensityMgM3 ?? '—'} / {p.dryDensityMgM3 ?? '—'}
                        {p.densityBasis && <div className="font-sans text-[10px] text-slate-400">{p.densityBasis}</div>}
                      </td>
                      <td className="px-2.5 py-2 font-mono">
                        {p.specificGravityGs ?? '—'}
                        {p.gsSourceRef && <div className="text-[10px] text-slate-400">{p.gsSourceRef}</div>}
                      </td>
                      <td className="px-2.5 py-2 font-mono font-semibold">{p.voidRatio ?? '—'}</td>
                      <td className="px-2.5 py-2 font-mono">{p.porosityPct ?? '—'}</td>
                      <td className="px-2.5 py-2 font-mono">{p.degreeOfSaturationPct ?? '—'}</td>
                      <td className="px-2.5 py-2">
                        <StatusBadge
                          tone={p.status === 'COMPLETE' ? 'green' : p.status === 'INCONSISTENT' ? 'red' : 'slate'}
                        >
                          {p.status}
                        </StatusBadge>
                        {p.missingInputs.length > 0 && (
                          <div className="mt-1 text-[10px] text-slate-500">Missing: {p.missingInputs.join('; ')}</div>
                        )}
                        {p.warnings.map((w, i) => (
                          <div key={i} className="mt-1 text-[10px] font-medium text-rose-600">
                            {w}
                          </div>
                        ))}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* 3. Compaction (Proctor & FDT) */}
      {subTab === 'compaction' && (
        <div className="space-y-4">
          {data.proctorSummaries.length > 0 && (
            <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
              {data.proctorSummaries.map((pr) => (
                <div key={pr.testId} className="rounded-lg border border-slate-200 bg-white p-3 space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <div>
                      <Link to={`/laboratory/${pr.testId}`} className="font-mono font-semibold text-brand-700 hover:underline">
                        {pr.testReference}
                      </Link>{' '}
                      · {pr.effort} Proctor ({pr.standardCode})
                    </div>
                    <StatusBadge tone="blue">
                      MDD {pr.mddMgM3 ?? '—'} Mg/m³ · OMC {pr.omcPct ?? '—'}%
                    </StatusBadge>
                  </div>
                  {pr.fittedCurve.length > 0 && (
                    <div className="h-44 w-full">
                      <ResponsiveContainer>
                        <ComposedChart data={pr.fittedCurve} margin={{ top: 8, right: 12, bottom: 12, left: 0 }}>
                          <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                          <XAxis dataKey="moisturePct" type="number" domain={['auto', 'auto']} tick={{ fontSize: 10 }} />
                          <YAxis type="number" domain={['auto', 'auto']} tick={{ fontSize: 10 }} />
                          <Tooltip />
                          <Line dataKey="fittedDryDensityMgM3" name="Dry Density" stroke="#2563eb" dot={false} strokeWidth={2} />
                          <Line dataKey="zavDryDensityMgM3" name="ZAV" stroke="#94a3b8" strokeDasharray="4 4" dot={false} />
                        </ComposedChart>
                      </ResponsiveContainer>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}

          {data.fdtComparisons.length === 0 ? (
            <div className="rounded-lg border border-dashed border-slate-200 bg-white p-4 text-xs text-slate-500">
              No Field Density Test (FDT) points recorded under the current filter.
            </div>
          ) : (
            <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-[11px] text-slate-600">
                    <th className="px-2.5 py-2">FDT Ref / Point</th>
                    <th className="px-2.5 py-2">Location / Layer</th>
                    <th className="px-2.5 py-2">Field Dry Density / w%</th>
                    <th className="px-2.5 py-2">Reference MDD / Source</th>
                    <th className="px-2.5 py-2">% Compaction</th>
                    <th className="px-2.5 py-2">Min Spec</th>
                    <th className="px-2.5 py-2">Compliance</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.fdtComparisons.map((f, idx) => (
                    <tr key={`${f.testId}-${f.pointId}-${idx}`}>
                      <td className="px-2.5 py-2 font-mono">
                        <Link to={`/field/${f.testId}`} className="font-semibold text-brand-700 hover:underline">
                          {f.testReference}
                        </Link>
                        <div className="text-[10px] text-slate-500">{f.pointId}</div>
                      </td>
                      <td className="px-2.5 py-2">
                        <div>{f.locationName}</div>
                        <div className="text-[10px] text-slate-400">{f.structureLayer}</div>
                      </td>
                      <td className="px-2.5 py-2 font-mono">
                        {f.dryDensityMgM3 ?? '—'} Mg/m³ · {f.moistureContentPct ?? '—'}%
                        {f.moistureDeviationFromOmcPct != null && (
                          <div className="text-[10px] text-slate-400">
                            {f.moistureDeviationFromOmcPct >= 0 ? '+' : ''}
                            {f.moistureDeviationFromOmcPct}% vs OMC
                          </div>
                        )}
                      </td>
                      <td className="px-2.5 py-2 font-mono">
                        {f.referenceMddMgM3 ?? '—'} Mg/m³
                        <div className="font-sans text-[10px] text-slate-400">
                          {f.referenceMddSource}
                          {f.referenceProctorRef ? ` (${f.referenceProctorRef})` : ''}
                        </div>
                      </td>
                      <td className="px-2.5 py-2 font-mono font-bold text-slate-900">
                        {f.compactionPct != null ? `${f.compactionPct}%` : '—'}
                      </td>
                      <td className="px-2.5 py-2 text-[11px]">
                        {f.specMinCompactionPct != null ? `>= ${f.specMinCompactionPct}%` : 'Not configured'}
                        <div className="text-[10px] text-slate-400">{f.specSource}</div>
                      </td>
                      <td className="px-2.5 py-2">
                        <StatusBadge tone={statusTone(f.complianceStatus)}>{f.complianceStatus}</StatusBadge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* 4. Subgrade Analysis (CBR) */}
      {subTab === 'subgrade' && (
        <div className="space-y-3">
          {data.cbrSubgrade.length === 0 ? (
            <div className="rounded-lg border border-dashed border-slate-200 bg-white p-4 text-xs text-slate-500">
              No CBR tests recorded under the current filter.
            </div>
          ) : (
            <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-[11px] text-slate-600">
                    <th className="px-2.5 py-2">CBR Ref / Sample</th>
                    <th className="px-2.5 py-2">Condition</th>
                    <th className="px-2.5 py-2">CBR @ 2.5 / 5.0 mm</th>
                    <th className="px-2.5 py-2">Reported CBR &amp; Swell</th>
                    <th className="px-2.5 py-2">Compaction Targets (% MDD)</th>
                    <th className="px-2.5 py-2">ORN 31 Class (Info)</th>
                    <th className="px-2.5 py-2">Project Spec</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.cbrSubgrade.map((c) => (
                    <tr key={c.testId}>
                      <td className="px-2.5 py-2">
                        <Link to={`/laboratory/${c.testId}`} className="font-mono font-semibold text-brand-700 hover:underline">
                          {c.testReference}
                        </Link>
                        <div className="text-[10px] text-slate-500">
                          {c.sampleReference || '—'} · {c.locationName || '—'}
                        </div>
                      </td>
                      <td className="px-2.5 py-2">
                        <StatusBadge tone={c.soaked ? 'blue' : 'amber'}>
                          {c.soaked ? `Soaked${c.soakingHours ? ` (${c.soakingHours}h)` : ''}` : 'Unsoaked'}
                        </StatusBadge>
                        <div className="mt-0.5 text-[10px] text-slate-400">{c.mode}</div>
                      </td>
                      <td className="px-2.5 py-2 font-mono">
                        {c.cbr25Pct ?? '—'}% / {c.cbr50Pct ?? '—'}%
                      </td>
                      <td className="px-2.5 py-2 font-mono font-semibold">
                        {c.reportedCbrPct != null ? `${c.reportedCbrPct}%` : '—'}
                        {c.maxSwellPct != null && (
                          <div className="text-[10px] font-normal text-slate-500">Max swell: {c.maxSwellPct}%</div>
                        )}
                      </td>
                      <td className="px-2.5 py-2 font-mono text-[11px]">
                        {c.targets.length > 0
                          ? c.targets
                              .map((tg) => `${tg.pctMdd}%: ${tg.cbrPct ?? '—'}%${tg.extrapolated ? '*' : ''}`)
                              .join(' · ')
                          : 'Single point'}
                      </td>
                      <td className="px-2.5 py-2">
                        {c.informationalSubgradeClass ? (
                          <StatusBadge tone="purple">{c.informationalSubgradeClass}</StatusBadge>
                        ) : (
                          <span className="text-[11px] text-slate-400">—</span>
                        )}
                        <div className="mt-0.5 text-[10px] text-slate-500">{c.informationalSubgradeNote}</div>
                      </td>
                      <td className="px-2.5 py-2">
                        <StatusBadge tone={statusTone(c.specComplianceStatus)}>{c.specComplianceStatus}</StatusBadge>
                        <div className="mt-0.5 text-[10px] text-slate-400">{c.specLimitText}</div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* 5. DCP Profiles & Layering */}
      {subTab === 'dcp' && (
        <div className="space-y-4">
          <Alert kind="info">{data.separationNotice}</Alert>

          {data.dcpComparison.length === 0 ? (
            <div className="rounded-lg border border-dashed border-slate-200 bg-white p-4 text-xs text-slate-500">
              No DCP investigation points recorded under the current filter.
            </div>
          ) : (
            <>
              <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-[11px] text-slate-600">
                      <th className="px-2.5 py-2">Test / Point</th>
                      <th className="px-2.5 py-2">Location</th>
                      <th className="px-2.5 py-2">Depth / Blows</th>
                      <th className="px-2.5 py-2">Avg / Min–Max DPI (mm/blow)</th>
                      <th className="px-2.5 py-2">Correlated CBR Range (%)</th>
                      <th className="px-2.5 py-2">Weakest Zone</th>
                      <th className="px-2.5 py-2">Layers</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {data.dcpComparison.map((row, idx) => (
                      <tr
                        key={`${row.testId}-${row.testPoint}-${idx}`}
                        className={clsx('cursor-pointer', idx === selectedDcpIdx ? 'bg-brand-50/50' : 'hover:bg-slate-50')}
                        onClick={() => setSelectedDcpIdx(idx)}
                      >
                        <td className="px-2.5 py-2 font-mono">
                          <Link to={`/field/${row.testId}`} className="font-semibold text-brand-700 hover:underline">
                            {row.testReference}
                          </Link>
                          <div className="font-sans text-[10px] text-slate-600">{row.testPoint}</div>
                        </td>
                        <td className="px-2.5 py-2">{row.locationName}</td>
                        <td className="px-2.5 py-2 font-mono">
                          {row.finalDepthMm} mm · {row.totalBlows} blows
                        </td>
                        <td className="px-2.5 py-2 font-mono">
                          {row.averageDpiMmPerBlow ?? '—'} ({row.minDpiMmPerBlow ?? '—'}–{row.maxDpiMmPerBlow ?? '—'})
                        </td>
                        <td className="px-2.5 py-2 font-mono font-semibold text-emerald-700">
                          {row.minCorrelatedCbrPct ?? '—'}–{row.maxCorrelatedCbrPct ?? '—'}%
                        </td>
                        <td className="px-2.5 py-2 text-[11px] text-slate-600">{row.weakestZoneDepthMm ?? '—'}</td>
                        <td className="px-2.5 py-2 font-mono">{row.layerCount}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {activeDcp && (
                <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                  <div className="rounded-lg border border-slate-200 bg-white p-3">
                    <div className="mb-1 text-xs font-semibold text-slate-800">
                      DCP Penetration Index &amp; Correlated CBR vs Depth — {activeDcp.testPoint}
                    </div>
                    <div className="mb-2 text-[10px] text-slate-500">{activeDcp.correlationFormula}</div>
                    <div className="h-56 w-full">
                      <ResponsiveContainer>
                        <LineChart data={activeDcp.intervals} margin={{ top: 8, right: 16, bottom: 16, left: 0 }}>
                          <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                          <XAxis dataKey="depthMidMm" tick={{ fontSize: 10 }} />
                          <YAxis tick={{ fontSize: 10 }} />
                          <Tooltip />
                          <Legend wrapperStyle={{ fontSize: 10 }} />
                          <Line dataKey="dpiMmPerBlow" name="DPI (mm/blow)" stroke="#2563eb" strokeWidth={2} />
                          <Line dataKey="correlatedCbrPct" name="Correlated CBR (%)" stroke="#059669" strokeWidth={2} />
                        </LineChart>
                      </ResponsiveContainer>
                    </div>
                  </div>

                  <div className="rounded-lg border border-slate-200 bg-white p-3 space-y-2">
                    <div className="text-xs font-semibold text-slate-800">
                      Detected Soil Layers ({activeDcp.layers.length}) — {activeDcp.testPoint}
                    </div>
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="border-b border-slate-100 text-[11px] text-slate-500">
                          <th className="py-1.5 pr-2">Layer</th>
                          <th className="py-1.5 pr-2">Depth (mm)</th>
                          <th className="py-1.5 pr-2">Thickness</th>
                          <th className="py-1.5 pr-2">Weighted DPI</th>
                          <th className="py-1.5">Correlated CBR</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {activeDcp.layers.map((ly) => (
                          <tr key={ly.layerNo}>
                            <td className="py-1.5 pr-2 font-semibold">Layer {ly.layerNo}</td>
                            <td className="py-1.5 pr-2 font-mono">
                              {ly.fromDepthMm}–{ly.toDepthMm}
                            </td>
                            <td className="py-1.5 pr-2 font-mono">{ly.thicknessMm} mm</td>
                            <td className="py-1.5 pr-2 font-mono">{ly.weightedMeanDpiMmPerBlow} mm/blow</td>
                            <td className="py-1.5 font-mono font-semibold text-emerald-700">
                              {ly.correlatedCbrPct ?? '—'}%
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                    <ul className="list-disc pl-4 text-[10px] text-slate-500">
                      {activeDcp.assumptions.map((a, idx) => (
                        <li key={idx}>{a}</li>
                      ))}
                    </ul>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      )}

      {/* 6. Foundation & Ground Investigation */}
      {subTab === 'foundation' && (
        <div className="space-y-4">
          {data.foundation.engineeringNotes.map((note, idx) => (
            <Alert key={idx} kind="info">
              {note}
            </Alert>
          ))}

          {/* Boreholes & Groundwater */}
          <div className="rounded-lg border border-slate-200 bg-white p-3 space-y-2">
            <div className="text-xs font-bold text-slate-800">
              Boreholes, Test Pits &amp; Groundwater Observations ({data.foundation.boreholes.length})
            </div>
            {data.foundation.boreholes.length === 0 ? (
              <div className="text-xs text-slate-500">No boreholes registered under the active filters.</div>
            ) : (
              <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
                {data.foundation.boreholes.map((bh) => (
                  <div key={bh.boreholeId} className="rounded-lg border border-slate-200 p-2.5 text-xs space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="font-mono font-semibold text-brand-700">{bh.reference}</span>
                      <StatusBadge tone="slate">
                        {bh.locationName} · {bh.depthM} m deep
                      </StatusBadge>
                    </div>
                    <div className="text-[11px] text-slate-600">
                      Method: {bh.drillingMethod || '—'} · Ground Level: {bh.groundLevelM ?? '—'} m · Groundwater:{' '}
                      <strong>{bh.groundwaterDepthM != null ? `${bh.groundwaterDepthM} m` : 'Not encountered / not recorded'}</strong>
                    </div>
                    {bh.sampleLayers.length > 0 && (
                      <ul className="mt-1 space-y-0.5 border-t border-slate-100 pt-1 text-[11px]">
                        {bh.sampleLayers.map((sl) => (
                          <li key={sl.sampleReference}>
                            <span className="font-mono font-medium">{sl.sampleReference}</span> (
                            {sl.depthFromM ?? '?'}–{sl.depthToM ?? '?'} m)
                            {sl.uscsSymbol ? ` [${sl.uscsSymbol}]` : ''}: {sl.description || 'No description'}
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* SPT Bearing Capacity */}
          {data.foundation.sptAssessments.length > 0 && (
            <div className="rounded-lg border border-slate-200 bg-white p-3 space-y-2">
              <div className="text-xs font-bold text-slate-800">
                SPT Allowable Bearing Capacity (ASTM D1586 / Bowles 25 mm Settlement Basis)
              </div>
              {data.foundation.sptAssessments.map((spt) => (
                <div key={spt.testId} className="space-y-1.5">
                  <div className="text-xs">
                    <Link to={`/field/${spt.testId}`} className="font-mono font-semibold text-brand-700 hover:underline">
                      {spt.testReference}
                    </Link>{' '}
                    · {spt.locationName} ({spt.boreholeReference || 'No BH linked'})
                  </div>
                  <table className="w-full text-left text-[11px]">
                    <thead>
                      <tr className="border-b border-slate-100 text-slate-500">
                        <th className="py-1 pr-2">BH / Depth (m)</th>
                        <th className="py-1 pr-2">Measured N</th>
                        <th className="py-1 pr-2">N55 / N60</th>
                        <th className="py-1 pr-2">Consistency</th>
                        <th className="py-1 pr-2">Qall B=1m (kPa)</th>
                        <th className="py-1 pr-2">Qall B=2m (kPa)</th>
                        <th className="py-1">Range (B=1–7 m)</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {spt.rows.map((r, i) => (
                        <tr key={i}>
                          <td className="py-1 pr-2 font-mono">
                            {r.bhNo} ({r.depthFromM}–{r.depthToM} m)
                          </td>
                          <td className="py-1 pr-2 font-mono">{r.isRefusal ? `${r.measuredN} (Refusal)` : r.measuredN}</td>
                          <td className="py-1 pr-2 font-mono">
                            {r.n55 ?? '—'} / {r.n60 ?? '—'}
                          </td>
                          <td className="py-1 pr-2">{r.soilConsistency}</td>
                          <td className="py-1 pr-2 font-mono">{r.qallB1Kpa ?? '—'}</td>
                          <td className="py-1 pr-2 font-mono">{r.qallB2Kpa ?? '—'}</td>
                          <td className="py-1 font-mono font-semibold">
                            {r.qallMinKpa != null ? `${r.qallMinKpa}–${r.qallMaxKpa} kPa` : '—'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  <div className="text-[10px] text-slate-500">{spt.settlementBasisNote}</div>
                </div>
              ))}
            </div>
          )}

          {/* UCS Cohesive Strength */}
          {data.foundation.ucsAssessments.length > 0 && (
            <div className="rounded-lg border border-slate-200 bg-white p-3 space-y-2">
              <div className="text-xs font-bold text-slate-800">Unconfined Compressive Strength (UCS)</div>
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-100 text-[11px] text-slate-500">
                    <th className="py-1 pr-2">Test Ref</th>
                    <th className="py-1 pr-2">Sample / Location</th>
                    <th className="py-1 pr-2">qu (kPa)</th>
                    <th className="py-1 pr-2">Undrained cu (kPa)</th>
                    <th className="py-1 pr-2">Failure Strain (%)</th>
                    <th className="py-1">Consistency</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.foundation.ucsAssessments.map((u) => (
                    <tr key={u.testId}>
                      <td className="py-1 pr-2 font-mono">
                        <Link to={`/laboratory/${u.testId}`} className="font-semibold text-brand-700 hover:underline">
                          {u.testReference}
                        </Link>
                      </td>
                      <td className="py-1 pr-2">
                        {u.sampleReference || '—'} · {u.locationName || '—'}
                      </td>
                      <td className="py-1 pr-2 font-mono font-semibold">{u.peakStrengthKpa ?? '—'}</td>
                      <td className="py-1 pr-2 font-mono">{u.undrainedShearStrengthKpa ?? '—'}</td>
                      <td className="py-1 pr-2 font-mono">{u.strainAtFailurePct ?? '—'}</td>
                      <td className="py-1">{u.consistencyLabel ?? '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* Separate DCP Bearing Capacity Assessment */}
          {data.foundation.dcpBearingAssessments.length > 0 && (
            <div className="rounded-lg border border-amber-200 bg-amber-50/30 p-3 space-y-2">
              <div className="text-xs font-bold text-slate-900">
                Separate Assessment: DCP-Derived Bearing Capacity Estimates
              </div>
              {data.foundation.dcpBearingAssessments.map((db, idx) => (
                <div key={`${db.testId}-${db.testPoint}-${idx}`} className="rounded border border-amber-200 bg-white p-2.5 text-xs space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span>
                      <Link to={`/field/${db.testId}`} className="font-mono font-semibold text-brand-700 hover:underline">
                        {db.testReference}
                      </Link>{' '}
                      · {db.testPoint} ({db.locationName})
                    </span>
                    <StatusBadge tone="amber">
                      Allowable Bearing: {db.minAllowableKpa ?? '—'}–{db.maxAllowableKpa ?? '—'} kPa (FS = {db.factorOfSafety})
                    </StatusBadge>
                  </div>
                  <div className="text-[10px] text-amber-800">{db.separationDisclaimer}</div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
