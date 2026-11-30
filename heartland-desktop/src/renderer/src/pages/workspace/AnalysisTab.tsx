import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Loader2, Plus, Trash2 } from 'lucide-react'
import type { ProjectAnalysisSummary, SpecificationLimitRecord } from '@shared/analysis'
import { SPEC_PARAMETER_CATALOG } from '@shared/analysis'
import { LAB_TEST_LABELS } from '@shared/lab'
import { FIELD_TEST_LABELS } from '@shared/field'
import { call } from '../../api'
import { useAuth } from '../../auth'
import { numOrNull, useAsync } from '../../hooks'
import { DataTable } from '../../components/DataTable'
import { Alert, Field, Modal, Spinner, StatusBadge, fmtDate, useToast } from '../../components/ui'

const ALL_TYPE_LABELS: Record<string, string> = { ...LAB_TEST_LABELS, ...FIELD_TEST_LABELS }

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
  defaultApprovedOnly = false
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
    <div className="space-y-6">
      <div className="card flex flex-wrap items-center justify-between gap-3 bg-slate-50/80 p-3.5 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <StatusBadge tone={approvedOnly ? 'green' : 'amber'}>
            {approvedOnly ? 'Approved Results Only' : 'All Calculated Results'}
          </StatusBadge>
          <span className="text-slate-600">
            Approved: <strong>{(data.summary.approvedLabCount ?? 0) + (data.summary.approvedFieldCount ?? 0)}</strong> (
            {data.summary.approvedLabCount ?? 0} lab, {data.summary.approvedFieldCount ?? 0} field) · Pending QA:{' '}
            <strong>{(data.summary.unapprovedLabCount ?? 0) + (data.summary.unapprovedFieldCount ?? 0)}</strong>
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

      <section className="space-y-2">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-500">
          Combined USCS soil classification (ASTM D2487)
        </h2>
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
      </section>

      <section className="space-y-2">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-500">
            Specification compliance checks
          </h2>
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
      </section>

      <section className="space-y-3">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-500">Engineering interpretations</h2>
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
      </section>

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
