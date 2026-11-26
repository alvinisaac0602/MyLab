import { useCallback, useEffect, useState } from 'react'
import { Activity, DatabaseBackup, Download, FolderOpen, Loader2, RotateCcw, ShieldCheck, Upload } from 'lucide-react'
import type { BackupRecord, SystemDiagnostics } from '@shared/types'
import { call } from '../api'
import { DataTable } from '../components/DataTable'
import { Alert, ConfirmDialog, PageHeader, Spinner, StatusBadge, fmtDate, useToast } from '../components/ui'
import { useAuth } from '../auth'

const fmtBytes = (n: number) =>
  n >= 1_048_576 ? `${(n / 1_048_576).toFixed(1)} MB` : `${Math.max(1, Math.ceil(n / 1024))} KB`

export function BackupPage() {
  const toast = useToast()
  const { logout } = useAuth()
  const [rows, setRows] = useState<BackupRecord[] | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [restore, setRestore] = useState<BackupRecord | null>(null)
  const [confirmImport, setConfirmImport] = useState(false)
  const [diag, setDiag] = useState<SystemDiagnostics | null>(null)
  const [diagBusy, setDiagBusy] = useState(false)
  const [diagErr, setDiagErr] = useState<string | null>(null)

  const load = useCallback(() => call<BackupRecord[]>('backup:list').then(setRows).catch((e) => setErr(e.message)), [])
  useEffect(() => {
    void load()
  }, [load])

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

  const exportBackup = async (b: BackupRecord) => {
    try {
      const res = await call<{ exported: boolean; path?: string }>('backup:export', { id: b.id })
      if (res.exported) toast('success', `Exported backup to ${res.path ?? 'selected path'}`)
    } catch (e) {
      toast('error', (e as Error).message)
    }
  }

  const runDiagnostics = async () => {
    setDiagBusy(true)
    setDiagErr(null)
    try {
      setDiag(await call<SystemDiagnostics>('system:diagnostics'))
    } catch (e) {
      setDiagErr((e as Error).message)
    } finally {
      setDiagBusy(false)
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
            <button className="btn-secondary" onClick={() => void call('backup:revealFolder')}>
              <FolderOpen className="h-4 w-4" /> Open folder
            </button>
            <button className="btn-secondary" onClick={() => setConfirmImport(true)}>
              <Upload className="h-4 w-4" /> Import & Restore…
            </button>
            <button className="btn-primary" onClick={create} disabled={busy}>
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <DatabaseBackup className="h-4 w-4" />} Back up now
            </button>
          </>
        }
      />
      {err && (
        <div className="mb-4">
          <Alert>{err}</Alert>
        </div>
      )}
      <div className="mb-4">
        <Alert kind="info">
          Heartland is a standalone workstation database. Do not place the data folder on a network share or open it from several computers. Copy verified backups to external media regularly.
        </Alert>
      </div>
      <DataTable
        rows={rows}
        rowKey={(r) => r.id}
        emptyTitle="No backups yet"
        emptyHint="Create the first backup now. Automatic backups follow the policy in Settings."
        columns={[
          { key: 'at', header: 'Created', render: (r) => <span className="whitespace-nowrap">{fmtDate(r.createdAt)}</span> },
          {
            key: 'k',
            header: 'Type',
            render: (r) => (
              <StatusBadge tone={r.kind === 'MANUAL' ? 'blue' : r.kind === 'AUTOMATIC' ? 'slate' : 'amber'}>
                {r.kind.replace('_', ' ').toLowerCase()}
              </StatusBadge>
            )
          },
          {
            key: 'f',
            header: 'File',
            render: (r) => (
              <div>
                <div className="font-mono text-xs">{r.fileName}</div>
                <div className="font-mono text-[10px] text-slate-400">sha256 {r.sha256.slice(0, 16)}…</div>
              </div>
            )
          },
          { key: 's', header: 'Size', render: (r) => fmtBytes(r.sizeBytes) },
          {
            key: 'st',
            header: 'Status',
            render: (r) =>
              !r.fileExists ? (
                <StatusBadge tone="red">File missing</StatusBadge>
              ) : (
                <StatusBadge tone={r.status === 'VERIFIED' ? 'green' : 'red'}>{r.status.toLowerCase()}</StatusBadge>
              )
          },
          {
            key: 'a',
            header: '',
            className: 'text-right',
            render: (r) => (
              <div className="flex justify-end gap-1">
                <button className="btn-secondary btn-sm" disabled={!r.fileExists} onClick={() => void verify(r)}>
                  <ShieldCheck className="h-3.5 w-3.5" /> Verify
                </button>
                <button
                  className="btn-secondary btn-sm"
                  disabled={!r.fileExists || r.status !== 'VERIFIED'}
                  onClick={() => void exportBackup(r)}
                >
                  <Download className="h-3.5 w-3.5" /> Export
                </button>
                <button
                  className="btn-secondary btn-sm"
                  disabled={!r.fileExists || r.status !== 'VERIFIED'}
                  onClick={() => setRestore(r)}
                >
                  <RotateCcw className="h-3.5 w-3.5" /> Restore
                </button>
              </div>
            )
          }
        ]}
      />

      <div className="card mt-5 p-4">
        <div className="mb-3 flex items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
              <Activity className="h-4 w-4 text-brand-600" /> System Health & Diagnostics
            </div>
            <p className="text-xs text-slate-500">
              Run full database integrity, foreign-key, hash-chain audit, attachment, and PDF report verification on demand.
            </p>
          </div>
          <button className="btn-secondary" disabled={diagBusy} onClick={() => void runDiagnostics()}>
            {diagBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <ShieldCheck className="h-4 w-4" />} Run Diagnostics
          </button>
        </div>

        {diagErr && <Alert>{diagErr}</Alert>}

        {diag && (
          <div className="space-y-3 text-sm">
            <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
              <div className="rounded border border-slate-200 p-3">
                <div className="text-xs text-slate-500">SQLite Integrity</div>
                <div className="mt-1 flex items-center gap-2">
                  <StatusBadge tone={diag.databaseIntegrity.ok ? 'green' : 'red'}>
                    {diag.databaseIntegrity.ok ? 'OK' : 'Failed'}
                  </StatusBadge>
                  <span className="truncate text-xs text-slate-600">{diag.databaseIntegrity.detail}</span>
                </div>
              </div>
              <div className="rounded border border-slate-200 p-3">
                <div className="text-xs text-slate-500">Foreign Keys</div>
                <div className="mt-1 flex items-center gap-2">
                  <StatusBadge tone={diag.foreignKeys.ok ? 'green' : 'red'}>
                    {diag.foreignKeys.ok ? 'Valid' : `${diag.foreignKeys.violationCount} violation(s)`}
                  </StatusBadge>
                  <span className="text-xs text-slate-600">Schema v{diag.schemaVersion}</span>
                </div>
              </div>
              <div className="rounded border border-slate-200 p-3">
                <div className="text-xs text-slate-500">Audit Hash-Chain</div>
                <div className="mt-1 flex items-center gap-2">
                  <StatusBadge tone={diag.auditChain.valid ? 'green' : 'red'}>
                    {diag.auditChain.valid ? 'Intact' : 'Broken'}
                  </StatusBadge>
                  <span className="text-xs text-slate-600">{diag.auditChain.checked} entries</span>
                </div>
                {diag.auditChain.detail && <div className="mt-1 text-xs text-red-600">{diag.auditChain.detail}</div>}
              </div>
              <div className="rounded border border-slate-200 p-3">
                <div className="text-xs text-slate-500">Attachments Checksums</div>
                <div className="mt-1 flex items-center gap-2">
                  <StatusBadge
                    tone={diag.attachments.missing === 0 && diag.attachments.corrupted === 0 ? 'green' : 'red'}
                  >
                    {diag.attachments.verified}/{diag.attachments.total} verified
                  </StatusBadge>
                  {(diag.attachments.missing > 0 || diag.attachments.corrupted > 0) && (
                    <span className="text-xs text-red-600">
                      {diag.attachments.missing} missing, {diag.attachments.corrupted} corrupted
                    </span>
                  )}
                </div>
              </div>
              <div className="rounded border border-slate-200 p-3">
                <div className="text-xs text-slate-500">Report PDFs Checksums</div>
                <div className="mt-1 flex items-center gap-2">
                  <StatusBadge tone={diag.reports.missing === 0 && diag.reports.corrupted === 0 ? 'green' : 'red'}>
                    {diag.reports.verified}/{diag.reports.totalRevisions} verified
                  </StatusBadge>
                  {(diag.reports.missing > 0 || diag.reports.corrupted > 0) && (
                    <span className="text-xs text-red-600">
                      {diag.reports.missing} missing, {diag.reports.corrupted} corrupted
                    </span>
                  )}
                </div>
              </div>
              <div className="rounded border border-slate-200 p-3">
                <div className="text-xs text-slate-500">Storage Breakdown</div>
                <div className="mt-1 text-xs text-slate-700">
                  Total {fmtBytes(diag.storageBytes.total)} · DB {fmtBytes(diag.storageBytes.database)} · Backups{' '}
                  {fmtBytes(diag.storageBytes.backups)} · Files{' '}
                  {fmtBytes(diag.storageBytes.attachments + diag.storageBytes.reports)}
                </div>
              </div>
            </div>
            <div className="text-xs text-slate-400">
              Checked {fmtDate(diag.checkedAt)} · Heartland v{diag.runtime.appVersion} · Node {diag.runtime.nodeVersion} ·{' '}
              {diag.runtime.platform}
            </div>
          </div>
        )}
      </div>

      {restore && (
        <ConfirmDialog
          title="Restore backup"
          danger
          confirmLabel="Restore and sign out"
          message={
            <>
              All data changed since <b>{fmtDate(restore.createdAt)}</b> will be replaced. A safety snapshot of the current state is taken first. You will be signed out afterwards.
            </>
          }
          onCancel={() => setRestore(null)}
          onConfirm={async () => {
            await call('backup:restore', { id: restore.id, confirm: true })
            setRestore(null)
            await logout()
          }}
        />
      )}

      {confirmImport && (
        <ConfirmDialog
          title="Import and restore external backup"
          danger
          confirmLabel="Choose .sqlite file"
          message="You will select an external .sqlite backup file. Heartland will verify its integrity, automatically take a pre-restore safety snapshot of your current data, replace the live database, and sign you out."
          onCancel={() => setConfirmImport(false)}
          onConfirm={async () => {
            const res = await call<{ restored: boolean }>('backup:importRestore')
            setConfirmImport(false)
            if (res.restored) await logout()
          }}
        />
      )}
    </>
  )
}
