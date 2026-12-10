import { useEffect, useState } from 'react'
import { Loader2, Plus, ShieldCheck, Trash2 } from 'lucide-react'
import clsx from 'clsx'
import type { CalculationVersionRecord, SpecificationLimitRecord } from '@shared/analysis'
import type { StandardEditionRecord } from '@shared/lab'
import { LAB_TEST_LABELS, LAB_TEST_TYPES } from '@shared/lab'
import { FIELD_TEST_LABELS, FIELD_TEST_TYPES } from '@shared/field'
import type { ProjectSummary } from '@shared/types'
import { call } from '../api'
import { useAuth } from '../auth'
import { useAsync } from '../hooks'
import { DataTable } from '../components/DataTable'
import { Alert, ConfirmDialog, Field, Modal, PageHeader, Spinner, StatusBadge, fmtDate, useToast } from '../components/ui'
import { SpecLimitModal } from './workspace/AnalysisTab'
import { AnalysisWorkspace } from '../components/analysis/AnalysisWorkspace'
import { SpecificationManager } from '../components/analysis/SpecificationManager'

const ALL_TYPES = [
  ...LAB_TEST_TYPES.map((c) => ({ code: c, label: LAB_TEST_LABELS[c] })),
  ...FIELD_TEST_TYPES.map((c) => ({ code: c, label: FIELD_TEST_LABELS[c] }))
]

function CreateStandardModal({ onClose, onSaved }: { onClose: () => void; onSaved: () => void }) {
  const toast = useToast()
  const [f, setF] = useState({
    standardCode: '',
    body: 'PROJECT' as 'BS' | 'ASTM' | 'AASHTO' | 'EN' | 'PROJECT',
    standardTitle: '',
    testTypeCode: ALL_TYPES[0].code,
    editionYear: '2026',
    testMethod: '',
    unitsSystem: 'SI',
    referenceNotes: ''
  })
  const [err, setErr] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const submit = async () => {
    setBusy(true)
    setErr(null)
    try {
      await call('standards:createEdition', f)
      toast('success', 'Standard edition added as Awaiting Verification')
      onSaved()
    } catch (e) {
      setErr((e as Error).message)
      setBusy(false)
    }
  }

  return (
    <Modal
      wide
      title="Register standard edition"
      onClose={onClose}
      footer={
        <>
          <button className="btn-secondary" onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button className="btn-primary" onClick={submit} disabled={busy}>
            {busy && <Loader2 className="h-4 w-4 animate-spin" />} Register standard
          </button>
        </>
      }
    >
      <div className="space-y-3">
        <Alert kind="info">
          Newly added standard editions start as Awaiting Verification and cannot be used in test calculations until verified by an authorised user.
        </Alert>
        <div className="grid grid-cols-3 gap-3">
          <Field label="Standard code">
            <input className="input font-mono" value={f.standardCode} onChange={(e) => setF({ ...f, standardCode: e.target.value })} placeholder="e.g. AASHTO T 99" />
          </Field>
          <Field label="Body">
            <select className="input" value={f.body} onChange={(e) => setF({ ...f, body: e.target.value as typeof f.body })}>
              <option value="BS">BS</option>
              <option value="ASTM">ASTM</option>
              <option value="AASHTO">AASHTO</option>
              <option value="EN">EN</option>
              <option value="PROJECT">PROJECT</option>
            </select>
          </Field>
          <Field label="Edition / year">
            <input className="input" value={f.editionYear} onChange={(e) => setF({ ...f, editionYear: e.target.value })} />
          </Field>
        </div>
        <Field label="Standard title">
          <input className="input" value={f.standardTitle} onChange={(e) => setF({ ...f, standardTitle: e.target.value })} />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Test type">
            <select className="input" value={f.testTypeCode} onChange={(e) => setF({ ...f, testTypeCode: e.target.value as typeof f.testTypeCode })}>
              {ALL_TYPES.map((t) => (
                <option key={t.code} value={t.code}>
                  {t.label}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Test method">
            <input className="input" value={f.testMethod} onChange={(e) => setF({ ...f, testMethod: e.target.value })} />
          </Field>
        </div>
        <Field label="Reference notes">
          <textarea className="input" rows={2} value={f.referenceNotes} onChange={(e) => setF({ ...f, referenceNotes: e.target.value })} />
        </Field>
        {err && <Alert>{err}</Alert>}
      </div>
    </Modal>
  )
}

function StandardsRegistryTab() {
  const { can } = useAuth()
  const toast = useToast()
  const canManage = can('standards.manage')
  const { data, error, reload } = useAsync(
    () => call<{ editions: StandardEditionRecord[]; calculationVersions: CalculationVersionRecord[] }>('standards:listAll'),
    []
  )
  const [creating, setCreating] = useState(false)
  const [verifyTarget, setVerifyTarget] = useState<StandardEditionRecord | null>(null)

  if (error) return <Alert>{error}</Alert>
  if (!data) return <Spinner />

  return (
    <div className="space-y-5">
      <DataTable
        rows={data.editions}
        rowKey={(e) => e.id}
        searchText={(e) => `${e.standardCode} ${e.body} ${e.testTypeCode} ${e.testMethod} ${e.editionYear}`}
        toolbar={
          canManage ? (
            <button className="btn-primary" onClick={() => setCreating(true)}>
              <Plus className="h-4 w-4" /> Register standard
            </button>
          ) : undefined
        }
        columns={[
          {
            key: 'code',
            header: 'Standard',
            sortValue: (e) => e.standardCode,
            render: (e) => (
              <div>
                <div className="font-mono font-semibold text-brand-700">
                  {e.standardCode}:{e.editionYear}
                </div>
                <div className="text-xs text-slate-500">{e.body}</div>
              </div>
            )
          },
          { key: 'type', header: 'Test type', sortValue: (e) => e.testTypeCode, render: (e) => e.testTypeCode },
          { key: 'method', header: 'Method', render: (e) => e.testMethod },
          {
            key: 'status',
            header: 'Verification',
            render: (e) => (
              <StatusBadge tone={e.verificationStatus === 'VERIFIED' ? 'green' : 'amber'}>
                {e.verificationStatus === 'VERIFIED' ? 'Verified' : 'Awaiting verification'}
              </StatusBadge>
            )
          },
          {
            key: 'act',
            header: '',
            className: 'text-right',
            render: (e) =>
              canManage && (
                <button className="btn-secondary btn-sm" onClick={() => setVerifyTarget(e)}>
                  <ShieldCheck className="h-3.5 w-3.5" />
                  {e.verificationStatus === 'VERIFIED' ? 'Mark unverified' : 'Verify'}
                </button>
              )
          }
        ]}
      />

      <div className="card p-4">
        <h3 className="mb-2 text-sm font-semibold text-slate-900">Verified calculation engine modules</h3>
        <ul className="divide-y divide-slate-100 text-sm">
          {data.calculationVersions.map((cv) => (
            <li key={cv.id} className="flex items-center justify-between py-2">
              <div>
                <span className="font-mono font-medium text-brand-700">{cv.moduleCode}</span>{' '}
                <StatusBadge tone="green">v{cv.version}</StatusBadge>
                <div className="text-xs text-slate-500">{cv.description}</div>
              </div>
              <span className="text-xs text-slate-400">{fmtDate(cv.verifiedAt)}</span>
            </li>
          ))}
        </ul>
      </div>

      {creating && (
        <CreateStandardModal
          onClose={() => setCreating(false)}
          onSaved={() => {
            setCreating(false)
            reload()
          }}
        />
      )}

      {verifyTarget && (
        <ConfirmDialog
          title={verifyTarget.verificationStatus === 'VERIFIED' ? 'Mark awaiting verification' : 'Verify standard edition'}
          requireReason
          confirmLabel={verifyTarget.verificationStatus === 'VERIFIED' ? 'Unverify' : 'Mark verified'}
          message={`${verifyTarget.standardCode}:${verifyTarget.editionYear} — ${verifyTarget.testMethod}`}
          onCancel={() => setVerifyTarget(null)}
          onConfirm={async (reason) => {
            await call('standards:setVerification', {
              id: verifyTarget.id,
              verified: verifyTarget.verificationStatus !== 'VERIFIED',
              reason
            })
            toast('success', 'Standard verification status updated')
            setVerifyTarget(null)
            reload()
          }}
        />
      )}
    </div>
  )
}

function GlobalSpecsTab() {
  const { can } = useAuth()
  const toast = useToast()
  const canManage = can('standards.manage')
  const { data, error, reload } = useAsync(() => call<SpecificationLimitRecord[]>('specs:list', { projectId: null }), [])
  const [creating, setCreating] = useState(false)

  if (error) return <Alert>{error}</Alert>
  if (!data) return <Spinner />

  return (
    <>
      <DataTable
        rows={data}
        rowKey={(s) => s.id}
        emptyTitle="No global specifications defined"
        emptyHint="Global specification limits apply to matching tests across all projects."
        toolbar={
          canManage ? (
            <button className="btn-primary" onClick={() => setCreating(true)}>
              <Plus className="h-4 w-4" /> Add global specification
            </button>
          ) : undefined
        }
        columns={[
          { key: 'name', header: 'Specification', render: (s) => <span className="font-medium">{s.name}</span> },
          { key: 'type', header: 'Test type', render: (s) => s.testTypeName },
          { key: 'param', header: 'Parameter', render: (s) => <span className="font-mono text-xs">{s.parameterKey}</span> },
          {
            key: 'range',
            header: 'Accepted range',
            render: (s) => (
              <span className="font-mono text-xs">
                {s.minValue ?? '−∞'} to {s.maxValue ?? '+∞'} {s.units}
              </span>
            )
          },
          { key: 'ref', header: 'Reference', render: (s) => s.standardReference || '—' },
          {
            key: 'act',
            header: '',
            className: 'text-right',
            render: (s) =>
              canManage && (
                <button
                  className="btn-secondary btn-sm"
                  onClick={async () => {
                    await call('specs:delete', { id: s.id })
                    toast('success', 'Specification deleted')
                    reload()
                  }}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              )
          }
        ]}
      />
      {creating && (
        <SpecLimitModal
          projectId={null}
          onClose={() => setCreating(false)}
          onSaved={() => {
            setCreating(false)
            reload()
          }}
        />
      )}
    </>
  )
}

export function EngineeringAnalysisPage() {
  const [tab, setTab] = useState<'project' | 'specSets' | 'standards' | 'specs'>('project')
  const { data: projects } = useAsync(() => call<ProjectSummary[]>('projects:list', { includeArchived: true }), [])
  const [projectId, setProjectId] = useState<string>('')

  useEffect(() => {
    if (projects && projects.length > 0 && !projectId) {
      setProjectId(String(projects[0].id))
    }
  }, [projects, projectId])

  const selectedProject = projects?.find((p) => String(p.id) === projectId)

  return (
    <>
      <PageHeader
        title="Engineering Analysis & Standards"
        subtitle="Material-category analysis, specification sets, grading envelopes, standards registry and engineer assessments"
      />
      <div className="mb-4 flex flex-wrap gap-1 border-b border-slate-200">
        {(
          [
            ['project', 'Project Engineering Analysis'],
            ['specSets', 'Global Specification Sets'],
            ['standards', 'Standards Registry'],
            ['specs', 'Standalone Limits']
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            onClick={() => setTab(key)}
            className={clsx(
              '-mb-px border-b-2 px-4 py-2 text-sm font-medium',
              tab === key ? 'border-brand-600 text-brand-700' : 'border-transparent text-slate-500 hover:text-slate-800'
            )}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === 'project' && (
        <div className="space-y-4">
          <div className="card flex items-center gap-3 p-3.5">
            <label className="text-xs font-semibold uppercase text-slate-500">Project:</label>
            <select className="input max-w-md" value={projectId} onChange={(e) => setProjectId(e.target.value)}>
              {!projects?.length ? (
                <option value="">No accessible projects</option>
              ) : (
                projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.reference} — {p.name}
                  </option>
                ))
              )}
            </select>
          </div>
          {selectedProject ? (
            <AnalysisWorkspace projectId={selectedProject.id} readOnly={selectedProject.status === 'ARCHIVED'} />
          ) : (
            <Alert kind="info">Create or get assigned to a project to review engineering analysis.</Alert>
          )}
        </div>
      )}

      {tab === 'specSets' && <SpecificationManager projectId={null} />}
      {tab === 'standards' && <StandardsRegistryTab />}
      {tab === 'specs' && <GlobalSpecsTab />}
    </>
  )
}
