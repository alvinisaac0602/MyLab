import type {
  AggregatePassing0063Result,
  AggregateSgResult,
  AggregateSieveResult,
  OrganicImpuritiesResult,
  SandBulkingResult,
  SiltClayResult
} from '@shared/aggregates'
import type {
  AggregateSurfaceMoistureState,
  ComplianceStatus,
  FineAggregateAnalysisData,
  FineAggregateSampleRow,
  GradingEnvelopeEvaluation
} from '@shared/engineeringAnalysis'
import type { MoistureResult } from '@shared/lab'
import type { LoadedProjectTest, MaterialAnalyzerContext } from './types'
import { evaluateQualitativeSpec, evaluateSpecLimit, extractParameterValue } from './specs'

export const FINE_AGGREGATE_ANALYSIS_ENGINE_VERSION = '1.0.0'

function roundAgg(v: number, decimals = 2): number {
  const f = 10 ** decimals
  return Math.round((v + Number.EPSILON) * f) / f
}

export function findAggSievePassing(
  rows: AggregateSieveResult['rows'] | undefined,
  targetMm: number
): number | null {
  if (!rows || rows.length === 0) return null
  const tol = Math.max(0.005, targetMm * 0.03)
  const hit = rows.find((r) => Math.abs(r.sieveSizeMm - targetMm) <= tol)
  return hit && Number.isFinite(hit.pctPassing) ? hit.pctPassing : null
}

/**
 * Informational Fineness Modulus coarseness descriptor per ASTM C33 practice.
 * Never replaces configured project grading specifications.
 */
export function classifyFinenessModulus(fm: number | null): string {
  if (fm == null || !Number.isFinite(fm)) return 'Not calculated'
  if (fm < 2.0) return 'Very fine sand (FM < 2.0)'
  if (fm < 2.3) return 'Fine sand (2.0 <= FM < 2.3)'
  if (fm <= 3.1) return 'Medium sand (ASTM C33 informational range 2.3–3.1)'
  return 'Coarse sand (FM > 3.1)'
}

/**
 * Compares measured total moisture content (%) against 24 h SSD water absorption (%)
 * to determine free surface water (+%) or absorption deficit (-%).
 */
export function computeAggregateSurfaceMoistureState(
  moisturePct: number | null,
  waterAbsorptionPct: number | null
): AggregateSurfaceMoistureState {
  if (
    moisturePct == null ||
    waterAbsorptionPct == null ||
    !Number.isFinite(moisturePct) ||
    !Number.isFinite(waterAbsorptionPct)
  ) {
    return {
      moisturePct: moisturePct ?? null,
      waterAbsorptionPct: waterAbsorptionPct ?? null,
      freeSurfaceMoisturePct: null,
      stateLabel: 'INSUFFICIENT_DATA',
      engineeringNote: 'Both total moisture content and 24 h water absorption are required to evaluate SSD free-moisture balance.'
    }
  }

  const diff = roundAgg(moisturePct - waterAbsorptionPct, 2)
  if (Math.abs(diff) <= 0.1) {
    return {
      moisturePct,
      waterAbsorptionPct,
      freeSurfaceMoisturePct: diff,
      stateLabel: 'NEAR_SSD',
      engineeringNote: 'Aggregate is near Saturated Surface-Dry (SSD) equilibrium (|w - Abs| <= 0.1%).'
    }
  }
  if (diff > 0.1) {
    return {
      moisturePct,
      waterAbsorptionPct,
      freeSurfaceMoisturePct: diff,
      stateLabel: 'WET_FREE_MOISTURE',
      engineeringNote: `Free surface moisture (+${diff}%): reduce concrete mix water to maintain water-cement ratio.`
    }
  }
  return {
    moisturePct,
    waterAbsorptionPct,
    freeSurfaceMoisturePct: diff,
    stateLabel: 'ABSORPTIVE_DRY',
    engineeringNote: `Below SSD absorption capacity (${diff}%): aggregate will absorb mix water unless pre-wetted or adjusted.`
  }
}

export function buildFineAggregateAnalysis(
  ctx: MaterialAnalyzerContext,
  envelopeEvaluations: GradingEnvelopeEvaluation[]
): FineAggregateAnalysisData {
  const sampleInfoById = new Map(ctx.samples.map((s) => [s.id, s]))

  interface FaBundle {
    sampleId: number
    sampleReference: string
    locationName: string | null
    materialDescription: string | null
    sieve?: LoadedProjectTest
    sg?: LoadedProjectTest
    moisture?: LoadedProjectTest
    siltClay?: LoadedProjectTest
    passing0063?: LoadedProjectTest
    bulking?: LoadedProjectTest
    organic?: LoadedProjectTest
    all: LoadedProjectTest[]
  }

  const bySample = new Map<number, FaBundle>()
  for (const t of ctx.tests) {
    if (t.source.testCategory !== 'LAB' || !t.source.testTypeCode.startsWith('FA_') || !t.source.hasCurrentResult || !t.results) {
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
    if (t.source.testTypeCode === 'FA_SIEVE_ANALYSIS' && !b.sieve) b.sieve = t
    else if (t.source.testTypeCode === 'FA_SPECIFIC_GRAVITY' && !b.sg) b.sg = t
    else if (t.source.testTypeCode === 'FA_MOISTURE_CONTENT' && !b.moisture) b.moisture = t
    else if (t.source.testTypeCode === 'FA_SILT_CLAY' && !b.siltClay) b.siltClay = t
    else if (t.source.testTypeCode === 'FA_PASSING_0063' && !b.passing0063) b.passing0063 = t
    else if (t.source.testTypeCode === 'FA_BULKING' && !b.bulking) b.bulking = t
    else if (t.source.testTypeCode === 'FA_ORGANIC_IMPURITIES' && !b.organic) b.organic = t
  }

  const faEnvList = envelopeEvaluations.filter((e) => e.testTypeCode === 'FA_SIEVE_ANALYSIS')
  const envByTestId = new Map(faEnvList.map((e) => [e.source.testId, e]))

  const samples: FineAggregateSampleRow[] = []

  for (const b of bySample.values()) {
    const sieveRes = b.sieve?.results as unknown as AggregateSieveResult | undefined
    const sgRes = b.sg?.results as unknown as AggregateSgResult | undefined
    const mcRes = b.moisture?.results as unknown as MoistureResult | undefined
    const scRes = b.siltClay?.results as unknown as SiltClayResult | undefined
    const p063Res = b.passing0063?.results as unknown as AggregatePassing0063Result | undefined
    const bulkRes = b.bulking?.results as unknown as SandBulkingResult | undefined
    const orgRes = b.organic?.results as unknown as OrganicImpuritiesResult | undefined

    const envEval = b.sieve ? envByTestId.get(b.sieve.source.testId) : undefined
    const envelopeStatus: ComplianceStatus = envEval ? envEval.overallStatus : 'NOT_CONFIGURED'

    const moisturePct = mcRes?.averageMoisturePct ?? null
    const waterAbsorptionPct = sgRes?.averageWaterAbsorptionPct ?? null
    const moistureState = computeAggregateSurfaceMoistureState(moisturePct, waterAbsorptionPct)

    // Evaluate all configured specs on this sample's FA tests
    let specPassCount = 0
    let specFailCount = 0
    for (const t of b.all) {
      const matching = ctx.limits.filter((l) => l.testTypeCode === t.source.testTypeCode)
      for (const lim of matching) {
        const val = extractParameterValue(t.results, lim.parameterKey)
        if (lim.comparisonMode === 'QUALITATIVE_ALLOWLIST') {
          const ev = evaluateQualitativeSpec(lim.allowedValues ?? [], val != null ? String(val) : null)
          if (ev === 'PASS') specPassCount++
          else if (ev === 'FAIL') specFailCount++
        } else if (typeof val === 'number') {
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

    let organicComplianceStatus: ComplianceStatus = 'NOT_CONFIGURED'
    if (orgRes) {
      const orgLimits = ctx.limits.filter((l) => l.testTypeCode === 'FA_ORGANIC_IMPURITIES')
      if (orgLimits.length > 0) {
        let anyOrgFail = false
        let anyOrgPass = false
        for (const lim of orgLimits) {
          const val = extractParameterValue(b.organic?.results, lim.parameterKey)
          const ev = evaluateQualitativeSpec(lim.allowedValues ?? [], val != null ? String(val) : null)
          if (ev === 'FAIL') anyOrgFail = true
          else if (ev === 'PASS') anyOrgPass = true
        }
        organicComplianceStatus = anyOrgFail ? 'FAIL' : anyOrgPass ? 'PASS' : 'INSUFFICIENT_DATA'
      } else {
        organicComplianceStatus =
          orgRes.conclusion === 'UNSATISFACTORY'
            ? 'FAIL'
            : orgRes.conclusion === 'REQUIRES_FURTHER_TESTING'
              ? 'WARNING'
              : 'PASS'
      }
    }

    const overallStatus: ComplianceStatus =
      specFailCount > 0 || organicComplianceStatus === 'FAIL'
        ? 'FAIL'
        : envelopeStatus === 'WARNING' || organicComplianceStatus === 'WARNING'
          ? 'WARNING'
          : specPassCount > 0 || organicComplianceStatus === 'PASS'
            ? 'PASS'
            : 'NOT_CONFIGURED'

    samples.push({
      sampleId: b.sampleId,
      sampleReference: b.sampleReference,
      locationName: b.locationName,
      source: sieveRes?.source || sgRes?.source || p063Res?.source || null,
      materialDescription: b.materialDescription || sieveRes?.sampleDescription || sgRes?.sampleDescription || null,
      sieveTestId: b.sieve?.source.testId ?? null,
      sieveTestRef: b.sieve?.source.testReference ?? null,
      finenessModulus: sieveRes?.finenessModulus ?? null,
      fmDescriptor: classifyFinenessModulus(sieveRes?.finenessModulus ?? null),
      pctPassing475: findAggSievePassing(sieveRes?.rows, 4.75),
      pctPassing236: findAggSievePassing(sieveRes?.rows, 2.36),
      pctPassing118: findAggSievePassing(sieveRes?.rows, 1.18),
      pctPassing060: findAggSievePassing(sieveRes?.rows, 0.6),
      pctPassing030: findAggSievePassing(sieveRes?.rows, 0.3),
      pctPassing015: findAggSievePassing(sieveRes?.rows, 0.15),
      pctPassing0075: findAggSievePassing(sieveRes?.rows, 0.075),
      massLossPct: sieveRes?.massLossPct ?? null,
      cu: sieveRes?.cu ?? null,
      cc: sieveRes?.cc ?? null,
      worksheetSpecTitle: sieveRes?.specTitle ?? null,
      worksheetSpecCompliant: sieveRes?.specCompliant ?? null,
      envelopeStatus,
      sieveCurve: sieveRes?.curve ?? [],
      siltClayTestId: b.siltClay?.source.testId ?? null,
      siltClayRef: b.siltClay?.source.testReference ?? null,
      siltClayPct75Um: scRes?.averagePctFiner75Um ?? null,
      passing0063TestId: b.passing0063?.source.testId ?? null,
      passing0063Ref: b.passing0063?.source.testReference ?? null,
      pctPassing0063: p063Res?.averagePctPassing0063 ?? null,
      pctRetained0063: p063Res?.averagePctRetained0063 ?? null,
      passing0063SpecPass: p063Res?.specPass ?? null,
      sgTestId: b.sg?.source.testId ?? null,
      sgRef: b.sg?.source.testReference ?? null,
      bulkSgOd: sgRes?.averageBulkSgOd ?? null,
      bulkSgSsd: sgRes?.averageBulkSgSsd ?? null,
      apparentSg: sgRes?.averageApparentSg ?? null,
      waterAbsorptionPct,
      moistureTestId: b.moisture?.source.testId ?? null,
      moistureRef: b.moisture?.source.testReference ?? null,
      moisturePct,
      moistureState,
      bulkingTestId: b.bulking?.source.testId ?? null,
      bulkingRef: b.bulking?.source.testReference ?? null,
      bulkingPct: bulkRes?.averageBulkingPct ?? null,
      organicTestId: b.organic?.source.testId ?? null,
      organicRef: b.organic?.source.testReference ?? null,
      organicColour: orgRes?.colourObserved ?? null,
      organicConclusion: orgRes?.conclusion ?? null,
      organicStandardRef: orgRes?.standardReference ?? null,
      organicComplianceStatus,
      specPassCount,
      specFailCount,
      overallStatus
    })
  }

  samples.sort((a, b) => a.sampleReference.localeCompare(b.sampleReference))

  const engineeringNotes: string[] = []
  const fms = samples.map((s) => s.finenessModulus).filter((v): v is number => v != null && Number.isFinite(v))
  if (fms.length > 0) {
    engineeringNotes.push(
      `Fineness Modulus across tested fine aggregate sample(s) ranges from ${Math.min(...fms)} to ${Math.max(...fms)}.`
    )
  }
  const highAbs = samples.filter((s) => s.waterAbsorptionPct != null && s.waterAbsorptionPct > 3.0)
  if (highAbs.length > 0) {
    engineeringNotes.push(
      `${highAbs.length} fine aggregate sample(s) show 24 h water absorption > 3.0% (${highAbs.map((s) => s.sampleReference).join(', ')}); verify mix water compensation and durability.`
    )
  }
  const badOrg = samples.filter((s) => s.organicConclusion === 'UNSATISFACTORY' || s.organicConclusion === 'REQUIRES_FURTHER_TESTING')
  if (badOrg.length > 0) {
    engineeringNotes.push(
      `Organic impurities alert on ${badOrg.map((s) => `${s.sampleReference} (${s.organicConclusion})`).join(', ')}; mortar strength comparison testing (e.g., ASTM C87) is recommended before concrete use.`
    )
  }

  return {
    engineVersion: FINE_AGGREGATE_ANALYSIS_ENGINE_VERSION,
    samples,
    envelopeEvaluations: faEnvList,
    unavailableTestsNote:
      'Fine Aggregate Bulk Density/Voids and Aggregate Soundness do not currently have dedicated laboratory test entry modules in MyLab and are omitted rather than inferred.',
    engineeringNotes
  }
}
