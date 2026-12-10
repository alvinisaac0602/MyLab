import { SPEC_PARAMETER_CATALOG, type SpecParameterDef, type SpecificationLimitRecord } from '@shared/analysis'
import {
  ANALYSIS_MATERIAL_CATALOG,
  type AnalysisMaterialCategory,
  type ComplianceStatus,
  type DataQualityFlag,
  type GradingEnvelopeEvaluation,
  type MaterialCategorySummary,
  type TraceableMetric,
  type TraceableSourceRef
} from '@shared/engineeringAnalysis'
import { evaluateGradingEnvelope, evaluateQualitativeSpec, evaluateSpecLimit, extractParameterValue } from './specs'
import { buildCoarseAggregateAnalysis } from './coarseAggregateAnalysis'
import { buildCementReadinessDescriptor, buildConcreteAnalysis } from './concreteAnalysis'
import { buildFineAggregateAnalysis } from './fineAggregateAnalysis'
import {
  buildBituminousReadinessDescriptor,
  buildOtherMaterialsReadiness,
  buildRoadMaterialsAnalysis
} from './otherMaterialsAnalysis'
import { buildSoilGeotechAnalysis } from './soilAnalysis'
import type { LoadedProjectTest, MaterialAnalyzerContext, MaterialCategoryAnalyzer } from './types'

const SIEVE_TEST_CODES = new Set(['SIEVE_ANALYSIS', 'FA_SIEVE_ANALYSIS', 'CA_SIEVE_ANALYSIS'])

function formatLimitText(limit: SpecificationLimitRecord): string {
  if (limit.comparisonMode === 'QUALITATIVE_ALLOWLIST' && limit.allowedValues?.length) {
    return `Allowed: ${limit.allowedValues.join(', ')}`
  }
  const unitSuffix = limit.units ? ` ${limit.units}` : ''
  if (limit.minValue != null && limit.maxValue != null) {
    return `${limit.minValue} – ${limit.maxValue}${unitSuffix}`
  }
  if (limit.minValue != null) return `>= ${limit.minValue}${unitSuffix}`
  if (limit.maxValue != null) return `<= ${limit.maxValue}${unitSuffix}`
  return 'Configured limit'
}

function buildMetricForParameter(
  category: AnalysisMaterialCategory,
  test: LoadedProjectTest,
  param: SpecParameterDef,
  limit: SpecificationLimitRecord | null,
  engineVersion: string
): TraceableMetric {
  const actual = extractParameterValue(test.results, param.key)
  const isQual = param.valueType === 'QUALITATIVE' || limit?.comparisonMode === 'QUALITATIVE_ALLOWLIST'

  let complianceStatus: ComplianceStatus = 'NOT_CONFIGURED'
  if (actual == null) {
    complianceStatus = 'INSUFFICIENT_DATA'
  } else if (limit) {
    if (isQual) {
      const evalStatus = evaluateQualitativeSpec(limit.allowedValues ?? [], typeof actual === 'string' ? actual : String(actual))
      complianceStatus = evalStatus === 'PASS' ? 'PASS' : evalStatus === 'FAIL' ? 'FAIL' : 'INSUFFICIENT_DATA'
    } else if (typeof actual === 'number') {
      const evalStatus = evaluateSpecLimit({ minValue: limit.minValue, maxValue: limit.maxValue }, actual)
      complianceStatus = evalStatus === 'PASS' ? 'PASS' : evalStatus === 'FAIL' ? 'FAIL' : 'INSUFFICIENT_DATA'
    } else {
      complianceStatus = 'INSUFFICIENT_DATA'
    }
  }

  const assumptions: string[] = []
  const limitations: string[] = []
  if (test.source.testStatus !== 'APPROVED' && test.source.testStatus !== 'RELEASED') {
    limitations.push(`Source test is currently ${test.source.testStatus} (not yet QA approved/released).`)
  }
  if (!limit) {
    limitations.push('No project or standard acceptance limit is configured for this parameter.')
  }
  if (test.source.testTypeCode === 'CUBE_CRUSHING' || test.source.testTypeCode === 'REBOUND_HAMMER') {
    limitations.push('Concrete test metrics alone do not automatically certify structural adequacy without engineer review.')
  }
  if (test.source.testTypeCode === 'DCP') {
    limitations.push('DCP penetration index and any correlated CBR or bearing values are separate engineering assessments.')
  }

  return {
    id: `${category}:${test.source.testCategory}:${test.source.testId}:${param.key}:${limit?.id ?? 'none'}`,
    materialCategory: category,
    parameterKey: param.key,
    parameterLabel: param.label,
    measuredSummary: `From ${test.source.testReference} (${test.source.testTypeName})`,
    calculatedValue: actual,
    unit: limit?.units || param.units,
    calculationMethod: test.source.testMethod || test.source.testTypeName,
    formulaReference: `${test.source.standardCode}${test.source.editionYear ? `:${test.source.editionYear}` : ''}`,
    engineVersion: test.source.calculationVersion || engineVersion,
    standardReference:
      limit?.standardReference || `${test.source.standardCode}${test.source.editionYear ? `:${test.source.editionYear}` : ''}`,
    specName: limit?.name ?? null,
    acceptanceLimitsText: limit ? formatLimitText(limit) : 'Not configured',
    minValue: limit?.minValue ?? null,
    maxValue: limit?.maxValue ?? null,
    allowedValues: limit?.allowedValues,
    complianceStatus,
    assumptions,
    limitations,
    source: test.source
  }
}

function runFoundationCategoryAnalysis(ctx: MaterialAnalyzerContext): MaterialCategorySummary {
  const allowedTypes = new Set(ctx.meta.testTypeCodes)
  const matchingTests = ctx.tests.filter((t) => allowedTypes.has(t.source.testTypeCode))
  const approvedTests = matchingTests.filter(
    (t) => t.source.testStatus === 'APPROVED' || t.source.testStatus === 'RELEASED'
  )

  const sampleIds = new Set<number>()
  const locationNames = new Set<string>()
  for (const t of matchingTests) {
    if (t.source.sampleId != null) sampleIds.add(t.source.sampleId)
    if (t.source.locationName) locationNames.add(t.source.locationName)
  }

  const metrics: TraceableMetric[] = []
  const gradingEvaluations: GradingEnvelopeEvaluation[] = []
  const flags: DataQualityFlag[] = []

  const unapproved = matchingTests.filter((t) => t.source.testStatus !== 'APPROVED' && t.source.testStatus !== 'RELEASED')
  if (unapproved.length > 0) {
    flags.push({
      id: `${ctx.meta.code}:unapproved`,
      severity: 'info',
      materialCategory: ctx.meta.code,
      code: 'UNAPPROVED_RESULTS_INCLUDED',
      message: `${unapproved.length} test record(s) in ${ctx.meta.shortLabel} are not yet QA approved/released.`
    })
  }

  for (const test of matchingTests) {
    if (!test.source.hasCurrentResult || !test.results) {
      flags.push({
        id: `${ctx.meta.code}:missing-res:${test.source.testCategory}:${test.source.testId}`,
        severity: 'warning',
        materialCategory: ctx.meta.code,
        code: 'MISSING_CALCULATED_RESULT',
        message: `${test.source.testReference} (${test.source.testTypeName}) has no current calculated result.`,
        sourceRef: test.source
      })
      continue
    }

    const catalogParams = SPEC_PARAMETER_CATALOG[test.source.testTypeCode] ?? []
    for (const param of catalogParams) {
      const matchingLimits = ctx.limits.filter(
        (l) => l.testTypeCode === test.source.testTypeCode && l.parameterKey === param.key
      )
      if (matchingLimits.length > 0) {
        for (const lim of matchingLimits) {
          metrics.push(buildMetricForParameter(ctx.meta.code, test, param, lim, ctx.engineVersion))
        }
      } else {
        const val = extractParameterValue(test.results, param.key)
        if (val != null) {
          metrics.push(buildMetricForParameter(ctx.meta.code, test, param, null, ctx.engineVersion))
        }
      }
    }

    if (SIEVE_TEST_CODES.has(test.source.testTypeCode) && ctx.gradingEnvelopes.length > 0) {
      const envPoints = ctx.gradingEnvelopes.filter((g) => g.testTypeCode === test.source.testTypeCode)
      if (envPoints.length > 0) {
        const rowsRaw = Array.isArray(test.results['rows'])
          ? (test.results['rows'] as { sieveSizeMm: number; pctPassing: number }[])
          : []
        const evalRes = evaluateGradingEnvelope(rowsRaw, envPoints)
        gradingEvaluations.push({
          specificationSetId: ctx.selectedSpecificationSetId ?? envPoints[0].specificationSetId,
          specificationSetName: ctx.selectedSpecificationSetName ?? 'Configured Grading Envelope',
          testTypeCode: test.source.testTypeCode,
          source: test.source,
          overallStatus: evalRes.overallStatus,
          rows: evalRes.rows
        })
      }
    }
  }

  if (matchingTests.length > 0 && ctx.limits.filter((l) => allowedTypes.has(l.testTypeCode)).length === 0 && gradingEvaluations.length === 0) {
    flags.push({
      id: `${ctx.meta.code}:no-specs`,
      severity: 'info',
      materialCategory: ctx.meta.code,
      code: 'NO_SPECIFICATION_CONFIGURED',
      message: `No numeric or grading specification limits are configured for ${ctx.meta.label}. Results are reported without assumed limits.`
    })
  }

  let passCount = 0
  let failCount = 0
  let warningCount = 0
  let notConfiguredCount = 0
  let insufficientDataCount = 0
  for (const m of metrics) {
    if (m.complianceStatus === 'PASS') passCount++
    else if (m.complianceStatus === 'FAIL') failCount++
    else if (m.complianceStatus === 'WARNING') warningCount++
    else if (m.complianceStatus === 'INSUFFICIENT_DATA') insufficientDataCount++
    else notConfiguredCount++
  }

  if (failCount > 0) {
    flags.push({
      id: `${ctx.meta.code}:spec-fails`,
      severity: 'warning',
      materialCategory: ctx.meta.code,
      code: 'SPECIFICATION_NON_COMPLIANCE',
      message: `${failCount} parameter evaluation(s) in ${ctx.meta.label} fall outside configured specification limits.`
    })
  }

  return {
    category: ctx.meta.code,
    label: ctx.meta.label,
    shortLabel: ctx.meta.shortLabel,
    description: ctx.meta.description,
    availability: ctx.meta.availability,
    testCount: matchingTests.length,
    approvedTestCount: approvedTests.length,
    sampleCount: sampleIds.size,
    locationCount: locationNames.size,
    passCount,
    failCount,
    warningCount,
    notConfiguredCount,
    insufficientDataCount,
    metrics,
    gradingEvaluations,
    flags,
    tests: matchingTests.map((t) => t.source)
  }
}

function runAwaitingModulesCategory(ctx: MaterialAnalyzerContext): MaterialCategorySummary {
  return {
    category: ctx.meta.code,
    label: ctx.meta.label,
    shortLabel: ctx.meta.shortLabel,
    description: ctx.meta.description,
    availability: 'AWAITING_TEST_MODULES',
    testCount: 0,
    approvedTestCount: 0,
    sampleCount: 0,
    locationCount: 0,
    passCount: 0,
    failCount: 0,
    warningCount: 0,
    notConfiguredCount: 0,
    insufficientDataCount: 0,
    metrics: [],
    gradingEvaluations: [],
    flags: [],
    tests: [],
    plannedTestsNote: ctx.meta.plannedTestsNote
  }
}

function runSoilCategoryAnalysis(ctx: MaterialAnalyzerContext): MaterialCategorySummary {
  const base = runFoundationCategoryAnalysis(ctx)
  const soilAnalysis = buildSoilGeotechAnalysis(ctx)
  const extraFlags: DataQualityFlag[] = [...base.flags]

  const inconsistentPhase = soilAnalysis.phaseProperties.filter((p) => p.status === 'INCONSISTENT')
  if (inconsistentPhase.length > 0) {
    extraFlags.push({
      id: 'SOIL:phase-inconsistent',
      severity: 'warning',
      materialCategory: 'SOIL',
      code: 'PHASE_RELATION_INCONSISTENT',
      message: `${inconsistentPhase.length} sample(s) have inconsistent soil phase relations (e.g. Sr > 100% or dry density exceeding solid density).`
    })
  }

  const missingFdtMdd = soilAnalysis.fdtComparisons.filter((f) => f.referenceMddSource === 'MISSING')
  if (missingFdtMdd.length > 0) {
    extraFlags.push({
      id: 'SOIL:fdt-missing-mdd',
      severity: 'warning',
      materialCategory: 'SOIL',
      code: 'FDT_MISSING_PROCTOR_MDD',
      message: `${missingFdtMdd.length} FDT point(s) lack a reference Proctor MDD and cannot evaluate % compaction.`
    })
  }

  const unsoakedCbr = soilAnalysis.cbrSubgrade.filter((c) => !c.soaked)
  if (unsoakedCbr.length > 0) {
    extraFlags.push({
      id: 'SOIL:unsoaked-cbr',
      severity: 'info',
      materialCategory: 'SOIL',
      code: 'CBR_UNSOAKED',
      message: `${unsoakedCbr.length} CBR test(s) are unsoaked; verify whether design specification requires 4-day soaked CBR.`
    })
  }

  return {
    ...base,
    flags: extraFlags,
    soilAnalysis
  }
}

function runFineAggregateCategoryAnalysis(ctx: MaterialAnalyzerContext): MaterialCategorySummary {
  const base = runFoundationCategoryAnalysis(ctx)
  const fineAggregateAnalysis = buildFineAggregateAnalysis(ctx, base.gradingEvaluations)
  const extraFlags: DataQualityFlag[] = [...base.flags]

  const orgAlerts = fineAggregateAnalysis.samples.filter(
    (s) => s.organicConclusion === 'UNSATISFACTORY' || s.organicConclusion === 'REQUIRES_FURTHER_TESTING'
  )
  if (orgAlerts.length > 0) {
    extraFlags.push({
      id: 'FA:organic-alert',
      severity: 'warning',
      materialCategory: 'FINE_AGGREGATE',
      code: 'FA_ORGANIC_IMPURITIES_ALERT',
      message: `${orgAlerts.length} fine aggregate sample(s) flagged on organic impurities (${orgAlerts.map((s) => s.sampleReference).join(', ')}).`
    })
  }

  const highLoss = fineAggregateAnalysis.samples.filter((s) => s.massLossPct != null && Math.abs(s.massLossPct) > 2)
  if (highLoss.length > 0) {
    extraFlags.push({
      id: 'FA:sieve-mass-loss',
      severity: 'warning',
      materialCategory: 'FINE_AGGREGATE',
      code: 'FA_SIEVE_MASS_LOSS',
      message: `${highLoss.length} fine aggregate sieve test(s) exceed 2% mass balance discrepancy.`
    })
  }

  const envFail = base.gradingEvaluations.filter((e) => e.overallStatus === 'FAIL')
  if (envFail.length > 0) {
    extraFlags.push({
      id: 'FA:envelope-fail',
      severity: 'warning',
      materialCategory: 'FINE_AGGREGATE',
      code: 'FA_GRADING_ENVELOPE_FAIL',
      message: `${envFail.length} fine aggregate sieve curve(s) fall outside configured grading envelope.`
    })
  }

  return {
    ...base,
    flags: extraFlags,
    fineAggregateAnalysis
  }
}

function runCoarseAggregateCategoryAnalysis(ctx: MaterialAnalyzerContext): MaterialCategorySummary {
  const base = runFoundationCategoryAnalysis(ctx)
  const coarseAggregateAnalysis = buildCoarseAggregateAnalysis(ctx, base.gradingEvaluations)
  const extraFlags: DataQualityFlag[] = [...base.flags]

  const weakTfv = coarseAggregateAnalysis.samples.filter((s) => s.tfvWetDryRatioPct != null && s.tfvWetDryRatioPct < 75)
  if (weakTfv.length > 0) {
    extraFlags.push({
      id: 'CA:tfv-wet-dry',
      severity: 'warning',
      materialCategory: 'COARSE_AGGREGATE',
      code: 'CA_TFV_DURABILITY_LOW',
      message: `${weakTfv.length} coarse aggregate sample(s) recorded TFV Wet/Dry strength ratio < 75%.`
    })
  }

  const highLoss = coarseAggregateAnalysis.samples.filter((s) => s.massLossPct != null && Math.abs(s.massLossPct) > 2)
  if (highLoss.length > 0) {
    extraFlags.push({
      id: 'CA:sieve-mass-loss',
      severity: 'warning',
      materialCategory: 'COARSE_AGGREGATE',
      code: 'CA_SIEVE_MASS_LOSS',
      message: `${highLoss.length} coarse aggregate sieve test(s) exceed 2% mass balance discrepancy.`
    })
  }

  const envFail = base.gradingEvaluations.filter((e) => e.overallStatus === 'FAIL')
  if (envFail.length > 0) {
    extraFlags.push({
      id: 'CA:envelope-fail',
      severity: 'warning',
      materialCategory: 'COARSE_AGGREGATE',
      code: 'CA_GRADING_ENVELOPE_FAIL',
      message: `${envFail.length} coarse aggregate sieve curve(s) fall outside configured grading envelope.`
    })
  }

  return {
    ...base,
    flags: extraFlags,
    coarseAggregateAnalysis
  }
}

function runConcreteCategoryAnalysis(ctx: MaterialAnalyzerContext): MaterialCategorySummary {
  const base = runFoundationCategoryAnalysis(ctx)
  const concreteAnalysis = buildConcreteAnalysis(ctx)
  const extraFlags: DataQualityFlag[] = [...base.flags]

  if (concreteAnalysis.lowStrengthSpecimens.length > 0) {
    extraFlags.push({
      id: 'CONCRETE:low-strength',
      severity: 'warning',
      materialCategory: 'CONCRETE',
      code: 'CONCRETE_LOW_STRENGTH',
      message: `${concreteAnalysis.lowStrengthSpecimens.length} concrete cube specimen(s) flagged for low strength, > 15% batch drop, or non-standard failure mode.`
    })
  }

  const highSpread = concreteAnalysis.batches.filter((b) => b.highSpreadFlag)
  if (highSpread.length > 0) {
    extraFlags.push({
      id: 'CONCRETE:high-spread',
      severity: 'warning',
      materialCategory: 'CONCRETE',
      code: 'CONCRETE_HIGH_SPREAD',
      message: `${highSpread.length} concrete cube test batch(es) show within-batch strength spread > 15% (${highSpread.map((b) => b.testReference).join(', ')}).`
    })
  }

  const rhVar = concreteAnalysis.reboundHammerSummaries.filter((r) => r.highVariabilityFlag || !r.calibrationDate)
  if (rhVar.length > 0) {
    extraFlags.push({
      id: 'CONCRETE:rebound-variability',
      severity: 'info',
      materialCategory: 'CONCRETE',
      code: 'REBOUND_HAMMER_VARIABILITY',
      message: `${rhVar.length} Rebound Hammer reading set(s) exhibit high scatter (stdDev > 5 or >= 2 outliers) or missing anvil calibration date.`
    })
  }

  return {
    ...base,
    flags: extraFlags,
    concreteAnalysis
  }
}

function runCementCategoryReadiness(ctx: MaterialAnalyzerContext): MaterialCategorySummary {
  return {
    ...runAwaitingModulesCategory(ctx),
    cementReadiness: buildCementReadinessDescriptor()
  }
}

function runRoadMaterialsCategoryAnalysis(ctx: MaterialAnalyzerContext): MaterialCategorySummary {
  const base = runFoundationCategoryAnalysis(ctx)
  const roadMaterialsAnalysis = buildRoadMaterialsAnalysis(ctx, base.gradingEvaluations)
  const extraFlags: DataQualityFlag[] = [...base.flags]

  const highSwell = roadMaterialsAnalysis.samples.filter((s) => s.maxSwellPct != null && s.maxSwellPct > 1.0)
  if (highSwell.length > 0) {
    extraFlags.push({
      id: 'ROAD:high-swell',
      severity: 'warning',
      materialCategory: 'ROAD_MATERIALS',
      code: 'ROAD_HIGH_CBR_SWELL',
      message: `${highSwell.length} road/earthworks sample(s) recorded CBR swell > 1.0% (${highSwell.map((s) => s.sampleReference).join(', ')}).`
    })
  }

  const alignFails = roadMaterialsAnalysis.alignmentPoints.reduce((acc, p) => acc + p.fdtFailCount, 0)
  if (alignFails > 0) {
    extraFlags.push({
      id: 'ROAD:fdt-alignment-fail',
      severity: 'warning',
      materialCategory: 'ROAD_MATERIALS',
      code: 'ROAD_ALIGNMENT_FDT_FAIL',
      message: `${alignFails} field density point(s) along the road alignment failed minimum compaction limits.`
    })
  }

  return {
    ...base,
    flags: extraFlags,
    roadMaterialsAnalysis
  }
}

function runBituminousCategoryReadiness(ctx: MaterialAnalyzerContext): MaterialCategorySummary {
  return {
    ...runAwaitingModulesCategory(ctx),
    bituminousReadiness: buildBituminousReadinessDescriptor()
  }
}

function runOtherMaterialsCategoryReadiness(ctx: MaterialAnalyzerContext): MaterialCategorySummary {
  return {
    ...runAwaitingModulesCategory(ctx),
    otherMaterialsReadiness: buildOtherMaterialsReadiness(ctx)
  }
}

const REGISTRY: Record<AnalysisMaterialCategory, MaterialCategoryAnalyzer> = {
  SOIL: { category: 'SOIL', analyze: runSoilCategoryAnalysis },
  FINE_AGGREGATE: { category: 'FINE_AGGREGATE', analyze: runFineAggregateCategoryAnalysis },
  COARSE_AGGREGATE: { category: 'COARSE_AGGREGATE', analyze: runCoarseAggregateCategoryAnalysis },
  CONCRETE: { category: 'CONCRETE', analyze: runConcreteCategoryAnalysis },
  ROAD_MATERIALS: { category: 'ROAD_MATERIALS', analyze: runRoadMaterialsCategoryAnalysis },
  CEMENT: { category: 'CEMENT', analyze: runCementCategoryReadiness },
  BITUMINOUS: { category: 'BITUMINOUS', analyze: runBituminousCategoryReadiness },
  OTHER_MATERIALS: { category: 'OTHER_MATERIALS', analyze: runOtherMaterialsCategoryReadiness }
}

export function getMaterialAnalyzer(category: AnalysisMaterialCategory): MaterialCategoryAnalyzer {
  return REGISTRY[category]
}

export function runAllCategoryAnalyzers(
  buildCtx: (meta: (typeof ANALYSIS_MATERIAL_CATALOG)[number]) => MaterialAnalyzerContext
): MaterialCategorySummary[] {
  return ANALYSIS_MATERIAL_CATALOG.map((meta) => REGISTRY[meta.code].analyze(buildCtx(meta)))
}

export function summarizeTestSources(tests: LoadedProjectTest[]): TraceableSourceRef[] {
  return tests.map((t) => t.source)
}
