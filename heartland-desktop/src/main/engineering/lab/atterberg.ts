import type {
  AtterbergConePointResult,
  AtterbergLlPoint,
  AtterbergMethod,
  AtterbergRawInput,
  AtterbergResult,
  CalculationOutput,
  MoistureTrialResult,
  ValidationIssue
} from '@shared/lab'
import { round } from './moisture'

/** ASTM D2487 plasticity-chart group symbol (fine-grained portion only). */
function classifyPlasticityChart(ll: number, pi: number): string | null {
  if (pi < 0) return null
  const aLine = 0.73 * (ll - 20)
  if (ll < 50) {
    if (pi >= 4 && pi <= 7 && pi >= aLine) return 'CL-ML'
    if (pi > 7 && pi >= aLine) return 'CL'
    return 'ML'
  }
  return pi >= aLine ? 'CH' : 'MH'
}

export function calculateAtterbergLimits(
  input: AtterbergRawInput,
  engineVersion: string
): CalculationOutput<AtterbergResult> {
  const validation: ValidationIssue[] = []
  const method: AtterbergMethod =
    input.method ?? (input.conePoints && input.conePoints.length > 0 ? 'CONE_PENETROMETER' : 'CASAGRANDE')

  const llPoints: AtterbergLlPoint[] = []
  const llRaw: { blows: number; w: number }[] = []
  const plPoints: MoistureTrialResult[] = []
  const plRaw: number[] = []
  let conePoints: AtterbergConePointResult[] = []

  const evalTrial = (
    t: { containerId: string; containerMassG: number; wetSoilPlusContainerG: number; drySoilPlusContainerG: number },
    prefix: string,
    idx: number
  ) => {
    const label = t.containerId || `${prefix} ${idx + 1}`
    const water = t.wetSoilPlusContainerG - t.drySoilPlusContainerG
    const dry = t.drySoilPlusContainerG - t.containerMassG
    if (dry <= 0) {
      validation.push({ severity: 'error', field: prefix, message: `${label}: Dry soil mass must exceed container mass` })
      return null
    }
    if (water < 0) {
      validation.push({ severity: 'error', field: prefix, message: `${label}: Wet mass cannot be less than dry mass` })
      return null
    }
    return { label, water, dry, w: (water / dry) * 100 }
  }

  input.plTrials.forEach((t, i) => {
    const r = evalTrial(t, 'PL', i)
    if (!r) return
    plRaw.push(r.w)
    plPoints.push({
      containerId: r.label,
      waterMassG: round(r.water, 2),
      drySoilMassG: round(r.dry, 2),
      moisturePct: round(r.w, 1)
    })
  })

  // Optional linear shrinkage evaluation (may accompany plastic/non-plastic fines)
  const initialLengthMm = input.initialLengthMm ?? null
  const finalLengthMm = input.finalLengthMm ?? null
  let linearShrinkagePct: number | null = null
  if (initialLengthMm != null && finalLengthMm != null) {
    if (finalLengthMm > initialLengthMm) {
      validation.push({
        severity: 'error',
        field: 'finalLengthMm',
        message: 'Final specimen length cannot exceed initial specimen length'
      })
    } else {
      linearShrinkagePct = round(((initialLengthMm - finalLengthMm) / initialLengthMm) * 100, 1)
    }
  }

  const pctPassing425Um = input.pctPassing425Um ?? null
  const mouldNo = input.mouldNo ?? ''

  if (input.nonPlastic) {
    const shrinkageProduct =
      linearShrinkagePct != null && pctPassing425Um != null ? Math.round(linearShrinkagePct * pctPassing425Um) : null
    return {
      engineVersion,
      results: {
        method,
        nonPlastic: true,
        llPoints,
        conePoints,
        plPoints,
        liquidLimitPct: null,
        plasticLimitPct: null,
        plasticityIndexPct: null,
        rSquared: null,
        coneSlope: null,
        coneIntercept: null,
        pctPassing425Um,
        mouldNo,
        initialLengthMm,
        finalLengthMm,
        linearShrinkagePct,
        plasticModulus: null,
        shrinkageProduct,
        uscsPlasticityClass: 'NP',
        classificationNote: 'Reported as Non-Plastic (NP).',
        flowCurve: []
      },
      units: {
        liquidLimitPct: '%',
        plasticLimitPct: '%',
        plasticityIndexPct: '%',
        linearShrinkagePct: '%'
      },
      validation
    }
  }

  let liquidLimitPct: number | null = null
  let rSquared: number | null = null
  let coneSlope: number | null = null
  let coneIntercept: number | null = null
  let flowCurve: { blows: number; moisturePct: number; fittedPct: number }[] = []

  if (method === 'CONE_PENETROMETER') {
    const validConeRaw: {
      pointIndex: number
      readings: AtterbergConePointResult['readings']
      avgPenRaw: number
      avgWRaw: number
    }[] = []

    ;(input.conePoints ?? []).forEach((pt, pIdx) => {
      const evaluatedReadings: AtterbergConePointResult['readings'] = []
      let penSum = 0
      let wSum = 0
      let ok = true
      pt.readings.forEach((r, rIdx) => {
        const pen = r.finalDialMm - r.initialDialMm
        if (pen < 0) {
          validation.push({
            severity: 'error',
            field: 'conePoints',
            message: `Cone point ${pIdx + 1}.${rIdx + 1}: Final dial reading cannot be less than initial reading`
          })
          ok = false
        }
        const m = evalTrial(r, `Cone ${pIdx + 1}`, rIdx)
        if (!m) {
          ok = false
          return
        }
        if (pen >= 0) {
          penSum += pen
          wSum += m.w
          evaluatedReadings.push({
            containerId: m.label,
            initialDialMm: round(r.initialDialMm, 2),
            finalDialMm: round(r.finalDialMm, 2),
            penetrationMm: round(pen, 2),
            waterMassG: round(m.water, 2),
            drySoilMassG: round(m.dry, 2),
            moisturePct: round(m.w, 1)
          })
        }
      })

      if (ok && evaluatedReadings.length > 0) {
        validConeRaw.push({
          pointIndex: pIdx + 1,
          readings: evaluatedReadings,
          avgPenRaw: penSum / evaluatedReadings.length,
          avgWRaw: wSum / evaluatedReadings.length
        })
      }
    })

    if (validConeRaw.length < 3) {
      validation.push({
        severity: 'error',
        field: 'conePoints',
        message: 'At least 3 valid cone penetrometer moisture-penetration points are required'
      })
    } else {
      const xs = validConeRaw.map((p) => p.avgWRaw)
      const ys = validConeRaw.map((p) => p.avgPenRaw)
      const meanX = xs.reduce((a, b) => a + b, 0) / xs.length
      const meanY = ys.reduce((a, b) => a + b, 0) / ys.length

      let sxx = 0
      let sxy = 0
      let sst = 0
      for (let i = 0; i < xs.length; i++) {
        sxx += (xs[i] - meanX) ** 2
        sxy += (xs[i] - meanX) * (ys[i] - meanY)
        sst += (ys[i] - meanY) ** 2
      }

      if (sxx === 0) {
        validation.push({
          severity: 'error',
          field: 'conePoints',
          message: 'Cone penetrometer points must span distinct moisture contents'
        })
      } else {
        const m = sxy / sxx
        const b = meanY - m * meanX
        coneSlope = round(m, 4)
        coneIntercept = round(b, 4)

        if (m <= 0) {
          validation.push({
            severity: 'warning',
            field: 'conePoints',
            message: 'Cone penetration regression slope is non-positive (penetration should increase with moisture)'
          })
        } else {
          liquidLimitPct = round((20 - b) / m, 1)
        }

        let ssRes = 0
        for (let i = 0; i < xs.length; i++) {
          ssRes += (ys[i] - (m * xs[i] + b)) ** 2
        }
        rSquared = sst === 0 ? 1 : round(Math.max(0, 1 - ssRes / sst), 4)

        if (Math.min(...ys) > 20 || Math.max(...ys) < 20) {
          validation.push({
            severity: 'warning',
            field: 'conePoints',
            message: 'Cone penetrations do not bracket 20 mm; liquid limit is extrapolated'
          })
        }
        if (rSquared < 0.9) {
          validation.push({
            severity: 'warning',
            field: 'conePoints',
            message: `Cone regression R² = ${rSquared} is below 0.90; inspect trial consistency`
          })
        }

        conePoints = [...validConeRaw]
          .sort((a, b) => a.avgWRaw - b.avgWRaw)
          .map((pt) => ({
            pointIndex: pt.pointIndex,
            readings: pt.readings,
            avgPenetrationMm: round(pt.avgPenRaw, 2),
            avgMoisturePct: round(pt.avgWRaw, 2),
            fittedPenetrationMm: round(m * pt.avgWRaw + b, 2)
          }))
      }
    }
  } else {
    input.llTrials.forEach((t, i) => {
      if (t.blows < 1) {
        validation.push({ severity: 'error', field: 'llTrials', message: `LL ${i + 1}: Blow count must be >= 1` })
        return
      }
      const r = evalTrial(t, 'LL', i)
      if (!r) return
      llRaw.push({ blows: t.blows, w: r.w })
      llPoints.push({ containerId: r.label, blows: t.blows, moisturePct: round(r.w, 1) })
    })

    if (llRaw.length < 3) {
      validation.push({ severity: 'error', field: 'llTrials', message: 'At least 3 valid liquid limit trials are required' })
    }

    if (llRaw.length >= 3) {
      const xs = llRaw.map((p) => Math.log10(p.blows))
      const ys = llRaw.map((p) => p.w)
      const meanX = xs.reduce((a, b) => a + b, 0) / xs.length
      const meanY = ys.reduce((a, b) => a + b, 0) / ys.length

      let sxx = 0
      let sxy = 0
      let sst = 0
      for (let i = 0; i < xs.length; i++) {
        sxx += (xs[i] - meanX) ** 2
        sxy += (xs[i] - meanX) * (ys[i] - meanY)
        sst += (ys[i] - meanY) ** 2
      }

      if (sxx === 0) {
        validation.push({
          severity: 'error',
          field: 'llTrials',
          message: 'Liquid limit trials must have at least two distinct blow counts'
        })
      } else {
        const b = sxy / sxx
        const a = meanY - b * meanX
        const ll = a + b * Math.log10(25)
        liquidLimitPct = round(ll, 1)

        let ssRes = 0
        for (let i = 0; i < xs.length; i++) {
          ssRes += (ys[i] - (a + b * xs[i])) ** 2
        }
        rSquared = sst === 0 ? 1 : round(Math.max(0, 1 - ssRes / sst), 4)

        const blows = llRaw.map((p) => p.blows)
        if (Math.min(...blows) > 25 || Math.max(...blows) < 25) {
          validation.push({
            severity: 'warning',
            field: 'llTrials',
            message: 'Liquid limit blow counts do not bracket N = 25; result is extrapolated'
          })
        }
        if (rSquared < 0.9) {
          validation.push({
            severity: 'warning',
            field: 'llTrials',
            message: `Flow curve R² = ${rSquared} is below 0.90; inspect trial consistency`
          })
        }
        if (b >= 0) {
          validation.push({
            severity: 'warning',
            field: 'llTrials',
            message: 'Flow curve slope is non-negative (moisture normally decreases as blow count increases)'
          })
        }

        flowCurve = [...llRaw]
          .sort((p1, p2) => p1.blows - p2.blows)
          .map((p) => ({
            blows: p.blows,
            moisturePct: round(p.w, 1),
            fittedPct: round(a + b * Math.log10(p.blows), 2)
          }))
      }
    }
  }

  if (plRaw.length < 1) {
    validation.push({ severity: 'error', field: 'plTrials', message: 'At least 1 valid plastic limit trial is required' })
  }

  const plasticLimitPct = plRaw.length >= 1 ? round(plRaw.reduce((a, b) => a + b, 0) / plRaw.length, 1) : null
  const plasticityIndexPct =
    liquidLimitPct != null && plasticLimitPct != null ? round(liquidLimitPct - plasticLimitPct, 1) : null

  if (plasticityIndexPct != null && plasticityIndexPct < 0) {
    validation.push({
      severity: 'warning',
      field: 'plTrials',
      message: 'Plasticity index is negative (PL exceeds LL); verify measurements'
    })
  }

  const hasErrors = validation.some((v) => v.severity === 'error')
  const effectiveLl = hasErrors ? null : liquidLimitPct
  const effectivePl = hasErrors ? null : plasticLimitPct
  const effectivePi = hasErrors ? null : plasticityIndexPct
  const effectiveLs = hasErrors ? null : linearShrinkagePct

  const plasticModulus =
    effectivePi != null && pctPassing425Um != null ? Math.round(effectivePi * pctPassing425Um) : null
  const shrinkageProduct =
    effectiveLs != null && pctPassing425Um != null ? Math.round(effectiveLs * pctPassing425Um) : null

  const uscsPlasticityClass =
    effectiveLl != null && effectivePi != null ? classifyPlasticityChart(effectiveLl, effectivePi) : null

  return {
    engineVersion,
    results: {
      method,
      nonPlastic: false,
      llPoints,
      conePoints,
      plPoints,
      liquidLimitPct: effectiveLl,
      plasticLimitPct: effectivePl,
      plasticityIndexPct: effectivePi,
      rSquared: hasErrors ? null : rSquared,
      coneSlope: hasErrors ? null : coneSlope,
      coneIntercept: hasErrors ? null : coneIntercept,
      pctPassing425Um,
      mouldNo,
      initialLengthMm,
      finalLengthMm,
      linearShrinkagePct: effectiveLs,
      plasticModulus,
      shrinkageProduct,
      uscsPlasticityClass,
      classificationNote:
        'Plasticity chart group only (ASTM D2487 A-line); combine with sieve gradation (% passing 0.075 mm) for full USCS symbol.',
      flowCurve
    },
    units: {
      liquidLimitPct: '%',
      plasticLimitPct: '%',
      plasticityIndexPct: '%',
      linearShrinkagePct: '%'
    },
    validation
  }
}
