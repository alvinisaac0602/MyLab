import type {
  DcpBearingCapacityRow,
  DcpBearingOverrideInput,
  DcpBearingSummary,
  DcpCbrCorrelation,
  DcpExcelRowInput,
  DcpExcelRowResult,
  DcpIntervalResult,
  DcpRawInput,
  DcpReadingInput,
  DcpResult
} from './field'

/** Local round helper matching src/main/engineering/lab/moisture.ts without cross-layer coupling. */
export function roundDcp(value: number, decimals: number): number {
  const factor = 10 ** decimals
  return Math.round((value + Number.EPSILON) * factor) / factor
}

/**
 * Evaluate empirical CBR (%) from DCP penetration rate DN (mm/blow).
 * - HEARTLAND_TRL (workbook default): 10^(2.48 - 1.057 * log10(DN))
 * - ASTM_USACE (legacy default): min(100, 10^(2.465 - 1.12 * log10(DN)))
 */
export function deriveCbrPct(dnMmPerBlow: number | null, correlation: DcpCbrCorrelation): number | null {
  if (dnMmPerBlow === null || !Number.isFinite(dnMmPerBlow) || dnMmPerBlow <= 0) return null
  if (correlation === 'HEARTLAND_TRL') {
    return roundDcp(10 ** (2.48 - 1.057 * Math.log10(dnMmPerBlow)), 2)
  }
  return roundDcp(Math.min(100, 10 ** (2.465 - 1.12 * Math.log10(dnMmPerBlow))), 1)
}

/**
 * Evaluate bearing capacity parameters for a given penetration index DN (mm/blow).
 * Matches Heartland Bearing Capacities sheet formulas:
 *   Allowable (kPa) = 10^(3.21 - 0.809 * log10(DN))
 *   Ultimate (kPa)  = Allowable * FS  (default FS = 3)
 *   Cu (kPa)        = Ultimate / 5.14
 *   qu (kPa)        = Cu * 2
 *   Approx. N       = qu / 13.1
 */
export function computeDcpBearingRow(
  depthM: number,
  dnMmPerBlow: number,
  factorOfSafety = 3,
  sourceRowIndex: number | null = null,
  isManualOverride = false
): DcpBearingCapacityRow {
  const safeDn = Math.max(0.01, dnMmPerBlow)
  const allowable = 10 ** (3.21 - 0.809 * Math.log10(safeDn))
  const ultimate = allowable * factorOfSafety
  const cu = ultimate / 5.14
  const qu = cu * 2
  const approxN = qu / 13.1
  return {
    depthM: roundDcp(depthM, 2),
    penetrationIndexMmPerBlow: roundDcp(dnMmPerBlow, 2),
    isManualOverride,
    sourceRowIndex,
    approxNValue: roundDcp(approxN, 3),
    ucsQuKpa: roundDcp(qu, 2),
    undrainedCohesionCuKpa: roundDcp(cu, 2),
    ultimateBearingKpa: roundDcp(ultimate, 2),
    allowableBearingKpa: roundDcp(allowable, 2)
  }
}

/** Convert legacy cumulative readings into Heartland Excel-style rows for display/editing. */
export function hydrateDcpExcelRows(input: DcpRawInput): {
  zeroReadingMm: number
  testStartDepthM: number
  rodExtensionOffsetMm: number
  excelRows: DcpExcelRowInput[]
} {
  const zeroReadingMm = input.zeroReadingMm ?? input.initialDepthMm ?? 0
  const testStartDepthM = input.testStartDepthM ?? 0
  const rodExtensionOffsetMm = input.rodExtensionOffsetMm ?? 25

  if (input.excelRows && input.excelRows.length > 0) {
    return { zeroReadingMm, testStartDepthM, rodExtensionOffsetMm, excelRows: input.excelRows }
  }

  const rows: DcpExcelRowInput[] = []
  const readings = input.readings ?? []
  for (let i = 1; i < readings.length; i++) {
    const prev = readings[i - 1]
    const cur = readings[i]
    const blows = Math.max(1, Math.round(cur.cumulativeBlows - prev.cumulativeBlows))
    rows.push({
      blows,
      scaleReadingMm: roundDcp(zeroReadingMm + cur.penetrationMm, 1),
      rodExtended: false
    })
  }
  return { zeroReadingMm, testStartDepthM, rodExtensionOffsetMm, excelRows: rows }
}

/** Convert Heartland Excel rows to legacy cumulative reading pairs for backwards compatibility. */
export function excelRowsToReadings(
  zeroReadingMm: number,
  testStartDepthM: number,
  rodExtensionOffsetMm: number,
  excelRows: DcpExcelRowInput[]
): DcpReadingInput[] {
  const out: DcpReadingInput[] = [{ cumulativeBlows: 0, penetrationMm: 0 }]
  const startOffsetMm = testStartDepthM * 1000
  let totalBlows = 0
  let prevReadingMm = zeroReadingMm + startOffsetMm
  let activeShiftMm = startOffsetMm

  for (const row of excelRows) {
    totalBlows += row.blows
    if (row.rodExtended) {
      activeShiftMm = prevReadingMm - rodExtensionOffsetMm
    }
    const readingMm = row.scaleReadingMm + activeShiftMm
    const depthCorrectedMm = readingMm - zeroReadingMm
    const penFromStartMm = roundDcp(depthCorrectedMm - startOffsetMm, 2)
    out.push({ cumulativeBlows: totalBlows, penetrationMm: penFromStartMm })
    prevReadingMm = readingMm
  }
  return out
}

export interface DcpWorkbookValidationItem {
  severity: 'error' | 'warning'
  field: string
  message: string
}

export function buildBearingCapacityProfile(
  excelRows: DcpExcelRowResult[],
  testStartDepthM: number,
  intervalM: number,
  factorOfSafety: number,
  overrides: DcpBearingOverrideInput[] = []
): { rows: DcpBearingCapacityRow[]; summary: DcpBearingSummary } {
  const dataRows = excelRows.filter((r) => r.rowIndex > 0)
  if (dataRows.length === 0 || intervalM <= 0) {
    return {
      rows: [],
      summary: { intervalM, factorOfSafety, minAllowableKpa: null, maxAllowableKpa: null }
    }
  }

  const maxDepthM = dataRows[dataRows.length - 1].depthCorrectedMm / 1000
  const overrideMap = new Map<number, number>()
  for (const ov of overrides) {
    overrideMap.set(roundDcp(ov.depthM, 2), ov.penetrationIndexMmPerBlow)
  }

  // First target interval is the smallest multiple of intervalM strictly greater than testStartDepthM
  // (e.g. 0 -> 0.3, 0.6...; 2.0 -> 2.1, 2.4...).
  const firstStepIdx = Math.floor((testStartDepthM + 1e-6) / intervalM) + 1
  const positiveRows = dataRows.filter(
    (r) => r.incrementalRateMmPerBlow !== null && r.incrementalRateMmPerBlow > 0
  )

  const rows: DcpBearingCapacityRow[] = []
  for (let k = firstStepIdx; k <= firstStepIdx + 200; k++) {
    const targetM = roundDcp(k * intervalM, 2)
    if (targetM > maxDepthM + 1e-6) break
    const targetMm = targetM * 1000

    let bestRow: DcpExcelRowResult | null = null
    let bestDist = Infinity
    for (const r of positiveRows) {
      const dist = Math.abs(r.depthCorrectedMm - targetMm)
      if (dist < bestDist) {
        bestDist = dist
        bestRow = r
      }
    }

    const manualDn = overrideMap.get(targetM)
    const dn = manualDn ?? bestRow?.incrementalRateMmPerBlow ?? null
    if (dn === null || dn <= 0) continue

    rows.push(
      computeDcpBearingRow(
        targetM,
        dn,
        factorOfSafety,
        bestRow?.rowIndex ?? null,
        manualDn !== undefined
      )
    )
  }

  const allowables = rows.map((r) => r.allowableBearingKpa)
  return {
    rows,
    summary: {
      intervalM,
      factorOfSafety,
      minAllowableKpa: allowables.length ? Math.min(...allowables) : null,
      maxAllowableKpa: allowables.length ? Math.max(...allowables) : null
    }
  }
}

export function computeDcpWorkbook(input: DcpRawInput): {
  result: DcpResult
  validation: DcpWorkbookValidationItem[]
} {
  const validation: DcpWorkbookValidationItem[] = []
  const isExcelMode =
    input.entryMode === 'HEARTLAND_EXCEL' || (input.excelRows !== undefined && input.excelRows.length > 0)

  const correlation: DcpCbrCorrelation =
    input.cbrCorrelation ?? (isExcelMode ? 'HEARTLAND_TRL' : 'ASTM_USACE')
  const includeCbr = isExcelMode ? true : input.includeEmpiricalCbrEstimate
  const intervalM = input.bearingIntervalM ?? 0.3
  const factorOfSafety = input.bearingFactorOfSafety ?? 3

  const intervals: DcpIntervalResult[] = []
  const excelRowsResult: DcpExcelRowResult[] = []
  const cbrStepCurve: { depthMm: number; cbrPct: number }[] = []

  let zeroReadingMm = input.zeroReadingMm ?? input.initialDepthMm ?? 0
  let testStartDepthM = input.testStartDepthM ?? 0
  const rodExtensionOffsetMm = input.rodExtensionOffsetMm ?? 25

  if (isExcelMode) {
    const rawRows = input.excelRows ?? []
    if (rawRows.length === 0) {
      validation.push({
        severity: 'error',
        field: 'excelRows',
        message: 'At least one DCP blow reading row is required.'
      })
    }

    const startOffsetMm = testStartDepthM * 1000
    const row0ReadingMm = roundDcp(zeroReadingMm + startOffsetMm, 1)
    const row0DepthMm = roundDcp(startOffsetMm, 1)

    excelRowsResult.push({
      rowIndex: 0,
      blows: 0,
      totalBlows: 0,
      scaleReadingMm: roundDcp(zeroReadingMm, 1),
      rodExtended: false,
      readingMm: row0ReadingMm,
      depthCorrectedMm: row0DepthMm,
      incrementalRateMmPerBlow: null,
      cumulativeRateMmPerBlow: null,
      cbrPct: null
    })

    let totalBlows = 0
    let prevReadingMm = row0ReadingMm
    let prevDepthMm = row0DepthMm
    let activeShiftMm = startOffsetMm

    rawRows.forEach((row, idx) => {
      if (!Number.isFinite(row.blows) || row.blows <= 0) {
        validation.push({
          severity: 'error',
          field: `excelRows[${idx}].blows`,
          message: `Row ${idx + 1}: No. of blows (${row.blows}) must be greater than 0`
        })
      }
      if (row.rodExtended) {
        activeShiftMm = prevReadingMm - rodExtensionOffsetMm
      }
      const readingMm = roundDcp(row.scaleReadingMm + activeShiftMm, 1)
      if (readingMm < prevReadingMm) {
        validation.push({
          severity: 'error',
          field: `excelRows[${idx}].scaleReadingMm`,
          message: `Row ${idx + 1}: Corrected reading (${readingMm} mm) cannot be less than previous (${prevReadingMm} mm)`
        })
      }
      totalBlows += Math.max(0, row.blows)
      const depthCorrectedMm = roundDcp(readingMm - zeroReadingMm, 1)
      const deltaPen = roundDcp(readingMm - prevReadingMm, 1)
      const incrRate = row.blows > 0 ? roundDcp(deltaPen / row.blows, 2) : null
      const cumPenFromStart = roundDcp(depthCorrectedMm - startOffsetMm, 1)
      const cumRate = totalBlows > 0 ? roundDcp(cumPenFromStart / totalBlows, 2) : null
      const cbrPct = deriveCbrPct(incrRate, correlation)

      excelRowsResult.push({
        rowIndex: idx + 1,
        blows: row.blows,
        totalBlows,
        scaleReadingMm: roundDcp(row.scaleReadingMm, 1),
        rodExtended: !!row.rodExtended,
        readingMm,
        depthCorrectedMm,
        incrementalRateMmPerBlow: incrRate,
        cumulativeRateMmPerBlow: cumRate,
        cbrPct
      })

      if (cbrPct !== null) {
        cbrStepCurve.push({ depthMm: prevDepthMm, cbrPct })
        cbrStepCurve.push({ depthMm: depthCorrectedMm, cbrPct })
      }

      prevReadingMm = readingMm
      prevDepthMm = depthCorrectedMm
    })

    const hasErrors = validation.some((v) => v.severity === 'error')
    if (!hasErrors) {
      for (let i = 1; i < excelRowsResult.length; i++) {
        const prev = excelRowsResult[i - 1]
        const cur = excelRowsResult[i]
        intervals.push({
          fromDepthMm: prev.depthCorrectedMm,
          toDepthMm: cur.depthCorrectedMm,
          depthMidMm: roundDcp((prev.depthCorrectedMm + cur.depthCorrectedMm) / 2, 1),
          deltaBlows: cur.blows,
          deltaPenetrationMm: roundDcp(cur.depthCorrectedMm - prev.depthCorrectedMm, 1),
          dpiMmPerBlow: cur.incrementalRateMmPerBlow ?? 0,
          empiricalCbrEstimatePct: cur.cbrPct
        })
      }
    }

    const lastRow = excelRowsResult[excelRowsResult.length - 1]
    const totalPenetrationMm = roundDcp(lastRow.depthCorrectedMm - row0DepthMm, 1)
    const averageDpiMmPerBlow =
      !hasErrors && lastRow.totalBlows > 0 ? roundDcp(totalPenetrationMm / lastRow.totalBlows, 2) : null

    const penetrationCurve = !hasErrors
      ? excelRowsResult.map((r) => ({ cumulativeBlows: r.totalBlows, depthMm: r.depthCorrectedMm }))
      : []
    const dpiCurve = intervals.map((iv) => ({
      depthMidMm: iv.depthMidMm,
      dpiMmPerBlow: iv.dpiMmPerBlow
    }))

    const bearing = !hasErrors
      ? buildBearingCapacityProfile(
          excelRowsResult,
          testStartDepthM,
          intervalM,
          factorOfSafety,
          input.bearingOverrides
        )
      : { rows: [], summary: { intervalM, factorOfSafety, minAllowableKpa: null, maxAllowableKpa: null } }

    const correlationNote =
      correlation === 'HEARTLAND_TRL'
        ? 'CBR estimated using Heartland / TRL ORN 8 workbook equation log10(CBR) = 2.48 - 1.057 * log10(DN). Bearing capacities per Terzaghi & Peck (1967) scheme-design correlation.'
        : 'Empirical CBR estimated using ASTM D6951 / USACE correlation log10(CBR) = 2.465 - 1.12 * log10(DN), capped at 100%. Correlation only; does not replace laboratory CBR testing.'

    return {
      validation,
      result: {
        totalBlows: lastRow.totalBlows,
        initialDepthMm: row0DepthMm,
        finalDepthMm: lastRow.depthCorrectedMm,
        totalPenetrationMm,
        averageDpiMmPerBlow,
        includeEmpiricalCbrEstimate: true,
        correlationNote,
        intervals,
        penetrationCurve,
        dpiCurve,
        cbrCorrelation: correlation,
        zeroReadingMm,
        testStartDepthM,
        rodExtensionOffsetMm,
        excelRows: excelRowsResult,
        cbrStepCurve: !hasErrors ? cbrStepCurve : [],
        bearingCapacity: bearing.rows,
        bearingSummary: bearing.summary
      }
    }
  }

  // Legacy cumulative-readings mode (preserving existing behavior & validation contracts 100%)
  const readings = input.readings
  for (let i = 1; i < readings.length; i++) {
    const prev = readings[i - 1]
    const cur = readings[i]
    if (cur.cumulativeBlows <= prev.cumulativeBlows) {
      validation.push({
        severity: 'error',
        field: `readings[${i}].cumulativeBlows`,
        message: `Reading ${i + 1}: Cumulative blow count (${cur.cumulativeBlows}) must be strictly greater than previous (${prev.cumulativeBlows})`
      })
    }
    if (cur.penetrationMm < prev.penetrationMm) {
      validation.push({
        severity: 'error',
        field: `readings[${i}].penetrationMm`,
        message: `Reading ${i + 1}: Penetration (${cur.penetrationMm} mm) cannot decrease`
      })
    }
  }

  const hasErrors = validation.some((v) => v.severity === 'error')
  if (!hasErrors) {
    const first = readings[0]
    excelRowsResult.push({
      rowIndex: 0,
      blows: 0,
      totalBlows: first.cumulativeBlows,
      scaleReadingMm: roundDcp(zeroReadingMm + first.penetrationMm, 1),
      rodExtended: false,
      readingMm: roundDcp(zeroReadingMm + first.penetrationMm, 1),
      depthCorrectedMm: roundDcp(input.initialDepthMm + first.penetrationMm, 1),
      incrementalRateMmPerBlow: null,
      cumulativeRateMmPerBlow: null,
      cbrPct: null
    })

    for (let i = 1; i < readings.length; i++) {
      const prev = readings[i - 1]
      const cur = readings[i]
      const deltaBlows = cur.cumulativeBlows - prev.cumulativeBlows
      const deltaPen = cur.penetrationMm - prev.penetrationMm
      const dpi = deltaPen / deltaBlows
      const fromDepthMm = roundDcp(input.initialDepthMm + prev.penetrationMm, 1)
      const toDepthMm = roundDcp(input.initialDepthMm + cur.penetrationMm, 1)
      const cbrForCurve = deriveCbrPct(dpi, correlation)
      const empiricalCbrEstimatePct = includeCbr ? cbrForCurve : null

      intervals.push({
        fromDepthMm,
        toDepthMm,
        depthMidMm: roundDcp((fromDepthMm + toDepthMm) / 2, 1),
        deltaBlows,
        deltaPenetrationMm: roundDcp(deltaPen, 1),
        dpiMmPerBlow: roundDcp(dpi, 2),
        empiricalCbrEstimatePct
      })

      const cumRate =
        cur.cumulativeBlows > 0 ? roundDcp((cur.penetrationMm - first.penetrationMm) / cur.cumulativeBlows, 2) : null
      excelRowsResult.push({
        rowIndex: i,
        blows: deltaBlows,
        totalBlows: cur.cumulativeBlows,
        scaleReadingMm: roundDcp(zeroReadingMm + cur.penetrationMm, 1),
        rodExtended: false,
        readingMm: roundDcp(zeroReadingMm + cur.penetrationMm, 1),
        depthCorrectedMm: toDepthMm,
        incrementalRateMmPerBlow: roundDcp(dpi, 2),
        cumulativeRateMmPerBlow: cumRate,
        cbrPct: cbrForCurve
      })

      if (cbrForCurve !== null) {
        cbrStepCurve.push({ depthMm: fromDepthMm, cbrPct: cbrForCurve })
        cbrStepCurve.push({ depthMm: toDepthMm, cbrPct: cbrForCurve })
      }
    }
  }

  const first = readings[0]
  const last = readings[readings.length - 1]
  const totalBlows = last.cumulativeBlows - first.cumulativeBlows
  const totalPenetrationMm = roundDcp(last.penetrationMm - first.penetrationMm, 1)
  const initialDepthMm = roundDcp(input.initialDepthMm + first.penetrationMm, 1)
  const finalDepthMm = roundDcp(input.initialDepthMm + last.penetrationMm, 1)
  const averageDpiMmPerBlow = !hasErrors && totalBlows > 0 ? roundDcp(totalPenetrationMm / totalBlows, 2) : null

  const penetrationCurve = !hasErrors
    ? readings.map((r) => ({
        cumulativeBlows: r.cumulativeBlows,
        depthMm: roundDcp(input.initialDepthMm + r.penetrationMm, 1)
      }))
    : []
  const dpiCurve = intervals.map((iv) => ({
    depthMidMm: iv.depthMidMm,
    dpiMmPerBlow: iv.dpiMmPerBlow
  }))

  const bearing = !hasErrors
    ? buildBearingCapacityProfile(
        excelRowsResult,
        testStartDepthM,
        intervalM,
        factorOfSafety,
        input.bearingOverrides
      )
    : { rows: [], summary: { intervalM, factorOfSafety, minAllowableKpa: null, maxAllowableKpa: null } }

  const correlationNote = includeCbr
    ? 'Empirical CBR estimated using ASTM D6951 / USACE correlation log10(CBR) = 2.465 - 1.12 * log10(DPI), capped at 100%. Correlation only; does not replace laboratory CBR testing.'
    : 'Penetration index (mm/blow) reported directly without empirical CBR correlation.'

  return {
    validation,
    result: {
      totalBlows,
      initialDepthMm,
      finalDepthMm,
      totalPenetrationMm,
      averageDpiMmPerBlow,
      includeEmpiricalCbrEstimate: includeCbr,
      correlationNote,
      intervals,
      penetrationCurve,
      dpiCurve,
      cbrCorrelation: correlation,
      zeroReadingMm,
      testStartDepthM,
      rodExtensionOffsetMm,
      excelRows: excelRowsResult,
      cbrStepCurve,
      bearingCapacity: bearing.rows,
      bearingSummary: bearing.summary
    }
  }
}
