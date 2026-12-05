import { writeFileSync } from 'node:fs'
import type { Db } from '../db/database'
import type {
  DcpBearingCapacityRow,
  DcpExcelRowResult,
  DcpProjectSummaryItem,
  DcpRawInput,
  DcpResult
} from '@shared/field'
import { DCP_DOC_META } from '@shared/field'
import { computeDcpWorkbook, hydrateDcpExcelRows } from '@shared/dcpMath'
import type { SessionUser } from '@shared/types'
import { AppError } from './errors'
import { assertReadProject } from './access'
import { audit } from './audit'
import { getActiveLaboratoryProfile } from './laboratoryProfiles'
import { buildXlsxWorkbook, type XlsxCell, type XlsxSheet, type XlsxStyleId } from './xlsxWriter'

interface DcpTestDbRow {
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
  status: DcpProjectSummaryItem['status']
  notes: string
  raw_json: string | null
  results_json: string | null
}

function loadDcpTests(db: Db, actor: SessionUser, opts: { id?: number; projectId?: number }): DcpTestDbRow[] {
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
         WHERE ft.id = ? AND ft.test_type_code = 'DCP'`
      )
      .get(opts.id) as unknown as DcpTestDbRow | undefined
    if (!row) throw new AppError('NOT_FOUND', 'DCP field investigation not found')
    assertReadProject(db, actor, row.project_id)
    return [row]
  }

  if (opts.projectId === undefined) {
    throw new AppError('VALIDATION', 'Specify a DCP field test id or projectId')
  }
  assertReadProject(db, actor, opts.projectId)
  return db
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
       WHERE ft.project_id = ? AND ft.test_type_code = 'DCP'
       ORDER BY ft.id`
    )
    .all(opts.projectId) as unknown as DcpTestDbRow[]
}

function resolveDcpInputAndResult(row: DcpTestDbRow): { input: DcpRawInput; result: DcpResult } | null {
  if (!row.raw_json) return null
  const input = JSON.parse(row.raw_json) as DcpRawInput
  if (row.results_json) {
    const parsed = JSON.parse(row.results_json) as DcpResult
    const pointsMatch =
      !input.points ||
      input.points.length === 0 ||
      (Array.isArray(parsed.points) && parsed.points.length === input.points.length)
    if (parsed.excelRows && parsed.bearingCapacity && pointsMatch) {
      return { input, result: parsed }
    }
  }
  const { result } = computeDcpWorkbook(input)
  return { input, result }
}

interface ExpandedDcpPointEntry {
  dbRow: DcpTestDbRow
  pointId: string
  input: DcpRawInput
  result: DcpResult
}

function expandDcpPoints(
  dbRow: DcpTestDbRow,
  input: DcpRawInput,
  result: DcpResult
): ExpandedDcpPointEntry[] {
  if (result.points && result.points.length > 0) {
    return result.points.map((ptRes, idx) => {
      const ptIn = input.points?.[idx]
      const testPoint = ptRes.testPoint?.trim() || ptIn?.testPoint?.trim() || dbRow.location_name || dbRow.test_reference
      const pointInput: DcpRawInput = {
        initialDepthMm: (ptRes.testStartDepthM ?? 0) * 1000,
        soilProfileNotes: ptRes.soilProfileNotes ?? ptIn?.soilProfileNotes ?? input.soilProfileNotes ?? '',
        includeEmpiricalCbrEstimate: result.includeEmpiricalCbrEstimate,
        readings: input.readings ?? [],
        entryMode: 'HEARTLAND_EXCEL',
        testPoint,
        weather: ptRes.weather ?? ptIn?.weather ?? input.weather,
        technicianName: ptRes.technicianName ?? ptIn?.technicianName ?? input.technicianName,
        analystName: input.analystName,
        qualityManagerName: input.qualityManagerName,
        zeroReadingMm: ptRes.zeroReadingMm,
        testStartDepthM: ptRes.testStartDepthM,
        rodExtensionOffsetMm: ptRes.rodExtensionOffsetMm,
        cbrCorrelation: ptRes.cbrCorrelation,
        bearingIntervalM: ptRes.bearingSummary.intervalM,
        bearingFactorOfSafety: ptRes.bearingSummary.factorOfSafety,
        excelRows: ptIn?.excelRows ?? [],
        bearingOverrides: ptIn?.bearingOverrides
      }
      const pointResult: DcpResult = {
        totalBlows: ptRes.totalBlows,
        initialDepthMm: ptRes.initialDepthMm,
        finalDepthMm: ptRes.finalDepthMm,
        totalPenetrationMm: ptRes.totalPenetrationMm,
        averageDpiMmPerBlow: ptRes.averageDpiMmPerBlow,
        includeEmpiricalCbrEstimate: result.includeEmpiricalCbrEstimate,
        correlationNote: result.correlationNote,
        intervals: ptRes.intervals,
        penetrationCurve: ptRes.penetrationCurve,
        dpiCurve: ptRes.dpiCurve,
        cbrCorrelation: ptRes.cbrCorrelation,
        zeroReadingMm: ptRes.zeroReadingMm,
        testStartDepthM: ptRes.testStartDepthM,
        rodExtensionOffsetMm: ptRes.rodExtensionOffsetMm,
        excelRows: ptRes.excelRows,
        cbrStepCurve: ptRes.cbrStepCurve,
        bearingCapacity: ptRes.bearingCapacity,
        bearingSummary: ptRes.bearingSummary
      }
      return {
        dbRow,
        pointId: ptRes.pointId || `pt_${idx + 1}`,
        input: pointInput,
        result: pointResult
      }
    })
  }

  return [{ dbRow, pointId: 'pt_1', input, result }]
}

export function getDcpProjectSummary(db: Db, actor: SessionUser, projectId: number): DcpProjectSummaryItem[] {
  const rows = loadDcpTests(db, actor, { projectId })
  const items: DcpProjectSummaryItem[] = []
  for (const row of rows) {
    const resolved = resolveDcpInputAndResult(row)
    if (!resolved) continue
    const expanded = expandDcpPoints(row, resolved.input, resolved.result)
    for (const { pointId, input, result } of expanded) {
      const testPoint = input.testPoint?.trim() || row.location_name || row.test_reference
      items.push({
        id: row.id,
        pointId,
        testReference: row.test_reference,
        testPoint,
        locationName: row.location_name,
        testDate: row.test_date,
        status: row.status,
        soilDescription: input.soilProfileNotes || '',
        zeroReadingMm: result.zeroReadingMm ?? input.zeroReadingMm ?? input.initialDepthMm ?? 0,
        testStartDepthM: result.testStartDepthM ?? input.testStartDepthM ?? 0,
        totalBlows: result.totalBlows,
        finalDepthMm: result.finalDepthMm,
        averageDpiMmPerBlow: result.averageDpiMmPerBlow,
        bearingCapacity: result.bearingCapacity ?? [],
        bearingSummary: result.bearingSummary ?? {
          intervalM: input.bearingIntervalM ?? 0.3,
          factorOfSafety: input.bearingFactorOfSafety ?? 3,
          minAllowableKpa: null,
          maxAllowableKpa: null
        }
      })
    }
  }
  return items
}

function allocateUniqueTabName(desired: string, used: Set<string>): string {
  const cleaned = desired.replace(/[\\/*?:[\]]/g, ' ').trim().slice(0, 31) || 'Sheet'
  let candidate = cleaned
  let n = 2
  while (used.has(candidate.toLowerCase())) {
    const suffix = ` ${n++}`
    candidate = cleaned.slice(0, 31 - suffix.length) + suffix
  }
  used.add(candidate.toLowerCase())
  return candidate
}

function quoteSheet(name: string): string {
  return `'${name.replace(/'/g, "''")}'`
}

function padCells(cells: (XlsxCell | string | number | null)[], totalCols: number, defaultStyle: XlsxStyleId = 5): XlsxCell[] {
  const out: XlsxCell[] = cells.map((c) =>
    c && typeof c === 'object' && ('value' in c || 'formula' in c)
      ? c
      : { value: c, style: defaultStyle }
  )
  while (out.length < totalCols) out.push({ value: '', style: defaultStyle })
  return out
}

function buildDcpPointSheets(
  dbRow: DcpTestDbRow,
  input: DcpRawInput,
  result: DcpResult,
  dcpTabName: string,
  bcTabName: string,
  labHeading: string
): { dcpSheet: XlsxSheet; bcSheet: XlsxSheet; bcFirstRow: number; bcRowCount: number } {
  const { zeroReadingMm, testStartDepthM, rodExtensionOffsetMm } = hydrateDcpExcelRows(input)
  const excelRows: DcpExcelRowResult[] = result.excelRows ?? []
  const dataRows = excelRows.filter((r) => r.rowIndex > 0)
  const bearingRows: DcpBearingCapacityRow[] = result.bearingCapacity ?? []
  const factorOfSafety = result.bearingSummary?.factorOfSafety ?? input.bearingFactorOfSafety ?? 3
  const intervalM = result.bearingSummary?.intervalM ?? input.bearingIntervalM ?? 0.3
  const correlation = result.cbrCorrelation ?? input.cbrCorrelation ?? 'HEARTLAND_TRL'
  const testPoint = input.testPoint?.trim() || dbRow.location_name || dbRow.test_reference
  const technician = input.technicianName?.trim() || dbRow.technician_name || ''
  const analyst = input.analystName?.trim() || technician || ''
  const qm = input.qualityManagerName?.trim() || ''

  // -------------------- 1. DCP Test Sheet (HEL/TF/FLD-DCP/03) --------------------
  const dcpCols = [11, 12, 15, 14, 17, 17, 17, 12, 10, 14, 16, 15]
  const dcpRows: XlsxCell[][] = []

  // Row 1: Banner
  dcpRows.push(
    padCells(
      [
        { value: labHeading, style: 1 },
        ...Array(7).fill({ value: '', style: 1 }),
        { value: `Document No.: ${DCP_DOC_META.docNo}`, style: 2 },
        { value: '', style: 2 },
        { value: `Rev. No: ${DCP_DOC_META.revNo}`, style: 2 },
        { value: `Issue No: ${DCP_DOC_META.issueNo}`, style: 2 }
      ],
      12
    )
  )
  // Row 2: Controlled doc metadata
  dcpRows.push(
    padCells(
      [
        { value: 'Section: TEST FORM', style: 2 },
        { value: '', style: 2 },
        { value: '', style: 2 },
        { value: `Ref: ${dbRow.test_reference}`, style: 2 },
        ...Array(4).fill({ value: '', style: 2 }),
        { value: `Effective Date: ${DCP_DOC_META.effectiveDate}`, style: 2 },
        { value: '', style: 2 },
        { value: `Revision Date: ${DCP_DOC_META.revisionDate}`, style: 2 },
        { value: '', style: 2 }
      ],
      12
    )
  )
  // Row 3: Form title
  dcpRows.push(
    padCells(
      [
        { value: DCP_DOC_META.title, style: 3 },
        ...Array(11).fill({ value: '', style: 3 })
      ],
      12
    )
  )
  // Rows 4-8: Project & test metadata
  dcpRows.push(
    padCells(
      [
        { value: 'Project Name:', style: 2 },
        { value: dbRow.project_name, style: 5 },
        ...Array(6).fill({ value: '', style: 5 }),
        { value: 'Technician:', style: 2 },
        { value: technician, style: 5 },
        { value: '', style: 5 },
        { value: '', style: 5 }
      ],
      12
    )
  )
  dcpRows.push(
    padCells(
      [
        { value: 'Location:', style: 2 },
        { value: `${dbRow.project_location || ''} (${dbRow.location_name})`.trim(), style: 5 },
        ...Array(6).fill({ value: '', style: 5 }),
        { value: 'Test Date:', style: 2 },
        { value: dbRow.test_date ?? '', style: 5 },
        { value: '', style: 5 },
        { value: '', style: 5 }
      ],
      12
    )
  )
  dcpRows.push(
    padCells(
      [
        { value: 'Client Name:', style: 2 },
        { value: dbRow.client_name, style: 5 },
        ...Array(6).fill({ value: '', style: 5 }),
        { value: 'Weather:', style: 2 },
        { value: input.weather ?? '', style: 5 },
        { value: '', style: 5 },
        { value: '', style: 5 }
      ],
      12
    )
  )
  dcpRows.push(
    padCells(
      [
        { value: 'Test Point:', style: 2 },
        { value: testPoint, style: 5 },
        ...Array(6).fill({ value: '', style: 5 }),
        { value: 'DCP Zero Reading (mm):', style: 2 },
        { value: zeroReadingMm, style: 6 },
        { value: 'Ext Offset (mm):', style: 2 },
        { value: rodExtensionOffsetMm, style: 6 }
      ],
      12
    )
  )
  dcpRows.push(
    padCells(
      [
        { value: 'Soil Description:', style: 2 },
        { value: input.soilProfileNotes || '', style: 5 },
        ...Array(6).fill({ value: '', style: 5 }),
        { value: 'Test Started at (m):', style: 2 },
        { value: testStartDepthM, style: 6 },
        { value: 'CBR Model:', style: 2 },
        { value: correlation === 'HEARTLAND_TRL' ? 'TRL / Road Note 8' : 'ASTM D6951', style: 5 }
      ],
      12
    )
  )
  // Row 9: Table Header
  dcpRows.push([
    { value: 'No of Blows', style: 4 },
    { value: 'Total Blows', style: 4 },
    { value: 'Scale Reading (mm)', style: 4 },
    { value: 'Reading (mm)', style: 4 },
    { value: 'Depth Corrected for Zero Reading (mm)', style: 4 },
    { value: 'Penetration Rate Incr. (mm/blow)', style: 4 },
    { value: 'Penetration Rate Cumul. (mm/blow)', style: 4 },
    { value: 'CBR (%)', style: 4 },
    { value: 'Rod Ext?', style: 4 },
    { value: 'BC Depth (m)', style: 4 },
    { value: 'BC DN (mm/blow)', style: 4 },
    { value: 'BC Source', style: 4 }
  ])

  // Row 10: Row 0 seating baseline
  const row0 = excelRows[0] ?? {
    blows: 0,
    totalBlows: 0,
    scaleReadingMm: zeroReadingMm,
    readingMm: zeroReadingMm,
    depthCorrectedMm: zeroReadingMm
  }
  dcpRows.push([
    { value: 0, style: 6 },
    { value: row0.totalBlows, formula: 'A10', style: 6 },
    { value: row0.scaleReadingMm, formula: 'J7', style: 6 },
    { value: row0.readingMm, formula: 'J7', style: 6 },
    { value: row0.depthCorrectedMm, formula: 'D10', style: 6 },
    { value: '', style: 5 },
    { value: '', style: 5 },
    { value: '', style: 5 },
    { value: 'BASE', style: 5 },
    { value: '', style: 5 },
    { value: '', style: 5 },
    { value: '', style: 5 }
  ])

  const maxTableLen = Math.max(dataRows.length, bearingRows.length)
  let activeExtAnchorRow: number | null = null

  for (let i = 0; i < maxTableLen; i++) {
    const sheetRow = 11 + i
    const dr = dataRows[i]
    const bc = bearingRows[i]

    let leftCells: XlsxCell[]
    if (dr) {
      if (dr.rodExtended) {
        activeExtAnchorRow = sheetRow - 1
      }
      const dFormula =
        activeExtAnchorRow !== null
          ? `C${sheetRow}+$D$${activeExtAnchorRow}-$L$7`
          : `C${sheetRow}+$J$8*1000`
      const cbrFormula =
        correlation === 'HEARTLAND_TRL'
          ? `10^(2.48-1.057*LOG10(F${sheetRow}))`
          : `MIN(100,10^(2.465-1.12*LOG10(F${sheetRow})))`
      const rateFormula = i === 0 ? `E${sheetRow}/A${sheetRow}` : `(E${sheetRow}-E${sheetRow - 1})/A${sheetRow}`

      leftCells = [
        { value: dr.blows, style: 6 },
        { value: dr.totalBlows, formula: `A${sheetRow}+B${sheetRow - 1}`, style: 6 },
        { value: dr.scaleReadingMm, style: 6 },
        { value: dr.readingMm, formula: dFormula, style: 6 },
        { value: dr.depthCorrectedMm, formula: `D${sheetRow}-$C$10`, style: 6 },
        {
          value: dr.incrementalRateMmPerBlow ?? '',
          formula: rateFormula,
          style: 6
        },
        {
          value: dr.cumulativeRateMmPerBlow ?? '',
          formula: `E${sheetRow}/B${sheetRow}`,
          style: 6
        },
        { value: dr.cbrPct ?? '', formula: cbrFormula, style: 6 },
        { value: dr.rodExtended ? 'EXT' : '', style: 5 }
      ]
    } else {
      leftCells = Array.from({ length: 9 }, () => ({ value: '', style: 5 as XlsxStyleId }))
    }

    let rightCells: XlsxCell[]
    if (bc) {
      const sourceSheetRow = bc.sourceRowIndex ? 10 + bc.sourceRowIndex : null
      rightCells = [
        { value: bc.depthM, style: 6 },
        sourceSheetRow && !bc.isManualOverride
          ? { value: bc.penetrationIndexMmPerBlow, formula: `F${sourceSheetRow}`, style: 6 }
          : { value: bc.penetrationIndexMmPerBlow, style: 6 },
        { value: bc.isManualOverride ? 'Manual override' : `Row ${bc.sourceRowIndex ?? '-'}`, style: 5 }
      ]
    } else {
      rightCells = [
        { value: '', style: 5 },
        { value: '', style: 5 },
        { value: '', style: 5 }
      ]
    }

    dcpRows.push([...leftCells, ...rightCells])
  }

  // Summary / Sign-off footer
  const lastDataRow = 10 + dataRows.length
  const totalRowNum = dcpRows.length + 1
  dcpRows.push(
    padCells(
      [
        { value: 'SUMMARY', style: 9 },
        {
          value: result.totalBlows,
          formula: dataRows.length > 0 ? `B${lastDataRow}` : undefined,
          style: 9
        },
        { value: 'Final Depth (mm):', style: 9 },
        { value: '', style: 9 },
        {
          value: result.finalDepthMm,
          formula: dataRows.length > 0 ? `E${lastDataRow}` : undefined,
          style: 9
        },
        {
          value: result.averageDpiMmPerBlow ?? '',
          formula: dataRows.length > 0 ? `(E${lastDataRow}-E10)/B${lastDataRow}` : undefined,
          style: 9
        },
        { value: 'Avg DPI above', style: 9 },
        ...Array(5).fill({ value: '', style: 9 })
      ],
      12
    )
  )
  const sigRowNum = totalRowNum + 1
  dcpRows.push(
    padCells(
      [
        { value: 'Laboratory Analyst:', style: 2 },
        { value: analyst, style: 5 },
        ...Array(6).fill({ value: '', style: 5 }),
        { value: 'Quality Manager:', style: 2 },
        { value: qm, style: 5 },
        { value: '', style: 5 },
        { value: '', style: 5 }
      ],
      12
    )
  )

  const dcpMerges = [
    'A1:H1',
    'I1:J1',
    'A2:C2',
    'D2:H2',
    'I2:J2',
    'K2:L2',
    'A3:L3',
    'B4:H4',
    'J4:L4',
    'B5:H5',
    'J5:L5',
    'B6:H6',
    'J6:L6',
    'B7:H7',
    'B8:H8',
    `B${sigRowNum}:H${sigRowNum}`,
    `J${sigRowNum}:L${sigRowNum}`
  ]

  const dcpSheet: XlsxSheet = {
    name: dcpTabName,
    columns: dcpCols,
    merges: dcpMerges,
    freezeRow: 9,
    rows: dcpRows
  }

  // -------------------- 2. Bearing Capacities Sheet --------------------
  const qDcp = quoteSheet(dcpTabName)
  const bcCols = [20, 11, 18, 15, 19, 17, 19, 19]
  const bcRows: XlsxCell[][] = []

  bcRows.push(
    padCells(
      [
        { value: labHeading, style: 1 },
        ...Array(5).fill({ value: '', style: 1 }),
        { value: `Document No.: ${DCP_DOC_META.bcDocNo}`, style: 2 },
        { value: DCP_DOC_META.docNo, style: 2 }
      ],
      8
    )
  )
  bcRows.push(
    padCells(
      [
        { value: 'Section: TEST FORM', style: 2 },
        { value: '', style: 2 },
        { value: `Issue No: ${DCP_DOC_META.issueNo} | Rev: ${DCP_DOC_META.revNo}`, style: 2 },
        ...Array(3).fill({ value: '', style: 2 }),
        { value: `Effective: ${DCP_DOC_META.effectiveDate}`, style: 2 },
        { value: `Revision: ${DCP_DOC_META.revisionDate}`, style: 2 }
      ],
      8
    )
  )
  bcRows.push(
    padCells(
      [
        { value: DCP_DOC_META.bcTitle, style: 3 },
        ...Array(7).fill({ value: '', style: 3 })
      ],
      8
    )
  )
  bcRows.push(
    padCells(
      [
        { value: 'Project Name:', style: 2 },
        { value: dbRow.project_name, formula: `${qDcp}!B4`, style: 5 },
        ...Array(4).fill({ value: '', style: 5 }),
        { value: 'Technician:', style: 2 },
        { value: technician, formula: `${qDcp}!J4`, style: 5 }
      ],
      8
    )
  )
  bcRows.push(
    padCells(
      [
        { value: 'Location:', style: 2 },
        { value: `${dbRow.project_location || ''} (${dbRow.location_name})`.trim(), formula: `${qDcp}!B5`, style: 5 },
        ...Array(4).fill({ value: '', style: 5 }),
        { value: 'Test Date:', style: 2 },
        { value: dbRow.test_date ?? '', formula: `${qDcp}!J5`, style: 5 }
      ],
      8
    )
  )
  bcRows.push(
    padCells(
      [
        { value: 'Client Name:', style: 2 },
        { value: dbRow.client_name, formula: `${qDcp}!B6`, style: 5 },
        ...Array(4).fill({ value: '', style: 5 }),
        { value: 'Interval (m):', style: 2 },
        { value: intervalM, style: 6 }
      ],
      8
    )
  )
  bcRows.push(
    padCells(
      [
        { value: 'Test Point:', style: 2 },
        { value: testPoint, formula: `${qDcp}!B7`, style: 5 },
        ...Array(4).fill({ value: '', style: 5 }),
        { value: 'Factor of Safety:', style: 2 },
        { value: factorOfSafety, style: 6 }
      ],
      8
    )
  )
  bcRows.push(
    padCells(
      [
        { value: 'Soil Description:', style: 2 },
        { value: input.soilProfileNotes || '', formula: `${qDcp}!B8`, style: 5 },
        ...Array(6).fill({ value: '', style: 5 })
      ],
      8
    )
  )
  // Row 9: Table Header
  bcRows.push([
    { value: 'Location', style: 4 },
    { value: 'Depth (m)', style: 4 },
    { value: 'Penetration Index Value (mm/blow)', style: 4 },
    { value: 'Approximate N-value', style: 4 },
    { value: 'Unconfined Compressive Strength qu (kPa)', style: 4 },
    { value: 'Undrained Cohesion Cu (kPa)', style: 4 },
    { value: 'Ultimate Bearing Capacity (kPa)', style: 4 },
    { value: 'Allowable Bearing Capacity (kPa)', style: 4 }
  ])

  const bcFirstRow = 10
  bearingRows.forEach((bc, idx) => {
    const r = bcFirstRow + idx
    const dcpSampleRow = 11 + idx
    bcRows.push([
      idx === 0 ? { value: testPoint, formula: `${qDcp}!$B$7`, style: 5 } : { value: '', style: 5 },
      { value: bc.depthM, formula: `${qDcp}!J${dcpSampleRow}`, style: 6 },
      { value: bc.penetrationIndexMmPerBlow, formula: `${qDcp}!K${dcpSampleRow}`, style: 6 },
      { value: bc.approxNValue, formula: `E${r}/13.1`, style: 6 },
      { value: bc.ucsQuKpa, formula: `F${r}*2`, style: 6 },
      { value: bc.undrainedCohesionCuKpa, formula: `G${r}/5.14`, style: 6 },
      { value: bc.ultimateBearingKpa, formula: `H${r}*$H$7`, style: 6 },
      { value: bc.allowableBearingKpa, formula: `10^(3.21-(0.809*LOG10(C${r})))`, style: 6 }
    ])
  })

  const bcLastRow = bcFirstRow + bearingRows.length - 1
  if (bearingRows.length > 0) {
    bcRows.push([
      { value: 'RANGE SUMMARY', style: 9 },
      { value: `Min / Max Allowable (kPa)`, style: 9 },
      { value: '', style: 9 },
      { value: '', style: 9 },
      { value: '', style: 9 },
      { value: 'Min:', style: 9 },
      {
        value: result.bearingSummary?.minAllowableKpa ?? '',
        formula: `MIN(H${bcFirstRow}:H${bcLastRow})`,
        style: 9
      },
      {
        value: result.bearingSummary?.maxAllowableKpa ?? '',
        formula: `MAX(H${bcFirstRow}:H${bcLastRow})`,
        style: 9
      }
    ])
  }

  const notesStart = bcRows.length + 1
  const notes = [
    'For cohesive soils, qu = 13.1 x Design N-value is used for unconfined compressive strength qu, cohesion Cu = qu/2 and Ultimate bearing capacity = 5.14 x Cu.',
    'Allowable bearing capacity is evaluated using a factor of safety (FS) = 3 (configurable in H7).',
    'Estimates of Allowable Bearing capacity with settlement limited to approximately 25 mm for cohesionless soils (Published by Terzaghi and Peck, 1967).',
    'Estimates of presumed allowable bearing capacity values are for scheme design, not detailed design.'
  ]
  for (const n of notes) {
    bcRows.push(padCells([{ value: n, style: 5 }, ...Array(7).fill({ value: '', style: 5 })], 8))
  }
  const bcSigRow = bcRows.length + 1
  bcRows.push(
    padCells(
      [
        { value: 'Laboratory Analyst:', style: 2 },
        { value: analyst, style: 5 },
        ...Array(3).fill({ value: '', style: 5 }),
        { value: 'Quality Manager:', style: 2 },
        { value: qm, style: 5 },
        { value: '', style: 5 }
      ],
      8
    )
  )

  const bcMerges = [
    'A1:F1',
    'A2:B2',
    'C2:F2',
    'A3:H3',
    'B4:F4',
    'B5:F5',
    'B6:F6',
    'B7:F7',
    'B8:H8',
    ...notes.map((_, i) => `A${notesStart + i}:H${notesStart + i}`),
    `B${bcSigRow}:E${bcSigRow}`,
    `G${bcSigRow}:H${bcSigRow}`
  ]

  const bcSheet: XlsxSheet = {
    name: bcTabName,
    columns: bcCols,
    merges: bcMerges,
    freezeRow: 9,
    rows: bcRows
  }

  return { dcpSheet, bcSheet, bcFirstRow, bcRowCount: bearingRows.length }
}

function buildPlotSummarySheet(
  firstDb: DcpTestDbRow,
  entries: {
    dbRow: DcpTestDbRow
    input: DcpRawInput
    result: DcpResult
    bcTabName: string
    bcFirstRow: number
    bcRowCount: number
  }[],
  labHeading: string
): XlsxSheet {
  const cols = [20, 11, 18, 15, 18, 16, 18, 18, 15, 15]
  const rows: XlsxCell[][] = []

  rows.push(
    padCells(
      [
        { value: labHeading, style: 1 },
        ...Array(7).fill({ value: '', style: 1 }),
        { value: `Document No.: ${DCP_DOC_META.plotDocNo}`, style: 2 },
        { value: `Issue: 1`, style: 2 }
      ],
      10
    )
  )
  rows.push(
    padCells(
      [
        { value: 'Section: Test Forms', style: 2 },
        { value: '', style: 2 },
        { value: `Effective Date: ${DCP_DOC_META.effectiveDate}`, style: 2 },
        ...Array(5).fill({ value: '', style: 2 }),
        { value: `Revision Date: ${DCP_DOC_META.revisionDate}`, style: 2 },
        { value: '', style: 2 }
      ],
      10
    )
  )
  rows.push(
    padCells(
      [
        { value: `${DCP_DOC_META.bcTitle} — PROJECT SUMMARY`, style: 3 },
        ...Array(9).fill({ value: '', style: 3 })
      ],
      10
    )
  )
  rows.push(
    padCells(
      [
        { value: 'Project Name:', style: 2 },
        { value: firstDb.project_name, style: 5 },
        ...Array(5).fill({ value: '', style: 5 }),
        { value: 'Points:', style: 2 },
        { value: entries.length, style: 6 },
        { value: '', style: 5 }
      ],
      10
    )
  )
  rows.push(
    padCells(
      [
        { value: 'Location / Client:', style: 2 },
        { value: `${firstDb.project_location || ''} — ${firstDb.client_name}`.trim(), style: 5 },
        ...Array(8).fill({ value: '', style: 5 })
      ],
      10
    )
  )
  rows.push([
    { value: 'Location / Point', style: 4 },
    { value: 'Depth (m)', style: 4 },
    { value: 'Penetration Index (mm/blow)', style: 4 },
    { value: 'Approx. N-value', style: 4 },
    { value: 'UCS qu (kPa)', style: 4 },
    { value: 'Undrained Cohesion Cu (kPa)', style: 4 },
    { value: 'Ultimate BC (kPa)', style: 4 },
    { value: 'Allowable BC (kPa)', style: 4 },
    { value: 'Point MAX (kPa)', style: 4 },
    { value: 'Point MIN (kPa)', style: 4 }
  ])

  const dataStart = 7
  for (const item of entries) {
    const qBc = quoteSheet(item.bcTabName)
    const testPoint = item.input.testPoint?.trim() || item.dbRow.location_name || item.dbRow.test_reference
    const bRows = item.result.bearingCapacity ?? []
    const groupStart = rows.length + 1
    const groupEnd = groupStart + bRows.length - 1

    bRows.forEach((bc, idx) => {
      const srcR = item.bcFirstRow + idx
      rows.push([
        idx === 0 ? { value: testPoint, style: 2 } : { value: '', style: 5 },
        { value: bc.depthM, formula: `${qBc}!B${srcR}`, style: 6 },
        { value: bc.penetrationIndexMmPerBlow, formula: `${qBc}!C${srcR}`, style: 6 },
        { value: bc.approxNValue, formula: `${qBc}!D${srcR}`, style: 6 },
        { value: bc.ucsQuKpa, formula: `${qBc}!E${srcR}`, style: 6 },
        { value: bc.undrainedCohesionCuKpa, formula: `${qBc}!F${srcR}`, style: 6 },
        { value: bc.ultimateBearingKpa, formula: `${qBc}!G${srcR}`, style: 6 },
        { value: bc.allowableBearingKpa, formula: `${qBc}!H${srcR}`, style: 6 },
        idx === 0
          ? {
              value: item.result.bearingSummary?.maxAllowableKpa ?? '',
              formula: `MAX(H${groupStart}:H${groupEnd})`,
              style: 9
            }
          : { value: '', style: 5 },
        idx === 0
          ? {
              value: item.result.bearingSummary?.minAllowableKpa ?? '',
              formula: `MIN(H${groupStart}:H${groupEnd})`,
              style: 9
            }
          : { value: '', style: 5 }
      ])
    })
  }

  const dataEnd = rows.length
  if (dataEnd >= dataStart) {
    const allAllowables = entries.flatMap((e) => (e.result.bearingCapacity ?? []).map((b) => b.allowableBearingKpa))
    const overallMin = allAllowables.length ? Math.min(...allAllowables) : ''
    const overallMax = allAllowables.length ? Math.max(...allAllowables) : ''
    rows.push([
      { value: 'OVERALL PROJECT', style: 9 },
      ...Array(7).fill({ value: '', style: 9 }),
      { value: overallMax, formula: `MAX(H${dataStart}:H${dataEnd})`, style: 9 },
      { value: overallMin, formula: `MIN(H${dataStart}:H${dataEnd})`, style: 9 }
    ])
  }

  return {
    name: 'Plot',
    columns: cols,
    merges: ['A1:H1', 'A2:B2', 'C2:H2', 'I2:J2', 'A3:J3', 'B4:G4', 'I4:J4', 'B5:J5'],
    freezeRow: 6,
    rows
  }
}

export function generateDcpXlsxBuffer(
  db: Db,
  actor: SessionUser,
  opts: { id?: number; projectId?: number }
): { buffer: Buffer; sheetCount: number; rowCount: number } {
  const labHeading = getActiveLaboratoryProfile(db).name.toUpperCase()
  const dbRows = loadDcpTests(db, actor, opts)
  const usedNames = new Set<string>()
  const sheets: XlsxSheet[] = []
  const plotEntries: {
    dbRow: DcpTestDbRow
    input: DcpRawInput
    result: DcpResult
    bcTabName: string
    bcFirstRow: number
    bcRowCount: number
  }[] = []

  let totalDataRows = 0
  for (const row of dbRows) {
    const resolved = resolveDcpInputAndResult(row)
    if (!resolved) continue
    const expanded = expandDcpPoints(row, resolved.input, resolved.result)
    for (const { input, result } of expanded) {
      const baseLabel = (input.testPoint?.trim() || row.location_name || row.test_reference).slice(0, 26)
      const dcpTabName = allocateUniqueTabName(baseLabel, usedNames)
      const bcTabName = allocateUniqueTabName(`BC_${baseLabel}`, usedNames)

      const built = buildDcpPointSheets(row, input, result, dcpTabName, bcTabName, labHeading)
      sheets.push(built.dcpSheet, built.bcSheet)
      totalDataRows += Math.max(0, (result.excelRows?.length ?? 1) - 1)
      plotEntries.push({
        dbRow: row,
        input,
        result,
        bcTabName,
        bcFirstRow: built.bcFirstRow,
        bcRowCount: built.bcRowCount
      })
    }
  }

  if (sheets.length === 0) {
    throw new AppError('VALIDATION', 'No saved DCP measurements found to export')
  }

  // Reserve 'Plot' tab name (already avoided collisions since entries were allocated in order)
  const plotSheet = buildPlotSummarySheet(dbRows[0], plotEntries, labHeading)
  plotSheet.name = allocateUniqueTabName('Plot', usedNames)
  sheets.push(plotSheet)

  return {
    buffer: buildXlsxWorkbook(sheets),
    sheetCount: sheets.length,
    rowCount: totalDataRows
  }
}

export function exportDcpXlsx(
  db: Db,
  actor: SessionUser,
  filePath: string,
  opts: { id?: number; projectId?: number }
): { path: string; sheetCount: number; rowCount: number } {
  const { buffer, sheetCount, rowCount } = generateDcpXlsxBuffer(db, actor, opts)
  writeFileSync(filePath, buffer)
  audit(db, {
    userId: actor.id,
    username: actor.username,
    action: 'DCP_EXPORTED_XLSX',
    entityType: opts.id ? 'field_test' : 'project',
    entityId: opts.id ?? opts.projectId,
    newValue: { path: filePath, sheetCount, rowCount }
  })
  return { path: filePath, sheetCount, rowCount }
}
