import type { CalculationOutput, UcsPointResult, UcsRawInput, UcsResult, ValidationIssue } from '@shared/lab'
import { round } from './moisture'

export function calculateUcs(input: UcsRawInput, engineVersion: string): CalculationOutput<UcsResult> {
  const validation: ValidationIssue[] = []
  const initialAreaMm2 = Math.PI * (input.diameterMm / 2) ** 2
  const hToDRatio = round(input.heightMm / input.diameterMm, 2)

  if (hToDRatio < 2.0 || hToDRatio > 2.5) {
    validation.push({
      severity: 'warning',
      field: 'heightMm',
      message: `Specimen H/D ratio (${hToDRatio}) is outside the standard 2.0–2.5 range`
    })
  }

  const sorted = [...input.readings].sort((a, b) => a.deformationMm - b.deformationMm)
  for (let i = 0; i < sorted.length; i++) {
    if (sorted[i].deformationMm >= input.heightMm) {
      validation.push({
        severity: 'error',
        field: 'readings',
        message: `Deformation (${sorted[i].deformationMm} mm) must be less than specimen height (${input.heightMm} mm)`
      })
      break
    }
    if (i > 0 && sorted[i].deformationMm === sorted[i - 1].deformationMm) {
      validation.push({
        severity: 'error',
        field: 'readings',
        message: `Duplicate deformation reading at ${sorted[i].deformationMm} mm`
      })
      break
    }
  }

  const hasErrors = validation.some((v) => v.severity === 'error')
  const curve: UcsPointResult[] = []

  if (!hasErrors) {
    for (const r of sorted) {
      const strain = r.deformationMm / input.heightMm
      const correctedAreaMm2 = initialAreaMm2 / (1 - strain)
      const loadKn = input.loadUnit === 'N' ? r.load / 1000 : r.load
      const stressKpa = (loadKn * 1_000_000) / correctedAreaMm2
      curve.push({
        deformationMm: round(r.deformationMm, 3),
        axialStrainPct: round(strain * 100, 2),
        correctedAreaMm2: round(correctedAreaMm2, 1),
        loadKn: round(loadKn, 4),
        stressKpa: round(stressKpa, 1)
      })
    }
  }

  let peakStrengthKpa: number | null = null
  let undrainedShearStrengthKpa: number | null = null
  let strainAtFailurePct: number | null = null

  if (!hasErrors && curve.length > 0) {
    const peak = curve.reduce((best, cur) => (cur.stressKpa > best.stressKpa ? cur : best), curve[0])
    peakStrengthKpa = peak.stressKpa
    undrainedShearStrengthKpa = round(peak.stressKpa / 2, 1)
    strainAtFailurePct = peak.axialStrainPct
  }

  return {
    engineVersion,
    results: {
      specimenId: input.specimenId,
      initialAreaMm2: round(initialAreaMm2, 1),
      hToDRatio,
      peakStrengthKpa,
      undrainedShearStrengthKpa,
      strainAtFailurePct,
      curve
    },
    units: {
      initialAreaMm2: 'mm²',
      correctedAreaMm2: 'mm²',
      loadKn: 'kN',
      stressKpa: 'kPa',
      peakStrengthKpa: 'kPa',
      undrainedShearStrengthKpa: 'kPa',
      axialStrainPct: '%'
    },
    validation
  }
}
