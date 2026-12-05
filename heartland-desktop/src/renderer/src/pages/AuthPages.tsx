import { useState, type FormEvent } from 'react'
import { HeartPulse, Loader2 } from 'lucide-react'
import { useAuth } from '../auth'
import { Alert, Field, PasswordInput } from '../components/ui'

function Shell({ title, subtitle, children }: { title: string; subtitle: string; children: React.ReactNode }) {
  return (
    <div className="flex h-full flex-col bg-gradient-to-br from-navy-900 to-navy-700">
      <div className="titlebar-drag flex h-[36px] shrink-0 items-center gap-2 border-b border-navy-800 bg-navy-900 pl-3.5 pr-[144px] text-slate-200 select-none">
        <div className="flex h-5 w-5 items-center justify-center rounded bg-brand-600 text-white">
          <HeartPulse className="h-3.5 w-3.5" />
        </div>
        <span className="text-[12px] font-semibold text-white">Heartland LIMS</span>
      </div>
      <div className="flex flex-1 items-center justify-center p-6 overflow-y-auto">
        <div className="card w-full max-w-md p-8">
        <div className="mb-6 flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-lg bg-brand-600 text-white">
            <HeartPulse className="h-6 w-6" />
          </div>
          <div>
            <div className="text-lg font-semibold leading-tight">Heartland Desktop</div>
            <div className="text-xs text-slate-500">Civil Engineering Laboratory LIMS</div>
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
  const [u, setU] = useState('')
  const [p, setP] = useState('')
  const [err, setErr] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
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
  return (
    <Shell title="Sign in" subtitle="Use your Heartland account.">
      <form className="space-y-4" onSubmit={submit}>
        {notice && <Alert kind="info">{notice}</Alert>}
        <Field label="Username"><input className="input" value={u} onChange={(e) => setU(e.target.value)} autoFocus autoComplete="username" /></Field>
        <Field label="Password"><PasswordInput value={p} onChange={(e) => setP(e.target.value)} autoComplete="current-password" /></Field>
        {err && <Alert>{err}</Alert>}
        <button className="btn-primary w-full" disabled={busy || !u || !p}>
          {busy && <Loader2 className="h-4 w-4 animate-spin" />} Sign in
        </button>
      </form>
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
