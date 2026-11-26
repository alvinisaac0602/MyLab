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
  const massLossG = round(input.totalDryMassG - sumMassG, 2)
  const massLossPct = input.totalDryMassG > 0 ? round((Math.abs(massLossG) / input.totalDryMassG) * 100, 2) : 0

  if (massLossPct > 1) {
    validation.push({
      severity: 'warning',
      field: 'panMassG',
      message: `Mass balance difference is ${massLossPct}% (> 1.0% threshold)`
    })
  }
  if (sumMassG > input.totalDryMassG * 1.02) {
    validation.push({
      severity: 'error',
      field: 'sieves',
      message: 'Sum of retained and pan masses exceeds total sample mass by more than 2%'
    })
  }

  let cumMass = 0
  const rows: SieveRowResult[] = sortedDesc.map((s) => {
    cumMass += s.massRetainedG
    const pctRetained = input.totalDryMassG > 0 ? (s.massRetainedG / input.totalDryMassG) * 100 : 0
    const cumPctRetained = input.totalDryMassG > 0 ? (cumMass / input.totalDryMassG) * 100 : 0
    const pctPassing = Math.max(0, Math.min(100, 100 - cumPctRetained))
    return {
      sieveSizeMm: s.sieveSizeMm,
      massRetainedG: round(s.massRetainedG, 2),
      pctRetained: round(pctRetained, 2),
      cumPctRetained: round(cumPctRetained, 2),
      pctPassing: round(pctPassing, 2)
    }
  })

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
      panMassG: round(input.panMassG, 2),
      sumMassG,
      massLossG,
      massLossPct,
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
      panMassG: 'g',
      sumMassG: 'g',
      massLossG: 'g',
      massLossPct: '%',
      sieveSizeMm: 'mm',
      pctPassing: '%',
      d10Mm: 'mm',
      d30Mm: 'mm',
      d60Mm: 'mm'
    },
    validation
  }
}
