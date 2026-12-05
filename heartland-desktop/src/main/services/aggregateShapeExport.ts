import { writeFileSync } from 'node:fs'
import type { Db } from '../db/database'
import type {
  ElongationRawInput,
  FlakinessRawInput,
  ShapeFractionRowInput,
  ShapeIndexResult
} from '@shared/aggregates'
import {
  AGG_SHAPE_DOC_META,
  BS812_ELONGATION_FRACTIONS,
  BS812_FLAKINESS_FRACTIONS
} from '@shared/aggregates'
import { calculateElongation, calculateFlakiness } from '../engineering/lab/aggregates'
import type { SessionUser } from '@shared/types'
import { AppError } from './errors'
import { assertReadProject } from './access'
import { audit } from './audit'
import { getActiveLaboratoryProfile } from './laboratoryProfiles'
import { buildXlsxWorkbook, type XlsxCell, type XlsxSheet } from './xlsxWriter'

export interface AggShapeDbRow {
  id: number
  project_id: number
  project_reference: string
  project_name: string
  client_name: string
  sample_reference: string
  test_reference: string
  test_type_code: 'CA_FLAKINESS' | 'CA_ELONGATION' | string
  test_date: string | null
  technician_name: string | null
  status: string
  raw_json: string | null
  results_json: string | null
}

function defaultFiFractions(): ShapeFractionRowInput[] {
  return BS812_FLAKINESS_FRACTIONS.map((f) => ({
    fractionLabel: `${f.passingMm}–${f.retainedMm} mm`,
    sieveRangeMm: `${f.passingMm} / ${f.retainedMm}`,
    passingMm: f.passingMm,
    retainedMm: f.retainedMm,
    gaugeDimensionMm: f.slotWidthMm,
    fractionMassG: 0,
    gaugeMassG: 0
  }))
}

function defaultEiFractions(): ShapeFractionRowInput[] {
  return BS812_ELONGATION_FRACTIONS.map((f) => ({
    fractionLabel: `${f.passingMm}–${f.retainedMm} mm`,
    sieveRangeMm: `${f.passingMm} / ${f.retainedMm}`,
    passingMm: f.passingMm,
    retainedMm: f.retainedMm,
    gaugeDimensionMm: f.pinGapMm,
    fractionMassG: 0,
    gaugeMassG: 0
  }))
}

function parseSieveRange(sieveRangeMm: string): { passing: number | null; retained: number | null } {
  const parts = sieveRangeMm.split(/[/\-–—]/).map((s) => Number(s.replace(/[^\d.]/g, '')))
  if (parts.length >= 2 && Number.isFinite(parts[0]) && parts[0] > 0 && Number.isFinite(parts[1]) && parts[1] > 0) {
    return { passing: parts[0], retained: parts[1] }
  }
  return { passing: null, retained: null }
}

function loadAggShapeTests(db: Db, actor: SessionUser, opts: { id?: number; projectId?: number }): AggShapeDbRow[] {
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
         WHERE lt.id = ? AND lt.test_type_code IN ('CA_FLAKINESS', 'CA_ELONGATION')`
      )
      .get(opts.id) as unknown as AggShapeDbRow | undefined

    if (!row) throw new AppError('NOT_FOUND', 'Flakiness / Elongation test record not found')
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
       WHERE lt.project_id = ? AND lt.test_type_code IN ('CA_FLAKINESS', 'CA_ELONGATION')
       ORDER BY lt.id ASC`
    )
    .all(opts.projectId) as unknown as AggShapeDbRow[]

  if (rows.length === 0) {
    throw new AppError('NOT_FOUND', 'No Flakiness / Elongation test records found for this project')
  }
  return rows
}

function resolveShapeData(row: AggShapeDbRow): {
  raw: FlakinessRawInput | ElongationRawInput
  res: ShapeIndexResult
} {
  const isElong = row.test_type_code === 'CA_ELONGATION'
  const fallback: FlakinessRawInput | ElongationRawInput = {
    observations: '',
    projectName: row.project_name,
    clientName: row.client_name,
    sampleReference: row.sample_reference,
    testingDate: row.test_date ?? '',
    technicianName: row.technician_name ?? '',
    fractions: isElong ? defaultEiFractions() : defaultFiFractions(),
    companionFractions: isElong ? defaultFiFractions() : defaultEiFractions()
  }

  let raw = fallback
  if (row.raw_json) {
    try {
      raw = JSON.parse(row.raw_json) as FlakinessRawInput | ElongationRawInput
    } catch {
      raw = fallback
    }
  }

  let res: ShapeIndexResult
  if (row.results_json) {
    try {
      res = JSON.parse(row.results_json) as ShapeIndexResult
    } catch {
      res = isElong ? calculateElongation(raw, '1.0.0').results : calculateFlakiness(raw, '1.0.0').results
    }
  } else {
    res = isElong ? calculateElongation(raw, '1.0.0').results : calculateFlakiness(raw, '1.0.0').results
  }

  return { raw, res }
}

interface NormalizedShapeRow {
  passingMm: number | string
  retainedMm: number | string
  hasNumericSieves: boolean
  fractionMassG: number
  pctFraction: number
  gaugeDimensionMm: number
  gaugeMassG: number
  otherMassG: number
}

function normalizeSectionRows(
  kind: 'FLAKINESS' | 'ELONGATION',
  rawRows: ShapeFractionRowInput[]
): {
  rows: NormalizedShapeRow[]
  subTotalMassG: number
  subTotalGaugeMassG: number
  exclMassG: number
  exclGaugeMassG: number
  indexPct: number | null
} {
  const source = rawRows.length > 0 ? rawRows : kind === 'FLAKINESS' ? defaultFiFractions() : defaultEiFractions()
  const subTotalMassG = Number(source.reduce((a, f) => a + Math.max(0, f.fractionMassG), 0).toFixed(1))
  const subTotalGaugeMassG = Number(source.reduce((a, f) => a + Math.max(0, f.gaugeMassG), 0).toFixed(1))

  const rows: NormalizedShapeRow[] = source.map((f, idx) => {
    const parsed = parseSieveRange(f.sieveRangeMm || f.fractionLabel)
    const passing = f.passingMm ?? parsed.passing
    const retained = f.retainedMm ?? parsed.retained
    const hasNumericSieves = passing != null && retained != null && passing > 0 && retained > 0
    const defaultDim =
      kind === 'FLAKINESS'
        ? (BS812_FLAKINESS_FRACTIONS[idx]?.slotWidthMm ?? 0)
        : hasNumericSieves
          ? Number((1.8 * 0.5 * (passing + retained)).toFixed(2))
          : (BS812_ELONGATION_FRACTIONS[idx]?.pinGapMm ?? 0)
    const dim = f.gaugeDimensionMm ?? defaultDim
    const pctExact = subTotalMassG > 0 ? (f.fractionMassG / subTotalMassG) * 100 : 0
    const pctFraction = Number(pctExact.toFixed(2))
    const otherMassG = Number(Math.max(0, f.fractionMassG - f.gaugeMassG).toFixed(1))

    return {
      passingMm: passing ?? f.fractionLabel,
      retainedMm: retained ?? (f.sieveRangeMm || '—'),
      hasNumericSieves,
      fractionMassG: Number(f.fractionMassG.toFixed(1)),
      pctFraction,
      gaugeDimensionMm: Number(dim.toFixed(2)),
      gaugeMassG: Number(f.gaugeMassG.toFixed(1)),
      otherMassG
    }
  })

  const included = rows.filter((r) => r.fractionMassG > 0 && r.pctFraction >= 5)
  const exclMassG =
    included.length > 0 ? Number(included.reduce((a, r) => a + r.fractionMassG, 0).toFixed(1)) : subTotalMassG
  const exclGaugeMassG =
    included.length > 0 ? Number(included.reduce((a, r) => a + r.gaugeMassG, 0).toFixed(1)) : subTotalGaugeMassG
  const indexPct = exclMassG > 0 ? Number(((exclGaugeMassG / exclMassG) * 100).toFixed(1)) : null

  return { rows, subTotalMassG, subTotalGaugeMassG, exclMassG, exclGaugeMassG, indexPct }
}

export function buildShapeSheet(
  row: AggShapeDbRow,
  raw: FlakinessRawInput | ElongationRawInput,
  res: ShapeIndexResult,
  sheetIndex: number,
  labHeading = 'LABORATORY'
): XlsxSheet {
  const sheetName = `${sheetIndex + 1}. FI EI ${row.sample_reference.replace(/[\\/*?:[\]]/g, '').slice(0, 16)}`
  const isElongPrimary = res.indexKind === 'ELONGATION'

  const fiRawRows = isElongPrimary
    ? (raw.companionFractions && raw.companionFractions.length > 0 ? raw.companionFractions : defaultFiFractions())
    : raw.fractions
  const eiRawRows = isElongPrimary
    ? raw.fractions
    : (raw.companionFractions && raw.companionFractions.length > 0 ? raw.companionFractions : defaultEiFractions())

  const fiTotalSample = isElongPrimary
    ? (raw.companionTotalSampleMassG ?? null)
    : (raw.totalSampleMassG ?? null)
  const eiTotalSample = isElongPrimary
    ? (raw.totalSampleMassG ?? null)
    : (raw.companionTotalSampleMassG ?? null)

  const fi = normalizeSectionRows('FLAKINESS', fiRawRows)
  const ei = normalizeSectionRows('ELONGATION', eiRawRows)

  const rows: (XlsxCell | string | number | null | undefined)[][] = []
  const merges: string[] = []

  // Row 1-4: Controlled Document Banner (HEL/TF/2-E)
  rows.push([
    null,
    { value: labHeading, style: 1 },
    null,
    null,
    null,
    { value: 'Document No:', style: 2 },
    { value: AGG_SHAPE_DOC_META.formCode, style: 2 }
  ])
  rows.push([
    null,
    null,
    null,
    null,
    null,
    { value: 'Rev. No:', style: 2 },
    { value: Number(AGG_SHAPE_DOC_META.revNo), style: 2 }
  ])
  rows.push([
    { value: 'SECTION:', style: 2 },
    { value: AGG_SHAPE_DOC_META.section, style: 2 },
    null,
    null,
    null,
    { value: 'Effective Date:', style: 2 },
    { value: AGG_SHAPE_DOC_META.effectiveDate, style: 2 }
  ])
  rows.push([
    { value: 'Issue No:', style: 2 },
    { value: Number(AGG_SHAPE_DOC_META.issueNo), style: 2 },
    null,
    null,
    null,
    { value: 'Revision Date:', style: 2 },
    { value: AGG_SHAPE_DOC_META.revisionDate, style: 2 }
  ])
  merges.push('A1:A2', 'B1:E2')

  // Row 5: Title
  rows.push([
    {
      value: `Flakiness Index (FI) & Elongation Index (EI)  REF: ${AGG_SHAPE_DOC_META.standardFi} / ${AGG_SHAPE_DOC_META.standardEi}`,
      style: 3
    }
  ])
  merges.push('A5:G5')

  // Rows 6-10: Metadata
  rows.push([
    { value: 'Project :', style: 2 },
    { value: raw.projectName || row.project_name, style: 5 }
  ])
  merges.push('B6:G6')

  rows.push([
    { value: 'Client :', style: 2 },
    { value: raw.clientName || row.client_name, style: 5 }
  ])
  merges.push('B7:G7')

  rows.push([
    { value: 'Sample Reference :', style: 2 },
    { value: raw.sampleReference || row.sample_reference, style: 5 },
    null,
    null,
    { value: 'Testing Date :', style: 2 },
    { value: raw.testingDate || row.test_date || '—', style: 5 }
  ])
  merges.push('B8:D8', 'F8:G8')

  rows.push([
    { value: 'Sampling Date :', style: 2 },
    { value: raw.samplingDate || '—', style: 5 },
    null,
    null,
    { value: 'Technician :', style: 2 },
    { value: raw.technicianName || row.technician_name || '—', style: 5 }
  ])
  merges.push('B9:D9', 'F9:G9')

  rows.push([
    { value: 'Sample Description :', style: 2 },
    { value: raw.sampleDescription || row.sample_reference, style: 5 },
    null,
    null,
    { value: 'Material Source :', style: 2 },
    { value: raw.materialSource || '—', style: 5 }
  ])
  merges.push('B10:D10', 'F10:G10')

  rows.push([])

  // Section I: Flakiness Index (FI)
  const fiTitleRow = rows.length + 1
  rows.push([{ value: 'I. Flakiness Index (FI)', style: 3 }])
  merges.push(`A${fiTitleRow}:G${fiTitleRow}`)

  const fiMassRow = rows.length + 1
  rows.push([
    { value: 'Total mass of sample', style: 2 },
    null,
    null,
    null,
    { value: fiTotalSample ?? (fi.subTotalMassG > 0 ? fi.subTotalMassG : null), style: 6 },
    { value: 'grams', style: 5 },
    null
  ])
  merges.push(`A${fiMassRow}:D${fiMassRow}`)

  const fiHdr1 = rows.length + 1
  const fiHdr2 = rows.length + 2
  rows.push([
    { value: 'Sieve size (mm)', style: 4 },
    null,
    { value: 'Total Mass (g)', style: 4 },
    { value: '% age Fraction', style: 4 },
    { value: 'Mass retained (g)', style: 4 },
    { value: 'Mass passing (grams)', style: 4 },
    null
  ])
  rows.push([
    { value: 'Passing', style: 4 },
    { value: 'Retained', style: 4 },
    null,
    null,
    null,
    { value: 'Slot width (mm)', style: 4 },
    { value: 'Passing (grams)', style: 4 }
  ])
  merges.push(
    `A${fiHdr1}:B${fiHdr1}`,
    `C${fiHdr1}:C${fiHdr2}`,
    `D${fiHdr1}:D${fiHdr2}`,
    `E${fiHdr1}:E${fiHdr2}`,
    `F${fiHdr1}:G${fiHdr1}`
  )

  const fiStartRow = rows.length + 1
  const fiEndRow = fiStartRow + fi.rows.length - 1
  const fiSubRow = fiEndRow + 1
  const fiExclRow = fiSubRow + 1
  const fiIndexRow = fiExclRow + 1

  fi.rows.forEach((r, idx) => {
    const rNum = fiStartRow + idx
    rows.push([
      { value: r.passingMm, style: 5 },
      { value: r.retainedMm, style: 5 },
      { value: r.fractionMassG, style: 6 },
      {
        value: r.pctFraction,
        formula: `IF($C$${fiSubRow}>0,(C${rNum}/$C$${fiSubRow})*100,0)`,
        style: r.fractionMassG > 0 && r.pctFraction < 5 ? 8 : 6
      },
      {
        value: r.otherMassG,
        formula: `C${rNum}-G${rNum}`,
        style: 6
      },
      { value: r.gaugeDimensionMm, style: 6 },
      { value: r.gaugeMassG, style: 6 }
    ])
  })

  // FI Sub-total
  rows.push([
    { value: 'Sub-total', style: 2 },
    null,
    {
      value: fi.subTotalMassG,
      formula: `SUM(C${fiStartRow}:C${fiEndRow})`,
      style: 6
    },
    {
      value: fi.subTotalMassG > 0 ? 100 : 0,
      formula: `SUM(D${fiStartRow}:D${fiEndRow})`,
      style: 6
    },
    null,
    null,
    {
      value: fi.subTotalGaugeMassG,
      formula: `SUM(G${fiStartRow}:G${fiEndRow})`,
      style: 6
    }
  ])
  merges.push(`A${fiSubRow}:B${fiSubRow}`)

  // FI Excluding % age Fraction <5%
  rows.push([
    { value: 'Excluding % age Fraction <5%', style: 2 },
    null,
    {
      value: fi.exclMassG,
      formula: `SUMIF(D${fiStartRow}:D${fiEndRow},">=5",C${fiStartRow}:C${fiEndRow})`,
      style: 6
    },
    null,
    null,
    null,
    {
      value: fi.exclGaugeMassG,
      formula: `SUMIF(D${fiStartRow}:D${fiEndRow},">=5",G${fiStartRow}:G${fiEndRow})`,
      style: 6
    }
  ])
  merges.push(`A${fiExclRow}:B${fiExclRow}`)

  // Flakiness Index (FI)
  rows.push([
    { value: 'Flakiness Index (FI)', style: 9 },
    null,
    null,
    {
      value: fi.indexPct,
      formula: `IF(C${fiExclRow}>0,(G${fiExclRow}/C${fiExclRow})*100,0)`,
      style: 9
    },
    null,
    { value: '%', style: 9 },
    null
  ])
  merges.push(`A${fiIndexRow}:C${fiIndexRow}`, `D${fiIndexRow}:E${fiIndexRow}`, `F${fiIndexRow}:G${fiIndexRow}`)

  rows.push([])

  // Section II: Elongation Index (EI)
  const eiTitleRow = rows.length + 1
  rows.push([{ value: 'II. Elongation Index (EI)', style: 3 }])
  merges.push(`A${eiTitleRow}:G${eiTitleRow}`)

  const eiMassRow = rows.length + 1
  rows.push([
    { value: 'Total mass of sample', style: 2 },
    null,
    null,
    null,
    { value: eiTotalSample ?? (ei.subTotalMassG > 0 ? ei.subTotalMassG : null), style: 6 },
    { value: 'grams', style: 5 },
    null
  ])
  merges.push(`A${eiMassRow}:D${eiMassRow}`)

  const eiHdr1 = rows.length + 1
  const eiHdr2 = rows.length + 2
  rows.push([
    { value: 'Sieve size (mm)', style: 4 },
    null,
    { value: 'Total Mass (g)', style: 4 },
    { value: '% age Fraction', style: 4 },
    { value: 'Mass retained (g)', style: 4 },
    { value: 'Mass passing (grams)', style: 4 },
    null
  ])
  rows.push([
    { value: 'Passing', style: 4 },
    { value: 'Retained', style: 4 },
    null,
    null,
    null,
    { value: 'Gap between pins of length gauge (mm)', style: 4 },
    { value: 'Passing (grams)', style: 4 }
  ])
  merges.push(
    `A${eiHdr1}:B${eiHdr1}`,
    `C${eiHdr1}:C${eiHdr2}`,
    `D${eiHdr1}:D${eiHdr2}`,
    `E${eiHdr1}:E${eiHdr2}`,
    `F${eiHdr1}:G${eiHdr1}`
  )

  const eiStartRow = rows.length + 1
  const eiEndRow = eiStartRow + ei.rows.length - 1
  const eiSubRow = eiEndRow + 1
  const eiExclRow = eiSubRow + 1
  const eiIndexRow = eiExclRow + 1

  ei.rows.forEach((r, idx) => {
    const rNum = eiStartRow + idx
    rows.push([
      { value: r.passingMm, style: 5 },
      { value: r.retainedMm, style: 5 },
      { value: r.fractionMassG, style: 6 },
      {
        value: r.pctFraction,
        formula: `IF($C$${eiSubRow}>0,(C${rNum}/$C$${eiSubRow})*100,0)`,
        style: r.fractionMassG > 0 && r.pctFraction < 5 ? 8 : 6
      },
      { value: r.gaugeMassG, style: 6 },
      r.hasNumericSieves
        ? { value: r.gaugeDimensionMm, formula: `1.8*0.5*(A${rNum}+B${rNum})`, style: 6 }
        : { value: r.gaugeDimensionMm, style: 6 },
      {
        value: r.otherMassG,
        formula: `C${rNum}-E${rNum}`,
        style: 6
      }
    ])
  })

  // EI Sub-total
  rows.push([
    { value: 'Sub-total', style: 2 },
    null,
    {
      value: ei.subTotalMassG,
      formula: `SUM(C${eiStartRow}:C${eiEndRow})`,
      style: 6
    },
    {
      value: ei.subTotalMassG > 0 ? 100 : 0,
      formula: `SUM(D${eiStartRow}:D${eiEndRow})`,
      style: 6
    },
    {
      value: ei.subTotalGaugeMassG,
      formula: `SUM(E${eiStartRow}:E${eiEndRow})`,
      style: 6
    },
    null,
    {
      value: Number((ei.subTotalMassG - ei.subTotalGaugeMassG).toFixed(1)),
      formula: `SUM(G${eiStartRow}:G${eiEndRow})`,
      style: 6
    }
  ])
  merges.push(`A${eiSubRow}:B${eiSubRow}`)

  // EI Excluding % age Fraction <5%
  rows.push([
    { value: 'Excluding % age Fraction <5%', style: 2 },
    null,
    {
      value: ei.exclMassG,
      formula: `SUMIF(D${eiStartRow}:D${eiEndRow},">=5",C${eiStartRow}:C${eiEndRow})`,
      style: 6
    },
    null,
    {
      value: ei.exclGaugeMassG,
      formula: `SUMIF(D${eiStartRow}:D${eiEndRow},">=5",E${eiStartRow}:E${eiEndRow})`,
      style: 6
    },
    null,
    null
  ])
  merges.push(`A${eiExclRow}:B${eiExclRow}`)

  // Elongation Index (EI)
  rows.push([
    { value: 'Elongation Index (EI)', style: 9 },
    null,
    null,
    {
      value: ei.indexPct,
      formula: `IF(C${eiExclRow}>0,(E${eiExclRow}/C${eiExclRow})*100,0)`,
      style: 9
    },
    null,
    { value: '%', style: 9 },
    null
  ])
  merges.push(`A${eiIndexRow}:C${eiIndexRow}`, `D${eiIndexRow}:E${eiIndexRow}`, `F${eiIndexRow}:G${eiIndexRow}`)

  rows.push([])

  // Signatures Row
  const sigRow = rows.length + 1
  rows.push([
    { value: `Prepared by: ${raw.preparedBy || raw.technicianName || row.technician_name || '—'}`, style: 5 },
    null,
    null,
    { value: `Checked by: ${raw.checkedBy || '—'}`, style: 5 },
    null,
    null,
    { value: `Approved by: ${raw.approvedBy || AGG_SHAPE_DOC_META.approvedBy}`, style: 5 }
  ])
  merges.push(`A${sigRow}:B${sigRow}`, `D${sigRow}:E${sigRow}`)

  return {
    name: sheetName.slice(0, 31),
    columns: [16, 16, 16, 18, 18, 26, 18],
    merges,
    rows
  }
}

export function buildShapeSummarySheet(
  records: { row: AggShapeDbRow; raw: FlakinessRawInput | ElongationRawInput; res: ShapeIndexResult }[],
  labHeading = 'LABORATORY'
): XlsxSheet {
  const rows: (XlsxCell | string | number | null | undefined)[][] = []

  rows.push([
    { value: labHeading, style: 1 },
    null,
    null,
    null,
    { value: `FORM: ${AGG_SHAPE_DOC_META.formCode}`, style: 2 },
    { value: 'SUMMARY', style: 2 }
  ])
  rows.push([{ value: 'SUMMARY OF COARSE AGGREGATE FLAKINESS (FI) & ELONGATION (EI) RESULTS', style: 3 }])
  rows.push([])
  rows.push([
    { value: 'Test Ref', style: 4 },
    { value: 'Sample Reference', style: 4 },
    { value: 'Material Description', style: 4 },
    { value: 'Source / Quarry', style: 4 },
    { value: 'Flakiness Index FI (%)', style: 4 },
    { value: 'Elongation Index EI (%)', style: 4 },
    { value: 'Approved By', style: 4 }
  ])

  for (const rec of records) {
    const isElong = rec.res.indexKind === 'ELONGATION'
    const fiPct = isElong ? (rec.res.companionResult?.indexPct ?? null) : rec.res.indexPct
    const eiPct = isElong ? rec.res.indexPct : (rec.res.companionResult?.indexPct ?? null)
    rows.push([
      { value: rec.row.test_reference, style: 5 },
      { value: rec.raw.sampleReference || rec.row.sample_reference, style: 5 },
      { value: rec.raw.sampleDescription || rec.row.sample_reference, style: 5 },
      { value: rec.raw.materialSource || '—', style: 5 },
      { value: fiPct, style: 6 },
      { value: eiPct, style: 6 },
      { value: rec.raw.approvedBy || AGG_SHAPE_DOC_META.approvedBy, style: 5 }
    ])
  }

  return {
    name: 'GENERAL SUMMARY',
    columns: [16, 20, 26, 20, 22, 22, 24],
    merges: ['A1:D1', 'A2:G2'],
    rows
  }
}

export function generateAggShapeXlsxBuffer(
  records: { row: AggShapeDbRow; raw: FlakinessRawInput | ElongationRawInput; res: ShapeIndexResult }[],
  labHeading = 'LABORATORY'
): Buffer {
  const sheets: XlsxSheet[] = [buildShapeSummarySheet(records, labHeading)]
  records.forEach((rec, idx) => {
    sheets.push(buildShapeSheet(rec.row, rec.raw, rec.res, idx, labHeading))
  })
  return buildXlsxWorkbook(sheets)
}

export function exportAggShapeXlsx(
  db: Db,
  actor: SessionUser,
  targetPath: string,
  opts: { id?: number; projectId?: number }
): { filePath: string; testsCount: number; sheetsCount: number } {
  const dbRows = loadAggShapeTests(db, actor, opts)
  const records = dbRows.map((r) => {
    const { raw, res } = resolveShapeData(r)
    return { row: r, raw, res }
  })

  const labHeading = getActiveLaboratoryProfile(db).name.toUpperCase()
  const buf = generateAggShapeXlsxBuffer(records, labHeading)
  writeFileSync(targetPath, buf)

  const sheetsCount = 1 + records.length

  audit(db, {
    userId: actor.id,
    username: actor.username,
    action: 'LAB_AGG_SHAPE_EXPORTED_XLSX',
    entityType: 'laboratory_tests',
    entityId: opts.id ?? opts.projectId ?? 0,
    projectId: dbRows[0]?.project_id,
    testId: opts.id,
    newValue: {
      targetPath,
      testsCount: records.length,
      sheetsCount,
      formCode: AGG_SHAPE_DOC_META.formCode,
      standard: AGG_SHAPE_DOC_META.standardFi
    }
  })

  return {
    filePath: targetPath,
    testsCount: records.length,
    sheetsCount
  }
}
