import type { Db } from '../db/database'
import { transaction } from '../db/database'
import type { ClientRecord, SessionUser } from '@shared/types'
import { clientSchema, clientUpdateSchema, clientActiveSchema } from '@shared/schemas-projects'
import type { z } from 'zod'
import { AppError } from './errors'
import { log, mapDbError } from './access'

interface Row {
  id: number
  name: string
  contact_person: string
  email: string
  phone: string
  address: string
  notes: string
  is_active: number
  created_at: string
  project_count: number
}

const SELECT = `SELECT c.*, (SELECT COUNT(*) FROM projects p WHERE p.client_id = c.id) AS project_count FROM clients c`

const toRecord = (r: Row): ClientRecord => ({
  id: r.id,
  name: r.name,
  contactPerson: r.contact_person,
  email: r.email,
  phone: r.phone,
  address: r.address,
  notes: r.notes,
  isActive: !!r.is_active,
  projectCount: r.project_count,
  createdAt: r.created_at
})

export function listClients(db: Db): ClientRecord[] {
  return (db.prepare(`${SELECT} ORDER BY c.name`).all() as unknown as Row[]).map(toRecord)
}

export function getClient(db: Db, id: number): ClientRecord {
  const r = db.prepare(`${SELECT} WHERE c.id = ?`).get(id) as unknown as Row | undefined
  if (!r) throw new AppError('NOT_FOUND', 'Client not found')
  return toRecord(r)
}

const NAME_TAKEN = { 'UNIQUE constraint failed: clients.name': 'A client with this name already exists' }

export function createClient(db: Db, actor: SessionUser, input: z.input<typeof clientSchema>): ClientRecord {
  const d = clientSchema.parse(input)
  return transaction(db, () => {
    try {
      const res = db
        .prepare('INSERT INTO clients (name, contact_person, email, phone, address, notes) VALUES (?,?,?,?,?,?)')
        .run(d.name, d.contactPerson, d.email, d.phone, d.address, d.notes)
      const id = Number(res.lastInsertRowid)
      log(db, actor, 'CLIENT_CREATED', 'clients', id, undefined, undefined, d)
      return getClient(db, id)
    } catch (e) {
      return mapDbError(e, NAME_TAKEN)
    }
  })
}

export function updateClient(db: Db, actor: SessionUser, input: z.input<typeof clientUpdateSchema>): ClientRecord {
  const d = clientUpdateSchema.parse(input)
  return transaction(db, () => {
    const before = getClient(db, d.id)
    try {
      db.prepare(
        `UPDATE clients SET name=?, contact_person=?, email=?, phone=?, address=?, notes=?,
         updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=?`
      ).run(d.name, d.contactPerson, d.email, d.phone, d.address, d.notes, d.id)
    } catch (e) {
      mapDbError(e, NAME_TAKEN)
    }
    const after = getClient(db, d.id)
    const pick = (c: ClientRecord) => ({ name: c.name, contactPerson: c.contactPerson, email: c.email, phone: c.phone, address: c.address, notes: c.notes })
    log(db, actor, 'CLIENT_UPDATED', 'clients', d.id, undefined, pick(before), pick(after))
    return after
  })
}

export function setClientActive(db: Db, actor: SessionUser, input: z.input<typeof clientActiveSchema>): ClientRecord {
  const d = clientActiveSchema.parse(input)
  return transaction(db, () => {
    const before = getClient(db, d.id)
    db.prepare("UPDATE clients SET is_active = ?, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id = ?").run(d.active ? 1 : 0, d.id)
    log(db, actor, d.active ? 'CLIENT_ACTIVATED' : 'CLIENT_DEACTIVATED', 'clients', d.id, undefined, { isActive: before.isActive }, { isActive: d.active })
    return getClient(db, d.id)
  })
}
