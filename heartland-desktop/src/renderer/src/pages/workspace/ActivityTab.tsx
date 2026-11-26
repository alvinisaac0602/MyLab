import type { AuditEntry } from '@shared/types'
import { call } from '../../api'
import { useAsync } from '../../hooks'
import { DataTable } from '../../components/DataTable'
import { Alert, Spinner, fmtDate } from '../../components/ui'

export function ActivityTab({ projectId }: { projectId: number }) {
  const { data, error } = useAsync(
    () => call<AuditEntry[]>('projects:activity', { projectId, limit: 200, offset: 0 }),
    [projectId]
  )
  if (error) return <Alert>{error}</Alert>
  if (!data) return <Spinner />

  return (
    <DataTable
      rows={data}
      rowKey={(r) => r.id}
      pageSize={20}
      searchText={(r) => `${r.username ?? ''} ${r.action} ${r.entityType ?? ''} ${r.reason ?? ''}`}
      emptyTitle="No recorded activity yet"
      columns={[
        { key: 'at', header: 'When', render: (r) => <span className="whitespace-nowrap text-xs">{fmtDate(r.createdAt)}</span> },
        { key: 'u', header: 'User', render: (r) => r.username ?? 'system' },
        { key: 'a', header: 'Action', render: (r) => <span className="font-mono text-xs text-brand-700">{r.action}</span> },
        {
          key: 'e',
          header: 'Record',
          render: (r) => (r.entityType ? `${r.entityType}${r.entityId ? ` #${r.entityId}` : ''}` : '—')
        },
        {
          key: 'c',
          header: 'Details',
          render: (r) => (
            <div className="max-w-md break-words text-xs text-slate-600">
              {r.previousValue && (
                <div>
                  <span className="text-slate-400">before:</span> {r.previousValue}
                </div>
              )}
              {r.newValue && (
                <div>
                  <span className="text-slate-400">after:</span> {r.newValue}
                </div>
              )}
              {r.reason && (
                <div>
                  <span className="text-slate-400">reason:</span> {r.reason}
                </div>
              )}
            </div>
          )
        }
      ]}
    />
  )
}
