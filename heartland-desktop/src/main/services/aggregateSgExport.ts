import { writeFileSync } from 'node:fs'
import type { Db } from '../db/database'
import type {
  AggregateSgResult,
  CoarseAggSgRawInput,
  FineAggSgRawInput
} from '@shared/lab'
import { AGG_FA_SG_DOC_META, AGG_SG_DOC_META } from '@shared/aggregates'
import { calculateCoarseAggregateSg, calculateFineAggregateSg } from '../engineering/lab/aggregates'
import type { SessionUser } from '@shared/types'
import { AppError } from './errors'
import { assertReadProject } from './access'
import { audit } from './audit'
import { getActiveLaboratoryProfile } from './laboratoryProfiles'
import { buildXlsxWorkbook, colLetter, type XlsxCell, type XlsxSheet } from './xlsxWriter'

interface AggSgDbRow {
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

function loadAggSgTests(db: Db, actor: SessionUser, opts: { id?: number; projectId?: number }): AggSgDbRow[] {
  if (opts.id !== undefined) {
    const row = db
      .prepare(
        `SELECT lt.id, lt.project_id, p.reference AS project_reference, p.name AS project_name,
                c.name AS client_name, s.reference AS sample_reference, lt.test_reference,
                lt.test_type_code, lt.created_at AS test_date, u.full_name AS technician_name,
                lt.status,
                (SELECT tm.raw_json FROM test_measurements tm WHERE tm.lab_test_id = lt.id ORDER BY tm.revision_no DESC LIMIT 1) AS raw_json,
                (SELECT tr.results_json FROM test_results tr WHERE tr.lab_test_id = lt.id AND tr.is_current = 1 LIMIT 1) AS results_json
         FROM laboratory_tests lt
         JOIN projects p ON p.id = lt.project_id
         JOIN clients c ON c.id = p.client_id
         JOIN samples s ON s.id = lt.sample_id
         LEFT JOIN users u ON u.id = lt.technician_id
         WHERE lt.id = ? AND lt.test_type_code IN ('CA_SPECIFIC_GRAVITY', 'FA_SPECIFIC_GRAVITY')`
      )
      .get(opts.id) as unknown as AggSgDbRow | undefined

    if (!row) throw new AppError('NOT_FOUND', 'Aggregate Specific Gravity test record not found')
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
              lt.test_type_code, lt.created_at AS test_date, u.full_name AS technician_name,
              lt.status,
              (SELECT tm.raw_json FROM test_measurements tm WHERE tm.lab_test_id = lt.id ORDER BY tm.revision_no DESC LIMIT 1) AS raw_json,
              (SELECT tr.results_json FROM test_results tr WHERE tr.lab_test_id = lt.id AND tr.is_current = 1 LIMIT 1) AS results_json
       FROM laboratory_tests lt
       JOIN projects p ON p.id = lt.project_id
       JOIN clients c ON c.id = p.client_id
       JOIN samples s ON s.id = lt.sample_id
       LEFT JOIN users u ON u.id = lt.technician_id
       WHERE lt.project_id = ? AND lt.test_type_code IN ('CA_SPECIFIC_GRAVITY', 'FA_SPECIFIC_GRAVITY')
       ORDER BY lt.id ASC`
    )
    .all(opts.projectId) as unknown as AggSgDbRow[]

  if (rows.length === 0) {
    throw new AppError('NOT_FOUND', 'No Aggregate Specific Gravity test records found for this project')
  }
  return rows
}

function resolveSgData(row: AggSgDbRow): {
  raw: CoarseAggSgRawInput | FineAggSgRawInput
  res: AggregateSgResult
} {
  const isFine = row.test_type_code === 'FA_SPECIFIC_GRAVITY'
  if (isFine) {
    let raw: FineAggSgRawInput = {
      sampleDescription: row.sample_reference,
      trials: [
        { trialId: 'Test 1', pycnometerNo: '', ovenDryMassAG: 0, ssdMassBG: 0, pycnometerWaterMassCG: 0, pycnometerSampleWaterMassDG: 0, waterTempC: null },
        { trialId: 'Test 2', pycnometerNo: '', ovenDryMassAG: 0, ssdMassBG: 0, pycnometerWaterMassCG: 0, pycnometerSampleWaterMassDG: 0, waterTempC: null }
      ]
    }
    if (row.raw_json) {
      try { raw = JSON.parse(row.raw_json) as FineAggSgRawInput } catch { /* use default */ }
    }
    let res: AggregateSgResult
    if (row.results_json) {
      try { res = JSON.parse(row.results_json) as AggregateSgResult } catch {
        res = calculateFineAggregateSg(raw, '1.0.0').results
      }
    } else {
      res = calculateFineAggregateSg(raw, '1.0.0').results
    }
    return { raw, res }
  }

  let raw: CoarseAggSgRawInput = {
    sampleDescription: row.sample_reference,
    method: 'VESSEL',
    source: '',
    materialDescription: '',
    projectName: row.project_name,
    clientName: row.client_name,
    sampleNo: row.sample_reference,
    technicianName: row.technician_name ?? '',
    trials: [
      {
        trialId: 'Test 1',
        vesselNo: '',
        ssdMassInAirBG: 0,
        basketSampleInWaterBG: 0,
        emptyBasketInWaterCG: 0,
        ovenDryMassInAirAG: 0,
        apparentMassInWaterCG: 0,
        waterTempC: null
      },
      {
        trialId: 'Test 2',
        vesselNo: '',
        ssdMassInAirBG: 0,
        basketSampleInWaterBG: 0,
        emptyBasketInWaterCG: 0,
        ovenDryMassInAirAG: 0,
        apparentMassInWaterCG: 0,
        waterTempC: null
      }
    ]
  }

  if (row.raw_json) {
    try {
      const parsed = JSON.parse(row.raw_json) as CoarseAggSgRawInput
      raw = { ...parsed, method: parsed.method ?? 'VESSEL' }
    } catch { /* use fallback */ }
  }

  let res: AggregateSgResult
  if (row.results_json) {
    try {
      res = JSON.parse(row.results_json) as AggregateSgResult
    } catch {
      res = calculateCoarseAggregateSg(raw, '1.0.0').results
    }
  } else {
    res = calculateCoarseAggregateSg(raw, '1.0.0').results
  }

  return { raw, res }
}

export function buildCoarseSgSheet(
  row: AggSgDbRow,
  raw: CoarseAggSgRawInput,
  res: AggregateSgResult,
  sheetIndex: number,
  labHeading = 'LABORATORY'
): XlsxSheet {
  const isVessel = raw.method === 'VESSEL'
  const sheetName = `${sheetIndex + 1}. SG CA ${row.sample_reference.replace(/[\\/*?:[\]]/g, '').slice(0, 15)}`
  const trials = raw.trials.length > 0 ? raw.trials : [
    {
      trialId: 'Test 1',
      vesselNo: 'V-01',
      ssdMassInAirBG: 1802.4,
      basketSampleInWaterBG: 3512.6,
      emptyBasketInWaterCG: 2399.8,
      ovenDryMassInAirAG: 1797.4,
      apparentMassInWaterCG: 1112.8,
      waterTempC: 23
    }
  ]
  const nTrials = trials.length
  const lastTrialCol = colLetter(1 + nTrials)
  const meanCol = colLetter(2 + nTrials)

  const rows: (XlsxCell | string | number | null | undefined)[][] = []

  // Row 1: Header Banner
  rows.push([
    { value: labHeading, style: 1 },
    null,
    null,
    null,
    { value: `FORM: ${AGG_SG_DOC_META.formCode}`, style: 2 },
    { value: `REV: ${AGG_SG_DOC_META.revNo}`, style: 2 }
  ])

  // Row 2: Controlled Document Info
  rows.push([
    { value: 'CIVIL & MATERIALS TESTING LABORATORY', style: 5 },
    null,
    null,
    null,
    { value: `SECTION: ${AGG_SG_DOC_META.section}`, style: 2 },
    { value: `ISSUE: ${AGG_SG_DOC_META.issueNo}`, style: 2 }
  ])

  // Row 3: Standards and Dates
  rows.push([
    { value: `STANDARD: ${AGG_SG_DOC_META.standard} / ${AGG_SG_DOC_META.legacyStandard}`, style: 5 },
    null,
    null,
    null,
    { value: `EFFECTIVE: ${AGG_SG_DOC_META.effectiveDate}`, style: 2 },
    { value: `REVISION: ${AGG_SG_DOC_META.revisionDate}`, style: 2 }
  ])

  // Row 4: Title Section
  rows.push([
    {
      value: `SPECIFIC GRAVITY & WATER ABSORPTION TEST (${isVessel ? 'VESSEL METHOD' : 'WIRE BASKET METHOD'})`,
      style: 3
    }
  ])

  // Rows 5-9: Test Metadata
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
    { value: 'Date Tested:', style: 2 },
    { value: row.test_date ? row.test_date.slice(0, 10) : '—', style: 5 }
  ])
  rows.push([
    { value: 'Sample Reference:', style: 2 },
    { value: raw.sampleNo || row.sample_reference, style: 5 },
    null,
    { value: 'Material Description:', style: 2 },
    { value: raw.materialDescription || raw.sampleDescription || 'Coarse Aggregate', style: 5 }
  ])
  rows.push([
    { value: 'Source / Quarry:', style: 2 },
    { value: raw.source || '—', style: 5 },
    null,
    { value: 'Technician:', style: 2 },
    { value: raw.technicianName || row.technician_name || 'Staff', style: 5 }
  ])

  // Blank separator
  rows.push([])

  // Row 11: Table Header (1-based index 11)
  const headerRow: (XlsxCell | string | number | null | undefined)[] = [
    { value: 'Measurement / Parameter', style: 4 },
    { value: 'Symbol / Formula', style: 4 }
  ]
  trials.forEach((t) => {
    headerRow.push({ value: t.trialId || 'Test', style: 4 })
  })
  headerRow.push({ value: 'Mean', style: 4 })
  rows.push(headerRow)

  // Row 12: Vessel No. row
  const vesselRow: (XlsxCell | string | number | null | undefined)[] = [
    { value: isVessel ? 'Vessel No.' : 'Basket No.', style: 5 },
    { value: '—', style: 5 }
  ]
  trials.forEach((t) => {
    vesselRow.push({ value: t.vesselNo || '—', style: 5 })
  })
  vesselRow.push({ value: '—', style: 5 })
  rows.push(vesselRow)

  const avgNums = (arr: (number | null)[], dp = 3): number | null => {
    const valid = arr.filter((x): x is number => x != null && Number.isFinite(x))
    if (valid.length === 0) return null
    const mean = valid.reduce((a, b) => a + b, 0) / valid.length
    return Number(mean.toFixed(dp))
  }

  const trialComputed = trials.map((t) => {
    const a = t.ssdMassInAirBG
    const b = t.basketSampleInWaterBG ?? t.apparentMassInWaterCG
    const c = t.emptyBasketInWaterCG ?? 0
    const d = t.ovenDryMassInAirAG
    const disp = a - (b - c)
    const denomApp = d - (b - c)
    const valid = d > 0 && a >= d && disp > 0 && denomApp > 0
    return {
      a,
      b,
      c,
      d,
      disp: valid ? Number(disp.toFixed(2)) : null,
      od: valid ? Number((d / disp).toFixed(3)) : null,
      ssd: valid ? Number((a / disp).toFixed(3)) : null,
      app: valid ? Number((d / denomApp).toFixed(3)) : null,
      abs: valid ? Number((((a - d) / d) * 100).toFixed(3)) : null
    }
  })

  // Row 13: Mass of SSD aggregate in air, g (A)
  // 1-based row in sheet is rows.length + 1 = 13
  const rowNumA = rows.length + 1
  const rowA: (XlsxCell | string | number | null | undefined)[] = [
    { value: 'Mass of saturated surface-dry aggregate in air, g', style: 5 },
    { value: 'A', style: 5 }
  ]
  trialComputed.forEach((tc) => {
    rowA.push({ value: tc.a, style: 6 })
  })
  rowA.push({ value: avgNums(trialComputed.map((tc) => tc.a), 2), formula: `AVERAGE(C${rowNumA}:${lastTrialCol}${rowNumA})`, style: 6 })
  rows.push(rowA)

  // Row 14: Mass of Vessel + sample filled with water, g (B)
  const rowNumB = rows.length + 1
  const rowB: (XlsxCell | string | number | null | undefined)[] = [
    { value: isVessel ? 'Mass of Vessel + sample filled with water, g' : 'Mass of basket + sample in water, g', style: 5 },
    { value: 'B', style: 5 }
  ]
  trialComputed.forEach((tc) => {
    rowB.push({ value: tc.b, style: 6 })
  })
  rowB.push({ value: avgNums(trialComputed.map((tc) => tc.b), 2), formula: `AVERAGE(C${rowNumB}:${lastTrialCol}${rowNumB})`, style: 6 })
  rows.push(rowB)

  // Row 15: Mass of Vessel filled with water only, g (C)
  const rowNumC = rows.length + 1
  const rowC: (XlsxCell | string | number | null | undefined)[] = [
    { value: isVessel ? 'Mass of Vessel filled with water only, g' : 'Mass of empty basket in water, g', style: 5 },
    { value: 'C', style: 5 }
  ]
  trialComputed.forEach((tc) => {
    rowC.push({ value: tc.c, style: 6 })
  })
  rowC.push({ value: avgNums(trialComputed.map((tc) => tc.c), 2), formula: `AVERAGE(C${rowNumC}:${lastTrialCol}${rowNumC})`, style: 6 })
  rows.push(rowC)

  // Row 16: Mass of oven-dry aggregate in air, g (D)
  const rowNumD = rows.length + 1
  const rowD: (XlsxCell | string | number | null | undefined)[] = [
    { value: 'Mass of oven-dry aggregate in air, g', style: 5 },
    { value: 'D', style: 5 }
  ]
  trialComputed.forEach((tc) => {
    rowD.push({ value: tc.d, style: 6 })
  })
  rowD.push({ value: avgNums(trialComputed.map((tc) => tc.d), 2), formula: `AVERAGE(C${rowNumD}:${lastTrialCol}${rowNumD})`, style: 6 })
  rows.push(rowD)

  // Row 17: Displaced water mass term: A - (B - C)
  const rowNumDisp = rows.length + 1
  const rowDisp: (XlsxCell | string | number | null | undefined)[] = [
    { value: 'Mass of water displaced, g', style: 5 },
    { value: 'A - (B - C)', style: 5 }
  ]
  trialComputed.forEach((tc, idx) => {
    const col = colLetter(2 + idx)
    rowDisp.push({ value: tc.disp, formula: `${col}${rowNumA}-(${col}${rowNumB}-${col}${rowNumC})`, style: 6 })
  })
  rowDisp.push({ value: avgNums(trialComputed.map((tc) => tc.disp), 2), formula: `AVERAGE(C${rowNumDisp}:${lastTrialCol}${rowNumDisp})`, style: 6 })
  rows.push(rowDisp)

  // Row 18: Bulk Specific Gravity (OD basis)
  const rowNumOd = rows.length + 1
  const rowOd: (XlsxCell | string | number | null | undefined)[] = [
    { value: 'Relative density on an oven-dry basis (Bulk SG OD)', style: 5 },
    { value: 'D / [A - (B - C)]', style: 5 }
  ]
  trialComputed.forEach((tc, idx) => {
    const col = colLetter(2 + idx)
    rowOd.push({ value: tc.od, formula: `${col}${rowNumD}/(${col}${rowNumA}-(${col}${rowNumB}-${col}${rowNumC}))`, style: 6 })
  })
  rowOd.push({
    value: res.averageBulkSgOd ?? avgNums(trialComputed.map((tc) => tc.od), 3),
    formula: `AVERAGE(C${rowNumOd}:${lastTrialCol}${rowNumOd})`,
    style: 9
  })
  rows.push(rowOd)

  // Row 19: Bulk Specific Gravity (SSD basis)
  const rowNumSsd = rows.length + 1
  const rowSsd: (XlsxCell | string | number | null | undefined)[] = [
    { value: 'Relative density on an SSD basis (Bulk SG SSD)', style: 5 },
    { value: 'A / [A - (B - C)]', style: 5 }
  ]
  trialComputed.forEach((tc, idx) => {
    const col = colLetter(2 + idx)
    rowSsd.push({ value: tc.ssd, formula: `${col}${rowNumA}/(${col}${rowNumA}-(${col}${rowNumB}-${col}${rowNumC}))`, style: 6 })
  })
  rowSsd.push({
    value: res.averageBulkSgSsd ?? avgNums(trialComputed.map((tc) => tc.ssd), 3),
    formula: `AVERAGE(C${rowNumSsd}:${lastTrialCol}${rowNumSsd})`,
    style: 9
  })
  rows.push(rowSsd)

  // Row 20: Apparent Specific Gravity
  const rowNumApp = rows.length + 1
  const rowApp: (XlsxCell | string | number | null | undefined)[] = [
    { value: 'Apparent Relative Density (Apparent SG)', style: 5 },
    { value: 'D / [D - (B - C)]', style: 5 }
  ]
  trialComputed.forEach((tc, idx) => {
    const col = colLetter(2 + idx)
    rowApp.push({ value: tc.app, formula: `${col}${rowNumD}/(${col}${rowNumD}-(${col}${rowNumB}-${col}${rowNumC}))`, style: 6 })
  })
  rowApp.push({
    value: res.averageApparentSg ?? avgNums(trialComputed.map((tc) => tc.app), 3),
    formula: `AVERAGE(C${rowNumApp}:${lastTrialCol}${rowNumApp})`,
    style: 9
  })
  rows.push(rowApp)

  // Row 21: Water Absorption (%)
  const rowNumAbs = rows.length + 1
  const rowAbs: (XlsxCell | string | number | null | undefined)[] = [
    { value: 'Water Absorption, %', style: 9 },
    { value: '((A - D) / D) * 100', style: 9 }
  ]
  trialComputed.forEach((tc, idx) => {
    const col = colLetter(2 + idx)
    rowAbs.push({ value: tc.abs, formula: `((${col}${rowNumA}-${col}${rowNumD})/${col}${rowNumD})*100`, style: 9 })
  })
  rowAbs.push({
    value: res.averageWaterAbsorptionPct ?? avgNums(trialComputed.map((tc) => tc.abs), 3),
    formula: `AVERAGE(C${rowNumAbs}:${lastTrialCol}${rowNumAbs})`,
    style: 9
  })
  rows.push(rowAbs)

  // Blank separator
  rows.push([])

  // Signatures Row
  rows.push([
    { value: 'Tested By:', style: 2 },
    { value: raw.testedBy || raw.technicianName || 'Technician', style: 5 },
    null,
    { value: 'Approved By:', style: 2 },
    { value: raw.approvedBy || AGG_SG_DOC_META.approvedBy, style: 5 }
  ])

  const merges = [
    'A1:D1',
    'A2:D2',
    'A3:D3',
    `A4:${meanCol}4`,
    'B5:C5',
    'E5:F5',
    'B6:C6',
    'E6:F6',
    'B7:C7',
    'E7:F7',
    'B8:C8',
    'E8:F8'
  ]

  const cols = [42, 24]
  for (let i = 0; i < nTrials; i++) cols.push(16)
  cols.push(18)

  return {
    name: sheetName.slice(0, 31),
    columns: cols,
    merges,
    rows
  }
}

export function buildFineSgSheet(
  row: AggSgDbRow,
  raw: FineAggSgRawInput,
  res: AggregateSgResult,
  sheetIndex: number,
  totalCount: number,
  labHeading = 'LABORATORY'
): XlsxSheet {
  const sheetName =
    totalCount === 1
      ? 'S.G F.A'
      : `${sheetIndex + 1}. SG FA ${row.sample_reference.replace(/[\\/*?:[\]]/g, '').slice(0, 15)}`.slice(0, 31)
  const trials =
    raw.trials.length > 0
      ? raw.trials
      : [
          {
            trialId: 'Test 1',
            pycnometerNo: 'P-01',
            ovenDryMassAG: 492,
            ssdMassBG: 500,
            pycnometerWaterMassCG: 650,
            pycnometerSampleWaterMassDG: 960,
            waterTempC: 23
          }
        ]
  const nTrials = trials.length
  const lastTrialCol = colLetter(1 + nTrials)
  const meanCol = colLetter(2 + nTrials)

  const rows: (XlsxCell | string | number | null | undefined)[][] = []

  // Rows 1-4: Controlled Document Banner (HEL/TF/3-B)
  rows.push([
    { value: labHeading, style: 1 },
    null,
    null,
    null,
    { value: `Document No: ${AGG_FA_SG_DOC_META.formCode}`, style: 2 },
    { value: `Rev. No: ${AGG_FA_SG_DOC_META.revNo}`, style: 2 }
  ])
  rows.push([
    { value: `SECTION: ${AGG_FA_SG_DOC_META.section}`, style: 2 },
    { value: `Issue No: ${AGG_FA_SG_DOC_META.issueNo}`, style: 2 },
    null,
    null,
    { value: `Effective Date: ${AGG_FA_SG_DOC_META.effectiveDate}`, style: 2 },
    { value: `Revision Date: ${AGG_FA_SG_DOC_META.revisionDate}`, style: 2 }
  ])
  rows.push([{ value: AGG_FA_SG_DOC_META.title, style: 3 }])
  rows.push([{ value: `${AGG_FA_SG_DOC_META.standard} (${AGG_FA_SG_DOC_META.formStandardLabel} / ${AGG_FA_SG_DOC_META.astmStandard})`, style: 2 }])

  // Rows 5-9: HEL/TF/3-B Specimen Metadata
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
    { value: 'Sample Description:', style: 2 },
    { value: raw.sampleDescription || 'Fine Aggregate', style: 5 }
  ])
  rows.push([
    { value: 'Sample No.:', style: 2 },
    { value: raw.sampleNo || row.sample_reference, style: 5 },
    null,
    { value: 'Technician:', style: 2 },
    { value: raw.technicianName || row.technician_name || '—', style: 5 }
  ])
  rows.push([
    { value: 'Source:', style: 2 },
    { value: raw.source || '—', style: 5 },
    null,
    { value: 'Material Description:', style: 2 },
    { value: raw.materialDescription || raw.sampleDescription || 'Fine Aggregate', style: 5 }
  ])
  rows.push([
    { value: 'Sampling Date:', style: 2 },
    { value: raw.samplingDate || '—', style: 5 },
    null,
    { value: 'Testing Date:', style: 2 },
    { value: raw.testingDate || (row.test_date ? row.test_date.slice(0, 10) : '—'), style: 5 }
  ])

  rows.push([])

  // Row 11: Table Header
  const headerRow: (XlsxCell | string | number | null | undefined)[] = [
    { value: 'Measurement / Parameter', style: 4 },
    { value: 'Symbol / Formula', style: 4 }
  ]
  trials.forEach((t, idx) => {
    headerRow.push({ value: t.trialId || `Test ${idx + 1}`, style: 4 })
  })
  headerRow.push({ value: 'Mean', style: 4 })
  rows.push(headerRow)

  // Row 12: Pycnometer No.
  const pycRow: (XlsxCell | string | number | null | undefined)[] = [
    { value: 'Pycnometer No.', style: 5 },
    { value: '—', style: 5 }
  ]
  trials.forEach((t, idx) => {
    pycRow.push({ value: t.pycnometerNo || `P-0${idx + 1}`, style: 5 })
  })
  pycRow.push({ value: '—', style: 5 })
  rows.push(pycRow)

  const avgNums = (arr: (number | null)[], dp = 3): number | null => {
    const valid = arr.filter((x): x is number => x != null && Number.isFinite(x))
    if (valid.length === 0) return null
    return Number((valid.reduce((a, b) => a + b, 0) / valid.length).toFixed(dp))
  }

  // HEL/TF/3-B Mapping: A = SSD (ssdMassBG), B = Pycn+Sample+Water (pycnometerSampleWaterMassDG), C = Pycn+Water (pycnometerWaterMassCG), D = Oven-dry (ovenDryMassAG)
  const trialComputed = trials.map((t) => {
    const a = t.ssdMassBG
    const b = t.pycnometerSampleWaterMassDG
    const c = t.pycnometerWaterMassCG
    const d = t.ovenDryMassAG
    const disp = a + c - b
    const denomApp = d + c - b
    const valid = d > 0 && a >= d && disp > 0 && denomApp > 0
    return {
      a,
      b,
      c,
      d,
      disp: valid ? Number(disp.toFixed(2)) : null,
      od: valid ? Number((d / disp).toFixed(3)) : null,
      ssd: valid ? Number((a / disp).toFixed(3)) : null,
      app: valid ? Number((d / denomApp).toFixed(3)) : null,
      abs: valid ? Number((((a - d) / d) * 100).toFixed(2)) : null
    }
  })

  // Row A
  const rowNumA = rows.length + 1
  const rowA: (XlsxCell | string | number | null | undefined)[] = [
    { value: 'Mass of saturated surface-dry aggregate in air, g', style: 5 },
    { value: 'A', style: 5 },
    ...trialComputed.map((tc) => ({ value: tc.a, style: 6 as const })),
    { value: avgNums(trialComputed.map((tc) => tc.a), 2), formula: `AVERAGE(C${rowNumA}:${lastTrialCol}${rowNumA})`, style: 6 }
  ]
  rows.push(rowA)

  // Row B
  const rowNumB = rows.length + 1
  const rowB: (XlsxCell | string | number | null | undefined)[] = [
    { value: 'Mass of Pycnometer + sample filled with water, g', style: 5 },
    { value: 'B', style: 5 },
    ...trialComputed.map((tc) => ({ value: tc.b, style: 6 as const })),
    { value: avgNums(trialComputed.map((tc) => tc.b), 2), formula: `AVERAGE(C${rowNumB}:${lastTrialCol}${rowNumB})`, style: 6 }
  ]
  rows.push(rowB)

  // Row C
  const rowNumC = rows.length + 1
  const rowC: (XlsxCell | string | number | null | undefined)[] = [
    { value: 'Mass of Pycnometer filled with water only, g', style: 5 },
    { value: 'C', style: 5 },
    ...trialComputed.map((tc) => ({ value: tc.c, style: 6 as const })),
    { value: avgNums(trialComputed.map((tc) => tc.c), 2), formula: `AVERAGE(C${rowNumC}:${lastTrialCol}${rowNumC})`, style: 6 }
  ]
  rows.push(rowC)

  // Row D
  const rowNumD = rows.length + 1
  const rowD: (XlsxCell | string | number | null | undefined)[] = [
    { value: 'Mass of oven-dry aggregate in air, g', style: 5 },
    { value: 'D', style: 5 },
    ...trialComputed.map((tc) => ({ value: tc.d, style: 6 as const })),
    { value: avgNums(trialComputed.map((tc) => tc.d), 2), formula: `AVERAGE(C${rowNumD}:${lastTrialCol}${rowNumD})`, style: 6 }
  ]
  rows.push(rowD)

  // Displaced Water Term: A + C - B
  const rowNumDisp = rows.length + 1
  const rowDisp: (XlsxCell | string | number | null | undefined)[] = [
    { value: 'Mass of water displaced (SSD volume), g', style: 5 },
    { value: 'A + C - B', style: 5 },
    ...trialComputed.map((tc, idx) => {
      const col = colLetter(2 + idx)
      return { value: tc.disp, formula: `${col}${rowNumA}+${col}${rowNumC}-${col}${rowNumB}`, style: 6 as const }
    }),
    { value: avgNums(trialComputed.map((tc) => tc.disp), 2), formula: `AVERAGE(C${rowNumDisp}:${lastTrialCol}${rowNumDisp})`, style: 6 }
  ]
  rows.push(rowDisp)

  // Bulk SG (Oven-Dry)
  const rowNumOd = rows.length + 1
  const rowOd: (XlsxCell | string | number | null | undefined)[] = [
    { value: 'Bulk Specific Gravity (Oven-Dry basis)', style: 5 },
    { value: 'D / (A + C - B)', style: 5 },
    ...trialComputed.map((tc, idx) => {
      const col = colLetter(2 + idx)
      return { value: tc.od, formula: `${col}${rowNumD}/(${col}${rowNumA}+${col}${rowNumC}-${col}${rowNumB})`, style: 6 as const }
    }),
    {
      value: res.averageBulkSgOd ?? avgNums(trialComputed.map((tc) => tc.od), 3),
      formula: `AVERAGE(C${rowNumOd}:${lastTrialCol}${rowNumOd})`,
      style: 9
    }
  ]
  rows.push(rowOd)

  // Bulk SG (SSD)
  const rowNumSsd = rows.length + 1
  const rowSsd: (XlsxCell | string | number | null | undefined)[] = [
    { value: 'Bulk Specific Gravity (SSD basis)', style: 5 },
    { value: 'A / (A + C - B)', style: 5 },
    ...trialComputed.map((tc, idx) => {
      const col = colLetter(2 + idx)
      return { value: tc.ssd, formula: `${col}${rowNumA}/(${col}${rowNumA}+${col}${rowNumC}-${col}${rowNumB})`, style: 6 as const }
    }),
    {
      value: res.averageBulkSgSsd ?? avgNums(trialComputed.map((tc) => tc.ssd), 3),
      formula: `AVERAGE(C${rowNumSsd}:${lastTrialCol}${rowNumSsd})`,
      style: 9
    }
  ]
  rows.push(rowSsd)

  // Apparent SG
  const rowNumApp = rows.length + 1
  const rowApp: (XlsxCell | string | number | null | undefined)[] = [
    { value: 'Apparent Specific Gravity', style: 5 },
    { value: 'D / (D + C - B)', style: 5 },
    ...trialComputed.map((tc, idx) => {
      const col = colLetter(2 + idx)
      return { value: tc.app, formula: `${col}${rowNumD}/(${col}${rowNumD}+${col}${rowNumC}-${col}${rowNumB})`, style: 6 as const }
    }),
    {
      value: res.averageApparentSg ?? avgNums(trialComputed.map((tc) => tc.app), 3),
      formula: `AVERAGE(C${rowNumApp}:${lastTrialCol}${rowNumApp})`,
      style: 9
    }
  ]
  rows.push(rowApp)

  // Water Absorption (%)
  const rowNumAbs = rows.length + 1
  const rowAbs: (XlsxCell | string | number | null | undefined)[] = [
    { value: 'Water Absorption (%)', style: 9 },
    { value: '((A - D) / D) * 100', style: 9 },
    ...trialComputed.map((tc, idx) => {
      const col = colLetter(2 + idx)
      return { value: tc.abs, formula: `((${col}${rowNumA}-${col}${rowNumD})/${col}${rowNumD})*100`, style: 9 as const }
    }),
    {
      value: res.averageWaterAbsorptionPct ?? avgNums(trialComputed.map((tc) => tc.abs), 2),
      formula: `AVERAGE(C${rowNumAbs}:${lastTrialCol}${rowNumAbs})`,
      style: 9
    }
  ]
  rows.push(rowAbs)

  rows.push([])
  rows.push([
    { value: 'Prepared by:', style: 2 },
    { value: raw.preparedBy || raw.technicianName || row.technician_name || '—', style: 5 },
    { value: 'Checked by:', style: 2 },
    { value: raw.checkedBy || '—', style: 5 },
    { value: 'Approved by:', style: 2 },
    { value: raw.approvedBy || AGG_FA_SG_DOC_META.approvedBy, style: 5 }
  ])

  const merges = [
    'A1:D1',
    `A3:${meanCol}3`,
    `A4:${meanCol}4`,
    'B5:C5',
    'E5:F5',
    'B6:C6',
    'E6:F6',
    'B7:C7',
    'E7:F7',
    'B8:C8',
    'E8:F8',
    'B9:C9',
    'E9:F9'
  ]

  const cols = [46, 20]
  for (let i = 0; i < nTrials; i++) cols.push(16)
  cols.push(18)

  return {
    name: sheetName,
    columns: cols,
    merges,
    rows
  }
}

export function buildGeneralSummarySheet(
  records: { row: AggSgDbRow; raw: CoarseAggSgRawInput | FineAggSgRawInput; res: AggregateSgResult }[],
  labHeading = 'LABORATORY'
): XlsxSheet {
  const rows: (XlsxCell | string | number | null | undefined)[][] = []

  const allFine = records.length > 0 && records.every((r) => r.res.kind === 'FINE')
  const allCoarse = records.length > 0 && records.every((r) => r.res.kind === 'COARSE')
  const summaryForm = allFine
    ? AGG_FA_SG_DOC_META.formCode
    : allCoarse
      ? AGG_SG_DOC_META.formCode
      : `${AGG_SG_DOC_META.formCode} / ${AGG_FA_SG_DOC_META.formCode}`

  // Row 1: Header Banner
  rows.push([
    { value: labHeading, style: 1 },
    null,
    null,
    null,
    { value: `FORM: ${summaryForm}`, style: 2 },
    { value: 'SUMMARY REPORT', style: 2 }
  ])

  // Row 2: Title
  rows.push([
    { value: 'SUMMARY OF AGGREGATE SPECIFIC GRAVITY & WATER ABSORPTION RESULTS', style: 3 }
  ])

  // Blank
  rows.push([])

  // Table Header
  rows.push([
    { value: 'Sample Reference', style: 4 },
    { value: 'Source / Quarry', style: 4 },
    { value: 'Material Description', style: 4 },
    { value: 'Method', style: 4 },
    { value: 'Bulk SG (OD)', style: 4 },
    { value: 'Bulk SG (SSD)', style: 4 },
    { value: 'Apparent SG', style: 4 },
    { value: 'Water Absorption (%)', style: 4 },
    { value: 'Standard Compliance', style: 4 }
  ])

  records.forEach((rec) => {
    const isCoarse = rec.res.kind === 'COARSE'
    const fineRaw = rec.raw as FineAggSgRawInput
    const coarseRaw = rec.raw as CoarseAggSgRawInput
    const methodStr = isCoarse
      ? (coarseRaw.method === 'VESSEL' ? 'Vessel' : 'Wire Basket')
      : 'Pycnometer (AASHTO T 84)'
    const sourceStr = isCoarse ? (coarseRaw.source || '—') : (fineRaw.source || '—')
    const descStr = isCoarse
      ? (coarseRaw.materialDescription || rec.row.sample_reference)
      : (fineRaw.materialDescription || fineRaw.sampleDescription || rec.row.sample_reference)
    const abs = rec.res.averageWaterAbsorptionPct

    rows.push([
      { value: rec.row.sample_reference, style: 5 },
      { value: sourceStr, style: 5 },
      { value: descStr, style: 5 },
      { value: methodStr, style: 5 },
      { value: rec.res.averageBulkSgOd != null ? rec.res.averageBulkSgOd : '—', style: 6 },
      { value: rec.res.averageBulkSgSsd != null ? rec.res.averageBulkSgSsd : '—', style: 6 },
      { value: rec.res.averageApparentSg != null ? rec.res.averageApparentSg : '—', style: 6 },
      { value: abs != null ? abs : '—', style: 6 },
      { value: abs != null && abs <= 2.5 ? 'PASS (<= 2.5%)' : (abs != null ? 'EVALUATE (> 2.5%)' : 'COMPLETE'), style: 5 }
    ])
  })

  // Signatures
  rows.push([])
  rows.push([
    { value: 'Summary Prepared By: Laboratory Quality Staff', style: 5 },
    null,
    null,
    null,
    { value: `Approved By: ${AGG_SG_DOC_META.approvedBy}`, style: 2 }
  ])

  return {
    name: 'GENERAL SUMMARY',
    columns: [22, 20, 26, 24, 16, 16, 16, 22, 22],
    merges: ['A1:D1', 'A2:I2'],
    rows
  }
}

export function generateAggSgXlsxBuffer(
  records: { row: AggSgDbRow; raw: CoarseAggSgRawInput | FineAggSgRawInput; res: AggregateSgResult }[],
  labHeading = 'LABORATORY'
): Buffer {
  const sheets: XlsxSheet[] = []

  // Always include General Summary as first sheet
  sheets.push(buildGeneralSummarySheet(records, labHeading))

  // Add individual sheets for each test (both Fine HEL/TF/3-B and Coarse HEL/TF/2-B)
  records.forEach((rec, idx) => {
    if (rec.res.kind === 'FINE') {
      sheets.push(buildFineSgSheet(rec.row, rec.raw as FineAggSgRawInput, rec.res, idx, records.length, labHeading))
    } else {
      sheets.push(buildCoarseSgSheet(rec.row, rec.raw as CoarseAggSgRawInput, rec.res, idx, labHeading))
    }
  })

  return buildXlsxWorkbook(sheets)
}

export function exportAggSgXlsx(
  db: Db,
  actor: SessionUser,
  targetPath: string,
  opts: { id?: number; projectId?: number }
): { filePath: string; testsCount: number; sheetsCount: number } {
  const dbRows = loadAggSgTests(db, actor, opts)
  const records = dbRows.map((r) => {
    const { raw, res } = resolveSgData(r)
    return { row: r, raw, res }
  })

  const labHeading = getActiveLaboratoryProfile(db).name.toUpperCase()
  const buf = generateAggSgXlsxBuffer(records, labHeading)
  writeFileSync(targetPath, buf)

  const sheetsCount = 1 + records.length
  const hasOnlyFine = records.length > 0 && records.every((r) => r.res.kind === 'FINE')

  audit(db, {
    userId: actor.id,
    username: actor.username,
    action: 'LAB_AGG_SG_EXPORTED_XLSX',
    entityType: 'laboratory_tests',
    entityId: opts.id ?? opts.projectId ?? 0,
    projectId: dbRows[0]?.project_id,
    testId: opts.id,
    newValue: {
      targetPath,
      testsCount: records.length,
      sheetsCount,
      formCode: hasOnlyFine ? AGG_FA_SG_DOC_META.formCode : AGG_SG_DOC_META.formCode,
      standard: hasOnlyFine ? AGG_FA_SG_DOC_META.standard : AGG_SG_DOC_META.standard
    }
  })

  return {
    filePath: targetPath,
    testsCount: records.length,
    sheetsCount
  }
}
