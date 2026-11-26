import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Plus } from 'lucide-react'
import type { LabTestSummary } from '@shared/lab'
import { call } from '../../api'
import { useAuth } from '../../auth'
import { useAsync } from '../../hooks'
import { DataTable } from '../../components/DataTable'
import { Alert, Spinner, StatusBadge } from '../../components/ui'
import { TestWorkflowBadge } from '../LabTestDetailPage'
import { LabTestCreateModal } from '../lab/LabTestCreateModal'

export function LabTestsTab({
  projectId,
  readOnly,
  onChanged
}: {
  projectId: number
  readOnly: boolean
  onChanged: () => void
}) {
  const { can } = useAuth()
  const navigate = useNavigate()
  const canCreate = can('measurements.enter') && !readOnly
  const { data, error, reload } = useAsync(() => call<LabTestSummary[]>('lab:list', { projectId }), [projectId])
  const [creating, setCreating] = useState(false)

  if (error) return <Alert>{error}</Alert>
  if (!data) return <Spinner />

  return (
    <>
      <DataTable
        rows={data}
        rowKey={(t) => t.id}
        searchText={(t) => `${t.testReference} ${t.testTypeName} ${t.sampleReference} ${t.standardCode}`}
        emptyTitle="No laboratory tests in this project"
        emptyHint={canCreate ? 'Create a laboratory test for any registered sample.' : undefined}
        toolbar={
          canCreate ? (
            <button className="btn-primary" onClick={() => setCreating(true)}>
              <Plus className="h-4 w-4" /> New test
            </button>
          ) : undefined
        }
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
      {creating && (
        <LabTestCreateModal
          fixedProjectId={projectId}
          onClose={() => setCreating(false)}
          onCreated={(created) => {
            setCreating(false)
            reload()
            onChanged()
            navigate(`/laboratory/${created.id}`)
          }}
        />
      )}
    </>
  )
}
