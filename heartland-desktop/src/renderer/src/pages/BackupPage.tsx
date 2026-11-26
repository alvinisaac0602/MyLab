import { useCallback, useEffect, useState } from 'react'
import { DatabaseBackup, FolderOpen, Loader2, RotateCcw, ShieldCheck } from 'lucide-react'
import type { BackupRecord } from '@shared/types'
import { call } from '../api'
import { DataTable } from '../components/DataTable'
import { Alert, ConfirmDialog, PageHeader, Spinner, StatusBadge, fmtDate, useToast } from '../components/ui'
import { useAuth } from '../auth'

const kb = (n: number) => (n > 1_048_576 ? `${(n / 1_048_576).toFixed(1)} MB` : `${Math.ceil(n / 1024)} KB`)

export function BackupPage() {
  const toast = useToast()
  const { logout } = useAuth()
  const [rows, setRows] = useState<BackupRecord[] | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [restore, setRestore] = useState<BackupRecord | null>(null)
  const load = useCallback(() => call<BackupRecord[]>('backup:list').then(setRows).catch((e) => setErr(e.message)), [])
  useEffect(() => { void load() }, [load])

  const create = async () => {
    setBusy(true)
    setErr(null)
    try {
      await call('backup:create')
      toast('success', 'Backup created and verified')
    } catch (e) {
      setErr((e as Error).message)
    }
    setBusy(false)
    void load()
  }
  const verify = async (b: BackupRecord) => {
    try {
      const r = await call<{ ok: boolean; detail: string }>('backup:verify', { id: b.id })
      toast(r.ok ? 'success' : 'error', r.ok ? `${b.fileName}: verified` : `${b.fileName}: ${r.detail}`)
    } catch (e) {
      toast('error', (e as Error).message)
    }
  }

  if (!rows) return err ? <Alert>{err}</Alert> : <Spinner />
  return (
    <>
      <PageHeader
        title="Backup and Restore"
        subtitle="Consistent online snapshots, verified by integrity check and SHA-256"
        actions={
          <>
            <button className="btn-secondary" onClick={() => void call('backup:revealFolder')}><FolderOpen className="h-4 w-4" /> Open folder</button>
            <button className="btn-primary" onClick={create} disabled={busy}>{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <DatabaseBackup className="h-4 w-4" />} Back up now</button>
          </>
        }
      />
      {err && <div className="mb-4"><Alert>{err}</Alert></div>}
      <div className="mb-4"><Alert kind="info">Heartland is a standalone workstation database. Do not place the data folder on a network share or open it from several computers. Copy verified backups to external media regularly.</Alert></div>
      <DataTable
        rows={rows}
        rowKey={(r) => r.id}
        emptyTitle="No backups yet"
        emptyHint="Create the first backup now. Automatic backups follow the policy in Settings."
        columns={[
          { key: 'at', header: 'Created', render: (r) => <span className="whitespace-nowrap">{fmtDate(r.createdAt)}</span> },
          { key: 'k', header: 'Type', render: (r) => <StatusBadge tone={r.kind === 'MANUAL' ? 'blue' : r.kind === 'AUTOMATIC' ? 'slate' : 'amber'}>{r.kind.replace('_', ' ').toLowerCase()}</StatusBadge> },
          { key: 'f', header: 'File', render: (r) => <div><div className="font-mono text-xs">{r.fileName}</div><div className="font-mono text-[10px] text-slate-400">sha256 {r.sha256.slice(0, 16)}…</div></div> },
          { key: 's', header: 'Size', render: (r) => kb(r.sizeBytes) },
          { key: 'st', header: 'Status', render: (r) => (!r.fileExists ? <StatusBadge tone="red">File missing</StatusBadge> : <StatusBadge tone={r.status === 'VERIFIED' ? 'green' : 'red'}>{r.status.toLowerCase()}</StatusBadge>) },
          {
            key: 'a', header: '', className: 'text-right', render: (r) => (
              <div className="flex justify-end gap-1">
                <button className="btn-secondary btn-sm" disabled={!r.fileExists} onClick={() => void verify(r)}><ShieldCheck className="h-3.5 w-3.5" /> Verify</button>
                <button className="btn-secondary btn-sm" disabled={!r.fileExists || r.status !== 'VERIFIED'} onClick={() => setRestore(r)}><RotateCcw className="h-3.5 w-3.5" /> Restore</button>
              </div>
            )
          }
        ]}
      />
      {restore && (
        <ConfirmDialog
          title="Restore backup"
          danger
          confirmLabel="Restore and sign out"
          message={<>All data changed since <b>{fmtDate(restore.createdAt)}</b> will be replaced. A safety snapshot of the current state is taken first. You will be signed out afterwards.</>}
          onCancel={() => setRestore(null)}
          onConfirm={async () => {
            await call('backup:restore', { id: restore.id, confirm: true })
            setRestore(null)
            await logout()
          }}
        />
      )}
    </>
  )
}
