import { writeFileSync } from 'node:fs'
import PDFDocument from 'pdfkit'
import type { z } from 'zod'
import {
  EQUIP_VERIF_APPARATUS_LABELS,
  EQUIP_VERIF_DOC_META,
  EQUIP_VERIF_TEMPLATES,
  MDD_MOULD_1L_TEMPLATE,
  type EquipVerifItemCompliance,
  type EquipVerifItemRecord,
  type EquipVerifSheetDetail,
  type EquipVerifSheetRecord,
  type VerifiedMouldOption
} from '@shared/equipVerification'
import {
  equipVerifCreateSchema,
  equipVerifExportSchema,
  equipVerifItemUpdateSchema,
  equipVerifListSchema,
  equipVerifMouldsListSchema,
  equipVerifSheetUpdateSchema,
  equipVerifSignOffSchema
} from '@shared/schemas-equipVerification'
import type { SessionUser } from '@shared/types'
import { transaction, type Db } from '../db/database'
import { ensureMouldVerificationComponents } from '../db/equipVerificationSeed'
import { drawDataUrlImage } from '../reports/pdfEngine'
import { mapDbError } from './access'
import { audit } from './audit'
import { AppError } from './errors'
import { getActiveLaboratoryProfile } from './laboratoryProfiles'
import { getSettings } from './settings'
import { lookupUserSignature } from './users'
import { buildXlsxWorkbook, type XlsxCell, type XlsxSheet, type XlsxStyleId } from './xlsxWriter'

export function evaluateItemCompliance(
  item: Pick<
    EquipVerifItemRecord,
    'measured_value' | 'min_limit' | 'max_limit' | 'secondary_measured' | 'secondary_min' | 'secondary_max'
  >
): EquipVerifItemCompliance {
  const hasPrimaryLimits = item.min_limit !== null || item.max_limit !== null
  const hasSecondarySpec = item.secondary_min !== null || item.secondary_max !== null

  if (item.measured_value === null && (!hasSecondarySpec || item.secondary_measured === null)) {
    return 'PENDING'
  }
  if (hasSecondarySpec && (item.measured_value === null || item.secondary_measured === null)) {
    // Partially measured on dual-column Flakiness Index gauge; still check whichever is filled
    if (
      item.measured_value !== null &&
      ((item.min_limit !== null && item.measured_value < item.min_limit) ||
        (item.max_limit !== null && item.measured_value > item.max_limit))
    ) {
      return 'OUT_OF_TOLERANCE'
    }
    if (
      item.secondary_measured !== null &&
      ((item.secondary_min !== null && item.secondary_measured < item.secondary_min) ||
        (item.secondary_max !== null && item.secondary_measured > item.secondary_max))
    ) {
      return 'OUT_OF_TOLERANCE'
    }
    return 'PENDING'
  }

  if (item.measured_value === null) return 'PENDING'

  if (hasPrimaryLimits) {
    if (item.min_limit !== null && item.measured_value < item.min_limit) return 'OUT_OF_TOLERANCE'
    if (item.max_limit !== null && item.measured_value > item.max_limit) return 'OUT_OF_TOLERANCE'
  }
  if (hasSecondarySpec && item.secondary_measured !== null) {
    if (item.secondary_min !== null && item.secondary_measured < item.secondary_min) return 'OUT_OF_TOLERANCE'
    if (item.secondary_max !== null && item.secondary_measured > item.secondary_max) return 'OUT_OF_TOLERANCE'
  }
  return 'PASS'
}

function hydrateItems(items: EquipVerifItemRecord[]): EquipVerifItemRecord[] {
  return items.map((it) => ({
    ...it,
    compliance: evaluateItemCompliance(it)
  }))
}

export function listEquipVerifSheets(
  db: Db,
  input: z.input<typeof equipVerifListSchema> = {}
): EquipVerifSheetRecord[] {
  const f = equipVerifListSchema.parse(input)
  const like = f.search ? `%${f.search.replace(/[\\%_]/g, (c) => `\\${c}`)}%` : null
  const rows = db
    .prepare(
      `SELECT * FROM equip_verification_sheets
       WHERE (?1 IS NULL OR apparatus_type = ?1)
         AND (?2 IS NULL OR equipment_code LIKE ?2 ESCAPE '\\' OR sheet_group LIKE ?2 ESCAPE '\\' OR COALESCE(verified_by_name, '') LIKE ?2 ESCAPE '\\')
       ORDER BY apparatus_type ASC, sheet_group ASC, equipment_code ASC, id ASC`
    )
    .all(f.apparatusType ?? null, like) as unknown as EquipVerifSheetRecord[]

  return rows.map((s) => {
    const rawItems = db
      .prepare('SELECT * FROM equip_verification_items WHERE sheet_id = ? ORDER BY sort_order ASC')
      .all(s.id) as unknown as EquipVerifItemRecord[]
    const items = hydrateItems(rawItems)
    const measured = items.filter((i) => i.measured_value !== null || i.secondary_measured !== null).length
    const pass = items.filter((i) => i.compliance === 'PASS').length
    const fail = items.filter((i) => i.compliance === 'OUT_OF_TOLERANCE').length
    const pending = items.filter((i) => i.compliance === 'PENDING').length
    return {
      ...s,
      total_items: items.length,
      measured_items: measured,
      pass_count: pass,
      fail_count: fail,
      pending_count: pending
    }
  })
}

export function getEquipVerifSheet(db: Db, sheetId: number): EquipVerifSheetDetail {
  const sheet = db
    .prepare('SELECT * FROM equip_verification_sheets WHERE id = ?')
    .get(sheetId) as unknown as EquipVerifSheetRecord | undefined
  if (!sheet) throw new AppError('NOT_FOUND', 'Equipment verification sheet not found')

  if (sheet.apparatus_type === 'CBR_MOULD' || sheet.apparatus_type === 'MDD_MOULD') {
    ensureMouldVerificationComponents(db, sheetId)
  }

  const rawItems = db
    .prepare('SELECT * FROM equip_verification_items WHERE sheet_id = ? ORDER BY sort_order ASC, id ASC')
    .all(sheetId) as unknown as EquipVerifItemRecord[]
  const items = hydrateItems(rawItems)

  const approverProfile =
    sheet.status === 'APPROVED'
      ? lookupUserSignature(db, { userId: sheet.approved_by, fullName: sheet.approved_by_name })
      : { signatureDataUrl: null, stampDataUrl: null }
  const labStamp = sheet.status === 'APPROVED' ? getSettings(db).laboratoryStampDataUrl || null : null

  return {
    sheet: {
      ...sheet,
      mould_label: sheet.mould_label ?? '',
      approved_by_signature: approverProfile.signatureDataUrl,
      approved_by_stamp: approverProfile.stampDataUrl,
      laboratory_stamp: labStamp,
      total_items: items.length,
      measured_items: items.filter((i) => i.measured_value !== null || i.secondary_measured !== null).length,
      pass_count: items.filter((i) => i.compliance === 'PASS').length,
      fail_count: items.filter((i) => i.compliance === 'OUT_OF_TOLERANCE').length,
      pending_count: items.filter((i) => i.compliance === 'PENDING').length
    },
    items
  }
}

export function listVerifiedMoulds(
  db: Db,
  input: z.input<typeof equipVerifMouldsListSchema> = {}
): VerifiedMouldOption[] {
  const f = equipVerifMouldsListSchema.parse(input)
  const rows = db
    .prepare(
      `SELECT id, apparatus_type, equipment_code, mould_label, mould_weight_g, mould_volume_cm3, status, verification_date
       FROM equip_verification_sheets
       WHERE apparatus_type IN ('MDD_MOULD', 'CBR_MOULD')
         AND (?1 IS NULL OR apparatus_type = ?1)
       ORDER BY
         CASE WHEN status = 'APPROVED' THEN 0 ELSE 1 END,
         CASE WHEN mould_weight_g IS NOT NULL AND mould_volume_cm3 IS NOT NULL THEN 0 ELSE 1 END,
         CASE WHEN TRIM(COALESCE(mould_label, '')) <> '' THEN 0 ELSE 1 END,
         apparatus_type ASC,
         equipment_code ASC`
    )
    .all(f.apparatusType ?? null) as unknown as {
    id: number
    apparatus_type: 'MDD_MOULD' | 'CBR_MOULD'
    equipment_code: string
    mould_label: string | null
    mould_weight_g: number | null
    mould_volume_cm3: number | null
    status: EquipVerifSheetRecord['status']
    verification_date: string
  }[]

  return rows.map((r) => ({
    id: r.id,
    apparatusType: r.apparatus_type,
    equipmentCode: r.equipment_code,
    mouldLabel: r.mould_label ?? '',
    mouldWeightG: r.mould_weight_g ?? null,
    mouldVolumeCm3: r.mould_volume_cm3 ?? null,
    status: r.status,
    verificationDate: r.verification_date
  }))
}

export function createEquipVerifSheet(
  db: Db,
  actor: SessionUser,
  input: z.input<typeof equipVerifCreateSchema>
): EquipVerifSheetDetail {
  const d = equipVerifCreateSchema.parse(input)
  const template =
    d.apparatusType === 'MDD_MOULD' && d.variant === '105MM_1L'
      ? MDD_MOULD_1L_TEMPLATE
      : EQUIP_VERIF_TEMPLATES[d.apparatusType]

  const groupName = d.sheetGroup?.trim() || `${EQUIP_VERIF_APPARATUS_LABELS[d.apparatusType]}_${d.equipmentCode}`

  try {
    const newId = transaction(db, () => {
      const res = db
        .prepare(
          `INSERT INTO equip_verification_sheets (
            apparatus_type, sheet_group, equipment_code, mould_label, mould_weight_g, mould_volume_cm3,
            verification_date, verified_by_name,
            doc_no, issue_no, rev_no, effective_date, revision_date, status, created_by
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'OPEN', ?)`
        )
        .run(
          d.apparatusType,
          groupName,
          d.equipmentCode,
          d.mouldLabel ?? '',
          d.mouldWeightG ?? null,
          d.mouldVolumeCm3 ?? null,
          d.verificationDate,
          d.verifiedByName || actor.fullName,
          EQUIP_VERIF_DOC_META.docNo,
          EQUIP_VERIF_DOC_META.issueNo,
          EQUIP_VERIF_DOC_META.revNo,
          EQUIP_VERIF_DOC_META.effectiveDate,
          EQUIP_VERIF_DOC_META.revisionDate,
          actor.id
        )
      const sheetId = Number(res.lastInsertRowid)
      const insItem = db.prepare(
        `INSERT INTO equip_verification_items (
          sheet_id, sort_order, component_name, unit, recommended_spec, min_limit, max_limit,
          secondary_recommended, secondary_min, secondary_max, updated_by
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      template.forEach((comp, idx) => {
        insItem.run(
          sheetId,
          idx + 1,
          comp.component_name,
          comp.unit,
          comp.recommended_spec,
          comp.min_limit,
          comp.max_limit,
          comp.secondary_recommended ?? null,
          comp.secondary_min ?? null,
          comp.secondary_max ?? null,
          actor.id
        )
      })
      audit(db, {
        userId: actor.id,
        username: actor.username,
        action: 'EQUIP_VERIF_SHEET_CREATED',
        entityType: 'equip_verification_sheet',
        entityId: sheetId,
        newValue: { apparatusType: d.apparatusType, equipmentCode: d.equipmentCode, verificationDate: d.verificationDate }
      })
      return sheetId
    })
    return getEquipVerifSheet(db, newId)
  } catch (e) {
    mapDbError(e, {
      'UNIQUE constraint failed': `Verification sheet for ${d.equipmentCode} on ${d.verificationDate} already exists`
    })
  }
}

export function updateEquipVerifSheet(
  db: Db,
  actor: SessionUser,
  input: z.input<typeof equipVerifSheetUpdateSchema>
): EquipVerifSheetDetail {
  const d = equipVerifSheetUpdateSchema.parse(input)
  transaction(db, () => {
    const existing = db
      .prepare('SELECT * FROM equip_verification_sheets WHERE id = ?')
      .get(d.sheetId) as unknown as EquipVerifSheetRecord | undefined
    if (!existing) throw new AppError('NOT_FOUND', 'Verification sheet not found')
    if (existing.status === 'APPROVED') {
      throw new AppError('CONFLICT', 'Approved verification sheet is locked. Reopen it before editing.')
    }
    db.prepare(
      `UPDATE equip_verification_sheets
       SET mould_label = COALESCE(?, mould_label),
           mould_weight_g = CASE WHEN ? = 1 THEN ? ELSE mould_weight_g END,
           mould_volume_cm3 = CASE WHEN ? = 1 THEN ? ELSE mould_volume_cm3 END,
           verified_by_name = COALESCE(?, verified_by_name),
           verification_date = COALESCE(?, verification_date),
           remarks = ?,
           updated_at = datetime('now')
       WHERE id = ?`
    ).run(
      d.mouldLabel ?? null,
      d.mouldWeightG !== undefined ? 1 : 0,
      d.mouldWeightG ?? null,
      d.mouldVolumeCm3 !== undefined ? 1 : 0,
      d.mouldVolumeCm3 ?? null,
      d.verifiedByName,
      d.verificationDate ?? null,
      d.remarks,
      d.sheetId
    )
    audit(db, {
      userId: actor.id,
      username: actor.username,
      action: 'EQUIP_VERIF_SHEET_UPDATED',
      entityType: 'equip_verification_sheet',
      entityId: d.sheetId,
      newValue: {
        mouldLabel: d.mouldLabel,
        mouldWeightG: d.mouldWeightG,
        mouldVolumeCm3: d.mouldVolumeCm3,
        verifiedByName: d.verifiedByName,
        verificationDate: d.verificationDate,
        remarks: d.remarks
      }
    })
  })
  return getEquipVerifSheet(db, d.sheetId)
}

export function updateEquipVerifItem(
  db: Db,
  actor: SessionUser,
  input: z.input<typeof equipVerifItemUpdateSchema>
): EquipVerifSheetDetail {
  const d = equipVerifItemUpdateSchema.parse(input)
  const sheetId = transaction(db, () => {
    const item = db
      .prepare('SELECT * FROM equip_verification_items WHERE id = ?')
      .get(d.itemId) as unknown as EquipVerifItemRecord | undefined
    if (!item) throw new AppError('NOT_FOUND', 'Verification component row not found')

    const sheet = db
      .prepare('SELECT * FROM equip_verification_sheets WHERE id = ?')
      .get(item.sheet_id) as unknown as EquipVerifSheetRecord | undefined
    if (!sheet) throw new AppError('NOT_FOUND', 'Verification sheet not found')
    if (sheet.status === 'APPROVED') {
      throw new AppError('CONFLICT', 'Approved verification sheet is locked. Reopen it before editing measurements.')
    }

    db.prepare(
      `UPDATE equip_verification_items
       SET measured_value = ?, secondary_measured = ?, remarks = ?, updated_by = ?, updated_at = datetime('now')
       WHERE id = ?`
    ).run(d.measuredValue, d.secondaryMeasured, d.remarks, actor.id, d.itemId)

    db.prepare("UPDATE equip_verification_sheets SET updated_at = datetime('now') WHERE id = ?").run(sheet.id)

    audit(db, {
      userId: actor.id,
      username: actor.username,
      action: 'EQUIP_VERIF_ITEM_UPDATED',
      entityType: 'equip_verification_item',
      entityId: d.itemId,
      previousValue: { measured: item.measured_value, secondary: item.secondary_measured },
      newValue: { measured: d.measuredValue, secondary: d.secondaryMeasured, remarks: d.remarks }
    })
    return sheet.id
  })
  return getEquipVerifSheet(db, sheetId)
}

export function signOffEquipVerifSheet(
  db: Db,
  actor: SessionUser,
  input: z.input<typeof equipVerifSignOffSchema>
): EquipVerifSheetDetail {
  const d = equipVerifSignOffSchema.parse(input)
  return transaction(db, () => {
    const existing = db
      .prepare('SELECT * FROM equip_verification_sheets WHERE id = ?')
      .get(d.sheetId) as unknown as EquipVerifSheetRecord | undefined
    if (!existing) throw new AppError('NOT_FOUND', 'Verification sheet not found')

    if (d.stage === 'APPROVE') {
      db.prepare(
        `UPDATE equip_verification_sheets
         SET status = 'APPROVED', approved_by = ?, approved_by_name = ?, approved_at = datetime('now'),
             remarks = COALESCE(?, remarks), updated_at = datetime('now')
         WHERE id = ?`
      ).run(actor.id, actor.fullName, d.remarks ?? null, d.sheetId)
    } else {
      db.prepare(
        `UPDATE equip_verification_sheets
         SET status = 'OPEN', approved_by = NULL, approved_by_name = NULL, approved_at = NULL,
             updated_at = datetime('now')
         WHERE id = ?`
      ).run(d.sheetId)
    }

    audit(db, {
      userId: actor.id,
      username: actor.username,
      action: `EQUIP_VERIF_${d.stage}`,
      entityType: 'equip_verification_sheet',
      entityId: d.sheetId,
      previousValue: { status: existing.status },
      newValue: { stage: d.stage },
      reason: d.remarks
    })
    return getEquipVerifSheet(db, d.sheetId)
  })
}

function buildEquipVerifGroupSheet(groupName: string, details: EquipVerifSheetDetail[], labHeading: string): XlsxSheet {
  const first = details[0].sheet
  const isFlakiness = first.apparatus_type === 'FLAKINESS_INDEX'
  const colCount = isFlakiness ? 7 : 6

  const pad = (style: XlsxStyleId): XlsxCell[] => Array.from({ length: colCount }, () => ({ value: '', style }))

  const r1 = pad(2)
  r1[0] = { value: `${labHeading} — TEST FORMS`, style: 1 }
  r1[colCount - 2] = { value: `Document No: ${first.doc_no}`, style: 2 }
  r1[colCount - 1] = { value: `Issue ${first.issue_no} / Rev ${first.rev_no}`, style: 2 }

  const r2 = pad(2)
  r2[0] = { value: `DOC. TITLE: EQUIPMENT VERIFICATION — ${EQUIP_VERIF_APPARATUS_LABELS[first.apparatus_type].toUpperCase()}`, style: 2 }
  r2[colCount - 2] = { value: `Effective Date: ${first.effective_date ?? ''}`, style: 2 }
  r2[colCount - 1] = { value: `Revision Date: ${first.revision_date ?? ''}`, style: 2 }

  const r3 = pad(3)
  r3[0] = { value: `${groupName} (${details.length} apparatus unit${details.length === 1 ? '' : 's'})`, style: 3 }

  const rows: XlsxCell[][] = [r1, r2, r3]

  details.forEach((d, bIdx) => {
    const s = d.sheet
    if (bIdx > 0) rows.push([])

    const metaRow = pad(2)
    metaRow[0] = {
      value: `ID: ${s.equipment_code}${s.mould_label ? ` (Label: ${s.mould_label})` : ''}`,
      style: 2
    }
    metaRow[2] = { value: `Verified By: ${s.verified_by_name ?? '—'}`, style: 2 }
    metaRow[4] = { value: `Date: ${s.verification_date}`, style: 2 }
    metaRow[colCount - 1] = { value: `Status: ${s.status}`, style: 2 }
    rows.push(metaRow)

    if (s.mould_label || s.mould_weight_g != null || s.mould_volume_cm3 != null) {
      const mouldRow = pad(2)
      mouldRow[0] = { value: `Primary Label: ${s.mould_label || '—'}`, style: 2 }
      mouldRow[2] = {
        value: `Weight (excl. collar): ${s.mould_weight_g != null ? `${s.mould_weight_g} g` : '—'}`,
        style: 2
      }
      mouldRow[4] = {
        value: `Volume (excl. collar): ${s.mould_volume_cm3 != null ? `${s.mould_volume_cm3} cm³` : '—'}`,
        style: 2
      }
      rows.push(mouldRow)
    }

    if (isFlakiness) {
      rows.push([
        { value: 'Gauge', style: 4 },
        { value: 'Length Measured (mm)', style: 4 },
        { value: 'Length Recommended (mm)', style: 4 },
        { value: 'Width Measured (mm)', style: 4 },
        { value: 'Width Recommended (mm)', style: 4 },
        { value: 'Compliance', style: 4 },
        { value: 'Remarks', style: 4 }
      ])
    } else {
      rows.push([
        { value: 'Component', style: 4 },
        { value: 'Unit', style: 4 },
        { value: 'Measured', style: 4 },
        { value: 'Recommended Spec', style: 4 },
        { value: 'Compliance', style: 4 },
        { value: 'Remarks', style: 4 }
      ])
    }

    for (const item of d.items) {
      const comp = item.compliance ?? evaluateItemCompliance(item)
      const stStyle: XlsxStyleId = comp === 'OUT_OF_TOLERANCE' ? 7 : comp === 'PENDING' ? 8 : 5
      if (isFlakiness) {
        rows.push([
          { value: item.component_name, style: 5 },
          { value: item.measured_value, style: comp === 'OUT_OF_TOLERANCE' ? 7 : 6 },
          { value: item.recommended_spec, style: 5 },
          { value: item.secondary_measured, style: comp === 'OUT_OF_TOLERANCE' ? 7 : 6 },
          { value: item.secondary_recommended ?? '', style: 5 },
          { value: comp, style: stStyle },
          { value: item.remarks ?? '', style: 5 }
        ])
      } else {
        rows.push([
          { value: item.component_name, style: 5 },
          { value: item.unit, style: 5 },
          { value: item.measured_value, style: comp === 'OUT_OF_TOLERANCE' ? 7 : 6 },
          { value: item.recommended_spec, style: 5 },
          { value: comp, style: stStyle },
          { value: item.remarks ?? '', style: 5 }
        ])
      }
    }

    const footerRow = pad(5)
    footerRow[0] = { value: `Remarks: ${s.remarks || '—'}`, style: 5 }
    footerRow[2] = { value: `Approved by (TM): ${s.approved_by_name ?? 'Pending'}`, style: 5 }
    rows.push(footerRow)
  })

  return {
    name: groupName,
    columns: isFlakiness ? [22, 18, 20, 18, 20, 18, 22] : [30, 9, 14, 22, 18, 26],
    freezeRow: 3,
    merges: isFlakiness
      ? ['A1:E1', 'A2:E2', 'A3:G3']
      : ['A1:D1', 'A2:D2', 'A3:F3'],
    rows
  }
}

export function generateEquipVerifXlsxBuffer(
  db: Db,
  input: z.input<typeof equipVerifExportSchema> = {}
): { buffer: Buffer; sheetCount: number; rowCount: number } {
  const f = equipVerifExportSchema.parse(input)

  let rawSheets: EquipVerifSheetRecord[] = []
  if (f.sheetId && !f.allSheets) {
    rawSheets = [getEquipVerifSheet(db, f.sheetId).sheet]
  } else if (f.apparatusType && !f.allSheets) {
    rawSheets = listEquipVerifSheets(db, { apparatusType: f.apparatusType })
  } else {
    rawSheets = listEquipVerifSheets(db, {})
  }

  if (rawSheets.length === 0) {
    throw new AppError('NOT_FOUND', 'No equipment verification sheets found to export')
  }

  const byGroup = new Map<string, EquipVerifSheetDetail[]>()
  let totalItems = 0
  for (const s of rawSheets) {
    const detail = getEquipVerifSheet(db, s.id)
    totalItems += detail.items.length
    const list = byGroup.get(s.sheet_group) ?? []
    list.push(detail)
    byGroup.set(s.sheet_group, list)
  }

  const labHeading = getActiveLaboratoryProfile(db).name.toUpperCase()
  const xlsxSheets: XlsxSheet[] = []
  for (const [grp, details] of byGroup.entries()) {
    xlsxSheets.push(buildEquipVerifGroupSheet(grp, details, labHeading))
  }

  return {
    buffer: buildXlsxWorkbook(xlsxSheets),
    sheetCount: xlsxSheets.length,
    rowCount: totalItems
  }
}

export function exportEquipVerifXlsx(
  db: Db,
  actor: SessionUser,
  targetPath: string,
  input: z.input<typeof equipVerifExportSchema> = {}
): { path: string; sheetCount: number; rowCount: number } {
  const f = equipVerifExportSchema.parse(input)
  const { buffer, sheetCount, rowCount } = generateEquipVerifXlsxBuffer(db, f)
  writeFileSync(targetPath, buffer)
  audit(db, {
    userId: actor.id,
    username: actor.username,
    action: 'EQUIP_VERIF_EXPORTED_XLSX',
    entityType: 'equip_verification_export',
    entityId: f.sheetId ?? 0,
    newValue: { targetPath, sheetCount, rowCount }
  })
  return { path: targetPath, sheetCount, rowCount }
}

export async function generateEquipVerifPdfBuffer(
  db: Db,
  input: z.input<typeof equipVerifExportSchema> = {}
): Promise<{ buffer: Buffer; rowCount: number }> {
  const f = equipVerifExportSchema.parse(input)
  const targets: EquipVerifSheetRecord[] =
    f.sheetId && !f.allSheets
      ? [getEquipVerifSheet(db, f.sheetId).sheet]
      : f.apparatusType && !f.allSheets
        ? listEquipVerifSheets(db, { apparatusType: f.apparatusType })
        : listEquipVerifSheets(db, {})

  if (targets.length === 0) {
    throw new AppError('NOT_FOUND', 'No equipment verification sheets available')
  }

  const doc = new PDFDocument({ size: 'A4', layout: 'portrait', margin: 32, bufferPages: true })
  const chunks: Buffer[] = []
  doc.on('data', (c: Buffer) => chunks.push(c))

  const labHeading = getActiveLaboratoryProfile(db).name.toUpperCase()
  const pageWidth = doc.page.width - 64
  let totalItems = 0

  targets.forEach((s, idx) => {
    if (idx > 0) doc.addPage()
    const detail = getEquipVerifSheet(db, s.id)
    const ds = detail.sheet
    totalItems += detail.items.length

    let y = 28
    doc.lineWidth(0.75).strokeColor('#334155').rect(32, y, pageWidth, 62).stroke()
    doc.font('Helvetica-Bold').fontSize(10.5).fillColor('#0f172a').text(labHeading, 40, y + 6)
    doc.font('Helvetica').fontSize(8.5).fillColor('#334155').text(
      `EQUIPMENT VERIFICATION (${ds.doc_no}) — ${EQUIP_VERIF_APPARATUS_LABELS[ds.apparatus_type]}`,
      40,
      y + 21
    )
    doc.fontSize(8).text(
      `ID: ${ds.equipment_code}${ds.mould_label ? `  |  Label: ${ds.mould_label}` : ''}  |  Verified By: ${ds.verified_by_name ?? '—'}  |  Date: ${ds.verification_date}  |  Status: ${ds.status}`,
      40,
      y + 34
    )
    doc.fontSize(7.5).text(
      `Mould Mass (excl. collar): ${ds.mould_weight_g != null ? `${ds.mould_weight_g} g` : '—'}  |  Mould Volume (excl. collar): ${ds.mould_volume_cm3 != null ? `${ds.mould_volume_cm3} cm³` : '—'}`,
      40,
      y + 47
    )
    y += 70

    doc.save().rect(32, y, pageWidth, 18).fill('#1e3a5f').restore()
    doc.rect(32, y, pageWidth, 18).stroke()
    doc.font('Helvetica-Bold').fontSize(7.5).fillColor('#ffffff')
    doc.text('Component', 36, y + 5, { width: 170 })
    doc.text('Unit', 210, y + 5, { width: 35, align: 'center' })
    doc.text('Measured', 250, y + 5, { width: 80, align: 'right' })
    doc.text('Recommended', 338, y + 5, { width: 95, align: 'right' })
    doc.text('Status', 442, y + 5, { width: 100, align: 'center' })
    y += 18

    for (const item of detail.items) {
      const comp = item.compliance ?? evaluateItemCompliance(item)
      const measText =
        item.secondary_recommended != null
          ? `L:${item.measured_value ?? '—'} / W:${item.secondary_measured ?? '—'}`
          : String(item.measured_value ?? '—')
      const recText =
        item.secondary_recommended != null
          ? `L:${item.recommended_spec} / W:${item.secondary_recommended}`
          : item.recommended_spec

      doc.lineWidth(0.4).strokeColor('#cbd5e1').rect(32, y, pageWidth, 18).stroke()
      doc.font('Helvetica').fontSize(7.5).fillColor(comp === 'OUT_OF_TOLERANCE' ? '#991b1b' : '#0f172a')
      doc.text(item.component_name, 36, y + 5, { width: 170, lineBreak: false, ellipsis: true })
      doc.text(item.unit, 210, y + 5, { width: 35, align: 'center', lineBreak: false })
      doc.text(measText, 250, y + 5, { width: 80, align: 'right', lineBreak: false })
      doc.text(recText, 338, y + 5, { width: 95, align: 'right', lineBreak: false })
      doc.text(comp, 442, y + 5, { width: 100, align: 'center', lineBreak: false })
      y += 18
    }

    y += 12
    doc.font('Helvetica').fontSize(8).fillColor('#334155').text(`Remarks: ${ds.remarks || '—'}`, 32, y)
    const signY = y + 18
    doc.font('Helvetica-Bold').fontSize(8).fillColor('#0f172a').text('Approved by (Technical Manager):', 32, signY)
    drawDataUrlImage(doc, ds.approved_by_signature, 32, signY + 12, 120, 32)
    doc.moveTo(32, signY + 48).lineTo(200, signY + 48).strokeColor('#334155').lineWidth(0.6).stroke()
    doc.font('Helvetica').fontSize(8).fillColor('#0f172a').text(ds.approved_by_name ?? 'Pending approval', 32, signY + 52)
    drawDataUrlImage(doc, ds.approved_by_stamp || ds.laboratory_stamp, 360, signY + 2, 74, 74)
  })

  const range = doc.bufferedPageRange()
  for (let i = range.start; i < range.start + range.count; i++) {
    doc.switchToPage(i)
    doc.font('Helvetica').fontSize(7).fillColor('#64748b').text(
      `${EQUIP_VERIF_DOC_META.docNo}  |  Page ${i + 1} of ${range.count}`,
      32,
      doc.page.height - 22,
      { width: pageWidth, align: 'right', lineBreak: false }
    )
  }

  doc.end()
  const buffer = await new Promise<Buffer>((resolve, reject) => {
    doc.on('end', () => resolve(Buffer.concat(chunks)))
    doc.on('error', reject)
  })
  return { buffer, rowCount: totalItems }
}

export async function exportEquipVerifPdf(
  db: Db,
  actor: SessionUser,
  targetPath: string,
  input: z.input<typeof equipVerifExportSchema> = {}
): Promise<{ path: string; rowCount: number }> {
  const f = equipVerifExportSchema.parse(input)
  const { buffer, rowCount } = await generateEquipVerifPdfBuffer(db, f)
  writeFileSync(targetPath, buffer)
  audit(db, {
    userId: actor.id,
    username: actor.username,
    action: 'EQUIP_VERIF_EXPORTED_PDF',
    entityType: 'equip_verification_export',
    entityId: f.sheetId ?? 0,
    newValue: { targetPath, rowCount }
  })
  return { path: targetPath, rowCount }
}
