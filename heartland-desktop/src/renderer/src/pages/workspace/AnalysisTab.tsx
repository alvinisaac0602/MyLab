import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Loader2, Plus, Trash2 } from 'lucide-react'
import type { DcpEngineeringProfile, ProjectAnalysisSummary, SpecificationLimitRecord } from '@shared/analysis'
import { SPEC_PARAMETER_CATALOG } from '@shared/analysis'
import { LAB_TEST_LABELS } from '@shared/lab'
import { FIELD_TEST_LABELS } from '@shared/field'
import { call } from '../../api'
import { useAuth } from '../../auth'
import { numOrNull, useAsync } from '../../hooks'
import { DataTable } from '../../components/DataTable'
import { Alert, Field, Modal, Spinner, StatusBadge, fmtDate, useToast } from '../../components/ui'

const ALL_TYPE_LABELS: Record<string, string> = { ...LAB_TEST_LABELS, ...FIELD_TEST_LABELS }

function DcpProfileChart({ profile }: { profile: DcpEngineeringProfile }) {
  const intervals = profile.intervals.filter(
    (interval) =>
      Number.isFinite(interval.depthMidMm) &&
      Number.isFinite(interval.dpiMmPerBlow) &&
      interval.depthMidMm >= 0 &&
      interval.dpiMmPerBlow >= 0
  )
  if (intervals.length === 0) {
    return <div className="rounded border border-dashed border-slate-200 p-4 text-xs text-slate-500">No complete DCP intervals to plot.</div>
  }

  const width = 300
  const height = 150
  const left = 38
  const right = 12
  const top = 10
  const bottom = 28
  const plotWidth = width - left - right
  const plotHeight = height - top - bottom
  const maxDepth = Math.max(...intervals.map((interval) => interval.depthMidMm), 1)
  const maxDpi = Math.max(...intervals.map((interval) => interval.dpiMmPerBlow), 1)
  const coordinates = intervals.map((interval) => ({
    x: left + (interval.dpiMmPerBlow / maxDpi) * plotWidth,
    y: top + (interval.depthMidMm / maxDepth) * plotHeight
  }))

  return (
    <svg
      className="h-40 w-full max-w-sm"
      viewBox={`0 0 ${width} ${height}`}
      role="img"
      aria-label={`DCP interval penetration profile for ${profile.testReference}, ${profile.testPoint}`}
    >
      <line x1={left} y1={top} x2={left} y2={top + plotHeight} stroke="#94a3b8" />
      <line x1={left} y1={top + plotHeight} x2={width - right} y2={top + plotHeight} stroke="#94a3b8" />
      <text x={left - 5} y={top + 4} textAnchor="end" className="fill-slate-500 text-[8px]">0</text>
      <text x={left - 5} y={top + plotHeight} textAnchor="end" className="fill-slate-500 text-[8px]">{maxDepth.toFixed(0)}</text>
      <text x={left} y={height - 5} className="fill-slate-500 text-[8px]">0</text>
      <text x={width - right} y={height - 5} textAnchor="end" className="fill-slate-500 text-[8px]">{maxDpi.toFixed(1)}</text>
      <polyline
        points={coordinates.map((point) => `${point.x},${point.y}`).join(' ')}
        fill="none"
        stroke="#2563eb"
        strokeWidth="2"
      />
      {coordinates.map((point, index) => (
        <circle key={index} cx={point.x} cy={point.y} r="2.5" fill="#1d4ed8" />
      ))}
      <text x={left + plotWidth / 2} y={height - 1} textAnchor="middle" className="fill-slate-600 text-[8px]">
        DPI (mm/blow)
      </text>
      <text
        x="9"
        y={top + plotHeight / 2}
        textAnchor="middle"
        transform={`rotate(-90 9 ${top + plotHeight / 2})`}
        className="fill-slate-600 text-[8px]"
      >
        Calculated depth (mm)
      </text>
    </svg>
  )
}

export function SpecLimitModal({
  projectId,
  onClose,
  onSaved
}: {
  projectId: number | null
  onClose: () => void
  onSaved: () => void
}) {
  const toast = useToast()
  const types = Object.keys(SPEC_PARAMETER_CATALOG)
  const [name, setName] = useState('')
  const [testTypeCode, setTestTypeCode] = useState(types[0])
  const params = SPEC_PARAMETER_CATALOG[testTypeCode] ?? []
  const [parameterKey, setParameterKey] = useState(params[0]?.key ?? '')
  const [minValue, setMinValue] = useState('')
  const [maxValue, setMaxValue] = useState('')
  const [units, setUnits] = useState(params[0]?.units ?? '')
  const [standardReference, setStandardReference] = useState('')
  const [notes, setNotes] = useState('')
  const [err, setErr] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const handleTypeChange = (code: string) => {
    setTestTypeCode(code)
    const p = SPEC_PARAMETER_CATALOG[code]?.[0]
    setParameterKey(p?.key ?? '')
    setUnits(p?.units ?? '')
  }

  const handleParamChange = (key: string) => {
    setParameterKey(key)
    const p = SPEC_PARAMETER_CATALOG[testTypeCode]?.find((x) => x.key === key)
    if (p) setUnits(p.units)
  }

  const submit = async () => {
    setBusy(true)
    setErr(null)
    try {
      await call('specs:create', {
        projectId,
        name: name.trim(),
        testTypeCode,
        parameterKey,
        minValue: numOrNull(minValue),
        maxValue: numOrNull(maxValue),
        units,
        standardReference,
        notes
      })
      toast('success', 'Specification limit added')
      onSaved()
    } catch (e) {
      setErr((e as Error).message)
      setBusy(false)
    }
  }

  return (
    <Modal
      title={projectId ? 'Add project specification limit' : 'Add global specification limit'}
      onClose={onClose}
      footer={
        <>
          <button className="btn-secondary" onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button className="btn-primary" onClick={submit} disabled={busy}>
            {busy && <Loader2 className="h-4 w-4 animate-spin" />} Save specification
          </button>
        </>
      }
    >
      <div className="space-y-3">
        <Field label="Specification name">
          <input className="input" value={name} onChange={(e) => setName(e.target.value)} autoFocus placeholder="e.g. Subbase Minimum Soaked CBR" />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Test type">
            <select className="input" value={testTypeCode} onChange={(e) => handleTypeChange(e.target.value)}>
              {types.map((t) => (
                <option key={t} value={t}>
                  {ALL_TYPE_LABELS[t] ?? t}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Result parameter">
            <select className="input" value={parameterKey} onChange={(e) => handleParamChange(e.target.value)}>
              {(SPEC_PARAMETER_CATALOG[testTypeCode] ?? []).map((p) => (
                <option key={p.key} value={p.key}>
                  {p.label}
                </option>
              ))}
            </select>
          </Field>
        </div>
        <div className="grid grid-cols-3 gap-3">
          <Field label="Min limit">
            <input className="input" type="number" step="any" value={minValue} onChange={(e) => setMinValue(e.target.value)} placeholder="Optional" />
          </Field>
          <Field label="Max limit">
            <input className="input" type="number" step="any" value={maxValue} onChange={(e) => setMaxValue(e.target.value)} placeholder="Optional" />
          </Field>
          <Field label="Units">
            <input className="input" value={units} onChange={(e) => setUnits(e.target.value)} />
          </Field>
        </div>
        <Field label="Standard / clause reference (optional)">
          <input className="input" value={standardReference} onChange={(e) => setStandardReference(e.target.value)} />
        </Field>
        <Field label="Notes (optional)">
          <textarea className="input" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} />
        </Field>
        {err && <Alert>{err}</Alert>}
      </div>
    </Modal>
  )
}

export function AnalysisTab({
  projectId,
  readOnly,
  defaultApprovedOnly = true
}: {
  projectId: number
  readOnly: boolean
  defaultApprovedOnly?: boolean
}) {
  const { can } = useAuth()
  const toast = useToast()
  const canEditSpecs = (can('results.review') || can('standards.manage')) && !readOnly
  const canInterpret = can('results.review') && !readOnly
  const [approvedOnly, setApprovedOnly] = useState(defaultApprovedOnly)

  const { data, error, reload } = useAsync(
    async () => {
      const [summary, specs] = await Promise.all([
        call<ProjectAnalysisSummary>('analysis:projectSummary', { projectId, approvedOnly }),
        call<SpecificationLimitRecord[]>('specs:list', { projectId })
      ])
      return { summary, specs }
    },
    [projectId, approvedOnly]
  )

  const [specModal, setSpecModal] = useState(false)
  const [interpSummary, setInterpSummary] = useState('')
  const [interpRec, setInterpRec] = useState('')
  const [busy, setBusy] = useState(false)

  if (error) return <Alert>{error}</Alert>
  if (!data) return <Spinner />

  const projectSpecs = data.specs.filter((s) => s.projectId === projectId)
  const approvedTotal = (data.summary.approvedLabCount ?? 0) + (data.summary.approvedFieldCount ?? 0)
  const pendingQaTotal = (data.summary.unapprovedLabCount ?? 0) + (data.summary.unapprovedFieldCount ?? 0)
  const specPassed = data.summary.specEvaluations.filter((e) => e.status === 'PASS').length
  const specFailed = data.summary.specEvaluations.filter((e) => e.status === 'FAIL').length
  const profileCount = data.summary.uscsClassifications.length + data.summary.dcpProfiles.length

  const recordInterpretation = async () => {
    setBusy(true)
    try {
      await call('analysis:saveInterpretation', {
        projectId,
        testCategory: 'PROJECT',
        summary: interpSummary.trim(),
        recommendation: interpRec.trim()
      })
      toast('success', 'Engineering interpretation recorded')
      setInterpSummary('')
      setInterpRec('')
      reload()
    } catch (e) {
      toast('error', (e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="space-y-5">
      {/* Top Progressive Summary */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="card p-3">
          <div className="text-xs text-slate-500">Approved Results</div>
          <div className="mt-1 text-xl font-bold text-slate-900">{approvedTotal}</div>
          <div className="text-[11px] text-slate-400">{pendingQaTotal} pending review</div>
        </div>
        <div className="card p-3">
          <div className="text-xs text-slate-500">Standards &amp; Specs</div>
          <div className="mt-1 flex items-center gap-2 text-sm font-bold">
            <span className="text-emerald-700">{specPassed} Passed</span>
            <span className="text-slate-300">·</span>
            <span className={specFailed > 0 ? 'text-rose-700' : 'text-slate-500'}>{specFailed} Failed</span>
          </div>
          <div className="text-[11px] text-slate-400">Acceptance criteria checks</div>
        </div>
        <div className="card p-3">
          <div className="text-xs text-slate-500">Calculated Profiles</div>
          <div className="mt-1 text-xl font-bold text-slate-900">{profileCount}</div>
          <div className="text-[11px] text-slate-400">USCS &amp; DCP correlations</div>
        </div>
        <div className="card p-3">
          <div className="text-xs text-slate-500">Interpretations</div>
          <div className="mt-1 text-xl font-bold text-slate-900">{data.summary.interpretations.length}</div>
          <div className="text-[11px] text-slate-400">Engineering recommendations</div>
        </div>
      </div>

      {specFailed > 0 && (
        <Alert kind="warning">
          <strong>{specFailed} specification compliance check{specFailed === 1 ? '' : 's'} failed acceptance limits.</strong>{' '}
          Review the Specification Compliance section below before approving or issuing final engineering conclusions.
        </Alert>
      )}

      <div className="card flex flex-wrap items-center justify-between gap-3 bg-slate-50/80 p-3.5 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <StatusBadge tone={approvedOnly ? 'green' : 'amber'}>
            {approvedOnly ? 'Approved Results Only' : 'All Calculated Results'}
          </StatusBadge>
          <span className="text-slate-600">
            Approved: <strong>{approvedTotal}</strong> ({data.summary.approvedLabCount ?? 0} lab, {data.summary.approvedFieldCount ?? 0} field)
          </span>
        </div>
        <label className="flex cursor-pointer items-center gap-2 font-medium text-slate-700">
          <input
            type="checkbox"
            checked={approvedOnly}
            onChange={(e) => setApprovedOnly(e.target.checked)}
          />
          Use QA-approved results only (recommended for final engineering interpretation)
        </label>
      </div>

      <details open className="card p-4">
        <summary className="cursor-pointer select-none text-sm font-semibold text-slate-900">
          1. Calculated Results &amp; Soil Classification — USCS (ASTM D2487) ({data.summary.uscsClassifications.length})
        </summary>
        <div className="mt-3">
        <DataTable
          rows={data.summary.uscsClassifications}
          rowKey={(r) => r.sampleId}
          emptyTitle="No sieve or Atterberg results yet"
          emptyHint="Run Sieve Analysis and Atterberg Limits on a project sample to derive its combined USCS classification."
          columns={[
            {
              key: 'sample',
              header: 'Sample',
              render: (r) => <span className="font-mono font-medium text-brand-700">{r.sampleReference}</span>
            },
            {
              key: 'tests',
              header: 'Source tests',
              render: (r) => (
                <div className="text-xs text-slate-600">
                  Sieve: {r.sieveTestRef ?? '—'} · Atterberg: {r.atterbergTestRef ?? '—'}
                </div>
              )
            },
            {
              key: 'fines',
              header: '% Passing 0.075 mm',
              render: (r) => (r.pctPassing075 != null ? `${r.pctPassing075.toFixed(1)}%` : '—')
            },
            {
              key: 'att',
              header: 'LL / PI',
              render: (r) =>
                r.nonPlastic ? 'NP' : r.liquidLimitPct != null ? `${r.liquidLimitPct}% / ${r.plasticityIndexPct}%` : '—'
            },
            {
              key: 'sym',
              header: 'USCS',
              render: (r) =>
                r.status === 'CLASSIFIED' ? (
                  <div>
                    <StatusBadge tone="blue">{r.symbol}</StatusBadge>
                    <span className="ml-2 text-xs text-slate-700">{r.groupName}</span>
                  </div>
                ) : (
                  <StatusBadge tone="amber">Incomplete</StatusBadge>
                )
            },
            { key: 'notes', header: 'Notes', render: (r) => <span className="text-xs text-slate-500">{r.notes}</span> }
          ]}
        />
        </div>
      </details>

      <details open={data.summary.dcpProfiles.length > 0} className="card p-4">
        <summary className="cursor-pointer select-none text-sm font-semibold text-slate-900">
          2. DCP Penetration Profiles &amp; Empirical CBR ({data.summary.dcpProfiles.length})
        </summary>
        <div className="mt-3 space-y-3">
          <p className="text-xs text-slate-500">
            Profiles and interval values are read from the current DCP calculation results; this view does not alter or
            recalculate the validated DCP method.
          </p>
        {data.summary.dcpProfiles.length === 0 ? (
          <div className="card p-4 text-sm text-slate-500">
            {approvedOnly
              ? 'No QA-approved DCP results are available for this project.'
              : 'No calculated DCP results are available for this project.'}
          </div>
        ) : (
          <div className="space-y-3">
            {data.summary.dcpProfiles.map((profile, profileIndex) => (
              <article className="card p-4" key={`${profile.testId}-${profile.pointId ?? profileIndex}`}>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <Link to={`/field/${profile.testId}`} className="font-mono font-semibold text-brand-700 hover:underline">
                      {profile.testReference}
                    </Link>
                    <div className="mt-1 text-sm font-medium text-slate-800">
                      {profile.testPoint} · {profile.locationName}
                      {profile.boreholeReference ? ` · ${profile.boreholeReference}` : ''}
                    </div>
                    {profile.soilProfileNotes && <p className="mt-1 text-xs text-slate-500">{profile.soilProfileNotes}</p>}
                  </div>
                  <StatusBadge tone={profile.status === 'APPROVED' || profile.status === 'RELEASED' ? 'green' : 'amber'}>
                    {profile.status}
                  </StatusBadge>
                </div>

                <div className="mt-3 grid gap-3 md:grid-cols-[minmax(0,1fr)_300px]">
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[560px] text-left text-xs">
                      <thead className="border-b border-slate-200 text-[10px] uppercase text-slate-500">
                        <tr>
                          <th className="py-2 pr-3">Depth interval (mm)</th>
                          <th className="py-2 pr-3">Interval blows</th>
                          <th className="py-2 pr-3">Penetration (mm)</th>
                          <th className="py-2 pr-3">DPI (mm/blow)</th>
                          <th className="py-2">Empirical CBR (%)</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 font-mono">
                        {profile.intervals.map((interval, intervalIndex) => (
                          <tr key={intervalIndex}>
                            <td className="py-1.5 pr-3">{interval.fromDepthMm.toFixed(0)}–{interval.toDepthMm.toFixed(0)}</td>
                            <td className="py-1.5 pr-3">{interval.deltaBlows}</td>
                            <td className="py-1.5 pr-3">{interval.deltaPenetrationMm.toFixed(1)}</td>
                            <td className="py-1.5 pr-3">{interval.dpiMmPerBlow.toFixed(2)}</td>
                            <td className="py-1.5">
                              {profile.includeEmpiricalCbrEstimate && interval.empiricalCbrEstimatePct != null
                                ? interval.empiricalCbrEstimatePct.toFixed(1)
                                : '—'}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                    <div className="mt-2 text-[11px] text-slate-500">
                      {profile.testDate ? `Test date: ${fmtDate(profile.testDate)} · ` : ''}
                      Start depth: {profile.testStartDepthM.toFixed(2)} m · Zero reading: {profile.zeroReadingMm.toFixed(1)} mm ·{' '}
                      {profile.totalBlows} cumulative blows · Final depth: {profile.finalDepthMm.toFixed(1)} mm
                    </div>
                    {profile.includeEmpiricalCbrEstimate && profile.correlationNote && (
                      <p className="mt-1 text-[11px] text-amber-700">{profile.correlationNote}</p>
                    )}
                    {!profile.includeEmpiricalCbrEstimate && (
                      <p className="mt-1 text-[11px] text-slate-500">No empirical DCP-to-CBR correlation was applied.</p>
                    )}
                  </div>
                  <DcpProfileChart profile={profile} />
                </div>
              </article>
            ))}
          </div>
        )}
        </div>
      </details>

      <details open className="card p-4">
        <summary className="cursor-pointer select-none text-sm font-semibold text-slate-900">
          3. Standards &amp; Acceptance Criteria Compliance ({data.summary.specEvaluations.length})
        </summary>
        <div className="mt-3 space-y-3">
          <div className="flex items-center justify-end">
            {canEditSpecs && (
              <button className="btn-secondary btn-sm" onClick={() => setSpecModal(true)}>
                <Plus className="h-3.5 w-3.5" /> Add project specification
              </button>
            )}
          </div>
        <DataTable
          rows={data.summary.specEvaluations}
          rowKey={(e) => `${e.specId}-${e.testCategory}-${e.testId}`}
          emptyTitle="No specification evaluations"
          emptyHint="Define project or global specification limits and calculate tests to compare results against limits."
          columns={[
            {
              key: 'spec',
              header: 'Specification',
              render: (e) => (
                <div>
                  <div className="font-medium text-slate-900">{e.specName}</div>
                  <div className="text-xs text-slate-500">
                    {e.scope === 'GLOBAL' ? 'Global' : 'Project'} · {e.parameterKey}
                  </div>
                </div>
              )
            },
            {
              key: 'test',
              header: 'Test',
              render: (e) => (
                <Link
                  to={e.testCategory === 'LAB' ? `/laboratory/${e.testId}` : `/field/${e.testId}`}
                  className="font-mono text-xs text-brand-700 hover:underline"
                >
                  {e.testReference}
                </Link>
              )
            },
            {
              key: 'limits',
              header: 'Accepted range',
              render: (e) => (
                <span className="font-mono text-xs">
                  {e.minValue ?? '−∞'} to {e.maxValue ?? '+∞'} {e.units}
                </span>
              )
            },
            {
              key: 'actual',
              header: 'Actual',
              render: (e) => (
                <span className="font-mono font-medium">
                  {e.actualValue != null ? `${e.actualValue} ${e.units}` : '—'}
                </span>
              )
            },
            {
              key: 'status',
              header: 'Status',
              render: (e) => (
                <StatusBadge tone={e.status === 'PASS' ? 'green' : e.status === 'FAIL' ? 'red' : 'slate'}>
                  {e.status}
                </StatusBadge>
              )
            }
          ]}
        />

        {projectSpecs.length > 0 && canEditSpecs && (
          <div className="card p-3">
            <div className="mb-2 text-xs font-semibold uppercase text-slate-500">Project-specific limits</div>
            <div className="flex flex-wrap gap-2">
              {projectSpecs.map((s) => (
                <span key={s.id} className="inline-flex items-center gap-2 rounded border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs">
                  <span>{s.name}</span>
                  <button
                    className="text-slate-400 hover:text-red-600"
                    title="Delete specification"
                    onClick={async () => {
                      await call('specs:delete', { id: s.id })
                      toast('success', 'Specification deleted')
                      reload()
                    }}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </span>
              ))}
            </div>
          </div>
        )}
        </div>
      </details>

      <details open className="card p-4">
        <summary className="cursor-pointer select-none text-sm font-semibold text-slate-900">
          4. Engineering Interpretations, Warnings &amp; Recommendations ({data.summary.interpretations.length})
        </summary>
        <div className="mt-3 space-y-3">
        {canInterpret && (
          <div className="card space-y-3 p-4">
            <Field label="Interpretation summary">
              <textarea
                className="input"
                rows={2}
                value={interpSummary}
                onChange={(e) => setInterpSummary(e.target.value)}
                placeholder="Engineering interpretation of site and laboratory findings…"
              />
            </Field>
            <Field label="Recommendation (optional)">
              <textarea
                className="input"
                rows={2}
                value={interpRec}
                onChange={(e) => setInterpRec(e.target.value)}
                placeholder="Recommended foundation, pavement or remedial action…"
              />
            </Field>
            <div className="flex justify-end">
              <button
                className="btn-primary btn-sm"
                disabled={busy || interpSummary.trim().length < 3}
                onClick={() => void recordInterpretation()}
              >
                Record interpretation
              </button>
            </div>
          </div>
        )}

        <div className="card divide-y divide-slate-100">
          {data.summary.interpretations.length === 0 ? (
            <div className="p-4 text-sm text-slate-500">No engineering interpretations recorded for this project yet.</div>
          ) : (
            data.summary.interpretations.map((i) => (
              <div key={i.id} className="p-4">
                <div className="text-sm text-slate-900">{i.summary}</div>
                {i.recommendation && <div className="mt-1 text-sm text-slate-600">Recommendation: {i.recommendation}</div>}
                <div className="mt-1 text-xs text-slate-400">
                  {i.interpretedByName ?? 'Unknown'} · {fmtDate(i.interpretedAt)}
                </div>
              </div>
            ))
          )}
        </div>
        </div>
      </details>

      {specModal && (
        <SpecLimitModal
          projectId={projectId}
          onClose={() => setSpecModal(false)}
          onSaved={() => {
            setSpecModal(false)
            reload()
          }}
        />
      )}
    </div>
  )
}
