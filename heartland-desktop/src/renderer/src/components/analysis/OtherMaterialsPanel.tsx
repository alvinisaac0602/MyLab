import { useState } from 'react'
import { Link } from 'react-router-dom'
import clsx from 'clsx'
import type {
  ComplianceStatus,
  ModuleReadinessDescriptor,
  OtherMaterialsReadinessData,
  RoadMaterialsAnalysisData
} from '@shared/engineeringAnalysis'
import { Alert, StatusBadge } from '../ui'

function complianceTone(status: ComplianceStatus): 'green' | 'red' | 'amber' | 'slate' {
  if (status === 'PASS') return 'green'
  if (status === 'FAIL') return 'red'
  if (status === 'WARNING') return 'amber'
  return 'slate'
}

export function RoadMaterialsAnalysisPanel({ data }: { data: RoadMaterialsAnalysisData }) {
  const [subTab, setSubTab] = useState<'materials' | 'alignment'>('materials')

  return (
    <div className="space-y-4 rounded-xl border border-slate-200 bg-slate-50/50 p-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="text-xs font-semibold text-slate-800">
          Road Base, Sub-base, Lateritic &amp; Earthworks Synthesis (v{data.engineVersion})
        </div>
        <div className="flex gap-1">
          {(
            [
              ['materials', `Material Samples Matrix (${data.samples.length})`],
              ['alignment', `Field Alignment (FDT & DCP) (${data.alignmentPoints.length})`]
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

      <Alert kind="info">{data.disclaimer}</Alert>
      {data.engineeringNotes.map((n, i) => (
        <Alert key={i} kind="warning">
          {n}
        </Alert>
      ))}

      {subTab === 'materials' && (
        <>
          {data.samples.length === 0 ? (
            <div className="rounded-lg border border-dashed border-slate-200 bg-white p-4 text-xs text-slate-500">
              No road base, sub-base, lateritic soil, or crushed stone aggregate test records match active filters.
            </div>
          ) : (
            <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-[11px] text-slate-600">
                    <th className="px-2.5 py-2">Sample / Layer Type</th>
                    <th className="px-2.5 py-2">USCS / AASHTO (GM / Fines)</th>
                    <th className="px-2.5 py-2">Plasticity (LL / PI / LS / SP)</th>
                    <th className="px-2.5 py-2">Proctor MDD / OMC</th>
                    <th className="px-2.5 py-2">CBR (Reported / 95% / 98% &amp; Swell)</th>
                    <th className="px-2.5 py-2">Stone Strength (ACV / TFV W:D / LA / FI)</th>
                    <th className="px-2.5 py-2">Compliance &amp; Notes</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.samples.map((s) => (
                    <tr key={s.sampleId}>
                      <td className="px-2.5 py-2">
                        <div className="font-mono font-semibold text-brand-700">{s.sampleReference}</div>
                        <div className="text-[10px] text-slate-500">
                          {s.locationName || '—'} · {s.depthRange}
                        </div>
                        <StatusBadge tone="slate">{s.materialNature.replace(/_/g, ' ')}</StatusBadge>
                      </td>
                      <td className="px-2.5 py-2 font-mono text-[11px]">
                        <div>
                          {s.uscsSymbol ?? '—'} / {s.aashtoSymbol ?? '—'}
                        </div>
                        <div className="text-[10px] text-slate-500">
                          GM {s.gradingModulus ?? '—'} · Fines {s.finesPct != null ? `${s.finesPct}%` : '—'}
                        </div>
                      </td>
                      <td className="px-2.5 py-2 font-mono text-[11px]">
                        <div>
                          LL {s.liquidLimitPct ?? '—'} · PI {s.plasticityIndexPct ?? '—'}
                        </div>
                        <div className="text-[10px] text-slate-500">
                          LS {s.linearShrinkagePct ?? '—'} · SP {s.shrinkageProduct ?? '—'}
                        </div>
                      </td>
                      <td className="px-2.5 py-2 font-mono">
                        {s.mddMgM3 != null ? `${s.mddMgM3} Mg/m³` : '—'}
                        <div className="text-[10px] text-slate-500">OMC {s.omcPct != null ? `${s.omcPct}%` : '—'}</div>
                      </td>
                      <td className="px-2.5 py-2 font-mono text-[11px]">
                        <div>
                          {s.cbrReportedPct != null ? `${s.cbrReportedPct}%` : '—'}
                          {s.cbrSoaked != null ? (s.cbrSoaked ? ' (Soaked)' : ' (Unsoaked)') : ''}
                        </div>
                        <div className="text-[10px] text-slate-500">
                          95%: {s.cbr95MddPct ?? '—'} · 98%: {s.cbr98MddPct ?? '—'} · Swell:{' '}
                          {s.maxSwellPct != null ? `${s.maxSwellPct}%` : '—'}
                        </div>
                      </td>
                      <td className="px-2.5 py-2 font-mono text-[11px]">
                        <div>
                          ACV {s.acvPct ?? '—'}% · AIV {s.aivPct ?? '—'}% · LA {s.laAbrasionLossPct ?? '—'}%
                        </div>
                        <div className="text-[10px] text-slate-500">
                          TFV W:D {s.tfvWetDryRatioPct ?? '—'}% · FI {s.flakinessIndexPct ?? '—'}%
                        </div>
                      </td>
                      <td className="px-2.5 py-2">
                        <StatusBadge tone={complianceTone(s.overallStatus)}>{s.overallStatus}</StatusBadge>
                        {s.observations.map((obs, idx) => (
                          <div key={idx} className="mt-0.5 text-[10px] text-amber-800">
                            {obs}
                          </div>
                        ))}
                        <div className="mt-1 flex flex-wrap gap-1">
                          {s.testRefs.map((tr) => (
                            <Link
                              key={tr.testId}
                              to={`/laboratory/${tr.testId}`}
                              className="rounded bg-slate-100 px-1 py-0.5 font-mono text-[9px] text-slate-600 hover:text-brand-700"
                            >
                              {tr.testReference}
                            </Link>
                          ))}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}

      {subTab === 'alignment' && (
        <>
          {data.alignmentPoints.length === 0 ? (
            <div className="rounded-lg border border-dashed border-slate-200 bg-white p-4 text-xs text-slate-500">
              No Field Density (FDT) or DCP records recorded along project alignment.
            </div>
          ) : (
            <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-[11px] text-slate-600">
                    <th className="px-2.5 py-2">Chainage / Location</th>
                    <th className="px-2.5 py-2">FDT Points</th>
                    <th className="px-2.5 py-2">Mean / Min Compaction (%)</th>
                    <th className="px-2.5 py-2">FDT Spec Failures</th>
                    <th className="px-2.5 py-2">DCP Points</th>
                    <th className="px-2.5 py-2">Mean DPI (mm/blow)</th>
                    <th className="px-2.5 py-2">Min Correlated CBR (%)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.alignmentPoints.map((a) => (
                    <tr key={a.locationName}>
                      <td className="px-2.5 py-2 font-semibold text-slate-900">{a.locationName}</td>
                      <td className="px-2.5 py-2 font-mono">{a.fdtPointCount}</td>
                      <td className="px-2.5 py-2 font-mono">
                        {a.meanCompactionPct != null ? `${a.meanCompactionPct}% / ${a.minCompactionPct}%` : '—'}
                      </td>
                      <td className="px-2.5 py-2">
                        <StatusBadge tone={a.fdtFailCount > 0 ? 'red' : a.fdtPointCount > 0 ? 'green' : 'slate'}>
                          {a.fdtFailCount} fails
                        </StatusBadge>
                      </td>
                      <td className="px-2.5 py-2 font-mono">{a.dcpPointCount}</td>
                      <td className="px-2.5 py-2 font-mono">{a.avgDpiMmPerBlow ?? '—'}</td>
                      <td className="px-2.5 py-2 font-mono">{a.minCorrelatedCbrPct != null ? `${a.minCorrelatedCbrPct}%` : '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </div>
  )
}

export function BituminousReadinessPanel({ data }: { data: ModuleReadinessDescriptor }) {
  return (
    <div className="space-y-3 rounded-xl border border-dashed border-slate-300 bg-slate-50/70 p-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="text-xs font-semibold text-slate-800">{data.moduleTitle}</div>
        <StatusBadge tone="slate">{data.status}</StatusBadge>
      </div>
      <Alert kind="info">{data.architectureNote}</Alert>
      <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50 text-[11px] text-slate-600">
              <th className="px-2.5 py-1.5">Bituminous / Asphalt Property</th>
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

export function OtherMaterialsReadinessPanel({ data }: { data: OtherMaterialsReadinessData }) {
  return (
    <div className="space-y-3 rounded-xl border border-dashed border-slate-300 bg-slate-50/70 p-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="text-xs font-semibold text-slate-800">Module G — Additional Construction Materials Coverage</div>
        <StatusBadge tone="slate">{data.status}</StatusBadge>
      </div>
      <Alert kind="info">{data.architectureNote}</Alert>

      <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50 text-[11px] text-slate-600">
              <th className="px-2.5 py-1.5">Material Family</th>
              <th className="px-2.5 py-1.5">Applicable Tests</th>
              <th className="px-2.5 py-1.5">Standards</th>
              <th className="px-2.5 py-1.5">Availability</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {data.categories.map((c) => (
              <tr key={c.name}>
                <td className="px-2.5 py-1.5 font-semibold text-slate-800">{c.name}</td>
                <td className="px-2.5 py-1.5 text-slate-600">{c.typicalTests}</td>
                <td className="px-2.5 py-1.5 font-mono text-[11px] text-slate-500">{c.applicableStandards}</td>
                <td className="px-2.5 py-1.5">
                  <StatusBadge tone={c.status === 'COVERED_BY_ROAD_AND_SOIL_MODULES' ? 'green' : 'slate'}>
                    {c.status}
                  </StatusBadge>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {data.tracedUnclassifiedSamples.length > 0 && (
        <div className="rounded-lg border border-slate-200 bg-white p-3 space-y-2">
          <div className="text-xs font-semibold text-slate-800">
            Project Samples Awaiting Dedicated Material Test Modules ({data.tracedUnclassifiedSamples.length})
          </div>
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-100 text-[11px] text-slate-500">
                <th className="py-1 pr-2">Sample Ref</th>
                <th className="py-1 pr-2">Sample Type</th>
                <th className="py-1 pr-2">Location / Depth</th>
                <th className="py-1">Description</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data.tracedUnclassifiedSamples.map((s) => (
                <tr key={s.sampleId}>
                  <td className="py-1 pr-2 font-mono font-semibold text-brand-700">{s.sampleReference}</td>
                  <td className="py-1 pr-2">
                    <StatusBadge tone="slate">{s.sampleType}</StatusBadge>
                  </td>
                  <td className="py-1 pr-2 text-slate-600">
                    {s.locationName || '—'} · {s.depthRange}
                  </td>
                  <td className="py-1 text-slate-600">{s.description}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
