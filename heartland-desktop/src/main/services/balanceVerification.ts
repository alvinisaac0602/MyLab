import { writeFileSync } from 'node:fs'
import PDFDocument from 'pdfkit'
import type { z } from 'zod'
import {
  BALANCE_DOC_META,
  type BalanceControlStats,
  type BalancePointStatus,
  type BalanceRuleViolation,
  type BalanceSheetDetail,
  type BalanceSheetStatus,
  type BalanceVerificationReadingRecord,
  type BalanceVerificationSheetRecord
} from '@shared/balance'
import {
  balanceExportSchema,
  balanceReadingUpsertSchema,
  balanceSheetCreateSchema,
  balanceSheetSignOffSchema
} from '@shared/schemas-balance'
import type { SessionUser } from '@shared/types'
import { transaction, type Db } from '../db/database'
import { mapDbError } from './access'
import { audit } from './audit'
import { AppError } from './errors'
import { getActiveLaboratoryProfile } from './laboratoryProfiles'
import { buildXlsxWorkbook, colLetter, type XlsxCell, type XlsxSheet, type XlsxStyleId } from './xlsxWriter'

const SHORT_MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC']

function round6(n: number): number {
  return Math.round(n * 1_000_000) / 1_000_000
}

function formatShortMon(yearMonth: string): string {
  const [y, m] = yearMonth.split('-').map(Number)
  return `${SHORT_MONTHS[(m || 1) - 1] ?? yearMonth} ${String(y || '').slice(-2)}`.trim()
}

function shortBalTag(name: string): string {
  return name.replace(/balance/i, '').trim().slice(0, 10).toUpperCase() || 'BAL'
}

function daysInMonth(yearMonth: string): string[] {
  const [y, m] = yearMonth.split('-').map(Number)
  const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate()
  const out: string[] = []
  for (let d = 1; d <= lastDay; d++) {
    out.push(`${yearMonth}-${String(d).padStart(2, '0')}`)
  }
  return out
}

interface RawSheetRow {
  id: number
  balance_name: string
  equipment_code: string | null
  calibration_mass_g: number
  year_month: string
  unit: string
  active_masses_json: string
  nominal_total_g: number
  doc_no: string
  issue_no: string
  rev_no: string
  effective_date: string | null
  revision_date: string | null
  status: BalanceSheetStatus
  prepared_by: number | null
  prepared_by_name: string | null
  prepared_at: string | null
  approved_by: number | null
  approved_by_name: string | null
  approved_at: string | null
  remarks: string
  created_by: number | null
  created_at: string
  updated_at: string
}

function parseSheetRow(row: RawSheetRow): BalanceVerificationSheetRecord {
  const masses = JSON.parse(row.active_masses_json || '[50,100,200]') as number[]
  return {
    id: row.id,
    balance_name: row.balance_name,
    equipment_code: row.equipment_code,
    calibration_mass_g: row.calibration_mass_g,
    year_month: row.year_month,
    unit: row.unit,
    active_masses: masses,
    nominal_total_g: row.nominal_total_g,
    doc_no: row.doc_no,
    issue_no: row.issue_no,
    rev_no: row.rev_no,
    effective_date: row.effective_date,
    revision_date: row.revision_date,
    status: row.status,
    prepared_by: row.prepared_by,
    prepared_by_name: row.prepared_by_name,
    prepared_at: row.prepared_at,
    approved_by: row.approved_by,
    approved_by_name: row.approved_by_name,
    approved_at: row.approved_at,
    remarks: row.remarks,
    created_by: row.created_by,
    created_at: row.created_at,
    updated_at: row.updated_at
  }
}

export function computeControlStats(
  readings: BalanceVerificationReadingRecord[]
): { stats: BalanceControlStats; points: BalanceVerificationReadingRecord[] } {
  const valid = readings.filter((r): r is BalanceVerificationReadingRecord & { total_g: number } => typeof r.total_g === 'number' && Number.isFinite(r.total_g))
  if (valid.length === 0) {
    return {
      stats: {
        count: 0,
        average: null,
        stdDev: null,
        twoSigma: null,
        threeSigma: null,
        warningLow: null,
        warningHigh: null,
        alarmLow: null,
        alarmHigh: null,
        violations: []
      },
      points: readings.map((r) => ({ ...r, point_status: 'OK' }))
    }
  }

  const avg = valid.reduce((acc, r) => acc + r.total_g, 0) / valid.length
  const std =
    valid.length >= 2
      ? Math.sqrt(valid.reduce((acc, r) => acc + (r.total_g - avg) ** 2, 0) / (valid.length - 1))
      : 0

  const twoSigma = std * 2
  const threeSigma = std * 3
  const wLow = avg - twoSigma
  const wHigh = avg + twoSigma
  const aLow = avg - threeSigma
  const aHigh = avg + threeSigma

  const violations: BalanceRuleViolation[] = []

  // Rule 1: 1 value beyond ±3s
  if (std > 0) {
    for (const r of valid) {
      if (r.total_g > aHigh || r.total_g < aLow) {
        violations.push({
          ruleCode: 'RULE_3S',
          ruleTitle: '1 value beyond ±3s alarm limit',
          readingDate: r.reading_date,
          detail: `Total ${r.total_g} g outside [${round6(aLow)}, ${round6(aHigh)}] g`,
          severity: 'ALARM'
        })
      }
    }

    // Rule 2: 2 consecutive values beyond ±2s on same side of average
    for (let i = 1; i < valid.length; i++) {
      const prev = valid[i - 1]
      const curr = valid[i]
      if ((prev.total_g > wHigh && curr.total_g > wHigh) || (prev.total_g < wLow && curr.total_g < wLow)) {
        violations.push({
          ruleCode: 'RULE_2S_CONSEC',
          ruleTitle: '2 consecutive values beyond ±2s on same side',
          readingDate: curr.reading_date,
          detail: `${prev.reading_date} (${prev.total_g} g) and ${curr.reading_date} (${curr.total_g} g)`,
          severity: 'WARNING'
        })
      }
    }

    // Rule 3: 11 consecutive values on the same side of the average
    let runSide: 1 | -1 | 0 = 0
    let runLen = 0
    for (const r of valid) {
      const side: 1 | -1 | 0 = r.total_g > avg ? 1 : r.total_g < avg ? -1 : 0
      if (side !== 0 && side === runSide) {
        runLen += 1
        if (runLen === 11) {
          violations.push({
            ruleCode: 'RULE_11_SAME_SIDE',
            ruleTitle: '11 consecutive values on same side of average',
            readingDate: r.reading_date,
            detail: `11 consecutive readings ${side === 1 ? 'above' : 'below'} average ${round6(avg)} g ending ${r.reading_date}`,
            severity: 'WARNING'
          })
        }
      } else {
        runSide = side
        runLen = side === 0 ? 0 : 1
      }
    }
  }

  const points = readings.map((r): BalanceVerificationReadingRecord => {
    if (typeof r.total_g !== 'number' || !Number.isFinite(r.total_g) || std === 0) {
      return { ...r, point_status: 'OK' }
    }
    let st: BalancePointStatus = 'OK'
    if (r.total_g > aHigh || r.total_g < aLow) st = 'ALARM_3S'
    else if (r.total_g > wHigh || r.total_g < wLow) st = 'WARNING_2S'
    return { ...r, point_status: st }
  })

  return {
    stats: {
      count: valid.length,
      average: round6(avg),
      stdDev: round6(std),
      twoSigma: round6(twoSigma),
      threeSigma: round6(threeSigma),
      warningLow: round6(wLow),
      warningHigh: round6(wHigh),
      alarmLow: round6(aLow),
      alarmHigh: round6(aHigh),
      violations
    },
    points
  }
}

export function listBalanceSheets(db: Db): BalanceVerificationSheetRecord[] {
  const rows = db
    .prepare('SELECT * FROM balance_verification_sheets ORDER BY balance_name ASC, year_month DESC')
    .all() as unknown as RawSheetRow[]

  return rows.map((raw) => {
    const sheet = parseSheetRow(raw)
    const readings = db
      .prepare('SELECT * FROM balance_verification_readings WHERE sheet_id = ? ORDER BY reading_date ASC')
      .all(sheet.id) as unknown as BalanceVerificationReadingRecord[]
    const { stats } = computeControlStats(readings)
    return {
      ...sheet,
      reading_count: stats.count,
      average_g: stats.average,
      std_dev_g: stats.stdDev,
      violation_count: stats.violations.length
    }
  })
}

export function getBalanceSheet(db: Db, sheetId: number): BalanceSheetDetail {
  const row = db
    .prepare('SELECT * FROM balance_verification_sheets WHERE id = ?')
    .get(sheetId) as unknown as RawSheetRow | undefined
  if (!row) throw new AppError('NOT_FOUND', 'Balance verification sheet not found')

  const sheet = parseSheetRow(row)
  const readingsRaw = db
    .prepare(
      `SELECT r.*, u.username AS recorded_by_username
       FROM balance_verification_readings r
       LEFT JOIN users u ON u.id = r.recorded_by
       WHERE r.sheet_id = ?
       ORDER BY r.reading_date ASC`
    )
    .all(sheetId) as unknown as BalanceVerificationReadingRecord[]

  const { stats, points } = computeControlStats(readingsRaw)
  return {
    sheet,
    readings: points,
    stats
  }
}

export function createBalanceSheet(
  db: Db,
  actor: SessionUser,
  input: z.input<typeof balanceSheetCreateSchema>
): BalanceSheetDetail {
  const d = balanceSheetCreateSchema.parse(input)
  const sortedMasses = Array.from(new Set(d.activeMasses)).sort((a, b) => a - b)
  const nominalTotal = sortedMasses.reduce((acc, m) => acc + m, 0)

  try {
    const sheetId = transaction(db, () => {
      const res = db
        .prepare(
          `INSERT INTO balance_verification_sheets (
            balance_name, equipment_code, calibration_mass_g, year_month, unit,
            active_masses_json, nominal_total_g, doc_no, issue_no, rev_no,
            effective_date, revision_date, status, created_by
          ) VALUES (?, ?, ?, ?, 'g', ?, ?, ?, ?, ?, ?, ?, 'OPEN', ?)`
        )
        .run(
          d.balanceName,
          d.equipmentCode || null,
          d.calibrationMassG,
          d.yearMonth,
          JSON.stringify(sortedMasses),
          nominalTotal,
          BALANCE_DOC_META.docNo,
          BALANCE_DOC_META.issueNo,
          BALANCE_DOC_META.revNo,
          BALANCE_DOC_META.effectiveDate,
          BALANCE_DOC_META.revisionDate,
          actor.id
        )
      const newId = Number(res.lastInsertRowid)
      if (d.populateDays) {
        const ins = db.prepare(
          'INSERT INTO balance_verification_readings (sheet_id, reading_date, initial_reading, recorded_by) VALUES (?, ?, 0, ?)'
        )
        for (const day of daysInMonth(d.yearMonth)) {
          ins.run(newId, day, actor.id)
        }
      }
      audit(db, {
        userId: actor.id,
        username: actor.username,
        action: 'BALANCE_SHEET_CREATED',
        entityType: 'balance_verification_sheet',
        entityId: newId,
        newValue: { balanceName: d.balanceName, yearMonth: d.yearMonth, activeMasses: sortedMasses }
      })
      return newId
    })
    return getBalanceSheet(db, sheetId)
  } catch (e) {
    mapDbError(e, {
      'UNIQUE constraint failed': `Balance verification sheet for ${d.balanceName} (${d.yearMonth}) already exists`
    })
  }
}

export function upsertBalanceReading(
  db: Db,
  actor: SessionUser,
  input: z.input<typeof balanceReadingUpsertSchema>
): BalanceSheetDetail {
  const d = balanceReadingUpsertSchema.parse(input)
  transaction(db, () => {
    const rawSheet = db
      .prepare('SELECT * FROM balance_verification_sheets WHERE id = ?')
      .get(d.sheetId) as unknown as RawSheetRow | undefined
    if (!rawSheet) throw new AppError('NOT_FOUND', 'Balance verification sheet not found')
    const sheet = parseSheetRow(rawSheet)
    if (sheet.status === 'APPROVED') {
      throw new AppError('CONFLICT', 'Approved balance sheet is locked. Reopen it before editing readings.')
    }

    const active = sheet.active_masses
    const slotMap: Record<number, number | null> = {
      50: d.mass50,
      100: d.mass100,
      200: d.mass200,
      2000: d.mass2000,
      5000: d.mass5000
    }
    const usedVals = active.map((m) => slotMap[m]).filter((v): v is number => typeof v === 'number' && Number.isFinite(v))
    const totalG = usedVals.length > 0 ? Math.round(usedVals.reduce((acc, v) => acc + v, 0) * 10000) / 10000 : null

    const existing = db
      .prepare('SELECT id FROM balance_verification_readings WHERE sheet_id = ? AND reading_date = ?')
      .get(d.sheetId, d.readingDate) as { id: number } | undefined

    db.prepare(
      `INSERT INTO balance_verification_readings (
        sheet_id, reading_date, reading_time, temp_c, initial_reading,
        mass_50, mass_100, mass_200, mass_2000, mass_5000, total_g, remarks, recorded_by, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
      ON CONFLICT(sheet_id, reading_date) DO UPDATE SET
        reading_time = excluded.reading_time,
        temp_c = excluded.temp_c,
        initial_reading = excluded.initial_reading,
        mass_50 = excluded.mass_50,
        mass_100 = excluded.mass_100,
        mass_200 = excluded.mass_200,
        mass_2000 = excluded.mass_2000,
        mass_5000 = excluded.mass_5000,
        total_g = excluded.total_g,
        remarks = excluded.remarks,
        recorded_by = excluded.recorded_by,
        updated_at = datetime('now')`
    ).run(
      d.sheetId,
      d.readingDate,
      d.readingTime,
      d.tempC,
      d.initialReading,
      d.mass50,
      d.mass100,
      d.mass200,
      d.mass2000,
      d.mass5000,
      totalG,
      d.remarks,
      actor.id
    )

    audit(db, {
      userId: actor.id,
      username: actor.username,
      action: existing ? 'BALANCE_READING_UPDATED' : 'BALANCE_READING_CREATED',
      entityType: 'balance_verification_reading',
      entityId: existing?.id ?? d.sheetId,
      newValue: { sheetId: d.sheetId, readingDate: d.readingDate, totalG }
    })
  })
  return getBalanceSheet(db, d.sheetId)
}

export function signOffBalanceSheet(
  db: Db,
  actor: SessionUser,
  input: z.input<typeof balanceSheetSignOffSchema>
): BalanceSheetDetail {
  const d = balanceSheetSignOffSchema.parse(input)
  return transaction(db, () => {
    const existing = db
      .prepare('SELECT * FROM balance_verification_sheets WHERE id = ?')
      .get(d.sheetId) as unknown as RawSheetRow | undefined
    if (!existing) throw new AppError('NOT_FOUND', 'Balance verification sheet not found')

    if (d.stage === 'PREPARE') {
      if (existing.status === 'APPROVED') {
        throw new AppError('CONFLICT', 'Approved sheet is locked. Reopen before re-preparing.')
      }
      db.prepare(
        `UPDATE balance_verification_sheets
         SET status = 'REVIEWED', prepared_by = ?, prepared_by_name = ?, prepared_at = datetime('now'),
             remarks = COALESCE(?, remarks), updated_at = datetime('now')
         WHERE id = ?`
      ).run(actor.id, actor.fullName, d.remarks ?? null, d.sheetId)
    } else if (d.stage === 'APPROVE') {
      db.prepare(
        `UPDATE balance_verification_sheets
         SET status = 'APPROVED',
             prepared_by = COALESCE(prepared_by, ?),
             prepared_by_name = COALESCE(prepared_by_name, ?),
             prepared_at = COALESCE(prepared_at, datetime('now')),
             approved_by = ?, approved_by_name = ?, approved_at = datetime('now'),
             remarks = COALESCE(?, remarks), updated_at = datetime('now')
         WHERE id = ?`
      ).run(actor.id, actor.fullName, actor.id, actor.fullName, d.remarks ?? null, d.sheetId)
    } else {
      db.prepare(
        `UPDATE balance_verification_sheets
         SET status = 'OPEN', prepared_by = NULL, prepared_by_name = NULL, prepared_at = NULL,
             approved_by = NULL, approved_by_name = NULL, approved_at = NULL, updated_at = datetime('now')
         WHERE id = ?`
      ).run(d.sheetId)
    }

    audit(db, {
      userId: actor.id,
      username: actor.username,
      action: `BALANCE_SHEET_${d.stage}`,
      entityType: 'balance_verification_sheet',
      entityId: d.sheetId,
      previousValue: { status: existing.status },
      newValue: { stage: d.stage },
      reason: d.remarks
    })
    return getBalanceSheet(db, d.sheetId)
  })
}

function slotValue(r: BalanceVerificationReadingRecord, mass: number): number | null {
  if (mass === 50) return r.mass_50
  if (mass === 100) return r.mass_100
  if (mass === 200) return r.mass_200
  if (mass === 2000) return r.mass_2000
  if (mass === 5000) return r.mass_5000
  return null
}

function buildBalanceDataSheet(detail: BalanceSheetDetail, labHeading: string): XlsxSheet {
  const { sheet, readings, stats } = detail
  const active = sheet.active_masses
  const colCount = 6 + active.length // DATE, TIME, TEMP, INITIAL, ...activeMasses, TOTAL, REMARKS
  const lastCol = colLetter(colCount - 1)
  const totalColIdx = 4 + active.length
  const totalColLet = colLetter(totalColIdx)

  const padRow = (style: XlsxStyleId = 2): XlsxCell[] => Array.from({ length: colCount }, () => ({ value: '', style }))

  const r1 = padRow(2)
  r1[0] = { value: `${labHeading} — PROCEDURES MANUAL`, style: 1 }
  r1[colCount - 2] = { value: `Doc No: ${sheet.doc_no}`, style: 2 }
  r1[colCount - 1] = { value: `Issue ${sheet.issue_no} / Rev ${sheet.rev_no}`, style: 2 }

  const r2 = padRow(2)
  r2[0] = { value: 'SECTION: TEST FORMS · DOCUMENT: CONTROL CARD (BALANCE VERIFICATION)', style: 2 }
  r2[colCount - 2] = { value: `Effective: ${sheet.effective_date ?? ''}`, style: 2 }
  r2[colCount - 1] = { value: `Revision: ${sheet.revision_date ?? ''}`, style: 2 }

  const r3 = padRow(2)
  r3[0] = { value: `Verification of: ${sheet.balance_name} (${sheet.equipment_code ?? '—'})`, style: 2 }
  r3[Math.min(3, totalColIdx)] = { value: `Calibration Mass: ${sheet.calibration_mass_g} ${sheet.unit}`, style: 2 }
  r3[colCount - 2] = { value: `Month: ${sheet.year_month}`, style: 2 }
  r3[colCount - 1] = { value: `Nominal Total: ${sheet.nominal_total_g} g`, style: 2 }

  const r4 = padRow(2)
  r4[0] = {
    value: `Avg: ${stats.average ?? '—'} g | Std Dev: ${stats.stdDev ?? '—'} g | Warning (±2s): [${stats.warningLow ?? '—'}, ${stats.warningHigh ?? '—'}] | Alarm (±3s): [${stats.alarmLow ?? '—'}, ${stats.alarmHigh ?? '—'}]`,
    style: 2
  }

  const r5 = padRow(3)
  r5[0] = { value: `BALANCE VERIFICATION SHEET — ${sheet.balance_name} (${sheet.year_month})`, style: 3 }

  const r6: XlsxCell[] = [
    { value: 'DATE', style: 4 },
    { value: 'TIME', style: 4 },
    { value: 'TEMP (°C)', style: 4 },
    { value: 'INITIAL (g)', style: 4 },
    ...active.map((m) => ({ value: `${m} g`, style: 4 as XlsxStyleId })),
    { value: `TOTAL (${sheet.nominal_total_g} g)`, style: 4 },
    { value: 'REMARKS / RULE STATUS', style: 4 }
  ]

  const rows: XlsxCell[][] = [r1, r2, r3, r4, r5, r6]
  const firstDataRow = 7
  const firstMassLet = colLetter(4)
  const lastMassLet = colLetter(4 + active.length - 1)

  readings.forEach((r, idx) => {
    const excelRow = firstDataRow + idx
    const isAlarm = r.point_status === 'ALARM_3S'
    const isWarn = r.point_status === 'WARNING_2S'
    const stStyle: XlsxStyleId = isAlarm ? 7 : isWarn ? 8 : 5
    const totStyle: XlsxStyleId = isAlarm ? 7 : isWarn ? 8 : 6

    const row: XlsxCell[] = [
      { value: r.reading_date, style: 5 },
      { value: r.reading_time ?? '', style: 5 },
      { value: r.temp_c, style: 6 },
      { value: r.initial_reading, style: 6 },
      ...active.map((m) => ({ value: slotValue(r, m), style: 6 as XlsxStyleId })),
      {
        value: r.total_g,
        formula: `SUM(${firstMassLet}${excelRow}:${lastMassLet}${excelRow})`,
        style: totStyle
      },
      {
        value: [r.point_status && r.point_status !== 'OK' ? r.point_status : null, r.remarks].filter(Boolean).join(' · '),
        style: stStyle
      }
    ]
    rows.push(row)
  })

  const lastDataRow = Math.max(firstDataRow, firstDataRow + readings.length - 1)
  const avgRow = padRow(9)
  avgRow[0] = { value: 'Period Average =', style: 9 }
  if (readings.length > 0) {
    avgRow[totalColIdx] = {
      value: stats.average,
      formula: `AVERAGE(${totalColLet}${firstDataRow}:${totalColLet}${lastDataRow})`,
      style: 9
    }
  }
  const sdRow = padRow(9)
  sdRow[0] = { value: 'Period Std Dev =', style: 9 }
  if (readings.length > 1) {
    sdRow[totalColIdx] = {
      value: stats.stdDev,
      formula: `STDEV(${totalColLet}${firstDataRow}:${totalColLet}${lastDataRow})`,
      style: 9
    }
  }
  rows.push(avgRow, sdRow)

  const sign1 = padRow(5)
  sign1[0] = { value: `Prepared by: ${sheet.prepared_by_name ?? '__________________'}`, style: 5 }
  const sign2 = padRow(5)
  sign2[0] = { value: `Reviewed & Approved by: ${sheet.approved_by_name ?? '__________________'}`, style: 5 }
  rows.push([], sign1, sign2)

  return {
    name: `${shortBalTag(sheet.balance_name)} ${formatShortMon(sheet.year_month)} DATA`,
    columns: [13, 10, 10, 10, ...active.map(() => 11), 15, 24],
    freezeRow: 6,
    autoFilter: `A6:${lastCol}6`,
    merges: [`A1:${colLetter(colCount - 3)}1`, `A2:${colLetter(colCount - 3)}2`, `A4:${lastCol}4`, `A5:${lastCol}5`],
    rows
  }
}

function buildBalanceControlCardSheet(detail: BalanceSheetDetail, labHeading: string): XlsxSheet {
  const { sheet, readings, stats } = detail
  const tabName = `${shortBalTag(sheet.balance_name)} ${formatShortMon(sheet.year_month)} CARD`

  const rows: XlsxCell[][] = [
    [
      { value: `${labHeading} — PROCEDURES MANUAL`, style: 1 },
      ...Array.from({ length: 5 }, () => ({ value: '', style: 2 as XlsxStyleId })),
      { value: `Doc No: ${sheet.doc_no}`, style: 2 },
      { value: `Issue ${sheet.issue_no}`, style: 2 }
    ],
    [
      { value: `SECTION: TEST FORMS · CONTROL CARD`, style: 2 },
      ...Array.from({ length: 5 }, () => ({ value: '', style: 2 as XlsxStyleId })),
      { value: `Effective: ${sheet.effective_date ?? ''}`, style: 2 },
      { value: `Revision: ${sheet.revision_date ?? ''}`, style: 2 }
    ],
    [
      { value: `Balance: ${sheet.balance_name}`, style: 2 },
      { value: `ID: ${sheet.equipment_code ?? '—'}`, style: 2 },
      { value: `Cal Mass: ${sheet.calibration_mass_g} g`, style: 2 },
      { value: `Month: ${sheet.year_month}`, style: 2 },
      ...Array.from({ length: 4 }, () => ({ value: '', style: 2 as XlsxStyleId }))
    ],
    [
      { value: 'SHEWHART CONTROL CARD DATA & STATISTICAL LIMITS', style: 3 },
      ...Array.from({ length: 7 }, () => ({ value: '', style: 3 as XlsxStyleId }))
    ],
    [
      { value: 'Date', style: 4 },
      { value: 'Values (g)', style: 4 },
      { value: 'Average', style: 4 },
      { value: 'Avg +2s', style: 4 },
      { value: 'Avg +3s', style: 4 },
      { value: 'Avg -2s', style: 4 },
      { value: 'Avg -3s', style: 4 },
      { value: 'Rule Status', style: 4 }
    ]
  ]

  const firstRow = 6
  const lastRow = Math.max(firstRow, firstRow + readings.length - 1)
  const avgRowIdx = lastRow + 2
  const wRowIdx = lastRow + 4
  const aRowIdx = lastRow + 5

  readings.forEach((r) => {
    const isAlarm = r.point_status === 'ALARM_3S'
    const isWarn = r.point_status === 'WARNING_2S'
    rows.push([
      { value: r.reading_date, style: 5 },
      { value: r.total_g, style: isAlarm ? 7 : isWarn ? 8 : 6 },
      { value: stats.average, formula: `$B$${avgRowIdx}`, style: 6 },
      { value: stats.warningHigh, formula: `$F$${wRowIdx}`, style: 6 },
      { value: stats.alarmHigh, formula: `$F$${aRowIdx}`, style: 6 },
      { value: stats.warningLow, formula: `$E$${wRowIdx}`, style: 6 },
      { value: stats.alarmLow, formula: `$E$${aRowIdx}`, style: 6 },
      { value: r.point_status ?? 'OK', style: isAlarm ? 7 : isWarn ? 8 : 5 }
    ])
  })

  rows.push([])
  // avgRowIdx
  rows.push([
    { value: 'Average', style: 9 },
    { value: stats.average, formula: readings.length > 0 ? `AVERAGE(B${firstRow}:B${lastRow})` : undefined, style: 9 },
    { value: '', style: 9 },
    { value: '', style: 9 },
    { value: 'Average-', style: 9 },
    { value: 'Average+', style: 9 },
    { value: '', style: 9 },
    { value: '', style: 9 }
  ])
  // stdDev row
  const sdRowIdx = avgRowIdx + 1
  rows.push([
    { value: 'Std Dev', style: 9 },
    { value: stats.stdDev, formula: readings.length > 1 ? `STDEV(B${firstRow}:B${lastRow})` : undefined, style: 9 },
    { value: '', style: 5 },
    { value: '', style: 5 },
    { value: '', style: 5 },
    { value: '', style: 5 },
    { value: '', style: 5 },
    { value: '', style: 5 }
  ])
  // 2xStd Dev row (wRowIdx)
  rows.push([
    { value: '2xStd Dev', style: 9 },
    { value: stats.twoSigma, formula: `2*B${sdRowIdx}`, style: 6 },
    { value: '', style: 5 },
    { value: '', style: 5 },
    { value: stats.warningLow, formula: `B${avgRowIdx}-B${wRowIdx}`, style: 6 },
    { value: stats.warningHigh, formula: `B${avgRowIdx}+B${wRowIdx}`, style: 6 },
    { value: '', style: 5 },
    { value: '', style: 5 }
  ])
  // 3xStd Dev row (aRowIdx)
  rows.push([
    { value: '3xStd Dev', style: 9 },
    { value: stats.threeSigma, formula: `3*B${sdRowIdx}`, style: 6 },
    { value: '', style: 5 },
    { value: '', style: 5 },
    { value: stats.alarmLow, formula: `B${avgRowIdx}-B${aRowIdx}`, style: 7 },
    { value: stats.alarmHigh, formula: `B${avgRowIdx}+B${aRowIdx}`, style: 7 },
    { value: '', style: 5 },
    { value: '', style: 5 }
  ])

  return {
    name: tabName,
    columns: [13, 13, 13, 13, 13, 13, 13, 16],
    freezeRow: 5,
    merges: ['A1:F1', 'A2:F2', 'A4:H4'],
    rows
  }
}

export function generateBalanceXlsxBuffer(
  db: Db,
  input: z.input<typeof balanceExportSchema> = {}
): { buffer: Buffer; sheetCount: number; rowCount: number } {
  const f = balanceExportSchema.parse(input)

  let rawSheets: RawSheetRow[] = []
  if (f.sheetId && !f.allSheets) {
    const r = db.prepare('SELECT * FROM balance_verification_sheets WHERE id = ?').get(f.sheetId) as unknown as RawSheetRow | undefined
    if (r) rawSheets = [r]
  } else if (f.balanceName && !f.allSheets) {
    rawSheets = db
      .prepare('SELECT * FROM balance_verification_sheets WHERE balance_name = ? ORDER BY year_month ASC')
      .all(f.balanceName) as unknown as RawSheetRow[]
  } else {
    rawSheets = db
      .prepare('SELECT * FROM balance_verification_sheets ORDER BY balance_name ASC, year_month ASC')
      .all() as unknown as RawSheetRow[]
  }

  if (rawSheets.length === 0) {
    throw new AppError('NOT_FOUND', 'No balance verification sheets found to export')
  }

  const labHeading = getActiveLaboratoryProfile(db).name.toUpperCase()
  const xlsxSheets: XlsxSheet[] = []
  let totalRows = 0
  for (const raw of rawSheets) {
    const detail = getBalanceSheet(db, raw.id)
    totalRows += detail.readings.length
    xlsxSheets.push(buildBalanceDataSheet(detail, labHeading), buildBalanceControlCardSheet(detail, labHeading))
  }

  return {
    buffer: buildXlsxWorkbook(xlsxSheets),
    sheetCount: xlsxSheets.length,
    rowCount: totalRows
  }
}

export function exportBalanceXlsx(
  db: Db,
  actor: SessionUser,
  targetPath: string,
  input: z.input<typeof balanceExportSchema> = {}
): { path: string; sheetCount: number; rowCount: number } {
  const f = balanceExportSchema.parse(input)
  const { buffer, sheetCount, rowCount } = generateBalanceXlsxBuffer(db, f)
  writeFileSync(targetPath, buffer)
  audit(db, {
    userId: actor.id,
    username: actor.username,
    action: 'BALANCE_EXPORTED_XLSX',
    entityType: 'balance_export',
    entityId: f.sheetId ?? 0,
    newValue: { targetPath, sheetCount, rowCount }
  })
  return { path: targetPath, sheetCount, rowCount }
}

export async function generateBalancePdfBuffer(
  db: Db,
  input: z.input<typeof balanceExportSchema> = {}
): Promise<{ buffer: Buffer; rowCount: number }> {
  const f = balanceExportSchema.parse(input)
  const detail = f.sheetId
    ? getBalanceSheet(db, f.sheetId)
    : (() => {
        const first = db
          .prepare('SELECT id FROM balance_verification_sheets ORDER BY balance_name ASC, year_month DESC LIMIT 1')
          .get() as { id: number } | undefined
        if (!first) throw new AppError('NOT_FOUND', 'No balance verification sheets available')
        return getBalanceSheet(db, first.id)
      })()

  const { sheet, readings, stats } = detail
  const active = sheet.active_masses

  const doc = new PDFDocument({ size: 'A4', layout: 'landscape', margin: 28, bufferPages: true })
  const chunks: Buffer[] = []
  doc.on('data', (c: Buffer) => chunks.push(c))

  const pageWidth = doc.page.width - 56
  const cols = [
    { label: 'DATE', w: 66, align: 'left' as const },
    { label: 'TIME', w: 48, align: 'center' as const },
    { label: 'TEMP', w: 40, align: 'right' as const },
    { label: 'INIT', w: 38, align: 'right' as const },
    ...active.map((m) => ({ label: `${m} g`, w: 54, align: 'right' as const })),
    { label: `TOTAL (${sheet.nominal_total_g}g)`, w: 72, align: 'right' as const },
    { label: 'STATUS / REMARKS', w: 120, align: 'left' as const }
  ]
  const scale = pageWidth / cols.reduce((acc, c) => acc + c.w, 0)
  for (const c of cols) c.w *= scale

  const labHeading = getActiveLaboratoryProfile(db).name.toUpperCase()
  const drawHeader = () => {
    const y0 = 26
    doc.lineWidth(0.75).strokeColor('#334155').rect(28, y0, pageWidth, 50).stroke()
    const metaW = 195
    const metaX = 28 + pageWidth - metaW
    doc.moveTo(metaX, y0).lineTo(metaX, y0 + 50).stroke()
    doc.font('Helvetica-Bold').fontSize(10.5).fillColor('#0f172a')
    doc.text(`${labHeading} — PROCEDURES MANUAL`, 36, y0 + 6, { width: metaX - 44 })
    doc.font('Helvetica').fontSize(8.5).fillColor('#334155')
    doc.text(
      `BALANCE VERIFICATION CONTROL CARD  |  ${sheet.balance_name} (${sheet.equipment_code ?? '—'})  |  Month: ${sheet.year_month}`,
      36,
      y0 + 21,
      { width: metaX - 44 }
    )
    doc.fontSize(7.5).text(
      `Calibration Mass: ${sheet.calibration_mass_g} g  |  Warning (±2s): [${stats.warningLow ?? '—'}, ${stats.warningHigh ?? '—'}]  |  Alarm (±3s): [${stats.alarmLow ?? '—'}, ${stats.alarmHigh ?? '—'}]`,
      36,
      y0 + 35,
      { width: metaX - 44 }
    )
    doc.font('Helvetica-Bold').fontSize(8).fillColor('#0f172a').text(`Document No: ${sheet.doc_no}`, metaX + 8, y0 + 6)
    doc.font('Helvetica').fontSize(7.5).fillColor('#334155')
    doc.text(`Issue No: ${sheet.issue_no}  |  Rev. No: ${sheet.rev_no}`, metaX + 8, y0 + 18)
    doc.text(`Effective: ${sheet.effective_date ?? '—'}`, metaX + 8, y0 + 29)
    doc.text(`Revision: ${sheet.revision_date ?? '—'}`, metaX + 8, y0 + 39)

    const thY = y0 + 56
    doc.save().rect(28, thY, pageWidth, 18).fill('#1e3a5f').restore()
    doc.rect(28, thY, pageWidth, 18).stroke()
    let x = 28
    doc.font('Helvetica-Bold').fontSize(7).fillColor('#ffffff')
    for (const c of cols) {
      doc.text(c.label, x + 3, thY + 5, { width: c.w - 6, align: c.align, lineBreak: false })
      x += c.w
    }
    return thY + 18
  }

  let y = drawHeader()
  readings.forEach((r, idx) => {
    if (y + 15 > doc.page.height - 65) {
      doc.addPage()
      y = drawHeader()
    }
    const bad = r.point_status && r.point_status !== 'OK'
    if (idx % 2 === 1) doc.save().rect(28, y, pageWidth, 14).fill('#f8fafc').restore()
    doc.lineWidth(0.35).strokeColor('#cbd5e1').rect(28, y, pageWidth, 14).stroke()

    const vals = [
      r.reading_date,
      r.reading_time ?? '',
      r.temp_c !== null ? String(r.temp_c) : '—',
      String(r.initial_reading),
      ...active.map((m) => {
        const v = slotValue(r, m)
        return v !== null ? String(v) : '—'
      }),
      r.total_g !== null ? String(r.total_g) : '—',
      [bad ? r.point_status : 'OK', r.remarks].filter(Boolean).join(' · ')
    ]
    let x = 28
    doc.font('Helvetica').fontSize(6.8).fillColor(r.point_status === 'ALARM_3S' ? '#991b1b' : '#0f172a')
    for (let i = 0; i < cols.length; i++) {
      doc.text(vals[i], x + 3, y + 3.5, { width: cols[i].w - 6, align: cols[i].align, ellipsis: true, lineBreak: false })
      x += cols[i].w
    }
    y += 14
  })

  if (y + 42 <= doc.page.height - 26) {
    y += 6
    doc.font('Helvetica-Bold').fontSize(7.5).fillColor('#0f172a').text(
      `Control Card Summary: Average=${stats.average ?? '—'} g  |  StdDev=${stats.stdDev ?? '—'} g  |  2s=${stats.twoSigma ?? '—'}  |  3s=${stats.threeSigma ?? '—'}  |  Rule Violations=${stats.violations.length}`,
      28,
      y
    )
    doc.font('Helvetica').fontSize(7.5).fillColor('#334155').text(
      `Prepared by: ${sheet.prepared_by_name ?? '__________________'}    Approved by: ${sheet.approved_by_name ?? '__________________'}`,
      28,
      y + 13
    )
  }

  const range = doc.bufferedPageRange()
  for (let i = range.start; i < range.start + range.count; i++) {
    doc.switchToPage(i)
    doc.font('Helvetica').fontSize(7).fillColor('#64748b').text(
      `${sheet.doc_no}  |  Page ${i + 1} of ${range.count}`,
      28,
      doc.page.height - 22,
      { width: pageWidth, align: 'right', lineBreak: false }
    )
  }

  doc.end()
  const buffer = await new Promise<Buffer>((resolve, reject) => {
    doc.on('end', () => resolve(Buffer.concat(chunks)))
    doc.on('error', reject)
  })
  return { buffer, rowCount: readings.length }
}

export async function exportBalancePdf(
  db: Db,
  actor: SessionUser,
  targetPath: string,
  input: z.input<typeof balanceExportSchema> = {}
): Promise<{ path: string; rowCount: number }> {
  const f = balanceExportSchema.parse(input)
  const { buffer, rowCount } = await generateBalancePdfBuffer(db, f)
  writeFileSync(targetPath, buffer)
  audit(db, {
    userId: actor.id,
    username: actor.username,
    action: 'BALANCE_EXPORTED_PDF',
    entityType: 'balance_export',
    entityId: f.sheetId ?? 0,
    newValue: { targetPath, rowCount }
  })
  return { path: targetPath, rowCount }
}
