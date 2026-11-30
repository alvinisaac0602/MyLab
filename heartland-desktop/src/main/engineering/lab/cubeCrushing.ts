import type {
  CalculationOutput,
  CubeCrushingRawInput,
  CubeCrushingResult,
  CubeSpecimenResult,
  ValidationIssue
} from '@shared/lab'
import { round } from './moisture'

export function calculateCubeCrushing(
  input: CubeCrushingRawInput,
  engineVersion: string
): CalculationOutput<CubeCrushingResult> {
  const validation: ValidationIssue[] = []
  const ageMs = Date.parse(input.testingDate) - Date.parse(input.castingDate)
  const ageDays = Number.isFinite(ageMs) ? Math.round(ageMs / 86_400_000) : null

  if (ageDays != null && ageDays < 0) {
    validation.push({ severity: 'error', field: 'testingDate', message: 'Testing date cannot be before casting date' })
  }

  const rawStrengths: number[] = []
  const specimens: CubeSpecimenResult[] = input.specimens.map((s) => {
    const dateMade = s.dateMade?.trim() || input.castingDate
    const dateTested = s.dateTested?.trim() || input.testingDate
    const specMs = Date.parse(dateTested) - Date.parse(dateMade)
    const specAgeDays = Number.isFinite(specMs) ? Math.round(specMs / 86_400_000) : null
    if (specAgeDays != null && specAgeDays < 0) {
      validation.push({
        severity: 'error',
        field: 'specimens',
        message: `${s.cubeId}: Testing date (${dateTested}) cannot be before date made (${dateMade})`
      })
    }

    const loadedAreaMm2 = round(s.lengthMm * s.widthMm, 1)
    const strength = (s.failureLoadKn * 1000) / (s.lengthMm * s.widthMm)
    const compressiveStrengthMpa = round(strength, 2)
    rawStrengths.push(strength)

    const requiredStrengthMpa = s.requiredStrengthMpa ?? input.targetStrengthMpa ?? null
    const status: 'PASS' | 'FAIL' | null =
      requiredStrengthMpa != null ? (compressiveStrengthMpa >= requiredStrengthMpa ? 'PASS' : 'FAIL') : null

    let densityKgM3: number | null = null
    if (s.massG != null) {
      const volM3 = (s.lengthMm / 1000) * (s.widthMm / 1000) * (s.heightMm / 1000)
      densityKgM3 = volM3 > 0 ? Math.round((s.massG / 1000) / volM3) : null
    }

    return {
      cubeId: s.cubeId,
      testItem: s.testItem?.trim() || '',
      dateMade,
      dateTested,
      ageDays: specAgeDays,
      sizeLabel: `${s.widthMm}x${s.lengthMm}x${s.heightMm}`,
      massG: s.massG,
      loadedAreaMm2,
      failureLoadKn: round(s.failureLoadKn, 2),
      compressiveStrengthMpa,
      requiredStrengthMpa,
      status,
      densityKgM3,
      failureMode: s.failureMode
    }
  })

  const hasErrors = validation.some((v) => v.severity === 'error')
  const avgRaw = rawStrengths.reduce((a, b) => a + b, 0) / rawStrengths.length
  const averageStrengthMpa = !hasErrors ? round(avgRaw, 2) : null
  const densities = specimens.map((s) => s.densityKgM3).filter((d): d is number => d != null)
  const averageDensityKgM3 =
    !hasErrors && densities.length > 0 ? Math.round(densities.reduce((a, b) => a + b, 0) / densities.length) : null
  const minStrengthMpa = !hasErrors ? round(Math.min(...rawStrengths), 2) : null
  const maxStrengthMpa = !hasErrors ? round(Math.max(...rawStrengths), 2) : null
  const spreadPct =
    !hasErrors && specimens.length > 1 && avgRaw > 0
      ? round(((Math.max(...rawStrengths) - Math.min(...rawStrengths)) / avgRaw) * 100, 1)
      : null

  if (spreadPct != null && spreadPct > 15) {
    validation.push({
      severity: 'warning',
      field: 'specimens',
      message: `Strength spread across specimens is ${spreadPct}% (> 15%); review individual specimen failures`
    })
  }

  const passedCount = specimens.filter((s) => s.status === 'PASS').length
  const failedCount = specimens.filter((s) => s.status === 'FAIL').length
  const evaluatedCount = passedCount + failedCount
  const meetsTarget =
    !hasErrors && evaluatedCount > 0
      ? failedCount === 0 && (input.targetStrengthMpa == null || (averageStrengthMpa != null && averageStrengthMpa >= input.targetStrengthMpa))
      : null

  return {
    engineVersion,
    results: {
      certificateNo: input.certificateNo?.trim() || '',
      sampleReceptionDate: input.sampleReceptionDate?.trim() || '',
      sampler: input.sampler?.trim() || '',
      quantityReceived: input.quantityReceived?.trim() || `${input.specimens.length} CUBES`,
      concreteGrade: input.concreteGrade,
      targetStrengthMpa: input.targetStrengthMpa ?? null,
      ageDays,
      specimens,
      averageStrengthMpa,
      averageDensityKgM3,
      minStrengthMpa,
      maxStrengthMpa,
      spreadPct,
      passedCount,
      failedCount,
      evaluatedCount,
      meetsTarget
    },
    units: {
      ageDays: 'days',
      loadedAreaMm2: 'mm²',
      failureLoadKn: 'kN',
      compressiveStrengthMpa: 'MPa',
      densityKgM3: 'kg/m³',
      averageStrengthMpa: 'MPa'
    },
    validation
  }
}
