import { useState, type FormEvent } from 'react'
import { Loader2, Play } from 'lucide-react'
import { call } from '../api'
import { useAuth } from '../auth'
import { useLaboratory } from '../labProfile'
import { MyLabLogo } from '../components/MyLabLogo'
import { Alert, Field, PasswordInput, useToast } from '../components/ui'

function Shell({ title, subtitle, children }: { title: string; subtitle: string; children: React.ReactNode }) {
  const { envInfo, publicIdentity } = useLaboratory()
  const activeLabName = publicIdentity?.name?.trim()

  return (
    <div className="flex h-full flex-col bg-gradient-to-br from-navy-900 to-navy-700">
      <div className="titlebar-drag flex h-[36px] shrink-0 items-center justify-between border-b border-navy-800 bg-navy-900 pl-3.5 pr-[144px] text-slate-200 select-none">
        <div className="flex items-center gap-2">
          <div className="flex h-5 w-5 items-center justify-center rounded bg-brand-600 text-white">
            <MyLabLogo className="h-3.5 w-3.5" />
          </div>
          <span className="text-[12px] font-semibold text-white">MyLab – Laboratory Management System</span>
          {envInfo?.isDemoMode && (
            <span className="rounded bg-amber-500/20 px-1.5 py-0 text-[10px] font-bold text-amber-300">
              DEMO ENVIRONMENT
            </span>
          )}
        </div>
      </div>
      <div className="flex flex-1 items-center justify-center p-6 overflow-y-auto">
        <div className="card w-full max-w-md p-8">
          <div className="mb-5 flex items-center gap-3">
            {publicIdentity?.logoDataUrl ? (
              <img
                src={publicIdentity.logoDataUrl}
                alt={activeLabName || 'Laboratory'}
                className="h-11 w-11 rounded-lg border border-slate-200 bg-white object-contain p-1"
              />
            ) : (
              <div className="flex h-11 w-11 items-center justify-center rounded-lg bg-brand-600 text-white">
                <MyLabLogo className="h-6 w-6" />
              </div>
            )}
            <div className="min-w-0">
              <div className="text-lg font-semibold leading-tight text-slate-900">
                MyLab <span className="text-sm font-medium text-brand-700">LIMS</span>
              </div>
              <div className="truncate text-xs text-slate-500">
                {activeLabName ? `Active Lab: ${activeLabName}` : 'Laboratory Management System'}
              </div>
            </div>
          </div>
          <h1 className="text-lg font-semibold">{title}</h1>
          <p className="mb-4 text-sm text-slate-500">{subtitle}</p>
          {children}
        </div>
      </div>
    </div>
  )
}

export function LoginPage() {
  const { login, notice } = useAuth()
  const { envInfo } = useLaboratory()
  const toast = useToast()
  const [u, setU] = useState('')
  const [p, setP] = useState('')
  const [err, setErr] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [launchingDemo, setLaunchingDemo] = useState(false)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setBusy(true)
    setErr(null)
    try {
      await login(u, p)
    } catch (x) {
      setErr((x as Error).message)
      setBusy(false)
    }
  }

  const launchDemo = async () => {
    setLaunchingDemo(true)
    try {
      await call('demo:launch')
      toast('success', 'Launched isolated MyLab demonstration window')
    } catch (x) {
      toast('error', (x as Error).message)
    } finally {
      setLaunchingDemo(false)
    }
  }

  return (
    <Shell title="Sign in" subtitle="Sign in to your laboratory account.">
      <form className="space-y-4" onSubmit={submit}>
        {notice && <Alert kind="info">{notice}</Alert>}
        {envInfo?.isDemoMode && (
          <Alert kind="info">
            Clean demonstration environment using synthetic data only. Sign in with demo credentials:{' '}
            <span className="font-mono font-semibold">demo / DemoLab2026!</span>
          </Alert>
        )}
        <Field label="Username"><input className="input" value={u} onChange={(e) => setU(e.target.value)} autoFocus autoComplete="username" /></Field>
        <Field label="Password"><PasswordInput value={p} onChange={(e) => setP(e.target.value)} autoComplete="current-password" /></Field>
        {err && <Alert>{err}</Alert>}
        <button className="btn-primary w-full" disabled={busy || !u || !p}>
          {busy && <Loader2 className="h-4 w-4 animate-spin" />} Sign in
        </button>
      </form>
      {!envInfo?.isDemoMode && (
        <div className="mt-5 border-t border-slate-200 pt-4 text-center">
          <button
            type="button"
            disabled={launchingDemo}
            onClick={() => void launchDemo()}
            className="btn-secondary btn-sm w-full justify-center"
          >
            {launchingDemo ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Play className="h-3.5 w-3.5" />}
            Open Clean Demo Environment
          </button>
          <p className="mt-1.5 text-[11px] text-slate-400">
            Launches a separate MyLab sandbox with synthetic laboratory data. Production records stay untouched.
          </p>
        </div>
      )}
    </Shell>
  )
}

export function SetupPage() {
  const { setup } = useAuth()
  const [f, setF] = useState({ fullName: '', username: '', email: '', password: '', confirm: '' })
  const [err, setErr] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value })
  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (f.password !== f.confirm) return setErr('Passwords do not match')
    setBusy(true)
    setErr(null)
    try {
      await setup({ fullName: f.fullName, username: f.username, email: f.email, password: f.password })
    } catch (x) {
      setErr((x as Error).message)
      setBusy(false)
    }
  }
  return (
    <Shell title="Welcome - first-time setup" subtitle="Create the initial Director account. There are no default credentials.">
      <form className="space-y-3" onSubmit={submit}>
        <Field label="Full name"><input className="input" value={f.fullName} onChange={set('fullName')} autoFocus /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Username"><input className="input" value={f.username} onChange={set('username')} autoComplete="username" /></Field>
          <Field label="Email (optional)"><input className="input" value={f.email} onChange={set('email')} /></Field>
        </div>
        <Field label="Password" hint="At least 10 characters with upper-case, lower-case and a digit"><PasswordInput value={f.password} onChange={set('password')} autoComplete="new-password" /></Field>
        <Field label="Confirm password"><PasswordInput value={f.confirm} onChange={set('confirm')} autoComplete="new-password" /></Field>
        {err && <Alert>{err}</Alert>}
        <button className="btn-primary w-full" disabled={busy}>
          {busy && <Loader2 className="h-4 w-4 animate-spin" />} Create Director account
        </button>
      </form>
    </Shell>
  )
}
