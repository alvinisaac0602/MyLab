import { backup, DatabaseSync } from 'node:sqlite'
import { createHash } from 'node:crypto'
import { copyFileSync, existsSync, readFileSync, rmSync, statSync } from 'node:fs'
import { join } from 'node:path'
import type { AppContext } from '../context'
import { transaction, type Db } from '../db/database'
import type { BackupRecord, SessionUser } from '@shared/types'
import { AppError } from './errors'
import { audit } from './audit'
import { getSettings } from './settings'

type Kind = BackupRecord['kind']

interface Row {
  id: number
  file_name: string
  file_path: string
  size_bytes: number
  sha256: string
  kind: Kind
  status: 'VERIFIED' | 'FAILED'
  note: string | null
  created_by: string | null
  created_at: string
}

const toRecord = (r: Row): BackupRecord => ({
  id: r.id,
  fileName: r.file_name,
  filePath: r.file_path,
  sizeBytes: r.size_bytes,
  sha256: r.sha256,
  kind: r.kind,
  status: r.status,
  note: r.note,
  createdAt: r.created_at,
  createdBy: r.created_by,
  fileExists: existsSync(r.file_path)
})

const sha256File = (p: string) => createHash('sha256').update(readFileSync(p)).digest('hex')

export function listBackups(db: Db): BackupRecord[] {
  return (db.prepare('SELECT * FROM backup_records ORDER BY id DESC').all() as unknown as Row[]).map(toRecord)
}

/** Opens a database file read-only and checks structural integrity and expected schema. */
export function verifyDatabaseFile(path: string): { ok: boolean; detail: string } {
  let probe: DatabaseSync | null = null
  try {
    probe = new DatabaseSync(path, { readOnly: true })
    const ic = probe.prepare('PRAGMA integrity_check').all() as { integrity_check: string }[]
    if (ic.length !== 1 || ic[0].integrity_check !== 'ok')
      return { ok: false, detail: `integrity_check: ${ic.map((r) => r.integrity_check).join('; ')}` }
    const fk = probe.prepare('PRAGMA foreign_key_check').all()
    if (fk.length) return { ok: false, detail: `foreign_key_check reported ${fk.length} violation(s)` }
    const t = probe.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name IN ('users','audit_logs','roles')").all()
    if (t.length !== 3) return { ok: false, detail: 'Not a valid MyLab / LIMS database (core tables missing)' }
    return { ok: true, detail: 'integrity_check ok' }
  } catch (e) {
    return { ok: false, detail: (e as Error).message }
  } finally {
    probe?.close()
  }
}

function stamp(): string {
  return new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, '').replace('T', '-')
}

/**
 * Online backup using SQLite's backup API (consistent snapshot even with WAL),
 * converted to a self-contained rollback-journal file, then verified and checksummed.
 */
export async function createBackup(
  ctx: AppContext,
  kind: Kind,
  actor: { id: number; username: string } | null,
  note?: string
): Promise<BackupRecord> {
  const fileName = `heartland-${stamp()}-${kind.toLowerCase()}.sqlite`
  const filePath = join(ctx.backupDir, fileName)
  await backup(ctx.db, filePath)
  const fix = new DatabaseSync(filePath)
  fix.exec('PRAGMA journal_mode = DELETE')
  fix.close()
  const check = verifyDatabaseFile(filePath)
  const size = statSync(filePath).size
  const hash = sha256File(filePath)
  const status = check.ok ? 'VERIFIED' : 'FAILED'
  const id = transaction(ctx.db, () => {
    const res = ctx.db
      .prepare(
        `INSERT INTO backup_records (file_name, file_path, size_bytes, sha256, kind, status, note, created_by)
         VALUES (?,?,?,?,?,?,?,?)`
      )
      .run(fileName, filePath, size, hash, kind, status, note ?? (check.ok ? null : check.detail), actor?.username ?? 'system')
    const action =
      kind === 'AUTOMATIC'
        ? 'BACKUP_AUTOMATIC'
        : kind === 'PRE_RESTORE'
          ? 'BACKUP_PRE_RESTORE'
          : kind === 'PRE_MIGRATION'
            ? 'BACKUP_PRE_MIGRATION'
            : kind === 'PRE_UPDATE'
              ? 'BACKUP_PRE_UPDATE'
              : 'BACKUP_CREATED'
    audit(ctx.db, {
      userId: actor?.id ?? null,
      username: actor?.username ?? 'system',
      action,
      entityType: 'backup_records',
      entityId: Number(res.lastInsertRowid),
      newValue: { fileName, sizeBytes: size, sha256: hash, status }
    })
    return Number(res.lastInsertRowid)
  })
  if (!check.ok) throw new AppError('INTERNAL', `Backup written but failed verification: ${check.detail}`)
  if (kind === 'AUTOMATIC') applyRetention(ctx)
  return toRecord(ctx.db.prepare('SELECT * FROM backup_records WHERE id = ?').get(id) as unknown as Row)
}

function applyRetention(ctx: AppContext): void {
  const keep = getSettings(ctx.db).backupRetentionCount
  const old = ctx.db
    .prepare("SELECT * FROM backup_records WHERE kind = 'AUTOMATIC' ORDER BY id DESC LIMIT -1 OFFSET ?")
    .all(keep) as unknown as Row[]
  for (const r of old) {
    rmSync(r.file_path, { force: true })
    ctx.db.prepare('DELETE FROM backup_records WHERE id = ?').run(r.id)
  }
}

export function verifyBackup(ctx: AppContext, id: number): { ok: boolean; detail: string } {
  const r = ctx.db.prepare('SELECT * FROM backup_records WHERE id = ?').get(id) as unknown as Row | undefined
  if (!r) throw new AppError('NOT_FOUND', 'Backup record not found')
  if (!existsSync(r.file_path)) return { ok: false, detail: 'Backup file is missing from disk' }
  if (sha256File(r.file_path) !== r.sha256) return { ok: false, detail: 'Checksum mismatch - file was modified or corrupted' }
  return verifyDatabaseFile(r.file_path)
}

export async function restoreBackup(ctx: AppContext, actor: SessionUser, id: number): Promise<void> {
  const r = ctx.db.prepare('SELECT * FROM backup_records WHERE id = ?').get(id) as unknown as Row | undefined
  if (!r) throw new AppError('NOT_FOUND', 'Backup record not found')
  const v = verifyBackup(ctx, id)
  if (!v.ok) throw new AppError('VALIDATION', `Backup failed verification: ${v.detail}`)

  // Safety net: snapshot the current state first.
  await createBackup(ctx, 'PRE_RESTORE', actor, `Automatic snapshot before restoring ${r.file_name}`)
  const knownRecords = ctx.db.prepare('SELECT * FROM backup_records').all() as unknown as Row[]

  ctx.close()
  try {
    for (const suffix of ['-wal', '-shm']) rmSync(ctx.dbPath + suffix, { force: true })
    copyFileSync(r.file_path, ctx.dbPath)
  } finally {
    ctx.reopen() // migrates forward if the backup is from an older schema
  }
  // Keep the backup catalogue complete and record the restore in the restored history.
  const have = new Set((ctx.db.prepare('SELECT file_name FROM backup_records').all() as { file_name: string }[]).map((x) => x.file_name))
  transaction(ctx.db, () => {
    const ins = ctx.db.prepare(
      `INSERT INTO backup_records (file_name, file_path, size_bytes, sha256, kind, status, note, created_by, created_at)
       VALUES (?,?,?,?,?,?,?,?,?)`
    )
    for (const k of knownRecords)
      if (!have.has(k.file_name)) ins.run(k.file_name, k.file_path, k.size_bytes, k.sha256, k.kind, k.status, k.note, k.created_by, k.created_at)
    audit(ctx.db, {
      userId: actor.id,
      username: actor.username,
      action: 'BACKUP_RESTORED',
      entityType: 'backup_records',
      entityId: id,
      newValue: { fileName: r.file_name, sha256: r.sha256 }
    })
  })
}

export function exportBackupFile(
  ctx: AppContext,
  actor: SessionUser,
  id: number,
  destPath: string
): { path: string; sha256: string } {
  const r = ctx.db.prepare('SELECT * FROM backup_records WHERE id = ?').get(id) as unknown as Row | undefined
  if (!r) throw new AppError('NOT_FOUND', 'Backup record not found')
  const v = verifyBackup(ctx, id)
  if (!v.ok) throw new AppError('VALIDATION', `Backup failed verification: ${v.detail}`)
  copyFileSync(r.file_path, destPath)
  audit(ctx.db, {
    userId: actor.id,
    username: actor.username,
    action: 'BACKUP_EXPORTED',
    entityType: 'backup_records',
    entityId: id,
    newValue: { fileName: r.file_name, destPath, sha256: r.sha256 }
  })
  return { path: destPath, sha256: r.sha256 }
}

export async function importAndRestoreBackup(ctx: AppContext, actor: SessionUser, sourcePath: string): Promise<void> {
  if (!existsSync(sourcePath) || !statSync(sourcePath).isFile()) {
    throw new AppError('VALIDATION', 'Selected backup file does not exist')
  }
  const v = verifyDatabaseFile(sourcePath)
  if (!v.ok) throw new AppError('VALIDATION', `Selected file is not a valid MyLab database backup: ${v.detail}`)

  const sha = sha256File(sourcePath)
  const size = statSync(sourcePath).size

  // Safety net: snapshot the live state before swapping files.
  await createBackup(ctx, 'PRE_RESTORE', actor, 'Automatic snapshot before external restore')

  const importedName = `heartland-${stamp()}-imported.sqlite`
  const importedPath = join(ctx.backupDir, importedName)
  copyFileSync(sourcePath, importedPath)
  const fix = new DatabaseSync(importedPath)
  fix.exec('PRAGMA journal_mode = DELETE')
  fix.close()
  const archivedSha = sha256File(importedPath)
  const archivedSize = statSync(importedPath).size

  const knownRecords = ctx.db.prepare('SELECT * FROM backup_records').all() as unknown as Row[]

  ctx.close()
  try {
    for (const suffix of ['-wal', '-shm']) rmSync(ctx.dbPath + suffix, { force: true })
    copyFileSync(importedPath, ctx.dbPath)
  } finally {
    ctx.reopen()
  }

  const have = new Set((ctx.db.prepare('SELECT file_name FROM backup_records').all() as { file_name: string }[]).map((x) => x.file_name))
  transaction(ctx.db, () => {
    const ins = ctx.db.prepare(
      `INSERT INTO backup_records (file_name, file_path, size_bytes, sha256, kind, status, note, created_by, created_at)
       VALUES (?,?,?,?,?,?,?,?,?)`
    )
    for (const k of knownRecords) {
      if (!have.has(k.file_name)) ins.run(k.file_name, k.file_path, k.size_bytes, k.sha256, k.kind, k.status, k.note, k.created_by, k.created_at)
    }
    const importedRes = ins.run(
      importedName,
      importedPath,
      archivedSize,
      archivedSha,
      'MANUAL',
      'VERIFIED',
      'Imported from external file',
      actor.username,
      new Date().toISOString()
    )
    audit(ctx.db, {
      userId: actor.id,
      username: actor.username,
      action: 'BACKUP_RESTORED',
      entityType: 'backup_records',
      entityId: Number(importedRes.lastInsertRowid),
      newValue: { fileName: importedName, sourceSha256: sha, sourceSizeBytes: size, archivedSha256: archivedSha }
    })
  })
}

/** Runs at startup and hourly: creates an automatic backup when one is due. */
export async function runAutoBackupIfDue(ctx: AppContext): Promise<BackupRecord | null> {
  const s = getSettings(ctx.db)
  if (!s.autoBackupEnabled) return null
  const last = ctx.db
    .prepare("SELECT created_at FROM backup_records WHERE kind = 'AUTOMATIC' AND status = 'VERIFIED' ORDER BY id DESC LIMIT 1")
    .get() as { created_at: string } | undefined
  const due = !last || Date.now() - new Date(last.created_at).getTime() >= s.autoBackupIntervalHours * 3_600_000
  if (!due) return null
  return createBackup(ctx, 'AUTOMATIC', null)
}
