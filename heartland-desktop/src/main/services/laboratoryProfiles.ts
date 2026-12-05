import type { Db } from '../db/database'
import {
  DATE_FORMATS,
  UNITS_SYSTEMS,
  labProfileCreateSchema,
  labProfileUpdateSchema,
  type DateFormatOption,
  type LaboratoryProfile,
  type PublicLaboratoryIdentity,
  type UnitsSystem
} from '@shared/laboratoryProfile'
import type { SessionUser } from '@shared/types'
import type { z } from 'zod'
import { AppError } from './errors'
import { audit } from './audit'

interface LabRow {
  id: number
  organization_id: number
  code: string
  name: string
  is_active: number
  tagline: string
  logo_data_url: string
  address: string
  physical_location: string
  country: string
  telephone: string
  email: string
  website: string
  registration_number: string
  accreditation_info: string
  report_header: string
  report_footer: string
  report_id_prefix: string
  report_disclaimer_1: string
  report_disclaimer_2: string
  show_signatures: number
  show_stamp: number
  stamp_data_url: string
  use_legacy_crest: number
  default_units_system: string
  enabled_modules_json: string
  applicable_standards_json: string
  date_format: string
  decimal_places: number
  report_preferences_json: string
  created_at: string
  updated_at: string
}

function parseJsonArray(raw: string): string[] {
  try {
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : []
  } catch {
    return []
  }
}

function parseJsonObject(raw: string): Record<string, unknown> {
  try {
    const parsed = JSON.parse(raw)
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : {}
  } catch {
    return {}
  }
}

function readJsonAppSetting<T>(db: Db, key: string): T | undefined {
  const row = db.prepare('SELECT value FROM application_settings WHERE key = ?').get(key) as { value: string } | undefined
  if (!row) return undefined
  try {
    return JSON.parse(row.value) as T
  } catch {
    return undefined
  }
}

function toLaboratoryProfile(row: LabRow, activeId: number): LaboratoryProfile {
  const units = UNITS_SYSTEMS.includes(row.default_units_system as UnitsSystem)
    ? (row.default_units_system as UnitsSystem)
    : 'SI'
  const dateFmt = DATE_FORMATS.includes(row.date_format as DateFormatOption)
    ? (row.date_format as DateFormatOption)
    : 'YYYY-MM-DD'

  return {
    id: row.id,
    organizationId: row.organization_id,
    code: row.code,
    name: row.name,
    isActive: row.is_active === 1,
    isSelectedActive: row.id === activeId,
    tagline: row.tagline ?? '',
    logoDataUrl: row.logo_data_url ?? '',
    address: row.address ?? '',
    physicalLocation: row.physical_location ?? '',
    country: row.country ?? '',
    telephone: row.telephone ?? '',
    email: row.email ?? '',
    website: row.website ?? '',
    registrationNumber: row.registration_number ?? '',
    accreditationInfo: row.accreditation_info ?? '',
    reportHeader: row.report_header ?? '',
    reportFooter: row.report_footer ?? '',
    reportIdPrefix: row.report_id_prefix || 'LAB',
    reportDisclaimer1: row.report_disclaimer_1 ?? '',
    reportDisclaimer2: row.report_disclaimer_2 ?? '',
    showSignatures: row.show_signatures === 1,
    showStamp: row.show_stamp === 1,
    stampDataUrl: row.stamp_data_url ?? '',
    useLegacyCrest: row.use_legacy_crest === 1,
    defaultUnitsSystem: units,
    enabledModules: parseJsonArray(row.enabled_modules_json),
    applicableStandards: parseJsonArray(row.applicable_standards_json),
    dateFormat: dateFmt,
    decimalPlaces: Number.isFinite(row.decimal_places) ? row.decimal_places : 2,
    reportPreferences: parseJsonObject(row.report_preferences_json),
    createdAt: row.created_at,
    updatedAt: row.updated_at
  }
}

function getConfiguredActiveLabId(db: Db): number {
  const raw = readJsonAppSetting<number>(db, 'app.activeLaboratoryId')
  if (typeof raw === 'number' && Number.isInteger(raw) && raw > 0) return raw
  const first = db.prepare('SELECT id FROM laboratories WHERE is_active = 1 ORDER BY id ASC LIMIT 1').get() as
    | { id: number }
    | undefined
  return first?.id ?? 1
}

function hasLaboratoriesProfileSchema(db: Db): boolean {
  const col = db.prepare("SELECT 1 FROM pragma_table_info('laboratories') WHERE name = 'report_id_prefix'").get()
  return Boolean(col)
}

/**
 * Ensures at least one laboratory row exists and preserves any legacy custom stamp/address
 * saved in application_settings before migration v20.
 */
function syncLegacySettingsIntoActiveProfileIfNeeded(db: Db, row: LabRow): LabRow {
  const syncedKey = `app.legacySyncedLab.${row.id}`
  const already = db.prepare('SELECT 1 FROM application_settings WHERE key = ?').get(syncedKey)
  if (already) return row

  const legacyStamp = readJsonAppSetting<string>(db, 'app.laboratoryStampDataUrl') ?? ''
  const legacyAddress = readJsonAppSetting<string>(db, 'app.laboratoryAddress') ?? ''
  const legacyName = readJsonAppSetting<string>(db, 'app.laboratoryName') ?? ''

  const patchStamp = !row.stamp_data_url && legacyStamp ? legacyStamp : row.stamp_data_url
  const patchAddress = legacyAddress.trim() && legacyAddress.trim() !== row.address ? legacyAddress.trim() : row.address
  const patchName =
    legacyName.trim() && legacyName.trim() !== 'Heartland Laboratory' && legacyName.trim() !== row.name
      ? legacyName.trim()
      : row.name

  if (patchStamp !== row.stamp_data_url || patchAddress !== row.address || patchName !== row.name) {
    db.prepare(
      `UPDATE laboratories
       SET stamp_data_url = ?, address = ?, name = ?, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')
       WHERE id = ?`
    ).run(patchStamp, patchAddress, patchName, row.id)
    row = { ...row, stamp_data_url: patchStamp, address: patchAddress, name: patchName }
  }

  db.prepare(
    "INSERT OR IGNORE INTO application_settings (key, value) VALUES (?, '1')"
  ).run(syncedKey)

  return row
}

export function listLaboratoryProfiles(db: Db): LaboratoryProfile[] {
  if (!hasLaboratoriesProfileSchema(db)) return []
  const activeId = getConfiguredActiveLabId(db)
  const rows = db.prepare('SELECT * FROM laboratories ORDER BY id ASC').all() as unknown as LabRow[]
  return rows.map((r) => toLaboratoryProfile(r, activeId))
}

export function getLaboratoryProfile(db: Db, id: number): LaboratoryProfile {
  if (!hasLaboratoriesProfileSchema(db)) {
    throw new AppError('INTERNAL', 'Laboratory profile schema is not initialized')
  }
  const activeId = getConfiguredActiveLabId(db)
  const row = db.prepare('SELECT * FROM laboratories WHERE id = ?').get(id) as unknown as LabRow | undefined
  if (!row) throw new AppError('NOT_FOUND', 'Laboratory profile not found')
  return toLaboratoryProfile(row, activeId)
}

export function getActiveLaboratoryProfile(db: Db): LaboratoryProfile {
  if (!hasLaboratoriesProfileSchema(db)) {
    const legacyName = readJsonAppSetting<string>(db, 'app.laboratoryName') || 'MyLab Laboratory'
    const legacyAddress = readJsonAppSetting<string>(db, 'app.laboratoryAddress') || ''
    const legacyStamp = readJsonAppSetting<string>(db, 'app.laboratoryStampDataUrl') || ''
    return {
      id: 1,
      organizationId: 1,
      code: 'LAB-1',
      name: legacyName,
      isActive: true,
      isSelectedActive: true,
      tagline: '',
      logoDataUrl: '',
      address: legacyAddress,
      physicalLocation: '',
      country: '',
      telephone: '',
      email: '',
      website: '',
      registrationNumber: '',
      accreditationInfo: '',
      reportHeader: legacyName.toUpperCase(),
      reportFooter: legacyName,
      reportIdPrefix: 'LAB',
      reportDisclaimer1: '',
      reportDisclaimer2: '',
      showSignatures: true,
      showStamp: true,
      stampDataUrl: legacyStamp,
      useLegacyCrest: false,
      defaultUnitsSystem: 'SI',
      enabledModules: [],
      applicableStandards: [],
      dateFormat: 'YYYY-MM-DD',
      decimalPlaces: 2,
      reportPreferences: {},
      createdAt: '',
      updatedAt: ''
    }
  }

  let activeId = getConfiguredActiveLabId(db)
  let row = db.prepare('SELECT * FROM laboratories WHERE id = ?').get(activeId) as unknown as LabRow | undefined
  if (!row) {
    row = db.prepare('SELECT * FROM laboratories WHERE is_active = 1 ORDER BY id ASC LIMIT 1').get() as unknown as
      | LabRow
      | undefined
  }
  if (!row) {
    // Seed a neutral laboratory profile if none exists
    db.prepare(
      "INSERT OR IGNORE INTO organizations (id, code, name) VALUES (1, 'DEFAULT', 'Independent Laboratory')"
    ).run()
    const ins = db
      .prepare(
        `INSERT INTO laboratories (organization_id, code, name, report_header, report_footer, report_id_prefix)
         VALUES (1, 'LAB-01', 'MyLab Laboratory', 'MYLAB LABORATORY', 'MyLab Laboratory', 'LAB')`
      )
      .run()
    activeId = Number(ins.lastInsertRowid)
    row = db.prepare('SELECT * FROM laboratories WHERE id = ?').get(activeId) as unknown as LabRow
    db.prepare(
      "INSERT OR REPLACE INTO application_settings (key, value) VALUES ('app.activeLaboratoryId', ?)"
    ).run(JSON.stringify(activeId))
  } else if (row.id !== activeId) {
    activeId = row.id
  }

  row = syncLegacySettingsIntoActiveProfileIfNeeded(db, row)
  return toLaboratoryProfile(row, activeId)
}

export function getPublicLaboratoryIdentity(db: Db): PublicLaboratoryIdentity {
  const p = getActiveLaboratoryProfile(db)
  return {
    id: p.id,
    code: p.code,
    name: p.name,
    tagline: p.tagline,
    logoDataUrl: p.logoDataUrl,
    country: p.country
  }
}

export function createLaboratoryProfile(
  db: Db,
  actor: SessionUser,
  input: z.input<typeof labProfileCreateSchema>
): LaboratoryProfile {
  const d = labProfileCreateSchema.parse(input)
  const dup = db.prepare('SELECT id FROM laboratories WHERE LOWER(code) = LOWER(?)').get(d.code) as
    | { id: number }
    | undefined
  if (dup) throw new AppError('CONFLICT', `A laboratory profile with code "${d.code}" already exists`)

  const org = db.prepare('SELECT id FROM organizations ORDER BY id ASC LIMIT 1').get() as { id: number } | undefined
  const orgId = org?.id ?? 1

  db.exec('BEGIN IMMEDIATE')
  try {
    const res = db
      .prepare(
        `INSERT INTO laboratories (
          organization_id, code, name, is_active, tagline, logo_data_url, address, physical_location,
          country, telephone, email, website, registration_number, accreditation_info,
          report_header, report_footer, report_id_prefix, report_disclaimer_1, report_disclaimer_2,
          show_signatures, show_stamp, stamp_data_url, use_legacy_crest,
          default_units_system, enabled_modules_json, applicable_standards_json,
          date_format, decimal_places, report_preferences_json
        ) VALUES (?, ?, ?, 1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        orgId,
        d.code,
        d.name,
        d.tagline,
        d.logoDataUrl,
        d.address,
        d.physicalLocation,
        d.country,
        d.telephone,
        d.email,
        d.website,
        d.registrationNumber,
        d.accreditationInfo,
        d.reportHeader || d.name.toUpperCase(),
        d.reportFooter || d.name,
        d.reportIdPrefix,
        d.reportDisclaimer1,
        d.reportDisclaimer2,
        d.showSignatures ? 1 : 0,
        d.showStamp ? 1 : 0,
        d.stampDataUrl,
        d.useLegacyCrest ? 1 : 0,
        d.defaultUnitsSystem,
        JSON.stringify(d.enabledModules),
        JSON.stringify(d.applicableStandards),
        d.dateFormat,
        d.decimalPlaces,
        JSON.stringify(d.reportPreferences)
      )
    const id = Number(res.lastInsertRowid)
    if (d.activateImmediately) {
      activateLabIdInTx(db, id, d.name, d.address, d.stampDataUrl)
    }
    audit(db, {
      userId: actor.id,
      username: actor.username,
      action: 'LAB_PROFILE_CREATED',
      entityType: 'laboratories',
      entityId: id,
      newValue: { code: d.code, name: d.name, activateImmediately: d.activateImmediately }
    })
    db.exec('COMMIT')
    return getLaboratoryProfile(db, id)
  } catch (e) {
    db.exec('ROLLBACK')
    throw e
  }
}

function activateLabIdInTx(db: Db, id: number, name: string, address: string, stampDataUrl: string): void {
  const up = db.prepare(
    `INSERT INTO application_settings (key, value, updated_at) VALUES (?, ?, strftime('%Y-%m-%dT%H:%M:%fZ','now'))
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`
  )
  up.run('app.activeLaboratoryId', JSON.stringify(id))
  up.run('app.laboratoryName', JSON.stringify(name))
  up.run('app.laboratoryAddress', JSON.stringify(address))
  up.run('app.laboratoryStampDataUrl', JSON.stringify(stampDataUrl))
  up.run(`app.legacySyncedLab.${id}`, '1')
}

export function updateLaboratoryProfile(
  db: Db,
  actor: SessionUser,
  input: z.input<typeof labProfileUpdateSchema>
): LaboratoryProfile {
  const d = labProfileUpdateSchema.parse(input)
  const before = getLaboratoryProfile(db, d.id)
  const dup = db
    .prepare('SELECT id FROM laboratories WHERE LOWER(code) = LOWER(?) AND id <> ?')
    .get(d.code, d.id) as { id: number } | undefined
  if (dup) throw new AppError('CONFLICT', `Another laboratory profile already uses code "${d.code}"`)

  db.exec('BEGIN IMMEDIATE')
  try {
    db.prepare(
      `UPDATE laboratories
       SET code = ?, name = ?, tagline = ?, logo_data_url = ?, address = ?, physical_location = ?,
           country = ?, telephone = ?, email = ?, website = ?, registration_number = ?, accreditation_info = ?,
           report_header = ?, report_footer = ?, report_id_prefix = ?, report_disclaimer_1 = ?, report_disclaimer_2 = ?,
           show_signatures = ?, show_stamp = ?, stamp_data_url = ?, use_legacy_crest = ?,
           default_units_system = ?, enabled_modules_json = ?, applicable_standards_json = ?,
           date_format = ?, decimal_places = ?, report_preferences_json = ?,
           updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')
       WHERE id = ?`
    ).run(
      d.code,
      d.name,
      d.tagline,
      d.logoDataUrl,
      d.address,
      d.physicalLocation,
      d.country,
      d.telephone,
      d.email,
      d.website,
      d.registrationNumber,
      d.accreditationInfo,
      d.reportHeader,
      d.reportFooter,
      d.reportIdPrefix,
      d.reportDisclaimer1,
      d.reportDisclaimer2,
      d.showSignatures ? 1 : 0,
      d.showStamp ? 1 : 0,
      d.stampDataUrl,
      d.useLegacyCrest ? 1 : 0,
      d.defaultUnitsSystem,
      JSON.stringify(d.enabledModules),
      JSON.stringify(d.applicableStandards),
      d.dateFormat,
      d.decimalPlaces,
      JSON.stringify(d.reportPreferences),
      d.id
    )

    if (getConfiguredActiveLabId(db) === d.id) {
      activateLabIdInTx(db, d.id, d.name, d.address, d.stampDataUrl)
    }

    audit(db, {
      userId: actor.id,
      username: actor.username,
      action: 'LAB_PROFILE_UPDATED',
      entityType: 'laboratories',
      entityId: d.id,
      previousValue: { code: before.code, name: before.name },
      newValue: { code: d.code, name: d.name }
    })
    db.exec('COMMIT')
    return getLaboratoryProfile(db, d.id)
  } catch (e) {
    db.exec('ROLLBACK')
    throw e
  }
}

export function setActiveLaboratoryProfile(db: Db, actor: SessionUser, id: number): LaboratoryProfile {
  const target = getLaboratoryProfile(db, id)
  const prevId = getConfiguredActiveLabId(db)
  db.exec('BEGIN IMMEDIATE')
  try {
    activateLabIdInTx(db, target.id, target.name, target.address, target.stampDataUrl)
    audit(db, {
      userId: actor.id,
      username: actor.username,
      action: 'LAB_PROFILE_ACTIVATED',
      entityType: 'laboratories',
      entityId: target.id,
      previousValue: { activeLaboratoryId: prevId },
      newValue: { activeLaboratoryId: target.id, name: target.name }
    })
    db.exec('COMMIT')
    return getLaboratoryProfile(db, target.id)
  } catch (e) {
    db.exec('ROLLBACK')
    throw e
  }
}

export function deleteLaboratoryProfile(db: Db, actor: SessionUser, id: number): void {
  const target = getLaboratoryProfile(db, id)
  const activeId = getConfiguredActiveLabId(db)
  if (target.id === activeId) {
    throw new AppError('CONFLICT', 'Cannot delete the currently active laboratory profile. Switch to another profile first.')
  }
  const all = listLaboratoryProfiles(db)
  if (all.length <= 1) {
    throw new AppError('CONFLICT', 'At least one laboratory profile must remain configured.')
  }
  const usedInProjects = db.prepare('SELECT 1 FROM projects WHERE laboratory_id = ? LIMIT 1').get(id)
  const usedInUsers = db.prepare('SELECT 1 FROM users WHERE laboratory_id = ? LIMIT 1').get(id)
  if (usedInProjects || usedInUsers) {
    throw new AppError(
      'CONFLICT',
      'Cannot delete a laboratory profile referenced by existing users or projects.'
    )
  }

  db.exec('BEGIN IMMEDIATE')
  try {
    db.prepare('DELETE FROM laboratories WHERE id = ?').run(id)
    audit(db, {
      userId: actor.id,
      username: actor.username,
      action: 'LAB_PROFILE_DELETED',
      entityType: 'laboratories',
      entityId: id,
      previousValue: { code: target.code, name: target.name }
    })
    db.exec('COMMIT')
  } catch (e) {
    db.exec('ROLLBACK')
    throw e
  }
}

