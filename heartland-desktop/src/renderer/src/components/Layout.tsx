import { useEffect, useState } from 'react'
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import {
  ChevronDown,
  ChevronRight,
  Download,
  KeyRound,
  LogOut,
  PanelLeftClose,
  PanelLeftOpen,
  RefreshCw,
  RotateCcw,
  Search
} from 'lucide-react'
import clsx from 'clsx'
import { useAuth } from '../auth'
import { useLaboratory } from '../labProfile'
import { useUpdates } from '../updates'
import { useExcelTableNavigation } from '../utils/excelGridNav'
import { NAV, NAV_SECTIONS, type NavModule } from '../nav'
import { ROLE_LABELS } from '@shared/permissions'
import { call } from '../api'
import { Alert, ConfirmDialog, Field, Modal, PasswordInput, useToast } from './ui'
import { CommandPalette } from './CommandPalette'
import { MyLabLogo } from './MyLabLogo'

export function Sidebar({ collapsed, onToggle }: { collapsed: boolean; onToggle: () => void }) {
  const { can } = useAuth()
  const { profile, publicIdentity } = useLaboratory()
  const { state: updateState } = useUpdates()
  const activeLabName = profile?.name || publicIdentity?.name || 'Laboratory Management System'
  const activeLogo = profile?.logoDataUrl || publicIdentity?.logoDataUrl || ''
  const location = useLocation()
  const isOnline = updateState?.isOnline ?? true
  const [hoveredItem, setHoveredItem] = useState<{ item: NavModule; top: number } | null>(null)
  const [openSections, setOpenSections] = useState<Record<string, boolean>>(() => {
    const init: Record<string, boolean> = {}
    for (const s of NAV_SECTIONS) init[s.id] = s.defaultOpen !== false
    return init
  })

  const toggleSection = (id: string) => setOpenSections((p) => ({ ...p, [id]: !p[id] }))

  return (
    <aside
      className={clsx(
        'relative flex shrink-0 flex-col bg-navy-900 text-slate-300 transition-all duration-200 select-none border-r border-navy-800 z-30',
        collapsed ? 'w-[68px]' : 'w-64'
      )}
    >
      {/* Brand Header */}
      <div
        className={clsx(
          'flex h-16 items-center border-b border-navy-800/80',
          collapsed ? 'justify-center px-2' : 'justify-between px-4'
        )}
      >
        <div className="flex items-center gap-3 overflow-hidden">
          {activeLogo ? (
            <img
              src={activeLogo}
              alt={activeLabName}
              className="h-9 w-9 shrink-0 rounded-xl border border-navy-700 bg-white object-contain p-0.5 shadow-xs"
            />
          ) : (
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-tr from-brand-600 to-sky-400 text-white shadow-xs">
              <MyLabLogo className="h-5 w-5" />
            </div>
          )}
          {!collapsed && (
            <div className="min-w-0">
              <div className="truncate text-sm font-bold tracking-tight text-white flex items-center gap-1.5">
                MyLab
                <span className="rounded bg-sky-500/20 px-1.5 py-0.2 text-[9px] font-semibold text-sky-300">LIMS</span>
              </div>
              <div className="truncate text-[10px] font-medium tracking-wide text-slate-400" title={activeLabName}>
                {activeLabName}
              </div>
            </div>
          )}
        </div>
        {!collapsed && (
          <button
            type="button"
            onClick={onToggle}
            title="Shrink sidebar (Ctrl+B)"
            aria-label="Shrink sidebar"
            className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-navy-800 hover:text-white"
          >
            <PanelLeftClose className="h-4 w-4" />
          </button>
        )}
      </div>

      {/* Navigation Sections */}
      <nav className="flex-1 space-y-4 overflow-y-auto px-2.5 py-3">
        {NAV_SECTIONS.map((section) => {
          const visibleItems = section.items.filter((item) => !item.anyOf || item.anyOf.some(can))
          if (visibleItems.length === 0) return null
          const hasActiveChild = visibleItems.some(
            (n) => location.pathname === n.path || location.pathname.startsWith(`${n.path}/`)
          )
          const isOpen = collapsed || !section.collapsible || openSections[section.id] || hasActiveChild

          return (
            <div key={section.id} className="space-y-1">
              {!collapsed ? (
                section.collapsible ? (
                  <button
                    type="button"
                    onClick={() => toggleSection(section.id)}
                    className="flex w-full items-center justify-between px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-400 hover:text-slate-200"
                  >
                    <span>{section.title}</span>
                    <ChevronDown className={clsx('h-3 w-3 transition-transform', !isOpen && '-rotate-90')} />
                  </button>
                ) : (
                  <div className="px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    {section.title}
                  </div>
                )
              ) : (
                <div className="my-1.5 mx-auto h-[1px] w-6 bg-navy-800" />
              )}

              {isOpen &&
                visibleItems.map((n) => (
                  <div
                    key={n.path}
                    className="relative"
                    onMouseEnter={(e) => {
                      if (collapsed) {
                        const rect = e.currentTarget.getBoundingClientRect()
                        setHoveredItem({ item: n, top: rect.top })
                      }
                    }}
                    onMouseLeave={() => {
                      if (collapsed) setHoveredItem(null)
                    }}
                  >
                    <NavLink
                      to={n.path}
                      end={n.path === '/dashboard'}
                      className={({ isActive }) =>
                        clsx(
                          'group flex items-center rounded-xl py-2 text-xs transition-all duration-150',
                          collapsed ? 'justify-center px-2' : 'gap-3 px-3',
                          isActive
                            ? 'bg-gradient-to-r from-brand-600/30 via-brand-600/20 to-transparent font-semibold text-white shadow-xs border-l-2 border-brand-400'
                            : 'text-slate-400 hover:bg-navy-800/80 hover:text-slate-200'
                        )
                      }
                    >
                      <n.icon
                        className={clsx(
                          'h-4 w-4 shrink-0 transition-transform duration-150 group-hover:scale-105',
                          'text-slate-400 group-hover:text-white'
                        )}
                      />
                      {!collapsed && <span className="flex-1 truncate">{n.label}</span>}
                      {!collapsed && n.badge && (
                        <span className="rounded bg-navy-800 px-1.5 py-0.5 text-[9px] font-semibold text-slate-400 group-hover:text-slate-300">
                          {n.badge}
                        </span>
                      )}
                    </NavLink>
                  </div>
                ))}
            </div>
          )
        })}
      </nav>

      {/* Floating Tooltip Flyout for Collapsed State */}
      {collapsed && hoveredItem && (
        <div
          className="fixed left-[76px] z-50 w-52 rounded-xl border border-navy-700 bg-navy-800 p-2.5 text-xs text-white shadow-xl animate-in fade-in zoom-in-95 duration-100"
          style={{ top: hoveredItem.top }}
        >
          <div className="flex items-center justify-between">
            <span className="font-semibold text-white">{hoveredItem.item.label}</span>
            {hoveredItem.item.badge && (
              <span className="rounded bg-navy-900 px-1.5 py-0.5 text-[9px] text-sky-300">
                {hoveredItem.item.badge}
              </span>
            )}
          </div>
          {hoveredItem.item.description && (
            <p className="mt-1 text-[11px] leading-tight text-slate-400">
              {hoveredItem.item.description}
            </p>
          )}
        </div>
      )}

      {/* Sidebar Footer with Live Status */}
      <div className="border-t border-navy-800/90 p-3 bg-navy-950/60">
        {collapsed ? (
          <button
            type="button"
            onClick={onToggle}
            title="Expand sidebar (Ctrl+B)"
            aria-label="Expand sidebar"
            className="flex w-full items-center justify-center rounded-lg py-2 text-slate-400 hover:bg-navy-800 hover:text-white transition-colors"
          >
            <PanelLeftOpen className="h-4 w-4" />
          </button>
        ) : (
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5">
                <span className="relative flex h-2 w-2">
                  {isOnline && (
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                  )}
                  <span
                    className={clsx(
                      'relative inline-flex rounded-full h-2 w-2',
                      isOnline ? 'bg-emerald-500' : 'bg-amber-400'
                    )}
                  ></span>
                </span>
                <span className={clsx('text-[11px] font-semibold', isOnline ? 'text-emerald-400' : 'text-amber-300')}>
                  {isOnline ? 'Workstation Online' : 'Offline Mode'}
                </span>
              </div>
              <span className="text-[10px] text-slate-400 font-mono">Ctrl+B</span>
            </div>
            <div className="text-[10px] text-slate-400 truncate">
              Local SQLite Engine · Offline-ready
            </div>
          </div>
        )}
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
      toast('success', 'Password changed successfully')
      onClose()
    } catch (e) {
      setErr((e as Error).message)
      setBusy(false)
    }
  }

  return (
    <Modal
      title="Change Password"
      onClose={onClose}
      footer={
        <>
          <button className="btn-secondary" onClick={onClose}>Cancel</button>
          <button className="btn-primary" disabled={busy || !cur || !next} onClick={submit}>
            {busy ? 'Updating...' : 'Change Password'}
          </button>
        </>
      }
    >
      <div className="space-y-3.5">
        <Field label="Current password">
          <PasswordInput value={cur} onChange={(e) => setCur(e.target.value)} autoComplete="current-password" />
        </Field>
        <Field label="New password" hint="At least 10 characters with upper-case, lower-case, and a digit">
          <PasswordInput value={next} onChange={(e) => setNext(e.target.value)} autoComplete="new-password" />
        </Field>
        {err && <Alert kind="error">{err}</Alert>}
      </div>
    </Modal>
  )
}

export function ExcelTitleBar({
  onOpenCommand,
  activeSection
}: {
  onOpenCommand: () => void
  activeSection: string
}) {
  const { envInfo, profile, publicIdentity, reload } = useLaboratory()
  const { logout } = useAuth()
  const toast = useToast()
  const [confirmReset, setConfirmReset] = useState(false)
  const [resetBusy, setResetBusy] = useState(false)
  const labName = profile?.name || publicIdentity?.name || ''

  return (
    <div className="titlebar-drag flex h-[36px] shrink-0 items-center justify-between border-b border-navy-800 bg-navy-900 pl-3.5 pr-[144px] text-slate-200 select-none">
      {/* Left: Brand mark + document/workspace title */}
      <div className="flex items-center gap-2 min-w-0">
        <div className="flex h-5 w-5 shrink-0 items-center justify-center rounded bg-brand-600 text-white shadow-xs">
          <MyLabLogo className="h-3.5 w-3.5" />
        </div>
        <span className="text-[12px] font-semibold tracking-normal text-white whitespace-nowrap">
          MyLab
        </span>
        {envInfo?.isDemoMode && (
          <span className="rounded border border-amber-400/40 bg-amber-500/20 px-1.5 py-0 text-[10px] font-bold tracking-wide text-amber-300 whitespace-nowrap">
            DEMO ENVIRONMENT
          </span>
        )}
        {labName && (
          <>
            <span className="hidden md:inline text-[12px] text-slate-500">·</span>
            <span className="hidden md:inline max-w-[200px] truncate text-[11.5px] font-medium text-sky-300/90" title={labName}>
              {labName}
            </span>
          </>
        )}
        <span className="hidden sm:inline text-[12px] text-slate-400">—</span>
        <span className="hidden sm:inline truncate text-[12px] font-normal text-slate-300">
          {activeSection}
        </span>
      </div>

      {/* Center: Search / Command trigger */}
      <div className="flex flex-1 justify-center px-4 max-w-md">
        <button
          type="button"
          onClick={onOpenCommand}
          className="titlebar-no-drag flex h-[24px] w-full max-w-[320px] items-center justify-between rounded-md border border-navy-600/80 bg-navy-800/90 px-2.5 text-[11.5px] text-slate-300 transition-colors hover:border-navy-500 hover:bg-navy-700/80 hover:text-white"
        >
          <span className="flex items-center gap-1.5 truncate">
            <Search className="h-3 w-3 shrink-0 text-slate-400" />
            <span className="truncate">Search projects, tests, equipment...</span>
          </span>
          <kbd className="ml-2 hidden sm:inline-flex items-center rounded border border-navy-600 bg-navy-900/70 px-1 py-0 text-[10px] font-medium text-slate-400">
            Ctrl+K
          </kbd>
        </button>
      </div>

      {/* Right indicator & optional demo reset */}
      <div className="hidden lg:flex items-center gap-2 text-[11px] text-slate-400 whitespace-nowrap">
        {envInfo?.isDemoMode ? (
          <button
            type="button"
            onClick={() => setConfirmReset(true)}
            disabled={resetBusy}
            className="titlebar-no-drag inline-flex items-center gap-1 rounded border border-amber-500/40 bg-amber-500/10 px-2 py-0.5 text-[10.5px] font-semibold text-amber-300 hover:bg-amber-500/20"
            title="Reset demo database to fresh fictional sample dataset"
          >
            <RotateCcw className="h-3 w-3" /> Reset Demo Data
          </button>
        ) : (
          <span>Offline-Ready</span>
        )}
      </div>

      {confirmReset && (
        <ConfirmDialog
          title="Reset Demo Environment"
          danger
          confirmLabel="Reset Demo Data"
          message="This resets ONLY the isolated demonstration database to fresh fictional sample laboratory data. Production laboratory data is untouched."
          onCancel={() => setConfirmReset(false)}
          onConfirm={async () => {
            setResetBusy(true)
            try {
              await call('demo:reset')
              setConfirmReset(false)
              toast('success', 'Demo environment reset to clean synthetic state')
              await logout()
              await reload()
            } catch (e) {
              toast('error', (e as Error).message)
            } finally {
              setResetBusy(false)
            }
          }}
        />
      )}
    </div>
  )
}

export function TopBar({
  collapsed,
  onToggle
}: {
  collapsed: boolean
  onToggle: () => void
}) {
  const { user, logout } = useAuth()
  const { profile, publicIdentity } = useLaboratory()
  const activeLabLabel = profile?.name || publicIdentity?.name || 'MyLab'
  const { state: updateState } = useUpdates()
  const location = useLocation()
  const navigate = useNavigate()
  const [pw, setPw] = useState(false)

  if (!user) return null

  // Derive dynamic breadcrumbs from location pathname
  const currentPath = location.pathname
  const activeNav = NAV.find((n) => n.path === currentPath || currentPath.startsWith(`${n.path}/`))
  const subPath = currentPath.split('/').filter(Boolean)[1]

  const initials = user.fullName
    ? user.fullName
        .split(' ')
        .map((p) => p[0])
        .slice(0, 2)
        .join('')
        .toUpperCase()
    : 'U'

  return (
    <header className="sticky top-0 z-20 flex h-12 shrink-0 items-center justify-between border-b border-slate-200/80 bg-white/95 px-5 backdrop-blur-md">
      {/* Left: Sidebar toggle & Dynamic Breadcrumbs */}
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={onToggle}
          title={collapsed ? 'Expand sidebar (Ctrl+B)' : 'Shrink sidebar (Ctrl+B)'}
          className="btn-secondary btn-sm px-2 text-slate-500 hover:text-slate-900"
        >
          {collapsed ? <PanelLeftOpen className="h-4 w-4" /> : <PanelLeftClose className="h-4 w-4" />}
        </button>

        <div className="flex items-center gap-1.5 text-[13px] text-slate-500">
          <span className="max-w-[220px] truncate font-medium text-slate-600" title={activeLabLabel}>
            {activeLabLabel}
          </span>
          <ChevronRight className="h-3.5 w-3.5 text-slate-400" />
          <span className={clsx('font-semibold', subPath ? 'text-slate-700' : 'text-slate-900')}>
            {activeNav?.label || 'Projects'}
          </span>
          {subPath && (
            <>
              <ChevronRight className="h-3.5 w-3.5 text-slate-400" />
              <span className="font-mono text-xs font-semibold text-brand-600">
                #{subPath}
              </span>
            </>
          )}
        </div>
      </div>

      {/* Right: Update status indicator, User Profile & Security */}
      <div className="flex items-center gap-3">
        {updateState && (updateState.status === 'UPDATE_AVAILABLE' || updateState.status === 'DOWNLOADING' || updateState.status === 'DOWNLOADED') && (
          <button
            type="button"
            onClick={() => navigate('/settings')}
            className={clsx(
              'hidden sm:inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold transition-colors',
              updateState.status === 'DOWNLOADED'
                ? 'border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                : updateState.status === 'DOWNLOADING'
                  ? 'border-blue-200 bg-blue-50 text-blue-700 hover:bg-blue-100'
                  : 'border-amber-200 bg-amber-50 text-amber-700 hover:bg-amber-100'
            )}
          >
            {updateState.status === 'DOWNLOADING' ? (
              <RefreshCw className="h-3 w-3 animate-spin" />
            ) : (
              <Download className="h-3 w-3" />
            )}
            <span>
              {updateState.status === 'DOWNLOADED'
                ? `Update v${updateState.latestVersion ?? ''} Ready`
                : updateState.status === 'DOWNLOADING'
                  ? `Downloading ${Math.round(updateState.downloadProgress?.percent ?? 0)}%`
                  : `Update v${updateState.latestVersion ?? ''}`}
            </span>
          </button>
        )}
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-gradient-to-tr from-brand-600 to-indigo-500 font-bold text-xs text-white shadow-xs">
            {initials}
          </div>
          <div className="text-right leading-tight hidden sm:block">
            <div className="text-xs font-semibold text-slate-900">{user.fullName}</div>
            <div className="text-[10px] text-slate-500 font-medium">
              <span className="rounded bg-brand-50 px-1 py-0.2 font-semibold text-brand-700">
                {ROLE_LABELS[user.role]}
              </span>{' '}
              · @{user.username}
            </div>
          </div>
        </div>

        <button
          className="btn-ghost btn-sm text-slate-600 hover:text-slate-900"
          onClick={() => setPw(true)}
          title="Change account password"
        >
          <KeyRound className="h-3.5 w-3.5" />
        </button>
        <button
          className="btn-secondary btn-sm"
          onClick={() => void logout()}
          title="Sign out of MyLab workstation"
        >
          <LogOut className="h-3.5 w-3.5 text-slate-500" />
          <span className="hidden sm:inline">Sign out</span>
        </button>
      </div>

      {pw && <ChangePasswordModal onClose={() => setPw(false)} />}
    </header>
  )
}

export function AppLayout() {
  useExcelTableNavigation()

  const [collapsed, setCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem('heartland.sidebarCollapsed') === '1'
    } catch {
      return false
    }
  })

  const [commandOpen, setCommandOpen] = useState(false)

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

  // Global hotkeys for modern UX: Ctrl+B (sidebar) and Ctrl+K (command palette)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'b') {
        e.preventDefault()
        toggleSidebar()
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setCommandOpen((prev) => !prev)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  const location = useLocation()
  const activeNav = NAV.find((n) => n.path === location.pathname || location.pathname.startsWith(`${n.path}/`))

  return (
    <div className="flex h-full w-full flex-col overflow-hidden bg-slate-50/70">
      <ExcelTitleBar
        activeSection={activeNav?.label || 'Projects'}
        onOpenCommand={() => setCommandOpen(true)}
      />
      <div className="flex min-h-0 flex-1 overflow-hidden">
        <Sidebar collapsed={collapsed} onToggle={toggleSidebar} />
        <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
          <TopBar collapsed={collapsed} onToggle={toggleSidebar} />
          <main className="flex-1 overflow-y-auto p-5 sm:p-6 lg:p-7">
            <Outlet />
          </main>
        </div>
      </div>

      <CommandPalette isOpen={commandOpen} onClose={() => setCommandOpen(false)} />
    </div>
  )
}
