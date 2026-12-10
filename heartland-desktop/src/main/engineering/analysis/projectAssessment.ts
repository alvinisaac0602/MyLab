import type {
  AnalysisMaterialCategory,
  CrossLocationVariationRow,
  EngineeringAssessmentRecord,
  InvestigationGapItem,
  MaterialCategorySummary,
  ProjectLocationComparisonRow,
  ProjectMaterialComplianceRow,
  ProjectWideAssessmentData,
  UnsuitableMaterialFlag
} from '@shared/engineeringAnalysis'
import type { LoadedBoreholeContext, LoadedProjectTest, LoadedSampleContext } from './types'

export const PROJECT_ASSESSMENT_ENGINE_VERSION = '1.0.0'

const PRIMARY_CATEGORIES: Set<AnalysisMaterialCategory> = new Set([
  'SOIL',
  'FINE_AGGREGATE',
  'COARSE_AGGREGATE',
  'CONCRETE'
])

function roundPa(v: number, decimals = 2): number {
  const f = 10 ** decimals
  return Math.round((v + Number.EPSILON) * f) / f
}

function fmtRange(values: number[], suffix = '', decimals = 1): string | null {
  if (values.length === 0) return null
  const min = roundPa(Math.min(...values), decimals)
  const max = roundPa(Math.max(...values), decimals)
  return min === max ? `${min}${suffix}` : `${min}–${max}${suffix}`
}

export interface ProjectAssessmentInput {
  categories: MaterialCategorySummary[]
  samples: LoadedSampleContext[]
  boreholes: LoadedBoreholeContext[]
  tests: LoadedProjectTest[]
  assessments: EngineeringAssessmentRecord[]
}

export function buildProjectWideAssessment(input: ProjectAssessmentInput): ProjectWideAssessmentData {
  const { categories, samples, boreholes, tests, assessments } = input

  const catByCode = new Map(categories.map((c) => [c.category, c]))
  const soil = catByCode.get('SOIL')?.soilAnalysis
  const fineAgg = catByCode.get('FINE_AGGREGATE')?.fineAggregateAnalysis
  const coarseAgg = catByCode.get('COARSE_AGGREGATE')?.coarseAggregateAnalysis
  const concrete = catByCode.get('CONCRETE')?.concreteAnalysis

  // 1. Cross-Location Comparison Matrix
  const locKeys = new Map<string, { locationId: number | null; locationName: string }>()
  const addLoc = (id: number | null, name: string | null | undefined) => {
    const cleanName = (name ?? '').trim() || 'Unassigned Location'
    const key = id != null ? `id:${id}` : `name:${cleanName}`
    if (!locKeys.has(key)) locKeys.set(key, { locationId: id, locationName: cleanName })
  }
  for (const bh of boreholes) addLoc(bh.locationId, bh.locationName)
  for (const s of samples) {
    if (s.locationId != null || s.locationName) addLoc(s.locationId, s.locationName)
  }
  for (const t of tests) addLoc(t.source.locationId, t.source.locationName)

  const primaryMetrics = categories
    .filter((c) => PRIMARY_CATEGORIES.has(c.category))
    .flatMap((c) => c.metrics)

  const locationMatrix: ProjectLocationComparisonRow[] = [...locKeys.values()]
    .map((loc) => {
      const matchLoc = (locId: number | null, locName: string | null | undefined) => {
        if (loc.locationId != null && locId != null) return loc.locationId === locId
        return ((locName ?? '').trim() || 'Unassigned Location') === loc.locationName
      }

      const locBhs = boreholes.filter((b) => matchLoc(b.locationId, b.locationName))
      const gwDepths = locBhs
        .map((b) => b.groundwaterDepthM)
        .filter((d): d is number => d != null && Number.isFinite(d))

      const locSamples = samples.filter((s) => matchLoc(s.locationId, s.locationName))
      const locTests = tests.filter((t) => matchLoc(t.source.locationId, t.source.locationName))
      const approvedTests = locTests.filter(
        (t) => t.source.testStatus === 'APPROVED' || t.source.testStatus === 'RELEASED'
      ).length

      const locCls = (soil?.classifications ?? []).filter((c) => (c.locationName || 'Unassigned Location') === loc.locationName)
      const uscsSymbols = [...new Set(locCls.map((c) => c.uscs.symbol).filter((v): v is string => !!v))].sort()
      const aashtoSymbols = [...new Set(locCls.map((c) => c.aashto.fullSymbol).filter((v): v is string => !!v))].sort()

      const cbrVals = (soil?.cbrSubgrade ?? [])
        .filter((c) => (c.locationName || 'Unassigned Location') === loc.locationName)
        .map((c) => c.reportedCbrPct)
        .filter((v): v is number => v != null && Number.isFinite(v))

      const fdtVals = (soil?.fdtComparisons ?? [])
        .filter((f) => f.locationName === loc.locationName)
        .map((f) => f.compactionPct)
        .filter((v): v is number => v != null && Number.isFinite(v))

      const dcpVals = (soil?.dcpComparison ?? [])
        .filter((d) => d.locationName === loc.locationName)
        .map((d) => d.averageDpiMmPerBlow)
        .filter((v): v is number => v != null && Number.isFinite(v))

      const faFms = (fineAgg?.samples ?? [])
        .filter((s) => (s.locationName || 'Unassigned Location') === loc.locationName)
        .map((s) => s.finenessModulus)
        .filter((v): v is number => v != null && Number.isFinite(v))

      const caAcvs = (coarseAgg?.samples ?? [])
        .filter((s) => (s.locationName || 'Unassigned Location') === loc.locationName)
        .map((s) => s.acvPct)
        .filter((v): v is number => v != null && Number.isFinite(v))

      const concSpecs = (concrete?.specimens ?? []).filter(
        (sp) => (sp.locationName || 'Unassigned Location') === loc.locationName
      )
      const concMean =
        concSpecs.length > 0
          ? roundPa(concSpecs.reduce((a, b) => a + b.compressiveStrengthMpa, 0) / concSpecs.length, 1)
          : null
      const concreteLowStrengthCount = concSpecs.filter((sp) => sp.isLowStrength).length

      const locMetrics = primaryMetrics.filter((m) => matchLoc(m.source.locationId, m.source.locationName))
      const passCount = locMetrics.filter((m) => m.complianceStatus === 'PASS').length
      const failCount = locMetrics.filter((m) => m.complianceStatus === 'FAIL').length
      const warningCount = locMetrics.filter((m) => m.complianceStatus === 'WARNING').length
      const notConfiguredCount = locMetrics.filter((m) => m.complianceStatus === 'NOT_CONFIGURED').length

      const attentionLevel: ProjectLocationComparisonRow['attentionLevel'] =
        failCount > 0 || concreteLowStrengthCount > 0
          ? 'ATTENTION_REQUIRED'
          : warningCount > 0
            ? 'REVIEW'
            : passCount > 0
              ? 'SATISFACTORY'
              : 'PENDING_SPECS'

      return {
        locationId: loc.locationId,
        locationName: loc.locationName,
        boreholeCount: locBhs.length,
        shallowestGroundwaterM: gwDepths.length > 0 ? roundPa(Math.min(...gwDepths), 2) : null,
        sampleCount: locSamples.length,
        totalTests: locTests.length,
        approvedTests,
        uscsSymbols,
        aashtoSymbols,
        cbrRangePct: fmtRange(cbrVals, '%', 1),
        fdtMeanCompactionPct:
          fdtVals.length > 0 ? roundPa(fdtVals.reduce((a, b) => a + b, 0) / fdtVals.length, 1) : null,
        dcpAvgDpiMmPerBlow:
          dcpVals.length > 0 ? roundPa(dcpVals.reduce((a, b) => a + b, 0) / dcpVals.length, 1) : null,
        faFmRange: fmtRange(faFms, '', 2),
        caAcvRange: fmtRange(caAcvs, '%', 1),
        concreteMeanMpa: concMean,
        concreteLowStrengthCount,
        passCount,
        failCount,
        warningCount,
        notConfiguredCount,
        attentionLevel
      }
    })
    .sort((a, b) => a.locationName.localeCompare(b.locationName))

  // 2. Cross-Material Compliance Overview
  const materialOverview: ProjectMaterialComplianceRow[] = categories
    .filter((c) => c.availability === 'ACTIVE')
    .map((c) => {
      const catAssess = assessments.find((a) => a.materialCategory === c.category)
      return {
        category: c.category,
        label: c.label,
        testCount: c.testCount,
        approvedTestCount: c.approvedTestCount,
        sampleCount: c.sampleCount,
        locationCount: c.locationCount,
        passCount: c.passCount,
        failCount: c.failCount,
        warningCount: c.warningCount,
        notConfiguredCount: c.notConfiguredCount,
        flagCount: c.flags.length,
        latestAssessmentStatus: catAssess?.status ?? 'NONE'
      }
    })

  // 3. Cross-Location / Cross-Sample Property Variations (only when n >= 2)
  const propertyVariations: CrossLocationVariationRow[] = []
  const addVariation = (
    id: string,
    materialCategory: AnalysisMaterialCategory,
    parameterLabel: string,
    unit: string,
    points: { value: number | null; location: string }[],
    decimals = 1
  ) => {
    const valid = points.filter((p): p is { value: number; location: string } => p.value != null && Number.isFinite(p.value))
    if (valid.length < 2) return
    const sorted = [...valid].sort((a, b) => a.value - b.value)
    const minPt = sorted[0]
    const maxPt = sorted[sorted.length - 1]
    const mean = valid.reduce((acc, x) => acc + x.value, 0) / valid.length
    const spreadPct = mean > 0 ? roundPa(((maxPt.value - minPt.value) / mean) * 100, 1) : null
    const highVariationFlag = spreadPct != null && spreadPct >= 30
    propertyVariations.push({
      id,
      materialCategory,
      parameterLabel,
      unit,
      sampleCount: valid.length,
      minValue: roundPa(minPt.value, decimals),
      maxValue: roundPa(maxPt.value, decimals),
      meanValue: roundPa(mean, decimals),
      spreadPct,
      minLocation: minPt.location,
      maxLocation: maxPt.location,
      highVariationFlag,
      note: highVariationFlag
        ? `Significant variation (${spreadPct}% spread) between ${minPt.location} and ${maxPt.location}; review borrow/subgrade zoning.`
        : `Consistent range across ${valid.length} measurement(s) (${spreadPct ?? 0}% spread).`
    })
  }

  addVariation(
    'var:cbr',
    'SOIL',
    'Reported CBR',
    '%',
    (soil?.cbrSubgrade ?? []).map((c) => ({ value: c.reportedCbrPct, location: c.locationName || c.sampleReference || '—' }))
  )
  addVariation(
    'var:pi',
    'SOIL',
    'Plasticity Index (PI)',
    '%',
    (soil?.classifications ?? []).map((c) => ({ value: c.plasticityIndexPct, location: c.locationName || c.sampleReference || '—' }))
  )
  addVariation(
    'var:fdt',
    'SOIL',
    'Field Compaction (% MDD)',
    '%',
    (soil?.fdtComparisons ?? []).map((f) => ({ value: f.compactionPct, location: `${f.locationName} (${f.pointId})` }))
  )
  addVariation(
    'var:dcp',
    'SOIL',
    'DCP Average DPI',
    'mm/blow',
    (soil?.dcpComparison ?? []).map((d) => ({ value: d.averageDpiMmPerBlow, location: `${d.locationName} (${d.testPoint})` }))
  )
  addVariation(
    'var:fa-fm',
    'FINE_AGGREGATE',
    'Fine Aggregate Fineness Modulus',
    '',
    (fineAgg?.samples ?? []).map((s) => ({ value: s.finenessModulus, location: s.locationName || s.sampleReference })),
    2
  )
  addVariation(
    'var:ca-acv',
    'COARSE_AGGREGATE',
    'Coarse Aggregate ACV',
    '%',
    (coarseAgg?.samples ?? []).map((s) => ({ value: s.acvPct, location: s.locationName || s.sampleReference }))
  )
  addVariation(
    'var:conc-str',
    'CONCRETE',
    'Concrete Cube Strength',
    'MPa',
    (concrete?.specimens ?? []).map((sp) => ({ value: sp.compressiveStrengthMpa, location: `${sp.locationName || '—'} (${sp.cubeId})` }))
  )

  // 4. Unsuitable Materials & Non-Compliance Flags
  const unsuitableMap = new Map<string, UnsuitableMaterialFlag>()
  const pushUnsuitable = (flag: UnsuitableMaterialFlag) => {
    if (!unsuitableMap.has(flag.id)) unsuitableMap.set(flag.id, flag)
  }

  for (const cat of categories.filter((c) => PRIMARY_CATEGORIES.has(c.category))) {
    for (const m of cat.metrics) {
      if (m.complianceStatus === 'FAIL') {
        pushUnsuitable({
          id: `metric-fail:${m.source.testCategory}:${m.source.testId}:${m.parameterKey}`,
          severity: 'high',
          materialCategory: cat.category,
          locationName: m.source.locationName || 'Unassigned',
          sampleReference: m.source.sampleReference,
          sourceTestId: m.source.testId,
          sourceTestCategory: m.source.testCategory,
          sourceTestRef: m.source.testReference,
          reason: `${m.parameterLabel} = ${m.calculatedValue} ${m.unit} fails ${m.specName || 'limit'} (${m.acceptanceLimitsText}).`,
          suggestedAction: 'Review material suitability, reject batch/zone or re-test after remediation.'
        })
      }
    }
    for (const ge of cat.gradingEvaluations) {
      if (ge.overallStatus === 'FAIL') {
        pushUnsuitable({
          id: `env-fail:${ge.source.testId}:${ge.specificationSetId}`,
          severity: 'high',
          materialCategory: cat.category,
          locationName: ge.source.locationName || 'Unassigned',
          sampleReference: ge.source.sampleReference,
          sourceTestId: ge.source.testId,
          sourceTestCategory: ge.source.testCategory,
          sourceTestRef: ge.source.testReference,
          reason: `Gradation falls outside configured ${ge.specificationSetName} envelope.`,
          suggestedAction: 'Evaluate blending/screening or re-classify material against alternate layer spec.'
        })
      }
    }
  }

  for (const cbr of soil?.cbrSubgrade ?? []) {
    if (cbr.soaked && cbr.reportedCbrPct != null && cbr.reportedCbrPct < 5) {
      pushUnsuitable({
        id: `cbr-poor:${cbr.testId}`,
        severity: 'high',
        materialCategory: 'SOIL',
        locationName: cbr.locationName || 'Unassigned',
        sampleReference: cbr.sampleReference,
        sourceTestId: cbr.testId,
        sourceTestCategory: 'LAB',
        sourceTestRef: cbr.testReference,
        reason: `Very low soaked subgrade CBR (${cbr.reportedCbrPct}%, ORN 31 Class ${cbr.informationalSubgradeClass ?? 'S1/S2'}).`,
        suggestedAction: 'Consider capping layer, soil replacement, or chemical stabilisation review.'
      })
    }
    if (cbr.maxSwellPct != null && cbr.maxSwellPct > 1.0) {
      pushUnsuitable({
        id: `cbr-swell:${cbr.testId}`,
        severity: 'medium',
        materialCategory: 'SOIL',
        locationName: cbr.locationName || 'Unassigned',
        sampleReference: cbr.sampleReference,
        sourceTestId: cbr.testId,
        sourceTestCategory: 'LAB',
        sourceTestRef: cbr.testReference,
        reason: `Elevated CBR expansion/swell (${cbr.maxSwellPct}% > 1.0%).`,
        suggestedAction: 'Assess expansive clay risk and drainage/treatment measures.'
      })
    }
  }

  for (const sp of concrete?.lowStrengthSpecimens ?? []) {
    pushUnsuitable({
      id: `conc-low:${sp.testId}:${sp.cubeId}`,
      severity: 'high',
      materialCategory: 'CONCRETE',
      locationName: sp.locationName || 'Unassigned',
      sampleReference: sp.sampleReference,
      sourceTestId: sp.testId,
      sourceTestCategory: 'LAB',
      sourceTestRef: sp.testReference,
      reason: `Cube ${sp.cubeId} (${sp.concreteGrade}): ${sp.lowStrengthReasons.join('; ')}.`,
      suggestedAction: 'Verify structural member cure history and check whether in-situ core/NDT verification is warranted.'
    })
  }

  for (const fa of fineAgg?.samples ?? []) {
    if (fa.organicConclusion === 'UNSATISFACTORY') {
      pushUnsuitable({
        id: `fa-org:${fa.sampleId}`,
        severity: 'high',
        materialCategory: 'FINE_AGGREGATE',
        locationName: fa.locationName || 'Unassigned',
        sampleReference: fa.sampleReference,
        sourceTestId: fa.organicTestId,
        sourceTestCategory: fa.organicTestId ? 'LAB' : null,
        sourceTestRef: fa.organicRef,
        reason: `Fine aggregate organic impurities test classified UNSATISFACTORY (${fa.organicColour}).`,
        suggestedAction: 'Reject source or run comparative mortar compressive strength check (ASTM C87).'
      })
    }
  }

  for (const ca of coarseAgg?.samples ?? []) {
    if (ca.tfvWetDryRatioPct != null && ca.tfvWetDryRatioPct < 75) {
      pushUnsuitable({
        id: `ca-tfv:${ca.sampleId}`,
        severity: 'medium',
        materialCategory: 'COARSE_AGGREGATE',
        locationName: ca.locationName || 'Unassigned',
        sampleReference: ca.sampleReference,
        sourceTestId: ca.tfvTestId,
        sourceTestCategory: ca.tfvTestId ? 'LAB' : null,
        sourceTestRef: ca.tfvRef,
        reason: `Coarse aggregate TFV Wet/Dry ratio (${ca.tfvWetDryRatioPct}%) is below 75%.`,
        suggestedAction: 'Evaluate rock weathering susceptibility before exposed pavement or wet-zone use.'
      })
    }
  }

  const unsuitableMaterials = [...unsuitableMap.values()].sort((a, b) => {
    if (a.severity !== b.severity) return a.severity === 'high' ? -1 : 1
    return a.locationName.localeCompare(b.locationName)
  })

  // 5. Investigation Gaps & Incomplete Records
  const investigationGaps: InvestigationGapItem[] = []
  const testsBySampleId = new Map<number, LoadedProjectTest[]>()
  for (const t of tests) {
    if (t.source.sampleId != null) {
      const arr = testsBySampleId.get(t.source.sampleId) ?? []
      arr.push(t)
      testsBySampleId.set(t.source.sampleId, arr)
    }
  }

  for (const s of samples) {
    const sTests = testsBySampleId.get(s.id) ?? []
    if (sTests.length === 0) {
      investigationGaps.push({
        id: `gap:untested-sample:${s.id}`,
        severity: 'info',
        category: 'UNTESTED_SAMPLE',
        locationName: s.locationName,
        reference: s.reference,
        message: `Sample ${s.reference} (${s.sampleType}) has no matching test results under the current filter.`
      })
    }
  }

  for (const cls of soil?.classifications ?? []) {
    if (cls.uscs.status === 'INCOMPLETE' || cls.aashto.status === 'INCOMPLETE') {
      investigationGaps.push({
        id: `gap:soil-cls:${cls.sampleId}`,
        severity: 'warning',
        category: 'MISSING_COMPANION_TEST',
        locationName: cls.locationName,
        reference: cls.sampleReference,
        message: `${cls.sampleReference}: Soil classification incomplete — ${cls.uscs.notes || cls.aashto.notes}`
      })
    }
  }

  for (const f of soil?.fdtComparisons ?? []) {
    if (f.referenceMddSource === 'MISSING') {
      investigationGaps.push({
        id: `gap:fdt-mdd:${f.testId}:${f.pointId}`,
        severity: 'warning',
        category: 'MISSING_COMPANION_TEST',
        locationName: f.locationName,
        reference: `${f.testReference} (${f.pointId})`,
        message: `FDT ${f.testReference} (${f.pointId}) has no entered or location-matched Proctor MDD; % compaction cannot be computed.`
      })
    }
  }

  const unapprovedTests = tests.filter(
    (t) => t.source.testStatus !== 'APPROVED' && t.source.testStatus !== 'RELEASED'
  )
  if (unapprovedTests.length > 0) {
    investigationGaps.push({
      id: 'gap:unapproved-qa',
      severity: 'info',
      category: 'UNAPPROVED_QA',
      locationName: null,
      reference: `${unapprovedTests.length} test(s)`,
      message: `${unapprovedTests.length} test record(s) are still unapproved (${unapprovedTests.slice(0, 4).map((t) => t.source.testReference).join(', ')}${unapprovedTests.length > 4 ? '…' : ''}); toggle "QA-approved results only" before final issue.`
    })
  }

  for (const c of categories.filter((x) => PRIMARY_CATEGORIES.has(x.category))) {
    if (c.testCount > 0 && c.passCount === 0 && c.failCount === 0 && c.gradingEvaluations.length === 0) {
      investigationGaps.push({
        id: `gap:no-spec:${c.category}`,
        severity: 'info',
        category: 'MISSING_SPECIFICATION',
        locationName: null,
        reference: c.shortLabel,
        message: `${c.label} has ${c.testCount} test(s) but no configured specification limits or grading envelopes.`
      })
    }
  }

  for (const bh of boreholes) {
    if (bh.groundwaterDepthM == null) {
      investigationGaps.push({
        id: `gap:bh-gw:${bh.id}`,
        severity: 'info',
        category: 'MISSING_SITE_LOG',
        locationName: bh.locationName,
        reference: bh.reference,
        message: `Borehole ${bh.reference} at ${bh.locationName} has no recorded groundwater depth.`
      })
    }
  }

  // 6. Preliminary Deterministic Engineering Observations
  const totalPass = categories.filter((c) => PRIMARY_CATEGORIES.has(c.category)).reduce((s, c) => s + c.passCount, 0)
  const totalFail = categories.filter((c) => PRIMARY_CATEGORIES.has(c.category)).reduce((s, c) => s + c.failCount, 0)
  const preliminaryObservations: string[] = []

  preliminaryObservations.push(
    `Scope reviewed: ${locationMatrix.length} location(s), ${samples.length} sample(s), and ${tests.length} lab/field test record(s) (${totalPass} spec pass, ${totalFail} spec fail).`
  )
  if (unsuitableMaterials.length > 0) {
    preliminaryObservations.push(
      `${unsuitableMaterials.length} potential unsuitable-material or non-compliance finding(s) flagged across the project; verify affected zones prior to construction acceptance.`
    )
  }
  const highVars = propertyVariations.filter((v) => v.highVariationFlag)
  if (highVars.length > 0) {
    preliminaryObservations.push(
      `Significant spatial variation (>= 30% spread) observed in: ${highVars.map((v) => `${v.parameterLabel} (${v.spreadPct}%)`).join(', ')}.`
    )
  }
  const gwShallow = boreholes
    .map((b) => ({ ref: b.reference, loc: b.locationName, gw: b.groundwaterDepthM }))
    .filter((b): b is { ref: string; loc: string; gw: number } => b.gw != null)
    .sort((a, b) => a.gw - b.gw)[0]
  if (gwShallow) {
    preliminaryObservations.push(
      `Shallowest recorded groundwater depth is ${gwShallow.gw} m (${gwShallow.ref} at ${gwShallow.loc}).`
    )
  }
  if (investigationGaps.length > 0) {
    preliminaryObservations.push(
      `${investigationGaps.length} investigation or QA completeness item(s) require attention (missing companion tests, untested samples, unapproved QA records, or unconfigured limits).`
    )
  }

  return {
    engineVersion: PROJECT_ASSESSMENT_ENGINE_VERSION,
    locationMatrix,
    materialOverview,
    propertyVariations,
    unsuitableMaterials,
    investigationGaps,
    preliminaryObservations,
    nonCertificationDisclaimer:
      'Engineering Responsibility Notice: Preliminary findings and compliance flags do NOT constitute final engineering certification or design approval. All project-wide interpretations, recommendations, and sign-offs remain the responsibility of an authorised Engineer.'
  }
}
