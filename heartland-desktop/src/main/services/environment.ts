import { writeFileSync } from 'node:fs'
import PDFDocument from 'pdfkit'
import type { z } from 'zod'
import {
  ENV_DOC_META,
  type EnvColumnStats,
  type EnvMonitoringReadingRecord,
  type EnvMonitoringSheetRecord,
  type EnvSheetDetail,
  type EnvSheetStats
} from '@shared/environment'
import {
  envExportSchema,
  envReadingBulkUpsertSchema,
  envReadingUpsertSchema,
  envSheetCreateSchema,
  envSheetSignOffSchema,
  envSheetUpdateMetaSchema
} from '@shared/schemas-environment'
import type { SessionUser } from '@shared/types'
import { transaction, type Db } from '../db/database'
import { mapDbError } from './access'
import { audit } from './audit'
import { AppError } from './errors'
import { getActiveLaboratoryProfile } from './laboratoryProfiles'
import { hasPermission } from './permissions'
import { buildXlsxWorkbook, colLetter, type XlsxCell, type XlsxSheet, type XlsxStyleId } from './xlsxWriter'

const MONTH_NAMES = [
  'JANUARY',
  'FEBRUARY',
  'MARCH',
  'APRIL',
  'MAY',
  'JUNE',
  'JULY',
  'AUGUST',
  'SEPTEMBER',
  'OCTOBER',
  'NOVEMBER',
  'DECEMBER'
]

const SHORT_MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC']

function formatMonthLabel(yearMonth: string): string {
  const [y, m] = yearMonth.split('-').map(Number)
  return `${MONTH_NAMES[(m || 1) - 1] ?? yearMonth} ${y || ''}`.trim()
}

function formatShortTab(yearMonth: string): string {
  const [y, m] = yearMonth.split('-').map(Number)
  return `${SHORT_MONTHS[(m || 1) - 1] ?? yearMonth} ${y || ''}`.trim()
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

function round2(n: number): number {
  return Math.round(n * 100) / 100
}

function computeColStats(values: (number | null)[]): EnvColumnStats {
  const nums = values.filter((v): v is number => typeof v === 'number' && Number.isFinite(v))
  if (nums.length === 0) {
    return { count: 0, average: null, stDev: null, min: null, max: null }
  }
  const sum = nums.reduce((acc, v) => acc + v, 0)
  const avg = sum / nums.length
  const min = Math.min(...nums)
  const max = Math.max(...nums)
  let stDev: number | null = null
  if (nums.length >= 2) {
    const variance = nums.reduce((acc, v) => acc + (v - avg) ** 2, 0) / (nums.length - 1)
    stDev = round2(Math.sqrt(variance))
  }
  return {
    count: nums.length,
    average: round2(avg),
    stDev,
    min: round2(min),
    max: round2(max)
  }
}

export function isReadingOutOfRange(
  r: Pick<
    EnvMonitoringReadingRecord,
    'temp_0900' | 'humidity_0900' | 'temp_1530' | 'humidity_1530' | 'min_temp' | 'min_humidity' | 'max_temp' | 'max_humidity'
  >,
  sheet: Pick<EnvMonitoringSheetRecord, 'temp_min_c' | 'temp_max_c' | 'humidity_min_pct' | 'humidity_max_pct'> & {
    monitor_type?: EnvMonitoringSheetRecord['monitor_type']
  }
): boolean {
  const temps = [r.temp_0900, r.temp_1530, r.min_temp, r.max_temp].filter(
    (v): v is number => typeof v === 'number' && Number.isFinite(v)
  )
  const badTemp = temps.some((t) => t < sheet.temp_min_c || t > sheet.temp_max_c)
  if (sheet.monitor_type === 'CURING_TANK') return badTemp
  const hums = [r.humidity_0900, r.humidity_1530, r.min_humidity, r.max_humidity].filter(
    (v): v is number => typeof v === 'number' && Number.isFinite(v)
  )
  const badHum = hums.some((h) => h < sheet.humidity_min_pct || h > sheet.humidity_max_pct)
  return badTemp || badHum
}

function computeSheetStats(
  sheet: EnvMonitoringSheetRecord,
  readings: EnvMonitoringReadingRecord[]
): EnvSheetStats {
  let outOfRangeDays = 0
  for (const r of readings) {
    if (isReadingOutOfRange(r, sheet)) outOfRangeDays += 1
  }
  return {
    daysTotal: readings.length,
    outOfRangeDays,
    temp0900: computeColStats(readings.map((r) => r.temp_0900)),
    humidity0900: computeColStats(readings.map((r) => r.humidity_0900)),
    temp1530: computeColStats(readings.map((r) => r.temp_1530)),
    humidity1530: computeColStats(readings.map((r) => r.humidity_1530)),
    minTemp: computeColStats(readings.map((r) => r.min_temp)),
    minHumidity: computeColStats(readings.map((r) => r.min_humidity)),
    maxTemp: computeColStats(readings.map((r) => r.max_temp)),
    maxHumidity: computeColStats(readings.map((r) => r.max_humidity))
  }
}

export function listEnvSheets(db: Db): EnvMonitoringSheetRecord[] {
  const sheets = db
    .prepare(
      `SELECT s.*,
              (SELECT COUNT(*) FROM env_monitoring_readings r WHERE r.sheet_id = s.id) AS reading_count
       FROM env_monitoring_sheets s
       ORDER BY s.year_month DESC, s.location_name ASC`
    )
    .all() as unknown as EnvMonitoringSheetRecord[]

  return sheets.map((s) => {
    const rows = db
      .prepare('SELECT * FROM env_monitoring_readings WHERE sheet_id = ?')
      .all(s.id) as unknown as EnvMonitoringReadingRecord[]
    let alerts = 0
    for (const r of rows) {
      if (isReadingOutOfRange(r, s)) alerts += 1
    }
    return { ...s, out_of_range_count: alerts }
  })
}

export function getEnvSheet(db: Db, sheetId: number): EnvSheetDetail {
  const sheet = db
    .prepare('SELECT * FROM env_monitoring_sheets WHERE id = ?')
    .get(sheetId) as unknown as EnvMonitoringSheetRecord | undefined
  if (!sheet) throw new AppError('NOT_FOUND', 'Temperature & humidity monitoring sheet not found')

  const readings = db
    .prepare(
      `SELECT r.*, u.username AS recorded_by_username
       FROM env_monitoring_readings r
       LEFT JOIN users u ON u.id = r.recorded_by
       WHERE r.sheet_id = ?
       ORDER BY r.reading_date ASC`
    )
    .all(sheetId) as unknown as EnvMonitoringReadingRecord[]

  return {
    sheet,
    readings,
    stats: computeSheetStats(sheet, readings)
  }
}

export function createEnvSheet(
  db: Db,
  actor: SessionUser,
  input: z.input<typeof envSheetCreateSchema>
): EnvSheetDetail {
  const d = envSheetCreateSchema.parse(input)
  const isCuringTank = d.monitorType === 'CURING_TANK'
  if (d.tempMinC >= d.tempMaxC) {
    throw new AppError('VALIDATION', 'Minimum temperature limit must be below maximum limit')
  }
  if (!isCuringTank && d.humidityMinPct >= d.humidityMaxPct) {
    throw new AppError('VALIDATION', 'Minimum humidity limit must be below maximum limit')
  }

  const docNo = isCuringTank ? ENV_DOC_META.curingTankDocNo : ENV_DOC_META.docNo

  try {
    const sheetId = transaction(db, () => {
      const res = db
        .prepare(
          `INSERT INTO env_monitoring_sheets (
            year_month, location_name, monitor_type, equipment_code, doc_no, issue_no, rev_no,
            effective_date, revision_date, temp_min_c, temp_max_c,
            humidity_min_pct, humidity_max_pct, status, created_by
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'OPEN', ?)`
        )
        .run(
          d.yearMonth,
          d.locationName,
          d.monitorType,
          d.equipmentCode || null,
          docNo,
          ENV_DOC_META.issueNo,
          ENV_DOC_META.revNo,
          ENV_DOC_META.effectiveDate,
          ENV_DOC_META.revisionDate,
          d.tempMinC,
          d.tempMaxC,
          d.humidityMinPct,
          d.humidityMaxPct,
          actor.id
        )
      const newId = Number(res.lastInsertRowid)
      if (d.populateDays) {
        const ins = db.prepare(
          'INSERT INTO env_monitoring_readings (sheet_id, reading_date, recorded_by) VALUES (?, ?, ?)'
        )
        for (const day of daysInMonth(d.yearMonth)) {
          ins.run(newId, day, actor.id)
        }
      }
      audit(db, {
        userId: actor.id,
        username: actor.username,
        action: 'ENV_SHEET_CREATED',
        entityType: 'env_monitoring_sheet',
        entityId: newId,
        newValue: {
          yearMonth: d.yearMonth,
          locationName: d.locationName,
          monitorType: d.monitorType,
          populateDays: d.populateDays
        }
      })
      return newId
    })
    return getEnvSheet(db, sheetId)
  } catch (e) {
    mapDbError(e, { 'UNIQUE constraint failed': `Monitoring sheet for ${d.yearMonth} (${d.locationName}) already exists` })
  }
}

export function updateEnvSheetMeta(
  db: Db,
  actor: SessionUser,
  input: z.input<typeof envSheetUpdateMetaSchema>
): EnvSheetDetail {
  const d = envSheetUpdateMetaSchema.parse(input)
  if (d.tempMinC >= d.tempMaxC) {
    throw new AppError('VALIDATION', 'Minimum temperature limit must be below maximum limit')
  }

  transaction(db, () => {
    const existing = db
      .prepare('SELECT * FROM env_monitoring_sheets WHERE id = ?')
      .get(d.sheetId) as unknown as EnvMonitoringSheetRecord | undefined
    if (!existing) throw new AppError('NOT_FOUND', 'Monitoring sheet not found')
    if (existing.monitor_type !== 'CURING_TANK' && d.humidityMinPct >= d.humidityMaxPct) {
      throw new AppError('VALIDATION', 'Minimum humidity limit must be below maximum limit')
    }
    if (existing.status === 'APPROVED') {
      throw new AppError('CONFLICT', 'Approved sheet is locked. Reopen it before editing acceptance limits.')
    }

    db.prepare(
      `UPDATE env_monitoring_sheets
       SET temp_min_c = ?, temp_max_c = ?, humidity_min_pct = ?, humidity_max_pct = ?,
           acceptance_remarks = ?, equipment_code = COALESCE(?, equipment_code),
           updated_at = datetime('now')
       WHERE id = ?`
    ).run(
      d.tempMinC,
      d.tempMaxC,
      d.humidityMinPct,
      d.humidityMaxPct,
      d.acceptanceRemarks,
      d.equipmentCode,
      d.sheetId
    )

    audit(db, {
      userId: actor.id,
      username: actor.username,
      action: 'ENV_SHEET_META_UPDATED',
      entityType: 'env_monitoring_sheet',
      entityId: d.sheetId,
      previousValue: {
        tempMinC: existing.temp_min_c,
        tempMaxC: existing.temp_max_c,
        humidityMinPct: existing.humidity_min_pct,
        humidityMaxPct: existing.humidity_max_pct
      },
      newValue: {
        tempMinC: d.tempMinC,
        tempMaxC: d.tempMaxC,
        humidityMinPct: d.humidityMinPct,
        humidityMaxPct: d.humidityMaxPct,
        acceptanceRemarks: d.acceptanceRemarks
      }
    })
  })
  return getEnvSheet(db, d.sheetId)
}

export function signOffEnvSheet(
  db: Db,
  actor: SessionUser,
  input: z.input<typeof envSheetSignOffSchema>
): EnvSheetDetail {
  const d = envSheetSignOffSchema.parse(input)
  return transaction(db, () => {
    const existing = db
      .prepare('SELECT * FROM env_monitoring_sheets WHERE id = ?')
      .get(d.sheetId) as unknown as EnvMonitoringSheetRecord | undefined
    if (!existing) throw new AppError('NOT_FOUND', 'Monitoring sheet not found')

    if (d.stage === 'REVIEW') {
      if (existing.status === 'APPROVED') {
        throw new AppError('CONFLICT', 'Sheet is already approved. Reopen before re-reviewing.')
      }
      db.prepare(
        `UPDATE env_monitoring_sheets
         SET status = 'REVIEWED', reviewed_by = ?, reviewed_by_name = ?, reviewed_at = datetime('now'),
             acceptance_remarks = COALESCE(?, acceptance_remarks), updated_at = datetime('now')
         WHERE id = ?`
      ).run(actor.id, actor.fullName, d.remarks ?? null, d.sheetId)
    } else if (d.stage === 'APPROVE') {
      if (existing.status === 'OPEN' && actor.role !== 'DIRECTOR' && !hasPermission(actor, 'environment.approve')) {
        throw new AppError('CONFLICT', 'Sheet must be reviewed by Quality Manager before Technical Manager approval')
      }
      db.prepare(
        `UPDATE env_monitoring_sheets
         SET status = 'APPROVED',
             reviewed_by = COALESCE(reviewed_by, ?),
             reviewed_by_name = COALESCE(reviewed_by_name, ?),
             reviewed_at = COALESCE(reviewed_at, datetime('now')),
             approved_by = ?, approved_by_name = ?, approved_at = datetime('now'),
             acceptance_remarks = COALESCE(?, acceptance_remarks), updated_at = datetime('now')
         WHERE id = ?`
      ).run(actor.id, actor.fullName, actor.id, actor.fullName, d.remarks ?? null, d.sheetId)
    } else {
      db.prepare(
        `UPDATE env_monitoring_sheets
         SET status = 'OPEN', reviewed_by = NULL, reviewed_by_name = NULL, reviewed_at = NULL,
             approved_by = NULL, approved_by_name = NULL, approved_at = NULL,
             updated_at = datetime('now')
         WHERE id = ?`
      ).run(d.sheetId)
    }

    audit(db, {
      userId: actor.id,
      username: actor.username,
      action: `ENV_SHEET_${d.stage}`,
      entityType: 'env_monitoring_sheet',
      entityId: d.sheetId,
      previousValue: { status: existing.status },
      newValue: { stage: d.stage },
      reason: d.remarks
    })
    return getEnvSheet(db, d.sheetId)
  })
}

export function upsertEnvReading(
  db: Db,
  actor: SessionUser,
  input: z.input<typeof envReadingUpsertSchema>
): EnvSheetDetail {
  const d = envReadingUpsertSchema.parse(input)
  transaction(db, () => {
    const sheet = db
      .prepare('SELECT * FROM env_monitoring_sheets WHERE id = ?')
      .get(d.sheetId) as unknown as EnvMonitoringSheetRecord | undefined
    if (!sheet) throw new AppError('NOT_FOUND', 'Monitoring sheet not found')
    if (sheet.status === 'APPROVED') {
      throw new AppError('CONFLICT', 'Approved monitoring sheet is locked. Reopen it before editing readings.')
    }

    const existing = db
      .prepare('SELECT * FROM env_monitoring_readings WHERE sheet_id = ? AND reading_date = ?')
      .get(d.sheetId, d.readingDate) as unknown as EnvMonitoringReadingRecord | undefined

    db.prepare(
      `INSERT INTO env_monitoring_readings (
        sheet_id, reading_date, temp_0900, humidity_0900, temp_1530, humidity_1530,
        min_temp, min_humidity, max_temp, max_humidity, remarks, recorded_by, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
      ON CONFLICT(sheet_id, reading_date) DO UPDATE SET
        temp_0900 = excluded.temp_0900,
        humidity_0900 = excluded.humidity_0900,
        temp_1530 = excluded.temp_1530,
        humidity_1530 = excluded.humidity_1530,
        min_temp = excluded.min_temp,
        min_humidity = excluded.min_humidity,
        max_temp = excluded.max_temp,
        max_humidity = excluded.max_humidity,
        remarks = excluded.remarks,
        recorded_by = excluded.recorded_by,
        updated_at = datetime('now')`
    ).run(
      d.sheetId,
      d.readingDate,
      d.temp0900,
      d.humidity0900,
      d.temp1530,
      d.humidity1530,
      d.minTemp,
      d.minHumidity,
      d.maxTemp,
      d.maxHumidity,
      d.remarks,
      actor.id
    )

    audit(db, {
      userId: actor.id,
      username: actor.username,
      action: existing ? 'ENV_READING_UPDATED' : 'ENV_READING_CREATED',
      entityType: 'env_monitoring_reading',
      entityId: existing?.id ?? d.sheetId,
      newValue: {
        sheetId: d.sheetId,
        readingDate: d.readingDate,
        temp0900: d.temp0900,
        humidity0900: d.humidity0900,
        temp1530: d.temp1530,
        humidity1530: d.humidity1530
      }
    })
  })
  return getEnvSheet(db, d.sheetId)
}

export function bulkUpsertEnvReadings(
  db: Db,
  actor: SessionUser,
  input: z.input<typeof envReadingBulkUpsertSchema>
): EnvSheetDetail {
  const d = envReadingBulkUpsertSchema.parse(input)
  transaction(db, () => {
    const sheet = db
      .prepare('SELECT * FROM env_monitoring_sheets WHERE id = ?')
      .get(d.sheetId) as unknown as EnvMonitoringSheetRecord | undefined
    if (!sheet) throw new AppError('NOT_FOUND', 'Monitoring sheet not found')
    if (sheet.status === 'APPROVED') {
      throw new AppError('CONFLICT', 'Approved monitoring sheet is locked. Reopen it before editing readings.')
    }

    const stmt = db.prepare(
      `INSERT INTO env_monitoring_readings (
        sheet_id, reading_date, temp_0900, humidity_0900, temp_1530, humidity_1530,
        min_temp, min_humidity, max_temp, max_humidity, remarks, recorded_by, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
      ON CONFLICT(sheet_id, reading_date) DO UPDATE SET
        temp_0900 = excluded.temp_0900,
        humidity_0900 = excluded.humidity_0900,
        temp_1530 = excluded.temp_1530,
        humidity_1530 = excluded.humidity_1530,
        min_temp = excluded.min_temp,
        min_humidity = excluded.min_humidity,
        max_temp = excluded.max_temp,
        max_humidity = excluded.max_humidity,
        remarks = excluded.remarks,
        recorded_by = excluded.recorded_by,
        updated_at = datetime('now')`
    )

    for (const r of d.readings) {
      stmt.run(
        d.sheetId,
        r.readingDate,
        r.temp0900,
        r.humidity0900,
        r.temp1530,
        r.humidity1530,
        r.minTemp,
        r.minHumidity,
        r.maxTemp,
        r.maxHumidity,
        r.remarks,
        actor.id
      )
    }

    audit(db, {
      userId: actor.id,
      username: actor.username,
      action: 'ENV_READING_BULK_UPSERTED',
      entityType: 'env_monitoring_sheet',
      entityId: d.sheetId,
      newValue: { count: d.readings.length }
    })
  })
  return getEnvSheet(db, d.sheetId)
}

function uniqueTabName(base: string, seen: Set<string>): string {
  const clean = base.replace(/[\\/?*[\]:]/g, ' ').trim().slice(0, 31) || 'Sheet'
  if (!seen.has(clean)) {
    seen.add(clean)
    return clean
  }
  for (let i = 2; ; i++) {
    const suffix = ` (${i})`
    const cand = `${clean.slice(0, 31 - suffix.length)}${suffix}`
    if (!seen.has(cand)) {
      seen.add(cand)
      return cand
    }
  }
}

function buildCuringTankWorksheet(detail: EnvSheetDetail, tabName: string, labHeading: string): XlsxSheet {
  const { sheet, readings, stats } = detail
  const colsCount = 7

  const row1: XlsxCell[] = Array.from({ length: colsCount }, () => ({ value: '', style: 2 as XlsxStyleId }))
  row1[0] = { value: labHeading, style: 1 }
  row1[5] = { value: 'Document No:', style: 2 }
  row1[6] = { value: sheet.doc_no, style: 2 }

  const row2: XlsxCell[] = Array.from({ length: colsCount }, () => ({ value: '', style: 2 as XlsxStyleId }))
  row2[0] = { value: `CURING TANK LOCATION · ${sheet.location_name}`, style: 2 }
  row2[5] = { value: 'Effective Date:', style: 2 }
  row2[6] = { value: sheet.effective_date ?? '', style: 2 }

  const row3: XlsxCell[] = Array.from({ length: colsCount }, () => ({ value: '', style: 2 as XlsxStyleId }))
  row3[0] = { value: 'DOC. TITLE: CURING TANK WATER TEMPERATURE MONITORING FORM', style: 2 }
  row3[5] = { value: 'Revision Date:', style: 2 }
  row3[6] = { value: sheet.revision_date ?? '', style: 2 }

  const row4: XlsxCell[] = Array.from({ length: colsCount }, () => ({ value: '', style: 2 as XlsxStyleId }))
  row4[0] = {
    value: `Thermometer / Probe: ${sheet.equipment_code ?? 'HEL/LAB/CT/001'} | Water Temp Limits: ${sheet.temp_min_c}–${sheet.temp_max_c} °C`,
    style: 2
  }
  row4[5] = { value: `Rev. ${sheet.rev_no} / Issue ${sheet.issue_no}`, style: 2 }

  const row5: XlsxCell[] = Array.from({ length: colsCount }, () => ({ value: '', style: 3 as XlsxStyleId }))
  row5[0] = { value: `MONTH: ${formatMonthLabel(sheet.year_month)} · ${sheet.location_name} (${sheet.status})`, style: 3 }

  const row6: XlsxCell[] = [
    { value: 'DATE', style: 4 },
    { value: '09:00 AM Water Temp (°C)', style: 4 },
    { value: '15:30 PM Water Temp (°C)', style: 4 },
    { value: 'MIN Water Temp (°C)', style: 4 },
    { value: 'MAX Water Temp (°C)', style: 4 },
    { value: 'Compliance', style: 4 },
    { value: 'Remarks', style: 4 }
  ]

  const rows: XlsxCell[][] = [row1, row2, row3, row4, row5, row6]
  const tempStyle = (val: number | null): XlsxStyleId =>
    val !== null && (val < sheet.temp_min_c || val > sheet.temp_max_c) ? 7 : 6

  for (const r of readings) {
    const out = isReadingOutOfRange(r, sheet)
    rows.push([
      { value: r.reading_date, style: 5 },
      { value: r.temp_0900, style: tempStyle(r.temp_0900) },
      { value: r.temp_1530, style: tempStyle(r.temp_1530) },
      { value: r.min_temp, style: tempStyle(r.min_temp) },
      { value: r.max_temp, style: tempStyle(r.max_temp) },
      { value: out ? 'OUT OF RANGE' : 'OK', style: out ? 7 : 5 },
      { value: r.remarks ?? '', style: 5 }
    ])
  }

  const firstDataRow = 7
  const lastDataRow = Math.max(firstDataRow, firstDataRow + readings.length - 1)
  const statPairs: { label: string; fn: 'AVERAGE' | 'STDEV' | 'MIN' | 'MAX'; pick: (s: EnvColumnStats) => number | null }[] = [
    { label: 'Average =', fn: 'AVERAGE', pick: (s) => s.average },
    { label: 'St. Dev. =', fn: 'STDEV', pick: (s) => s.stDev },
    { label: 'Period Min =', fn: 'MIN', pick: (s) => s.min },
    { label: 'Period Max =', fn: 'MAX', pick: (s) => s.max }
  ]
  const colStatsOrder: EnvColumnStats[] = [stats.temp0900, stats.temp1530, stats.minTemp, stats.maxTemp]

  for (const sp of statPairs) {
    const statRow: XlsxCell[] = [{ value: sp.label, style: 9 }]
    for (let c = 0; c < 4; c++) {
      const col = colLetter(c + 1)
      statRow.push({
        value: readings.length > 0 ? sp.pick(colStatsOrder[c]) : null,
        formula: readings.length > 0 ? `${sp.fn}(${col}${firstDataRow}:${col}${lastDataRow})` : undefined,
        style: 9
      })
    }
    statRow.push({ value: sp.fn === 'AVERAGE' ? `${stats.outOfRangeDays} alert day(s)` : '', style: 9 })
    statRow.push({ value: '', style: 9 })
    rows.push(statRow)
  }

  const footerMeta = (label: string, val: string): XlsxCell[] => {
    const line: XlsxCell[] = Array.from({ length: colsCount }, () => ({ value: '', style: 5 as XlsxStyleId }))
    line[0] = { value: label, style: 2 }
    line[2] = { value: val, style: 5 }
    return line
  }
  rows.push([])
  rows.push(footerMeta('Remarks on Acceptance criteria:', sheet.acceptance_remarks || '—'))
  rows.push(
    footerMeta(
      'Reviewed by: Quality Manager:',
      sheet.reviewed_by_name ? `${sheet.reviewed_by_name} (${sheet.reviewed_at ?? ''})` : 'Pending Review'
    )
  )
  rows.push(
    footerMeta(
      'Approved by: Technical Manager:',
      sheet.approved_by_name ? `${sheet.approved_by_name} (${sheet.approved_at ?? ''})` : 'Pending Approval'
    )
  )

  return {
    name: tabName,
    columns: [13, 18, 18, 16, 16, 15, 28],
    freezeRow: 6,
    merges: ['A1:E1', 'A2:E2', 'A3:E3', 'A4:E4', 'F4:G4', 'A5:G5'],
    rows
  }
}

function buildEnvWorksheet(detail: EnvSheetDetail, tabName?: string, labHeading = 'LABORATORY'): XlsxSheet {
  const { sheet, readings, stats } = detail
  if (sheet.monitor_type === 'CURING_TANK') {
    return buildCuringTankWorksheet(detail, tabName ?? formatShortTab(sheet.year_month), labHeading)
  }

  const row1: XlsxCell[] = Array.from({ length: 11 }, () => ({ value: '', style: 2 as XlsxStyleId }))
  row1[0] = { value: labHeading, style: 1 }
  row1[8] = { value: 'Document No:', style: 2 }
  row1[9] = { value: sheet.doc_no, style: 2 }

  const row2: XlsxCell[] = Array.from({ length: 11 }, () => ({ value: '', style: 2 as XlsxStyleId }))
  row2[0] = { value: `PROCEDURES MANUAL · ${sheet.location_name}`, style: 2 }
  row2[8] = { value: 'Effective Date:', style: 2 }
  row2[9] = { value: sheet.effective_date ?? '', style: 2 }

  const row3: XlsxCell[] = Array.from({ length: 11 }, () => ({ value: '', style: 2 as XlsxStyleId }))
  row3[0] = { value: 'DOC. TITLE: TEMPERATURE AND HUMIDITY MONITORING FORM', style: 2 }
  row3[8] = { value: 'Revision Date:', style: 2 }
  row3[9] = { value: sheet.revision_date ?? '', style: 2 }

  const row4: XlsxCell[] = Array.from({ length: 11 }, () => ({ value: '', style: 2 as XlsxStyleId }))
  row4[0] = {
    value: `Instrument: ${sheet.equipment_code ?? 'HEL/LAB/HUM/001'} | Acceptance Limits: Temp ${sheet.temp_min_c}–${sheet.temp_max_c} °C, RH ${sheet.humidity_min_pct}–${sheet.humidity_max_pct} %`,
    style: 2
  }
  row4[8] = { value: `Rev. No: ${sheet.rev_no}`, style: 2 }
  row4[9] = { value: `Issue No: ${sheet.issue_no}`, style: 2 }

  const row5: XlsxCell[] = Array.from({ length: 11 }, () => ({ value: '', style: 3 as XlsxStyleId }))
  row5[0] = { value: `MONTH: ${formatMonthLabel(sheet.year_month)} (${sheet.status})`, style: 3 }

  const row6: XlsxCell[] = [
    { value: 'DATE', style: 4 },
    { value: '09:00 AM', style: 4 },
    { value: '', style: 4 },
    { value: '15:30 PM', style: 4 },
    { value: '', style: 4 },
    { value: 'MIN (HEL/F/03 a)', style: 4 },
    { value: '', style: 4 },
    { value: 'MAX (HEL/F/03 a)', style: 4 },
    { value: '', style: 4 },
    { value: 'Compliance', style: 4 },
    { value: 'Remarks', style: 4 }
  ]

  const row7: XlsxCell[] = [
    { value: '', style: 4 },
    { value: 'Temp (°C)', style: 4 },
    { value: 'Humidity (%)', style: 4 },
    { value: 'Temp (°C)', style: 4 },
    { value: 'Humidity (%)', style: 4 },
    { value: 'Temp (°C)', style: 4 },
    { value: 'Humidity (%)', style: 4 },
    { value: 'Temp (°C)', style: 4 },
    { value: 'Humidity (%)', style: 4 },
    { value: '', style: 4 },
    { value: '', style: 4 }
  ]

  const rows: XlsxCell[][] = [row1, row2, row3, row4, row5, row6, row7]

  const tempStyle = (val: number | null): XlsxStyleId =>
    val !== null && (val < sheet.temp_min_c || val > sheet.temp_max_c) ? 7 : 6
  const humStyle = (val: number | null): XlsxStyleId =>
    val !== null && (val < sheet.humidity_min_pct || val > sheet.humidity_max_pct) ? 7 : 6

  for (const r of readings) {
    const out = isReadingOutOfRange(r, sheet)
    rows.push([
      { value: r.reading_date, style: 5 },
      { value: r.temp_0900, style: tempStyle(r.temp_0900) },
      { value: r.humidity_0900, style: humStyle(r.humidity_0900) },
      { value: r.temp_1530, style: tempStyle(r.temp_1530) },
      { value: r.humidity_1530, style: humStyle(r.humidity_1530) },
      { value: r.min_temp, style: tempStyle(r.min_temp) },
      { value: r.min_humidity, style: humStyle(r.min_humidity) },
      { value: r.max_temp, style: tempStyle(r.max_temp) },
      { value: r.max_humidity, style: humStyle(r.max_humidity) },
      { value: out ? 'OUT OF RANGE' : 'OK', style: out ? 7 : 5 },
      { value: r.remarks ?? '', style: 5 }
    ])
  }

  const firstDataRow = 8
  const lastDataRow = Math.max(firstDataRow, firstDataRow + readings.length - 1)
  const statPairs: { label: string; fn: 'AVERAGE' | 'STDEV' | 'MIN' | 'MAX'; pick: (s: EnvColumnStats) => number | null }[] = [
    { label: 'Average =', fn: 'AVERAGE', pick: (s) => s.average },
    { label: 'St. Dev. =', fn: 'STDEV', pick: (s) => s.stDev },
    { label: 'Period Min =', fn: 'MIN', pick: (s) => s.min },
    { label: 'Period Max =', fn: 'MAX', pick: (s) => s.max }
  ]
  const colStatsOrder: EnvColumnStats[] = [
    stats.temp0900,
    stats.humidity0900,
    stats.temp1530,
    stats.humidity1530,
    stats.minTemp,
    stats.minHumidity,
    stats.maxTemp,
    stats.maxHumidity
  ]

  for (const sp of statPairs) {
    const statRow: XlsxCell[] = [{ value: sp.label, style: 9 }]
    for (let c = 0; c < 8; c++) {
      const col = colLetter(c + 1)
      statRow.push({
        value: readings.length > 0 ? sp.pick(colStatsOrder[c]) : null,
        formula: readings.length > 0 ? `${sp.fn}(${col}${firstDataRow}:${col}${lastDataRow})` : undefined,
        style: 9
      })
    }
    statRow.push({ value: sp.fn === 'AVERAGE' ? `${stats.outOfRangeDays} alert day(s)` : '', style: 9 })
    statRow.push({ value: '', style: 9 })
    rows.push(statRow)
  }

  const footerMeta = (label: string, val: string): XlsxCell[] => {
    const line: XlsxCell[] = Array.from({ length: 11 }, () => ({ value: '', style: 5 as XlsxStyleId }))
    line[0] = { value: label, style: 2 }
    line[3] = { value: val, style: 5 }
    return line
  }
  rows.push([])
  rows.push(footerMeta('Remarks on Acceptance criteria:', sheet.acceptance_remarks || '—'))
  rows.push(
    footerMeta(
      'Reviewed by: Quality Manager:',
      sheet.reviewed_by_name ? `${sheet.reviewed_by_name} (${sheet.reviewed_at ?? ''})` : 'Pending Review'
    )
  )
  rows.push(
    footerMeta(
      'Approved by: Technical Manager:',
      sheet.approved_by_name ? `${sheet.approved_by_name} (${sheet.approved_at ?? ''})` : 'Pending Approval'
    )
  )

  return {
    name: tabName ?? formatShortTab(sheet.year_month),
    columns: [13, 12, 13, 12, 13, 12, 13, 12, 13, 15, 24],
    freezeRow: 7,
    merges: [
      'A1:H1', 'J1:K1',
      'A2:H2', 'J2:K2',
      'A3:H3', 'J3:K3',
      'A4:H4', 'J4:K4',
      'A5:K5',
      'A6:A7',
      'B6:C6',
      'D6:E6',
      'F6:G6',
      'H6:I6',
      'J6:J7',
      'K6:K7'
    ],
    rows
  }
}

export function generateEnvXlsxBuffer(
  db: Db,
  input: z.input<typeof envExportSchema> = {}
): { buffer: Buffer; sheetCount: number; rowCount: number } {
  const f = envExportSchema.parse(input)
  const sheetsToExport: EnvMonitoringSheetRecord[] =
    f.allMonths || !f.sheetId
      ? (db
          .prepare('SELECT * FROM env_monitoring_sheets ORDER BY year_month ASC, location_name ASC')
          .all() as unknown as EnvMonitoringSheetRecord[])
      : [getEnvSheet(db, f.sheetId).sheet]

  if (sheetsToExport.length === 0) {
    throw new AppError('NOT_FOUND', 'No temperature & humidity sheets available to export')
  }

  const labHeading = getActiveLaboratoryProfile(db).name.toUpperCase()
  const xlsxSheets: XlsxSheet[] = []
  const seenTabs = new Set<string>()
  let totalRows = 0
  for (const s of sheetsToExport) {
    const detail = getEnvSheet(db, s.id)
    totalRows += detail.readings.length
    const baseTab =
      s.monitor_type === 'CURING_TANK'
        ? `${formatShortTab(s.year_month)}-${s.location_name.slice(0, 14)}`
        : formatShortTab(s.year_month)
    xlsxSheets.push(buildEnvWorksheet(detail, uniqueTabName(baseTab, seenTabs), labHeading))
  }

  return {
    buffer: buildXlsxWorkbook(xlsxSheets),
    sheetCount: xlsxSheets.length,
    rowCount: totalRows
  }
}

export function exportEnvXlsx(
  db: Db,
  actor: SessionUser,
  targetPath: string,
  input: z.input<typeof envExportSchema> = {}
): { path: string; sheetCount: number; rowCount: number } {
  const f = envExportSchema.parse(input)
  const { buffer, sheetCount, rowCount } = generateEnvXlsxBuffer(db, f)
  writeFileSync(targetPath, buffer)
  audit(db, {
    userId: actor.id,
    username: actor.username,
    action: 'ENV_EXPORTED_XLSX',
    entityType: 'env_monitoring_export',
    entityId: f.sheetId ?? 0,
    newValue: { targetPath, sheetCount, rowCount }
  })
  return { path: targetPath, sheetCount, rowCount }
}

export async function generateEnvPdfBuffer(
  db: Db,
  input: z.input<typeof envExportSchema> = {}
): Promise<{ buffer: Buffer; sheetCount: number; rowCount: number }> {
  const f = envExportSchema.parse(input)
  const sheetsToExport: EnvMonitoringSheetRecord[] =
    f.allMonths || !f.sheetId
      ? (db
          .prepare('SELECT * FROM env_monitoring_sheets ORDER BY year_month ASC, location_name ASC')
          .all() as unknown as EnvMonitoringSheetRecord[])
      : [getEnvSheet(db, f.sheetId).sheet]

  if (sheetsToExport.length === 0) {
    throw new AppError('NOT_FOUND', 'No temperature & humidity sheets available to export')
  }

  const doc = new PDFDocument({ size: 'A4', layout: 'landscape', margin: 28, bufferPages: true })
  const chunks: Buffer[] = []
  doc.on('data', (c: Buffer) => chunks.push(c))

  const pageWidth = doc.page.width - 56
  const roomCols = [
    { label: 'DATE', w: 68, align: 'left' as const },
    { label: '09:00 °C', w: 54, align: 'right' as const },
    { label: '09:00 %RH', w: 58, align: 'right' as const },
    { label: '15:30 °C', w: 54, align: 'right' as const },
    { label: '15:30 %RH', w: 58, align: 'right' as const },
    { label: 'MIN °C', w: 50, align: 'right' as const },
    { label: 'MIN %RH', w: 54, align: 'right' as const },
    { label: 'MAX °C', w: 50, align: 'right' as const },
    { label: 'MAX %RH', w: 54, align: 'right' as const },
    { label: 'Compliance', w: 72, align: 'center' as const },
    { label: 'Remarks', w: 120, align: 'left' as const }
  ]
  const tankCols = [
    { label: 'DATE', w: 84, align: 'left' as const },
    { label: '09:00 Water °C', w: 88, align: 'right' as const },
    { label: '15:30 Water °C', w: 88, align: 'right' as const },
    { label: 'MIN Water °C', w: 80, align: 'right' as const },
    { label: 'MAX Water °C', w: 80, align: 'right' as const },
    { label: 'Compliance', w: 82, align: 'center' as const },
    { label: 'Remarks', w: 190, align: 'left' as const }
  ]
  const scaleCols = (list: { label: string; w: number; align: 'left' | 'right' | 'center' }[]) => {
    const sFactor = pageWidth / list.reduce((acc, c) => acc + c.w, 0)
    return list.map((c) => ({ ...c, w: c.w * sFactor }))
  }
  const scaledRoomCols = scaleCols(roomCols)
  const scaledTankCols = scaleCols(tankCols)

  let totalRows = 0
  sheetsToExport.forEach((s, idx) => {
    if (idx > 0) doc.addPage()
    const detail = getEnvSheet(db, s.id)
    const isTank = s.monitor_type === 'CURING_TANK'
    const cols = isTank ? scaledTankCols : scaledRoomCols
    totalRows += detail.readings.length

    const labHeading = getActiveLaboratoryProfile(db).name.toUpperCase()
    const drawHeader = () => {
      const y0 = 26
      doc.lineWidth(0.75).strokeColor('#334155').rect(28, y0, pageWidth, 48).stroke()
      const metaW = 195
      const metaX = 28 + pageWidth - metaW
      doc.moveTo(metaX, y0).lineTo(metaX, y0 + 48).stroke()
      doc.font('Helvetica-Bold').fontSize(10.5).fillColor('#0f172a')
      doc.text(labHeading, 36, y0 + 6, { width: metaX - 44 })
      doc.font('Helvetica').fontSize(8.5).fillColor('#334155')
      doc.text(
        isTank
          ? `PROCEDURES MANUAL  |  CURING TANK WATER TEMPERATURE FORM (${formatMonthLabel(s.year_month)})`
          : `PROCEDURES MANUAL  |  TEMPERATURE AND HUMIDITY MONITORING FORM (${formatMonthLabel(s.year_month)})`,
        36,
        y0 + 21,
        { width: metaX - 44 }
      )
      doc.fontSize(7.5).text(
        isTank
          ? `Tank: ${s.location_name}  |  Water Temp Limits: ${s.temp_min_c}–${s.temp_max_c}°C`
          : `Location: ${s.location_name}  |  Limits: ${s.temp_min_c}–${s.temp_max_c}°C, ${s.humidity_min_pct}–${s.humidity_max_pct}% RH`,
        36,
        y0 + 34,
        { width: metaX - 44 }
      )
      doc.font('Helvetica-Bold').fontSize(8).fillColor('#0f172a').text(`Document No: ${s.doc_no}`, metaX + 8, y0 + 6)
      doc.font('Helvetica').fontSize(7.5).fillColor('#334155')
      doc.text(`Issue No: ${s.issue_no}  |  Rev. No: ${s.rev_no}`, metaX + 8, y0 + 18)
      doc.text(`Effective: ${s.effective_date ?? '—'}`, metaX + 8, y0 + 29)
      doc.text(`Revision: ${s.revision_date ?? '—'}`, metaX + 8, y0 + 39)

      const thY = y0 + 54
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
    const fmt = (v: number | null) => (v === null ? '—' : String(v))
    detail.readings.forEach((r, rIdx) => {
      if (y + 15 > doc.page.height - 60) {
        doc.addPage()
        y = drawHeader()
      }
      const out = isReadingOutOfRange(r, s)
      if (rIdx % 2 === 1) {
        doc.save().rect(28, y, pageWidth, 14).fill('#f8fafc').restore()
      }
      doc.lineWidth(0.35).strokeColor('#cbd5e1').rect(28, y, pageWidth, 14).stroke()
      const vals = isTank
        ? [r.reading_date, fmt(r.temp_0900), fmt(r.temp_1530), fmt(r.min_temp), fmt(r.max_temp), out ? 'ALERT' : 'OK', r.remarks ?? '']
        : [
            r.reading_date,
            fmt(r.temp_0900),
            fmt(r.humidity_0900),
            fmt(r.temp_1530),
            fmt(r.humidity_1530),
            fmt(r.min_temp),
            fmt(r.min_humidity),
            fmt(r.max_temp),
            fmt(r.max_humidity),
            out ? 'ALERT' : 'OK',
            r.remarks ?? ''
          ]
      let x = 28
      doc.font('Helvetica').fontSize(6.8).fillColor(out ? '#991b1b' : '#0f172a')
      for (let i = 0; i < cols.length; i++) {
        doc.text(vals[i], x + 3, y + 3.5, { width: cols[i].w - 6, align: cols[i].align, ellipsis: true, lineBreak: false })
        x += cols[i].w
      }
      y += 14
    })

    if (y + 42 <= doc.page.height - 28) {
      y += 6
      const st = detail.stats
      doc.font('Helvetica-Bold').fontSize(7.5).fillColor('#0f172a').text(
        isTank
          ? `Summary: Days=${st.daysTotal}  |  Out-of-Range Days=${st.outOfRangeDays}  |  09:00 Avg=${st.temp0900.average ?? '—'}°C  |  15:30 Avg=${st.temp1530.average ?? '—'}°C`
          : `Summary: Days=${st.daysTotal}  |  Out-of-Range Days=${st.outOfRangeDays}  |  09:00 Avg=${st.temp0900.average ?? '—'}°C / ${st.humidity0900.average ?? '—'}%RH  |  15:30 Avg=${st.temp1530.average ?? '—'}°C / ${st.humidity1530.average ?? '—'}%RH`,
        28,
        y
      )
      doc.font('Helvetica').fontSize(7.5).fillColor('#334155').text(
        `Reviewed by (QM): ${s.reviewed_by_name ?? '__________________'}    Approved by (TM): ${s.approved_by_name ?? '__________________'}`,
        28,
        y + 13
      )
    }
  })

  const range = doc.bufferedPageRange()
  for (let i = range.start; i < range.start + range.count; i++) {
    doc.switchToPage(i)
    doc.font('Helvetica').fontSize(7).fillColor('#64748b').text(
      `${ENV_DOC_META.docNo}  |  Page ${i + 1} of ${range.count}`,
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
  return { buffer, sheetCount: sheetsToExport.length, rowCount: totalRows }
}

export async function exportEnvPdf(
  db: Db,
  actor: SessionUser,
  targetPath: string,
  input: z.input<typeof envExportSchema> = {}
): Promise<{ path: string; sheetCount: number; rowCount: number }> {
  const f = envExportSchema.parse(input)
  const { buffer, sheetCount, rowCount } = await generateEnvPdfBuffer(db, f)
  writeFileSync(targetPath, buffer)
  audit(db, {
    userId: actor.id,
    username: actor.username,
    action: 'ENV_EXPORTED_PDF',
    entityType: 'env_monitoring_export',
    entityId: f.sheetId ?? 0,
    newValue: { targetPath, sheetCount, rowCount }
  })
  return { path: targetPath, sheetCount, rowCount }
}
