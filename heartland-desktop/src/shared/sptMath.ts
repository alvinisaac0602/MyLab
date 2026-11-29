/**
 * HEARTLAND ENGINEERING SERVICES LABORATORY
 * Standard Penetration Test (ASTM D1586) & Allowable Bearing Capacity Engine
 * Controlled Test Form: HLE/TF/FD/06 (Issue 1, Rev. 01)
 *
 * Implements Bowles (1996) / Meyerhof (1965) Allowable Bearing Capacity:
 *   - Overburden & apparatus corrections: CER = CN * ƞ1 * ƞ2 * ƞ3 * ƞ4
 *   - Energy-corrected N: N55 = N * CER
 *   - Foundation widths B = [1, 2, 3, 4, 5, 6, 7] m
 *   - Depth factor: Kd = 1 + 0.33 * (D / B), Actual Kd = min(1.33, Kd)
 *   - Bowles Allowable Bearing Capacity (Qall, 25mm settlement):
 *       B = 1m:  Qall = 20 * N55 * 1.33 = 26.6 * N55
 *       B > 1m:  Qall = 12.5 * N55 * 1.33 * ((B + 0.3) / B)^2
 *   - Exact factor multipliers (matching official HLE/TF/FD/06 sheets):
 *       B=1: 26.600000
 *       B=2: 21.986250  (from 12.5 * 1.7589)
 *       B=3: 20.116250  (from 12.5 * 1.6093)
 *       B=4: 19.212500  (from 12.5 * 1.5370)
 *       B=5: 18.680000  (from 12.5 * 1.4944)
 *       B=6: 18.328750  (from 12.5 * 1.4663)
 *       B=7: 18.080000  (from 12.5 * 1.4464)
 */

import {
  SPT_DOC_META,
  SPT_FOUNDATION_WIDTHS,
  type SptExcelRowInput,
  type SptExcelRowResult,
  type SptKdResultItem,
  type SptRawInput,
  type SptResult
} from './field'
import type { ValidationIssue } from './lab'

export { SPT_DOC_META, SPT_FOUNDATION_WIDTHS }

/** Exact Bowles width coefficients matching HLE/TF/FD/06 */
export const SPT_WIDTH_COEFFICIENTS: Record<number, number> = {
  1: 26.6,
  2: 21.98625,
  3: 20.11625,
  4: 19.2125,
  5: 18.68,
  6: 18.32875,
  7: 18.08
}

/** Column factor ratios ((B+0.3)/B)^2 * 1.33 */
export const SPT_COLUMN_FACTORS: Record<number, number> = {
  2: 1.7589,
  3: 1.6093,
  4: 1.537,
  5: 1.4944,
  6: 1.4663,
  7: 1.4464
}

export function roundSpt(val: number, decimals = 4): number {
  const factor = 10 ** decimals
  return Math.round((val + Number.EPSILON) * factor) / factor
}

/**
 * Parses blow counts text:
 * Examples:
 *   "4,5,7"   -> seating: 4, drive1: 5, drive2: 7, measuredN: 12, refusal: false
 *   "5,8,39"  -> seating: 5, drive1: 8, drive2: 39, measuredN: 47, refusal: false
 *   "30,R,R"  -> seating: 30, drive1: null, drive2: null, measuredN: 60, refusal: true
 *   "R,R,R"   -> seating: null, drive1: null, drive2: null, measuredN: 60, refusal: true
 *   "R"       -> seating: null, drive1: null, drive2: null, measuredN: 100, refusal: true
 */
export function parseSptBlowsText(
  blowsText: string,
  explicitN?: number | null
): {
  seatingBlows: number | null
  driveBlows1: number | null
  driveBlows2: number | null
  measuredN: number
  isRefusal: boolean
} {
  const clean = blowsText.trim().toUpperCase()

  if (explicitN != null && explicitN > 0) {
    const isRefusal = explicitN >= 50 || clean.includes('R')
    const parts = clean.split(/[,\s/]+/).map((s) => s.trim())
    const b0 = parts[0] && !isNaN(Number(parts[0])) ? Number(parts[0]) : null
    const b1 = parts[1] && !isNaN(Number(parts[1])) ? Number(parts[1]) : null
    const b2 = parts[2] && !isNaN(Number(parts[2])) ? Number(parts[2]) : null
    return {
      seatingBlows: b0,
      driveBlows1: b1,
      driveBlows2: b2,
      measuredN: explicitN,
      isRefusal
    }
  }

  if (clean === 'R') {
    return {
      seatingBlows: null,
      driveBlows1: null,
      driveBlows2: null,
      measuredN: 100,
      isRefusal: true
    }
  }

  const parts = clean.split(/[,\s/]+/).map((s) => s.trim())

  if (parts.length === 3) {
    const p0 = parts[0]
    const p1 = parts[1]
    const p2 = parts[2]

    const b0 = p0 === 'R' ? 50 : Number(p0)
    const b1 = p1 === 'R' ? 50 : Number(p1)
    const b2 = p2 === 'R' ? 50 : Number(p2)

    const isRefusal = p0 === 'R' || p1 === 'R' || p2 === 'R' || (b1 + b2 >= 50)

    let measuredN: number
    if (p1 === 'R' && p2 === 'R') {
      measuredN = 60
    } else if (p1 === 'R' || p2 === 'R') {
      measuredN = 50
    } else if (!isNaN(b1) && !isNaN(b2)) {
      measuredN = b1 + b2
    } else {
      measuredN = 50
    }

    return {
      seatingBlows: isNaN(b0) ? null : b0,
      driveBlows1: p1 === 'R' ? null : isNaN(b1) ? null : b1,
      driveBlows2: p2 === 'R' ? null : isNaN(b2) ? null : b2,
      measuredN,
      isRefusal
    }
  }

  const numeric = Number(clean)
  if (!isNaN(numeric) && numeric > 0) {
    return {
      seatingBlows: null,
      driveBlows1: null,
      driveBlows2: null,
      measuredN: numeric,
      isRefusal: numeric >= 50
    }
  }

  return {
    seatingBlows: null,
    driveBlows1: null,
    driveBlows2: null,
    measuredN: 0,
    isRefusal: false
  }
}

/** Standard SPT soil consistency descriptor */
export function deriveSoilConsistency(measuredN: number): string {
  if (measuredN < 2) return 'Very Loose'
  if (measuredN <= 4) return 'Loose'
  if (measuredN <= 8) return 'Medium Dense'
  if (measuredN <= 15) return 'Stiff'
  if (measuredN <= 30) return 'Very Stiff'
  if (measuredN <= 50) return 'Dense'
  return 'Very Dense'
}

/**
 * Calculates a single SPT row with Bowles allowable bearing capacity
 * across widths 1..7 m and depth-adjusted Kd analysis.
 */
export function computeSptExcelRow(
  input: SptExcelRowInput,
  rowIndex: number,
  fallbackBhNo = 'BH-01'
): SptExcelRowResult {
  const bhNo = input.bhNo?.trim() || fallbackBhNo
  const parsed = parseSptBlowsText(input.blowsText, input.measuredN)
  const measuredN = parsed.measuredN
  const soilConsistency = input.soilConsistency?.trim() || deriveSoilConsistency(measuredN)

  const cn = input.cn != null && input.cn > 0 ? input.cn : 1.0
  const eta1 = input.eta1 != null && input.eta1 > 0 ? input.eta1 : 0.91
  const eta2 = input.eta2 != null && input.eta2 > 0 ? input.eta2 : 0.75
  const eta3 = input.eta3 != null && input.eta3 > 0 ? input.eta3 : 1.0
  const eta4 = input.eta4 != null && input.eta4 > 0 ? input.eta4 : 1.0

  const cer = roundSpt(cn * eta1 * eta2 * eta3 * eta4, 4)
  const n55 = roundSpt(measuredN * cer, 4)

  const qall: Record<number, number> = {}
  const kdAnalysis: Record<number, SptKdResultItem> = {}

  for (const b of SPT_FOUNDATION_WIDTHS) {
    // Standard Design Qall for foundation width B
    const coeff = SPT_WIDTH_COEFFICIENTS[b] ?? 18.08
    qall[b] = roundSpt(n55 * coeff, 4)

    // Detailed Depth-Adjusted Analysis (Upper Table)
    const kd = roundSpt(1 + 0.33 * (input.depthFromM / b), 4)
    const actualKd = roundSpt(Math.min(1.33, kd), 4)

    let qn: number
    if (b === 1) {
      qn = roundSpt(20 * n55 * actualKd, 4)
    } else {
      const bFactor = ((b + 0.3) / b) ** 2
      qn = roundSpt(12.5 * n55 * bFactor * actualKd, 4)
    }

    kdAnalysis[b] = { kd, actualKd, qn }
  }

  return {
    rowIndex,
    bhNo,
    depthFromM: input.depthFromM,
    depthToM: input.depthToM,
    blowsText: input.blowsText,
    seatingBlows: parsed.seatingBlows,
    driveBlows1: parsed.driveBlows1,
    driveBlows2: parsed.driveBlows2,
    measuredN,
    isRefusal: parsed.isRefusal,
    soilConsistency,
    cn,
    eta1,
    eta2,
    eta3,
    eta4,
    cer,
    n55,
    qall,
    kdAnalysis
  }
}

/** Hydrate legacy single-drive SPT input into Excel rows */
export function hydrateSptExcelRows(rawInput: SptRawInput): SptExcelRowInput[] {
  if (rawInput.excelRows && rawInput.excelRows.length > 0) {
    return rawInput.excelRows
  }

  const seatingBlows = rawInput.seatingBlows ?? 3
  const b1 = rawInput.increment1Blows ?? 5
  const b2 = rawInput.increment2Blows ?? 6
  const totalPenMm = (rawInput.seatingPenetrationMm ?? 150) + (rawInput.increment1PenetrationMm ?? 150) + (rawInput.increment2PenetrationMm ?? 150)
  const depthFromM = rawInput.depthFromM ?? 1.5
  const depthToM = roundSpt(depthFromM + totalPenMm / 1000, 2)
  const measuredN = b1 + b2

  const eta1 = rawInput.energyRatioPct != null ? roundSpt(rawInput.energyRatioPct / 60, 2) : 0.91
  const eta2 = rawInput.crFactor != null ? rawInput.crFactor : 0.75
  const eta3 = rawInput.csFactor != null ? rawInput.csFactor : 1.0
  const eta4 = rawInput.cbFactor != null ? rawInput.cbFactor : 1.0

  return [
    {
      bhNo: rawInput.bhNo || 'BH-01',
      depthFromM,
      depthToM,
      blowsText: `${seatingBlows},${b1},${b2}`,
      measuredN,
      soilConsistency: rawInput.soilDescription || deriveSoilConsistency(measuredN),
      cn: 1.0,
      eta1,
      eta2,
      eta3,
      eta4
    }
  ]
}

/** Compute complete SPT workbook for both Excel and Legacy modes */
export function computeSptWorkbook(rawInput: SptRawInput): {
  result: SptResult
  validation: ValidationIssue[]
} {
  const validation: ValidationIssue[] = []
  const excelInputs = hydrateSptExcelRows(rawInput)

  if (excelInputs.length === 0) {
    validation.push({
      severity: 'error',
      field: 'excelRows',
      message: 'At least one SPT test interval is required.'
    })
  }

  let activeBh = rawInput.bhNo || 'BH-01'
  const computedRows: SptExcelRowResult[] = []

  excelInputs.forEach((rowIn, idx) => {
    if (rowIn.bhNo && rowIn.bhNo.trim()) {
      activeBh = rowIn.bhNo.trim()
    }
    const computed = computeSptExcelRow(rowIn, idx, activeBh)
    computedRows.push(computed)

    if (computed.depthToM <= computed.depthFromM) {
      validation.push({
        severity: 'error',
        field: `excelRows[${idx}].depthToM`,
        message: `Row ${idx + 1}: Final depth (${computed.depthToM}m) must be greater than start depth (${computed.depthFromM}m).`
      })
    }

    if (computed.isRefusal) {
      validation.push({
        severity: 'warning',
        field: `excelRows[${idx}].blowsText`,
        message: `Row ${idx + 1} (${computed.bhNo} @ ${computed.depthFromM}–${computed.depthToM}m): Refusal recorded (N=${computed.measuredN}).`
      })
    }
  })

  // Extract primary / top interval for legacy single-drive compatibility
  const first = computedRows[0] ?? computeSptExcelRow(
    { depthFromM: 1.5, depthToM: 1.95, blowsText: '3,5,6' },
    0,
    activeBh
  )

  const distinctBoreholes = new Set(computedRows.map((r) => r.bhNo))

  // Find min/max Qall across all widths
  let minQall: number | null = null
  let maxQall: number | null = null
  computedRows.forEach((r) => {
    for (const b of SPT_FOUNDATION_WIDTHS) {
      const q = r.qall[b]
      if (q != null) {
        if (minQall == null || q < minQall) minQall = q
        if (maxQall == null || q > maxQall) maxQall = q
      }
    }
  })

  const legacySeatingPenMm = rawInput.seatingPenetrationMm ?? 150
  const legacyDrivePenMm = (rawInput.increment1PenetrationMm ?? 150) + (rawInput.increment2PenetrationMm ?? 150)
  const legacyTotalPenMm = legacySeatingPenMm + legacyDrivePenMm

  const result: SptResult = {
    depthFromM: first.depthFromM,
    depthToM: first.depthToM,
    seatingBlows: first.seatingBlows ?? rawInput.seatingBlows ?? 0,
    seatingPenetrationMm: legacySeatingPenMm,
    testDrivePenetrationMm: legacyDrivePenMm,
    totalPenetrationMm: legacyTotalPenMm,
    measuredN: first.measuredN,
    refusal: first.isRefusal,
    n60: roundSpt(first.n55, 1),
    correctionApplied: true,
    correctionNote: `Standard SPT Bowles (1996) allowable bearing capacity evaluated for widths B = 1..7m across ${computedRows.length} interval(s) in ${distinctBoreholes.size} borehole(s). (CER = ${first.cer}, N55 = ${first.n55}).`,
    excelRows: computedRows,
    boreholeCount: distinctBoreholes.size,
    minQallKpa: minQall,
    maxQallKpa: maxQall
  }

  return { result, validation }
}
