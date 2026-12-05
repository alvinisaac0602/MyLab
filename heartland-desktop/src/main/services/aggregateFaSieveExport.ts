import { writeFileSync } from 'node:fs'
import type { Db } from '../db/database'
import type { AggregateSieveRawInput, AggregateSieveResult } from '@shared/aggregates'
import { AGG_FA_SIEVE_DOC_META, FA_HEL_TF_3A_SIEVES } from '@shared/aggregates'
import { calculateAggregateSieve } from '../engineering/lab/aggregates'
import type { SessionUser } from '@shared/types'
import { AppError } from './errors'
import { assertReadProject } from './access'
import { audit } from './audit'
import { getActiveLaboratoryProfile } from './laboratoryProfiles'
import { buildXlsxWorkbook, colLetter, type XlsxCell, type XlsxSheet } from './xlsxWriter'

export interface AggFaSieveDbRow {
  id: number
  project_id: number
  project_reference: string
  project_name: string
  client_name: string
  sample_reference: string
  test_reference: string
  test_type_code: string
  test_date: string | null
  technician_name: string | null
  status: string
  raw_json: string | null
  results_json: string | null
}

function defaultFaSieveInput(row: AggFaSieveDbRow): AggregateSieveRawInput {
  return {
    projectName: row.project_name,
    clientName: row.client_name,
    sampleReference: row.sample_reference,
    testingDate: row.test_date ?? '',
    technicianName: row.technician_name ?? '',
    sampleDescription: '',
    source: '',
    specTitle: '',
    totalDryMassG: 0,
    dryMassAfterWashingG: null,
    panMassG: 0,
    washingUsed: false,
    sieves: FA_HEL_TF_3A_SIEVES.map((sieveSizeMm) => ({
      sieveSizeMm,
      massRetainedG: 0,
      lowerLimitPct: null,
      upperLimitPct: null
    }))
  }
}

function loadAggFaSieveTests(db: Db, actor: SessionUser, opts: { id?: number; projectId?: number }): AggFaSieveDbRow[] {
  if (opts.id !== undefined) {
    const row = db
      .prepare(
        `SELECT lt.id, lt.project_id, p.reference AS project_reference, p.name AS project_name,
                c.name AS client_name, s.reference AS sample_reference, lt.test_reference,
                lt.test_type_code, lt.test_date, u.full_name AS technician_name,
                lt.status,
                (SELECT tm.raw_json FROM test_measurements tm WHERE tm.lab_test_id = lt.id ORDER BY tm.revision_no DESC LIMIT 1) AS raw_json,
                (SELECT tr.results_json FROM test_results tr WHERE tr.lab_test_id = lt.id AND tr.is_current = 1 LIMIT 1) AS results_json
         FROM laboratory_tests lt
         JOIN projects p ON p.id = lt.project_id
         JOIN clients c ON c.id = p.client_id
         JOIN samples s ON s.id = lt.sample_id
         LEFT JOIN users u ON u.id = lt.technician_id
         WHERE lt.id = ? AND lt.test_type_code = 'FA_SIEVE_ANALYSIS'`
      )
      .get(opts.id) as unknown as AggFaSieveDbRow | undefined

    if (!row) throw new AppError('NOT_FOUND', 'Fine aggregate sieve analysis test record not found')
    assertReadProject(db, actor, row.project_id)
    return [row]
  }

  if (opts.projectId === undefined) {
    throw new AppError('VALIDATION', 'Either id or projectId must be supplied')
  }

  assertReadProject(db, actor, opts.projectId)
  const rows = db
    .prepare(
      `SELECT lt.id, lt.project_id, p.reference AS project_reference, p.name AS project_name,
              c.name AS client_name, s.reference AS sample_reference, lt.test_reference,
              lt.test_type_code, lt.test_date, u.full_name AS technician_name,
              lt.status,
              (SELECT tm.raw_json FROM test_measurements tm WHERE tm.lab_test_id = lt.id ORDER BY tm.revision_no DESC LIMIT 1) AS raw_json,
              (SELECT tr.results_json FROM test_results tr WHERE tr.lab_test_id = lt.id AND tr.is_current = 1 LIMIT 1) AS results_json
       FROM laboratory_tests lt
       JOIN projects p ON p.id = lt.project_id
       JOIN clients c ON c.id = p.client_id
       JOIN samples s ON s.id = lt.sample_id
       LEFT JOIN users u ON u.id = lt.technician_id
       WHERE lt.project_id = ? AND lt.test_type_code = 'FA_SIEVE_ANALYSIS'
       ORDER BY lt.id ASC`
    )
    .all(opts.projectId) as unknown as AggFaSieveDbRow[]

  if (rows.length === 0) {
    throw new AppError('NOT_FOUND', 'No fine aggregate sieve analysis test records found for this project')
  }
  return rows
}

function resolveFaSieveData(row: AggFaSieveDbRow): {
  raw: AggregateSieveRawInput
  res: AggregateSieveResult
} {
  let raw = defaultFaSieveInput(row)
  if (row.raw_json) {
    try {
      raw = JSON.parse(row.raw_json) as AggregateSieveRawInput
    } catch {
      /* keep fallback */
    }
  }

  let res: AggregateSieveResult
  if (row.results_json) {
    try {
      res = JSON.parse(row.results_json) as AggregateSieveResult
    } catch {
      res = calculateAggregateSieve(raw, 'FINE', '1.1.0').results
    }
  } else {
    res = calculateAggregateSieve(raw, 'FINE', '1.1.0').results
  }

  return { raw, res }
}

function getDetailSheetName(row: AggFaSieveDbRow, sheetIndex: number, totalCount: number): string {
  if (totalCount === 1) return 'Grading F.A'
  const cleanRef = row.sample_reference.replace(/[\\/*?:[\]]/g, ' ').trim().slice(0, 14)
  return `${sheetIndex + 1}. Grading ${cleanRef}`.slice(0, 31)
}

interface BuiltDetailMeta {
  sheetName: string
  sievePctPassingCellByMm: Map<number, string>
  fmCellRef: string | null
  pct75CellRef: string | null
  washLossCellRef: string
}

export function buildFaSieveSheet(
  row: AggFaSieveDbRow,
  raw: AggregateSieveRawInput,
  res: AggregateSieveResult,
  sheetIndex: number,
  totalCount: number,
  labHeading = 'LABORATORY'
): { sheet: XlsxSheet; meta: BuiltDetailMeta } {
  const sheetName = getDetailSheetName(row, sheetIndex, totalCount)
  const rows: (XlsxCell | string | number | null | undefined)[][] = []
  const merges: string[] = []
  const lastCol = 'I'

  // Rows 1-4: Controlled Document Banner (HEL/TF/3-A)
  rows.push([
    null,
    { value: labHeading, style: 1 },
    null,
    null,
    null,
    null,
    { value: 'Document No:', style: 2 },
    { value: AGG_FA_SIEVE_DOC_META.formCode, style: 2 },
    null
  ])
  rows.push([
    null,
    null,
    null,
    null,
    null,
    null,
    { value: 'Rev. No:', style: 2 },
    { value: Number(AGG_FA_SIEVE_DOC_META.revNo), style: 2 },
    null
  ])
  rows.push([
    { value: 'SECTION:', style: 2 },
    { value: AGG_FA_SIEVE_DOC_META.section, style: 2 },
    null,
    null,
    null,
    null,
    { value: 'Effective Date:', style: 2 },
    { value: AGG_FA_SIEVE_DOC_META.effectiveDate, style: 2 },
    null
  ])
  rows.push([
    { value: 'Issue No:', style: 2 },
    { value: Number(AGG_FA_SIEVE_DOC_META.issueNo), style: 2 },
    null,
    null,
    null,
    null,
    { value: 'Revision Date:', style: 2 },
    { value: AGG_FA_SIEVE_DOC_META.revisionDate, style: 2 },
    null
  ])
  merges.push('A1:A2', 'B1:F2', 'H1:I1', 'H2:I2', 'B3:F3', 'H3:I3', 'B4:F4', 'H4:I4')

  // Rows 5-6: Title & Standard
  rows.push([{ value: AGG_FA_SIEVE_DOC_META.title, style: 3 }])
  merges.push(`A5:${lastCol}5`)

  rows.push([{ value: `${AGG_FA_SIEVE_DOC_META.standard}  (Spec: ${raw.specTitle || AGG_FA_SIEVE_DOC_META.specStandard})`, style: 2 }])
  merges.push(`A6:${lastCol}6`)

  // Rows 7-10: Project & Sample Metadata
  rows.push([
    { value: 'PROJECT :', style: 2 },
    { value: raw.projectName || row.project_name, style: 5 },
    null,
    null,
    null,
    { value: 'Test Ref:', style: 2 },
    { value: row.test_reference, style: 5 },
    null,
    null
  ])
  merges.push('B7:E7', 'G7:I7')

  rows.push([
    { value: 'Sample Reference:', style: 2 },
    { value: raw.sampleReference || row.sample_reference, style: 5 },
    null,
    null,
    null,
    { value: 'Sampling Date:', style: 2 },
    { value: raw.samplingDate || '—', style: 5 },
    null,
    null
  ])
  merges.push('B8:E8', 'G8:I8')

  rows.push([
    { value: 'Client:', style: 2 },
    { value: raw.clientName || row.client_name, style: 5 },
    null,
    null,
    null,
    { value: 'Testing Date:', style: 2 },
    { value: raw.testingDate || row.test_date || '—', style: 5 },
    null,
    null
  ])
  merges.push('B9:E9', 'G9:I9')

  rows.push([
    { value: 'Source :', style: 2 },
    { value: raw.source || '—', style: 5 },
    null,
    null,
    null,
    { value: 'Technician :', style: 2 },
    { value: raw.technicianName || row.technician_name || '—', style: 5 },
    null,
    null
  ])
  merges.push('B10:E10', 'G10:I10')

  // Row 11: M3 (Initial dry weight before washing) and M2 (Dry mass after washing)
  const washLossVal =
    raw.dryMassAfterWashingG != null ? Number((raw.totalDryMassG - raw.dryMassAfterWashingG).toFixed(2)) : 0
  rows.push([
    { value: 'Initial dry weight before washing, M3 (g)', style: 2 },
    null,
    { value: raw.totalDryMassG, style: 6 },
    null,
    { value: 'Dry mass after washing, M2 (g)', style: 2 },
    null,
    { value: raw.dryMassAfterWashingG ?? null, style: 6 },
    { value: 'Wash Loss (g)', style: 2 },
    {
      value: raw.dryMassAfterWashingG != null ? washLossVal : null,
      formula: 'IF(ISNUMBER(G11),C11-G11,0)',
      style: 6
    }
  ])
  merges.push('A11:B11', 'C11:D11', 'E11:F11')

  // Row 12: Description & Washing Flag
  rows.push([
    { value: 'Description :', style: 2 },
    { value: raw.sampleDescription || 'Fine Aggregate', style: 5 },
    null,
    null,
    null,
    { value: 'Washed Prior to Sieving:', style: 2 },
    { value: raw.washingUsed ? 'YES (BS EN 933-1)' : 'NO (Dry Sieving)', style: 5 },
    null,
    null
  ])
  merges.push('B12:E12', 'G12:I12')

  rows.push([])

  // Row 14: Sieve Table Headers
  rows.push([
    { value: 'Sieve Size (mm)', style: 4 },
    { value: 'Mass Retained (g)', style: 4 },
    { value: 'Cum. Mass Retained (g)', style: 4 },
    { value: '% Retained', style: 4 },
    { value: 'Cum. % Retained', style: 4 },
    { value: '% Passing', style: 4 },
    { value: 'Lower Limit (%)', style: 4 },
    { value: 'Upper Limit (%)', style: 4 },
    { value: 'Spec Check', style: 4 }
  ])

  const sievePctPassingCellByMm = new Map<number, string>()
  const sortedRows = [...res.rows].sort((a, b) => b.sieveSizeMm - a.sieveSizeMm)
  const firstSieveRow = rows.length + 1 // 15

  sortedRows.forEach((sr, idx) => {
    const rNum = rows.length + 1
    const cumFormula = idx === 0 ? `B${rNum}` : `C${rNum - 1}+B${rNum}`
    const passCellRef = `F${rNum}`
    sievePctPassingCellByMm.set(sr.sieveSizeMm, passCellRef)

    const specCheckVal = sr.withinSpec === true ? 'PASS' : sr.withinSpec === false ? 'FAIL' : '—'
    const specStyle = sr.withinSpec === false ? 7 : sr.withinSpec === true ? 2 : 5

    rows.push([
      { value: sr.sieveSizeMm, style: 6 },
      { value: sr.massRetainedG, style: 6 },
      { value: sr.cumMassRetainedG, formula: cumFormula, style: 6 },
      { value: sr.pctRetained, formula: `IF($C$11>0,B${rNum}/$C$11*100,0)`, style: 6 },
      { value: sr.cumPctRetained, formula: `IF($C$11>0,C${rNum}/$C$11*100,0)`, style: 6 },
      { value: sr.pctPassing, formula: `MAX(0,MIN(100,100-E${rNum}))`, style: 6 },
      { value: sr.lowerLimitPct ?? null, style: 6 },
      { value: sr.upperLimitPct ?? null, style: 6 },
      {
        value: specCheckVal,
        formula: `IF(AND(G${rNum}="",H${rNum}=""),"—",IF(AND(OR(G${rNum}="",F${rNum}>=G${rNum}),OR(H${rNum}="",F${rNum}<=H${rNum})),"PASS","FAIL"))`,
        style: specStyle
      }
    ])
  })

  const lastSieveRow = rows.length // firstSieveRow + sortedRows.length - 1
  const panRowNum = rows.length + 1
  const panPctRet = raw.totalDryMassG > 0 ? Number(((raw.panMassG / raw.totalDryMassG) * 100).toFixed(2)) : 0
  rows.push([
    { value: 'Pan', style: 2 },
    { value: raw.panMassG, style: 6 },
    {
      value: res.sumMassRecoveredG,
      formula: sortedRows.length > 0 ? `C${lastSieveRow}+B${panRowNum}` : `B${panRowNum}`,
      style: 6
    },
    { value: panPctRet, formula: `IF($C$11>0,B${panRowNum}/$C$11*100,0)`, style: 6 },
    {
      value: res.panCumPctRetained ?? 0,
      formula: `IF($C$11>0,(C${panRowNum}+I11)/$C$11*100,0)`,
      style: 6
    },
    { value: '—', style: 5 },
    { value: '—', style: 5 },
    { value: '—', style: 5 },
    { value: '—', style: 5 }
  ])

  const totalsRowNum = rows.length + 1
  rows.push([
    { value: 'Total Dry Mass Recovered (g)', style: 9 },
    { value: res.sumMassRecoveredG, formula: `SUM(B${firstSieveRow}:B${panRowNum})`, style: 9 },
    { value: 'Mass Balance Loss (%)', style: 9 },
    {
      value: res.massLossPct,
      formula: `IF(IF(ISNUMBER(G11),G11,C11)>0,ABS(IF(ISNUMBER(G11),G11,C11)-B${totalsRowNum})/IF(ISNUMBER(G11),G11,C11)*100,0)`,
      style: res.massLossPct > 1 ? 8 : 9
    },
    { value: 'Total % Retained', style: 9 },
    {
      value: res.totalPctRetained,
      formula: sortedRows.length > 0 ? `IF($C$11>0,SUM(B${firstSieveRow}:B${lastSieveRow})/$C$11*100,0)` : '0',
      style: 9
    },
    { value: 'Spec Status', style: 9 },
    {
      value: res.specCompliant === true ? 'COMPLIANT' : res.specCompliant === false ? 'OUT OF SPEC' : 'NOT SET',
      style: res.specCompliant === false ? 7 : 9
    },
    null
  ])
  merges.push(`H${totalsRowNum}:I${totalsRowNum}`)

  rows.push([])

  // Derived Gradation Indicators Row
  const fmSieves = [4.75, 2.36, 1.18, 0.6, 0.3, 0.15]
  const fmCellRefs: string[] = []
  sortedRows.forEach((sr, idx) => {
    if (fmSieves.some((m) => Math.abs(m - sr.sieveSizeMm) < 1e-6)) {
      fmCellRefs.push(`E${firstSieveRow + idx}`)
    }
  })
  const row75Idx = sortedRows.findIndex((sr) => Math.abs(sr.sieveSizeMm - 0.075) < 1e-6)
  const pct75SieveCell = row75Idx >= 0 ? `F${firstSieveRow + row75Idx}` : null

  const kpiRowNum = rows.length + 1
  rows.push([
    { value: 'Fineness Modulus (FM)', style: 2 },
    {
      value: res.finenessModulus ?? null,
      formula: fmCellRefs.length >= 4 ? `(${fmCellRefs.join('+')})/100` : undefined,
      style: 6
    },
    { value: '% Passing 0.075 mm', style: 2 },
    {
      value: res.pctPassing75Um ?? null,
      formula: pct75SieveCell ?? undefined,
      style: 6
    },
    { value: 'D10 / D30 / D60 (mm)', style: 2 },
    {
      value: `${res.d10Mm ?? '—'} / ${res.d30Mm ?? '—'} / ${res.d60Mm ?? '—'}`,
      style: 5
    },
    null,
    { value: 'Cu / Cc', style: 2 },
    { value: `${res.cu ?? '—'} / ${res.cc ?? '—'}`, style: 5 }
  ])
  merges.push(`F${kpiRowNum}:G${kpiRowNum}`)

  rows.push([])
  rows.push([
    { value: 'Prepared by:', style: 2 },
    { value: raw.preparedBy || raw.technicianName || row.technician_name || '—', style: 5 },
    null,
    { value: 'Checked by:', style: 2 },
    { value: raw.checkedBy || '—', style: 5 },
    null,
    { value: 'Approved by:', style: 2 },
    { value: raw.approvedBy || AGG_FA_SIEVE_DOC_META.approvedBy, style: 5 },
    null
  ])
  const sigRow = rows.length
  merges.push(`B${sigRow}:C${sigRow}`, `E${sigRow}:F${sigRow}`, `H${sigRow}:I${sigRow}`)

  return {
    sheet: {
      name: sheetName,
      columns: [18, 17, 21, 14, 17, 14, 15, 15, 14],
      merges,
      rows
    },
    meta: {
      sheetName,
      sievePctPassingCellByMm,
      fmCellRef: fmCellRefs.length >= 4 ? `B${kpiRowNum}` : null,
      pct75CellRef: pct75SieveCell ? `D${kpiRowNum}` : null,
      washLossCellRef: 'I11'
    }
  }
}

export function buildFaSieveSummarySheet(
  records: { row: AggFaSieveDbRow; raw: AggregateSieveRawInput; res: AggregateSieveResult; meta: BuiltDetailMeta }[],
  labHeading = 'LABORATORY'
): XlsxSheet {
  const rows: (XlsxCell | string | number | null | undefined)[][] = []
  const merges: string[] = []
  const sieveCols = [...FA_HEL_TF_3A_SIEVES] // 13 sieves: cols D..P (index 3..15)
  const totalCols = 3 + sieveCols.length + 4 // A..T (20 cols: 0..19)
  const lastCol = colLetter(totalCols - 1) // T

  const first = records[0]
  rows.push([
    { value: labHeading, style: 1 },
    null,
    null,
    null,
    null,
    null,
    null,
    null,
    null,
    null,
    null,
    null,
    null,
    null,
    null,
    null,
    { value: 'Form No:', style: 2 },
    { value: AGG_FA_SIEVE_DOC_META.formCode, style: 2 },
    null,
    null
  ])
  merges.push('A1:P1', 'R1:T1')

  rows.push([{ value: 'TEST CERTIFICATE — SUMMARY OF FINE AGGREGATE SIEVE TEST RESULTS', style: 3 }])
  merges.push(`A2:${lastCol}2`)

  rows.push([
    { value: 'CLIENTS:', style: 2 },
    null,
    { value: first?.raw.clientName || first?.row.client_name || '—', style: 5 },
    null,
    null,
    null,
    null,
    null,
    null,
    null,
    { value: 'TEST STANDARDS:', style: 2 },
    null,
    { value: `${AGG_FA_SIEVE_DOC_META.standard}; ${AGG_FA_SIEVE_DOC_META.specStandard}`, style: 5 }
  ])
  merges.push('A3:B3', 'C3:J3', 'K3:L3', `M3:${lastCol}3`)

  rows.push([
    { value: 'PROJECT:', style: 2 },
    null,
    { value: first?.raw.projectName || first?.row.project_name || '—', style: 5 },
    null,
    null,
    null,
    null,
    null,
    null,
    null,
    { value: 'Date:', style: 2 },
    null,
    { value: first?.raw.testingDate || first?.row.test_date || new Date().toISOString().slice(0, 10), style: 5 }
  ])
  merges.push('A4:B4', 'C4:J4', 'K4:L4', `M4:${lastCol}4`)

  rows.push([{ value: 'SUMMARY OF TEST RESULTS', style: 2 }])
  merges.push(`A5:${lastCol}5`)

  // Table Headers (Rows 6-7)
  const hdrTop: (XlsxCell | null)[] = [
    { value: 'Sample Name / Ref', style: 4 },
    { value: 'Material Description', style: 4 },
    { value: 'Source', style: 4 },
    { value: 'GRADATION (% Passing Sieve (mm))', style: 4 },
    ...Array.from({ length: sieveCols.length - 1 }, () => null),
    { value: 'Fineness Modulus', style: 4 },
    { value: '% Passing 0.075 mm', style: 4 },
    { value: 'Wash Loss (g)', style: 4 },
    { value: 'Spec Status', style: 4 }
  ]
  rows.push(hdrTop)

  const hdrSub: (XlsxCell | null)[] = [
    null,
    null,
    null,
    ...sieveCols.map((mm) => ({ value: mm, style: 4 as const })),
    null,
    null,
    null,
    null
  ]
  rows.push(hdrSub)

  merges.push('A6:A7', 'B6:B7', 'C6:C7', 'D6:P6', 'Q6:Q7', 'R6:R7', 'S6:S7', 'T6:T7')

  for (const rec of records) {
    const qSheet = `'${rec.meta.sheetName.replace(/'/g, "''")}'`
    const sieveCells: XlsxCell[] = sieveCols.map((mm) => {
      const matchedRow = rec.res.rows.find((r) => Math.abs(r.sieveSizeMm - mm) < 1e-6)
      const ref = Array.from(rec.meta.sievePctPassingCellByMm.entries()).find(
        ([k]) => Math.abs(k - mm) < 1e-6
      )?.[1]
      return {
        value: matchedRow ? matchedRow.pctPassing : null,
        formula: ref ? `${qSheet}!${ref}` : undefined,
        style: matchedRow?.withinSpec === false ? 7 : 6
      }
    })

    const specText =
      rec.res.specCompliant === true ? 'COMPLIANT' : rec.res.specCompliant === false ? 'OUT OF SPEC' : 'RECORDED'

    rows.push([
      { value: rec.raw.sampleReference || rec.row.sample_reference, style: 5 },
      { value: rec.raw.sampleDescription || 'Fine Aggregate', style: 5 },
      { value: rec.raw.source || '—', style: 5 },
      ...sieveCells,
      {
        value: rec.res.finenessModulus ?? null,
        formula: rec.meta.fmCellRef ? `${qSheet}!${rec.meta.fmCellRef}` : undefined,
        style: 6
      },
      {
        value: rec.res.pctPassing75Um ?? null,
        formula: rec.meta.pct75CellRef ? `${qSheet}!${rec.meta.pct75CellRef}` : undefined,
        style: 6
      },
      {
        value: rec.res.washLossG ?? 0,
        formula: `${qSheet}!${rec.meta.washLossCellRef}`,
        style: 6
      },
      {
        value: specText,
        style: rec.res.specCompliant === false ? 7 : 5
      }
    ])
  }

  rows.push([])
  rows.push([
    { value: 'Prepared By: Laboratory Engineer', style: 2 },
    null,
    null,
    null,
    null,
    null,
    null,
    null,
    null,
    null,
    { value: `Approved By: ${AGG_FA_SIEVE_DOC_META.approvedBy}`, style: 2 }
  ])
  const signRow = rows.length
  merges.push(`A${signRow}:D${signRow}`, `K${signRow}:O${signRow}`)

  rows.push([{ value: 'NOTES:', style: 2 }])
  rows.push([{ value: '1. DISCLAIMER - The results provided herein apply only to the samples that were tested.', style: 5 }])
  rows.push([
    { value: '2. This test report shall not be reproduced except in full, and with written approval of the laboratory.', style: 5 }
  ])
  rows.push([{ value: '3. The above test results apply to the samples delivered by the client.', style: 5 }])
  const nStart = rows.length - 2
  merges.push(`A${nStart}:P${nStart}`, `A${nStart + 1}:P${nStart + 1}`, `A${nStart + 2}:P${nStart + 2}`)

  return {
    name: 'SUMMARY',
    columns: [18, 22, 16, ...sieveCols.map(() => 9), 14, 15, 14, 15],
    merges,
    rows
  }
}

export function generateAggFaSieveXlsxBuffer(
  records: { row: AggFaSieveDbRow; raw: AggregateSieveRawInput; res: AggregateSieveResult }[],
  labHeading = 'LABORATORY'
): Buffer {
  const built = records.map((rec, idx) => {
    const { sheet, meta } = buildFaSieveSheet(rec.row, rec.raw, rec.res, idx, records.length, labHeading)
    return { ...rec, sheet, meta }
  })
  const summarySheet = buildFaSieveSummarySheet(built, labHeading)
  return buildXlsxWorkbook([summarySheet, ...built.map((b) => b.sheet)])
}

export function exportAggFaSieveXlsx(
  db: Db,
  actor: SessionUser,
  targetPath: string,
  opts: { id?: number; projectId?: number }
): { filePath: string; testsCount: number; sheetsCount: number } {
  const dbRows = loadAggFaSieveTests(db, actor, opts)
  const records = dbRows.map((r) => {
    const { raw, res } = resolveFaSieveData(r)
    return { row: r, raw, res }
  })

  const labHeading = getActiveLaboratoryProfile(db).name.toUpperCase()
  const buf = generateAggFaSieveXlsxBuffer(records, labHeading)
  writeFileSync(targetPath, buf)

  const sheetsCount = 1 + records.length

  audit(db, {
    userId: actor.id,
    username: actor.username,
    action: 'LAB_AGG_FA_SIEVE_EXPORTED_XLSX',
    entityType: 'laboratory_tests',
    entityId: opts.id ?? opts.projectId ?? 0,
    projectId: dbRows[0]?.project_id,
    testId: opts.id,
    newValue: {
      targetPath,
      testsCount: records.length,
      sheetsCount,
      formCode: AGG_FA_SIEVE_DOC_META.formCode,
      standard: AGG_FA_SIEVE_DOC_META.standard
    }
  })

  return {
    filePath: targetPath,
    testsCount: records.length,
    sheetsCount
  }
}
