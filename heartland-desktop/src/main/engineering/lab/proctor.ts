import type { CalculationOutput, ProctorPointResult, ProctorRawInput, ProctorResult, ValidationIssue } from '@shared/lab'
import { round } from './moisture'

/** Solves 3x3 linear system A * x = b via Gaussian elimination with partial pivoting. */
function solve3x3(A: number[][], b: number[]): [number, number, number] | null {
  const m = A.map((row, i) => [...row, b[i]])
  for (let col = 0; col < 3; col++) {
    let pivot = col
    for (let r = col + 1; r < 3; r++) {
      if (Math.abs(m[r][col]) > Math.abs(m[pivot][col])) pivot = r
    }
    if (Math.abs(m[pivot][col]) < 1e-12) return null
    ;[m[col], m[pivot]] = [m[pivot], m[col]]
    const div = m[col][col]
    for (let j = col; j < 4; j++) m[col][j] /= div
    for (let r = 0; r < 3; r++) {
      if (r === col) continue
      const factor = m[r][col]
      for (let j = col; j < 4; j++) m[r][j] -= factor * m[col][j]
    }
  }
  return [m[0][3], m[1][3], m[2][3]]
}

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

  const s0 = rawPoints.length
  let s1 = 0, s2 = 0, s3 = 0, s4 = 0, sy = 0, sxy = 0, sx2y = 0
  for (const pt of rawPoints) {
    const x = pt.w
    const x2 = x * x
    s1 += x
    s2 += x2
    s3 += x2 * x
    s4 += x2 * x2
    sy += pt.yd
    sxy += x * pt.yd
    sx2y += x2 * pt.yd
  }

  const coeff = solve3x3(
    [
      [s4, s3, s2],
      [s3, s2, s1],
      [s2, s1, s0]
    ],
    [sx2y, sxy, sy]
  )

  const minW = rawPoints[0].w
  const maxW = rawPoints[rawPoints.length - 1].w

  let mddMgM3: number
  let mddKgM3: number
  let omcPct: number
  let methodUsed: 'QUADRATIC_FIT' | 'PEAK_MEASURED'
  let fittedCurve: { moisturePct: number; fittedDryDensityMgM3: number; zavDryDensityMgM3: number | null }[] = []

  if (coeff && coeff[0] < -1e-9) {
    const [a, b, c] = coeff
    const wOpt = -b / (2 * a)
    if (wOpt >= minW && wOpt <= maxW) {
      const peakDensity = a * wOpt * wOpt + b * wOpt + c
      omcPct = round(wOpt, 1)
      mddMgM3 = round(peakDensity, 3)
      mddKgM3 = round(peakDensity * 1000, 1)
      methodUsed = 'QUADRATIC_FIT'
      const steps = 24
      for (let i = 0; i <= steps; i++) {
        const w = minW + ((maxW - minW) * i) / steps
        const fd = a * w * w + b * w + c
        const zav = input.specificGravityGs != null ? input.specificGravityGs / (1 + (w / 100) * input.specificGravityGs) : null
        fittedCurve.push({
          moisturePct: round(w, 2),
          fittedDryDensityMgM3: round(fd, 3),
          zavDryDensityMgM3: zav != null ? round(zav, 3) : null
        })
      }
    } else {
      const peak = rawPoints.reduce((best, cur) => (cur.yd > best.yd ? cur : best), rawPoints[0])
      omcPct = round(peak.w, 1)
      mddMgM3 = round(peak.yd, 3)
      mddKgM3 = round(peak.yd * 1000, 1)
      methodUsed = 'PEAK_MEASURED'
      validation.push({
        severity: 'warning',
        field: 'points',
        message: 'Fitted peak lies outside the measured moisture range; reporting highest measured point without extrapolation'
      })
      fittedCurve = points.map((pt) => ({
        moisturePct: pt.moisturePct,
        fittedDryDensityMgM3: pt.dryDensityMgM3,
        zavDryDensityMgM3: pt.zavDryDensityMgM3
      }))
    }
  } else {
    const peak = rawPoints.reduce((best, cur) => (cur.yd > best.yd ? cur : best), rawPoints[0])
    omcPct = round(peak.w, 1)
    mddMgM3 = round(peak.yd, 3)
    mddKgM3 = round(peak.yd * 1000, 1)
    methodUsed = 'PEAK_MEASURED'
    validation.push({
      severity: 'warning',
      field: 'points',
      message: 'Compaction points do not form a concave parabola; reporting highest measured point'
    })
    fittedCurve = points.map((pt) => ({
      moisturePct: pt.moisturePct,
      fittedDryDensityMgM3: pt.dryDensityMgM3,
      zavDryDensityMgM3: pt.zavDryDensityMgM3
    }))
  }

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
