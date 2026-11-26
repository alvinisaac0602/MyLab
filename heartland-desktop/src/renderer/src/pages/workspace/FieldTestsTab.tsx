import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Plus } from 'lucide-react'
import type { FieldTestSummary } from '@shared/field'
import { call } from '../../api'
import { useAuth } from '../../auth'
import { useAsync } from '../../hooks'
import { DataTable } from '../../components/DataTable'
import { Alert, Spinner, StatusBadge } from '../../components/ui'
import { TestWorkflowBadge } from '../LabTestDetailPage'
import { FieldTestCreateModal } from '../field/FieldTestCreateModal'

export function FieldTestsTab({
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
  const { data, error, reload } = useAsync(() => call<FieldTestSummary[]>('field:list', { projectId }), [projectId])
  const [creating, setCreating] = useState(false)

  if (error) return <Alert>{error}</Alert>
  if (!data) return <Spinner />

  return (
    <>
      <DataTable
        rows={data}
        rowKey={(t) => t.id}
        searchText={(t) => `${t.testReference} ${t.testTypeName} ${t.locationName} ${t.boreholeReference ?? ''} ${t.standardCode}`}
        emptyTitle="No field investigations in this project"
        emptyHint={canCreate ? 'Create a field investigation for any registered site location.' : undefined}
        toolbar={
          canCreate ? (
            <button className="btn-primary" onClick={() => setCreating(true)}>
              <Plus className="h-4 w-4" /> New investigation
            </button>
          ) : undefined
        }
        columns={[
          {
            key: 'ref',
            header: 'Investigation',
            sortValue: (t) => t.testReference,
            render: (t) => (
              <Link to={`/field/${t.id}`} className="group block">
                <div className="font-mono text-xs font-semibold text-brand-700 group-hover:underline">{t.testReference}</div>
                <div className="font-medium text-slate-900">{t.testTypeName}</div>
              </Link>
            )
          },
          {
            key: 'loc',
            header: 'Location / Borehole',
            render: (t) => (
              <div className="text-sm">
                {t.locationName}
                {t.boreholeReference && <div className="font-mono text-xs text-slate-500">{t.boreholeReference}</div>}
              </div>
            )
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
        <FieldTestCreateModal
          fixedProjectId={projectId}
          onClose={() => setCreating(false)}
          onCreated={(created) => {
            setCreating(false)
            reload()
            onChanged()
            navigate(`/field/${created.id}`)
          }}
        />
      )}
    </>
  )
}
