import { useEffect, useState } from 'react'
import { NavLink, Outlet } from 'react-router-dom'
import { HeartPulse, KeyRound, LogOut, PanelLeftClose, PanelLeftOpen } from 'lucide-react'
import clsx from 'clsx'
import { useAuth } from '../auth'
import { NAV } from '../nav'
import { ROLE_LABELS } from '@shared/permissions'
import { call } from '../api'
import { Alert, Field, Modal, PasswordInput, useToast } from './ui'

export function Sidebar({ collapsed, onToggle }: { collapsed: boolean; onToggle: () => void }) {
  const { can } = useAuth()
  const items = NAV.filter((n) => !n.anyOf || n.anyOf.some(can))
  return (
    <aside
      className={clsx(
        'flex shrink-0 flex-col bg-navy-900 text-slate-300 transition-all duration-200',
        collapsed ? 'w-16' : 'w-64'
      )}
    >
      <div
        className={clsx(
          'flex items-center py-4',
          collapsed ? 'flex-col gap-2 px-2' : 'justify-between gap-2 px-4'
        )}
      >
        <div className="flex items-center gap-2.5 overflow-hidden">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-brand-500 text-white">
            <HeartPulse className="h-5 w-5" />
          </div>
          {!collapsed && (
            <div className="min-w-0">
              <div className="truncate text-base font-semibold leading-tight text-white">Heartland</div>
              <div className="truncate text-[11px] uppercase tracking-widest text-slate-400">Laboratory LIMS</div>
            </div>
          )}
        </div>
        <button
          type="button"
          onClick={onToggle}
          title={collapsed ? 'Expand sidebar (Ctrl+B)' : 'Shrink sidebar (Ctrl+B)'}
          aria-label={collapsed ? 'Expand sidebar' : 'Shrink sidebar'}
          className="rounded-md p-1.5 text-slate-400 transition-colors hover:bg-navy-700 hover:text-white"
        >
          {collapsed ? <PanelLeftOpen className="h-4 w-4" /> : <PanelLeftClose className="h-4 w-4" />}
        </button>
      </div>
      <nav className={clsx('flex-1 space-y-0.5 overflow-y-auto pb-4', collapsed ? 'px-2' : 'px-3')}>
        {items.map((n) => (
          <NavLink
            key={n.path}
            to={n.path}
            end={n.path === '/'}
            title={n.label}
            className={({ isActive }) =>
              clsx(
                'flex items-center rounded-md py-2 text-sm transition-colors',
                collapsed ? 'justify-center px-2' : 'gap-3 px-3',
                isActive ? 'bg-navy-600 font-medium text-white' : 'hover:bg-navy-700 hover:text-white'
              )
            }
          >
            <n.icon className="h-4 w-4 shrink-0" />
            {!collapsed && <span className="flex-1 truncate">{n.label}</span>}
            {!collapsed && n.phase && (
              <span className="rounded bg-navy-700 px-1.5 py-0.5 text-[10px] text-slate-400">Phase {n.phase}</span>
            )}
          </NavLink>
        ))}
      </nav>
      <div
        className={clsx(
          'border-t border-navy-700 py-3 text-[11px] text-slate-500',
          collapsed ? 'px-2 text-center' : 'px-5'
        )}
        title="Offline · local workstation"
      >
        {collapsed ? 'Local' : 'Offline · local workstation'}
      </div>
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
        <Field label="Current password"><PasswordInput value={cur} onChange={(e) => setCur(e.target.value)} autoComplete="current-password" /></Field>
        <Field label="New password" hint="At least 10 characters with upper-case, lower-case and a digit">
          <PasswordInput value={next} onChange={(e) => setNext(e.target.value)} autoComplete="new-password" />
        </Field>
        {err && <Alert>{err}</Alert>}
      </div>
    </Modal>
  )
}

export function TopBar({ collapsed, onToggle }: { collapsed: boolean; onToggle: () => void }) {
  const { user, logout } = useAuth()
  const [pw, setPw] = useState(false)
  if (!user) return null
  return (
    <header className="flex h-14 shrink-0 items-center justify-between border-b border-slate-200 bg-white px-6">
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={onToggle}
          title={collapsed ? 'Expand sidebar (Ctrl+B)' : 'Shrink sidebar (Ctrl+B)'}
          className="btn-secondary btn-sm px-2"
        >
          {collapsed ? <PanelLeftOpen className="h-4 w-4" /> : <PanelLeftClose className="h-4 w-4" />}
        </button>
        <div className="text-sm text-slate-500">Civil Engineering Laboratory Information Management</div>
      </div>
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
  const [collapsed, setCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem('heartland.sidebarCollapsed') === '1'
    } catch {
      return false
    }
  })

  const toggleSidebar = () => {
    setCollapsed((prev) => {
      const next = !prev
      try {
        localStorage.setItem('heartland.sidebarCollapsed', next ? '1' : '0')
      } catch {
        /* ignore storage errors */
      }
      return next
    })
  }

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'b') {
        e.preventDefault()
        toggleSidebar()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  return (
    <div className="flex h-full">
      <Sidebar collapsed={collapsed} onToggle={toggleSidebar} />
      <div className="flex min-w-0 flex-1 flex-col">
        <TopBar collapsed={collapsed} onToggle={toggleSidebar} />
        <main className="flex-1 overflow-y-auto p-6">
          <Outlet />
        </main>
      </div>
    </div>
  )
}
