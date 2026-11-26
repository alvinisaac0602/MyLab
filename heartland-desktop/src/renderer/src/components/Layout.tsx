import { useState } from 'react'
import { NavLink, Outlet } from 'react-router-dom'
import { HeartPulse, KeyRound, LogOut } from 'lucide-react'
import clsx from 'clsx'
import { useAuth } from '../auth'
import { NAV } from '../nav'
import { ROLE_LABELS } from '@shared/permissions'
import { call } from '../api'
import { Alert, Field, Modal, useToast } from './ui'

export function Sidebar() {
  const { can } = useAuth()
  const items = NAV.filter((n) => !n.anyOf || n.anyOf.some(can))
  return (
    <aside className="flex w-64 shrink-0 flex-col bg-navy-900 text-slate-300">
      <div className="flex items-center gap-2.5 px-5 py-5">
        <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-brand-500 text-white">
          <HeartPulse className="h-5 w-5" />
        </div>
        <div>
          <div className="text-base font-semibold leading-tight text-white">Heartland</div>
          <div className="text-[11px] uppercase tracking-widest text-slate-400">Laboratory LIMS</div>
        </div>
      </div>
      <nav className="flex-1 space-y-0.5 overflow-y-auto px-3 pb-4">
        {items.map((n) => (
          <NavLink
            key={n.path}
            to={n.path}
            end={n.path === '/'}
            className={({ isActive }) =>
              clsx(
                'flex items-center gap-3 rounded-md px-3 py-2 text-sm transition-colors',
                isActive ? 'bg-navy-600 font-medium text-white' : 'hover:bg-navy-700 hover:text-white'
              )
            }
          >
            <n.icon className="h-4 w-4 shrink-0" />
            <span className="flex-1">{n.label}</span>
            {n.phase && <span className="rounded bg-navy-700 px-1.5 py-0.5 text-[10px] text-slate-400">Phase {n.phase}</span>}
          </NavLink>
        ))}
      </nav>
      <div className="border-t border-navy-700 px-5 py-3 text-[11px] text-slate-500">Offline · local workstation</div>
    </aside>
  )
}

function ChangePasswordModal({ onClose }: { onClose: () => void }) {
  const toast = useToast()
  const [cur, setCur] = useState('')
  const [next, setNext] = useState('')
  const [err, setErr] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const submit = async () => {
    setBusy(true)
    setErr(null)
    try {
      await call('auth:changePassword', { currentPassword: cur, newPassword: next })
      toast('success', 'Password changed')
      onClose()
    } catch (e) {
      setErr((e as Error).message)
      setBusy(false)
    }
  }
  return (
    <Modal
      title="Change password"
      onClose={onClose}
      footer={
        <>
          <button className="btn-secondary" onClick={onClose}>Cancel</button>
          <button className="btn-primary" disabled={busy || !cur || !next} onClick={submit}>Change password</button>
        </>
      }
    >
      <div className="space-y-3">
        <Field label="Current password"><input className="input" type="password" value={cur} onChange={(e) => setCur(e.target.value)} autoComplete="current-password" /></Field>
        <Field label="New password" hint="At least 10 characters with upper-case, lower-case and a digit">
          <input className="input" type="password" value={next} onChange={(e) => setNext(e.target.value)} autoComplete="new-password" />
        </Field>
        {err && <Alert>{err}</Alert>}
      </div>
    </Modal>
  )
}

export function TopBar() {
  const { user, logout } = useAuth()
  const [pw, setPw] = useState(false)
  if (!user) return null
  return (
    <header className="flex h-14 shrink-0 items-center justify-between border-b border-slate-200 bg-white px-6">
      <div className="text-sm text-slate-500">Civil Engineering Laboratory Information Management</div>
      <div className="flex items-center gap-3">
        <div className="text-right leading-tight">
          <div className="text-sm font-medium text-slate-900">{user.fullName}</div>
          <div className="text-xs text-slate-500">{ROLE_LABELS[user.role]} · {user.username}</div>
        </div>
        <button className="btn-secondary btn-sm" onClick={() => setPw(true)} title="Change password"><KeyRound className="h-4 w-4" /></button>
        <button className="btn-secondary btn-sm" onClick={() => void logout()} title="Sign out"><LogOut className="h-4 w-4" /> Sign out</button>
      </div>
      {pw && <ChangePasswordModal onClose={() => setPw(false)} />}
    </header>
  )
}

export function AppLayout() {
  return (
    <div className="flex h-full">
      <Sidebar />
      <div className="flex min-w-0 flex-1 flex-col">
        <TopBar />
        <main className="flex-1 overflow-y-auto p-6">
          <Outlet />
        </main>
      </div>
    </div>
  )
}
