import { writeFileSync } from 'node:fs'
import type { Db } from '../db/database'
import type {
  AggregateTfvRawInput,
  AggregateTfvResult,
  TfvTrialInput
} from '@shared/aggregates'
import { AGG_TFV_DOC_META } from '@shared/aggregates'
import { calculateTfv } from '../engineering/lab/aggregates'
import type { SessionUser } from '@shared/types'
import { AppError } from './errors'
import { assertReadProject } from './access'
import { audit } from './audit'
import { getActiveLaboratoryProfile } from './laboratoryProfiles'
import { buildXlsxWorkbook, colLetter, type XlsxCell, type XlsxSheet } from './xlsxWriter'

export interface AggTfvDbRow {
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

function defaultDryTrials(): TfvTrialInput[] {
  return [
    { trialId: '1', crushingForceKn: 0, massAfterCrushingM1G: 0, massRetainedM3G: null, massPassingM2G: 0 },
    { trialId: '2', crushingForceKn: 0, massAfterCrushingM1G: 0, massRetainedM3G: null, massPassingM2G: 0 },
    { trialId: '3', crushingForceKn: 0, massAfterCrushingM1G: 0, massRetainedM3G: null, massPassingM2G: 0 }
  ]
}

function defaultSoakedTrials(): TfvTrialInput[] {
  return [
    { trialId: '1', crushingForceKn: 0, massAfterCrushingM1G: 0, massRetainedM3G: null, massPassingM2G: 0 },
    { trialId: '2', crushingForceKn: 0, massAfterCrushingM1G: 0, massRetainedM3G: null, massPassingM2G: 0 },
    { trialId: '3', crushingForceKn: 0, massAfterCrushingM1G: 0, massRetainedM3G: null, massPassingM2G: 0 }
  ]
}

function loadAggTfvTests(db: Db, actor: SessionUser, opts: { id?: number; projectId?: number }): AggTfvDbRow[] {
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
         WHERE lt.id = ? AND lt.test_type_code = 'CA_TFV'`
      )
      .get(opts.id) as unknown as AggTfvDbRow | undefined

    if (!row) throw new AppError('NOT_FOUND', '10% Fines Value (TFV) test record not found')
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
       WHERE lt.project_id = ? AND lt.test_type_code = 'CA_TFV'
       ORDER BY lt.id ASC`
    )
    .all(opts.projectId) as unknown as AggTfvDbRow[]

  if (rows.length === 0) {
    throw new AppError('NOT_FOUND', 'No 10% Fines Value (TFV) test records found for this project')
  }
  return rows
}

function resolveTfvData(row: AggTfvDbRow): {
  raw: AggregateTfvRawInput
  res: AggregateTfvResult
} {
  let raw: AggregateTfvRawInput = {
    projectName: row.project_name,
    clientName: row.client_name,
    sampleReference: row.sample_reference,
    testingDate: row.test_date ?? '',
    technicianName: row.technician_name ?? '',
    sampleDescription: '',
    source: '',
    testSieveMm: 2.36,
    specMinTfvKn: 110,
    specMinWetDryPct: 75,
    observations: '',
    dryTrials: defaultDryTrials(),
    soakedTrials: defaultSoakedTrials()
  }

  if (row.raw_json) {
    try {
      raw = JSON.parse(row.raw_json) as AggregateTfvRawInput
    } catch {
      /* keep fallback */
    }
  }

  let res: AggregateTfvResult
  if (row.results_json) {
    try {
      res = JSON.parse(row.results_json) as AggregateTfvResult
    } catch {
      res = calculateTfv(raw, '1.1.0').results
    }
  } else {
    res = calculateTfv(raw, '1.1.0').results
  }

  return { raw, res }
}

function padTrials(list: TfvTrialInput[], minCount: number): TfvTrialInput[] {
  const copy = [...list]
  while (copy.length < minCount) {
    copy.push({
      trialId: String(copy.length + 1),
      crushingForceKn: 0,
      massAfterCrushingM1G: 0,
      massRetainedM3G: null,
      massPassingM2G: 0,
      discarded: false
    })
  }
  return copy
}

export function buildTfvSheet(
  row: AggTfvDbRow,
  raw: AggregateTfvRawInput,
  res: AggregateTfvResult,
  sheetIndex: number,
  labHeading = 'LABORATORY'
): XlsxSheet {
  const sheetName = `${sheetIndex + 1}. TFV ${row.sample_reference.replace(/[\\/*?:[\]]/g, '').slice(0, 18)}`
  const dryTrials = padTrials(raw.dryTrials, 3)
  const soakedTrials = padTrials(raw.soakedTrials ?? [], 3)
  const colCount = Math.max(3, dryTrials.length, soakedTrials.length)
  const dryPadded = padTrials(dryTrials, colCount)
  const soakedPadded = padTrials(soakedTrials, colCount)
  const totalSheetCols = 2 + colCount
  const lastCol = colLetter(totalSheetCols - 1)
  const testSieveMm = raw.testSieveMm ?? res.testSieveMm ?? 2.36
  const specMinTfvKn = raw.specMinTfvKn ?? res.specMinTfvKn ?? 110
  const specMinWetDryPct = raw.specMinWetDryPct ?? res.specMinWetDryPct ?? 75

  const rows: (XlsxCell | string | number | null | undefined)[][] = []
  const merges: string[] = []

  // Rows 1-4: Controlled Document Banner (HEL/TF/2-F)
  rows.push([
    null,
    { value: labHeading, style: 1 },
    null,
    { value: 'Document No:', style: 2 },
    { value: AGG_TFV_DOC_META.formCode, style: 2 }
  ])
  rows.push([
    null,
    null,
    null,
    { value: 'Rev. No:', style: 2 },
    { value: Number(AGG_TFV_DOC_META.revNo), style: 2 }
  ])
  rows.push([
    { value: 'SECTION:', style: 2 },
    { value: AGG_TFV_DOC_META.section, style: 2 },
    null,
    { value: 'Effective Date:', style: 2 },
    { value: AGG_TFV_DOC_META.effectiveDate, style: 2 }
  ])
  rows.push([
    { value: 'Issue No:', style: 2 },
    { value: Number(AGG_TFV_DOC_META.issueNo), style: 2 },
    null,
    { value: 'Revision Date:', style: 2 },
    { value: AGG_TFV_DOC_META.revisionDate, style: 2 }
  ])
  merges.push('A1:A2', 'B1:C2')

  // Row 5-6: Title & Standard
  rows.push([{ value: "DETERMINATION OF AGGREGATE'S 10% FINES VALUE DRY AND SOAKED", style: 3 }])
  merges.push(`A5:${lastCol}5`)

  rows.push([{ value: '(BS 812 PART 111:112:1990)', style: 2 }])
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

  const writeTfvSection = (
    title: string,
    sectionCondition: 'DRY' | 'SOAKED',
    list: TfvTrialInput[],
    computedSection: AggregateTfvResult['dry']
  ) => {
    const secTitleRow = rows.length + 1
    rows.push([{ value: title, style: 3 }])
    merges.push(`A${secTitleRow}:${lastCol}${secTitleRow}`)

    const hdrRowNum = rows.length + 1
    const hdrRow: (XlsxCell | string | number | null | undefined)[] = [{ value: 'TEST NO', style: 4 }, null]
    list.forEach((t, i) => hdrRow.push({ value: t.trialId || String(i + 1), style: 4 }))
    rows.push(hdrRow)
    merges.push(`A${hdrRowNum}:B${hdrRowNum}`)

    const rowForceNum = rows.length + 1
    const rowForce: (XlsxCell | string | number | null | undefined)[] = [{ value: 'CRUSHING FORCE (KN)', style: 5 }, null]
    list.forEach((t) => rowForce.push({ value: t.crushingForceKn > 0 ? t.crushingForceKn : null, style: 6 }))
    rows.push(rowForce)
    merges.push(`A${rowForceNum}:B${rowForceNum}`)

    const rowM1Num = rows.length + 1
    const rowM1: (XlsxCell | string | number | null | undefined)[] = [
      { value: 'WT. OF AGGREG (gm) after crushing (M1)', style: 5 },
      null
    ]
    list.forEach((t) => rowM1.push({ value: t.massAfterCrushingM1G > 0 ? t.massAfterCrushingM1G : null, style: 6 }))
    rows.push(rowM1)
    merges.push(`A${rowM1Num}:B${rowM1Num}`)

    const rowM3Num = rows.length + 1
    const rowM3: (XlsxCell | string | number | null | undefined)[] = [
      { value: `WT. OF AGGREG. RETAINED ON SIEVE ${testSieveMm} mm (M3)`, style: 5 },
      null
    ]
    list.forEach((t) => rowM3.push({ value: t.massRetainedM3G != null && t.massRetainedM3G > 0 ? t.massRetainedM3G : null, style: 6 }))
    rows.push(rowM3)
    merges.push(`A${rowM3Num}:B${rowM3Num}`)

    const rowM2Num = rows.length + 1
    const rowM2: (XlsxCell | string | number | null | undefined)[] = [
      { value: `WT. AGGREG. (gm) PASSING SIEVE ${testSieveMm} mm (M2)`, style: 5 },
      null
    ]
    list.forEach((t) => rowM2.push({ value: t.massPassingM2G > 0 ? t.massPassingM2G : null, style: 6 }))
    rows.push(rowM2)
    merges.push(`A${rowM2Num}:B${rowM2Num}`)

    const rowMValNum = rows.length + 1
    const rowMVal: (XlsxCell | string | number | null | undefined)[] = [
      { value: 'TEN % FINE VALUE (M = M2 / M1 * 100)', style: 2 },
      null
    ]
    list.forEach((t, idx) => {
      const cLet = colLetter(2 + idx)
      const active = t.crushingForceKn > 0 || t.massAfterCrushingM1G > 0 || t.massPassingM2G > 0
      const mPct = active && t.massAfterCrushingM1G > 0 ? Number(((t.massPassingM2G / t.massAfterCrushingM1G) * 100).toFixed(2)) : null
      const outOfRange = mPct != null && (mPct < 7.5 || mPct > 12.5)
      rowMVal.push(
        active
          ? {
              value: mPct,
              formula: `IF(${cLet}${rowM1Num}>0,(${cLet}${rowM2Num}/${cLet}${rowM1Num})*100,0)`,
              style: outOfRange || t.discarded ? 8 : 6
            }
          : { value: null, style: 6 }
      )
    })
    rows.push(rowMVal)
    merges.push(`A${rowMValNum}:B${rowMValNum}`)

    // Average M (%)
    const rowAvgMNum = rows.length + 1
    const activeLetCols = list
      .map((t, idx) => (!t.discarded && (t.crushingForceKn > 0 || t.massAfterCrushingM1G > 0) ? colLetter(2 + idx) : null))
      .filter((x): x is string => x != null)
    const mRefs = activeLetCols.length > 0 ? activeLetCols.map((c) => `${c}${rowMValNum}`).join(',') : `C${rowMValNum}:${lastCol}${rowMValNum}`

    rows.push([
      { value: 'AVERAGE RESULTS % (M)', style: 2 },
      null,
      {
        value: computedSection.averageFinesPctM,
        formula: `AVERAGE(${mRefs})`,
        style: 6
      }
    ])
    merges.push(`A${rowAvgMNum}:B${rowAvgMNum}`, `C${rowAvgMNum}:${lastCol}${rowAvgMNum}`)

    // Average Force (KN)
    const rowAvgFNum = rows.length + 1
    const fRefs = activeLetCols.length > 0 ? activeLetCols.map((c) => `${c}${rowForceNum}`).join(',') : `C${rowForceNum}:${lastCol}${rowForceNum}`
    rows.push([
      { value: 'AVERAGE CRUSHING FORCE (F)', style: 2 },
      null,
      {
        value: computedSection.averageForceKn,
        formula: `AVERAGE(${fRefs})`,
        style: 6
      }
    ])
    merges.push(`A${rowAvgFNum}:B${rowAvgFNum}`, `C${rowAvgFNum}:${lastCol}${rowAvgFNum}`)

    // Final F = (14 * f) / (m + 4) row
    const rowTfvNum = rows.length + 1
    const isDry = sectionCondition === 'DRY'
    if (isDry) {
      rows.push([
        { value: 'F =', style: 9 },
        {
          value: computedSection.tfvKn,
          formula: `IF((C${rowAvgMNum}+4)>0,(14*C${rowAvgFNum})/(C${rowAvgMNum}+4),0)`,
          style: 9
        },
        { value: 'DRY', style: 9 },
        {
          value: computedSection.tfvKn,
          formula: `IF((C${rowAvgMNum}+4)>0,(14*C${rowAvgFNum})/(C${rowAvgMNum}+4),0)`,
          style: 9
        },
        { value: 'KN', style: 9 }
      ])
    } else {
      rows.push([
        { value: 'F =', style: 9 },
        {
          value: computedSection.tfvKn,
          formula: `IF((C${rowAvgMNum}+4)>0,(14*C${rowAvgFNum})/(C${rowAvgMNum}+4),0)`,
          style: 9
        },
        { value: 'SOAKED (kN)', style: 9 },
        { value: 'WET/DRY (%) =', style: 9 },
        {
          value: res.wetDryRatioPct,
          formula: dryTfvCellRef ? `IF(${dryTfvCellRef}>0,(B${rowTfvNum}/${dryTfvCellRef})*100,0)` : undefined,
          style: res.wetDrySpecPass === false ? 7 : 9
        }
      ])
    }
    return { rowTfvNum }
  }

  let dryTfvCellRef = ''
  const dryMeta = writeTfvSection('10% FINE VALUE DRY', 'DRY', dryPadded, res.dry)
  dryTfvCellRef = `D${dryMeta.rowTfvNum}`

  rows.push([])
  const soakedMeta = writeTfvSection('10% FINE VALUE SOAKED', 'SOAKED', soakedPadded, res.soaked)
  const wetDrySpecRow = soakedMeta.rowTfvNum + 1

  rows.push([
    null,
    { value: `SPEC > ${specMinTfvKn} kN`, style: res.soakedSpecPass === false ? 7 : 2 },
    null,
    null,
    { value: `SPEC > ${specMinWetDryPct}%`, style: res.wetDrySpecPass === false ? 7 : 2 }
  ])

  rows.push([{ value: 'f = Maximum force (KN)', style: 5 }])
  rows.push([{ value: `m = percentage of material passing the ${testSieveMm} mm sieve at the maximum force`, style: 5 }])
  rows.push([
    {
      value: 'SPEC REQUIREMENT: 7.5% - 12.5% (BS 812-111) (if < or > discard)',
      style: 8
    }
  ])
  merges.push(`A${wetDrySpecRow + 1}:${lastCol}${wetDrySpecRow + 1}`)
  merges.push(`A${wetDrySpecRow + 2}:${lastCol}${wetDrySpecRow + 2}`)
  merges.push(`A${wetDrySpecRow + 3}:${lastCol}${wetDrySpecRow + 3}`)

  rows.push([])
  rows.push([
    { value: `TESTED BY: ${raw.testedBy || raw.technicianName || row.technician_name || '—'}`, style: 5 },
    null,
    { value: `CHECKED BY: ${raw.checkedBy || '—'}`, style: 5 },
    null,
    { value: `APPROVED BY: ${raw.approvedBy || AGG_TFV_DOC_META.approvedBy}`, style: 5 }
  ])

  const cols = [26, 26]
  for (let i = 0; i < colCount; i++) cols.push(18)

  return {
    name: sheetName.slice(0, 31),
    columns: cols,
    merges,
    rows
  }
}

export function buildTfvSummarySheet(
  records: { row: AggTfvDbRow; raw: AggregateTfvRawInput; res: AggregateTfvResult }[],
  labHeading = 'LABORATORY'
): XlsxSheet {
  const rows: (XlsxCell | string | number | null | undefined)[][] = []

  rows.push([
    { value: labHeading, style: 1 },
    null,
    null,
    null,
    { value: `FORM: ${AGG_TFV_DOC_META.formCode}`, style: 2 },
    { value: 'SUMMARY', style: 2 }
  ])
  rows.push([{ value: "SUMMARY OF 10% FINES VALUE (TFV) DRY & SOAKED RESULTS", style: 3 }])
  rows.push([])
  rows.push([
    { value: 'Test Ref', style: 4 },
    { value: 'Sample Reference', style: 4 },
    { value: 'Material Description', style: 4 },
    { value: 'Source', style: 4 },
    { value: 'TFV Dry (kN)', style: 4 },
    { value: 'TFV Soaked (kN)', style: 4 },
    { value: 'Wet / Dry Ratio (%)', style: 4 },
    { value: 'Spec Status', style: 4 }
  ])

  for (const rec of records) {
    const pass =
      rec.res.drySpecPass !== false &&
      rec.res.soakedSpecPass !== false &&
      rec.res.wetDrySpecPass !== false
    rows.push([
      { value: rec.row.test_reference, style: 5 },
      { value: rec.raw.sampleReference || rec.row.sample_reference, style: 5 },
      { value: rec.raw.sampleDescription || rec.row.sample_reference, style: 5 },
      { value: rec.raw.source || '—', style: 5 },
      { value: rec.res.dry.tfvKn, style: 6 },
      { value: rec.res.soaked.tfvKn, style: 6 },
      { value: rec.res.wetDryRatioPct, style: 6 },
      { value: pass ? 'PASS' : 'CHECK SPEC', style: pass ? 5 : 7 }
    ])
  }

  return {
    name: 'GENERAL SUMMARY',
    columns: [16, 20, 24, 18, 16, 18, 20, 16],
    merges: ['A1:D1', 'A2:H2'],
    rows
  }
}

export function generateAggTfvXlsxBuffer(
  records: { row: AggTfvDbRow; raw: AggregateTfvRawInput; res: AggregateTfvResult }[],
  labHeading = 'LABORATORY'
): Buffer {
  const sheets: XlsxSheet[] = [buildTfvSummarySheet(records, labHeading)]
  records.forEach((rec, idx) => {
    sheets.push(buildTfvSheet(rec.row, rec.raw, rec.res, idx, labHeading))
  })
  return buildXlsxWorkbook(sheets)
}

export function exportAggTfvXlsx(
  db: Db,
  actor: SessionUser,
  targetPath: string,
  opts: { id?: number; projectId?: number }
): { filePath: string; testsCount: number; sheetsCount: number } {
  const dbRows = loadAggTfvTests(db, actor, opts)
  const records = dbRows.map((r) => {
    const { raw, res } = resolveTfvData(r)
    return { row: r, raw, res }
  })

  const labHeading = getActiveLaboratoryProfile(db).name.toUpperCase()
  const buf = generateAggTfvXlsxBuffer(records, labHeading)
  writeFileSync(targetPath, buf)

  const sheetsCount = 1 + records.length

  audit(db, {
    userId: actor.id,
    username: actor.username,
    action: 'LAB_AGG_TFV_EXPORTED_XLSX',
    entityType: 'laboratory_tests',
    entityId: opts.id ?? opts.projectId ?? 0,
    projectId: dbRows[0]?.project_id,
    testId: opts.id,
    newValue: {
      targetPath,
      testsCount: records.length,
      sheetsCount,
      formCode: AGG_TFV_DOC_META.formCode,
      standard: AGG_TFV_DOC_META.standard
    }
  })

  return {
    filePath: targetPath,
    testsCount: records.length,
    sheetsCount
  }
}
