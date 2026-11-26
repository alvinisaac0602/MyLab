import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Plus, Search } from 'lucide-react'
import type { LabTestSummary, LabTestTypeCode, TestWorkflowStatus } from '@shared/lab'
import { IMPLEMENTED_LAB_TESTS, LAB_TEST_LABELS, TEST_WORKFLOW_LABELS, TEST_WORKFLOW_STATUSES } from '@shared/lab'
import { call } from '../api'
import { useAuth } from '../auth'
import { useAsync } from '../hooks'
import { DataTable } from '../components/DataTable'
import { Alert, PageHeader, Spinner, StatusBadge } from '../components/ui'
import { TestWorkflowBadge } from './LabTestDetailPage'
import { LabTestCreateModal } from './lab/LabTestCreateModal'

export function LaboratoryTestsPage() {
  const { can } = useAuth()
  const navigate = useNavigate()
  const [search, setSearch] = useState('')
  const [testTypeCode, setTestTypeCode] = useState('')
  const [status, setStatus] = useState('')
  const [creating, setCreating] = useState(false)

  const { data, error, loading, reload } = useAsync(
    () =>
      call<LabTestSummary[]>('lab:list', {
        search: search.trim() || undefined,
        testTypeCode: (testTypeCode as LabTestTypeCode) || undefined,
        status: (status as TestWorkflowStatus) || undefined
      }),
    [search, testTypeCode, status]
  )

  return (
    <>
      <PageHeader
        title="Laboratory Tests"
        subtitle="Soil and concrete testing across accessible projects"
        actions={
          can('measurements.enter') ? (
            <button className="btn-primary" onClick={() => setCreating(true)}>
              <Plus className="h-4 w-4" /> New laboratory test
            </button>
          ) : undefined
        }
      />

      <div className="card mb-4 flex flex-wrap items-end gap-3 p-3.5">
        <div className="min-w-[220px] flex-1">
          <label className="label">Search</label>
          <div className="relative">
            <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-slate-400" />
            <input
              className="input pl-8"
              placeholder="Test reference, sample or project…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
        </div>
        <div>
          <label className="label">Test type</label>
          <select className="input w-52" value={testTypeCode} onChange={(e) => setTestTypeCode(e.target.value)}>
            <option value="">All test types</option>
            {IMPLEMENTED_LAB_TESTS.map((t) => (
              <option key={t} value={t}>
                {LAB_TEST_LABELS[t]}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="label">Status</label>
          <select className="input w-44" value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="">All statuses</option>
            {TEST_WORKFLOW_STATUSES.map((s) => (
              <option key={s} value={s}>
                {TEST_WORKFLOW_LABELS[s]}
              </option>
            ))}
          </select>
        </div>
      </div>

      {error && <Alert>{error}</Alert>}
      {loading && !data && <Spinner />}

      {data && (
        <DataTable
          rows={data}
          rowKey={(t) => t.id}
          emptyTitle="No laboratory tests yet"
          emptyHint={can('measurements.enter') ? 'Create a laboratory test linked to a project sample.' : undefined}
          columns={[
            {
              key: 'ref',
              header: 'Test',
              sortValue: (t) => t.testReference,
              render: (t) => (
                <Link to={`/laboratory/${t.id}`} className="group block">
                  <div className="font-mono text-xs font-semibold text-brand-700 group-hover:underline">{t.testReference}</div>
                  <div className="font-medium text-slate-900">{t.testTypeName}</div>
                </Link>
              )
            },
            {
              key: 'proj',
              header: 'Project',
              sortValue: (t) => t.projectReference,
              render: (t) => (
                <Link to={`/projects/${t.projectId}`} className="group block">
                  <div className="font-mono text-xs text-brand-700 group-hover:underline">{t.projectReference}</div>
                  <div className="max-w-[180px] truncate text-xs text-slate-600">{t.projectName}</div>
                </Link>
              )
            },
            {
              key: 'smp',
              header: 'Sample',
              sortValue: (t) => t.sampleReference,
              render: (t) => <span className="font-mono text-xs">{t.sampleReference}</span>
            },
            {
              key: 'std',
              header: 'Standard',
              render: (t) => (
                <span className="text-xs text-slate-700">
                  {t.standardCode}:{t.editionYear}
                </span>
              )
            },
            { key: 'date', header: 'Test date', render: (t) => t.testDate ?? '—' },
            {
              key: 'calc',
              header: 'Calculated',
              render: (t) =>
                t.hasCurrentResult ? <StatusBadge tone="green">Yes</StatusBadge> : <StatusBadge tone="slate">Pending</StatusBadge>
            },
            { key: 'status', header: 'Status', render: (t) => <TestWorkflowBadge status={t.status} /> }
          ]}
        />
      )}

      {creating && (
        <LabTestCreateModal
          onClose={() => setCreating(false)}
          onCreated={(created) => {
            setCreating(false)
            reload()
            navigate(`/laboratory/${created.id}`)
          }}
        />
      )}
    </>
  )
}
