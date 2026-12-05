import type { CalculationOutput, ProctorPointResult, ProctorRawInput, ProctorResult, ValidationIssue } from '@shared/lab'
import { analyzeSmoothProctorCurve, buildSmoothProctorCurve } from '@shared/proctorCurve'
import { round } from './moisture'

export function calculateProctor(
  input: ProctorRawInput,
  engineVersion: string
): CalculationOutput<ProctorResult> {
  const validation: ValidationIssue[] = []
  const points: ProctorPointResult[] = []
  const rawPoints: { w: number; yd: number }[] = []

  input.points.forEach((p, idx) => {
    const label = p.pointId || `Point ${idx + 1}`
    const wetSoil = p.wetSoilPlusMouldG - input.mouldMassG
    if (wetSoil <= 0) {
      validation.push({
        severity: 'error',
        field: `points[${idx}].wetSoilPlusMouldG`,
        message: `${label}: Wet soil + mould mass must exceed empty mould mass`
      })
      return
    }
    const wetDensity = wetSoil / input.mouldVolumeCm3

    let moisturePct: number | null = null
    let waterMassG: number | null = null
    let drySoilMassG: number | null = null

    if (p.moistureMode === 'DIRECT') {
      if (p.directMoisturePct == null) {
        validation.push({ severity: 'error', field: `points[${idx}]`, message: `${label}: Moisture content (%) is required` })
      } else {
        moisturePct = p.directMoisturePct
      }
    } else {
      if (p.containerMassG == null || p.wetSoilPlusContainerG == null || p.drySoilPlusContainerG == null) {
        validation.push({ severity: 'error', field: `points[${idx}]`, message: `${label}: Container and wet/dry masses are required` })
      } else {
        const dry = p.drySoilPlusContainerG - p.containerMassG
        const water = p.wetSoilPlusContainerG - p.drySoilPlusContainerG
        if (dry <= 0 || water < 0) {
          validation.push({ severity: 'error', field: `points[${idx}]`, message: `${label}: Invalid moisture container masses` })
        } else {
          waterMassG = round(water, 1)
          drySoilMassG = round(dry, 1)
          moisturePct = (water / dry) * 100
        }
      }
    }
    if (moisturePct == null) return

    const dryDensity = wetDensity / (1 + moisturePct / 100)
    const zav =
      input.specificGravityGs != null ? input.specificGravityGs / (1 + (moisturePct / 100) * input.specificGravityGs) : null

    rawPoints.push({ w: moisturePct, yd: dryDensity })
    points.push({
      pointId: label,
      waterAddedMl: p.waterAddedMl ?? null,
      containerId: p.containerId ?? '',
      wetSoilMassG: round(wetSoil, 1),
      moisturePct: round(moisturePct, 1),
      wetDensityMgM3: round(wetDensity, 3),
      wetDensityKgM3: Math.round(wetDensity * 1000),
      dryDensityMgM3: round(dryDensity, 3),
      dryDensityKgM3: round(dryDensity * 1000, 1),
      waterMassG,
      drySoilMassG,
      zavDryDensityMgM3: zav != null ? round(zav, 3) : null
    })
  })

  points.sort((a, b) => a.moisturePct - b.moisturePct)
  rawPoints.sort((a, b) => a.w - b.w)

  const hasErrors = validation.some((v) => v.severity === 'error')
  if (hasErrors || rawPoints.length < 3) {
    if (!hasErrors && rawPoints.length < 3) {
      validation.push({ severity: 'error', field: 'points', message: 'At least 3 valid compaction points are required' })
    }
    return {
      engineVersion,
      results: {
        compactionEffort: input.compactionEffort,
        points,
        mddMgM3: null,
        mddKgM3: null,
        omcPct: null,
        methodUsed: null,
        fittedCurve: []
      },
      units: { moisturePct: '%', wetDensityMgM3: 'Mg/m³', dryDensityMgM3: 'Mg/m³', mddMgM3: 'Mg/m³', omcPct: '%' },
      validation
    }
  }

  const analysis = analyzeSmoothProctorCurve(
    rawPoints.map((pt) => ({ x: pt.w, y: pt.yd })),
    12
  )

  let mddMgM3: number
  let mddKgM3: number
  let omcPct: number
  let methodUsed: 'CURVE_PEAK' | 'PEAK_MEASURED'

  if (analysis && analysis.isInteriorPeak) {
    omcPct = round(analysis.peakX, 1)
    mddMgM3 = round(analysis.peakY, 3)
    mddKgM3 = round(analysis.peakY * 1000, 1)
    methodUsed = 'CURVE_PEAK'
  } else {
    const peak = rawPoints.reduce((best, cur) => (cur.yd > best.yd ? cur : best), rawPoints[0])
    omcPct = round(peak.w, 1)
    mddMgM3 = round(peak.yd, 3)
    mddKgM3 = round(peak.yd * 1000, 1)
    methodUsed = 'PEAK_MEASURED'
    validation.push({
      severity: 'warning',
      field: 'points',
      message: 'Compaction curve peak lies at the boundary of the measured moisture range; reporting highest measured point without extrapolation'
    })
  }

  const fittedCurve = buildSmoothProctorCurve(
    points.map((pt) => ({ x: pt.moisturePct, y: pt.dryDensityMgM3 })),
    12
  ).map((pt) => {
    const zav =
      input.specificGravityGs != null ? input.specificGravityGs / (1 + (pt.x / 100) * input.specificGravityGs) : null
    return {
      moisturePct: pt.isMeasured ? pt.x : round(pt.x, 2),
      fittedDryDensityMgM3: pt.isMeasured ? pt.y : round(pt.y, 3),
      zavDryDensityMgM3: zav != null ? round(zav, 3) : null
    }
  })

  return {
    engineVersion,
    results: {
      compactionEffort: input.compactionEffort,
      points,
      mddMgM3,
      mddKgM3,
      omcPct,
      methodUsed,
      fittedCurve
    },
    units: {
      moisturePct: '%',
      wetDensityMgM3: 'Mg/m³',
      dryDensityMgM3: 'Mg/m³',
      mddMgM3: 'Mg/m³',
      omcPct: '%'
    },
    validation
  }
}
