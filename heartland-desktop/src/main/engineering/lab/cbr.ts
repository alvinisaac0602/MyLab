import type {
  CalculationOutput,
  CbrCompactionTargetResult,
  CbrCurvePoint,
  CbrEffortSpecimenResult,
  CbrMode,
  CbrRawInput,
  CbrResult,
  CbrThreePointSummary,
  MoistureTrialInput,
  ValidationIssue
} from '@shared/lab'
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

function evalMoistureGroup(trials: MoistureTrialInput[] | undefined): number | null {
  if (!trials || trials.length === 0) return null
  const valid: number[] = []
  for (const t of trials) {
    const water = t.wetSoilPlusContainerG - t.drySoilPlusContainerG
    const dry = t.drySoilPlusContainerG - t.containerMassG
    if (dry > 0 && water >= 0) valid.push((water / dry) * 100)
  }
  if (valid.length === 0) return null
  return valid.reduce((a, b) => a + b, 0) / valid.length
}

const THREE_POINT_COMPACTION_LEVELS = [98, 95, 93, 90] as const

interface ThreePointRawMeta {
  label: string
  dryDensityRaw: number | null
  dryDensityKgM3: number | null
  moisturePct: number | null
  swellPct: number
  cbr25Pct: number | null
  cbr50Pct: number | null
  reportedCbrRaw: number | null
  reportedCbrPct: number | null
}

function buildThreePointSummary(
  rawMeta: ThreePointRawMeta[],
  mddKgM3: number | null,
  omcPct: number | null,
  nmcPct: number | null
): CbrThreePointSummary {
  const validPts = rawMeta.filter(
    (p) =>
      p.dryDensityRaw != null &&
      p.dryDensityKgM3 != null &&
      p.reportedCbrRaw != null &&
      p.reportedCbrPct != null &&
      p.cbr25Pct != null &&
      p.cbr50Pct != null
  )

  let slopeRaw: number | null = null
  let interceptRaw: number | null = null
  let rSquaredRaw: number | null = null

  if (validPts.length >= 2) {
    const n = validPts.length
    const meanX = validPts.reduce((acc, p) => acc + p.reportedCbrRaw!, 0) / n
    const meanY = validPts.reduce((acc, p) => acc + p.dryDensityRaw!, 0) / n
    const ssX = validPts.reduce((acc, p) => acc + (p.reportedCbrRaw! - meanX) ** 2, 0)
    const ssY = validPts.reduce((acc, p) => acc + (p.dryDensityRaw! - meanY) ** 2, 0)
    const spXY = validPts.reduce(
      (acc, p) => acc + (p.reportedCbrRaw! - meanX) * (p.dryDensityRaw! - meanY),
      0
    )
    if (ssX > 0) {
      slopeRaw = spXY / ssX
      interceptRaw = meanY - slopeRaw * meanX
      rSquaredRaw = ssY > 0 ? Math.min(1, Math.max(0, (spXY * spXY) / (ssX * ssY))) : 1
    }
  }

  const targets: CbrCompactionTargetResult[] = []
  if (mddKgM3 != null && mddKgM3 > 0) {
    const minDD = validPts.length > 0 ? Math.min(...validPts.map((p) => p.dryDensityRaw!)) : null
    const maxDD = validPts.length > 0 ? Math.max(...validPts.map((p) => p.dryDensityRaw!)) : null
    const sortedByDd = [...validPts].sort((a, b) => a.dryDensityRaw! - b.dryDensityRaw!)

    for (const pctMdd of THREE_POINT_COMPACTION_LEVELS) {
      const targetDryDensityKgM3 = round((pctMdd / 100) * mddKgM3, 2)
      const extrapolated =
        minDD == null || maxDD == null || targetDryDensityKgM3 < minDD || targetDryDensityKgM3 > maxDD

      let cbrPct: number | null = null
      if (slopeRaw != null && slopeRaw > 0 && interceptRaw != null) {
        const fitted = (targetDryDensityKgM3 - interceptRaw) / slopeRaw
        if (fitted > 0) cbrPct = round(fitted, 1)
      }

      let cbrPiecewisePct: number | null = null
      for (let i = 0; i < sortedByDd.length - 1; i++) {
        const a = sortedByDd[i]
        const b = sortedByDd[i + 1]
        if (
          a.dryDensityRaw! <= targetDryDensityKgM3 &&
          b.dryDensityRaw! >= targetDryDensityKgM3 &&
          b.dryDensityRaw! > a.dryDensityRaw!
        ) {
          const t = (targetDryDensityKgM3 - a.dryDensityRaw!) / (b.dryDensityRaw! - a.dryDensityRaw!)
          const interp = a.reportedCbrRaw! + t * (b.reportedCbrRaw! - a.reportedCbrRaw!)
          cbrPiecewisePct = interp > 0 ? round(interp, 1) : null
          break
        }
      }

      targets.push({
        pctMdd,
        targetDryDensityKgM3,
        cbrPct,
        cbrPiecewisePct,
        extrapolated
      })
    }
  }

  return {
    mddKgM3,
    omcPct,
    nmcPct,
    slope: slopeRaw != null ? round(slopeRaw, 4) : null,
    intercept: interceptRaw != null ? round(interceptRaw, 2) : null,
    rSquared: rSquaredRaw != null ? round(rSquaredRaw, 4) : null,
    points: validPts.map((p) => ({
      label: p.label,
      dryDensityKgM3: p.dryDensityKgM3!,
      moisturePct: p.moisturePct,
      swellPct: p.swellPct,
      cbr25Pct: p.cbr25Pct!,
      cbr50Pct: p.cbr50Pct!,
      reportedCbrPct: p.reportedCbrPct!
    })),
    targets
  }
}

export function calculateCbr(
  input: CbrRawInput,
  standardCode: string,
  engineVersion: string
): CalculationOutput<CbrResult> {
  const validation: ValidationIssue[] = []
  const mode: CbrMode = input.mode ?? (input.specimens && input.specimens.length > 0 ? 'THREE_POINT' : 'SINGLE')

  const isBs = standardCode.toUpperCase().startsWith('BS')
  const defaultRef25 = mode === 'THREE_POINT' && isBs ? 13.24 : isBs ? 13.2 : 13.34
  const defaultRef50 = mode === 'THREE_POINT' && isBs ? 19.96 : isBs ? 20.0 : 20.02
  const standardRef25Kn = input.standardLoad25Kn ?? defaultRef25
  const standardRef50Kn = input.standardLoad50Kn ?? defaultRef50

  if (mode === 'THREE_POINT') {
    const factor = input.provingRingFactor ?? 0.1
    const penetrations = input.penetrationsMm ?? []
    const specimensIn = input.specimens ?? []

    if (penetrations.length < 2) {
      validation.push({ severity: 'error', field: 'penetrationsMm', message: 'At least two penetration rows are required' })
    }
    if (specimensIn.length === 0) {
      validation.push({ severity: 'error', field: 'specimens', message: 'At least one CBR effort specimen is required' })
    }

    const airDryRaw = evalMoistureGroup(input.airDryMoistureTrials)
    const beforeSoakRaw = evalMoistureGroup(input.beforeSoakingMoistureTrials)
    const airDryMoisturePct = airDryRaw != null ? round(airDryRaw, 1) : null
    const beforeSoakingMoisturePct = beforeSoakRaw != null ? round(beforeSoakRaw, 1) : null

    const waterToBeAddedMl =
      input.soilBatchMassG != null &&
      input.omcPct != null &&
      airDryMoisturePct != null
        ? Math.round((input.soilBatchMassG * (input.omcPct - airDryMoisturePct)) / (100 + airDryMoisturePct))
        : null

    const rawMeta: ThreePointRawMeta[] = []
    const specimenResults: CbrEffortSpecimenResult[] = specimensIn.map((sp) => {
      const wetSoilMassG = round(sp.mouldPlusWetSoilG - sp.mouldMassG, 1)
      if (wetSoilMassG <= 0) {
        validation.push({
          severity: 'error',
          field: 'specimens',
          message: `${sp.label}: Mould + wet soil mass must exceed mould weight`
        })
      }
      const bulkDensityRaw =
        sp.mouldVolumeCm3 > 0 && wetSoilMassG > 0 ? (wetSoilMassG / sp.mouldVolumeCm3) * 1000 : null
      const bulkDensityKgM3 = bulkDensityRaw != null ? Math.round(bulkDensityRaw) : null
      const dryDensityRaw =
        bulkDensityRaw != null && beforeSoakRaw != null ? bulkDensityRaw / (1 + beforeSoakRaw / 100) : null
      const dryDensityKgM3 = dryDensityRaw != null ? Math.round(dryDensityRaw) : null
      const relativeCompactionPct =
        dryDensityKgM3 != null && input.mddKgM3 != null && input.mddKgM3 > 0
          ? Math.round((dryDensityKgM3 / input.mddKgM3) * 100)
          : null

      const swellDiffMm = round(Math.max(0, sp.finalSwellDialMm - sp.initialSwellDialMm), 2)
      const swellPct = round((swellDiffMm / 127) * 100, 2)

      const pairs = penetrations
        .map((pen, idx) => ({
          pen,
          gauge: sp.gaugeReadings[idx] ?? 0
        }))
        .sort((a, b) => a.pen - b.pen)

      const curve: CbrCurvePoint[] = pairs.map((p) => ({
        rawPenetrationMm: p.pen,
        correctedPenetrationMm: p.pen,
        loadKn: round(p.gauge * factor, 3)
      }))

      const l25Raw = interpolateLoad(curve, 2.5)
      const l50Raw = interpolateLoad(curve, 5.0)
      if (l25Raw == null) {
        validation.push({ severity: 'error', field: 'specimens', message: `${sp.label}: Penetrations do not bracket 2.5 mm` })
      }
      if (l50Raw == null) {
        validation.push({ severity: 'error', field: 'specimens', message: `${sp.label}: Penetrations do not bracket 5.0 mm` })
      }

      const loadAt25Kn = l25Raw != null ? round(l25Raw, 2) : null
      const loadAt50Kn = l50Raw != null ? round(l50Raw, 2) : null
      const cbr25Raw = l25Raw != null ? (l25Raw / standardRef25Kn) * 100 : null
      const cbr50Raw = l50Raw != null ? (l50Raw / standardRef50Kn) * 100 : null
      const cbr25Pct = cbr25Raw != null ? round(cbr25Raw, 1) : null
      const cbr50Pct = cbr50Raw != null ? round(cbr50Raw, 1) : null

      let reportedCbrPct: number | null = null
      let reportedCbrRaw: number | null = null
      let governingPenetrationMm: 2.5 | 5.0 | null = null
      if (cbr25Pct != null && cbr50Pct != null && cbr25Raw != null && cbr50Raw != null) {
        if (cbr50Pct > cbr25Pct) {
          reportedCbrPct = cbr50Pct
          reportedCbrRaw = cbr50Raw
          governingPenetrationMm = 5.0
        } else {
          reportedCbrPct = cbr25Pct
          reportedCbrRaw = cbr25Raw
          governingPenetrationMm = 2.5
        }
      }

      rawMeta.push({
        label: sp.label,
        dryDensityRaw,
        dryDensityKgM3,
        moisturePct: sp.afterSoakingMoisturePct ?? beforeSoakingMoisturePct,
        swellPct,
        cbr25Pct,
        cbr50Pct,
        reportedCbrRaw,
        reportedCbrPct
      })

      return {
        label: sp.label,
        mouldNo: sp.mouldNo,
        wetSoilMassG,
        bulkDensityKgM3,
        dryDensityKgM3,
        relativeCompactionPct,
        afterSoakingMoisturePct: sp.afterSoakingMoisturePct ?? null,
        swellDiffMm,
        swellPct,
        loadAt25Kn,
        loadAt50Kn,
        cbr25Pct,
        cbr50Pct,
        reportedCbrPct,
        governingPenetrationMm,
        curve
      }
    })

    const hasErrors = validation.some((v) => v.severity === 'error')
    const primary = specimenResults[0]
    const threePointSummary = buildThreePointSummary(
      rawMeta,
      input.mddKgM3 ?? null,
      input.omcPct ?? null,
      airDryMoisturePct
    )

    return {
      engineVersion,
      results: {
        mode: 'THREE_POINT',
        specimenId: input.specimenId,
        standardRef25Kn,
        standardRef50Kn,
        provingRingFactor: factor,
        airDryMoisturePct,
        beforeSoakingMoisturePct,
        waterToBeAddedMl,
        mddKgM3: input.mddKgM3 ?? null,
        omcPct: input.omcPct ?? null,
        loadAt25Kn: hasErrors ? null : (primary?.loadAt25Kn ?? null),
        loadAt50Kn: hasErrors ? null : (primary?.loadAt50Kn ?? null),
        cbr25Pct: hasErrors ? null : (primary?.cbr25Pct ?? null),
        cbr50Pct: hasErrors ? null : (primary?.cbr50Pct ?? null),
        reportedCbrPct: hasErrors ? null : (primary?.reportedCbrPct ?? null),
        governingPenetrationMm: hasErrors ? null : (primary?.governingPenetrationMm ?? null),
        curve: primary?.curve ?? [],
        specimens: specimenResults,
        threePointSummary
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

  // SINGLE specimen mode (backward compatible)
  if (input.readings.length < 2) {
    validation.push({
      severity: 'error',
      field: 'readings',
      message: 'At least two load-penetration readings are required'
    })
  }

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
      mode: 'SINGLE',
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
