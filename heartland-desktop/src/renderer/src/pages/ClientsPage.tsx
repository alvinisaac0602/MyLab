import { useState } from 'react'
import { Pencil, Plus, Power } from 'lucide-react'
import type { ClientRecord } from '@shared/types'
import { call } from '../api'
import { useAuth } from '../auth'
import { useAsync } from '../hooks'
import { DataTable } from '../components/DataTable'
import { Alert, Field, Modal, PageHeader, Spinner, StatusBadge, useToast } from '../components/ui'

function ClientModal({ client, onClose, onSaved }: { client?: ClientRecord; onClose: () => void; onSaved: () => void }) {
  const toast = useToast()
  const [f, setF] = useState({
    name: client?.name ?? '', contactPerson: client?.contactPerson ?? '', email: client?.email ?? '',
    phone: client?.phone ?? '', address: client?.address ?? '', notes: client?.notes ?? ''
  })
  const [err, setErr] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setF({ ...f, [k]: e.target.value })
  const submit = async () => {
    setBusy(true)
    setErr(null)
    try {
      await call(client ? 'clients:update' : 'clients:create', client ? { ...f, id: client.id } : f)
      toast('success', client ? 'Client updated' : 'Client created')
      onSaved()
    } catch (e) {
      setErr((e as Error).message)
      setBusy(false)
    }
  }
  return (
    <Modal title={client ? 'Edit client' : 'New client'} onClose={onClose} footer={<><button className="btn-secondary" onClick={onClose}>Cancel</button><button className="btn-primary" onClick={submit} disabled={busy}>Save client</button></>}>
      <div className="space-y-3">
        <Field label="Client name"><input className="input" value={f.name} onChange={set('name')} autoFocus /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Contact person"><input className="input" value={f.contactPerson} onChange={set('contactPerson')} /></Field>
          <Field label="Phone"><input className="input" value={f.phone} onChange={set('phone')} /></Field>
        </div>
        <Field label="Email"><input className="input" value={f.email} onChange={set('email')} /></Field>
        <Field label="Address"><textarea className="input" rows={2} value={f.address} onChange={set('address')} /></Field>
        <Field label="Notes"><textarea className="input" rows={2} value={f.notes} onChange={set('notes')} /></Field>
        {err && <Alert>{err}</Alert>}
      </div>
    </Modal>
  )
}

export function ClientsPage() {
  const { can } = useAuth()
  const toast = useToast()
  const { data, error, reload } = useAsync(() => call<ClientRecord[]>('clients:list'), [])
  const [modal, setModal] = useState<{ client?: ClientRecord } | null>(null)
  const manage = can('clients.manage')
  if (error) return <Alert>{error}</Alert>
  if (!data) return <Spinner />
  const toggle = async (c: ClientRecord) => {
    try {
      await call('clients:setActive', { id: c.id, active: !c.isActive })
      toast('success', c.isActive ? 'Client deactivated' : 'Client activated')
      reload()
    } catch (e) {
      toast('error', (e as Error).message)
    }
  }
  return (
    <>
      <PageHeader title="Clients" subtitle="Organisations that commission projects" />
      <DataTable
        rows={data}
        rowKey={(c) => c.id}
        searchText={(c) => `${c.name} ${c.contactPerson} ${c.email}`}
        emptyTitle="No clients yet"
        emptyHint={manage ? 'Create a client before creating projects.' : 'A Director must add clients.'}
        toolbar={manage ? <button className="btn-primary" onClick={() => setModal({})}><Plus className="h-4 w-4" /> New client</button> : undefined}
        columns={[
          { key: 'n', header: 'Client', sortValue: (c) => c.name, render: (c) => <div><div className="font-medium">{c.name}</div><div className="text-xs text-slate-500">{c.address}</div></div> },
          { key: 'c', header: 'Contact', render: (c) => <div className="text-sm">{c.contactPerson || '—'}<div className="text-xs text-slate-500">{c.email} {c.phone}</div></div> },
          { key: 'p', header: 'Projects', sortValue: (c) => c.projectCount, render: (c) => c.projectCount },
          { key: 's', header: 'Status', render: (c) => <StatusBadge tone={c.isActive ? 'green' : 'slate'}>{c.isActive ? 'Active' : 'Inactive'}</StatusBadge> },
          {
            key: 'a', header: '', className: 'text-right',
            render: (c) => manage && (
              <div className="flex justify-end gap-1">
                <button className="btn-secondary btn-sm" title="Edit" onClick={() => setModal({ client: c })}><Pencil className="h-3.5 w-3.5" /></button>
                <button className="btn-secondary btn-sm" title={c.isActive ? 'Deactivate' : 'Activate'} onClick={() => void toggle(c)}><Power className="h-3.5 w-3.5" /></button>
              </div>
            )
          }
        ]}
      />
      {modal && <ClientModal client={modal.client} onClose={() => setModal(null)} onSaved={() => { setModal(null); reload() }} />}
    </>
  )
}
