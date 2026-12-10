import { useState } from 'react'
import { Copy, Loader2, Plus, Trash2 } from 'lucide-react'
import { SPEC_PARAMETER_CATALOG } from '@shared/analysis'
import { ANALYSIS_MATERIAL_CATALOG, type SpecificationSetRecord } from '@shared/engineeringAnalysis'
import { FIELD_TEST_LABELS } from '@shared/field'
import { LAB_TEST_LABELS } from '@shared/lab'
import { call } from '../../api'
import { useAuth } from '../../auth'
import { numOrNull, useAsync } from '../../hooks'
import { Alert, EmptyState, Field, Modal, Spinner, StatusBadge, useToast } from '../ui'

const ALL_TYPE_LABELS: Record<string, string> = { ...LAB_TEST_LABELS, ...FIELD_TEST_LABELS }
const SIEVE_TEST_TYPES = ['SIEVE_ANALYSIS', 'FA_SIEVE_ANALYSIS', 'CA_SIEVE_ANALYSIS'] as const

function SpecSetFormModal({
  projectId,
  initial,
  onClose,
  onSaved
}: {
  projectId: number | null
  initial?: SpecificationSetRecord
  onClose: () => void
  onSaved: () => void
}) {
  const toast = useToast()
  const [name, setName] = useState(initial?.name ?? '')
  const [materialCategory, setMaterialCategory] = useState(initial?.materialCategory ?? 'GENERAL')
  const [standardCode, setStandardCode] = useState(initial?.standardCode ?? '')
  const [editionYear, setEditionYear] = useState(initial?.editionYear ?? '')
  const [description, setDescription] = useState(initial?.description ?? '')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)

  const submit = async () => {
    setBusy(true)
    setErr(null)
    try {
      if (initial) {
        await call('analysis:specSets:update', {
          id: initial.id,
          name: name.trim(),
          materialCategory,
          standardCode: standardCode.trim(),
          editionYear: editionYear.trim(),
          description: description.trim(),
          isActive: initial.isActive
        })
        toast('success', 'Specification set updated')
      } else {
        await call('analysis:specSets:create', {
          projectId,
          name: name.trim(),
          materialCategory,
          standardCode: standardCode.trim(),
          editionYear: editionYear.trim(),
          description: description.trim()
        })
        toast('success', 'Specification set created')
      }
      onSaved()
    } catch (e) {
      setErr((e as Error).message)
      setBusy(false)
    }
  }

  return (
    <Modal
      title={initial ? 'Edit specification set' : projectId ? 'New project specification set' : 'New global specification set'}
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn-secondary" onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button type="button" className="btn-primary" onClick={submit} disabled={busy}>
            {busy && <Loader2 className="h-4 w-4 animate-spin" />} Save specification set
          </button>
        </>
      }
    >
      <div className="space-y-3">
        <Field label="Specification set name">
          <input
            className="input"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. G80 Crushed Stone Base / BS 882 Zone M Fine Aggregate"
            autoFocus
          />
        </Field>
        <div className="grid grid-cols-3 gap-3">
          <Field label="Material category">
            <select className="input" value={materialCategory} onChange={(e) => setMaterialCategory(e.target.value)}>
              <option value="GENERAL">General / Multi-Material</option>
              {ANALYSIS_MATERIAL_CATALOG.map((m) => (
                <option key={m.code} value={m.code}>
                  {m.label}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Standard code">
            <input
              className="input font-mono"
              value={standardCode}
              onChange={(e) => setStandardCode(e.target.value)}
              placeholder="e.g. BS 882"
            />
          </Field>
          <Field label="Edition / year">
            <input
              className="input"
              value={editionYear}
              onChange={(e) => setEditionYear(e.target.value)}
              placeholder="e.g. 1992"
            />
          </Field>
        </div>
        <Field label="Description / applicability notes">
          <textarea className="input" rows={2} value={description} onChange={(e) => setDescription(e.target.value)} />
        </Field>
        {err && <Alert>{err}</Alert>}
      </div>
    </Modal>
  )
}

function AddSetLimitModal({
  specSet,
  onClose,
  onSaved
}: {
  specSet: SpecificationSetRecord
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
  const [allowedValues, setAllowedValues] = useState<string[]>([])
  const [standardReference, setStandardReference] = useState(
    [specSet.standardCode, specSet.editionYear].filter(Boolean).join(':')
  )
  const [notes, setNotes] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)

  const currentParam = (SPEC_PARAMETER_CATALOG[testTypeCode] ?? []).find((p) => p.key === parameterKey)
  const isQualitative = currentParam?.valueType === 'QUALITATIVE'

  const onTypeChange = (code: string) => {
    setTestTypeCode(code)
    const first = SPEC_PARAMETER_CATALOG[code]?.[0]
    setParameterKey(first?.key ?? '')
    setUnits(first?.units ?? '')
    setAllowedValues(first?.valueType === 'QUALITATIVE' ? (first.allowedOptions?.slice(0, 1) ?? []) : [])
  }

  const onParamChange = (key: string) => {
    setParameterKey(key)
    const p = SPEC_PARAMETER_CATALOG[testTypeCode]?.find((x) => x.key === key)
    if (p) {
      setUnits(p.units)
      setAllowedValues(p.valueType === 'QUALITATIVE' ? (p.allowedOptions?.slice(0, 1) ?? []) : [])
    }
  }

  const toggleAllowed = (opt: string) => {
    setAllowedValues((prev) => (prev.includes(opt) ? prev.filter((x) => x !== opt) : [...prev, opt]))
  }

  const submit = async () => {
    setBusy(true)
    setErr(null)
    try {
      await call('specs:create', {
        projectId: specSet.projectId,
        specificationSetId: specSet.id,
        materialCategory: specSet.materialCategory,
        comparisonMode: isQualitative ? 'QUALITATIVE_ALLOWLIST' : 'RANGE',
        allowedValues: isQualitative ? allowedValues : [],
        name: name.trim(),
        testTypeCode,
        parameterKey,
        minValue: isQualitative ? null : numOrNull(minValue),
        maxValue: isQualitative ? null : numOrNull(maxValue),
        units,
        standardReference: standardReference.trim(),
        notes: notes.trim()
      })
      toast('success', 'Specification limit added to set')
      onSaved()
    } catch (e) {
      setErr((e as Error).message)
      setBusy(false)
    }
  }

  return (
    <Modal
      wide
      title={`Add parameter limit — ${specSet.name}`}
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn-secondary" onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button type="button" className="btn-primary" onClick={submit} disabled={busy}>
            {busy && <Loader2 className="h-4 w-4 animate-spin" />} Save limit
          </button>
        </>
      }
    >
      <div className="space-y-3">
        <Field label="Requirement name">
          <input
            className="input"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. Maximum ACV for surfacing aggregate"
            autoFocus
          />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Test type">
            <select className="input" value={testTypeCode} onChange={(e) => onTypeChange(e.target.value)}>
              {types.map((t) => (
                <option key={t} value={t}>
                  {ALL_TYPE_LABELS[t] ?? t}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Result parameter">
            <select className="input" value={parameterKey} onChange={(e) => onParamChange(e.target.value)}>
              {(SPEC_PARAMETER_CATALOG[testTypeCode] ?? []).map((p) => (
                <option key={p.key} value={p.key}>
                  {p.label}
                </option>
              ))}
            </select>
          </Field>
        </div>

        {isQualitative ? (
          <Field label="Accepted qualitative outcomes">
            <div className="flex flex-wrap gap-2 rounded-lg border border-slate-200 p-2.5">
              {(currentParam?.allowedOptions ?? []).map((opt) => (
                <label key={opt} className="inline-flex items-center gap-1.5 text-xs">
                  <input
                    type="checkbox"
                    checked={allowedValues.includes(opt)}
                    onChange={() => toggleAllowed(opt)}
                  />
                  <span className="font-mono">{opt}</span>
                </label>
              ))}
            </div>
          </Field>
        ) : (
          <div className="grid grid-cols-3 gap-3">
            <Field label="Minimum limit">
              <input
                className="input"
                type="number"
                step="any"
                value={minValue}
                onChange={(e) => setMinValue(e.target.value)}
                placeholder="Optional"
              />
            </Field>
            <Field label="Maximum limit">
              <input
                className="input"
                type="number"
                step="any"
                value={maxValue}
                onChange={(e) => setMaxValue(e.target.value)}
                placeholder="Optional"
              />
            </Field>
            <Field label="Units">
              <input className="input" value={units} onChange={(e) => setUnits(e.target.value)} />
            </Field>
          </div>
        )}

        <Field label="Standard / clause reference">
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

function AddGradingEnvelopeModal({
  specSet,
  onClose,
  onSaved
}: {
  specSet: SpecificationSetRecord
  onClose: () => void
  onSaved: () => void
}) {
  const toast = useToast()
  const [testTypeCode, setTestTypeCode] = useState<(typeof SIEVE_TEST_TYPES)[number]>('SIEVE_ANALYSIS')
  const [sieveSizeMm, setSieveSizeMm] = useState('')
  const [minPassingPct, setMinPassingPct] = useState('')
  const [maxPassingPct, setMaxPassingPct] = useState('')
  const [notes, setNotes] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)

  const submit = async () => {
    setBusy(true)
    setErr(null)
    try {
      const sieveNum = numOrNull(sieveSizeMm)
      if (sieveNum == null || sieveNum <= 0) throw new Error('Enter a valid positive sieve size (mm)')
      await call('analysis:gradingEnvelope:upsert', {
        specificationSetId: specSet.id,
        testTypeCode,
        sieveSizeMm: sieveNum,
        minPassingPct: numOrNull(minPassingPct),
        maxPassingPct: numOrNull(maxPassingPct),
        notes: notes.trim()
      })
      toast('success', 'Grading envelope point saved')
      onSaved()
    } catch (e) {
      setErr((e as Error).message)
      setBusy(false)
    }
  }

  return (
    <Modal
      title={`Add sieve grading envelope point — ${specSet.name}`}
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn-secondary" onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button type="button" className="btn-primary" onClick={submit} disabled={busy}>
            {busy && <Loader2 className="h-4 w-4 animate-spin" />} Save sieve bound
          </button>
        </>
      }
    >
      <div className="space-y-3">
        <Field label="Sieve test type">
          <select
            className="input"
            value={testTypeCode}
            onChange={(e) => setTestTypeCode(e.target.value as (typeof SIEVE_TEST_TYPES)[number])}
          >
            {SIEVE_TEST_TYPES.map((t) => (
              <option key={t} value={t}>
                {ALL_TYPE_LABELS[t] ?? t}
              </option>
            ))}
          </select>
        </Field>
        <div className="grid grid-cols-3 gap-3">
          <Field label="Sieve size (mm)">
            <input
              className="input"
              type="number"
              step="any"
              value={sieveSizeMm}
              onChange={(e) => setSieveSizeMm(e.target.value)}
              placeholder="e.g. 4.75"
              autoFocus
            />
          </Field>
          <Field label="Min % passing">
            <input
              className="input"
              type="number"
              step="any"
              value={minPassingPct}
              onChange={(e) => setMinPassingPct(e.target.value)}
              placeholder="0–100"
            />
          </Field>
          <Field label="Max % passing">
            <input
              className="input"
              type="number"
              step="any"
              value={maxPassingPct}
              onChange={(e) => setMaxPassingPct(e.target.value)}
              placeholder="0–100"
            />
          </Field>
        </div>
        <Field label="Notes (optional)">
          <input className="input" value={notes} onChange={(e) => setNotes(e.target.value)} />
        </Field>
        {err && <Alert>{err}</Alert>}
      </div>
    </Modal>
  )
}

export function SpecificationManager({
  projectId,
  readOnly = false,
  onChanged
}: {
  projectId: number | null
  readOnly?: boolean
  onChanged?: () => void
}) {
  const { can } = useAuth()
  const toast = useToast()
  const canManageGlobal = can('standards.manage') && !readOnly
  const canManageProject = (can('results.review') || can('standards.manage')) && !readOnly

  const { data: sets, error, reload } = useAsync(
    () => call<SpecificationSetRecord[]>('analysis:specSets:list', { projectId }),
    [projectId]
  )

  const [setModal, setSetModal] = useState<{ initial?: SpecificationSetRecord } | null>(null)
  const [limitTargetSet, setLimitTargetSet] = useState<SpecificationSetRecord | null>(null)
  const [envTargetSet, setEnvTargetSet] = useState<SpecificationSetRecord | null>(null)

  const refreshAll = () => {
    reload()
    onChanged?.()
  }

  if (error) return <Alert>{error}</Alert>
  if (!sets) return <Spinner label="Loading specification sets…" />

  const canWriteSet = (s: SpecificationSetRecord) => (s.projectId == null ? canManageGlobal : canManageProject)

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Alert kind="info">
          MyLab never invents acceptance limits or silently assumes a standard. Configure explicit global or project-specific specification sets here.
        </Alert>
        {(projectId == null ? canManageGlobal : canManageProject) && (
          <button type="button" className="btn-primary shrink-0" onClick={() => setSetModal({})}>
            <Plus className="h-4 w-4" /> New Specification Set
          </button>
        )}
      </div>

      {sets.length === 0 ? (
        <EmptyState
          title="No specification sets configured"
          hint={
            projectId != null
              ? 'Create a project specification set or add a global specification set to evaluate limits and sieve grading envelopes.'
              : 'Create a global specification set to standardize test acceptance criteria across projects.'
          }
        />
      ) : (
        <div className="space-y-4">
          {sets.map((s) => (
            <div key={s.id} className="card p-4 space-y-3">
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-3">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h4 className="text-sm font-semibold text-slate-900">{s.name}</h4>
                    <StatusBadge tone={s.projectId == null ? 'blue' : 'purple'}>
                      {s.projectId == null ? 'Global' : 'Project'}
                    </StatusBadge>
                    <StatusBadge tone="slate">{s.materialCategory}</StatusBadge>
                    {(s.standardCode || s.editionYear) && (
                      <span className="font-mono text-xs text-slate-500">
                        {[s.standardCode, s.editionYear].filter(Boolean).join(':')}
                      </span>
                    )}
                  </div>
                  {s.description && <p className="mt-1 text-xs text-slate-500">{s.description}</p>}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {projectId != null && s.projectId == null && canManageProject && (
                    <button
                      type="button"
                      className="btn-secondary btn-sm"
                      onClick={async () => {
                        await call('analysis:specSets:clone', { sourceSetId: s.id, targetProjectId: projectId })
                        toast('success', 'Cloned global specification set into this project')
                        refreshAll()
                      }}
                    >
                      <Copy className="h-3.5 w-3.5" /> Clone to Project
                    </button>
                  )}
                  {canWriteSet(s) && (
                    <>
                      <button type="button" className="btn-secondary btn-sm" onClick={() => setLimitTargetSet(s)}>
                        <Plus className="h-3.5 w-3.5" /> Add Limit
                      </button>
                      <button type="button" className="btn-secondary btn-sm" onClick={() => setEnvTargetSet(s)}>
                        <Plus className="h-3.5 w-3.5" /> Add Sieve Envelope
                      </button>
                      <button type="button" className="btn-secondary btn-sm" onClick={() => setSetModal({ initial: s })}>
                        Edit
                      </button>
                      <button
                        type="button"
                        className="btn-secondary btn-sm text-rose-600"
                        onClick={async () => {
                          await call('analysis:specSets:delete', { id: s.id })
                          toast('success', 'Specification set deleted')
                          refreshAll()
                        }}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </>
                  )}
                </div>
              </div>

              {s.limits.length > 0 && (
                <div>
                  <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                    Parameter Limits ({s.limits.length})
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="border-b border-slate-100 text-slate-500">
                          <th className="py-1.5 pr-3">Requirement</th>
                          <th className="py-1.5 pr-3">Test Type</th>
                          <th className="py-1.5 pr-3">Parameter</th>
                          <th className="py-1.5 pr-3">Accepted Limit</th>
                          <th className="py-1.5 pr-3">Reference</th>
                          <th className="py-1.5 text-right" />
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {s.limits.map((lim) => (
                          <tr key={lim.id}>
                            <td className="py-1.5 pr-3 font-medium text-slate-800">{lim.name}</td>
                            <td className="py-1.5 pr-3 text-slate-600">{lim.testTypeName}</td>
                            <td className="py-1.5 pr-3 font-mono text-slate-600">{lim.parameterKey}</td>
                            <td className="py-1.5 pr-3 font-mono text-slate-800">
                              {lim.comparisonMode === 'QUALITATIVE_ALLOWLIST'
                                ? `Allowed: ${(lim.allowedValues ?? []).join(', ')}`
                                : `${lim.minValue ?? '−∞'} to ${lim.maxValue ?? '+∞'} ${lim.units}`}
                            </td>
                            <td className="py-1.5 pr-3 text-slate-500">{lim.standardReference || '—'}</td>
                            <td className="py-1.5 text-right">
                              {canWriteSet(s) && (
                                <button
                                  type="button"
                                  className="text-rose-600 hover:text-rose-800"
                                  onClick={async () => {
                                    await call('specs:delete', { id: lim.id })
                                    toast('success', 'Specification limit removed')
                                    refreshAll()
                                  }}
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {s.gradingEnvelopes.length > 0 && (
                <div>
                  <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                    Sieve Grading Envelope ({s.gradingEnvelopes.length} sieve points)
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="border-b border-slate-100 text-slate-500">
                          <th className="py-1.5 pr-3">Test Type</th>
                          <th className="py-1.5 pr-3">Sieve (mm)</th>
                          <th className="py-1.5 pr-3">Min % Passing</th>
                          <th className="py-1.5 pr-3">Max % Passing</th>
                          <th className="py-1.5 pr-3">Notes</th>
                          <th className="py-1.5 text-right" />
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {s.gradingEnvelopes.map((pt) => (
                          <tr key={pt.id}>
                            <td className="py-1.5 pr-3 text-slate-700">{ALL_TYPE_LABELS[pt.testTypeCode] ?? pt.testTypeCode}</td>
                            <td className="py-1.5 pr-3 font-mono font-medium">{pt.sieveSizeMm} mm</td>
                            <td className="py-1.5 pr-3 font-mono">{pt.minPassingPct ?? '—'}</td>
                            <td className="py-1.5 pr-3 font-mono">{pt.maxPassingPct ?? '—'}</td>
                            <td className="py-1.5 pr-3 text-slate-500">{pt.notes || '—'}</td>
                            <td className="py-1.5 text-right">
                              {canWriteSet(s) && (
                                <button
                                  type="button"
                                  className="text-rose-600 hover:text-rose-800"
                                  onClick={async () => {
                                    await call('analysis:gradingEnvelope:delete', { id: pt.id })
                                    toast('success', 'Grading envelope point removed')
                                    refreshAll()
                                  }}
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {s.limits.length === 0 && s.gradingEnvelopes.length === 0 && (
                <div className="text-xs text-slate-500 italic">
                  No parameter limits or sieve envelopes added yet. Use Add Limit or Add Sieve Envelope above.
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {setModal && (
        <SpecSetFormModal
          projectId={projectId}
          initial={setModal.initial}
          onClose={() => setSetModal(null)}
          onSaved={() => {
            setSetModal(null)
            refreshAll()
          }}
        />
      )}

      {limitTargetSet && (
        <AddSetLimitModal
          specSet={limitTargetSet}
          onClose={() => setLimitTargetSet(null)}
          onSaved={() => {
            setLimitTargetSet(null)
            refreshAll()
          }}
        />
      )}

      {envTargetSet && (
        <AddGradingEnvelopeModal
          specSet={envTargetSet}
          onClose={() => setEnvTargetSet(null)}
          onSaved={() => {
            setEnvTargetSet(null)
            refreshAll()
          }}
        />
      )}
    </div>
  )
}
