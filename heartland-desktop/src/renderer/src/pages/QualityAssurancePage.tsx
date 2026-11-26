import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Search } from 'lucide-react'
import type { QaQueueItem, QaTestCategory } from '@shared/qa'
import { TEST_WORKFLOW_LABELS, TEST_WORKFLOW_STATUSES, type TestWorkflowStatus } from '@shared/lab'
import { call } from '../api'
import { useAsync } from '../hooks'
import { DataTable } from '../components/DataTable'
import { Alert, PageHeader, Spinner, StatusBadge, fmtDate } from '../components/ui'
import { TestWorkflowBadge } from './LabTestDetailPage'

export function QualityAssurancePage() {
  const [status, setStatus] = useState<string>('')
  const [testCategory, setTestCategory] = useState<string>('')
  const [search, setSearch] = useState('')

  const { data: allRows } = useAsync(() => call<QaQueueItem[]>('qa:queue', {}), [])
  const { data, error, loading } = useAsync(
    () =>
      call<QaQueueItem[]>('qa:queue', {
        status: (status as TestWorkflowStatus) || undefined,
        testCategory: (testCategory as QaTestCategory) || undefined,
        search: search.trim() || undefined
      }),
    [status, testCategory, search]
  )

  const count = (s: TestWorkflowStatus) => (allRows ?? []).filter((r) => r.status === s).length

  return (
    <>
      <PageHeader
        title="Quality Assurance"
        subtitle="Review submissions, request corrections, approve verified results, and release for reporting"
      />

      <div className="mb-4 grid grid-cols-5 gap-3">
        {(
          [
            ['SUBMITTED', 'Awaiting review'],
            ['UNDER_REVIEW', 'Under review'],
            ['CORRECTION_REQUESTED', 'Corrections'],
            ['APPROVED', 'Approved'],
            ['RELEASED', 'Released']
          ] as [TestWorkflowStatus, string][]
        ).map(([s, label]) => (
          <button
            key={s}
            onClick={() => setStatus((cur) => (cur === s ? '' : s))}
            className={`card p-3 text-left transition-colors ${status === s ? 'ring-2 ring-brand-500' : 'hover:bg-slate-50'}`}
          >
            <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">{label}</div>
            <div className="mt-1 text-xl font-semibold text-slate-900">{count(s)}</div>
          </button>
        ))}
      </div>

      <div className="card mb-4 flex flex-wrap items-end gap-3 p-3.5">
        <div className="min-w-[220px] flex-1">
          <label className="label">Search</label>
          <div className="relative">
            <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-slate-400" />
            <input
              className="input pl-8"
              placeholder="Test reference, project, sample or location…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
        </div>
        <div>
          <label className="label">Category</label>
          <select className="input w-36" value={testCategory} onChange={(e) => setTestCategory(e.target.value)}>
            <option value="">All</option>
            <option value="LAB">Laboratory</option>
            <option value="FIELD">Field</option>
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
          rowKey={(r) => `${r.testCategory}-${r.testId}`}
          emptyTitle="No tests in queue"
          emptyHint="Submitted laboratory and field tests appear here for engineering review."
          columns={[
            {
              key: 'ref',
              header: 'Test',
              sortValue: (r) => r.testReference,
              render: (r) => (
                <Link
                  to={r.testCategory === 'LAB' ? `/laboratory/${r.testId}` : `/field/${r.testId}`}
                  className="group block"
                >
                  <div className="font-mono text-xs font-semibold text-brand-700 group-hover:underline">{r.testReference}</div>
                  <div className="font-medium text-slate-900">{r.testTypeName}</div>
                </Link>
              )
            },
            {
              key: 'proj',
              header: 'Project',
              sortValue: (r) => r.projectReference,
              render: (r) => (
                <Link to={`/projects/${r.projectId}`} className="group block">
                  <div className="font-mono text-xs text-brand-700 group-hover:underline">{r.projectReference}</div>
                  <div className="max-w-[180px] truncate text-xs text-slate-600">{r.projectName}</div>
                </Link>
              )
            },
            {
              key: 'cat',
              header: 'Category',
              render: (r) => <StatusBadge tone={r.testCategory === 'LAB' ? 'blue' : 'slate'}>{r.testCategory}</StatusBadge>
            },
            { key: 'target', header: 'Sample / Location', render: (r) => r.targetLabel },
            { key: 'std', header: 'Standard', render: (r) => `${r.standardCode}:${r.editionYear}` },
            { key: 'status', header: 'Status', render: (r) => <TestWorkflowBadge status={r.status} /> },
            { key: 'upd', header: 'Updated', render: (r) => <span className="text-xs text-slate-500">{fmtDate(r.updatedAt)}</span> }
          ]}
        />
      )}
    </>
  )
}
