import { useEffect, useState } from 'react'
import { Loader2, Save } from 'lucide-react'
import type { AppSettings } from '@shared/types'
import { call } from '../api'
import { Alert, Field, PageHeader, Spinner, useToast } from '../components/ui'

export function SettingsPage() {
  const toast = useToast()
  const [s, setS] = useState<AppSettings | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  useEffect(() => { call<AppSettings>('settings:get').then(setS).catch((e) => setErr(e.message)) }, [])
  if (!s) return err ? <Alert>{err}</Alert> : <Spinner />
  const num = (k: keyof AppSettings) => (e: React.ChangeEvent<HTMLInputElement>) => setS({ ...s, [k]: Number(e.target.value) })
  const save = async () => {
    setBusy(true)
    setErr(null)
    try {
      setS(await call<AppSettings>('settings:update', s))
      toast('success', 'Settings saved')
    } catch (e) {
      setErr((e as Error).message)
    }
    setBusy(false)
  }
  return (
    <>
      <PageHeader title="Settings" subtitle="Laboratory identity, security and backup policy" actions={<button className="btn-primary" onClick={save} disabled={busy}>{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />} Save settings</button>} />
      {err && <div className="mb-4"><Alert>{err}</Alert></div>}
      <div className="grid max-w-3xl gap-5">
        <section className="card space-y-3 p-5">
          <h2 className="font-semibold">Laboratory</h2>
          <Field label="Laboratory name" hint="Used for branding on reports"><input className="input" value={s.laboratoryName} onChange={(e) => setS({ ...s, laboratoryName: e.target.value })} /></Field>
          <Field label="Address"><textarea className="input" rows={2} value={s.laboratoryAddress} onChange={(e) => setS({ ...s, laboratoryAddress: e.target.value })} /></Field>
        </section>
        <section className="card space-y-3 p-5">
          <h2 className="font-semibold">Security</h2>
          <Field label="Idle session timeout (minutes)"><input className="input w-40" type="number" min={5} max={480} value={s.sessionTimeoutMinutes} onChange={num('sessionTimeoutMinutes')} /></Field>
        </section>
        <section className="card space-y-3 p-5">
          <h2 className="font-semibold">Automatic backup</h2>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={s.autoBackupEnabled} onChange={(e) => setS({ ...s, autoBackupEnabled: e.target.checked })} /> Enable automatic backups</label>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Interval (hours)"><input className="input" type="number" min={1} max={168} value={s.autoBackupIntervalHours} onChange={num('autoBackupIntervalHours')} /></Field>
            <Field label="Automatic backups to keep"><input className="input" type="number" min={1} max={100} value={s.backupRetentionCount} onChange={num('backupRetentionCount')} /></Field>
          </div>
        </section>
      </div>
    </>
  )
}
