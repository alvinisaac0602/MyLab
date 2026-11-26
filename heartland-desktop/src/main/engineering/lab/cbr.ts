import type { CalculationOutput, CbrCurvePoint, CbrRawInput, CbrResult, ValidationIssue } from '@shared/lab'
import { round } from './moisture'

function interpolateLoad(curve: CbrCurvePoint[], targetMm: number): number | null {
  for (let i = 0; i < curve.length - 1; i++) {
    const a = curve[i]
    const b = curve[i + 1]
    if (a.correctedPenetrationMm <= targetMm && b.correctedPenetrationMm >= targetMm) {
      if (a.correctedPenetrationMm === targetMm) return a.loadKn
      if (b.correctedPenetrationMm === targetMm) return b.loadKn
      const span = b.correctedPenetrationMm - a.correctedPenetrationMm
      if (span <= 0) continue
      const t = (targetMm - a.correctedPenetrationMm) / span
      return a.loadKn + t * (b.loadKn - a.loadKn)
    }
  }
  return null
}

export function calculateCbr(
  input: CbrRawInput,
  standardCode: string,
  engineVersion: string
): CalculationOutput<CbrResult> {
  const validation: ValidationIssue[] = []
  const isBs = standardCode.toUpperCase().startsWith('BS')
  const standardRef25Kn = isBs ? 13.2 : 13.34
  const standardRef50Kn = isBs ? 20.0 : 20.02

  const offset = input.applyConcavityCorrection ? input.zeroOffsetMm : 0
  const sorted = [...input.readings].sort((a, b) => a.penetrationMm - b.penetrationMm)

  for (let i = 1; i < sorted.length; i++) {
    if (sorted[i].penetrationMm === sorted[i - 1].penetrationMm) {
      validation.push({
        severity: 'error',
        field: 'readings',
        message: `Duplicate penetration reading at ${sorted[i].penetrationMm} mm`
      })
      break
    }
  }

  const curve: CbrCurvePoint[] = sorted.map((r) => ({
    rawPenetrationMm: r.penetrationMm,
    correctedPenetrationMm: round(r.penetrationMm - offset, 3),
    loadKn: round(input.loadUnit === 'N' ? r.load / 1000 : r.load, 4)
  }))

  const loadAt25Raw = interpolateLoad(curve, 2.5)
  const loadAt50Raw = interpolateLoad(curve, 5.0)

  if (loadAt25Raw == null) {
    validation.push({ severity: 'error', field: 'readings', message: 'Readings do not bracket 2.5 mm corrected penetration' })
  }
  if (loadAt50Raw == null) {
    validation.push({ severity: 'error', field: 'readings', message: 'Readings do not bracket 5.0 mm corrected penetration' })
  }

  const hasErrors = validation.some((v) => v.severity === 'error')
  const loadAt25Kn = loadAt25Raw != null ? round(loadAt25Raw, 3) : null
  const loadAt50Kn = loadAt50Raw != null ? round(loadAt50Raw, 3) : null
  const cbr25Pct = loadAt25Raw != null ? round((loadAt25Raw / standardRef25Kn) * 100, 1) : null
  const cbr50Pct = loadAt50Raw != null ? round((loadAt50Raw / standardRef50Kn) * 100, 1) : null

  let reportedCbrPct: number | null = null
  let governingPenetrationMm: 2.5 | 5.0 | null = null

  if (!hasErrors && cbr25Pct != null && cbr50Pct != null) {
    if (cbr50Pct > cbr25Pct) {
      reportedCbrPct = cbr50Pct
      governingPenetrationMm = 5.0
      validation.push({
        severity: 'warning',
        field: 'readings',
        message: 'CBR at 5.0 mm exceeds CBR at 2.5 mm; verify repeat test per standard before final reporting'
      })
    } else {
      reportedCbrPct = cbr25Pct
      governingPenetrationMm = 2.5
    }
  }

  return {
    engineVersion,
    results: {
      specimenId: input.specimenId,
      standardRef25Kn,
      standardRef50Kn,
      loadAt25Kn,
      loadAt50Kn,
      cbr25Pct: hasErrors ? null : cbr25Pct,
      cbr50Pct: hasErrors ? null : cbr50Pct,
      reportedCbrPct,
      governingPenetrationMm,
      curve
    },
    units: {
      standardRef25Kn: 'kN',
      standardRef50Kn: 'kN',
      loadAt25Kn: 'kN',
      loadAt50Kn: 'kN',
      cbr25Pct: '%',
      cbr50Pct: '%',
      reportedCbrPct: '%'
    },
    validation
  }
}
