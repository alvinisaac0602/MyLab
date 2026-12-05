import { writeFileSync } from 'node:fs'
import type { Db } from '../db/database'
import type {
  SptExcelRowResult,
  SptRawInput,
  SptResult
} from '@shared/field'
import { SPT_DOC_META, SPT_FOUNDATION_WIDTHS } from '@shared/field'
import { computeSptWorkbook, SPT_WIDTH_COEFFICIENTS } from '@shared/sptMath'
import type { SessionUser } from '@shared/types'
import { AppError } from './errors'
import { assertReadProject } from './access'
import { audit } from './audit'
import { getActiveLaboratoryProfile } from './laboratoryProfiles'
import { buildXlsxWorkbook, type XlsxCell, type XlsxSheet } from './xlsxWriter'

interface SptTestDbRow {
  id: number
  project_id: number
  project_reference: string
  project_name: string
  project_location: string
  client_name: string
  location_name: string
  borehole_reference: string | null
  test_reference: string
  test_date: string | null
  technician_name: string | null
  status: string
  notes: string
  raw_json: string | null
  results_json: string | null
}

function loadSptTests(db: Db, actor: SessionUser, opts: { id?: number; projectId?: number }): SptTestDbRow[] {
  if (opts.id !== undefined) {
    const row = db
      .prepare(
        `SELECT ft.id, ft.project_id, p.reference AS project_reference, p.name AS project_name,
                p.location AS project_location, c.name AS client_name, l.name AS location_name,
                b.reference AS borehole_reference, ft.test_reference, ft.test_date,
                u.full_name AS technician_name, ft.status, ft.notes,
                (SELECT fm.raw_json FROM field_test_measurements fm WHERE fm.field_test_id = ft.id ORDER BY fm.revision_no DESC LIMIT 1) AS raw_json,
                (SELECT fr.results_json FROM field_test_results fr WHERE fr.field_test_id = ft.id AND fr.is_current = 1 LIMIT 1) AS results_json
         FROM field_tests ft
         JOIN projects p ON p.id = ft.project_id
         JOIN clients c ON c.id = p.client_id
         JOIN locations l ON l.id = ft.location_id
         LEFT JOIN boreholes b ON b.id = ft.borehole_id
         LEFT JOIN users u ON u.id = ft.technician_id
         WHERE ft.id = ? AND ft.test_type_code = 'SPT'`
      )
      .get(opts.id) as unknown as SptTestDbRow | undefined
    if (!row) throw new AppError('NOT_FOUND', 'SPT field investigation not found')
    assertReadProject(db, actor, row.project_id)
    return [row]
  }

  if (opts.projectId === undefined) {
    throw new AppError('VALIDATION', 'Either id or projectId must be supplied')
  }

  assertReadProject(db, actor, opts.projectId)
  const rows = db
    .prepare(
      `SELECT ft.id, ft.project_id, p.reference AS project_reference, p.name AS project_name,
              p.location AS project_location, c.name AS client_name, l.name AS location_name,
              b.reference AS borehole_reference, ft.test_reference, ft.test_date,
              u.full_name AS technician_name, ft.status, ft.notes,
              (SELECT fm.raw_json FROM field_test_measurements fm WHERE fm.field_test_id = ft.id ORDER BY fm.revision_no DESC LIMIT 1) AS raw_json,
              (SELECT fr.results_json FROM field_test_results fr WHERE fr.field_test_id = ft.id AND fr.is_current = 1 LIMIT 1) AS results_json
       FROM field_tests ft
       JOIN projects p ON p.id = ft.project_id
       JOIN clients c ON c.id = p.client_id
       JOIN locations l ON l.id = ft.location_id
       LEFT JOIN boreholes b ON b.id = ft.borehole_id
       LEFT JOIN users u ON u.id = ft.technician_id
       WHERE ft.project_id = ? AND ft.test_type_code = 'SPT'
       ORDER BY ft.id ASC`
    )
    .all(opts.projectId) as unknown as SptTestDbRow[]

  if (rows.length === 0) {
    throw new AppError('NOT_FOUND', 'No SPT field investigation records found for this project')
  }
  return rows
}

function resolveSptData(row: SptTestDbRow): {
  raw: SptRawInput
  res: SptResult
  rows: SptExcelRowResult[]
} {
  let raw: SptRawInput = {
    depthFromM: 1.5,
    seatingBlows: 3,
    seatingPenetrationMm: 150,
    increment1Blows: 5,
    increment1PenetrationMm: 150,
    increment2Blows: 6,
    increment2PenetrationMm: 150,
    groundwaterDepthM: null,
    soilDescription: '',
    hammerType: 'Automatic trip hammer',
    energyRatioPct: null,
    cbFactor: null,
    csFactor: null,
    crFactor: null
  }
  if (row.raw_json) {
    try {
      raw = JSON.parse(row.raw_json) as SptRawInput
    } catch {
      // keep fallback
    }
  }

  const { result } = computeSptWorkbook(raw)
  return {
    raw,
    res: result,
    rows: result.excelRows ?? []
  }
}

/**
 * Builds the official HLE/TF/FD/06 Standard Penetration Test & Bearing Capacity sheet.
 */
function buildSptMainSheet(
  primaryRow: SptTestDbRow,
  allRows: SptExcelRowResult[],
  rawInput: SptRawInput,
  labHeading: string
): XlsxSheet {
  const sheetRows: (XlsxCell | string | number | null | undefined)[][] = []

  // Document Control Header
  sheetRows.push([
    { value: labHeading, style: 1 },
    '', '', '', '', '', '', '', '', '', '', '', '',
    { value: 'Document No.', style: 2 },
    { value: SPT_DOC_META.docNo, style: 2 }
  ])
  sheetRows.push([
    { value: 'Section: Test Forms', style: 2 },
    '', '', '', '', '', '', '', '', '', '', '', '',
    { value: 'Issue No.:', style: 2 },
    { value: `${SPT_DOC_META.issueNo} | Rev. ${SPT_DOC_META.revNo}`, style: 2 }
  ])
  sheetRows.push([
    { value: `Effective Date: ${SPT_DOC_META.effectiveDate}`, style: 2 },
    '', '', '', '', '', '', '', '', '', '', '', '',
    { value: 'Revision Date:', style: 2 },
    { value: SPT_DOC_META.revisionDate, style: 2 }
  ])
  sheetRows.push([
    { value: 'STANDARD PENETRATION TEST - ASTM D1586', style: 3 }
  ])
  sheetRows.push([
    { value: `PROJECT: ${rawInput.projectTitle || primaryRow.project_name} (${primaryRow.project_reference})`, style: 2 },
    '', '', '', '', '', '', '', '', '', '', '', '', '',
    { value: `CLIENT: ${rawInput.clientName || primaryRow.client_name}`, style: 2 }
  ])
  sheetRows.push([
    { value: `LOCATION: ${rawInput.location || primaryRow.project_location || primaryRow.location_name}`, style: 2 },
    '', '', '', '', '', '', '', '', '', '', '', '', '',
    { value: `TESTING DATE: ${rawInput.testingDate || primaryRow.test_date || '—'}`, style: 2 }
  ])
  sheetRows.push([
    { value: `Analysis of Bearing Capacity from Standard Penetration Test at ${primaryRow.borehole_reference || rawInput.bhNo || 'Borehole'}`, style: 3 }
  ])

  // Table Columns Header 1 (Row 8)
  sheetRows.push([
    { value: 'BH No.', style: 4 },
    { value: 'SPT Depth (m)', style: 4 },
    '',
    { value: 'No. of seating and driving blows', style: 4 },
    { value: "Measured SPT 'N' Value, N", style: 4 },
    { value: 'Soil Consistency', style: 4 },
    { value: 'Overburden correction factor - Burt, 2007 (CN)', style: 4 },
    { value: 'Hammer factor (ƞ1)', style: 4 },
    { value: 'Rod length factor (ƞ2)', style: 4 },
    { value: 'Sampler factor (ƞ3)', style: 4 },
    { value: 'Borehole Diameter factor (ƞ4)', style: 4 },
    { value: 'Overall Correction Factor, CER=CN*ƞ1*ƞ2*ƞ3*ƞ4', style: 4 },
    { value: "Corrected SPT 'N' Value, N55", style: 4 },
    { value: 'Allowable Bearing Capacity, Qall (kPa) Foundation Width, B (m)', style: 4 },
    '', '', '', '', '', ''
  ])

  // Table Sub-Header (Row 9)
  sheetRows.push([
    { value: '', style: 4 },
    { value: 'From', style: 4 },
    { value: 'To', style: 4 },
    { value: '', style: 4 },
    { value: '', style: 4 },
    { value: '', style: 4 },
    { value: 'CN', style: 4 },
    { value: 'ƞ1', style: 4 },
    { value: 'ƞ2', style: 4 },
    { value: 'ƞ3', style: 4 },
    { value: 'ƞ4', style: 4 },
    { value: '', style: 4 },
    { value: '', style: 4 },
    { value: '1', style: 4 },
    { value: '2', style: 4 },
    { value: '3', style: 4 },
    { value: '4', style: 4 },
    { value: '5', style: 4 },
    { value: '6', style: 4 },
    { value: '7', style: 4 }
  ])

  const startDataRow = 10
  allRows.forEach((r, idx) => {
    const excelRow = startDataRow + idx
    // Live formulas:
    // CER = PRODUCT(G{r}:K{r})
    // N55 = E{r}*L{r}
    // Qall 1m = M{r}*26.6
    // Qall 2m = M{r}*21.98625
    // ...
    sheetRows.push([
      { value: r.bhNo, style: 5 },
      { value: r.depthFromM, style: 6 },
      { value: r.depthToM, style: 6 },
      { value: r.blowsText, style: 5 },
      { value: r.measuredN, style: 6 },
      { value: r.soilConsistency, style: 5 },
      { value: r.cn, style: 6 },
      { value: r.eta1, style: 6 },
      { value: r.eta2, style: 6 },
      { value: r.eta3, style: 6 },
      { value: r.eta4, style: 6 },
      { value: r.cer, formula: `PRODUCT(G${excelRow}:K${excelRow})`, style: 6 },
      { value: r.n55, formula: `E${excelRow}*L${excelRow}`, style: 6 },
      { value: r.qall[1] ?? 0, formula: `M${excelRow}*${SPT_WIDTH_COEFFICIENTS[1]}`, style: 6 },
      { value: r.qall[2] ?? 0, formula: `M${excelRow}*${SPT_WIDTH_COEFFICIENTS[2]}`, style: 6 },
      { value: r.qall[3] ?? 0, formula: `M${excelRow}*${SPT_WIDTH_COEFFICIENTS[3]}`, style: 6 },
      { value: r.qall[4] ?? 0, formula: `M${excelRow}*${SPT_WIDTH_COEFFICIENTS[4]}`, style: 6 },
      { value: r.qall[5] ?? 0, formula: `M${excelRow}*${SPT_WIDTH_COEFFICIENTS[5]}`, style: 6 },
      { value: r.qall[6] ?? 0, formula: `M${excelRow}*${SPT_WIDTH_COEFFICIENTS[6]}`, style: 6 },
      { value: r.qall[7] ?? 0, formula: `M${excelRow}*${SPT_WIDTH_COEFFICIENTS[7]}`, style: 6 }
    ])
  })

  const endDataRow = startDataRow + Math.max(0, allRows.length - 1)

  // Statistical summary rows
  if (allRows.length > 0) {
    sheetRows.push([
      { value: 'MINIMUM', style: 9 },
      '', '', '',
      { value: 0, formula: `MIN(E${startDataRow}:E${endDataRow})`, style: 9 },
      '', '', '', '', '', '', '',
      { value: 0, formula: `MIN(M${startDataRow}:M${endDataRow})`, style: 9 },
      { value: 0, formula: `MIN(N${startDataRow}:N${endDataRow})`, style: 9 },
      { value: 0, formula: `MIN(O${startDataRow}:O${endDataRow})`, style: 9 },
      { value: 0, formula: `MIN(P${startDataRow}:P${endDataRow})`, style: 9 },
      { value: 0, formula: `MIN(Q${startDataRow}:Q${endDataRow})`, style: 9 },
      { value: 0, formula: `MIN(R${startDataRow}:R${endDataRow})`, style: 9 },
      { value: 0, formula: `MIN(S${startDataRow}:S${endDataRow})`, style: 9 },
      { value: 0, formula: `MIN(T${startDataRow}:T${endDataRow})`, style: 9 }
    ])
    sheetRows.push([
      { value: 'MAXIMUM', style: 9 },
      '', '', '',
      { value: 0, formula: `MAX(E${startDataRow}:E${endDataRow})`, style: 9 },
      '', '', '', '', '', '', '',
      { value: 0, formula: `MAX(M${startDataRow}:M${endDataRow})`, style: 9 },
      { value: 0, formula: `MAX(N${startDataRow}:N${endDataRow})`, style: 9 },
      { value: 0, formula: `MAX(O${startDataRow}:O${endDataRow})`, style: 9 },
      { value: 0, formula: `MAX(P${startDataRow}:P${endDataRow})`, style: 9 },
      { value: 0, formula: `MAX(Q${startDataRow}:Q${endDataRow})`, style: 9 },
      { value: 0, formula: `MAX(R${startDataRow}:R${endDataRow})`, style: 9 },
      { value: 0, formula: `MAX(S${startDataRow}:S${endDataRow})`, style: 9 },
      { value: 0, formula: `MAX(T${startDataRow}:T${endDataRow})`, style: 9 }
    ])
    sheetRows.push([
      { value: 'AVERAGE', style: 9 },
      '', '', '',
      { value: 0, formula: `AVERAGE(E${startDataRow}:E${endDataRow})`, style: 9 },
      '', '', '', '', '', '', '',
      { value: 0, formula: `AVERAGE(M${startDataRow}:M${endDataRow})`, style: 9 },
      { value: 0, formula: `AVERAGE(N${startDataRow}:N${endDataRow})`, style: 9 },
      { value: 0, formula: `AVERAGE(O${startDataRow}:O${endDataRow})`, style: 9 },
      { value: 0, formula: `AVERAGE(P${startDataRow}:P${endDataRow})`, style: 9 },
      { value: 0, formula: `AVERAGE(Q${startDataRow}:Q${endDataRow})`, style: 9 },
      { value: 0, formula: `AVERAGE(R${startDataRow}:R${endDataRow})`, style: 9 },
      { value: 0, formula: `AVERAGE(S${startDataRow}:S${endDataRow})`, style: 9 },
      { value: 0, formula: `AVERAGE(T${startDataRow}:T${endDataRow})`, style: 9 }
    ])
  }

  // Sign-off footer
  sheetRows.push([])
  sheetRows.push([
    { value: 'Laboratory Technician', style: 2 },
    '', '', '', '', '', '', '', '', '', '', '',
    { value: 'Quality Manager', style: 2 }
  ])
  sheetRows.push([
    { value: rawInput.technicianName || primaryRow.technician_name || 'Danson Muhereza', style: 5 },
    '', '', '', '', '', '', '', '', '', '', '',
    { value: rawInput.qualityManagerName || 'Brendah Iribagiza. O', style: 5 }
  ])

  return {
    name: 'HLE_TF_FD_06_SPT',
    columns: [22, 10, 10, 14, 10, 15, 8, 8, 8, 8, 8, 12, 12, 11, 11, 11, 11, 11, 11, 11],
    freezeRow: 9,
    autoFilter: `A9:T${endDataRow}`,
    merges: [
      'A1:M1', 'A2:M2', 'A3:M3', 'A4:T4', 'A5:N5', 'O5:T5', 'A6:N6', 'O6:T6', 'A7:T7',
      'B8:C8', 'N8:T8', 'A8:A9', 'D8:D9', 'E8:E9', 'F8:F9', 'L8:L9', 'M8:M9'
    ],
    rows: sheetRows
  }
}

/**
 * Builds Sheet 2: Depth-Adjusted Kd & Qn Analysis (The detailed engineering table).
 */
function buildSptKdSheet(
  allRows: SptExcelRowResult[]
): XlsxSheet {
  const sheetRows: (XlsxCell | string | number | null | undefined)[][] = []

  sheetRows.push([
    { value: 'SPT Analysis For Allowable Bearing Capacity (Depth-Adjusted Kd & Qn)', style: 3 }
  ])
  sheetRows.push([
    { value: 'Width(m)', style: 4 },
    { value: '1', style: 4 }, '', '',
    { value: '2', style: 4 }, '', '',
    { value: '3', style: 4 }, '', '',
    { value: '4', style: 4 }, '', '',
    { value: '5', style: 4 }, '', '',
    { value: '6', style: 4 }, '', '',
    { value: '7', style: 4 }, '', '',
    { value: 'SPT N55', style: 4 },
    { value: 'Qall 1m', style: 4 },
    { value: '2m', style: 4 },
    { value: '3m', style: 4 },
    { value: '4m', style: 4 },
    { value: '5m', style: 4 },
    { value: '6m', style: 4 },
    { value: '7m', style: 4 }
  ])
  sheetRows.push([
    { value: 'Depth (m)', style: 4 },
    { value: 'kd', style: 4 }, { value: 'Actual Kd', style: 4 }, { value: 'Qn', style: 4 },
    { value: 'kd', style: 4 }, { value: 'Actual Kd', style: 4 }, { value: 'Qn', style: 4 },
    { value: 'kd', style: 4 }, { value: 'Actual Kd', style: 4 }, { value: 'Qn', style: 4 },
    { value: 'kd', style: 4 }, { value: 'Actual Kd', style: 4 }, { value: 'Qn', style: 4 },
    { value: 'kd', style: 4 }, { value: 'Actual Kd', style: 4 }, { value: 'Qn', style: 4 },
    { value: 'kd', style: 4 }, { value: 'Actual Kd', style: 4 }, { value: 'Qn', style: 4 },
    { value: 'kd', style: 4 }, { value: 'Actual Kd', style: 4 }, { value: 'Qn', style: 4 },
    { value: '', style: 4 },
    { value: '', style: 4 }, { value: '', style: 4 }, { value: '', style: 4 },
    { value: '', style: 4 }, { value: '', style: 4 }, { value: '', style: 4 }, { value: '', style: 4 }
  ])

  allRows.forEach((r) => {
    const rowVals: (XlsxCell | string | number | null | undefined)[] = [{ value: r.depthFromM, style: 6 }]

    for (const b of SPT_FOUNDATION_WIDTHS) {
      const kdItem = r.kdAnalysis[b]
      rowVals.push(
        { value: kdItem?.kd ?? 0, style: 6 },
        { value: kdItem?.actualKd ?? 0, style: 6 },
        { value: kdItem?.qn ?? 0, style: 6 }
      )
    }

    rowVals.push({ value: r.n55, style: 6 })
    for (const b of SPT_FOUNDATION_WIDTHS) {
      rowVals.push({ value: r.qall[b] ?? 0, style: 6 })
    }

    sheetRows.push(rowVals)
  })

  return {
    name: 'Kd_Qn_Depth_Analysis',
    columns: [10, 8, 10, 11, 8, 10, 11, 8, 10, 11, 8, 10, 11, 8, 10, 11, 8, 10, 11, 8, 10, 11, 10, 11, 11, 11, 11, 11, 11, 11],
    freezeRow: 3,
    rows: sheetRows
  }
}

export function generateSptXlsxBuffer(
  db: Db,
  actor: SessionUser,
  opts: { id?: number; projectId?: number }
): {
  filename: string
  buffer: Buffer
  mimeType: string
  sheetCount: number
} {
  const tests = loadSptTests(db, actor, opts)
  const primary = tests[0]
  const { raw, rows: primaryRows } = resolveSptData(primary)

  // Accumulate all test intervals across all selected tests/boreholes
  const allRows: SptExcelRowResult[] = []
  if (tests.length === 1) {
    allRows.push(...primaryRows)
  } else {
    tests.forEach((t) => {
      const { rows } = resolveSptData(t)
      allRows.push(...rows)
    })
  }

  const labHeading = getActiveLaboratoryProfile(db).name.toUpperCase()
  const sheets: XlsxSheet[] = [
    buildSptMainSheet(primary, allRows, raw, labHeading),
    buildSptKdSheet(allRows)
  ]

  const buffer = buildXlsxWorkbook(sheets)
  const safeRef = (primary.borehole_reference || primary.test_reference || `SPT_PRJ_${primary.project_reference}`).replace(/[^a-zA-Z0-9_-]/g, '_')
  const filename = `HLE_TF_FD_06_SPT_${safeRef}.xlsx`

  return {
    filename,
    buffer,
    mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    sheetCount: sheets.length
  }
}

export function exportSptXlsx(
  db: Db,
  actor: SessionUser,
  filePath: string,
  opts: { id?: number; projectId?: number }
): {
  path: string
  sheetCount: number
  byteLength: number
} {
  const generated = generateSptXlsxBuffer(db, actor, opts)
  writeFileSync(filePath, generated.buffer)

  audit(db, {
    userId: actor.id,
    username: actor.username,
    action: 'SPT_EXPORTED_XLSX',
    entityType: opts.id ? 'field_test' : 'project',
    entityId: opts.id ?? opts.projectId,
    newValue: { path: filePath, sheetCount: generated.sheetCount, byteLength: generated.buffer.length }
  })

  return {
    path: filePath,
    sheetCount: generated.sheetCount,
    byteLength: generated.buffer.length
  }
}
