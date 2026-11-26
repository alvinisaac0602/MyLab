import type {
  CalculationOutput,
  SpecificGravityRawInput,
  SpecificGravityResult,
  SpecificGravityTrialResult,
  ValidationIssue
} from '@shared/lab'
import { round } from './moisture'

export function calculateSpecificGravity(
  input: SpecificGravityRawInput,
  engineVersion: string
): CalculationOutput<SpecificGravityResult> {
  const validation: ValidationIssue[] = []
  const trials: SpecificGravityTrialResult[] = []
  const rawGs: number[] = []

  input.trials.forEach((t, idx) => {
    const label = t.pycnometerId || `Pyc ${idx + 1}`
    const drySoil = t.m2PycnometerDrySoilG - t.m1PycnometerEmptyG
    const displacedWater =
      (t.m4PycnometerWaterG - t.m1PycnometerEmptyG) - (t.m3PycnometerSoilWaterG - t.m2PycnometerDrySoilG)

    if (drySoil <= 0) {
      validation.push({
        severity: 'error',
        field: `trials[${idx}].m2PycnometerDrySoilG`,
        message: `${label}: Mass of pycnometer + dry soil (m2) must exceed empty pycnometer mass (m1)`
      })
      return
    }
    if (displacedWater <= 0) {
      validation.push({
        severity: 'error',
        field: `trials[${idx}].m3PycnometerSoilWaterG`,
        message: `${label}: Displaced water mass must be positive`
      })
      return
    }

    const gs = drySoil / displacedWater
    if (gs < 2.2 || gs > 3.2) {
      validation.push({
        severity: 'warning',
        field: `trials[${idx}]`,
        message: `${label}: Specific gravity (${round(gs, 3)}) is outside typical soil range (2.20–3.20); verify de-airing and masses`
      })
    }

    rawGs.push(gs)
    trials.push({
      pycnometerId: label,
      drySoilMassG: round(drySoil, 2),
      displacedWaterMassG: round(displacedWater, 2),
      specificGravity: round(gs, 3)
    })
  })

  const hasErrors = validation.some((v) => v.severity === 'error')
  const averageGs =
    !hasErrors && rawGs.length > 0 ? round(rawGs.reduce((a, b) => a + b, 0) / rawGs.length, 3) : null

  return {
    engineVersion,
    results: { trials, averageGs },
    units: { drySoilMassG: 'g', displacedWaterMassG: 'g', specificGravity: '', averageGs: '' },
    validation
  }
}
