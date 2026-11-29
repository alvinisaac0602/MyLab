import type {
  CalculationOutput,
  MoistureTrialResult,
  SieveRawInput,
  SieveResult,
  SieveRowResult,
  ValidationIssue
} from '@shared/lab'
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

  const hasPreSoakWetMass = input.wetSoilBeforeSoakingMassG != null && input.wetSoilBeforeSoakingMassG > 0
  const populatedTrials = (input.preSoakMoistureTrials ?? []).filter(
    (t) => t.wetSoilPlusContainerG > 0 || t.drySoilPlusContainerG > 0 || t.containerMassG > 0
  )

  const preSoakMoistureTrials: MoistureTrialResult[] = []
  let averagePreSoakMoisturePct: number | null = null
  let initialDryMassBeforeSoakingG: number | null = null
  let initialDryMassRaw: number | null = null

  if (hasPreSoakWetMass) {
    if (populatedTrials.length === 0) {
      validation.push({
        severity: 'error',
        field: 'preSoakMoistureTrials',
        message: 'At least one moisture determination tin is required when wet soil mass before soaking is entered'
      })
    } else {
      const rawMcValues: number[] = []
      let hasMoistureError = false

      populatedTrials.forEach((t, idx) => {
        const label = t.containerId?.trim() || `Tin ${idx + 1}`
        const water = t.wetSoilPlusContainerG - t.drySoilPlusContainerG
        const dry = t.drySoilPlusContainerG - t.containerMassG

        if (dry <= 0) {
          hasMoistureError = true
          validation.push({
            severity: 'error',
            field: `preSoakMoistureTrials[${idx}].drySoilPlusContainerG`,
            message: `${label}: Dry soil + container mass must be greater than container mass`
          })
          return
        }
        if (water < 0) {
          hasMoistureError = true
          validation.push({
            severity: 'error',
            field: `preSoakMoistureTrials[${idx}].wetSoilPlusContainerG`,
            message: `${label}: Wet mass cannot be less than dry mass`
          })
          return
        }

        const pctRaw = (water / dry) * 100
        rawMcValues.push(pctRaw)
        preSoakMoistureTrials.push({
          containerId: label,
          waterMassG: round(water, 2),
          drySoilMassG: round(dry, 2),
          moisturePct: round(pctRaw, 1)
        })
      })

      if (!hasMoistureError && rawMcValues.length > 0) {
        const avgMcRaw = rawMcValues.reduce((a, b) => a + b, 0) / rawMcValues.length
        averagePreSoakMoisturePct = round(avgMcRaw, 1)
        initialDryMassRaw = input.wetSoilBeforeSoakingMassG! / (1 + avgMcRaw / 100)
        initialDryMassBeforeSoakingG = round(initialDryMassRaw, 2)
      }
    }
  }

  const effectiveInitialDryMass = initialDryMassRaw ?? input.totalDryMassG

  if (effectiveInitialDryMass <= 0) {
    validation.push({ severity: 'error', field: 'totalDryMassG', message: 'Total dry sample mass must be greater than zero' })
  }

  const afterWash = input.washingUsed && input.dryMassAfterWashingG != null ? input.dryMassAfterWashingG : null
  if (afterWash != null && effectiveInitialDryMass > 0 && afterWash > effectiveInitialDryMass) {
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
  const washLossG = afterWash != null ? round(effectiveInitialDryMass - afterWash, 2) : 0
  const balanceRef = afterWash ?? effectiveInitialDryMass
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
  if (balanceRef > 0 && sumMassG > balanceRef * 1.02) {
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
    const pctRetained = effectiveInitialDryMass > 0 ? (s.massRetainedG / effectiveInitialDryMass) * 100 : 0
    const cumPctRetainedRaw = effectiveInitialDryMass > 0 ? (cumMass / effectiveInitialDryMass) * 100 : 0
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
  const panCumPctRetained = effectiveInitialDryMass > 0 ? round((sumMassG / effectiveInitialDryMass) * 100, 2) : 0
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
      totalDryMassG: round(effectiveInitialDryMass, 2),
      dryMassAfterWashingG: afterWash != null ? round(afterWash, 2) : null,
      washLossG,
      wetSoilBeforeSoakingLabel: hasPreSoakWetMass ? input.wetSoilBeforeSoakingLabel?.trim() || null : null,
      wetSoilBeforeSoakingMassG: hasPreSoakWetMass ? round(input.wetSoilBeforeSoakingMassG!, 2) : null,
      preSoakMoistureTrials: hasPreSoakWetMass ? preSoakMoistureTrials : undefined,
      averagePreSoakMoisturePct,
      initialDryMassBeforeSoakingG,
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
      wetSoilBeforeSoakingMassG: 'g',
      averagePreSoakMoisturePct: '%',
      initialDryMassBeforeSoakingG: 'g',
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
