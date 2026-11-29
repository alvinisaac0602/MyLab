import { useMemo, useState } from 'react'
import { CheckSquare, ExternalLink, Plus, ShieldCheck } from 'lucide-react'
import {
  EFFECTIVENESS_STATUSES,
  EFFECTIVENESS_STATUS_LABELS,
  FORMAL_ASSESSMENT_OUTCOMES,
  FORMAL_OUTCOME_LABELS,
  FRAMEWORK_KINDS,
  FRAMEWORK_KIND_LABELS,
  IMPLEMENTATION_STATUSES,
  IMPLEMENTATION_STATUS_LABELS,
  type ComplianceFrameworkRecord,
  type ComplianceRequirementRecord,
  type EffectivenessStatus,
  type FormalAssessmentOutcome,
  type FrameworkKind,
  type ImplementationStatus
} from '@shared/qms'
import type { UserRecord } from '@shared/types'
import { call } from '../../api'
import { useAuth } from '../../auth'
import { useAsync } from '../../hooks'
import { DataTable } from '../../components/DataTable'
import { Alert, Field, Modal, Spinner, StatusBadge, useToast } from '../../components/ui'

const IMPL_TONE: Record<ImplementationStatus, 'green' | 'amber' | 'red' | 'slate' | 'blue'> = {
  COMPLIANT: 'green',
  PARTIALLY_COMPLIANT: 'amber',
  NONCOMPLIANT: 'red',
  NOT_ASSESSED: 'slate',
  NOT_APPLICABLE: 'blue'
}

export function RequirementsRegisterTab() {
  const { can } = useAuth()
  const toast = useToast()
  const canManageFw = can('qms.frameworks.manage')
  const canAssess = can('qms.assess')

  const [selectedFrameworkId, setSelectedFrameworkId] = useState<number | null>(null)
  const [clauseGroupFilter, setClauseGroupFilter] = useState('')
  const [statusFilter, setStatusFilter] = useState<string>('')
  const [showFwModal, setShowFwModal] = useState(false)
  const [showReqModal, setShowReqModal] = useState(false)
  const [assessTarget, setAssessTarget] = useState<ComplianceRequirementRecord | null>(null)

  const {
    data: frameworks,
    error: fwError,
    reload: reloadFrameworks
  } = useAsync(() => call<ComplianceFrameworkRecord[]>('qms:frameworks:list'), [])

  const {
    data: requirements,
    loading,
    error: reqError,
    reload: reloadReqs
  } = useAsync(
    () =>
      call<ComplianceRequirementRecord[]>('qms:requirements:list', {
        frameworkId: selectedFrameworkId ?? undefined,
        clauseGroup: clauseGroupFilter || undefined,
        implementationStatus: (statusFilter as ImplementationStatus) || undefined
      }),
    [selectedFrameworkId, clauseGroupFilter, statusFilter]
  )

  const { data: users } = useAsync(
    () => (canAssess || canManageFw ? call<UserRecord[]>('projects:assignableUsers') : Promise.resolve([])),
    [canAssess, canManageFw]
  )

  const reloadAll = () => {
    reloadFrameworks()
    reloadReqs()
  }

  const clauseGroups = useMemo(
    () => [...new Set((requirements ?? []).map((r) => r.clauseGroup))],
    [requirements]
  )

  const toggleApplicable = async (fw: ComplianceFrameworkRecord) => {
    try {
      await call('qms:frameworks:update', {
        id: fw.id,
        name: fw.name,
        edition: fw.edition,
        kind: fw.kind,
        authority: fw.authority,
        description: fw.description,
        scopeNotes: fw.scopeNotes,
        isApplicable: !fw.isApplicable
      })
      toast('success', `${fw.code} marked ${fw.isApplicable ? 'not applicable' : 'applicable'}`)
      reloadAll()
    } catch (e) {
      toast('error', (e as Error).message)
    }
  }

  return (
    <div className="space-y-4">
      {fwError && <Alert>{fwError}</Alert>}

      {/* Frameworks Selector Strip */}
      <div className="card p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">Configured Compliance Frameworks</h3>
            <p className="text-xs text-slate-500">
              UNBS Laboratory Recognition Scheme (LRS) and UGANAS Accreditation are maintained separately. Verify exact standard wording against your licensed documentation.
            </p>
          </div>
          <div className="flex gap-2">
            {canManageFw && (
              <>
                <button className="btn-secondary btn-sm" onClick={() => setShowFwModal(true)}>
                  <Plus className="h-3.5 w-3.5" /> Add framework
                </button>
                <button
                  className="btn-primary btn-sm"
                  disabled={(frameworks ?? []).length === 0}
                  onClick={() => setShowReqModal(true)}
                >
                  <Plus className="h-3.5 w-3.5" /> Add requirement
                </button>
              </>
            )}
          </div>
        </div>

        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
          {(frameworks ?? []).map((fw) => {
            const active = selectedFrameworkId === fw.id
            return (
              <div
                key={fw.id}
                onClick={() => setSelectedFrameworkId((cur) => (cur === fw.id ? null : fw.id))}
                className={`cursor-pointer rounded-lg border p-3 transition-colors ${
                  active ? 'border-brand-600 bg-brand-50/40 ring-1 ring-brand-500' : 'border-slate-200 bg-white hover:bg-slate-50'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-slate-700">
                    {fw.code}
                  </span>
                  <StatusBadge tone={fw.isApplicable ? 'green' : 'slate'}>
                    {fw.isApplicable ? 'Applicable' : 'Disabled'}
                  </StatusBadge>
                </div>
                <div className="mt-1.5 text-xs font-semibold text-slate-900 line-clamp-2">{fw.name}</div>
                <div className="mt-0.5 text-[11px] text-slate-500">{FRAMEWORK_KIND_LABELS[fw.kind]}</div>
                <div className="mt-2 flex items-center justify-between text-[11px] text-slate-600">
                  <span>
                    {fw.compliantCount}/{fw.requirementCount} compliant · {fw.evidenceBackedCount} with evidence
                  </span>
                  {canManageFw && (
                    <button
                      type="button"
                      className="font-medium text-brand-700 hover:underline"
                      onClick={(e) => {
                        e.stopPropagation()
                        void toggleApplicable(fw)
                      }}
                    >
                      {fw.isApplicable ? 'Disable' : 'Enable'}
                    </button>
                  )}
                </div>
              </div>
            )
          })}
        </div>
      </div>

      {/* Filter Bar */}
      <div className="card flex flex-wrap items-end gap-3 p-3.5">
        <div>
          <label className="label">Clause Grouping</label>
          <select className="input w-64" value={clauseGroupFilter} onChange={(e) => setClauseGroupFilter(e.target.value)}>
            <option value="">All clause groups</option>
            {clauseGroups.map((g) => (
              <option key={g} value={g}>
                {g}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="label">Implementation Status</label>
          <select className="input w-48" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
            <option value="">All statuses</option>
            {IMPLEMENTATION_STATUSES.map((s) => (
              <option key={s} value={s}>
                {IMPLEMENTATION_STATUS_LABELS[s]}
              </option>
            ))}
          </select>
        </div>
        {(selectedFrameworkId || clauseGroupFilter || statusFilter) && (
          <button
            className="btn-secondary btn-sm"
            onClick={() => {
              setSelectedFrameworkId(null)
              setClauseGroupFilter('')
              setStatusFilter('')
            }}
          >
            Clear filters
          </button>
        )}
      </div>

      {reqError && <Alert>{reqError}</Alert>}
      {loading && !requirements ? (
        <Spinner />
      ) : (
        <DataTable
          rows={requirements ?? []}
          rowKey={(r) => r.id}
          searchText={(r) => `${r.requirementCode} ${r.clauseRef} ${r.title} ${r.clauseGroup} ${r.responsibleDepartment} ${r.frameworkCode}`}
          emptyTitle="No requirements found"
          emptyHint="Select a framework or clear filters to inspect laboratory requirements."
          columns={[
            {
              key: 'code',
              header: 'Ref',
              sortValue: (r) => r.requirementCode,
              render: (r) => (
                <div>
                  <div className="font-mono text-xs font-semibold text-brand-700">{r.clauseRef}</div>
                  <div className="font-mono text-[11px] text-slate-500">{r.frameworkCode}</div>
                </div>
              )
            },
            {
              key: 'title',
              header: 'Requirement',
              sortValue: (r) => r.title,
              render: (r) => (
                <div>
                  <div className="font-medium text-slate-900">{r.title}</div>
                  <div className="text-xs text-slate-500">{r.clauseGroup}</div>
                </div>
              )
            },
            {
              key: 'owner',
              header: 'Owner',
              render: (r) => (
                <div className="text-xs text-slate-700">
                  <div>{r.responsibleDepartment || '—'}</div>
                  {r.responsibleUserName && <div className="text-slate-400">{r.responsibleUserName}</div>}
                </div>
              )
            },
            {
              key: 'impl',
              header: 'Implementation',
              sortValue: (r) => r.implementationStatus,
              render: (r) => (
                <StatusBadge tone={IMPL_TONE[r.implementationStatus]}>
                  {IMPLEMENTATION_STATUS_LABELS[r.implementationStatus]}
                </StatusBadge>
              )
            },
            {
              key: 'eff',
              header: 'Verification / Outcome',
              render: (r) => (
                <div className="text-xs">
                  <div className="text-slate-700">{EFFECTIVENESS_STATUS_LABELS[r.effectivenessStatus]}</div>
                  <div className="text-slate-400">{FORMAL_OUTCOME_LABELS[r.formalAssessmentOutcome]}</div>
                </div>
              )
            },
            {
              key: 'ev',
              header: 'Evidence',
              sortValue: (r) => r.linkedEvidenceCount,
              render: (r) => (
                <StatusBadge tone={r.linkedEvidenceCount > 0 ? 'green' : 'amber'}>
                  {r.linkedEvidenceCount} linked
                </StatusBadge>
              )
            },
            {
              key: 'actions',
              header: '',
              render: (r) => (
                <button className="btn-secondary btn-sm" onClick={() => setAssessTarget(r)}>
                  <CheckSquare className="h-3.5 w-3.5" /> {canAssess ? 'Assess' : 'Details'}
                </button>
              )
            }
          ]}
        />
      )}

      {showFwModal && (
        <FrameworkCreateModal
          onClose={() => setShowFwModal(false)}
          onCreated={() => {
            setShowFwModal(false)
            reloadAll()
          }}
        />
      )}

      {showReqModal && (
        <RequirementCreateModal
          frameworks={frameworks ?? []}
          defaultFrameworkId={selectedFrameworkId ?? frameworks?.[0]?.id ?? 1}
          onClose={() => setShowReqModal(false)}
          onCreated={() => {
            setShowReqModal(false)
            reloadAll()
          }}
        />
      )}

      {assessTarget && (
        <RequirementAssessModal
          req={assessTarget}
          users={users ?? []}
          canAssess={canAssess}
          onClose={() => setAssessTarget(null)}
          onSaved={() => {
            setAssessTarget(null)
            reloadAll()
          }}
        />
      )}
    </div>
  )
}

function FrameworkCreateModal({ onClose, onCreated }: { onClose: () => void; onCreated: () => void }) {
  const toast = useToast()
  const [code, setCode] = useState('')
  const [name, setName] = useState('')
  const [edition, setEdition] = useState('')
  const [kind, setKind] = useState<FrameworkKind>('TECHNICAL_STANDARD')
  const [authority, setAuthority] = useState('')
  const [description, setDescription] = useState('')
  const [scopeNotes, setScopeNotes] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)

  const submit = async () => {
    setBusy(true)
    setErr(null)
    try {
      await call('qms:frameworks:create', {
        code,
        name,
        edition,
        kind,
        authority,
        description,
        scopeNotes,
        isApplicable: true
      })
      toast('success', 'Compliance framework added')
      onCreated()
    } catch (e) {
      setErr((e as Error).message)
      setBusy(false)
    }
  }

  return (
    <Modal
      title="Add Compliance Framework"
      onClose={onClose}
      footer={
        <>
          <button className="btn-secondary" onClick={onClose}>
            Cancel
          </button>
          <button className="btn-primary" disabled={busy || !code.trim() || !name.trim()} onClick={submit}>
            Create framework
          </button>
        </>
      }
    >
      <div className="space-y-3">
        <div className="grid grid-cols-2 gap-3">
          <Field label="Code">
            <input className="input" placeholder="e.g. UNBS-US-310" value={code} onChange={(e) => setCode(e.target.value)} />
          </Field>
          <Field label="Framework Type">
            <select className="input" value={kind} onChange={(e) => setKind(e.target.value as FrameworkKind)}>
              {FRAMEWORK_KINDS.map((k) => (
                <option key={k} value={k}>
                  {FRAMEWORK_KIND_LABELS[k]}
                </option>
              ))}
            </select>
          </Field>
        </div>
        <Field label="Framework Name">
          <input className="input" value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Edition / Version">
            <input className="input" placeholder="e.g. 2022" value={edition} onChange={(e) => setEdition(e.target.value)} />
          </Field>
          <Field label="Issuing Authority">
            <input className="input" placeholder="e.g. UNBS / ISO / Client" value={authority} onChange={(e) => setAuthority(e.target.value)} />
          </Field>
        </div>
        <Field label="Scope Notes">
          <input className="input" value={scopeNotes} onChange={(e) => setScopeNotes(e.target.value)} />
        </Field>
        <Field label="Description">
          <textarea className="input" rows={2} value={description} onChange={(e) => setDescription(e.target.value)} />
        </Field>
        {err && <Alert>{err}</Alert>}
      </div>
    </Modal>
  )
}

function RequirementCreateModal({
  frameworks,
  defaultFrameworkId,
  onClose,
  onCreated
}: {
  frameworks: ComplianceFrameworkRecord[]
  defaultFrameworkId: number
  onClose: () => void
  onCreated: () => void
}) {
  const toast = useToast()
  const [frameworkId, setFrameworkId] = useState(defaultFrameworkId)
  const [requirementCode, setRequirementCode] = useState('')
  const [clauseGroup, setClauseGroup] = useState('')
  const [clauseRef, setClauseRef] = useState('')
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [requiredEvidence, setRequiredEvidence] = useState('')
  const [responsibleDepartment, setResponsibleDepartment] = useState('Quality')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)

  const submit = async () => {
    setBusy(true)
    setErr(null)
    try {
      await call('qms:requirements:create', {
        frameworkId,
        requirementCode,
        clauseGroup,
        clauseRef,
        title,
        description,
        requiredEvidence,
        responsibleDepartment
      })
      toast('success', 'Requirement added')
      onCreated()
    } catch (e) {
      setErr((e as Error).message)
      setBusy(false)
    }
  }

  return (
    <Modal
      title="Add Compliance Requirement"
      wide
      onClose={onClose}
      footer={
        <>
          <button className="btn-secondary" onClick={onClose}>
            Cancel
          </button>
          <button
            className="btn-primary"
            disabled={busy || !requirementCode.trim() || !clauseGroup.trim() || !clauseRef.trim() || !title.trim()}
            onClick={submit}
          >
            Save requirement
          </button>
        </>
      }
    >
      <div className="space-y-3">
        <div className="grid grid-cols-2 gap-3">
          <Field label="Framework">
            <select className="input" value={frameworkId} onChange={(e) => setFrameworkId(Number(e.target.value))}>
              {frameworks.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.code} — {f.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Requirement ID / Code">
            <input className="input" placeholder="e.g. LRS-06" value={requirementCode} onChange={(e) => setRequirementCode(e.target.value)} />
          </Field>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Clause Group">
            <input className="input" placeholder="e.g. 6. Resource Requirements" value={clauseGroup} onChange={(e) => setClauseGroup(e.target.value)} />
          </Field>
          <Field label="Clause / Reference No.">
            <input className="input" placeholder="e.g. 6.4.3" value={clauseRef} onChange={(e) => setClauseRef(e.target.value)} />
          </Field>
        </div>
        <Field label="Requirement Title">
          <input className="input" value={title} onChange={(e) => setTitle(e.target.value)} />
        </Field>
        <Field label="Operational Description">
          <textarea className="input" rows={2} value={description} onChange={(e) => setDescription(e.target.value)} />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Required Evidence">
            <input className="input" value={requiredEvidence} onChange={(e) => setRequiredEvidence(e.target.value)} />
          </Field>
          <Field label="Responsible Department">
            <input className="input" value={responsibleDepartment} onChange={(e) => setResponsibleDepartment(e.target.value)} />
          </Field>
        </div>
        {err && <Alert>{err}</Alert>}
      </div>
    </Modal>
  )
}

function RequirementAssessModal({
  req,
  users,
  canAssess,
  onClose,
  onSaved
}: {
  req: ComplianceRequirementRecord
  users: UserRecord[]
  canAssess: boolean
  onClose: () => void
  onSaved: () => void
}) {
  const toast = useToast()
  const [implementationStatus, setImplementationStatus] = useState<ImplementationStatus>(req.implementationStatus)
  const [effectivenessStatus, setEffectivenessStatus] = useState<EffectivenessStatus>(req.effectivenessStatus)
  const [formalAssessmentOutcome, setFormalAssessmentOutcome] = useState<FormalAssessmentOutcome>(req.formalAssessmentOutcome)
  const [responsibleDepartment, setResponsibleDepartment] = useState(req.responsibleDepartment)
  const [responsibleUserId, setResponsibleUserId] = useState<string>(req.responsibleUserId ? String(req.responsibleUserId) : '')
  const [assessmentNotes, setAssessmentNotes] = useState(req.assessmentNotes)
  const [identifiedGaps, setIdentifiedGaps] = useState(req.identifiedGaps)
  const [correctiveActionSummary, setCorrectiveActionSummary] = useState(req.correctiveActionSummary)
  const [reviewDate, setReviewDate] = useState(req.reviewDate ?? '')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)

  const save = async () => {
    setBusy(true)
    setErr(null)
    try {
      await call('qms:requirements:assess', {
        id: req.id,
        implementationStatus,
        effectivenessStatus,
        formalAssessmentOutcome,
        responsibleDepartment,
        responsibleUserId: responsibleUserId ? Number(responsibleUserId) : null,
        assessmentNotes,
        identifiedGaps,
        correctiveActionSummary,
        reviewDate: reviewDate || null
      })
      toast('success', `Assessment saved for ${req.clauseRef}`)
      onSaved()
    } catch (e) {
      setErr((e as Error).message)
      setBusy(false)
    }
  }

  return (
    <Modal
      title={`${req.frameworkCode} · ${req.clauseRef} — ${req.title}`}
      wide
      onClose={onClose}
      footer={
        <>
          <button className="btn-secondary" onClick={onClose}>
            Close
          </button>
          {canAssess && (
            <button className="btn-primary" disabled={busy} onClick={save}>
              <ShieldCheck className="h-4 w-4" /> Save assessment
            </button>
          )}
        </>
      }
    >
      <div className="space-y-4 text-xs">
        <div className="rounded border border-slate-200 bg-slate-50 p-3 text-slate-700">
          <div className="font-semibold text-slate-900">{req.clauseGroup}</div>
          <p className="mt-1">{req.description || 'No description recorded.'}</p>
          <div className="mt-2">
            <span className="font-semibold text-slate-800">Expected Evidence: </span>
            {req.requiredEvidence || '—'}
          </div>
        </div>

        <div className="grid grid-cols-3 gap-3">
          <Field label="Implementation Status">
            <select
              className="input"
              disabled={!canAssess}
              value={implementationStatus}
              onChange={(e) => setImplementationStatus(e.target.value as ImplementationStatus)}
            >
              {IMPLEMENTATION_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {IMPLEMENTATION_STATUS_LABELS[s]}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Verified Effectiveness">
            <select
              className="input"
              disabled={!canAssess}
              value={effectivenessStatus}
              onChange={(e) => setEffectivenessStatus(e.target.value as EffectivenessStatus)}
            >
              {EFFECTIVENESS_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {EFFECTIVENESS_STATUS_LABELS[s]}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Formal Assessment Outcome">
            <select
              className="input"
              disabled={!canAssess}
              value={formalAssessmentOutcome}
              onChange={(e) => setFormalAssessmentOutcome(e.target.value as FormalAssessmentOutcome)}
            >
              {FORMAL_ASSESSMENT_OUTCOMES.map((s) => (
                <option key={s} value={s}>
                  {FORMAL_OUTCOME_LABELS[s]}
                </option>
              ))}
            </select>
          </Field>
        </div>

        <div className="grid grid-cols-3 gap-3">
          <Field label="Responsible Department">
            <input
              className="input"
              disabled={!canAssess}
              value={responsibleDepartment}
              onChange={(e) => setResponsibleDepartment(e.target.value)}
            />
          </Field>
          <Field label="Responsible Officer">
            <select
              className="input"
              disabled={!canAssess}
              value={responsibleUserId}
              onChange={(e) => setResponsibleUserId(e.target.value)}
            >
              <option value="">Unassigned</option>
              {users.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.fullName}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Next Review Date">
            <input
              className="input"
              type="date"
              disabled={!canAssess}
              value={reviewDate}
              onChange={(e) => setReviewDate(e.target.value)}
            />
          </Field>
        </div>

        <Field label="Assessment Notes">
          <textarea
            className="input"
            rows={2}
            disabled={!canAssess}
            value={assessmentNotes}
            onChange={(e) => setAssessmentNotes(e.target.value)}
          />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Identified Gaps">
            <textarea
              className="input"
              rows={2}
              disabled={!canAssess}
              value={identifiedGaps}
              onChange={(e) => setIdentifiedGaps(e.target.value)}
            />
          </Field>
          <Field label="Corrective Action Summary">
            <textarea
              className="input"
              rows={2}
              disabled={!canAssess}
              value={correctiveActionSummary}
              onChange={(e) => setCorrectiveActionSummary(e.target.value)}
            />
          </Field>
        </div>

        <div>
          <div className="mb-1.5 font-semibold text-slate-900">
            Linked Evidence ({req.linkedEvidence.length})
          </div>
          {req.linkedEvidence.length === 0 ? (
            <div className="rounded border border-dashed border-slate-300 px-3 py-2 text-slate-500">
              No evidence records linked yet. Use the Evidence Repository tab to upload and map evidence to this requirement.
            </div>
          ) : (
            <ul className="divide-y divide-slate-200 rounded border border-slate-200">
              {req.linkedEvidence.map((ev) => (
                <li key={ev.id} className="flex items-center justify-between px-3 py-2">
                  <div>
                    <span className="font-mono font-semibold text-brand-700">{ev.evidenceCode}</span> · {ev.title}
                    {ev.fileName && <span className="ml-2 text-slate-400">({ev.fileName})</span>}
                  </div>
                  {ev.fileName && (
                    <button
                      className="btn-secondary btn-sm"
                      onClick={() => void call('qms:evidence:openFile', { id: ev.id })}
                    >
                      <ExternalLink className="h-3 w-3" /> Open
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
        {err && <Alert>{err}</Alert>}
      </div>
    </Modal>
  )
}
