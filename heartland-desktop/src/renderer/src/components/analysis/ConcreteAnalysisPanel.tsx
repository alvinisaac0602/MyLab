import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import {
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
  CementModuleReadiness,
  ComplianceStatus,
  ConcreteAnalysisData
} from '@shared/engineeringAnalysis'
import { Alert, StatusBadge } from '../ui'

type ConcreteSubTab = 'batches' | 'development' | 'specimens' | 'rebound'
type GroupKey = 'concreteGrade' | 'mixLabel' | 'castingDate' | 'ageDays' | 'locationName'

const PALETTE = ['#2563eb', '#059669', '#d97706', '#dc2626', '#7c3aed', '#0891b2']

function complianceTone(status: ComplianceStatus): 'green' | 'red' | 'amber' | 'slate' {
  if (status === 'PASS') return 'green'
  if (status === 'FAIL') return 'red'
  if (status === 'WARNING') return 'amber'
  return 'slate'
}

export function ConcreteAnalysisPanel({ data }: { data: ConcreteAnalysisData }) {
  const [subTab, setSubTab] = useState<ConcreteSubTab>('batches')
  const [groupBy, setGroupBy] = useState<GroupKey>('concreteGrade')
  const [lowStrengthOnly, setLowStrengthOnly] = useState(false)

  const dynamicGroups = useMemo(() => {
    const map = new Map<
      string,
      {
        label: string
        specimenCount: number
        strengths: number[]
        densities: number[]
        lowCount: number
      }
    >()

    for (const sp of data.specimens) {
      let keyVal = ''
      if (groupBy === 'concreteGrade') keyVal = sp.concreteGrade || 'Unspecified'
      else if (groupBy === 'mixLabel') keyVal = sp.mixLabel || 'Unspecified Mix'
      else if (groupBy === 'castingDate') keyVal = sp.castingDate || 'No Casting Date'
      else if (groupBy === 'ageDays') keyVal = sp.ageDays != null ? `${sp.ageDays} days` : 'Unknown Age'
      else keyVal = sp.locationName || 'Unassigned Location'

      let grp = map.get(keyVal)
      if (!grp) {
        grp = { label: keyVal, specimenCount: 0, strengths: [], densities: [], lowCount: 0 }
        map.set(keyVal, grp)
      }
      grp.specimenCount++
      grp.strengths.push(sp.compressiveStrengthMpa)
      if (sp.densityKgM3 != null) grp.densities.push(sp.densityKgM3)
      if (sp.isLowStrength) grp.lowCount++
    }

    return [...map.values()]
      .map((g) => ({
        label: g.label,
        specimenCount: g.specimenCount,
        avgStrength: Math.round((g.strengths.reduce((a, b) => a + b, 0) / g.strengths.length) * 100) / 100,
        minStrength: Math.round(Math.min(...g.strengths) * 100) / 100,
        maxStrength: Math.round(Math.max(...g.strengths) * 100) / 100,
        avgDensity: g.densities.length > 0 ? Math.round(g.densities.reduce((a, b) => a + b, 0) / g.densities.length) : null,
        lowCount: g.lowCount
      }))
      .sort((a, b) => a.label.localeCompare(b.label))
  }, [data.specimens, groupBy])

  const devChart = useMemo(() => {
    const agesSet = new Set<number>()
    for (const series of data.strengthDevelopment) {
      for (const pt of series.points) agesSet.add(pt.ageDays)
    }
    const sortedAges = [...agesSet].sort((a, b) => a - b)
    const rows = sortedAges.map((age) => {
      const rec: Record<string, number | string> = { ageDays: age }
      for (const s of data.strengthDevelopment) {
        const hit = s.points.find((p) => p.ageDays === age)
        if (hit) rec[s.concreteGrade] = hit.averageStrengthMpa
      }
      return rec
    })
    return {
      grades: data.strengthDevelopment.map((s) => s.concreteGrade),
      rows
    }
  }, [data.strengthDevelopment])

  const shownSpecimens = lowStrengthOnly ? data.lowStrengthSpecimens : data.specimens

  return (
    <div className="space-y-4 rounded-xl border border-slate-200 bg-slate-50/50 p-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="text-xs font-semibold text-slate-800">
          Module D — Concrete Strength &amp; Surface Hardness Analysis (v{data.engineVersion})
        </div>
        <div className="flex flex-wrap gap-1">
          {(
            [
              ['batches', `Grouped Overview & Batches (${data.batches.length})`],
              ['development', 'Age Strength Development'],
              ['specimens', `Specimens & Low-Strength (${data.specimens.length})`],
              ['rebound', `Rebound Hammer NDT (${data.reboundHammerSummaries.length})`]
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

      <Alert kind="warning">{data.structuralAdequacyDisclaimer}</Alert>

      {data.engineeringNotes.map((note, idx) => (
        <Alert key={idx} kind="info">
          {note}
        </Alert>
      ))}

      {/* 1. Grouped Overview & Batches */}
      {subTab === 'batches' && (
        <div className="space-y-4">
          {data.specimens.length > 0 && (
            <div className="rounded-lg border border-slate-200 bg-white p-3 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs font-semibold text-slate-800">Group Specimen Results By</div>
                <select
                  className="input w-48 py-1 text-xs"
                  value={groupBy}
                  onChange={(e) => setGroupBy(e.target.value as GroupKey)}
                >
                  <option value="concreteGrade">Concrete Grade</option>
                  <option value="mixLabel">Mix / Description</option>
                  <option value="castingDate">Casting Date</option>
                  <option value="ageDays">Curing Age (days)</option>
                  <option value="locationName">Project Location</option>
                </select>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-[11px] text-slate-600">
                      <th className="px-2.5 py-1.5">Group</th>
                      <th className="px-2.5 py-1.5">Cubes</th>
                      <th className="px-2.5 py-1.5">Mean Strength (MPa)</th>
                      <th className="px-2.5 py-1.5">Min – Max (MPa)</th>
                      <th className="px-2.5 py-1.5">Mean Density (kg/m³)</th>
                      <th className="px-2.5 py-1.5">Low-Strength / Flagged</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {dynamicGroups.map((g) => (
                      <tr key={g.label}>
                        <td className="px-2.5 py-1.5 font-semibold text-slate-900">{g.label}</td>
                        <td className="px-2.5 py-1.5 font-mono">{g.specimenCount}</td>
                        <td className="px-2.5 py-1.5 font-mono font-semibold text-brand-700">{g.avgStrength} MPa</td>
                        <td className="px-2.5 py-1.5 font-mono">
                          {g.minStrength} – {g.maxStrength}
                        </td>
                        <td className="px-2.5 py-1.5 font-mono">{g.avgDensity ?? '—'}</td>
                        <td className="px-2.5 py-1.5">
                          <StatusBadge tone={g.lowCount > 0 ? 'amber' : 'green'}>
                            {g.lowCount > 0 ? `${g.lowCount} flagged` : 'None flagged'}
                          </StatusBadge>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {data.batches.length === 0 ? (
            <div className="rounded-lg border border-dashed border-slate-200 bg-white p-4 text-xs text-slate-500">
              No Concrete Cube Crushing test batches recorded under the active filters.
            </div>
          ) : (
            <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-[11px] text-slate-600">
                    <th className="px-2.5 py-2">Batch Ref / Location</th>
                    <th className="px-2.5 py-2">Grade / Cast Date (Age)</th>
                    <th className="px-2.5 py-2">Cubes</th>
                    <th className="px-2.5 py-2">Mean / Min–Max (MPa)</th>
                    <th className="px-2.5 py-2">Spread / Std Dev</th>
                    <th className="px-2.5 py-2">Target (MPa)</th>
                    <th className="px-2.5 py-2">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.batches.map((b) => (
                    <tr key={b.testId}>
                      <td className="px-2.5 py-2">
                        <Link to={`/laboratory/${b.testId}`} className="font-mono font-semibold text-brand-700 hover:underline">
                          {b.testReference}
                        </Link>
                        <div className="text-[10px] text-slate-500">
                          {b.sampleReference || '—'} · {b.locationName || '—'}
                        </div>
                      </td>
                      <td className="px-2.5 py-2">
                        <div className="font-semibold text-slate-800">{b.concreteGrade}</div>
                        <div className="text-[10px] text-slate-500">
                          Cast {b.castingDate || '—'} · {b.ageDays != null ? `${b.ageDays}d` : '—'}
                        </div>
                      </td>
                      <td className="px-2.5 py-2 font-mono">{b.specimenCount}</td>
                      <td className="px-2.5 py-2 font-mono font-semibold">
                        {b.averageStrengthMpa ?? '—'} ({b.minStrengthMpa ?? '—'}–{b.maxStrengthMpa ?? '—'})
                      </td>
                      <td className="px-2.5 py-2 font-mono">
                        {b.spreadPct != null ? `${b.spreadPct}%` : '—'} / {b.stdDevMpa ?? '—'}
                        {b.highSpreadFlag && <div className="font-sans text-[10px] text-amber-700">Spread &gt; 15%</div>}
                      </td>
                      <td className="px-2.5 py-2 font-mono">
                        {b.targetStrengthMpa != null ? `${b.targetStrengthMpa} MPa` : 'Not configured'}
                        <div className="font-sans text-[10px] text-slate-400">{b.targetSource}</div>
                      </td>
                      <td className="px-2.5 py-2">
                        <StatusBadge tone={complianceTone(b.complianceStatus)}>{b.complianceStatus}</StatusBadge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* 2. Strength Development by Curing Age */}
      {subTab === 'development' && (
        <div className="space-y-4">
          {devChart.rows.length === 0 ? (
            <div className="rounded-lg border border-dashed border-slate-200 bg-white p-4 text-xs text-slate-500">
              No curing-age data available (ensure casting date and testing date are populated on cube batches).
            </div>
          ) : (
            <>
              <div className="rounded-lg border border-slate-200 bg-white p-3">
                <div className="mb-2 text-xs font-semibold text-slate-800">
                  Compressive Strength Development Across Curing Ages (MPa vs Days)
                </div>
                <div className="h-56 w-full">
                  <ResponsiveContainer>
                    <LineChart data={devChart.rows} margin={{ top: 10, right: 16, bottom: 16, left: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                      <XAxis dataKey="ageDays" type="number" domain={['auto', 'auto']} tick={{ fontSize: 10 }} />
                      <YAxis tick={{ fontSize: 10 }} />
                      <Tooltip />
                      <Legend wrapperStyle={{ fontSize: 10 }} />
                      {devChart.grades.map((grade, idx) => (
                        <Line
                          key={grade}
                          type="monotone"
                          dataKey={grade}
                          name={grade}
                          stroke={PALETTE[idx % PALETTE.length]}
                          strokeWidth={2}
                          dot={{ r: 3 }}
                          connectNulls
                        />
                      ))}
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              </div>

              <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-[11px] text-slate-600">
                      <th className="px-2.5 py-2">Grade</th>
                      <th className="px-2.5 py-2">Curing Age</th>
                      <th className="px-2.5 py-2">Specimens</th>
                      <th className="px-2.5 py-2">Mean Strength (MPa)</th>
                      <th className="px-2.5 py-2">Min – Max (MPa)</th>
                      <th className="px-2.5 py-2">Target (MPa)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {data.strengthDevelopment.flatMap((s) =>
                      s.points.map((pt) => (
                        <tr key={`${s.concreteGrade}-${pt.ageDays}`}>
                          <td className="px-2.5 py-2 font-semibold">{s.concreteGrade}</td>
                          <td className="px-2.5 py-2 font-mono">{pt.ageDays} days</td>
                          <td className="px-2.5 py-2 font-mono">{pt.specimenCount}</td>
                          <td className="px-2.5 py-2 font-mono font-semibold text-brand-700">{pt.averageStrengthMpa} MPa</td>
                          <td className="px-2.5 py-2 font-mono">
                            {pt.minStrengthMpa} – {pt.maxStrengthMpa}
                          </td>
                          <td className="px-2.5 py-2 font-mono">{pt.targetStrengthMpa ?? '—'}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      )}

      {/* 3. Individual Specimens & Low-Strength Flags */}
      {subTab === 'specimens' && (
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-700">
              <input
                type="checkbox"
                checked={lowStrengthOnly}
                onChange={(e) => setLowStrengthOnly(e.target.checked)}
              />
              Show flagged / low-strength specimens only ({data.lowStrengthSpecimens.length})
            </label>
            {data.densityStats.count > 0 && (
              <div className="text-[11px] text-slate-600">
                Cube density ({data.densityStats.count}): {data.densityStats.minKgM3}–{data.densityStats.maxKgM3} kg/m³ (mean{' '}
                {data.densityStats.avgKgM3} kg/m³)
              </div>
            )}
          </div>

          <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-[11px] text-slate-600">
                  <th className="px-2.5 py-2">Cube ID / Batch</th>
                  <th className="px-2.5 py-2">Grade / Age / Location</th>
                  <th className="px-2.5 py-2">Strength (MPa)</th>
                  <th className="px-2.5 py-2">Target (% Achieved)</th>
                  <th className="px-2.5 py-2">Density (kg/m³)</th>
                  <th className="px-2.5 py-2">Failure Mode</th>
                  <th className="px-2.5 py-2">Status &amp; Flags</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {shownSpecimens.map((sp, i) => (
                  <tr key={`${sp.testId}-${sp.cubeId}-${i}`} className={sp.isLowStrength ? 'bg-rose-50/40' : undefined}>
                    <td className="px-2.5 py-2">
                      <div className="font-mono font-semibold text-slate-900">{sp.cubeId}</div>
                      <Link to={`/laboratory/${sp.testId}`} className="font-mono text-[10px] text-brand-700 hover:underline">
                        {sp.testReference}
                      </Link>
                    </td>
                    <td className="px-2.5 py-2">
                      <div>
                        {sp.concreteGrade} · {sp.ageDays != null ? `${sp.ageDays}d` : '—'}
                      </div>
                      <div className="text-[10px] text-slate-400">{sp.locationName || '—'}</div>
                    </td>
                    <td className="px-2.5 py-2 font-mono font-bold text-slate-900">{sp.compressiveStrengthMpa}</td>
                    <td className="px-2.5 py-2 font-mono">
                      {sp.targetStrengthMpa != null ? `${sp.targetStrengthMpa} MPa (${sp.pctOfTarget}%)` : 'Not configured'}
                    </td>
                    <td className="px-2.5 py-2 font-mono">{sp.densityKgM3 ?? '—'}</td>
                    <td className="px-2.5 py-2">{sp.failureMode}</td>
                    <td className="px-2.5 py-2">
                      <StatusBadge tone={complianceTone(sp.complianceStatus)}>{sp.complianceStatus}</StatusBadge>
                      {sp.lowStrengthReasons.map((r, rIdx) => (
                        <div key={rIdx} className="mt-0.5 text-[10px] text-rose-700">
                          {r}
                        </div>
                      ))}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* 4. Rebound Hammer NDT */}
      {subTab === 'rebound' && (
        <div className="space-y-3">
          <Alert kind="info">
            Rebound Hammer readings measure surface hardness only (BS EN 12504-2 / ASTM C805) and are never automatically converted into structural compressive strength.
          </Alert>
          {data.reboundHammerSummaries.length === 0 ? (
            <div className="rounded-lg border border-dashed border-slate-200 bg-white p-4 text-xs text-slate-500">
              No Rebound Hammer field investigations recorded under active filters.
            </div>
          ) : (
            <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-[11px] text-slate-600">
                    <th className="px-2.5 py-2">Test Ref / Element</th>
                    <th className="px-2.5 py-2">Orientation / Serial</th>
                    <th className="px-2.5 py-2">Count (Outliers)</th>
                    <th className="px-2.5 py-2">Mean / Median / StdDev</th>
                    <th className="px-2.5 py-2">Corrected Rebound (R)</th>
                    <th className="px-2.5 py-2">Spec Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.reboundHammerSummaries.map((rh) => (
                    <tr key={rh.testId}>
                      <td className="px-2.5 py-2">
                        <Link to={`/field/${rh.testId}`} className="font-mono font-semibold text-brand-700 hover:underline">
                          {rh.testReference}
                        </Link>
                        <div className="text-[10px] text-slate-600">
                          {rh.concreteElementId} · {rh.locationName}
                        </div>
                      </td>
                      <td className="px-2.5 py-2">
                        <div>{rh.orientation}</div>
                        <div className="text-[10px] text-slate-400">
                          Hammer {rh.hammerSerialNo} · Cal {rh.calibrationDate || 'Not recorded'}
                        </div>
                      </td>
                      <td className="px-2.5 py-2 font-mono">
                        {rh.count} ({rh.outlierCount} outliers)
                      </td>
                      <td className="px-2.5 py-2 font-mono">
                        {rh.rawMean ?? '—'} / {rh.rawMedian ?? '—'} (σ {rh.stdDev ?? '—'})
                      </td>
                      <td className="px-2.5 py-2 font-mono font-bold text-slate-900">
                        {rh.correctedReboundNumber ?? '—'}
                      </td>
                      <td className="px-2.5 py-2">
                        <StatusBadge tone={complianceTone(rh.specComplianceStatus)}>{rh.specComplianceStatus}</StatusBadge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      <div className="text-[11px] text-slate-500 italic">{data.unavailableTestsNote}</div>
    </div>
  )
}

export function CementReadinessPanel({ data }: { data: CementModuleReadiness }) {
  return (
    <div className="space-y-3 rounded-xl border border-dashed border-slate-300 bg-slate-50/70 p-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="text-xs font-semibold text-slate-800">Module E — Cement Analysis Architecture Readiness</div>
        <StatusBadge tone="slate">{data.status}</StatusBadge>
      </div>
      <Alert kind="info">{data.architectureNote}</Alert>
      <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50 text-[11px] text-slate-600">
              <th className="px-2.5 py-1.5">Cement Property</th>
              <th className="px-2.5 py-1.5">Units</th>
              <th className="px-2.5 py-1.5">Reference Standards</th>
              <th className="px-2.5 py-1.5">Module Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {data.supportedParameters.map((p) => (
              <tr key={p.parameter}>
                <td className="px-2.5 py-1.5 font-medium text-slate-800">{p.parameter}</td>
                <td className="px-2.5 py-1.5 font-mono text-slate-600">{p.typicalUnits}</td>
                <td className="px-2.5 py-1.5 text-slate-500">{p.referenceStandards}</td>
                <td className="px-2.5 py-1.5">
                  <StatusBadge tone="slate">{p.moduleStatus}</StatusBadge>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}
