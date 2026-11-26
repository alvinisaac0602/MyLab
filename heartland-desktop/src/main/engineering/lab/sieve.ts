import type { CalculationOutput, SieveRawInput, SieveResult, SieveRowResult, ValidationIssue } from '@shared/lab'
import { round } from './moisture'

/** Log-linear interpolation between adjacent sieves; returns null when not bracketed (never extrapolates). */
function interpolateDiameter(rows: { sieveSizeMm: number; pctPassing: number }[], targetPct: number): number | null {
  for (let i = 0; i < rows.length - 1; i++) {
    const upper = rows[i]
    const lower = rows[i + 1]
    if (upper.pctPassing >= targetPct && lower.pctPassing <= targetPct) {
      if (upper.pctPassing === targetPct) return round(upper.sieveSizeMm, 4)
      if (lower.pctPassing === targetPct) return round(lower.sieveSizeMm, 4)
      const span = upper.pctPassing - lower.pctPassing
      if (span <= 0) continue
      const t = (targetPct - lower.pctPassing) / span
      const logD = Math.log10(lower.sieveSizeMm) + t * (Math.log10(upper.sieveSizeMm) - Math.log10(lower.sieveSizeMm))
      return round(10 ** logD, 4)
    }
  }
  return null
}

export function calculateSieveAnalysis(
  input: SieveRawInput,
  engineVersion: string
): CalculationOutput<SieveResult> {
  const validation: ValidationIssue[] = []

  if (input.totalDryMassG <= 0) {
    validation.push({ severity: 'error', field: 'totalDryMassG', message: 'Total dry sample mass must be greater than zero' })
  }

  const afterWash = input.washingUsed && input.dryMassAfterWashingG != null ? input.dryMassAfterWashingG : null
  if (afterWash != null && afterWash > input.totalDryMassG) {
    validation.push({
      severity: 'error',
      field: 'dryMassAfterWashingG',
      message: 'Dry weight after washing cannot exceed initial dry weight before washing'
    })
  }

  const seenSizes = new Set<number>()
  for (const s of input.sieves) {
    if (seenSizes.has(s.sieveSizeMm)) {
      validation.push({ severity: 'error', field: 'sieves', message: `Duplicate sieve size: ${s.sieveSizeMm} mm` })
      break
    }
    seenSizes.add(s.sieveSizeMm)
  }

  const sortedDesc = [...input.sieves].sort((a, b) => b.sieveSizeMm - a.sieveSizeMm)
  const retainedSum = sortedDesc.reduce((acc, s) => acc + s.massRetainedG, 0)
  const sumMassG = round(retainedSum + input.panMassG, 2)
  const washLossG = afterWash != null ? round(input.totalDryMassG - afterWash, 2) : 0
  const balanceRef = afterWash ?? input.totalDryMassG
  const massLossG = round(balanceRef - sumMassG, 2)
  const massLossPct = balanceRef > 0 ? round((Math.abs(massLossG) / balanceRef) * 100, 2) : 0
  const gradingErrorPass = massLossPct < 1

  if (massLossPct > 1) {
    validation.push({
      severity: 'warning',
      field: 'panMassG',
      message: `Mass balance difference is ${massLossPct}% (> 1.0% threshold)`
    })
  }
  if (sumMassG > balanceRef * 1.02) {
    validation.push({
      severity: 'error',
      field: 'sieves',
      message: 'Sum of retained and pan masses exceeds reference dry mass by more than 2%'
    })
  }

  let cumMass = 0
  let cumPctSumRaw = 0
  const rawPassingBySize: { size: number; pctPassing: number }[] = []

  const rows: SieveRowResult[] = sortedDesc.map((s) => {
    cumMass += s.massRetainedG
    const pctRetained = input.totalDryMassG > 0 ? (s.massRetainedG / input.totalDryMassG) * 100 : 0
    const cumPctRetainedRaw = input.totalDryMassG > 0 ? (cumMass / input.totalDryMassG) * 100 : 0
    const pctPassingRaw = Math.max(0, Math.min(100, 100 - cumPctRetainedRaw))
    cumPctSumRaw += cumPctRetainedRaw
    rawPassingBySize.push({ size: s.sieveSizeMm, pctPassing: pctPassingRaw })
    return {
      sieveSizeMm: s.sieveSizeMm,
      massRetainedG: round(s.massRetainedG, 2),
      cumMassRetainedG: round(cumMass, 2),
      pctRetained: round(pctRetained, 2),
      cumPctRetained: round(cumPctRetainedRaw, 2),
      pctPassing: round(pctPassingRaw, 2)
    }
  })

  const panCumMassRetainedG = sumMassG
  const panCumPctRetained = input.totalDryMassG > 0 ? round((sumMassG / input.totalDryMassG) * 100, 2) : 0
  const panPctPassing = round(Math.max(0, Math.min(100, 100 - panCumPctRetained)), 2)

  const findPassingRaw = (targetMm: number): number | null =>
    rawPassingBySize.find((r) => Math.abs(r.size - targetMm) < 1e-6)?.pctPassing ?? null

  const p2 = findPassingRaw(2.0)
  const p0425 = findPassingRaw(0.425)
  const p0075 = findPassingRaw(0.075)

  const gravelPct = p2 != null ? round(100 - p2, 1) : null
  const sandPct = p2 != null && p0075 != null ? round(Math.max(0, p2 - p0075), 1) : null
  const finesPct = p0075 != null ? round(p0075, 1) : null
  const gradingModulus =
    p2 != null && p0425 != null && p0075 != null ? round((300 - p2 - p0425 - p0075) / 100, 3) : null
  const finenessModulus = rows.length > 0 ? round(cumPctSumRaw / 100, 2) : null

  const d10Mm = interpolateDiameter(rows, 10)
  const d30Mm = interpolateDiameter(rows, 30)
  const d60Mm = interpolateDiameter(rows, 60)

  const cu = d60Mm != null && d10Mm != null && d10Mm > 0 ? round(d60Mm / d10Mm, 2) : null
  const cc =
    d60Mm != null && d30Mm != null && d10Mm != null && d60Mm > 0 && d10Mm > 0
      ? round((d30Mm * d30Mm) / (d60Mm * d10Mm), 2)
      : null

  const curve = [...rows]
    .sort((a, b) => a.sieveSizeMm - b.sieveSizeMm)
    .map((r) => ({ sieveSizeMm: r.sieveSizeMm, pctPassing: r.pctPassing }))

  return {
    engineVersion,
    results: {
      totalDryMassG: round(input.totalDryMassG, 2),
      dryMassAfterWashingG: afterWash != null ? round(afterWash, 2) : null,
      washLossG,
      panMassG: round(input.panMassG, 2),
      sumMassG,
      massLossG,
      massLossPct,
      gradingErrorPass,
      panCumMassRetainedG,
      panCumPctRetained,
      panPctPassing,
      gravelPct,
      sandPct,
      finesPct,
      gradingModulus,
      finenessModulus,
      rows,
      d10Mm,
      d30Mm,
      d60Mm,
      cu,
      cc,
      curve
    },
    units: {
      totalDryMassG: 'g',
      dryMassAfterWashingG: 'g',
      washLossG: 'g',
      panMassG: 'g',
      sumMassG: 'g',
      massLossG: 'g',
      massLossPct: '%',
      gravelPct: '%',
      sandPct: '%',
      finesPct: '%',
      sieveSizeMm: 'mm',
      pctPassing: '%',
      d10Mm: 'mm',
      d30Mm: 'mm',
      d60Mm: 'mm'
    },
    validation
  }
}
