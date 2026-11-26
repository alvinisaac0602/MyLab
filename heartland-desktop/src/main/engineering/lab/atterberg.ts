import type {
  AtterbergLlPoint,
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
  const llPoints: AtterbergLlPoint[] = []
  const llRaw: { blows: number; w: number }[] = []
  const plPoints: MoistureTrialResult[] = []
  const plRaw: number[] = []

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

  input.plTrials.forEach((t, i) => {
    const r = evalTrial(t, 'PL', i)
    if (!r) return
    plRaw.push(r.w)
    plPoints.push({ containerId: r.label, waterMassG: round(r.water, 2), drySoilMassG: round(r.dry, 2), moisturePct: round(r.w, 1) })
  })

  if (input.nonPlastic) {
    return {
      engineVersion,
      results: {
        nonPlastic: true,
        llPoints,
        plPoints,
        liquidLimitPct: null,
        plasticLimitPct: null,
        plasticityIndexPct: null,
        rSquared: null,
        uscsPlasticityClass: 'NP',
        classificationNote: 'Reported as Non-Plastic (NP).',
        flowCurve: []
      },
      units: { liquidLimitPct: '%', plasticLimitPct: '%', plasticityIndexPct: '%' },
      validation
    }
  }

  if (llRaw.length < 3) {
    validation.push({ severity: 'error', field: 'llTrials', message: 'At least 3 valid liquid limit trials are required' })
  }
  if (plRaw.length < 1) {
    validation.push({ severity: 'error', field: 'plTrials', message: 'At least 1 valid plastic limit trial is required' })
  }

  let liquidLimitPct: number | null = null
  let rSquared: number | null = null
  let flowCurve: { blows: number; moisturePct: number; fittedPct: number }[] = []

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
      validation.push({ severity: 'error', field: 'llTrials', message: 'Liquid limit trials must have at least two distinct blow counts' })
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
  const uscsPlasticityClass =
    !hasErrors && liquidLimitPct != null && plasticityIndexPct != null
      ? classifyPlasticityChart(liquidLimitPct, plasticityIndexPct)
      : null

  return {
    engineVersion,
    results: {
      nonPlastic: false,
      llPoints,
      plPoints,
      liquidLimitPct: hasErrors ? null : liquidLimitPct,
      plasticLimitPct: hasErrors ? null : plasticLimitPct,
      plasticityIndexPct: hasErrors ? null : plasticityIndexPct,
      rSquared: hasErrors ? null : rSquared,
      uscsPlasticityClass,
      classificationNote:
        'Plasticity chart group only (ASTM D2487 A-line); combine with sieve gradation (% passing 0.075 mm) for full USCS symbol.',
      flowCurve
    },
    units: { liquidLimitPct: '%', plasticLimitPct: '%', plasticityIndexPct: '%' },
    validation
  }
}
