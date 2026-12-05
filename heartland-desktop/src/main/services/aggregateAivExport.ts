import { writeFileSync } from 'node:fs'
import type { Db } from '../db/database'
import type {
  AcvAivResult,
  AggregateAivRawInput,
  AggregateFractionLossTrialInput
} from '@shared/aggregates'
import { AGG_AIV_DOC_META } from '@shared/aggregates'
import { calculateAiv } from '../engineering/lab/aggregates'
import type { SessionUser } from '@shared/types'
import { AppError } from './errors'
import { assertReadProject } from './access'
import { audit } from './audit'
import { getActiveLaboratoryProfile } from './laboratoryProfiles'
import { buildXlsxWorkbook, colLetter, type XlsxCell, type XlsxSheet } from './xlsxWriter'

export interface AggAivDbRow {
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

function defaultAivTrials(): AggregateFractionLossTrialInput[] {
  return [
    {
      trialId: 'Run 1',
      aggregateFraction: '10–14 mm',
      testSieveMm: 2.36,
      initialMassG: 0,
      massAfterCrushingG: 0,
      retainedMassG: 0,
      passingMassG: 0,
      appliedLoadKn: null,
      blows: 15
    },
    {
      trialId: 'Run 2',
      aggregateFraction: '10–14 mm',
      testSieveMm: 2.36,
      initialMassG: 0,
      massAfterCrushingG: 0,
      retainedMassG: 0,
      passingMassG: 0,
      appliedLoadKn: null,
      blows: 15
    },
    {
      trialId: 'Run 3',
      aggregateFraction: '10–14 mm',
      testSieveMm: 2.36,
      initialMassG: 0,
      massAfterCrushingG: 0,
      retainedMassG: 0,
      passingMassG: 0,
      appliedLoadKn: null,
      blows: 15
    }
  ]
}

function loadAggAivTests(db: Db, actor: SessionUser, opts: { id?: number; projectId?: number }): AggAivDbRow[] {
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
         WHERE lt.id = ? AND lt.test_type_code = 'CA_AIV'`
      )
      .get(opts.id) as unknown as AggAivDbRow | undefined

    if (!row) throw new AppError('NOT_FOUND', 'Aggregate Impact Value (AIV) test record not found')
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
       WHERE lt.project_id = ? AND lt.test_type_code = 'CA_AIV'
       ORDER BY lt.id ASC`
    )
    .all(opts.projectId) as unknown as AggAivDbRow[]

  if (rows.length === 0) {
    throw new AppError('NOT_FOUND', 'No Aggregate Impact Value (AIV) test records found for this project')
  }
  return rows
}

function resolveAivData(row: AggAivDbRow): {
  raw: AggregateAivRawInput
  res: AcvAivResult
} {
  let raw: AggregateAivRawInput = {
    projectName: row.project_name,
    clientName: row.client_name,
    sampleReference: row.sample_reference,
    testingDate: row.test_date ?? '',
    technicianName: row.technician_name ?? '',
    sampleDescription: '',
    source: '',
    specifiedLimit: '',
    observations: '',
    trials: defaultAivTrials()
  }

  if (row.raw_json) {
    try {
      raw = JSON.parse(row.raw_json) as AggregateAivRawInput
    } catch {
      /* keep fallback */
    }
  }

  let res: AcvAivResult
  if (row.results_json) {
    try {
      res = JSON.parse(row.results_json) as AcvAivResult
    } catch {
      res = calculateAiv(raw, '1.1.0').results
    }
  } else {
    res = calculateAiv(raw, '1.1.0').results
  }

  return { raw, res }
}

export function buildAivSheet(
  row: AggAivDbRow,
  raw: AggregateAivRawInput,
  res: AcvAivResult,
  sheetIndex: number,
  labHeading = 'LABORATORY'
): XlsxSheet {
  const sheetName = `${sheetIndex + 1}. AIV ${row.sample_reference.replace(/[\\/*?:[\]]/g, '').slice(0, 18)}`
  const trials = raw.trials.length > 0 ? raw.trials : defaultAivTrials()
  const nTrials = trials.length
  const totalCols = Math.max(5, 2 + nTrials)
  const lastCol = colLetter(totalCols - 1)
  const lastTrialCol = colLetter(1 + nTrials)
  const commonSieve = trials[0]?.testSieveMm ?? 2.36

  const rows: (XlsxCell | string | number | null | undefined)[][] = []
  const merges: string[] = []

  // Rows 1-4: Controlled Document Banner (HEL/TF/2-G)
  rows.push([
    null,
    { value: labHeading, style: 1 },
    null,
    { value: 'Document No:', style: 2 },
    { value: AGG_AIV_DOC_META.formCode, style: 2 }
  ])
  rows.push([
    null,
    null,
    null,
    { value: 'Rev. No:', style: 2 },
    { value: Number(AGG_AIV_DOC_META.revNo), style: 2 }
  ])
  rows.push([
    { value: 'SECTION:', style: 2 },
    { value: AGG_AIV_DOC_META.section, style: 2 },
    null,
    { value: 'Effective Date:', style: 2 },
    { value: AGG_AIV_DOC_META.effectiveDate, style: 2 }
  ])
  rows.push([
    { value: 'Issue No:', style: 2 },
    { value: Number(AGG_AIV_DOC_META.issueNo), style: 2 },
    null,
    { value: 'Revision Date:', style: 2 },
    { value: AGG_AIV_DOC_META.revisionDate, style: 2 }
  ])
  merges.push('A1:A2', 'B1:C2')

  // Row 5-6: Form Title & Standard
  rows.push([{ value: 'A.I.V — AGGREGATE IMPACT VALUE', style: 3 }])
  merges.push(`A5:${lastCol}5`)

  rows.push([{ value: `(BS 812 PART 112:1990 / BS 812 PART 110:1990)`, style: 2 }])
  merges.push(`A6:${lastCol}6`)

  // Rows 7-10: Metadata
  rows.push([
    { value: 'PROJECT :', style: 2 },
    { value: raw.projectName || row.project_name, style: 5 },
    null,
    { value: 'Sampling Date:', style: 2 },
    { value: raw.samplingDate || '—', style: 5 }
  ])
  merges.push('B7:C7')

  rows.push([
    { value: 'Sample Reference:', style: 2 },
    { value: raw.sampleReference || row.sample_reference, style: 5 },
    null,
    { value: 'Testing Date:', style: 2 },
    { value: raw.testingDate || row.test_date || '—', style: 5 }
  ])
  merges.push('B8:C8')

  rows.push([
    { value: 'Source :', style: 2 },
    { value: raw.source || '—', style: 5 },
    null,
    { value: 'Sample Description:', style: 2 },
    { value: raw.sampleDescription || 'Coarse Aggregate (10–14 mm)', style: 5 }
  ])
  merges.push('B9:C9')

  rows.push([
    { value: 'Client:', style: 2 },
    { value: raw.clientName || row.client_name, style: 5 },
    null,
    { value: 'Technician :', style: 2 },
    { value: raw.technicianName || row.technician_name || '—', style: 5 }
  ])
  merges.push('B10:C10')

  rows.push([])

  // Row 12: Table Column Header
  const hdrRow: (XlsxCell | string | number | null | undefined)[] = [
    { value: 'Measurement / Parameter', style: 4 },
    null
  ]
  trials.forEach((t, idx) => {
    hdrRow.push({ value: t.trialId || `Run ${idx + 1}`, style: 4 })
  })
  const hdrRowNum = rows.length + 1
  rows.push(hdrRow)
  merges.push(`A${hdrRowNum}:B${hdrRowNum}`)

  // Compute trial metrics upfront so cached numeric values match formulas
  const trialMetrics = trials.map((t) => {
    const a = Number(t.initialMassG.toFixed(1))
    const b = Number((t.massAfterCrushingG ?? t.initialMassG).toFixed(1))
    const c = t.retainedMassG != null ? Number(t.retainedMassG.toFixed(1)) : null
    const d = Number(t.passingMassG.toFixed(1))
    const diff = c != null ? Number(Math.abs(c + d - b).toFixed(1)) : null
    const aivPct = b > 0 ? Number(((d / b) * 100).toFixed(1)) : null
    return { a, b, c, d, diff, aivPct }
  })

  // Row A
  const rowNumA = rows.length + 1
  const rowA: (XlsxCell | string | number | null | undefined)[] = [
    { value: '(A) Wt Before Test (Gm)', style: 5 },
    null
  ]
  trialMetrics.forEach((m) => rowA.push({ value: m.a, style: 6 }))
  rows.push(rowA)
  merges.push(`A${rowNumA}:B${rowNumA}`)

  // Row B
  const rowNumB = rows.length + 1
  const rowB: (XlsxCell | string | number | null | undefined)[] = [
    { value: '(B) Wt After Test (Gm)', style: 5 },
    null
  ]
  trialMetrics.forEach((m) => rowB.push({ value: m.b, style: 6 }))
  rows.push(rowB)
  merges.push(`A${rowNumB}:B${rowNumB}`)

  // Row C
  const rowNumC = rows.length + 1
  const rowC: (XlsxCell | string | number | null | undefined)[] = [
    { value: '(C) Wt Retained After Test (Gm)', style: 5 },
    null
  ]
  trialMetrics.forEach((m) => rowC.push({ value: m.c, style: 6 }))
  rows.push(rowC)
  merges.push(`A${rowNumC}:B${rowNumC}`)

  // Row D
  const rowNumD = rows.length + 1
  const rowD: (XlsxCell | string | number | null | undefined)[] = [
    { value: `(D) Wt Passing Sieve ${commonSieve} Mm`, style: 5 },
    null
  ]
  trialMetrics.forEach((m) => rowD.push({ value: m.d, style: 6 }))
  rows.push(rowD)
  merges.push(`A${rowNumD}:B${rowNumD}`)

  // Row Mass Check |(C + D) - B|
  const rowNumCheck = rows.length + 1
  const rowCheck: (XlsxCell | string | number | null | undefined)[] = [
    { value: 'Mass Balance Check |(C + D) - B| (Gm)', style: 5 },
    null
  ]
  trialMetrics.forEach((m, idx) => {
    const col = colLetter(2 + idx)
    const isOver = m.diff != null && m.diff > AGG_AIV_DOC_META.massBalanceLimitG
    rowCheck.push(
      m.c != null
        ? {
            value: m.diff,
            formula: `ABS((${col}${rowNumC}+${col}${rowNumD})-${col}${rowNumB})`,
            style: isOver ? 7 : 6
          }
        : { value: null, style: 6 }
    )
  })
  rows.push(rowCheck)
  merges.push(`A${rowNumCheck}:B${rowNumCheck}`)

  // Row AIV (%)
  const rowNumAiv = rows.length + 1
  const rowAiv: (XlsxCell | string | number | null | undefined)[] = [
    { value: 'A.I.V (%)  (D / B) * 100', style: 2 },
    null
  ]
  trialMetrics.forEach((m, idx) => {
    const col = colLetter(2 + idx)
    rowAiv.push({
      value: m.aivPct,
      formula: `IF(${col}${rowNumB}>0,(${col}${rowNumD}/${col}${rowNumB})*100,0)`,
      style: 6
    })
  })
  rows.push(rowAiv)
  merges.push(`A${rowNumAiv}:B${rowNumAiv}`)

  // Average Results %
  const rowNumAvg = rows.length + 1
  const validAivs = trialMetrics.map((m) => m.aivPct).filter((v): v is number => v != null)
  const avgVal =
    res.averagePct ?? (validAivs.length > 0 ? Number((validAivs.reduce((x, y) => x + y, 0) / validAivs.length).toFixed(1)) : null)

  const rowAvg: (XlsxCell | string | number | null | undefined)[] = [
    { value: 'Average Results %', style: 9 },
    null,
    {
      value: avgVal,
      formula: `AVERAGE(C${rowNumAiv}:${lastTrialCol}${rowNumAiv})`,
      style: 9
    }
  ]
  rows.push(rowAvg)
  merges.push(`A${rowNumAvg}:B${rowNumAvg}`, `C${rowNumAvg}:${lastTrialCol}${rowNumAvg}`)

  // NB Row (1 gm check)
  const nbRowNum = rows.length + 1
  rows.push([
    { value: 'NB', style: 8 },
    null,
    { value: 'If C + D differs from B by more than 1 gm, repeat the test.', style: 8 }
  ])
  merges.push(`A${nbRowNum}:B${nbRowNum}`, `C${nbRowNum}:${lastCol}${nbRowNum}`)

  // Specified Limits Row
  const specRowNum = rows.length + 1
  rows.push([
    { value: 'SPECIFIED LIMITS IN ACCORDANCE WITH TYPE OF MATERIAL:', style: 2 },
    null,
    { value: raw.specifiedLimit || '≤ 30% Wearing Surface / ≤ 45% Other Concrete', style: 5 }
  ])
  merges.push(`A${specRowNum}:B${specRowNum}`, `C${specRowNum}:${lastCol}${specRowNum}`)

  rows.push([])

  // Signatures Row
  rows.push([
    { value: `PREPARED BY: ${raw.preparedBy || raw.technicianName || row.technician_name || '—'}`, style: 5 },
    null,
    { value: `CHECKED BY: ${raw.checkedBy || '—'}`, style: 5 },
    null,
    { value: `APPROVED BY: ${raw.approvedBy || AGG_AIV_DOC_META.approvedBy}`, style: 5 }
  ])

  const cols = [24, 24]
  for (let i = 0; i < Math.max(3, nTrials); i++) cols.push(18)

  return {
    name: sheetName.slice(0, 31),
    columns: cols,
    merges,
    rows
  }
}

export function buildAivSummarySheet(
  records: { row: AggAivDbRow; raw: AggregateAivRawInput; res: AcvAivResult }[],
  labHeading = 'LABORATORY'
): XlsxSheet {
  const rows: (XlsxCell | string | number | null | undefined)[][] = []

  rows.push([
    { value: labHeading, style: 1 },
    null,
    null,
    null,
    { value: `FORM: ${AGG_AIV_DOC_META.formCode}`, style: 2 },
    { value: 'SUMMARY', style: 2 }
  ])
  rows.push([{ value: 'SUMMARY OF COARSE AGGREGATE IMPACT VALUE (A.I.V) RESULTS', style: 3 }])
  rows.push([])
  rows.push([
    { value: 'Test Ref', style: 4 },
    { value: 'Sample Reference', style: 4 },
    { value: 'Material Description', style: 4 },
    { value: 'Source / Quarry', style: 4 },
    { value: 'Average A.I.V (%)', style: 4 },
    { value: 'Spread (%)', style: 4 },
    { value: 'Specified Limit', style: 4 }
  ])

  for (const rec of records) {
    rows.push([
      { value: rec.row.test_reference, style: 5 },
      { value: rec.raw.sampleReference || rec.row.sample_reference, style: 5 },
      { value: rec.raw.sampleDescription || rec.row.sample_reference, style: 5 },
      { value: rec.raw.source || '—', style: 5 },
      { value: rec.res.averagePct, style: 6 },
      { value: rec.res.spreadPct, style: 6 },
      { value: rec.raw.specifiedLimit || '≤ 30% Wearing Surface', style: 5 }
    ])
  }

  return {
    name: 'GENERAL SUMMARY',
    columns: [16, 20, 26, 18, 18, 16, 28],
    merges: ['A1:D1', 'A2:G2'],
    rows
  }
}

export function generateAggAivXlsxBuffer(
  records: { row: AggAivDbRow; raw: AggregateAivRawInput; res: AcvAivResult }[],
  labHeading = 'LABORATORY'
): Buffer {
  const sheets: XlsxSheet[] = [buildAivSummarySheet(records, labHeading)]
  records.forEach((rec, idx) => {
    sheets.push(buildAivSheet(rec.row, rec.raw, rec.res, idx, labHeading))
  })
  return buildXlsxWorkbook(sheets)
}

export function exportAggAivXlsx(
  db: Db,
  actor: SessionUser,
  targetPath: string,
  opts: { id?: number; projectId?: number }
): { filePath: string; testsCount: number; sheetsCount: number } {
  const dbRows = loadAggAivTests(db, actor, opts)
  const records = dbRows.map((r) => {
    const { raw, res } = resolveAivData(r)
    return { row: r, raw, res }
  })
  const labHeading = getActiveLaboratoryProfile(db).name.toUpperCase()
  const buf = generateAggAivXlsxBuffer(records, labHeading)
  writeFileSync(targetPath, buf)

  const sheetsCount = 1 + records.length

  audit(db, {
    userId: actor.id,
    username: actor.username,
    action: 'LAB_AGG_AIV_EXPORTED_XLSX',
    entityType: 'laboratory_tests',
    entityId: opts.id ?? opts.projectId ?? 0,
    projectId: dbRows[0]?.project_id,
    testId: opts.id,
    newValue: {
      targetPath,
      testsCount: records.length,
      sheetsCount,
      formCode: AGG_AIV_DOC_META.formCode,
      standard: AGG_AIV_DOC_META.standard
    }
  })

  return {
    filePath: targetPath,
    testsCount: records.length,
    sheetsCount
  }
}
