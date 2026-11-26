import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Search } from 'lucide-react'
import type { QaQueueItem, QaTestCategory } from '@shared/qa'
import { TEST_WORKFLOW_LABELS, TEST_WORKFLOW_STATUSES, type TestWorkflowStatus } from '@shared/lab'
import { call } from '../../api'
import { useAsync } from '../../hooks'
import { DataTable } from '../../components/DataTable'
import { Alert, Spinner, StatusBadge, fmtDate } from '../../components/ui'
import { TestWorkflowBadge } from '../LabTestDetailPage'

export function QaTab({ projectId }: { projectId: number }) {
  const [status, setStatus] = useState<string>('')
  const [testCategory, setTestCategory] = useState<string>('')
  const [search, setSearch] = useState('')

  const { data, error, loading } = useAsync(
    () =>
      call<QaQueueItem[]>('qa:queue', {
        projectId,
        status: (status as TestWorkflowStatus) || undefined,
        testCategory: (testCategory as QaTestCategory) || undefined,
        search: search.trim() || undefined
      }),
    [projectId, status, testCategory, search]
  )

  return (
    <div className="space-y-4">
      <div className="card flex flex-wrap items-end gap-3 p-3.5">
        <div className="min-w-[200px] flex-1">
          <label className="label">Search</label>
          <div className="relative">
            <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-slate-400" />
            <input
              className="input pl-8"
              placeholder="Test reference or type…"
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
          emptyTitle="No tests matching filter"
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
              key: 'cat',
              header: 'Category',
              render: (r) => <StatusBadge tone={r.testCategory === 'LAB' ? 'blue' : 'slate'}>{r.testCategory}</StatusBadge>
            },
            { key: 'target', header: 'Sample / Location', render: (r) => r.targetLabel },
            {
              key: 'std',
              header: 'Standard',
              render: (r) => `${r.standardCode}:${r.editionYear}`
            },
            { key: 'tech', header: 'Technician', render: (r) => r.technicianName ?? '—' },
            { key: 'status', header: 'Status', render: (r) => <TestWorkflowBadge status={r.status} /> },
            { key: 'upd', header: 'Updated', render: (r) => <span className="text-xs text-slate-500">{fmtDate(r.updatedAt)}</span> }
          ]}
        />
      )}
    </div>
  )
}
