import { useCallback, useEffect, useState } from 'react'
import { KeyRound, Pencil, Plus, ShieldCheck, UserCheck, UserX } from 'lucide-react'
import type { AuditEntry, UserRecord } from '@shared/types'
import { PERMISSIONS, ROLES, ROLE_DEFAULTS, ROLE_LABELS, type PermissionKey, type RoleName } from '@shared/permissions'
import { call } from '../api'
import { useAuth } from '../auth'
import { DataTable } from '../components/DataTable'
import { Alert, ConfirmDialog, Field, Modal, PageHeader, Spinner, StatusBadge, fmtDate, useToast } from '../components/ui'
import clsx from 'clsx'

function UserFormModal({ user, onClose, onSaved }: { user?: UserRecord; onClose: () => void; onSaved: () => void }) {
  const toast = useToast()
  const [f, setF] = useState({
    fullName: user?.fullName ?? '',
    username: user?.username ?? '',
    email: user?.email ?? '',
    role: (user?.role ?? 'TECHNICIAN') as RoleName,
    password: '',
    reason: ''
  })
  const [err, setErr] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const submit = async () => {
    setBusy(true)
    setErr(null)
    try {
      if (user) await call('users:update', { id: user.id, fullName: f.fullName, email: f.email, role: f.role, reason: f.reason || undefined })
      else await call('users:create', { fullName: f.fullName, username: f.username, email: f.email, role: f.role, password: f.password })
      toast('success', user ? 'User updated' : 'User created')
      onSaved()
    } catch (e) {
      setErr((e as Error).message)
      setBusy(false)
    }
  }
  return (
    <Modal
      title={user ? `Edit ${user.username}` : 'New user'}
      onClose={onClose}
      footer={
        <>
          <button className="btn-secondary" onClick={onClose}>Cancel</button>
          <button className="btn-primary" disabled={busy} onClick={submit}>{user ? 'Save changes' : 'Create user'}</button>
        </>
      }
    >
      <div className="space-y-3">
        <Field label="Full name"><input className="input" value={f.fullName} onChange={(e) => setF({ ...f, fullName: e.target.value })} /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Username"><input className="input" value={f.username} disabled={!!user} onChange={(e) => setF({ ...f, username: e.target.value })} /></Field>
          <Field label="Role">
            <select className="input" value={f.role} onChange={(e) => setF({ ...f, role: e.target.value as RoleName })}>
              {ROLES.map((r) => <option key={r} value={r}>{ROLE_LABELS[r]}</option>)}
            </select>
          </Field>
        </div>
        <Field label="Email (optional)"><input className="input" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></Field>
        {!user && (
          <Field label="Initial password" hint="At least 10 characters with upper-case, lower-case and a digit">
            <input className="input" type="password" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} autoComplete="new-password" />
          </Field>
        )}
        {user && <Field label="Reason for change (optional)"><input className="input" value={f.reason} onChange={(e) => setF({ ...f, reason: e.target.value })} /></Field>}
        {err && <Alert>{err}</Alert>}
      </div>
    </Modal>
  )
}

function ResetPasswordModal({ user, onClose }: { user: UserRecord; onClose: () => void }) {
  const toast = useToast()
  const [pw, setPw] = useState('')
  const [err, setErr] = useState<string | null>(null)
  const submit = async () => {
    try {
      await call('users:resetPassword', { id: user.id, password: pw })
      toast('success', `Password reset for ${user.username}; their sessions were ended`)
      onClose()
    } catch (e) {
      setErr((e as Error).message)
    }
  }
  return (
    <Modal title={`Reset password — ${user.username}`} onClose={onClose} footer={<><button className="btn-secondary" onClick={onClose}>Cancel</button><button className="btn-primary" onClick={submit} disabled={!pw}>Reset password</button></>}>
      <div className="space-y-3">
        <Field label="New password"><input className="input" type="password" value={pw} onChange={(e) => setPw(e.target.value)} autoComplete="new-password" /></Field>
        {err && <Alert>{err}</Alert>}
      </div>
    </Modal>
  )
}

function PermissionsModal({ user, onClose, onSaved }: { user: UserRecord; onClose: () => void; onSaved: () => void }) {
  const toast = useToast()
  const [sel, setSel] = useState<Set<PermissionKey>>(new Set(user.permissions))
  const [reason, setReason] = useState('')
  const [err, setErr] = useState<string | null>(null)
  const defaults = new Set(ROLE_DEFAULTS[user.role])
  const groups = [...new Set(PERMISSIONS.map((p) => p.group))]
  const toggle = (k: PermissionKey) => setSel((s) => { const n = new Set(s); n.has(k) ? n.delete(k) : n.add(k); return n })
  const submit = async () => {
    const overrides = PERMISSIONS.filter((p) => sel.has(p.key) !== defaults.has(p.key)).map((p) => ({ permission: p.key, granted: sel.has(p.key) }))
    try {
      await call('users:setPermissions', { id: user.id, overrides, reason })
      toast('success', 'Permissions updated')
      onSaved()
    } catch (e) {
      setErr((e as Error).message)
    }
  }
  return (
    <Modal wide title={`Permissions — ${user.fullName} (${ROLE_LABELS[user.role]})`} onClose={onClose} footer={<><button className="btn-secondary" onClick={onClose}>Cancel</button><button className="btn-primary" onClick={submit} disabled={reason.trim().length < 3}>Save permissions</button></>}>
      <div className="space-y-4">
        <p className="text-xs text-slate-500">Role defaults are pre-selected. Changes you make become explicit per-user overrides and are audited.</p>
        {groups.map((g) => (
          <div key={g}>
            <div className="label">{g}</div>
            <div className="grid grid-cols-2 gap-1">
              {PERMISSIONS.filter((p) => p.group === g).map((p) => (
                <label key={p.key} className="flex items-center gap-2 rounded px-2 py-1 text-sm hover:bg-slate-50">
                  <input type="checkbox" checked={sel.has(p.key)} onChange={() => toggle(p.key)} />
                  <span>{p.label}</span>
                  {sel.has(p.key) !== defaults.has(p.key) && <StatusBadge tone="amber">override</StatusBadge>}
                </label>
              ))}
            </div>
          </div>
        ))}
        <Field label="Reason (recorded in audit log)"><input className="input" value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
        {err && <Alert>{err}</Alert>}
      </div>
    </Modal>
  )
}

function UsersTab() {
  const { user: me } = useAuth()
  const toast = useToast()
  const [users, setUsers] = useState<UserRecord[] | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [modal, setModal] = useState<{ kind: 'new' } | { kind: 'edit' | 'reset' | 'perm' | 'toggle'; u: UserRecord } | null>(null)
  const load = useCallback(() => call<UserRecord[]>('users:list').then(setUsers).catch((e) => setErr(e.message)), [])
  useEffect(() => { void load() }, [load])
  const done = () => { setModal(null); void load() }
  if (err) return <Alert>{err}</Alert>
  if (!users) return <Spinner />
  return (
    <>
      <DataTable
        rows={users}
        rowKey={(u) => u.id}
        searchText={(u) => `${u.fullName} ${u.username} ${u.email ?? ''} ${u.role}`}
        toolbar={<button className="btn-primary" onClick={() => setModal({ kind: 'new' })}><Plus className="h-4 w-4" /> New user</button>}
        columns={[
          { key: 'name', header: 'Name', sortValue: (u) => u.fullName, render: (u) => <div><div className="font-medium">{u.fullName}</div><div className="text-xs text-slate-500">{u.username}</div></div> },
          { key: 'role', header: 'Role', sortValue: (u) => u.role, render: (u) => <StatusBadge tone={u.role === 'DIRECTOR' ? 'blue' : 'slate'}>{ROLE_LABELS[u.role]}</StatusBadge> },
          { key: 'ov', header: 'Overrides', render: (u) => (u.overrides.length ? <StatusBadge tone="amber">{u.overrides.length} custom</StatusBadge> : <span className="text-slate-400">role defaults</span>) },
          { key: 'status', header: 'Status', sortValue: (u) => +u.isActive, render: (u) => <StatusBadge tone={u.isActive ? 'green' : 'red'}>{u.isActive ? 'Active' : 'Deactivated'}</StatusBadge> },
          { key: 'last', header: 'Last sign-in', sortValue: (u) => u.lastLoginAt ?? '', render: (u) => <span className="text-xs text-slate-500">{fmtDate(u.lastLoginAt)}</span> },
          {
            key: 'act', header: '', className: 'text-right', render: (u) => (
              <div className="flex justify-end gap-1">
                <button className="btn-secondary btn-sm" title="Edit" onClick={() => setModal({ kind: 'edit', u })}><Pencil className="h-3.5 w-3.5" /></button>
                <button className="btn-secondary btn-sm" title="Permissions" onClick={() => setModal({ kind: 'perm', u })}><ShieldCheck className="h-3.5 w-3.5" /></button>
                <button className="btn-secondary btn-sm" title="Reset password" onClick={() => setModal({ kind: 'reset', u })}><KeyRound className="h-3.5 w-3.5" /></button>
                <button className="btn-secondary btn-sm" title={u.isActive ? 'Deactivate' : 'Activate'} disabled={u.id === me?.id} onClick={() => setModal({ kind: 'toggle', u })}>
                  {u.isActive ? <UserX className="h-3.5 w-3.5" /> : <UserCheck className="h-3.5 w-3.5" />}
                </button>
              </div>
            )
          }
        ]}
      />
      {modal?.kind === 'new' && <UserFormModal onClose={() => setModal(null)} onSaved={done} />}
      {modal?.kind === 'edit' && <UserFormModal user={modal.u} onClose={() => setModal(null)} onSaved={done} />}
      {modal?.kind === 'reset' && <ResetPasswordModal user={modal.u} onClose={() => setModal(null)} />}
      {modal?.kind === 'perm' && <PermissionsModal user={modal.u} onClose={() => setModal(null)} onSaved={done} />}
      {modal?.kind === 'toggle' && (
        <ConfirmDialog
          title={modal.u.isActive ? 'Deactivate account' : 'Activate account'}
          message={modal.u.isActive ? `${modal.u.fullName} will be signed out and unable to sign in. Their records and history are retained.` : `${modal.u.fullName} will be able to sign in again.`}
          confirmLabel={modal.u.isActive ? 'Deactivate' : 'Activate'}
          danger={modal.u.isActive}
          requireReason
          onCancel={() => setModal(null)}
          onConfirm={async (reason) => {
            await call('users:setActive', { id: modal.u.id, active: !modal.u.isActive, reason })
            toast('success', 'Account updated')
            done()
          }}
        />
      )}
    </>
  )
}

function AuditTab() {
  const [rows, setRows] = useState<AuditEntry[] | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [verify, setVerify] = useState<string | null>(null)
  useEffect(() => {
    call<AuditEntry[]>('audit:list', { limit: 500, offset: 0 }).then(setRows).catch((e) => setErr(e.message))
  }, [])
  const runVerify = async () => {
    const r = await call<{ valid: boolean; brokenAtId: number | null }>('audit:verify')
    setVerify(r.valid ? 'Audit chain verified: no tampering detected.' : `Audit chain BROKEN at entry #${r.brokenAtId}.`)
  }
  if (err) return <Alert>{err}</Alert>
  if (!rows) return <Spinner />
  return (
    <div className="space-y-3">
      {verify && <Alert kind={verify.includes('BROKEN') ? 'error' : 'success'}>{verify}</Alert>}
      <DataTable
        rows={rows}
        rowKey={(r) => r.id}
        pageSize={20}
        searchText={(r) => `${r.username} ${r.action} ${r.entityType} ${r.reason}`}
        toolbar={<button className="btn-secondary" onClick={runVerify}><ShieldCheck className="h-4 w-4" /> Verify integrity</button>}
        columns={[
          { key: 'id', header: '#', render: (r) => <span className="text-xs text-slate-400">{r.id}</span> },
          { key: 'at', header: 'When', render: (r) => <span className="whitespace-nowrap text-xs">{fmtDate(r.createdAt)}</span> },
          { key: 'u', header: 'User', render: (r) => r.username ?? 'system' },
          { key: 'a', header: 'Action', render: (r) => <span className="font-mono text-xs text-brand-700">{r.action}</span> },
          { key: 'e', header: 'Entity', render: (r) => (r.entityType ? `${r.entityType}${r.entityId ? ` #${r.entityId}` : ''}` : '—') },
          {
            key: 'c', header: 'Change', render: (r) => (
              <div className={clsx('max-w-sm break-words text-xs text-slate-600')}>
                {r.previousValue && <div><span className="text-slate-400">before:</span> {r.previousValue}</div>}
                {r.newValue && <div><span className="text-slate-400">after:</span> {r.newValue}</div>}
                {r.reason && <div><span className="text-slate-400">reason:</span> {r.reason}</div>}
              </div>
            )
          }
        ]}
      />
    </div>
  )
}

export function UsersPage() {
  const { can } = useAuth()
  const tabs = [can('users.manage') && 'users', can('audit.view') && 'audit'].filter(Boolean) as ('users' | 'audit')[]
  const [tab, setTab] = useState(tabs[0])
  return (
    <>
      <PageHeader title="Users and Permissions" subtitle="Accounts, roles, granular permissions and the audit trail" />
      <div className="mb-4 flex gap-1 border-b border-slate-200">
        {tabs.map((t) => (
          <button key={t} onClick={() => setTab(t)} className={clsx('-mb-px border-b-2 px-4 py-2 text-sm font-medium', tab === t ? 'border-brand-600 text-brand-700' : 'border-transparent text-slate-500 hover:text-slate-800')}>
            {t === 'users' ? 'Users' : 'Audit log'}
          </button>
        ))}
      </div>
      {tab === 'users' ? <UsersTab /> : <AuditTab />}
    </>
  )
}
