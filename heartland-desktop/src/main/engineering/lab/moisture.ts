import type { CalculationOutput, MoistureRawInput, MoistureResult, MoistureTrialResult, ValidationIssue } from '@shared/lab'

export const round = (n: number, dp: number): number => {
  const f = 10 ** dp
  return Math.round((n + Number.EPSILON) * f) / f
}

export function calculateMoistureContent(
  input: MoistureRawInput,
  engineVersion: string
): CalculationOutput<MoistureResult> {
  const validation: ValidationIssue[] = []
  const trials: MoistureTrialResult[] = []
  const rawValues: number[] = []

  input.trials.forEach((t, idx) => {
    const label = t.containerId || `Trial ${idx + 1}`
    const water = t.wetSoilPlusContainerG - t.drySoilPlusContainerG
    const dry = t.drySoilPlusContainerG - t.containerMassG

    if (dry <= 0) {
      validation.push({
        severity: 'error',
        field: `trials[${idx}].drySoilPlusContainerG`,
        message: `${label}: Dry soil + container mass must be greater than container mass`
      })
      return
    }
    if (water < 0) {
      validation.push({
        severity: 'error',
        field: `trials[${idx}].wetSoilPlusContainerG`,
        message: `${label}: Wet mass cannot be less than dry mass`
      })
      return
    }

    const pct = (water / dry) * 100
    if (pct > 150) {
      validation.push({
        severity: 'warning',
        field: `trials[${idx}]`,
        message: `${label}: Moisture content (${round(pct, 1)}%) exceeds 150%; verify readings`
      })
    }
    rawValues.push(pct)
    trials.push({
      containerId: label,
      waterMassG: round(water, 2),
      drySoilMassG: round(dry, 2),
      moisturePct: round(pct, 1)
    })
  })

  const hasErrors = validation.some((v) => v.severity === 'error')
  const avg = !hasErrors && rawValues.length > 0 ? round(rawValues.reduce((a, b) => a + b, 0) / rawValues.length, 1) : null

  return {
    engineVersion,
    results: { trials, averageMoisturePct: avg },
    units: {
      waterMassG: 'g',
      drySoilMassG: 'g',
      moisturePct: '%',
      averageMoisturePct: '%'
    },
    validation
  }
}
