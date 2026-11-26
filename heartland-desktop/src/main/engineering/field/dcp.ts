import type { DcpIntervalResult, DcpRawInput, DcpResult, FieldCalculationOutput } from '@shared/field'
import type { ValidationIssue } from '@shared/lab'
import { round } from '../lab/moisture'

export function calculateDcp(input: DcpRawInput, engineVersion: string): FieldCalculationOutput<DcpResult> {
  const validation: ValidationIssue[] = []
  const intervals: DcpIntervalResult[] = []

  for (let i = 1; i < input.readings.length; i++) {
    const prev = input.readings[i - 1]
    const cur = input.readings[i]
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
    for (let i = 1; i < input.readings.length; i++) {
      const prev = input.readings[i - 1]
      const cur = input.readings[i]
      const deltaBlows = cur.cumulativeBlows - prev.cumulativeBlows
      const deltaPen = cur.penetrationMm - prev.penetrationMm
      const dpi = deltaPen / deltaBlows
      const fromDepthMm = round(input.initialDepthMm + prev.penetrationMm, 1)
      const toDepthMm = round(input.initialDepthMm + cur.penetrationMm, 1)
      const empiricalCbrEstimatePct =
        input.includeEmpiricalCbrEstimate && dpi > 0
          ? round(Math.min(100, 10 ** (2.465 - 1.12 * Math.log10(dpi))), 1)
          : null

      intervals.push({
        fromDepthMm,
        toDepthMm,
        depthMidMm: round((fromDepthMm + toDepthMm) / 2, 1),
        deltaBlows,
        deltaPenetrationMm: round(deltaPen, 1),
        dpiMmPerBlow: round(dpi, 2),
        empiricalCbrEstimatePct
      })
    }
  }

  const first = input.readings[0]
  const last = input.readings[input.readings.length - 1]
  const totalBlows = last.cumulativeBlows - first.cumulativeBlows
  const totalPenetrationMm = round(last.penetrationMm - first.penetrationMm, 1)
  const initialDepthMm = round(input.initialDepthMm + first.penetrationMm, 1)
  const finalDepthMm = round(input.initialDepthMm + last.penetrationMm, 1)
  const averageDpiMmPerBlow = !hasErrors && totalBlows > 0 ? round(totalPenetrationMm / totalBlows, 2) : null

  const penetrationCurve = !hasErrors
    ? input.readings.map((r) => ({
        cumulativeBlows: r.cumulativeBlows,
        depthMm: round(input.initialDepthMm + r.penetrationMm, 1)
      }))
    : []

  const dpiCurve = intervals.map((iv) => ({
    depthMidMm: iv.depthMidMm,
    dpiMmPerBlow: iv.dpiMmPerBlow
  }))

  const correlationNote = input.includeEmpiricalCbrEstimate
    ? 'Empirical CBR estimated using ASTM D6951 / USACE correlation log10(CBR) = 2.465 - 1.12 * log10(DPI), capped at 100%. Correlation only; does not replace laboratory CBR testing.'
    : 'Penetration index (mm/blow) reported directly without empirical CBR correlation.'

  return {
    engineVersion,
    results: {
      totalBlows,
      initialDepthMm,
      finalDepthMm,
      totalPenetrationMm,
      averageDpiMmPerBlow,
      includeEmpiricalCbrEstimate: input.includeEmpiricalCbrEstimate,
      correlationNote,
      intervals,
      penetrationCurve,
      dpiCurve
    },
    units: {
      initialDepthMm: 'mm',
      finalDepthMm: 'mm',
      totalPenetrationMm: 'mm',
      averageDpiMmPerBlow: 'mm/blow',
      dpiMmPerBlow: 'mm/blow',
      empiricalCbrEstimatePct: '%'
    },
    validation
  }
}
