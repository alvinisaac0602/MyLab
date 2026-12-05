import { useEffect, useMemo, useState } from 'react'
import {
  CheckCircle2,
  CloudOff,
  Download,
  History,
  Info,
  Loader2,
  Play,
  RefreshCw,
  RotateCcw,
  Save,
  ShieldCheck,
  Wifi
} from 'lucide-react'
import type { AppSettings } from '@shared/types'
import type { MigrationRunRecord, UpdateHistoryRecord, UpdateStatus } from '@shared/updates'
import { call } from '../api'
import { useAuth } from '../auth'
import { useLaboratory } from '../labProfile'
import { useUpdates } from '../updates'
import { Alert, ConfirmDialog, Field, PageHeader, Spinner, StatusBadge, fmtDate, useToast } from '../components/ui'
import { LaboratoryProfileManager } from '../components/LaboratoryProfileManager'
import { SignatureStampManager } from '../components/SignatureStampManager'

function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 MB'
  const mb = bytes / (1024 * 1024)
  return mb >= 1 ? `${mb.toFixed(1)} MB` : `${Math.round(bytes / 1024)} KB`
}

function formatSpeed(bps: number): string {
  if (!bps || bps <= 0) return ''
  const mb = bps / (1024 * 1024)
  return mb >= 1 ? `${mb.toFixed(2)} MB/s` : `${Math.round(bps / 1024)} KB/s`
}

const STATUS_BADGE: Record<UpdateStatus, { label: string; tone: 'green' | 'blue' | 'amber' | 'red' | 'slate' }> = {
  IDLE: { label: 'Ready', tone: 'slate' },
  OFFLINE: { label: 'Offline (queued)', tone: 'amber' },
  CHECKING: { label: 'Checking…', tone: 'blue' },
  UPDATE_AVAILABLE: { label: 'Update available', tone: 'amber' },
  UP_TO_DATE: { label: 'Up to date', tone: 'green' },
  DOWNLOADING: { label: 'Downloading', tone: 'blue' },
  DOWNLOADED: { label: 'Ready to install', tone: 'green' },
  ERROR: { label: 'Update error', tone: 'red' },
  DISABLED_IN_DEV: { label: 'Development mode', tone: 'slate' }
}

export function SettingsPage() {
  const { can } = useAuth()
  const { envInfo, reload: reloadLab } = useLaboratory()
  const canManage = can('settings.manage')
  const toast = useToast()
  const {
    state: updateState,
    busy: updateBusy,
    hasUnsavedWork,
    unsavedLabels,
    setUnsavedWork,
    checkForUpdates,
    downloadUpdate,
    installAndRestart
  } = useUpdates()

  const [s, setS] = useState<AppSettings | null>(null)
  const [savedSnapshot, setSavedSnapshot] = useState<string>('')
  const [err, setErr] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [history, setHistory] = useState<UpdateHistoryRecord[]>([])
  const [migrations, setMigrations] = useState<MigrationRunRecord[]>([])
  const [showMigrations, setShowMigrations] = useState(false)
  const [confirmInstall, setConfirmInstall] = useState(false)

  const loadHistory = () => {
    void call<UpdateHistoryRecord[]>('updates:history').then(setHistory).catch(() => {})
    void call<MigrationRunRecord[]>('updates:migrationHistory').then(setMigrations).catch(() => {})
  }

  const reloadSettings = () => {
    void call<AppSettings>('settings:get')
      .then((loaded) => {
        setS(loaded)
        setSavedSnapshot(JSON.stringify(loaded))
      })
      .catch(() => {})
  }

  useEffect(() => {
    call<AppSettings>('settings:get')
      .then((loaded) => {
        setS(loaded)
        setSavedSnapshot(JSON.stringify(loaded))
      })
      .catch((e) => setErr((e as Error).message))
    loadHistory()
  }, [])

  useEffect(() => {
    if (updateState) loadHistory()
  }, [updateState?.status, updateState?.lastCheckedAt])

  const isSettingsDirty = useMemo(() => {
    if (!s || !savedSnapshot) return false
    return JSON.stringify(s) !== savedSnapshot
  }, [s, savedSnapshot])

  useEffect(() => {
    setUnsavedWork('settings-form', isSettingsDirty, 'Settings form')
    return () => setUnsavedWork('settings-form', false)
  }, [isSettingsDirty, setUnsavedWork])

  if (!s) return err ? <Alert>{err}</Alert> : <Spinner />

  const num = (k: keyof AppSettings) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setS({ ...s, [k]: Number(e.target.value) })

  const save = async () => {
    if (!canManage) return
    setBusy(true)
    setErr(null)
    try {
      const saved = await call<AppSettings>('settings:update', s)
      setS(saved)
      setSavedSnapshot(JSON.stringify(saved))
      toast('success', 'Settings saved')
    } catch (e) {
      setErr((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const badge = updateState ? STATUS_BADGE[updateState.status] : STATUS_BADGE.IDLE
  const pct = Math.round(updateState?.downloadProgress?.percent ?? 0)

  return (
    <>
      <PageHeader
        title="Settings & Updates"
        subtitle={
          canManage
            ? 'Application updates, laboratory identity, security and backup policy'
            : 'Application software updates and release history'
        }
        actions={
          canManage ? (
            <button className="btn-primary" onClick={save} disabled={busy}>
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />} Save settings
            </button>
          ) : undefined
        }
      />

      {err && (
        <div className="mb-4">
          <Alert>{err}</Alert>
        </div>
      )}

      <div className="grid max-w-4xl gap-5">
        {/* Application Updates Section */}
        <section className="card space-y-4 p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-base font-semibold text-slate-900">Application Updates</h2>
                <StatusBadge tone={badge.tone}>{badge.label}</StatusBadge>
                <StatusBadge tone={updateState?.channel === 'beta' ? 'amber' : 'blue'}>
                  {updateState?.channel === 'beta' ? 'Beta Channel' : 'Stable Channel'}
                </StatusBadge>
                <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">
                  {updateState?.isOnline !== false ? (
                    <>
                      <Wifi className="h-3 w-3 text-emerald-600" /> Online
                    </>
                  ) : (
                    <>
                      <CloudOff className="h-3 w-3 text-amber-600" /> Offline
                    </>
                  )}
                </span>
              </div>
              <p className="mt-1 text-xs text-slate-500">
                Source: <span className="font-mono">{updateState?.feedSource || 'GitHub Releases (alvinisaac0602/MyLab)'}</span>
              </p>
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                className="btn-secondary btn-sm"
                disabled={updateBusy || updateState?.status === 'CHECKING' || updateState?.status === 'DOWNLOADING'}
                onClick={() => void checkForUpdates()}
              >
                <RefreshCw className={`h-3.5 w-3.5 ${updateState?.status === 'CHECKING' ? 'animate-spin' : ''}`} /> Check for
                Updates
              </button>

              {(updateState?.status === 'UPDATE_AVAILABLE' ||
                (updateState?.status === 'ERROR' && !!updateState?.latestVersion)) && (
                <button
                  type="button"
                  className="btn-primary btn-sm"
                  disabled={updateBusy || !updateState.minSchemaCompatible}
                  onClick={() => void downloadUpdate()}
                >
                  <Download className="h-3.5 w-3.5" />{' '}
                  {updateState.status === 'ERROR' ? 'Retry Download' : 'Download Update'}
                </button>
              )}

              {updateState?.canInstallNow && (
                <button
                  type="button"
                  className="btn-primary btn-sm bg-emerald-600 hover:bg-emerald-700"
                  disabled={updateBusy}
                  onClick={() => setConfirmInstall(true)}
                >
                  <RotateCcw className="h-3.5 w-3.5" /> Install and Restart
                </button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
              <div className="text-[11px] font-medium text-slate-500">Installed Version</div>
              <div className="mt-0.5 font-mono text-sm font-bold text-slate-900">
                v{updateState?.currentVersion ?? '0.1.0'}
              </div>
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
              <div className="text-[11px] font-medium text-slate-500">Latest Available</div>
              <div className="mt-0.5 font-mono text-sm font-bold text-brand-700">
                {updateState?.latestVersion ? `v${updateState.latestVersion}` : '—'}
              </div>
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 sm:col-span-2">
              <div className="text-[11px] font-medium text-slate-500">Last Successful Update Check</div>
              <div className="mt-0.5 text-xs font-medium text-slate-700">
                {updateState?.lastSuccessfulCheckAt
                  ? fmtDate(updateState.lastSuccessfulCheckAt)
                  : updateState?.checkQueuedOffline
                    ? 'Queued (waiting for internet)'
                    : 'Not checked yet'}
              </div>
            </div>
          </div>

          {updateState?.status === 'DOWNLOADING' && updateState.downloadProgress && (
            <div className="space-y-1.5 rounded-lg border border-blue-200 bg-blue-50/70 p-3">
              <div className="flex items-center justify-between text-xs font-medium text-blue-900">
                <span>Downloading MyLab v{updateState.latestVersion}…</span>
                <span className="font-mono">
                  {pct}% · {formatBytes(updateState.downloadProgress.transferred)} /{' '}
                  {formatBytes(updateState.downloadProgress.total)}{' '}
                  {formatSpeed(updateState.downloadProgress.bytesPerSecond)
                    ? `(${formatSpeed(updateState.downloadProgress.bytesPerSecond)})`
                    : ''}
                </span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-blue-200">
                <div className="h-full rounded-full bg-blue-600 transition-all" style={{ width: `${pct}%` }} />
              </div>
            </div>
          )}

          {updateState?.status === 'ERROR' && updateState.error && <Alert kind="error">{updateState.error}</Alert>}
          {updateState && !updateState.minSchemaCompatible && updateState.compatibilityNote && (
            <Alert kind="warning">{updateState.compatibilityNote}</Alert>
          )}
          {updateState?.canInstallNow && (
            <Alert kind="warning">
              Update v{updateState.latestVersion} is ready. Active test measurements will never be interrupted—click{' '}
              <strong>Install and Restart</strong> when you are finished saving your work. An automatic database backup
              will run prior to restart.
            </Alert>
          )}

          {updateState?.releaseNotes && (
            <div className="rounded-lg border border-slate-200 bg-slate-50/80 p-3">
              <div className="mb-1 text-xs font-semibold text-slate-700">
                Release Notes {updateState.latestVersion ? `(v${updateState.latestVersion})` : ''}
              </div>
              <pre className="max-h-40 overflow-y-auto whitespace-pre-wrap font-sans text-xs leading-relaxed text-slate-700">
                {updateState.releaseNotes}
              </pre>
            </div>
          )}

          {/* Administrative Update Controls (Directors / settings.manage only) */}
          <div className="border-t border-slate-200 pt-3">
            <div className="mb-2 flex items-center justify-between">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-600">
                Update Policy &amp; Release Channel
              </h3>
              {!canManage && (
                <span className="text-[11px] text-slate-500">Managed by Director / System Administrator</span>
              )}
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="flex items-center gap-2 text-sm text-slate-800">
                <input
                  type="checkbox"
                  disabled={!canManage}
                  checked={s.autoUpdateEnabled}
                  onChange={(e) => setS({ ...s, autoUpdateEnabled: e.target.checked })}
                />
                Enable automatic update checks
              </label>
              <label className="flex items-center gap-2 text-sm text-slate-800">
                <input
                  type="checkbox"
                  disabled={!canManage}
                  checked={s.autoDownloadUpdates}
                  onChange={(e) => setS({ ...s, autoDownloadUpdates: e.target.checked })}
                />
                Download updates in background
              </label>
              <Field label="Release Channel">
                <select
                  className="input"
                  disabled={!canManage}
                  value={s.updateChannel}
                  onChange={(e) => setS({ ...s, updateChannel: e.target.value as 'stable' | 'beta' })}
                >
                  <option value="stable">Stable (Recommended for laboratory workstations)</option>
                  <option value="beta">Beta / Testing (Pre-release builds)</option>
                </select>
              </Field>
              <Field
                label="Custom HTTPS Update Server (optional)"
                hint="Leave blank to use GitHub Releases (alvinisaac0602/MyLab)"
              >
                <input
                  className="input font-mono text-xs"
                  placeholder="https://updates.example.com/mylab"
                  disabled={!canManage}
                  value={s.customUpdateFeedUrl}
                  onChange={(e) => setS({ ...s, customUpdateFeedUrl: e.target.value })}
                />
              </Field>
            </div>
          </div>

          {/* Update History & Database Migration Log */}
          <div className="space-y-2 border-t border-slate-200 pt-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-600">
                <History className="h-3.5 w-3.5" /> Update History
              </div>
              <button
                type="button"
                className="text-xs font-medium text-brand-700 hover:underline"
                onClick={() => setShowMigrations((v) => !v)}
              >
                {showMigrations ? 'Hide' : 'Show'} Database Migration Safety Log ({migrations.length})
              </button>
            </div>

            {history.length === 0 ? (
              <p className="text-xs text-slate-500">No update events recorded yet.</p>
            ) : (
              <div className="max-h-48 overflow-y-auto rounded border border-slate-200">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 text-[11px] uppercase text-slate-500">
                    <tr>
                      <th className="px-2.5 py-1.5">Date</th>
                      <th className="px-2.5 py-1.5">Event</th>
                      <th className="px-2.5 py-1.5">Version</th>
                      <th className="px-2.5 py-1.5">Channel</th>
                      <th className="px-2.5 py-1.5">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {history.map((h) => (
                      <tr key={h.id}>
                        <td className="px-2.5 py-1.5 text-slate-500">{fmtDate(h.createdAt)}</td>
                        <td className="px-2.5 py-1.5 font-medium text-slate-800">
                          {h.eventType}
                          {h.errorMessage && <div className="text-[11px] text-red-600">{h.errorMessage}</div>}
                        </td>
                        <td className="px-2.5 py-1.5 font-mono">
                          v{h.fromVersion}
                          {h.toVersion ? ` → v${h.toVersion}` : ''}
                        </td>
                        <td className="px-2.5 py-1.5 uppercase">{h.channel}</td>
                        <td className="px-2.5 py-1.5">
                          <StatusBadge
                            tone={h.status === 'SUCCESS' ? 'green' : h.status === 'FAILED' ? 'red' : 'blue'}
                          >
                            {h.status}
                          </StatusBadge>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {showMigrations && (
              <div className="mt-2 rounded border border-slate-200 bg-slate-50/70 p-2.5">
                <div className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-slate-700">
                  <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" /> Schema Migration Runs (with Pre-Migration
                  Backup Verification)
                </div>
                {migrations.length === 0 ? (
                  <p className="text-xs text-slate-500">Database initialized cleanly at current version.</p>
                ) : (
                  <table className="w-full text-left text-xs">
                    <thead className="text-[11px] uppercase text-slate-500">
                      <tr>
                        <th className="px-2 py-1">Executed</th>
                        <th className="px-2 py-1">Upgrade</th>
                        <th className="px-2 py-1">App</th>
                        <th className="px-2 py-1">Integrity</th>
                        <th className="px-2 py-1">Pre-Migration Backup</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {migrations.map((m) => (
                        <tr key={m.id}>
                          <td className="px-2 py-1 text-slate-600">{fmtDate(m.executedAt)}</td>
                          <td className="px-2 py-1 font-mono font-semibold">
                            v{m.fromVersion} → v{m.toVersion}
                          </td>
                          <td className="px-2 py-1 font-mono">v{m.appVersion || '—'}</td>
                          <td className="px-2 py-1">
                            {m.integrityOk ? (
                              <span className="inline-flex items-center gap-1 text-emerald-700">
                                <CheckCircle2 className="h-3 w-3" /> {m.status}
                              </span>
                            ) : (
                              <span className="text-red-700">{m.status}</span>
                            )}
                          </td>
                          <td className="max-w-[220px] truncate px-2 py-1 font-mono text-[11px] text-slate-500" title={m.backupPath ?? ''}>
                            {m.backupPath ? m.backupPath.split(/[\\/]/).pop() : 'Fresh init'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            )}
          </div>
        </section>

        {/* Digital Signatures & Official Laboratory Stamp — personal signature available to all signed-in users; official stamp editable by Directors */}
      <SignatureStampManager
        laboratoryName={s.laboratoryName}
        laboratoryStampDataUrl={s.laboratoryStampDataUrl}
        canManageSettings={canManage}
        onSaveLaboratoryStamp={async (dataUrl) => {
          const updated = await call<AppSettings>('settings:update', {
            ...s,
            laboratoryStampDataUrl: dataUrl
          })
          setS(updated)
          setSavedSnapshot(JSON.stringify(updated))
          await reloadLab()
          toast('success', dataUrl ? 'Official laboratory stamp saved' : 'Official laboratory stamp removed')
        }}
      />

        {/* Laboratory Profile & Configuration */}
      <LaboratoryProfileManager canManage={canManage} onProfileChanged={reloadSettings} />

        {/* About MyLab & Clean Demo Launcher */}
      <section className="card space-y-3 p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="flex items-center gap-2 font-semibold text-slate-900">
              <Info className="h-4 w-4 text-brand-700" /> About MyLab – Laboratory Management System
            </h2>
            <p className="mt-1 text-xs text-slate-500">
              Commercial laboratory software platform for materials testing, QA review, equipment verification, and reporting. Each laboratory operates its own independent profile and data.
            </p>
          </div>
          {!envInfo?.isDemoMode && (
            <button
              type="button"
              className="btn-secondary btn-sm"
              onClick={() => {
                void call('demo:launch')
                  .then(() => toast('success', 'Launched isolated MyLab Demonstration Environment'))
                  .catch((e: unknown) => toast('error', e instanceof Error ? e.message : String(e)))
              }}
            >
              <Play className="h-3.5 w-3.5" /> Launch Clean Demo Environment
            </button>
          )}
        </div>
        <div className="grid grid-cols-1 gap-2 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs sm:grid-cols-3">
          <div>
            <span className="text-slate-500">Product:</span>{' '}
            <span className="font-semibold text-slate-900">MyLab v{updateState?.currentVersion ?? envInfo?.appVersion ?? '0.1.5'}</span>
          </div>
          <div>
            <span className="text-slate-500">Mode:</span>{' '}
            <span className="font-semibold text-slate-900">
              {envInfo?.isDemoMode ? 'Isolated Demonstration Sandbox' : 'Laboratory Workstation'}
            </span>
          </div>
          <div className="truncate">
            <span className="text-slate-500">Storage:</span>{' '}
            <span className="font-mono text-[11px] text-slate-700" title={envInfo?.dataDir}>
              {envInfo?.storageMode ?? 'local'}
            </span>
          </div>
        </div>
      </section>

        {/* Diagnostics & Support Logs — accessible to any signed-in user */}
      <section className="card space-y-3 p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-semibold text-slate-900">System Health &amp; Diagnostic Logs</h2>
            <p className="text-xs text-slate-500">
              Export sanitized startup, cache, database, and updater logs for technical support without including laboratory test records.
            </p>
          </div>
          <button
            type="button"
            className="btn-secondary btn-sm"
            onClick={() => {
              void call<{ saved: boolean; path?: string; linesIncluded?: number }>('diagnostics:exportLogs')
                .then((res) => {
                  if (res.saved) toast('success', `Saved diagnostic report (${res.linesIncluded ?? 0} log entries) to ${res.path}`)
                })
                .catch((e: unknown) => toast('error', e instanceof Error ? e.message : String(e)))
            }}
          >
            <Download className="h-3.5 w-3.5" /> Export Diagnostic Logs
          </button>
        </div>
      </section>

      {canManage && (
          <>
            <section className="card space-y-3 p-5">
              <h2 className="font-semibold">Security</h2>
              <Field label="Idle session timeout (minutes)">
                <input
                  className="input w-40"
                  type="number"
                  min={5}
                  max={480}
                  value={s.sessionTimeoutMinutes}
                  onChange={num('sessionTimeoutMinutes')}
                />
              </Field>
            </section>

            <section className="card space-y-3 p-5">
              <h2 className="font-semibold">Automatic backup</h2>
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={s.autoBackupEnabled}
                  onChange={(e) => setS({ ...s, autoBackupEnabled: e.target.checked })}
                />{' '}
                Enable automatic backups
              </label>
              <div className="grid grid-cols-2 gap-3">
                <Field label="Interval (hours)">
                  <input
                    className="input"
                    type="number"
                    min={1}
                    max={168}
                    value={s.autoBackupIntervalHours}
                    onChange={num('autoBackupIntervalHours')}
                  />
                </Field>
                <Field label="Automatic backups to keep">
                  <input
                    className="input"
                    type="number"
                    min={1}
                    max={100}
                    value={s.backupRetentionCount}
                    onChange={num('backupRetentionCount')}
                  />
                </Field>
              </div>
            </section>
          </>
        )}
      </div>

      {confirmInstall && (
        <ConfirmDialog
          title={`Install Update v${updateState?.latestVersion ?? ''} & Restart`}
          confirmLabel="Backup Database & Restart"
          message={
            hasUnsavedWork
              ? `Unsaved changes detected (${unsavedLabels.join(', ')}). Save or discard your work first before restarting.`
              : `MyLab will automatically create a verified pre-update SQLite backup, close the database cleanly, and restart to install v${updateState?.latestVersion ?? ''}. All laboratory projects and test records are preserved.`
          }
          onCancel={() => setConfirmInstall(false)}
          onConfirm={async () => {
            setConfirmInstall(false)
            await installAndRestart()
          }}
        />
      )}
    </>
  )
}
