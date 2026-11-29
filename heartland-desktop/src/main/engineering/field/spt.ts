import type { FieldCalculationOutput, SptRawInput, SptResult } from '@shared/field'
import type { ValidationIssue } from '@shared/lab'
import { computeSptWorkbook, computeSptExcelRow, hydrateSptExcelRows, SPT_FOUNDATION_WIDTHS } from '@shared/sptMath'
import { round } from '../lab/moisture'

export function calculateSpt(input: SptRawInput, engineVersion: string): FieldCalculationOutput<SptResult> {
  // If Excel mode or multiple Excel rows supplied, use workbook engine
  if (input.entryMode === 'HEARTLAND_EXCEL' || (input.excelRows && input.excelRows.length > 0)) {
    const { result, validation } = computeSptWorkbook(input)
    return {
      engineVersion,
      results: result,
      units: {
        depthFromM: 'm',
        depthToM: 'm',
        testDrivePenetrationMm: 'mm',
        totalPenetrationMm: 'mm',
        measuredN: 'blows/300mm',
        n60: 'blows/300mm'
      },
      validation
    }
  }

  // Legacy single drive path (100% backwards compatible)
  const validation: ValidationIssue[] = []

  const testDrivePenetrationMm = round(input.increment1PenetrationMm + input.increment2PenetrationMm, 1)
  const totalPenetrationMm = round(input.seatingPenetrationMm + testDrivePenetrationMm, 1)
  const depthToM = round(input.depthFromM + totalPenetrationMm / 1000, 3)
  const measuredN = input.increment1Blows + input.increment2Blows

  const refusal =
    input.seatingBlows >= 50 ||
    input.increment1Blows >= 50 ||
    input.increment2Blows >= 50 ||
    measuredN >= 100 ||
    testDrivePenetrationMm < 300

  if (refusal) {
    validation.push({
      severity: 'warning',
      field: 'increment2Blows',
      message: `Refusal / incomplete test drive (${measuredN} blows over ${testDrivePenetrationMm} mm); record blow counts per increment directly`
    })
  }

  let n60: number | null = null
  let correctionApplied = false
  let correctionNote = ''

  if (refusal) {
    correctionNote = 'Refusal criteria reached; N60 correction is not applied to incomplete drives.'
  } else if (input.energyRatioPct != null) {
    const cb = input.cbFactor ?? 1
    const cs = input.csFactor ?? 1
    const cr = input.crFactor ?? 1
    n60 = round(measuredN * (input.energyRatioPct / 60) * cb * cs * cr, 1)
    correctionApplied = true
    correctionNote = `N60 computed using ER = ${input.energyRatioPct}%, Cb = ${cb}, Cs = ${cs}, Cr = ${cr}.`
  } else {
    correctionNote = 'Measured N reported only; hammer energy ratio (ER%) was not supplied, so N60 is omitted.'
  }

  // Attach hydrated Excel rows for UI & reporting
  const hydratedInputs = hydrateSptExcelRows(input)
  const excelRows = hydratedInputs.map((rowIn, idx) => computeSptExcelRow(rowIn, idx, input.bhNo || 'BH-01'))

  let minQall: number | null = null
  let maxQall: number | null = null
  excelRows.forEach((r) => {
    for (const b of SPT_FOUNDATION_WIDTHS) {
      const q = r.qall[b]
      if (q != null) {
        if (minQall == null || q < minQall) minQall = q
        if (maxQall == null || q > maxQall) maxQall = q
      }
    }
  })

  return {
    engineVersion,
    results: {
      depthFromM: round(input.depthFromM, 3),
      depthToM,
      seatingBlows: input.seatingBlows,
      seatingPenetrationMm: round(input.seatingPenetrationMm, 1),
      testDrivePenetrationMm,
      totalPenetrationMm,
      measuredN,
      refusal,
      n60,
      correctionApplied,
      correctionNote,
      excelRows,
      boreholeCount: 1,
      minQallKpa: minQall,
      maxQallKpa: maxQall
    },
    units: {
      depthFromM: 'm',
      depthToM: 'm',
      testDrivePenetrationMm: 'mm',
      totalPenetrationMm: 'mm',
      measuredN: 'blows/300mm',
      n60: 'blows/300mm'
    },
    validation
  }
}
