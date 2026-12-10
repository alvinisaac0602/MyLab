import { useState } from 'react'
import { Link } from 'react-router-dom'
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis
} from 'recharts'
import { FilePlus2, Globe2 } from 'lucide-react'
import clsx from 'clsx'
import type { ProjectLocationComparisonRow, ProjectWideAssessmentData } from '@shared/engineeringAnalysis'
import { Alert, StatusBadge } from '../ui'

type AssessmentSubTab = 'locations' | 'materials' | 'unsuitable' | 'gaps' | 'observations'

export interface ProjectAssessmentDraftSeed {
  title: string
  observations: string
  findings: string
  unsuitableMaterialsNote: string
  limitations: string
}

function attentionTone(level: ProjectLocationComparisonRow['attentionLevel']): 'red' | 'amber' | 'green' | 'slate' {
  if (level === 'ATTENTION_REQUIRED') return 'red'
  if (level === 'REVIEW') return 'amber'
  if (level === 'SATISFACTORY') return 'green'
  return 'slate'
}

export function ProjectAssessmentPanel({
  data,
  canDraft = false,
  onDraftAssessmentFromFindings
}: {
  data: ProjectWideAssessmentData
  canDraft?: boolean
  onDraftAssessmentFromFindings?: (draft: ProjectAssessmentDraftSeed) => void
}) {
  const [subTab, setSubTab] = useState<AssessmentSubTab>('locations')

  const chartData = data.locationMatrix.map((l) => ({
    location: l.locationName,
    Pass: l.passCount,
    Fail: l.failCount,
    Warning: l.warningCount,
    Unconfigured: l.notConfiguredCount
  }))

  const handleSeedDraft = () => {
    if (!onDraftAssessmentFromFindings) return
    onDraftAssessmentFromFindings({
      title: 'Project-Wide Technical Engineering Assessment',
      observations: data.preliminaryObservations.map((o) => `• ${o}`).join('\n'),
      findings: data.propertyVariations
        .map(
          (v) =>
            `• ${v.parameterLabel}: ${v.minValue}–${v.maxValue} ${v.unit} (mean ${v.meanValue} ${v.unit}, spread ${v.spreadPct ?? 0}%)`
        )
        .join('\n'),
      unsuitableMaterialsNote:
        data.unsuitableMaterials.length > 0
          ? data.unsuitableMaterials.map((u) => `• [${u.locationName}] ${u.reason} Action: ${u.suggestedAction}`).join('\n')
          : 'No unsuitable material failures flagged under currently configured limits.',
      limitations:
        data.investigationGaps.length > 0
          ? data.investigationGaps.map((g) => `• ${g.message}`).join('\n')
          : data.nonCertificationDisclaimer
    })
  }

  return (
    <div className="card p-4 space-y-4 border-brand-200/80 bg-gradient-to-b from-white to-slate-50/40">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <Globe2 className="h-4 w-4 text-brand-600" />
            <h3 className="text-sm font-bold text-slate-900">
              Site-Wide &amp; Project-Wide Engineering Assessment (v{data.engineVersion})
            </h3>
            <StatusBadge tone={data.unsuitableMaterials.length > 0 ? 'amber' : 'blue'}>
              {data.locationMatrix.length} Locations · {data.unsuitableMaterials.length} Unsuitable Alerts ·{' '}
              {data.investigationGaps.length} Investigation Gaps
            </StatusBadge>
          </div>
          <p className="mt-0.5 text-xs text-slate-500">
            Cross-location and cross-material synthesis across all active tests, boreholes, and specification checks.
          </p>
        </div>

        {canDraft && onDraftAssessmentFromFindings && (
          <button type="button" className="btn-primary btn-sm" onClick={handleSeedDraft}>
            <FilePlus2 className="h-3.5 w-3.5" /> Seed Project-Wide Assessment Draft
          </button>
        )}
      </div>

      <Alert kind="warning">{data.nonCertificationDisclaimer}</Alert>

      <div className="flex flex-wrap gap-1">
        {(
          [
            ['locations', `Site Locations (${data.locationMatrix.length})`],
            ['materials', `Material Compliance & Variations (${data.propertyVariations.length})`],
            ['unsuitable', `Unsuitable Materials (${data.unsuitableMaterials.length})`],
            ['gaps', `Investigation Gaps (${data.investigationGaps.length})`],
            ['observations', `Preliminary Observations (${data.preliminaryObservations.length})`]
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

      {/* 1. Site Location Comparison Matrix */}
      {subTab === 'locations' && (
        <div className="space-y-4">
          {data.locationMatrix.length === 0 ? (
            <div className="rounded-lg border border-dashed border-slate-200 bg-white p-4 text-xs text-slate-500">
              No site locations, boreholes, or tests recorded in this project yet.
            </div>
          ) : (
            <>
              <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-[11px] text-slate-600">
                      <th className="px-2.5 py-2">Location</th>
                      <th className="px-2.5 py-2">BH / GW</th>
                      <th className="px-2.5 py-2">Samples / Tests</th>
                      <th className="px-2.5 py-2">Soil &amp; Field (USCS / CBR / FDT / DCP)</th>
                      <th className="px-2.5 py-2">Aggregates (FM / ACV)</th>
                      <th className="px-2.5 py-2">Concrete (MPa / Low)</th>
                      <th className="px-2.5 py-2">Compliance</th>
                      <th className="px-2.5 py-2">Attention</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {data.locationMatrix.map((loc) => (
                      <tr key={loc.locationName}>
                        <td className="px-2.5 py-2 font-semibold text-slate-900">{loc.locationName}</td>
                        <td className="px-2.5 py-2 font-mono text-[11px]">
                          {loc.boreholeCount} BH
                          {loc.shallowestGroundwaterM != null ? ` · GW ${loc.shallowestGroundwaterM}m` : ''}
                        </td>
                        <td className="px-2.5 py-2 font-mono text-[11px]">
                          {loc.sampleCount} / {loc.totalTests} ({loc.approvedTests} QA)
                        </td>
                        <td className="px-2.5 py-2 font-mono text-[11px]">
                          <div>
                            {loc.uscsSymbols.length > 0 ? loc.uscsSymbols.join(', ') : '—'} · CBR{' '}
                            {loc.cbrRangePct ?? '—'}
                          </div>
                          <div className="text-[10px] text-slate-500">
                            FDT {loc.fdtMeanCompactionPct != null ? `${loc.fdtMeanCompactionPct}%` : '—'} · DCP{' '}
                            {loc.dcpAvgDpiMmPerBlow != null ? `${loc.dcpAvgDpiMmPerBlow} mm/bl` : '—'}
                          </div>
                        </td>
                        <td className="px-2.5 py-2 font-mono text-[11px]">
                          FM {loc.faFmRange ?? '—'} · ACV {loc.caAcvRange ?? '—'}
                        </td>
                        <td className="px-2.5 py-2 font-mono text-[11px]">
                          {loc.concreteMeanMpa != null ? `${loc.concreteMeanMpa} MPa` : '—'}
                          {loc.concreteLowStrengthCount > 0 && (
                            <span className="ml-1 font-sans text-rose-600">({loc.concreteLowStrengthCount} low)</span>
                          )}
                        </td>
                        <td className="px-2.5 py-2 font-mono text-[11px]">
                          <span className="text-emerald-700">{loc.passCount}P</span> /{' '}
                          <span className={loc.failCount > 0 ? 'font-bold text-rose-600' : 'text-slate-600'}>
                            {loc.failCount}F
                          </span>{' '}
                          / <span className="text-slate-400">{loc.notConfiguredCount}U</span>
                        </td>
                        <td className="px-2.5 py-2">
                          <StatusBadge tone={attentionTone(loc.attentionLevel)}>{loc.attentionLevel}</StatusBadge>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {chartData.length > 0 && (
                <div className="rounded-lg border border-slate-200 bg-white p-3">
                  <div className="mb-2 text-xs font-semibold text-slate-800">
                    Specification Compliance Distribution Across Site Locations
                  </div>
                  <div className="h-52 w-full">
                    <ResponsiveContainer>
                      <BarChart data={chartData} margin={{ top: 8, right: 16, bottom: 8, left: 0 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                        <XAxis dataKey="location" tick={{ fontSize: 10 }} />
                        <YAxis allowDecimals={false} tick={{ fontSize: 10 }} />
                        <Tooltip />
                        <Legend wrapperStyle={{ fontSize: 10 }} />
                        <Bar dataKey="Pass" stackId="a" fill="#10b981" />
                        <Bar dataKey="Fail" stackId="a" fill="#ef4444" />
                        <Bar dataKey="Warning" stackId="a" fill="#f59e0b" />
                        <Bar dataKey="Unconfigured" stackId="a" fill="#94a3b8" />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      )}

      {/* 2. Material Compliance & Property Variations */}
      {subTab === 'materials' && (
        <div className="space-y-4">
          <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-[11px] text-slate-600">
                  <th className="px-2.5 py-2">Material Category</th>
                  <th className="px-2.5 py-2">Tests (QA Approved)</th>
                  <th className="px-2.5 py-2">Samples / Locations</th>
                  <th className="px-2.5 py-2">Pass / Fail / Unconf.</th>
                  <th className="px-2.5 py-2">Flags</th>
                  <th className="px-2.5 py-2">Assessment Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.materialOverview.map((m) => (
                  <tr key={m.category}>
                    <td className="px-2.5 py-2 font-semibold text-slate-900">{m.label}</td>
                    <td className="px-2.5 py-2 font-mono">
                      {m.testCount} ({m.approvedTestCount} QA)
                    </td>
                    <td className="px-2.5 py-2 font-mono">
                      {m.sampleCount} / {m.locationCount}
                    </td>
                    <td className="px-2.5 py-2 font-mono">
                      <span className="text-emerald-700">{m.passCount}P</span> ·{' '}
                      <span className={m.failCount > 0 ? 'font-bold text-rose-600' : 'text-slate-600'}>{m.failCount}F</span>{' '}
                      · <span className="text-slate-400">{m.notConfiguredCount}U</span>
                    </td>
                    <td className="px-2.5 py-2 font-mono">{m.flagCount}</td>
                    <td className="px-2.5 py-2">
                      <StatusBadge
                        tone={
                          m.latestAssessmentStatus === 'APPROVED'
                            ? 'green'
                            : m.latestAssessmentStatus === 'UNDER_REVIEW'
                              ? 'blue'
                              : m.latestAssessmentStatus === 'REVISION_REQUESTED'
                                ? 'amber'
                                : 'slate'
                        }
                      >
                        {m.latestAssessmentStatus}
                      </StatusBadge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="rounded-lg border border-slate-200 bg-white p-3 space-y-2">
            <div className="text-xs font-bold text-slate-800">
              Engineering Property Variations Across Locations / Samples
            </div>
            {data.propertyVariations.length === 0 ? (
              <div className="text-xs text-slate-500">
                At least 2 results for the same engineering property are required to quantify spatial variation.
              </div>
            ) : (
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-100 text-[11px] text-slate-500">
                    <th className="py-1.5 pr-2">Property</th>
                    <th className="py-1.5 pr-2">n</th>
                    <th className="py-1.5 pr-2">Min – Max (Mean)</th>
                    <th className="py-1.5 pr-2">Spread %</th>
                    <th className="py-1.5">Variation Note</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.propertyVariations.map((v) => (
                    <tr key={v.id}>
                      <td className="py-1.5 pr-2 font-semibold text-slate-800">{v.parameterLabel}</td>
                      <td className="py-1.5 pr-2 font-mono">{v.sampleCount}</td>
                      <td className="py-1.5 pr-2 font-mono">
                        {v.minValue}–{v.maxValue} {v.unit} ({v.meanValue})
                      </td>
                      <td className="py-1.5 pr-2">
                        <StatusBadge tone={v.highVariationFlag ? 'amber' : 'green'}>
                          {v.spreadPct != null ? `${v.spreadPct}%` : '—'}
                        </StatusBadge>
                      </td>
                      <td className="py-1.5 text-slate-600">{v.note}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      )}

      {/* 3. Unsuitable Materials */}
      {subTab === 'unsuitable' && (
        <div className="space-y-2">
          {data.unsuitableMaterials.length === 0 ? (
            <div className="rounded-lg border border-dashed border-slate-200 bg-white p-4 text-xs text-slate-500">
              No unsuitable-material alerts or specification failures identified under current filters and limits.
            </div>
          ) : (
            <div className="divide-y divide-slate-100 rounded-lg border border-slate-200 bg-white">
              {data.unsuitableMaterials.map((u) => (
                <div key={u.id} className="flex flex-wrap items-start justify-between gap-2 p-3 text-xs">
                  <div className="space-y-0.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <StatusBadge tone={u.severity === 'high' ? 'red' : 'amber'}>{u.severity.toUpperCase()}</StatusBadge>
                      <span className="font-semibold text-slate-900">{u.locationName}</span>
                      {u.sampleReference && <span className="font-mono text-slate-600">({u.sampleReference})</span>}
                      <span className="text-[11px] text-slate-400">{u.materialCategory}</span>
                    </div>
                    <div className="text-slate-800">{u.reason}</div>
                    <div className="text-[11px] text-slate-500">Recommended review: {u.suggestedAction}</div>
                  </div>
                  {u.sourceTestId && u.sourceTestCategory && (
                    <Link
                      to={u.sourceTestCategory === 'LAB' ? `/laboratory/${u.sourceTestId}` : `/field/${u.sourceTestId}`}
                      className="btn-secondary btn-sm font-mono"
                    >
                      {u.sourceTestRef}
                    </Link>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* 4. Investigation Gaps */}
      {subTab === 'gaps' && (
        <div className="space-y-2">
          {data.investigationGaps.length === 0 ? (
            <div className="rounded-lg border border-dashed border-slate-200 bg-white p-4 text-xs text-slate-500">
              No missing samples, missing companion tests, unapproved QA items, or unlogged boreholes detected.
            </div>
          ) : (
            <div className="divide-y divide-slate-100 rounded-lg border border-slate-200 bg-white">
              {data.investigationGaps.map((g) => (
                <div key={g.id} className="flex flex-wrap items-center justify-between gap-2 p-2.5 text-xs">
                  <div className="flex items-start gap-2">
                    <StatusBadge tone={g.severity === 'warning' ? 'amber' : 'slate'}>{g.category}</StatusBadge>
                    <span className="text-slate-700">{g.message}</span>
                  </div>
                  <span className="font-mono text-[11px] text-slate-500">{g.reference}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* 5. Preliminary Observations */}
      {subTab === 'observations' && (
        <div className="rounded-lg border border-slate-200 bg-white p-3 space-y-2">
          <div className="text-xs font-bold text-slate-800">
            Preliminary Deterministic Engineering Observations (For Engineer Review)
          </div>
          <ul className="list-disc space-y-1 pl-4 text-xs text-slate-700">
            {data.preliminaryObservations.map((obs, idx) => (
              <li key={idx}>{obs}</li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}
