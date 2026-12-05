import { writeFileSync } from 'node:fs'
import type { Db } from '../db/database'
import type {
  AggregatePassing0063RawInput,
  AggregatePassing0063Result
} from '@shared/aggregates'
import { AGG_FA_PASSING_0063_DOC_META } from '@shared/aggregates'
import { calculatePassing0063 } from '../engineering/lab/aggregates'
import type { SessionUser } from '@shared/types'
import { AppError } from './errors'
import { assertReadProject } from './access'
import { audit } from './audit'
import { getActiveLaboratoryProfile } from './laboratoryProfiles'
import { buildXlsxWorkbook, colLetter, type XlsxCell, type XlsxSheet } from './xlsxWriter'

export interface AggPassing0063DbRow {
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

function defaultPassing0063Input(row: AggPassing0063DbRow): AggregatePassing0063RawInput {
  return {
    projectName: row.project_name,
    clientName: row.client_name,
    sampleReference: row.sample_reference,
    testingDate: row.test_date ?? '',
    technicianName: row.technician_name ?? '',
    source: '',
    sampleDescription: '',
    specMaxPassingPct: null,
    observations: '',
    trials: [
      { trialId: '1', initialDryMassAG: 0, dryMassAfterWashingBG: 0 },
      { trialId: '2', initialDryMassAG: 0, dryMassAfterWashingBG: 0 }
    ]
  }
}

function loadAggPassing0063Tests(db: Db, actor: SessionUser, opts: { id?: number; projectId?: number }): AggPassing0063DbRow[] {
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
         WHERE lt.id = ? AND lt.test_type_code = 'FA_PASSING_0063'`
      )
      .get(opts.id) as unknown as AggPassing0063DbRow | undefined

    if (!row) throw new AppError('NOT_FOUND', 'Passing & Retained 0.063 mm Sieve test record not found')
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
       WHERE lt.project_id = ? AND lt.test_type_code = 'FA_PASSING_0063'
       ORDER BY lt.id ASC`
    )
    .all(opts.projectId) as unknown as AggPassing0063DbRow[]

  if (rows.length === 0) {
    throw new AppError('NOT_FOUND', 'No Passing & Retained 0.063 mm Sieve test records found for this project')
  }
  return rows
}

function resolvePassing0063Data(row: AggPassing0063DbRow): {
  raw: AggregatePassing0063RawInput
  res: AggregatePassing0063Result
} {
  let raw = defaultPassing0063Input(row)
  if (row.raw_json) {
    try {
      raw = JSON.parse(row.raw_json) as AggregatePassing0063RawInput
    } catch {
      /* keep fallback */
    }
  }

  let res: AggregatePassing0063Result
  if (row.results_json) {
    try {
      res = JSON.parse(row.results_json) as AggregatePassing0063Result
    } catch {
      res = calculatePassing0063(raw, '1.1.0').results
    }
  } else {
    res = calculatePassing0063(raw, '1.1.0').results
  }

  return { raw, res }
}

function getPassing0063SheetName(row: AggPassing0063DbRow, sheetIndex: number, totalCount: number): string {
  if (totalCount === 1) return 'Passing 0.063'
  const cleanRef = row.sample_reference.replace(/[\\/*?:[\]]/g, ' ').trim().slice(0, 14)
  return `${sheetIndex + 1}. Pass 0.063 ${cleanRef}`.slice(0, 31)
}

interface BuiltPassing0063Meta {
  sheetName: string
  avgPassingCellRef: string
  avgRetainedCellRef: string
}

export function buildPassing0063Sheet(
  row: AggPassing0063DbRow,
  raw: AggregatePassing0063RawInput,
  res: AggregatePassing0063Result,
  sheetIndex: number,
  totalCount: number,
  labHeading = 'LABORATORY'
): { sheet: XlsxSheet; meta: BuiltPassing0063Meta } {
  const sheetName = getPassing0063SheetName(row, sheetIndex, totalCount)
  const trials = raw.trials.length >= 2 ? raw.trials : [...raw.trials, { trialId: '2', initialDryMassAG: 0, dryMassAfterWashingBG: 0 }]
  const nTrials = trials.length
  const lastTrialCol = colLetter(1 + nTrials)
  const avgColIdx = 2 + nTrials
  const avgCol = colLetter(avgColIdx)

  const rows: (XlsxCell | string | number | null | undefined)[][] = []
  const merges: string[] = []

  // Rows 1-4: Controlled Banner (HEL/TF/3-D)
  rows.push([
    { value: labHeading, style: 1 },
    null,
    null,
    { value: `Document No: ${AGG_FA_PASSING_0063_DOC_META.formCode}`, style: 2 },
    { value: `Rev. No: ${AGG_FA_PASSING_0063_DOC_META.revNo}`, style: 2 }
  ])
  rows.push([
    { value: `SECTION: ${AGG_FA_PASSING_0063_DOC_META.section}`, style: 2 },
    { value: `Issue No: ${AGG_FA_PASSING_0063_DOC_META.issueNo}`, style: 2 },
    null,
    { value: `Effective Date: ${AGG_FA_PASSING_0063_DOC_META.effectiveDate}`, style: 2 },
    { value: `Revision Date: ${AGG_FA_PASSING_0063_DOC_META.revisionDate}`, style: 2 }
  ])
  rows.push([{ value: AGG_FA_PASSING_0063_DOC_META.title, style: 3 }])
  rows.push([{ value: `${AGG_FA_PASSING_0063_DOC_META.standard} (${AGG_FA_PASSING_0063_DOC_META.bsStandard})`, style: 2 }])

  merges.push('A1:C1', `A3:${avgCol}3`, `A4:${avgCol}4`)

  // Rows 5-9: Project & Specimen Metadata
  rows.push([
    { value: 'Project:', style: 2 },
    { value: raw.projectName || row.project_name, style: 5 },
    null,
    { value: 'Test Reference:', style: 2 },
    { value: row.test_reference, style: 5 }
  ])
  rows.push([
    { value: 'Client:', style: 2 },
    { value: raw.clientName || row.client_name, style: 5 },
    null,
    { value: 'Spec Limit (Max % Passing):', style: 2 },
    { value: raw.specMaxPassingPct != null ? raw.specMaxPassingPct : '—', style: 6 }
  ])
  rows.push([
    { value: 'Sample Reference:', style: 2 },
    { value: raw.sampleReference || row.sample_reference, style: 5 },
    null,
    { value: 'Sampling Date:', style: 2 },
    { value: raw.samplingDate || '—', style: 5 }
  ])
  rows.push([
    { value: 'Source:', style: 2 },
    { value: raw.source || '—', style: 5 },
    null,
    { value: 'Testing Date:', style: 2 },
    { value: raw.testingDate || (row.test_date ? row.test_date.slice(0, 10) : '—'), style: 5 }
  ])
  rows.push([
    { value: 'Sample Description:', style: 2 },
    { value: raw.sampleDescription || 'Fine Aggregate', style: 5 },
    null,
    { value: 'Technician:', style: 2 },
    { value: raw.technicianName || row.technician_name || '—', style: 5 }
  ])
  merges.push('B5:C5', 'B6:C6', 'B7:C7', 'B8:C8', 'B9:C9')

  rows.push([])

  // Row 11: Table Header
  const hdrRow: (XlsxCell | string | number | null | undefined)[] = [
    { value: 'Test No.', style: 4 },
    { value: 'Symbol / Units', style: 4 }
  ]
  trials.forEach((t, idx) => hdrRow.push({ value: t.trialId || String(idx + 1), style: 4 }))
  hdrRow.push({ value: 'Average', style: 4 })
  rows.push(hdrRow)

  const avgNums = (arr: (number | null)[], dp = 2): number | null => {
    const valid = arr.filter((x): x is number => x != null && Number.isFinite(x))
    return valid.length > 0 ? Number((valid.reduce((a, b) => a + b, 0) / valid.length).toFixed(dp)) : null
  }

  const computed = trials.map((t) => {
    const a = t.initialDryMassAG
    const b = t.dryMassAfterWashingBG
    const valid = a > 0 && b >= 0 && b <= a
    return {
      a: a > 0 ? a : null,
      b: a > 0 || b > 0 ? b : null,
      passing: valid ? Number((a - b).toFixed(2)) : null,
      pctPass: valid ? Number((((a - b) / a) * 100).toFixed(2)) : null,
      pctRet: valid ? Number(((b / a) * 100).toFixed(2)) : null
    }
  })

  // Row A
  const rowANum = rows.length + 1
  rows.push([
    { value: 'Initial dry weight before washing, A', style: 5 },
    { value: 'A (g)', style: 5 },
    ...computed.map((c) => ({ value: c.a, style: 6 as const })),
    { value: avgNums(computed.map((c) => c.a), 2), formula: `AVERAGE(C${rowANum}:${lastTrialCol}${rowANum})`, style: 6 }
  ])

  // Row B
  const rowBNum = rows.length + 1
  rows.push([
    { value: 'Dry weight after washing on BS sieve 0.063mm, B', style: 5 },
    { value: 'B (g)', style: 5 },
    ...computed.map((c) => ({ value: c.b, style: 6 as const })),
    { value: avgNums(computed.map((c) => c.b), 2), formula: `AVERAGE(C${rowBNum}:${lastTrialCol}${rowBNum})`, style: 6 }
  ])

  // Row A - B
  const rowDiffNum = rows.length + 1
  rows.push([
    { value: 'Weight passing BS test sieve 0.063mm, A - B', style: 5 },
    { value: 'A - B (g)', style: 5 },
    ...computed.map((c, idx) => {
      const col = colLetter(2 + idx)
      return {
        value: c.passing,
        formula: `IF(${col}${rowANum}>0,${col}${rowANum}-${col}${rowBNum},"")`,
        style: 6 as const
      }
    }),
    { value: avgNums(computed.map((c) => c.passing), 2), formula: `AVERAGE(C${rowDiffNum}:${lastTrialCol}${rowDiffNum})`, style: 6 }
  ])

  // Row % Passing 0.063mm
  const rowPassNum = rows.length + 1
  rows.push([
    { value: 'Percentage passing 0.063mm sieve (%)', style: 9 },
    { value: '((A - B) / A) * 100', style: 9 },
    ...computed.map((c, idx) => {
      const col = colLetter(2 + idx)
      return {
        value: c.pctPass,
        formula: `IF(${col}${rowANum}>0,(${col}${rowANum}-${col}${rowBNum})/${col}${rowANum}*100,"")`,
        style: 9 as const
      }
    }),
    {
      value: res.averagePctPassing0063 ?? avgNums(computed.map((c) => c.pctPass), 2),
      formula: `AVERAGE(C${rowPassNum}:${lastTrialCol}${rowPassNum})`,
      style: 9
    }
  ])

  // Row % Retained 0.063mm
  const rowRetNum = rows.length + 1
  rows.push([
    { value: 'Percentage retained on 0.063mm sieve (%)', style: 9 },
    { value: '(B / A) * 100', style: 9 },
    ...computed.map((c, idx) => {
      const col = colLetter(2 + idx)
      return {
        value: c.pctRet,
        formula: `IF(${col}${rowANum}>0,${col}${rowBNum}/${col}${rowANum}*100,"")`,
        style: 9 as const
      }
    }),
    {
      value: res.averagePctRetained0063 ?? avgNums(computed.map((c) => c.pctRet), 2),
      formula: `AVERAGE(C${rowRetNum}:${lastTrialCol}${rowRetNum})`,
      style: 9
    }
  ])

  if (raw.specMaxPassingPct != null) {
    rows.push([
      { value: `Specification Check (<= ${raw.specMaxPassingPct}% Passing 0.063 mm)`, style: 2 },
      { value: 'Status', style: 2 },
      {
        value: res.specPass === true ? 'PASS' : res.specPass === false ? 'EXCEEDS LIMIT' : '—',
        formula: `IF(${avgCol}${rowPassNum}<=E6,"PASS","EXCEEDS LIMIT")`,
        style: res.specPass === false ? 7 : 5
      }
    ])
  }

  rows.push([])
  rows.push([
    { value: 'Prepared by:', style: 2 },
    { value: raw.preparedBy || raw.technicianName || row.technician_name || '—', style: 5 },
    { value: 'Checked by:', style: 2 },
    { value: raw.checkedBy || '—', style: 5 },
    { value: 'Approved by:', style: 2 },
    { value: raw.approvedBy || AGG_FA_PASSING_0063_DOC_META.approvedBy, style: 5 }
  ])

  const cols = [46, 22]
  for (let i = 0; i < nTrials; i++) cols.push(16)
  cols.push(16)

  return {
    sheet: {
      name: sheetName,
      columns: cols,
      merges,
      rows
    },
    meta: {
      sheetName,
      avgPassingCellRef: `${avgCol}${rowPassNum}`,
      avgRetainedCellRef: `${avgCol}${rowRetNum}`
    }
  }
}

export function buildPassing0063SummarySheet(
  records: {
    row: AggPassing0063DbRow
    raw: AggregatePassing0063RawInput
    res: AggregatePassing0063Result
    meta: BuiltPassing0063Meta
  }[],
  labHeading = 'LABORATORY'
): XlsxSheet {
  const rows: (XlsxCell | string | number | null | undefined)[][] = []
  const first = records[0]

  rows.push([
    { value: labHeading, style: 1 },
    null,
    null,
    null,
    null,
    { value: `Form No: ${AGG_FA_PASSING_0063_DOC_META.formCode}`, style: 2 },
    { value: AGG_FA_PASSING_0063_DOC_META.standard, style: 2 }
  ])
  rows.push([{ value: 'TEST CERTIFICATE — SUMMARY OF PASSING & RETAINED 0.063mm SIEVE', style: 3 }])
  rows.push([
    { value: 'PROJECT:', style: 2 },
    { value: first?.raw.projectName || first?.row.project_name || '—', style: 5 },
    null,
    { value: 'CLIENT:', style: 2 },
    { value: first?.raw.clientName || first?.row.client_name || '—', style: 5 },
    null,
    null
  ])
  rows.push([])

  rows.push([
    { value: 'Sample Reference', style: 4 },
    { value: 'Material Description', style: 4 },
    { value: 'Source', style: 4 },
    { value: 'Fine Passing 0.063mm (%)', style: 4 },
    { value: 'Fine Retained on 0.063mm (%)', style: 4 },
    { value: 'Spec Max (%)', style: 4 },
    { value: 'Status', style: 4 }
  ])

  for (const rec of records) {
    const qSheet = `'${rec.meta.sheetName.replace(/'/g, "''")}'`
    const statusText =
      rec.res.specPass === true ? 'PASS' : rec.res.specPass === false ? 'EXCEEDS LIMIT' : 'RECORDED'

    rows.push([
      { value: rec.raw.sampleReference || rec.row.sample_reference, style: 5 },
      { value: rec.raw.sampleDescription || 'Fine Aggregate', style: 5 },
      { value: rec.raw.source || '—', style: 5 },
      {
        value: rec.res.averagePctPassing0063 ?? null,
        formula: `${qSheet}!${rec.meta.avgPassingCellRef}`,
        style: rec.res.specPass === false ? 7 : 6
      },
      {
        value: rec.res.averagePctRetained0063 ?? null,
        formula: `${qSheet}!${rec.meta.avgRetainedCellRef}`,
        style: 6
      },
      { value: rec.res.specMaxPassingPct ?? '—', style: 6 },
      { value: statusText, style: rec.res.specPass === false ? 7 : 5 }
    ])
  }

  rows.push([])
  rows.push([
    { value: 'Prepared By: Laboratory Engineer', style: 2 },
    null,
    null,
    null,
    { value: `Approved By: ${AGG_FA_PASSING_0063_DOC_META.approvedBy}`, style: 2 }
  ])

  return {
    name: 'SUMMARY',
    columns: [20, 26, 20, 22, 24, 15, 16],
    merges: ['A1:E1', 'A2:G2', 'B3:C3', 'E3:G3'],
    rows
  }
}

export function generateAggPassing0063XlsxBuffer(
  records: { row: AggPassing0063DbRow; raw: AggregatePassing0063RawInput; res: AggregatePassing0063Result }[],
  labHeading = 'LABORATORY'
): Buffer {
  const built = records.map((rec, idx) => {
    const { sheet, meta } = buildPassing0063Sheet(rec.row, rec.raw, rec.res, idx, records.length, labHeading)
    return { ...rec, sheet, meta }
  })
  const summarySheet = buildPassing0063SummarySheet(built, labHeading)
  return buildXlsxWorkbook([summarySheet, ...built.map((b) => b.sheet)])
}

export function exportAggPassing0063Xlsx(
  db: Db,
  actor: SessionUser,
  targetPath: string,
  opts: { id?: number; projectId?: number }
): { filePath: string; testsCount: number; sheetsCount: number } {
  const dbRows = loadAggPassing0063Tests(db, actor, opts)
  const records = dbRows.map((r) => {
    const { raw, res } = resolvePassing0063Data(r)
    return { row: r, raw, res }
  })

  const labHeading = getActiveLaboratoryProfile(db).name.toUpperCase()
  const buf = generateAggPassing0063XlsxBuffer(records, labHeading)
  writeFileSync(targetPath, buf)

  const sheetsCount = 1 + records.length

  audit(db, {
    userId: actor.id,
    username: actor.username,
    action: 'LAB_AGG_PASSING_0063_EXPORTED_XLSX',
    entityType: 'laboratory_tests',
    entityId: opts.id ?? opts.projectId ?? 0,
    projectId: dbRows[0]?.project_id,
    testId: opts.id,
    newValue: {
      targetPath,
      testsCount: records.length,
      sheetsCount,
      formCode: AGG_FA_PASSING_0063_DOC_META.formCode,
      standard: AGG_FA_PASSING_0063_DOC_META.standard
    }
  })

  return {
    filePath: targetPath,
    testsCount: records.length,
    sheetsCount
  }
}
