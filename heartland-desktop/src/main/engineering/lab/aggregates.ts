import type {
  AcvAivResult,
  AggregateAcvRawInput,
  AggregateAivRawInput,
  AggregatePassing0063RawInput,
  AggregatePassing0063Result,
  AggregateTfvRawInput,
  AggregateTfvResult,
  AggregateSgResult,
  AggregateSieveRawInput,
  AggregateSieveResult,
  AggregateSieveRowResult,
  BulkDensityTrialInput,
  BulkDensityTrialResult,
  BulkDensityVoidsRawInput,
  BulkDensityVoidsResult,
  CalculationOutput,
  CoarseAggSgRawInput,
  ElongationRawInput,
  FineAggSgRawInput,
  FlakinessRawInput,
  LaAbrasionRawInput,
  LaAbrasionResult,
  LaGradingCode,
  OrganicColourPlate,
  OrganicImpuritiesRawInput,
  OrganicImpuritiesResult,
  Passing0063TrialResult,
  SandBulkingRawInput,
  SandBulkingResult,
  ShapeFractionRowInput,
  ShapeIndexResult,
  ShapeSectionSummaryResult,
  SiltClayRawInput,
  SiltClayResult,
  TfvSectionResult,
  TfvTrialInput,
  TfvTrialResult,
  ValidationIssue
} from '@shared/lab'
import { round } from './moisture'

function interpolateDiameter(rows: { sieveSizeMm: number; pctPassing: number }[], targetPct: number): number | null {
  for (let i = 0; i < rows.length - 1; i++) {
    const upper = rows[i]
    const lower = rows[i + 1]
    if (upper.pctPassing >= targetPct && lower.pctPassing <= targetPct) {
      if (upper.pctPassing === targetPct) return round(upper.sieveSizeMm, 4)
      if (lower.pctPassing === targetPct) return round(lower.sieveSizeMm, 4)
      const span = upper.pctPassing - lower.pctPassing
      if (span <= 0) continue
      const t = (targetPct - lower.pctPassing) / span
      const logD = Math.log10(lower.sieveSizeMm) + t * (Math.log10(upper.sieveSizeMm) - Math.log10(lower.sieveSizeMm))
      return round(10 ** logD, 4)
    }
  }
  return null
}

const FM_STANDARD_SIEVES = [4.75, 2.36, 1.18, 0.6, 0.3, 0.15]

export function calculateAggregateSieve(
  input: AggregateSieveRawInput,
  kind: 'FINE' | 'COARSE',
  engineVersion: string
): CalculationOutput<AggregateSieveResult> {
  const validation: ValidationIssue[] = []
  if (input.totalDryMassG <= 0) {
    validation.push({ severity: 'error', field: 'totalDryMassG', message: 'Initial dry sample mass must be greater than zero' })
  }
  if (input.dryMassAfterWashingG != null && input.dryMassAfterWashingG > input.totalDryMassG * 1.005) {
    validation.push({
      severity: 'error',
      field: 'dryMassAfterWashingG',
      message: 'Dry mass after washing (M2) cannot exceed initial dry mass before washing (M3 / M1)'
    })
  }
  const washLossG =
    input.dryMassAfterWashingG != null ? round(input.totalDryMassG - input.dryMassAfterWashingG, 2) : null
  const washLossPct =
    washLossG != null && input.totalDryMassG > 0 ? round((washLossG / input.totalDryMassG) * 100, 2) : null

  const seen = new Set<number>()
  for (const s of input.sieves) {
    if (seen.has(s.sieveSizeMm)) {
      validation.push({ severity: 'error', field: 'sieves', message: `Duplicate sieve size: ${s.sieveSizeMm} mm` })
      break
    }
    seen.add(s.sieveSizeMm)
    if (s.lowerLimitPct != null && s.upperLimitPct != null && s.lowerLimitPct > s.upperLimitPct) {
      validation.push({
        severity: 'error',
        field: 'sieves',
        message: `Sieve ${s.sieveSizeMm} mm lower limit (${s.lowerLimitPct}%) cannot exceed upper limit (${s.upperLimitPct}%)`
      })
    }
  }

  const sortedDesc = [...input.sieves].sort((a, b) => b.sieveSizeMm - a.sieveSizeMm)
  const retainedSum = sortedDesc.reduce((acc, s) => acc + s.massRetainedG, 0)
  const sumMassRecoveredG = round(retainedSum + input.panMassG, 2)
  const dryTargetG =
    input.dryMassAfterWashingG != null && input.dryMassAfterWashingG > 0
      ? input.dryMassAfterWashingG
      : input.totalDryMassG
  const massLossG = round(dryTargetG - sumMassRecoveredG, 2)
  const massLossPct = dryTargetG > 0 ? round((Math.abs(massLossG) / dryTargetG) * 100, 2) : 0
  const totalPctRetained = input.totalDryMassG > 0 ? round((retainedSum / input.totalDryMassG) * 100, 2) : 0
  const panCumPctRetained =
    input.totalDryMassG > 0 ? round(((sumMassRecoveredG + (washLossG ?? 0)) / input.totalDryMassG) * 100, 2) : 0

  if (massLossPct > 1) {
    validation.push({
      severity: 'warning',
      field: 'panMassG',
      message: `Mass balance discrepancy is ${massLossPct}% (> 1.0% limit)`
    })
  }
  if (sumMassRecoveredG > dryTargetG * 1.02) {
    validation.push({
      severity: 'error',
      field: 'sieves',
      message:
        input.dryMassAfterWashingG != null && input.dryMassAfterWashingG > 0
          ? 'Total mass recovered exceeds dry mass after washing (M2) by more than 2%'
          : 'Total mass recovered exceeds initial dry sample mass by more than 2%'
    })
  }

  let cumMass = 0
  const rows: AggregateSieveRowResult[] = sortedDesc.map((s) => {
    cumMass += s.massRetainedG
    const pctRetained = input.totalDryMassG > 0 ? (s.massRetainedG / input.totalDryMassG) * 100 : 0
    const cumPctRetained = input.totalDryMassG > 0 ? (cumMass / input.totalDryMassG) * 100 : 0
    const pctPassing = Math.max(0, Math.min(100, 100 - cumPctRetained))
    const lower = s.lowerLimitPct ?? null
    const upper = s.upperLimitPct ?? null
    const pctPassingRounded = round(pctPassing, 2)
    const withinSpec =
      lower != null || upper != null
        ? (lower == null || pctPassingRounded >= lower) && (upper == null || pctPassingRounded <= upper)
        : null
    return {
      sieveSizeMm: s.sieveSizeMm,
      massRetainedG: round(s.massRetainedG, 2),
      cumMassRetainedG: round(cumMass, 2),
      pctRetained: round(pctRetained, 2),
      cumPctRetained: round(cumPctRetained, 2),
      pctPassing: pctPassingRounded,
      lowerLimitPct: lower,
      upperLimitPct: upper,
      withinSpec
    }
  })

  const row75 = rows.find((r) => Math.abs(r.sieveSizeMm - 0.075) < 1e-6)
  const pctPassing75Um = row75 ? row75.pctPassing : null

  let finenessModulus: number | null = null
  if (kind === 'FINE' && rows.length > 0 && input.totalDryMassG > 0) {
    const fmMatched = FM_STANDARD_SIEVES.map((sz) => rows.find((r) => Math.abs(r.sieveSizeMm - sz) < 1e-6)).filter(
      (r): r is AggregateSieveRowResult => !!r
    )
    if (fmMatched.length >= 4) {
      finenessModulus = round(fmMatched.reduce((acc, r) => acc + r.cumPctRetained, 0) / 100, 2)
    }
  } else if (kind === 'COARSE' && rows.length > 0 && input.totalDryMassG > 0) {
    finenessModulus = round(rows.reduce((acc, r) => acc + r.cumPctRetained, 0) / 1000, 3)
  }

  const d10Mm = interpolateDiameter(rows, 10)
  const d30Mm = interpolateDiameter(rows, 30)
  const d60Mm = interpolateDiameter(rows, 60)
  const cu = d60Mm != null && d10Mm != null && d10Mm > 0 ? round(d60Mm / d10Mm, 2) : null
  const cc =
    d60Mm != null && d30Mm != null && d10Mm != null && d60Mm > 0 && d10Mm > 0
      ? round((d30Mm * d30Mm) / (d60Mm * d10Mm), 2)
      : null

  const specRows = rows.filter((r) => r.withinSpec != null)
  const specCompliant = specRows.length > 0 ? specRows.every((r) => r.withinSpec === true) : null

  const curve = [...rows]
    .filter((r) => r.sieveSizeMm > 0)
    .sort((a, b) => a.sieveSizeMm - b.sieveSizeMm)
    .map((r) => ({
      sieveSizeMm: r.sieveSizeMm,
      pctPassing: r.pctPassing,
      lowerLimitPct: r.lowerLimitPct ?? null,
      upperLimitPct: r.upperLimitPct ?? null
    }))

  return {
    engineVersion,
    results: {
      kind,
      projectName: input.projectName?.trim() || '',
      clientName: input.clientName?.trim() || '',
      sampleReference: input.sampleReference?.trim() || '',
      samplingDate: input.samplingDate?.trim() || '',
      testingDate: input.testingDate?.trim() || '',
      technicianName: input.technicianName?.trim() || '',
      preparedBy: input.preparedBy?.trim() || '',
      checkedBy: input.checkedBy?.trim() || '',
      approvedBy: input.approvedBy?.trim() || '',
      sampleDescription: input.sampleDescription,
      source: input.source?.trim() || '',
      specTitle: input.specTitle?.trim() || '',
      totalDryMassG: round(input.totalDryMassG, 2),
      dryMassAfterWashingG: input.dryMassAfterWashingG != null ? round(input.dryMassAfterWashingG, 2) : null,
      washLossG,
      washLossPct,
      panMassG: round(input.panMassG, 2),
      panCumPctRetained,
      sumMassRecoveredG,
      massLossG,
      massLossPct,
      totalPctRetained,
      pctPassing75Um,
      finenessModulus,
      specCompliant,
      rows,
      d10Mm,
      d30Mm,
      d60Mm,
      cu,
      cc,
      curve
    },
    units: {
      totalDryMassG: 'g',
      sumMassRecoveredG: 'g',
      massLossPct: '%',
      totalPctRetained: '%',
      pctPassing75Um: '%',
      sieveSizeMm: 'mm'
    },
    validation
  }
}

export function calculateFineAggregateSg(
  input: FineAggSgRawInput,
  engineVersion: string
): CalculationOutput<AggregateSgResult> {
  const validation: ValidationIssue[] = []
  const trials: AggregateSgResult['trials'] = []

  input.trials.forEach((t, idx) => {
    const id = t.trialId || `Trial ${idx + 1}`
    const { ovenDryMassAG: a, ssdMassBG: b, pycnometerWaterMassCG: c, pycnometerSampleWaterMassDG: d } = t
    if (a <= 0) {
      validation.push({ severity: 'error', field: 'trials', message: `${id}: Oven-dry mass (A) must be positive` })
      return
    }
    if (b < a) {
      validation.push({ severity: 'error', field: 'trials', message: `${id}: SSD mass (B) cannot be less than oven-dry mass (A)` })
      return
    }
    const denomBulk = b + c - d
    const denomApp = a + c - d
    if (denomBulk <= 0 || denomApp <= 0) {
      validation.push({
        severity: 'error',
        field: 'trials',
        message: `${id}: Invalid pycnometer mass combination (B + C - D and A + C - D must be positive)`
      })
      return
    }
    const bulkSgOd = a / denomBulk
    const bulkSgSsd = b / denomBulk
    const apparentSg = a / denomApp
    const waterAbsorptionPct = ((b - a) / a) * 100
    if (bulkSgOd < 1.5 || apparentSg > 3.5) {
      validation.push({
        severity: 'warning',
        field: 'trials',
        message: `${id}: Calculated specific gravity (${round(bulkSgOd, 3)}) is outside typical aggregate range (1.5–3.5)`
      })
    }
    trials.push({
      trialId: id,
      vesselNo: t.pycnometerNo?.trim() || '',
      ssdMassAG: round(b, 2),
      pycnometerSampleWaterBG: round(d, 2),
      pycnometerWaterOnlyCG: round(c, 2),
      ovenDryMassDG: round(a, 2),
      displacedWaterG: round(denomBulk, 2),
      bulkSgOd: round(bulkSgOd, 3),
      bulkSgSsd: round(bulkSgSsd, 3),
      apparentSg: round(apparentSg, 3),
      waterAbsorptionPct: round(waterAbsorptionPct, 2)
    })
  })

  const hasErrors = validation.some((v) => v.severity === 'error')
  const avg = (vals: number[], dp: number) =>
    !hasErrors && vals.length > 0 ? round(vals.reduce((x, y) => x + y, 0) / vals.length, dp) : null

  return {
    engineVersion,
    results: {
      kind: 'FINE',
      sampleDescription: input.sampleDescription,
      projectName: input.projectName?.trim() || '',
      clientName: input.clientName?.trim() || '',
      sampleNo: input.sampleNo?.trim() || '',
      source: input.source?.trim() || '',
      materialDescription: input.materialDescription?.trim() || '',
      samplingDate: input.samplingDate?.trim() || '',
      testingDate: input.testingDate?.trim() || '',
      technicianName: input.technicianName?.trim() || '',
      preparedBy: input.preparedBy?.trim() || '',
      checkedBy: input.checkedBy?.trim() || '',
      approvedBy: input.approvedBy?.trim() || '',
      trials,
      averageBulkSgOd: avg(trials.map((t) => t.bulkSgOd), 3),
      averageBulkSgSsd: avg(trials.map((t) => t.bulkSgSsd), 3),
      averageApparentSg: avg(trials.map((t) => t.apparentSg), 3),
      averageWaterAbsorptionPct: avg(trials.map((t) => t.waterAbsorptionPct), 2)
    },
    units: { waterAbsorptionPct: '%' },
    validation
  }
}

export function calculateCoarseAggregateSg(
  input: CoarseAggSgRawInput,
  engineVersion: string
): CalculationOutput<AggregateSgResult> {
  const validation: ValidationIssue[] = []
  const trials: AggregateSgResult['trials'] = []
  const rawBulkOd: number[] = []
  const rawBulkSsd: number[] = []
  const rawApp: number[] = []
  const rawAbs: number[] = []

  input.trials.forEach((t, idx) => {
    const id = t.trialId || `Test ${idx + 1}`
    const { ovenDryMassInAirAG: d, ssdMassInAirBG: a } = t
    const hasPair = t.basketSampleInWaterBG != null && t.emptyBasketInWaterCG != null
    const submerged = hasPair ? t.basketSampleInWaterBG! - t.emptyBasketInWaterCG! : t.apparentMassInWaterCG
    if (d <= 0) {
      validation.push({ severity: 'error', field: 'trials', message: `${id}: Oven-dry mass (D) must be positive` })
      return
    }
    if (a < d) {
      validation.push({ severity: 'error', field: 'trials', message: `${id}: SSD mass (A) cannot be less than oven-dry mass (D)` })
      return
    }
    const denomBulk = a - submerged
    const denomApp = d - submerged
    if (denomBulk <= 0 || denomApp <= 0) {
      validation.push({
        severity: 'error',
        field: 'trials',
        message: `${id}: Submerged term (B - C) must be less than air masses (A and D)`
      })
      return
    }
    const bulkSgOd = d / denomBulk
    const bulkSgSsd = a / denomBulk
    const apparentSg = d / denomApp
    const waterAbsorptionPct = ((a - d) / d) * 100
    if (bulkSgOd < 1.5 || apparentSg > 3.5) {
      validation.push({
        severity: 'warning',
        field: 'trials',
        message: `${id}: Calculated specific gravity (${round(bulkSgOd, 3)}) is outside typical aggregate range (1.5–3.5)`
      })
    }
    rawBulkOd.push(bulkSgOd)
    rawBulkSsd.push(bulkSgSsd)
    rawApp.push(apparentSg)
    rawAbs.push(waterAbsorptionPct)
    trials.push({
      trialId: id,
      vesselNo: t.vesselNo?.trim() || undefined,
      ssdMassAG: round(a, 1),
      basketSampleWaterBG: t.basketSampleInWaterBG != null ? round(t.basketSampleInWaterBG, 1) : null,
      emptyBasketWaterCG: t.emptyBasketInWaterCG != null ? round(t.emptyBasketInWaterCG, 1) : null,
      ovenDryMassDG: round(d, 1),
      displacedWaterG: round(denomBulk, 1),
      bulkSgOd: round(bulkSgOd, 3),
      bulkSgSsd: round(bulkSgSsd, 3),
      apparentSg: round(apparentSg, 3),
      waterAbsorptionPct: round(waterAbsorptionPct, 3)
    })
  })

  const hasErrors = validation.some((v) => v.severity === 'error')
  const avg = (vals: number[], dp: number) =>
    !hasErrors && vals.length > 0 ? round(vals.reduce((x, y) => x + y, 0) / vals.length, dp) : null

  return {
    engineVersion,
    results: {
      kind: 'COARSE',
      sampleDescription: input.sampleDescription,
      method: input.method ?? 'WIRE_BASKET',
      source: input.source?.trim() || '',
      materialDescription: input.materialDescription?.trim() || '',
      projectName: input.projectName?.trim() || '',
      clientName: input.clientName?.trim() || '',
      sampleNo: input.sampleNo?.trim() || '',
      technicianName: input.technicianName?.trim() || '',
      testedBy: input.testedBy?.trim() || '',
      checkedBy: input.checkedBy?.trim() || '',
      approvedBy: input.approvedBy?.trim() || '',
      trials,
      averageBulkSgOd: avg(rawBulkOd, 3),
      averageBulkSgSsd: avg(rawBulkSsd, 3),
      averageApparentSg: avg(rawApp, 3),
      averageWaterAbsorptionPct: avg(rawAbs, 3)
    },
    units: { waterAbsorptionPct: '%' },
    validation
  }
}

export function calculateSiltClay(input: SiltClayRawInput, engineVersion: string): CalculationOutput<SiltClayResult> {
  const validation: ValidationIssue[] = []
  const trials: SiltClayResult['trials'] = []

  input.trials.forEach((t, idx) => {
    const id = t.trialId || `Trial ${idx + 1}`
    if (t.initialDryMassG <= 0) {
      validation.push({ severity: 'error', field: 'trials', message: `${id}: Initial dry mass must be positive` })
      return
    }
    if (t.finalDryMassG > t.initialDryMassG) {
      validation.push({
        severity: 'error',
        field: 'trials',
        message: `${id}: Final washed dry mass cannot exceed initial dry mass`
      })
      return
    }
    const loss = t.initialDryMassG - t.finalDryMassG
    const pct = (loss / t.initialDryMassG) * 100
    trials.push({
      trialId: id,
      initialDryMassG: round(t.initialDryMassG, 2),
      finalDryMassG: round(t.finalDryMassG, 2),
      lossMassG: round(loss, 2),
      pctFiner75Um: round(pct, 2)
    })
  })

  const hasErrors = validation.some((v) => v.severity === 'error')
  const averagePctFiner75Um =
    !hasErrors && trials.length > 0 ? round(trials.reduce((a, b) => a + b.pctFiner75Um, 0) / trials.length, 2) : null

  return {
    engineVersion,
    results: {
      washingMethod: input.washingMethod,
      observations: input.observations,
      trials,
      averagePctFiner75Um
    },
    units: { pctFiner75Um: '%', averagePctFiner75Um: '%' },
    validation
  }
}

export function calculatePassing0063(
  input: AggregatePassing0063RawInput,
  engineVersion: string
): CalculationOutput<AggregatePassing0063Result> {
  const validation: ValidationIssue[] = []
  const trials: Passing0063TrialResult[] = []
  const validPassing: number[] = []
  const validRetained: number[] = []

  input.trials.forEach((t, idx) => {
    const id = t.trialId || String(idx + 1)
    const a = t.initialDryMassAG
    const b = t.dryMassAfterWashingBG
    const active = a > 0 || b > 0

    if (!active) {
      trials.push({
        trialId: id,
        active: false,
        initialDryMassAG: 0,
        dryMassAfterWashingBG: 0,
        massPassingG: null,
        pctPassing0063: null,
        pctRetained0063: null
      })
      return
    }

    if (a <= 0) {
      validation.push({
        severity: 'error',
        field: 'trials',
        message: `Test ${id}: Initial dry weight before washing (A) must be greater than zero`
      })
      trials.push({
        trialId: id,
        active: true,
        initialDryMassAG: round(a, 2),
        dryMassAfterWashingBG: round(b, 2),
        massPassingG: null,
        pctPassing0063: null,
        pctRetained0063: null
      })
      return
    }

    if (b > a) {
      validation.push({
        severity: 'error',
        field: 'trials',
        message: `Test ${id}: Dry weight after washing on 0.063 mm sieve (B) cannot exceed initial dry weight before washing (A)`
      })
      trials.push({
        trialId: id,
        active: true,
        initialDryMassAG: round(a, 2),
        dryMassAfterWashingBG: round(b, 2),
        massPassingG: null,
        pctPassing0063: null,
        pctRetained0063: null
      })
      return
    }

    const passingG = a - b
    const pctPass = (passingG / a) * 100
    const pctRet = (b / a) * 100
    validPassing.push(pctPass)
    validRetained.push(pctRet)

    trials.push({
      trialId: id,
      active: true,
      initialDryMassAG: round(a, 2),
      dryMassAfterWashingBG: round(b, 2),
      massPassingG: round(passingG, 2),
      pctPassing0063: round(pctPass, 2),
      pctRetained0063: round(pctRet, 2)
    })
  })

  if (!trials.some((t) => t.active)) {
    validation.push({
      severity: 'error',
      field: 'trials',
      message: 'At least one active test determination with positive initial dry mass (A) is required'
    })
  }

  const hasErrors = validation.some((v) => v.severity === 'error')
  const averagePctPassing0063 =
    !hasErrors && validPassing.length > 0
      ? round(validPassing.reduce((x, y) => x + y, 0) / validPassing.length, 2)
      : null
  const averagePctRetained0063 =
    !hasErrors && validRetained.length > 0
      ? round(validRetained.reduce((x, y) => x + y, 0) / validRetained.length, 2)
      : null

  if (!hasErrors && validPassing.length >= 2) {
    const spread = Math.max(...validPassing) - Math.min(...validPassing)
    if (spread > 2.0) {
      validation.push({
        severity: 'warning',
        field: 'trials',
        message: `Repeatability spread across tests (${round(spread, 2)}%) exceeds 2.0% threshold`
      })
    }
  }

  const specMax = input.specMaxPassingPct ?? null
  let specPass: boolean | null = null
  if (specMax != null && averagePctPassing0063 != null) {
    specPass = averagePctPassing0063 <= specMax
    if (!specPass) {
      validation.push({
        severity: 'warning',
        field: 'specMaxPassingPct',
        message: `Average % Passing 0.063 mm (${averagePctPassing0063}%) exceeds specified limit (<= ${specMax}%)`
      })
    }
  }

  return {
    engineVersion,
    results: {
      projectName: input.projectName?.trim() || '',
      clientName: input.clientName?.trim() || '',
      sampleReference: input.sampleReference?.trim() || '',
      samplingDate: input.samplingDate?.trim() || '',
      testingDate: input.testingDate?.trim() || '',
      source: input.source?.trim() || '',
      sampleDescription: input.sampleDescription?.trim() || '',
      technicianName: input.technicianName?.trim() || '',
      specMaxPassingPct: specMax,
      preparedBy: input.preparedBy?.trim() || '',
      checkedBy: input.checkedBy?.trim() || '',
      approvedBy: input.approvedBy?.trim() || '',
      observations: input.observations,
      trials,
      averagePctPassing0063,
      averagePctRetained0063,
      specPass
    },
    units: {
      massPassingG: 'g',
      pctPassing0063: '%',
      pctRetained0063: '%',
      averagePctPassing0063: '%',
      averagePctRetained0063: '%'
    },
    validation
  }
}

export function calculateSandBulking(input: SandBulkingRawInput, engineVersion: string): CalculationOutput<SandBulkingResult> {
  const validation: ValidationIssue[] = []
  const trials: SandBulkingResult['trials'] = []

  input.trials.forEach((t, idx) => {
    const id = t.trialId || `Trial ${idx + 1}`
    if (t.saturatedVolumeMl <= 0) {
      validation.push({ severity: 'error', field: 'trials', message: `${id}: Saturated sand volume must be positive` })
      return
    }
    if (t.initialWetVolumeMl < t.saturatedVolumeMl) {
      validation.push({
        severity: 'warning',
        field: 'trials',
        message: `${id}: Initial wet volume is lower than saturated volume; verify cylinder readings`
      })
    }
    const pct = ((t.initialWetVolumeMl - t.saturatedVolumeMl) / t.saturatedVolumeMl) * 100
    trials.push({
      trialId: id,
      initialWetVolumeMl: round(t.initialWetVolumeMl, 1),
      saturatedVolumeMl: round(t.saturatedVolumeMl, 1),
      bulkingPct: round(pct, 1)
    })
  })

  const hasErrors = validation.some((v) => v.severity === 'error')
  const averageBulkingPct =
    !hasErrors && trials.length > 0 ? round(trials.reduce((a, b) => a + b.bulkingPct, 0) / trials.length, 1) : null

  return {
    engineVersion,
    results: {
      moistureCondition: input.moistureCondition,
      observations: input.observations,
      trials,
      averageBulkingPct
    },
    units: { bulkingPct: '%', averageBulkingPct: '%' },
    validation
  }
}

const COLOUR_LABELS: Record<OrganicColourPlate, string> = {
  PLATE_1: 'Organic Plate No. 1 (Clear / Very Light)',
  PLATE_2: 'Organic Plate No. 2 (Light Straw)',
  PLATE_3: 'Organic Plate No. 3 (Gardner Standard No. 11 / Reference)',
  PLATE_4: 'Organic Plate No. 4 (Amber / Darker)',
  PLATE_5: 'Organic Plate No. 5 (Dark Brown)',
  LIGHTER_THAN_STANDARD: 'Lighter than standard colour reference',
  EQUAL_TO_STANDARD: 'Equal to standard colour reference',
  DARKER_THAN_STANDARD: 'Darker than standard colour reference'
}

export function calculateOrganicImpurities(
  input: OrganicImpuritiesRawInput,
  engineVersion: string
): CalculationOutput<OrganicImpuritiesResult> {
  const validation: ValidationIssue[] = []
  if (input.colourObserved === 'PLATE_4' || input.colourObserved === 'PLATE_5' || input.colourObserved === 'DARKER_THAN_STANDARD') {
    if (input.conclusion === 'SATISFACTORY') {
      validation.push({
        severity: 'warning',
        field: 'conclusion',
        message: 'Colour darker than reference standard normally requires further mortar-strength verification'
      })
    }
  }
  const conclusionText =
    input.conclusion === 'SATISFACTORY'
      ? 'Satisfactory (no injurious organic impurities indicated)'
      : input.conclusion === 'REQUIRES_FURTHER_TESTING'
        ? 'Darker colour noted; further strength-ratio testing advised'
        : 'Unsatisfactory (excessive organic impurities indicated)'

  return {
    engineVersion,
    results: {
      preparationMethod: input.preparationMethod,
      colourObserved: input.colourObserved,
      standardReference: input.standardReference,
      observations: input.observations,
      conclusion: input.conclusion,
      qualitativeSummary: `${COLOUR_LABELS[input.colourObserved]} vs ${input.standardReference} — ${conclusionText}`
    },
    units: {},
    validation
  }
}

function calculateFractionLossTest(
  testKind: 'ACV' | 'AIV',
  input: AggregateAcvRawInput | AggregateAivRawInput,
  engineVersion: string
): CalculationOutput<AcvAivResult> {
  const validation: ValidationIssue[] = []
  const trials: AcvAivResult['trials'] = []

  input.trials.forEach((t, idx) => {
    const id = t.trialId || `${testKind}-${idx + 1}`
    if (t.initialMassG <= 0) {
      validation.push({ severity: 'error', field: 'trials', message: `${id}: Initial sample mass (A) must be positive` })
      return
    }
    const baseMass = t.massAfterCrushingG != null ? t.massAfterCrushingG : t.initialMassG
    if (baseMass <= 0) {
      validation.push({ severity: 'error', field: 'trials', message: `${id}: Mass after crushing (B) must be positive` })
      return
    }
    if (t.passingMassG > baseMass) {
      validation.push({ severity: 'error', field: 'trials', message: `${id}: Passing mass (D) cannot exceed mass after crushing (B)` })
      return
    }
    let massCheckDiffG: number | null = null
    if (t.retainedMassG != null) {
      massCheckDiffG = round(t.retainedMassG + t.passingMassG - baseMass, 1)
      const massLimitG = testKind === 'ACV' ? 10 : 1
      if (Math.abs(massCheckDiffG) > massLimitG) {
        validation.push({
          severity: 'warning',
          field: 'trials',
          message: `${id}: C + D (${round(t.retainedMassG + t.passingMassG, 1)} g) differs from B (${round(baseMass, 1)} g) by ${Math.abs(massCheckDiffG).toFixed(1)} g (> ${massLimitG} g) — repeat the test`
        })
      }
    }
    trials.push({
      trialId: id,
      aggregateFraction: t.aggregateFraction,
      testSieveMm: t.testSieveMm,
      initialMassG: round(t.initialMassG, 1),
      massAfterCrushingG: t.massAfterCrushingG != null ? round(t.massAfterCrushingG, 1) : null,
      retainedMassG: t.retainedMassG != null ? round(t.retainedMassG, 1) : null,
      massCheckDiffG,
      passingMassG: round(t.passingMassG, 1),
      valuePct: round((t.passingMassG / baseMass) * 100, 1)
    })
  })

  const hasErrors = validation.some((v) => v.severity === 'error')
  let averagePct: number | null = null
  let spreadPct: number | null = null
  if (!hasErrors && trials.length > 0) {
    averagePct = round(trials.reduce((a, b) => a + b.valuePct, 0) / trials.length, 1)
    const vals = trials.map((t) => t.valuePct)
    spreadPct = round(Math.max(...vals) - Math.min(...vals), 1)
    if (trials.length > 1 && spreadPct > 2) {
      validation.push({
        severity: 'warning',
        field: 'trials',
        message: `Replicate ${testKind} spread is ${spreadPct}% (> 2.0%); check specimen consistency`
      })
    }
  }

  return {
    engineVersion,
    results: {
      testKind,
      projectName: input.projectName?.trim() || '',
      clientName: input.clientName?.trim() || '',
      sampleReference: input.sampleReference?.trim() || '',
      samplingDate: input.samplingDate?.trim() || '',
      testingDate: input.testingDate?.trim() || '',
      technicianName: input.technicianName?.trim() || '',
      sampleDescription: input.sampleDescription?.trim() || '',
      source: input.source?.trim() || '',
      specifiedLimit: input.specifiedLimit?.trim() || '',
      preparedBy: input.preparedBy?.trim() || '',
      checkedBy: input.checkedBy?.trim() || '',
      approvedBy: input.approvedBy?.trim() || '',
      observations: input.observations,
      trials,
      averagePct,
      spreadPct
    },
    units: { valuePct: '%', averagePct: '%' },
    validation
  }
}

export const calculateAcv = (input: AggregateAcvRawInput, engineVersion: string) =>
  calculateFractionLossTest('ACV', input, engineVersion)

export const calculateAiv = (input: AggregateAivRawInput, engineVersion: string) =>
  calculateFractionLossTest('AIV', input, engineVersion)

function computeTfvSection(
  condition: 'DRY' | 'SOAKED',
  rawTrials: TfvTrialInput[],
  validation: ValidationIssue[],
  requireAtLeastOne: boolean
): TfvSectionResult {
  const trials: TfvTrialResult[] = []
  let hasError = false

  rawTrials.forEach((t, idx) => {
    const id = t.trialId || `${idx + 1}`
    const active = t.crushingForceKn > 0 || t.massAfterCrushingM1G > 0 || t.massPassingM2G > 0
    if (!active) {
      trials.push({
        trialId: id,
        crushingForceKn: 0,
        massAfterCrushingM1G: 0,
        massRetainedM3G: t.massRetainedM3G ?? null,
        massPassingM2G: 0,
        massCheckDiffG: null,
        finesPctM: null,
        withinSpecRange: false,
        discarded: !!t.discarded,
        active: false
      })
      return
    }

    if (t.crushingForceKn <= 0) {
      hasError = true
      validation.push({
        severity: 'error',
        field: condition === 'DRY' ? 'dryTrials' : 'soakedTrials',
        message: `${condition} Test ${id}: Crushing force (f) must be positive`
      })
    }
    if (t.massAfterCrushingM1G <= 0) {
      hasError = true
      validation.push({
        severity: 'error',
        field: condition === 'DRY' ? 'dryTrials' : 'soakedTrials',
        message: `${condition} Test ${id}: Mass after crushing (M1) must be positive`
      })
    }
    if (t.massPassingM2G > t.massAfterCrushingM1G && t.massAfterCrushingM1G > 0) {
      hasError = true
      validation.push({
        severity: 'error',
        field: condition === 'DRY' ? 'dryTrials' : 'soakedTrials',
        message: `${condition} Test ${id}: Mass passing 2.36 mm (M2) cannot exceed M1`
      })
    }

    const finesPctM =
      t.massAfterCrushingM1G > 0 && t.massPassingM2G <= t.massAfterCrushingM1G
        ? round((t.massPassingM2G / t.massAfterCrushingM1G) * 100, 2)
        : null
    const withinSpecRange = finesPctM != null && finesPctM >= 7.5 && finesPctM <= 12.5

    let massCheckDiffG: number | null = null
    if (t.massRetainedM3G != null && t.massAfterCrushingM1G > 0) {
      massCheckDiffG = round(t.massRetainedM3G + t.massPassingM2G - t.massAfterCrushingM1G, 1)
      if (Math.abs(massCheckDiffG) > 10) {
        validation.push({
          severity: 'warning',
          field: condition === 'DRY' ? 'dryTrials' : 'soakedTrials',
          message: `${condition} Test ${id}: M3 + M2 (${round(t.massRetainedM3G + t.massPassingM2G, 1)} g) differs from M1 (${round(t.massAfterCrushingM1G, 1)} g) by ${Math.abs(massCheckDiffG).toFixed(1)} g (> 10 g)`
        })
      }
    }

    if (finesPctM != null && !t.discarded && !withinSpecRange) {
      validation.push({
        severity: 'warning',
        field: condition === 'DRY' ? 'dryTrials' : 'soakedTrials',
        message: `${condition} Test ${id}: m = ${finesPctM.toFixed(2)}% is outside BS 812-111 range (7.5%–12.5%) — discard or adjust crushing force`
      })
    }

    trials.push({
      trialId: id,
      crushingForceKn: round(t.crushingForceKn, 1),
      massAfterCrushingM1G: round(t.massAfterCrushingM1G, 1),
      massRetainedM3G: t.massRetainedM3G != null ? round(t.massRetainedM3G, 1) : null,
      massPassingM2G: round(t.massPassingM2G, 1),
      massCheckDiffG,
      finesPctM,
      withinSpecRange,
      discarded: !!t.discarded,
      active: true
    })
  })

  const included = trials.filter(
    (t) => t.active && !t.discarded && t.finesPctM != null && t.crushingForceKn > 0
  )

  if (requireAtLeastOne && included.length === 0) {
    validation.push({
      severity: 'error',
      field: 'dryTrials',
      message: 'Enter at least one valid non-discarded Dry TFV specimen'
    })
    return { condition, trials, averageFinesPctM: null, averageForceKn: null, tfvKn: null }
  }

  if (hasError || included.length === 0) {
    return { condition, trials, averageFinesPctM: null, averageForceKn: null, tfvKn: null }
  }

  const averageFinesPctM = round(included.reduce((a, b) => a + b.finesPctM!, 0) / included.length, 2)
  const averageForceKn = round(included.reduce((a, b) => a + b.crushingForceKn, 0) / included.length, 1)
  const tfvKn = round((14 * averageForceKn) / (averageFinesPctM + 4), 1)

  return {
    condition,
    trials,
    averageFinesPctM,
    averageForceKn,
    tfvKn
  }
}

export function calculateTfv(
  input: AggregateTfvRawInput,
  engineVersion: string
): CalculationOutput<AggregateTfvResult> {
  const validation: ValidationIssue[] = []
  const specMinTfvKn = input.specMinTfvKn ?? 110
  const specMinWetDryPct = input.specMinWetDryPct ?? 75

  const dry = computeTfvSection('DRY', input.dryTrials, validation, true)
  const soaked = computeTfvSection('SOAKED', input.soakedTrials ?? [], validation, false)

  const wetDryRatioPct =
    dry.tfvKn != null && dry.tfvKn > 0 && soaked.tfvKn != null
      ? round((soaked.tfvKn / dry.tfvKn) * 100, 1)
      : null

  const drySpecPass = dry.tfvKn != null ? dry.tfvKn >= specMinTfvKn : null
  const soakedSpecPass = soaked.tfvKn != null ? soaked.tfvKn >= specMinTfvKn : null
  const wetDrySpecPass = wetDryRatioPct != null ? wetDryRatioPct >= specMinWetDryPct : null

  if (soakedSpecPass === false) {
    validation.push({
      severity: 'warning',
      field: 'soakedTrials',
      message: `Soaked TFV (${soaked.tfvKn} kN) is below minimum specification (> ${specMinTfvKn} kN)`
    })
  }
  if (wetDrySpecPass === false) {
    validation.push({
      severity: 'warning',
      field: 'soakedTrials',
      message: `Wet / Dry TFV ratio (${wetDryRatioPct}%) is below minimum specification (> ${specMinWetDryPct}%)`
    })
  }

  return {
    engineVersion,
    results: {
      projectName: input.projectName?.trim() || '',
      clientName: input.clientName?.trim() || '',
      sampleReference: input.sampleReference?.trim() || '',
      samplingDate: input.samplingDate?.trim() || '',
      testingDate: input.testingDate?.trim() || '',
      source: input.source?.trim() || '',
      technicianName: input.technicianName?.trim() || '',
      sampleDescription: input.sampleDescription?.trim() || '',
      testSieveMm: input.testSieveMm ?? 2.36,
      specMinTfvKn,
      specMinWetDryPct,
      testedBy: input.testedBy?.trim() || '',
      checkedBy: input.checkedBy?.trim() || '',
      approvedBy: input.approvedBy?.trim() || '',
      observations: input.observations,
      dry,
      soaked,
      wetDryRatioPct,
      drySpecPass,
      soakedSpecPass,
      wetDrySpecPass
    },
    units: {
      tfvKn: 'kN',
      wetDryRatioPct: '%'
    },
    validation
  }
}

function computeShapeSection(
  indexKind: 'FLAKINESS' | 'ELONGATION',
  rawFractions: ShapeFractionRowInput[],
  totalSampleMassG: number | null | undefined,
  validation: ValidationIssue[],
  isPrimary: boolean
): ShapeSectionSummaryResult {
  const prefix = isPrimary ? '' : `${indexKind === 'FLAKINESS' ? 'FI' : 'EI'} `
  const fractions: ShapeSectionSummaryResult['fractions'] = []
  let sectionHasErrors = false

  const subTotalMassRaw = rawFractions.reduce((a, f) => a + Math.max(0, f.fractionMassG), 0)

  rawFractions.forEach((f, idx) => {
    const label = f.fractionLabel || `Fraction ${idx + 1}`
    if (f.fractionMassG < 0) {
      sectionHasErrors = true
      validation.push({ severity: 'error', field: 'fractions', message: `${prefix}${label}: Fraction mass cannot be negative` })
      return
    }
    if (f.gaugeMassG > f.fractionMassG) {
      sectionHasErrors = true
      validation.push({
        severity: 'error',
        field: 'fractions',
        message: `${prefix}${label}: Gauge mass cannot exceed fraction tested mass`
      })
      return
    }
    const pctFracExact = subTotalMassRaw > 0 ? (f.fractionMassG / subTotalMassRaw) * 100 : 0
    const pctFraction = round(pctFracExact, 2)
    const excludedBelow5Pct = f.fractionMassG <= 0 || pctFracExact < 5
    const retainedMassG =
      indexKind === 'FLAKINESS'
        ? (f.retainedMassG != null ? round(f.retainedMassG, 1) : round(Math.max(0, f.fractionMassG - f.gaugeMassG), 1))
        : round(f.gaugeMassG, 1)

    fractions.push({
      fractionLabel: label,
      sieveRangeMm: f.sieveRangeMm,
      passingMm: f.passingMm ?? null,
      retainedMm: f.retainedMm ?? null,
      gaugeDimensionMm: f.gaugeDimensionMm ?? null,
      fractionMassG: round(f.fractionMassG, 1),
      pctFraction,
      gaugeMassG: round(f.gaugeMassG, 1),
      retainedMassG,
      pctInFraction: f.fractionMassG > 0 ? round((f.gaugeMassG / f.fractionMassG) * 100, 1) : 0,
      excludedBelow5Pct
    })
  })

  if (isPrimary && subTotalMassRaw <= 0) {
    sectionHasErrors = true
    validation.push({
      severity: 'error',
      field: 'fractions',
      message: 'At least one aggregate fraction must have a positive mass'
    })
  }

  const subTotalMassG = round(fractions.reduce((a, b) => a + b.fractionMassG, 0), 1)
  const subTotalGaugeMassG = round(fractions.reduce((a, b) => a + b.gaugeMassG, 0), 1)

  const included = fractions.filter((f) => !f.excludedBelow5Pct && f.fractionMassG > 0)
  const totalTestedMassG = included.length > 0 ? round(included.reduce((a, b) => a + b.fractionMassG, 0), 1) : subTotalMassG
  const totalGaugeMassG = included.length > 0 ? round(included.reduce((a, b) => a + b.gaugeMassG, 0), 1) : subTotalGaugeMassG

  const indexPct = !sectionHasErrors && totalTestedMassG > 0 ? round((totalGaugeMassG / totalTestedMassG) * 100, 1) : null

  return {
    indexKind,
    totalSampleMassG: totalSampleMassG ?? null,
    fractions,
    subTotalMassG,
    subTotalGaugeMassG,
    totalTestedMassG,
    totalGaugeMassG,
    indexPct
  }
}

function calculateShapeIndex(
  indexKind: 'FLAKINESS' | 'ELONGATION',
  input: FlakinessRawInput | ElongationRawInput,
  engineVersion: string
): CalculationOutput<ShapeIndexResult> {
  const validation: ValidationIssue[] = []
  const primary = computeShapeSection(indexKind, input.fractions, input.totalSampleMassG, validation, true)

  const compFractions = input.companionFractions ?? []
  const hasCompanion = compFractions.some((f) => f.fractionMassG > 0)
  const companionKind: 'FLAKINESS' | 'ELONGATION' = indexKind === 'FLAKINESS' ? 'ELONGATION' : 'FLAKINESS'
  const companionResult = hasCompanion
    ? computeShapeSection(companionKind, compFractions, input.companionTotalSampleMassG, validation, false)
    : null

  return {
    engineVersion,
    results: {
      indexKind,
      observations: input.observations,
      projectName: input.projectName?.trim() || '',
      clientName: input.clientName?.trim() || '',
      sampleReference: input.sampleReference?.trim() || '',
      samplingDate: input.samplingDate?.trim() || '',
      testingDate: input.testingDate?.trim() || '',
      technicianName: input.technicianName?.trim() || '',
      sampleDescription: input.sampleDescription?.trim() || '',
      materialSource: input.materialSource?.trim() || '',
      totalSampleMassG: primary.totalSampleMassG ?? null,
      preparedBy: input.preparedBy?.trim() || '',
      checkedBy: input.checkedBy?.trim() || '',
      approvedBy: input.approvedBy?.trim() || '',
      fractions: primary.fractions,
      subTotalMassG: primary.subTotalMassG,
      subTotalGaugeMassG: primary.subTotalGaugeMassG,
      totalTestedMassG: primary.totalTestedMassG,
      totalGaugeMassG: primary.totalGaugeMassG,
      indexPct: primary.indexPct,
      companionResult
    },
    units: { indexPct: '%' },
    validation
  }
}

export const calculateFlakiness = (input: FlakinessRawInput, engineVersion: string) =>
  calculateShapeIndex('FLAKINESS', input, engineVersion)

export const calculateElongation = (input: ElongationRawInput, engineVersion: string) =>
  calculateShapeIndex('ELONGATION', input, engineVersion)

const LA_GRADING_SPECS: Record<LaGradingCode, { revolutions: number; balls: number }> = {
  A: { revolutions: 500, balls: 12 },
  B: { revolutions: 500, balls: 11 },
  C: { revolutions: 500, balls: 8 },
  D: { revolutions: 500, balls: 6 },
  '1': { revolutions: 1000, balls: 12 },
  '2': { revolutions: 1000, balls: 12 },
  '3': { revolutions: 1000, balls: 12 }
}

export function calculateLaAbrasion(
  input: LaAbrasionRawInput,
  engineVersion: string
): CalculationOutput<LaAbrasionResult> {
  const validation: ValidationIssue[] = []
  if (input.initialMassG <= 0) {
    validation.push({ severity: 'error', field: 'initialMassG', message: 'Initial sample mass must be positive' })
  }
  if (input.finalRetainedMassG > input.initialMassG) {
    validation.push({
      severity: 'error',
      field: 'finalRetainedMassG',
      message: 'Final retained mass cannot exceed initial sample mass'
    })
  }

  const expected = LA_GRADING_SPECS[input.grading]
  if (input.revolutions !== expected.revolutions) {
    validation.push({
      severity: 'warning',
      field: 'revolutions',
      message: `Grading ${input.grading} normally specifies ${expected.revolutions} revolutions (entered ${input.revolutions})`
    })
  }
  if (input.steelBallCount !== expected.balls) {
    validation.push({
      severity: 'warning',
      field: 'steelBallCount',
      message: `Grading ${input.grading} normally specifies ${expected.balls} steel spheres (entered ${input.steelBallCount})`
    })
  }

  const hasErrors = validation.some((v) => v.severity === 'error')
  const lossMassG = round(Math.max(0, input.initialMassG - input.finalRetainedMassG), 1)
  const abrasionLossPct = !hasErrors && input.initialMassG > 0 ? round((lossMassG / input.initialMassG) * 100, 1) : null

  return {
    engineVersion,
    results: {
      grading: input.grading,
      revolutions: input.revolutions,
      steelBallCount: input.steelBallCount,
      abrasiveChargeMassG: input.abrasiveChargeMassG,
      initialMassG: round(input.initialMassG, 1),
      finalRetainedMassG: round(input.finalRetainedMassG, 1),
      lossMassG,
      testSieveMm: input.testSieveMm,
      abrasionLossPct,
      observations: input.observations
    },
    units: { abrasionLossPct: '%' },
    validation
  }
}

export function calculateBulkDensityVoids(
  input: BulkDensityVoidsRawInput,
  engineVersion: string
): CalculationOutput<BulkDensityVoidsResult> {
  const validation: ValidationIssue[] = []

  const evaluateTrials = (list: BulkDensityTrialInput[], prefix: string) => {
    const out: BulkDensityTrialResult[] = []
    list.forEach((t, idx) => {
      const id = t.trialId || `${prefix}${idx + 1}`
      const volCm3 = t.volumeCm3 != null ? t.volumeCm3 : t.measureVolumeL * 1000
      const volL = volCm3 / 1000
      if (volCm3 <= 0) {
        validation.push({ severity: 'error', field: 'trials', message: `${prefix} ${id}: Container volume must be positive` })
        return
      }
      const netMassG = t.measurePlusAggMassG - t.measureMassG
      if (netMassG <= 0) {
        validation.push({
          severity: 'error',
          field: 'trials',
          message: `${prefix} ${id}: Mass of sample + can must exceed mass of can`
        })
        return
      }
      const densityGCm3 = netMassG / volCm3
      const bdKg = densityGCm3 * 1000
      const voids = t.aggregateSg != null && t.aggregateSg > 0 ? (1 - bdKg / (t.aggregateSg * 1000)) * 100 : null
      if (voids != null && (voids < 5 || voids > 70)) {
        validation.push({
          severity: 'warning',
          field: 'trials',
          message: `${prefix} ${id}: Calculated voids (${round(voids, 1)}%) is outside typical aggregate range`
        })
      }
      out.push({
        trialId: id,
        measureMassG: round(t.measureMassG, 2),
        measurePlusAggMassG: round(t.measurePlusAggMassG, 2),
        netAggregateMassG: round(netMassG, 2),
        measureVolumeL: round(volL, 4),
        volumeCm3: round(volCm3, 3),
        densityGCm3: round(densityGCm3, 4),
        bulkDensityKgM3: Math.round(bdKg),
        bulkDensityMgM3: round(densityGCm3, 3),
        voidsPct: voids != null ? round(voids, 1) : null
      })
    })
    return out
  }

  const trials = evaluateTrials(input.trials, input.compactionMethod === 'LOOSE' ? 'Loose' : 'Rodded')
  const looseTrials = input.looseTrials ? evaluateTrials(input.looseTrials, 'Loose') : []

  const hasErrors = validation.some((v) => v.severity === 'error')
  const avgKg =
    !hasErrors && trials.length > 0 ? Math.round(trials.reduce((a, b) => a + b.bulkDensityKgM3, 0) / trials.length) : null
  const avgMg =
    !hasErrors && trials.length > 0 ? round(trials.reduce((a, b) => a + b.bulkDensityMgM3, 0) / trials.length, 3) : null
  const avgRoddedG =
    !hasErrors && trials.length > 0
      ? round(trials.reduce((a, b) => a + (b.densityGCm3 ?? b.bulkDensityMgM3), 0) / trials.length, 4)
      : null
  const voidVals = trials.map((t) => t.voidsPct).filter((v): v is number => v != null)
  const avgVoids = !hasErrors && voidVals.length > 0 ? round(voidVals.reduce((a, b) => a + b, 0) / voidVals.length, 1) : null

  const avgLooseG =
    !hasErrors && looseTrials.length > 0
      ? round(looseTrials.reduce((a, b) => a + (b.densityGCm3 ?? b.bulkDensityMgM3), 0) / looseTrials.length, 4)
      : null
  const avgLooseKg =
    !hasErrors && looseTrials.length > 0
      ? Math.round(looseTrials.reduce((a, b) => a + b.bulkDensityKgM3, 0) / looseTrials.length)
      : null
  const looseVoids = looseTrials.map((t) => t.voidsPct).filter((v): v is number => v != null)
  const avgLooseVoids =
    !hasErrors && looseVoids.length > 0 ? round(looseVoids.reduce((a, b) => a + b, 0) / looseVoids.length, 1) : null

  return {
    engineVersion,
    results: {
      compactionMethod: input.compactionMethod,
      sampleSource: input.sampleSource?.trim() || '',
      sampleDescription: input.sampleDescription?.trim() || '',
      observations: input.observations,
      trials,
      averageRoddedGCm3: avgRoddedG,
      averageBulkDensityKgM3: avgKg,
      averageBulkDensityMgM3: avgMg,
      averageVoidsPct: avgVoids,
      ...(input.looseTrials ? { looseTrials, averageLooseGCm3: avgLooseG, averageLooseKgM3: avgLooseKg, averageLooseVoidsPct: avgLooseVoids } : {})
    },
    units: {
      densityGCm3: 'g/cm³',
      averageRoddedGCm3: 'g/cm³',
      averageLooseGCm3: 'g/cm³',
      averageBulkDensityKgM3: 'kg/m³',
      averageBulkDensityMgM3: 'Mg/m³',
      averageVoidsPct: '%'
    },
    validation
  }
}
