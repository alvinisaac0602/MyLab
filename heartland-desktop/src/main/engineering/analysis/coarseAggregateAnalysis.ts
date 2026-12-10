import type {
  AcvAivResult,
  AggregateSgResult,
  AggregateSieveResult,
  AggregateTfvResult,
  BulkDensityVoidsResult,
  LaAbrasionResult,
  ShapeIndexResult
} from '@shared/aggregates'
import type {
  CoarseAggregateAnalysisData,
  CoarseAggregateSampleRow,
  ComplianceStatus,
  GradingEnvelopeEvaluation
} from '@shared/engineeringAnalysis'
import type { MoistureResult } from '@shared/lab'
import type { LoadedProjectTest, MaterialAnalyzerContext } from './types'
import { computeAggregateSurfaceMoistureState } from './fineAggregateAnalysis'
import { evaluateSpecLimit, extractParameterValue } from './specs'

export const COARSE_AGGREGATE_ANALYSIS_ENGINE_VERSION = '1.0.0'

function roundCa(v: number, decimals = 2): number {
  const f = 10 ** decimals
  return Math.round((v + Number.EPSILON) * f) / f
}

/**
 * Infers the observed nominal maximum aggregate size from tested coarse sieve rows
 * (smallest sieve with >= 95% passing, or largest tested sieve if none reach 95%).
 */
export function inferObservedNominalMaxMm(rows: { sieveSizeMm: number; pctPassing: number }[] | undefined): number | null {
  if (!rows || rows.length === 0) return null
  const valid = rows
    .filter((r) => Number.isFinite(r.sieveSizeMm) && Number.isFinite(r.pctPassing))
    .sort((a, b) => a.sieveSizeMm - b.sieveSizeMm)
  if (valid.length === 0) return null
  const first95 = valid.find((r) => r.pctPassing >= 95)
  if (first95) return first95.sieveSizeMm
  return valid[valid.length - 1].sieveSizeMm
}

export function buildCoarseAggregateAnalysis(
  ctx: MaterialAnalyzerContext,
  envelopeEvaluations: GradingEnvelopeEvaluation[]
): CoarseAggregateAnalysisData {
  const sampleInfoById = new Map(ctx.samples.map((s) => [s.id, s]))

  interface CaBundle {
    sampleId: number
    sampleReference: string
    locationName: string | null
    materialDescription: string | null
    sieve?: LoadedProjectTest
    sg?: LoadedProjectTest
    moisture?: LoadedProjectTest
    bulkDensity?: LoadedProjectTest
    flakiness?: LoadedProjectTest
    elongation?: LoadedProjectTest
    acv?: LoadedProjectTest
    aiv?: LoadedProjectTest
    tfv?: LoadedProjectTest
    la?: LoadedProjectTest
    all: LoadedProjectTest[]
  }

  const bySample = new Map<number, CaBundle>()
  for (const t of ctx.tests) {
    if (t.source.testCategory !== 'LAB' || !t.source.testTypeCode.startsWith('CA_') || !t.source.hasCurrentResult || !t.results) {
      continue
    }
    const sid = t.source.sampleId ?? -t.source.testId
    let b = bySample.get(sid)
    if (!b) {
      const sInfo = t.source.sampleId != null ? sampleInfoById.get(t.source.sampleId) : undefined
      b = {
        sampleId: sid,
        sampleReference: t.source.sampleReference || t.source.testReference,
        locationName: t.source.locationName ?? sInfo?.locationName ?? null,
        materialDescription: sInfo?.description || null,
        all: []
      }
      bySample.set(sid, b)
    }
    b.all.push(t)
    if (t.source.testTypeCode === 'CA_SIEVE_ANALYSIS' && !b.sieve) b.sieve = t
    else if (t.source.testTypeCode === 'CA_SPECIFIC_GRAVITY' && !b.sg) b.sg = t
    else if (t.source.testTypeCode === 'CA_MOISTURE_CONTENT' && !b.moisture) b.moisture = t
    else if (t.source.testTypeCode === 'CA_BULK_DENSITY_VOIDS' && !b.bulkDensity) b.bulkDensity = t
    else if (t.source.testTypeCode === 'CA_FLAKINESS' && !b.flakiness) b.flakiness = t
    else if (t.source.testTypeCode === 'CA_ELONGATION' && !b.elongation) b.elongation = t
    else if (t.source.testTypeCode === 'CA_ACV' && !b.acv) b.acv = t
    else if (t.source.testTypeCode === 'CA_AIV' && !b.aiv) b.aiv = t
    else if (t.source.testTypeCode === 'CA_TFV' && !b.tfv) b.tfv = t
    else if (t.source.testTypeCode === 'CA_LA_ABRASION' && !b.la) b.la = t
  }

  const caEnvList = envelopeEvaluations.filter((e) => e.testTypeCode === 'CA_SIEVE_ANALYSIS')
  const envByTestId = new Map(caEnvList.map((e) => [e.source.testId, e]))
  const samples: CoarseAggregateSampleRow[] = []

  for (const b of bySample.values()) {
    const sieveRes = b.sieve?.results as unknown as AggregateSieveResult | undefined
    const sgRes = b.sg?.results as unknown as AggregateSgResult | undefined
    const mcRes = b.moisture?.results as unknown as MoistureResult | undefined
    const bdRes = b.bulkDensity?.results as unknown as BulkDensityVoidsResult | undefined
    const fiRes = b.flakiness?.results as unknown as ShapeIndexResult | undefined
    const eiRes = b.elongation?.results as unknown as ShapeIndexResult | undefined
    const acvRes = b.acv?.results as unknown as AcvAivResult | undefined
    const aivRes = b.aiv?.results as unknown as AcvAivResult | undefined
    const tfvRes = b.tfv?.results as unknown as AggregateTfvResult | undefined
    const laRes = b.la?.results as unknown as LaAbrasionResult | undefined

    const envEval = b.sieve ? envByTestId.get(b.sieve.source.testId) : undefined
    const envelopeStatus: ComplianceStatus = envEval ? envEval.overallStatus : 'NOT_CONFIGURED'

    const moisturePct = mcRes?.averageMoisturePct ?? null
    const waterAbsorptionPct = sgRes?.averageWaterAbsorptionPct ?? null
    const moistureState = computeAggregateSurfaceMoistureState(moisturePct, waterAbsorptionPct)

    // Combined FI/EI form (HEL/TF/2-E) may store elongation inside flakiness.companionResult or vice versa
    const flakinessIndexPct =
      fiRes?.indexPct ?? (eiRes?.companionResult?.indexKind === 'FLAKINESS' ? eiRes.companionResult.indexPct : null)
    const elongationIndexPct =
      eiRes?.indexPct ?? (fiRes?.companionResult?.indexKind === 'ELONGATION' ? fiRes.companionResult.indexPct : null)
    const combinedShapeIndexPct =
      flakinessIndexPct != null && elongationIndexPct != null ? roundCa(flakinessIndexPct + elongationIndexPct, 2) : null

    let specPassCount = 0
    let specFailCount = 0
    for (const t of b.all) {
      const matching = ctx.limits.filter((l) => l.testTypeCode === t.source.testTypeCode)
      for (const lim of matching) {
        const val = extractParameterValue(t.results, lim.parameterKey)
        if (typeof val === 'number') {
          const ev = evaluateSpecLimit({ minValue: lim.minValue, maxValue: lim.maxValue }, val)
          if (ev === 'PASS') specPassCount++
          else if (ev === 'FAIL') specFailCount++
        }
      }
    }
    if (envEval) {
      if (envEval.overallStatus === 'PASS') specPassCount++
      else if (envEval.overallStatus === 'FAIL') specFailCount++
    }

    const overallStatus: ComplianceStatus =
      specFailCount > 0
        ? 'FAIL'
        : envelopeStatus === 'WARNING'
          ? 'WARNING'
          : specPassCount > 0
            ? 'PASS'
            : 'NOT_CONFIGURED'

    samples.push({
      sampleId: b.sampleId,
      sampleReference: b.sampleReference,
      locationName: b.locationName,
      source: sieveRes?.source || sgRes?.source || tfvRes?.source || fiRes?.materialSource || bdRes?.sampleSource || null,
      materialDescription: b.materialDescription || sieveRes?.sampleDescription || sgRes?.sampleDescription || null,
      sieveTestId: b.sieve?.source.testId ?? null,
      sieveTestRef: b.sieve?.source.testReference ?? null,
      observedNominalMaxMm: inferObservedNominalMaxMm(sieveRes?.rows),
      pctPassing75Um: sieveRes?.pctPassing75Um ?? null,
      massLossPct: sieveRes?.massLossPct ?? null,
      cu: sieveRes?.cu ?? null,
      cc: sieveRes?.cc ?? null,
      worksheetSpecTitle: sieveRes?.specTitle ?? null,
      worksheetSpecCompliant: sieveRes?.specCompliant ?? null,
      envelopeStatus,
      sieveCurve: sieveRes?.curve ?? [],
      sgTestId: b.sg?.source.testId ?? null,
      sgRef: b.sg?.source.testReference ?? null,
      sgMethod: sgRes?.method ?? null,
      bulkSgOd: sgRes?.averageBulkSgOd ?? null,
      bulkSgSsd: sgRes?.averageBulkSgSsd ?? null,
      apparentSg: sgRes?.averageApparentSg ?? null,
      waterAbsorptionPct,
      moistureTestId: b.moisture?.source.testId ?? null,
      moistureRef: b.moisture?.source.testReference ?? null,
      moisturePct,
      moistureState,
      bulkDensityTestId: b.bulkDensity?.source.testId ?? null,
      bulkDensityRef: b.bulkDensity?.source.testReference ?? null,
      roddedBulkDensityKgM3: bdRes?.averageBulkDensityKgM3 ?? null,
      roddedBulkDensityMgM3: bdRes?.averageBulkDensityMgM3 ?? null,
      roddedVoidsPct: bdRes?.averageVoidsPct ?? null,
      looseBulkDensityKgM3: bdRes?.averageLooseKgM3 ?? null,
      looseVoidsPct: bdRes?.averageLooseVoidsPct ?? null,
      flakinessTestId: b.flakiness?.source.testId ?? null,
      flakinessRef: b.flakiness?.source.testReference ?? null,
      flakinessIndexPct,
      elongationTestId: b.elongation?.source.testId ?? (fiRes?.companionResult?.indexKind === 'ELONGATION' ? b.flakiness?.source.testId ?? null : null),
      elongationRef: b.elongation?.source.testReference ?? (fiRes?.companionResult?.indexKind === 'ELONGATION' ? `${b.flakiness?.source.testReference} (companion)` : null),
      elongationIndexPct,
      combinedShapeIndexPct,
      acvTestId: b.acv?.source.testId ?? null,
      acvRef: b.acv?.source.testReference ?? null,
      acvPct: acvRes?.averagePct ?? null,
      aivTestId: b.aiv?.source.testId ?? null,
      aivRef: b.aiv?.source.testReference ?? null,
      aivPct: aivRes?.averagePct ?? null,
      tfvTestId: b.tfv?.source.testId ?? null,
      tfvRef: b.tfv?.source.testReference ?? null,
      tfvDryKn: tfvRes?.dry?.tfvKn ?? null,
      tfvSoakedKn: tfvRes?.soaked?.tfvKn ?? null,
      tfvWetDryRatioPct: tfvRes?.wetDryRatioPct ?? null,
      tfvDryPass: tfvRes?.drySpecPass ?? null,
      tfvSoakedPass: tfvRes?.soakedSpecPass ?? null,
      tfvWetDryPass: tfvRes?.wetDrySpecPass ?? null,
      laTestId: b.la?.source.testId ?? null,
      laRef: b.la?.source.testReference ?? null,
      laGrading: laRes?.grading ?? null,
      laRevolutions: laRes?.revolutions ?? null,
      laAbrasionLossPct: laRes?.abrasionLossPct ?? null,
      specPassCount,
      specFailCount,
      overallStatus
    })
  }

  samples.sort((a, b) => a.sampleReference.localeCompare(b.sampleReference))

  const engineeringNotes: string[] = []
  const weakTfv = samples.filter((s) => s.tfvWetDryRatioPct != null && s.tfvWetDryRatioPct < 75)
  if (weakTfv.length > 0) {
    engineeringNotes.push(
      `Durability alert: TFV Wet/Dry strength ratio is below 75% on ${weakTfv.map((s) => `${s.sampleReference} (${s.tfvWetDryRatioPct}%)`).join(', ')}, indicating potential moisture-induced aggregate degradation.`
    )
  }
  const highAbs = samples.filter((s) => s.waterAbsorptionPct != null && s.waterAbsorptionPct > 3.0)
  if (highAbs.length > 0) {
    engineeringNotes.push(
      `${highAbs.length} coarse aggregate sample(s) show 24 h water absorption > 3.0%; evaluate freeze-thaw / weathering durability and mix water adjustment.`
    )
  }
  if (samples.length > 1) {
    const acvs = samples.map((s) => s.acvPct).filter((v): v is number => v != null)
    const las = samples.map((s) => s.laAbrasionLossPct).filter((v): v is number => v != null)
    if (acvs.length > 1) {
      engineeringNotes.push(`ACV across ${acvs.length} sample(s) ranges from ${Math.min(...acvs)}% to ${Math.max(...acvs)}%.`)
    }
    if (las.length > 1) {
      engineeringNotes.push(`LA Abrasion across ${las.length} sample(s) ranges from ${Math.min(...las)}% to ${Math.max(...las)}%.`)
    }
  }

  return {
    engineVersion: COARSE_AGGREGATE_ANALYSIS_ENGINE_VERSION,
    samples,
    envelopeEvaluations: caEnvList,
    unavailableTestsNote:
      'Coarse Aggregate Soundness (Sodium/Magnesium Sulfate) does not currently have a laboratory test entry module in MyLab and is omitted.',
    engineeringNotes
  }
}
