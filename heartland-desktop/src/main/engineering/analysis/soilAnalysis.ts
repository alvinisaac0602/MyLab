import { deriveCbrPct } from '@shared/dcpMath'
import type { DcpCbrCorrelation, DcpPointResult, DcpRawInput, DcpResult, FdtRawInput, FdtResult, SptResult } from '@shared/field'
import type {
  AtterbergResult,
  CbrResult,
  MoistureResult,
  ProctorResult,
  SieveResult,
  SpecificGravityResult,
  UcsRawInput,
  UcsResult
} from '@shared/lab'
import type {
  CbrSubgradeRow,
  ComplianceStatus,
  DcpDetectedLayer,
  DcpPointComparisonRow,
  DcpSubgradeProfileItem,
  FdtCompactionComparisonRow,
  FoundationGroundInvestigationSummary,
  ProctorAnalysisItem,
  SoilClassificationRow,
  SoilGeotechAnalysisData,
  SoilPhasePropertiesRow
} from '@shared/engineeringAnalysis'
import { classifyAashto } from './aashto'
import { computeSoilPhaseRelations } from './phaseRelations'
import { evaluateSpecLimit } from './specs'
import { classifyUscs } from './uscs'
import type { LoadedProjectTest, MaterialAnalyzerContext } from './types'

export const SOIL_ANALYSIS_ENGINE_VERSION = '1.0.0'

function findSievePassing(rows: SieveResult['rows'] | undefined, targetMm: number, tol: number): number | null {
  if (!rows || rows.length === 0) return null
  const hit = rows.find((r) => Math.abs(r.sieveSizeMm - targetMm) <= tol)
  return hit && Number.isFinite(hit.pctPassing) ? hit.pctPassing : null
}

function roundNum(v: number, decimals = 2): number {
  const f = 10 ** decimals
  return Math.round((v + Number.EPSILON) * f) / f
}

/**
 * Deterministic sequential DCP layer segmentation:
 * splits intervals whenever a zone has accumulated >= 100 mm thickness and
 * the incoming DPI changes by a factor >= 1.6x.
 */
export function detectDcpLayers(
  intervals: { fromDepthMm: number; toDepthMm: number; dpiMmPerBlow: number }[],
  correlation: DcpCbrCorrelation
): DcpDetectedLayer[] {
  const valid = intervals
    .filter(
      (i) =>
        Number.isFinite(i.fromDepthMm) &&
        Number.isFinite(i.toDepthMm) &&
        i.toDepthMm > i.fromDepthMm &&
        Number.isFinite(i.dpiMmPerBlow) &&
        i.dpiMmPerBlow > 0
    )
    .sort((a, b) => a.fromDepthMm - b.fromDepthMm)

  if (valid.length === 0) return []

  interface LayerAccum {
    fromDepthMm: number
    toDepthMm: number
    thicknessWeightedDpiSum: number
    thicknessSum: number
    minDpi: number
    maxDpi: number
    count: number
  }

  const groups: LayerAccum[] = []
  let cur: LayerAccum = {
    fromDepthMm: valid[0].fromDepthMm,
    toDepthMm: valid[0].toDepthMm,
    thicknessWeightedDpiSum: valid[0].dpiMmPerBlow * (valid[0].toDepthMm - valid[0].fromDepthMm),
    thicknessSum: valid[0].toDepthMm - valid[0].fromDepthMm,
    minDpi: valid[0].dpiMmPerBlow,
    maxDpi: valid[0].dpiMmPerBlow,
    count: 1
  }

  for (let i = 1; i < valid.length; i++) {
    const iv = valid[i]
    const thk = iv.toDepthMm - iv.fromDepthMm
    const zoneMean = cur.thicknessSum > 0 ? cur.thicknessWeightedDpiSum / cur.thicknessSum : iv.dpiMmPerBlow
    const ratio = Math.max(zoneMean, iv.dpiMmPerBlow) / Math.max(0.01, Math.min(zoneMean, iv.dpiMmPerBlow))

    if (cur.thicknessSum >= 100 && ratio >= 1.6) {
      groups.push(cur)
      cur = {
        fromDepthMm: iv.fromDepthMm,
        toDepthMm: iv.toDepthMm,
        thicknessWeightedDpiSum: iv.dpiMmPerBlow * thk,
        thicknessSum: thk,
        minDpi: iv.dpiMmPerBlow,
        maxDpi: iv.dpiMmPerBlow,
        count: 1
      }
    } else {
      cur.toDepthMm = iv.toDepthMm
      cur.thicknessWeightedDpiSum += iv.dpiMmPerBlow * thk
      cur.thicknessSum += thk
      cur.minDpi = Math.min(cur.minDpi, iv.dpiMmPerBlow)
      cur.maxDpi = Math.max(cur.maxDpi, iv.dpiMmPerBlow)
      cur.count++
    }
  }
  groups.push(cur)

  return groups.map((g, idx) => {
    const meanDpi = g.thicknessSum > 0 ? g.thicknessWeightedDpiSum / g.thicknessSum : g.minDpi
    return {
      layerNo: idx + 1,
      fromDepthMm: roundNum(g.fromDepthMm, 1),
      toDepthMm: roundNum(g.toDepthMm, 1),
      thicknessMm: roundNum(g.toDepthMm - g.fromDepthMm, 1),
      intervalCount: g.count,
      weightedMeanDpiMmPerBlow: roundNum(meanDpi, 2),
      minDpiMmPerBlow: roundNum(g.minDpi, 2),
      maxDpiMmPerBlow: roundNum(g.maxDpi, 2),
      correlatedCbrPct: deriveCbrPct(meanDpi, correlation)
    }
  })
}

/**
 * Informational TRL ORN 31 Subgrade Class (S1–S6) for soaked CBR tests only.
 * Not treated as a replacement for configured project design requirements.
 */
export function classifySubgradeOrn31(
  soakedCbrPct: number | null,
  soaked: boolean
): { classCode: string | null; note: string } {
  if (!soaked) {
    return {
      classCode: null,
      note: 'Unsoaked CBR tested; TRL ORN 31 S1–S6 subgrade bands require soaked CBR values.'
    }
  }
  if (soakedCbrPct == null || !Number.isFinite(soakedCbrPct)) {
    return {
      classCode: null,
      note: 'CBR result incomplete; cannot assign informational subgrade band.'
    }
  }
  let classCode = 'S1'
  if (soakedCbrPct >= 30) classCode = 'S6'
  else if (soakedCbrPct >= 15) classCode = 'S5'
  else if (soakedCbrPct >= 8) classCode = 'S4'
  else if (soakedCbrPct >= 5) classCode = 'S3'
  else if (soakedCbrPct >= 2) classCode = 'S2'

  return {
    classCode,
    note: `Informational TRL ORN 31 band (${classCode}) from soaked CBR = ${roundNum(soakedCbrPct, 1)}%. Confirm pavement layer suitability against configured project specs.`
  }
}

export function classifyCohesiveConsistencyFromUcs(quKpa: number | null): string | null {
  if (quKpa == null || !Number.isFinite(quKpa) || quKpa < 0) return null
  if (quKpa < 40) return 'Very soft'
  if (quKpa < 80) return 'Soft'
  if (quKpa < 150) return 'Firm'
  if (quKpa < 300) return 'Stiff'
  if (quKpa < 600) return 'Very stiff'
  return 'Hard'
}

export function buildSoilGeotechAnalysis(ctx: MaterialAnalyzerContext): SoilGeotechAnalysisData {
  const sampleInfoById = new Map(ctx.samples.map((s) => [s.id, s]))

  // Organize lab tests by sample
  interface SampleTestBundle {
    sampleId: number
    sampleReference: string
    locationName: string | null
    boreholeReference: string | null
    depthFromM: number | null
    depthToM: number | null
    sieve?: { id: number; ref: string; res: SieveResult }
    atterberg?: { id: number; ref: string; res: AtterbergResult }
    moisture?: { id: number; ref: string; res: MoistureResult }
    gs?: { id: number; ref: string; res: SpecificGravityResult }
    ucs?: { id: number; ref: string; raw: UcsRawInput | null; res: UcsResult }
  }

  const bySample = new Map<number, SampleTestBundle>()
  const ensureSampleBundle = (t: LoadedProjectTest): SampleTestBundle | null => {
    if (t.source.sampleId == null || !t.source.sampleReference) return null
    let b = bySample.get(t.source.sampleId)
    if (!b) {
      const sInfo = sampleInfoById.get(t.source.sampleId)
      b = {
        sampleId: t.source.sampleId,
        sampleReference: t.source.sampleReference,
        locationName: t.source.locationName ?? sInfo?.locationName ?? null,
        boreholeReference: t.source.boreholeReference ?? sInfo?.boreholeReference ?? null,
        depthFromM: t.source.depthFromM ?? sInfo?.depthFromM ?? null,
        depthToM: t.source.depthToM ?? sInfo?.depthToM ?? null
      }
      bySample.set(t.source.sampleId, b)
    }
    return b
  }

  for (const t of ctx.tests) {
    if (t.source.testCategory !== 'LAB' || !t.source.hasCurrentResult || !t.results) continue
    const b = ensureSampleBundle(t)
    if (!b) continue
    if (t.source.testTypeCode === 'SIEVE_ANALYSIS' && !b.sieve) {
      b.sieve = { id: t.source.testId, ref: t.source.testReference, res: t.results as unknown as SieveResult }
    } else if (t.source.testTypeCode === 'ATTERBERG_LIMITS' && !b.atterberg) {
      b.atterberg = { id: t.source.testId, ref: t.source.testReference, res: t.results as unknown as AtterbergResult }
    } else if (t.source.testTypeCode === 'MOISTURE_CONTENT' && !b.moisture) {
      b.moisture = { id: t.source.testId, ref: t.source.testReference, res: t.results as unknown as MoistureResult }
    } else if (t.source.testTypeCode === 'SPECIFIC_GRAVITY' && !b.gs) {
      b.gs = { id: t.source.testId, ref: t.source.testReference, res: t.results as unknown as SpecificGravityResult }
    } else if (t.source.testTypeCode === 'UCS' && !b.ucs) {
      b.ucs = {
        id: t.source.testId,
        ref: t.source.testReference,
        raw: t.rawInput as unknown as UcsRawInput | null,
        res: t.results as unknown as UcsResult
      }
    }
  }

  // 1. Soil Classification (USCS + AASHTO)
  const classifications: SoilClassificationRow[] = []
  const uscsBySampleRef = new Map<string, string>()

  for (const b of bySample.values()) {
    if (!b.sieve && !b.atterberg) continue
    const rows = b.sieve?.res.rows
    const p475 = findSievePassing(rows, 4.75, 0.05)
    const p2000 = findSievePassing(rows, 2.0, 0.05)
    const p0425 = findSievePassing(rows, 0.425, 0.015) ?? b.atterberg?.res.pctPassing425Um ?? null
    const p075 = findSievePassing(rows, 0.075, 0.005)
    const cu = b.sieve?.res.cu ?? null
    const cc = b.sieve?.res.cc ?? null
    const ll = b.atterberg?.res.liquidLimitPct ?? null
    const pi = b.atterberg?.res.plasticityIndexPct ?? null
    const np = b.atterberg ? b.atterberg.res.nonPlastic : null

    const uscs = classifyUscs({
      pctPassing475: p475,
      pctPassing075: p075,
      cu,
      cc,
      ll,
      pi,
      nonPlastic: np
    })
    if (uscs.symbol) uscsBySampleRef.set(b.sampleReference, uscs.symbol)

    const aashto = classifyAashto({
      pctPassing2000: p2000,
      pctPassing0425: p0425,
      pctPassing0075: p075,
      ll,
      pi,
      nonPlastic: np
    })

    classifications.push({
      sampleId: b.sampleId,
      sampleReference: b.sampleReference,
      locationName: b.locationName,
      boreholeReference: b.boreholeReference,
      depthFromM: b.depthFromM,
      depthToM: b.depthToM,
      sieveTestId: b.sieve?.id ?? null,
      sieveTestRef: b.sieve?.ref ?? null,
      atterbergTestId: b.atterberg?.id ?? null,
      atterbergTestRef: b.atterberg?.ref ?? null,
      pctPassing475: p475,
      pctPassing2000: p2000,
      pctPassing0425: p0425,
      pctPassing075: p075,
      gravelPct: b.sieve?.res.gravelPct ?? null,
      sandPct: b.sieve?.res.sandPct ?? null,
      finesPct: b.sieve?.res.finesPct ?? null,
      d10Mm: b.sieve?.res.d10Mm ?? null,
      d30Mm: b.sieve?.res.d30Mm ?? null,
      d60Mm: b.sieve?.res.d60Mm ?? null,
      cu,
      cc,
      gradingModulus: b.sieve?.res.gradingModulus ?? null,
      finenessModulus: b.sieve?.res.finenessModulus ?? null,
      sieveCurve: b.sieve?.res.curve ?? [],
      liquidLimitPct: ll,
      plasticLimitPct: b.atterberg?.res.plasticLimitPct ?? null,
      plasticityIndexPct: pi,
      nonPlastic: np,
      linearShrinkagePct: b.atterberg?.res.linearShrinkagePct ?? null,
      plasticModulus: b.atterberg?.res.plasticModulus ?? null,
      shrinkageProduct: b.atterberg?.res.shrinkageProduct ?? null,
      hydrometerNote: 'Not tested (hydrometer module not configured)',
      uscs,
      aashto
    })
  }
  classifications.sort((a, b) => a.sampleReference.localeCompare(b.sampleReference))

  // Index location-level FDT in-situ densities for optional phase relations on samples lacking UCS density
  const fdtByLocation = new Map<string, { ref: string; dryDensityMgM3: number | null; wetDensityMgM3: number | null; moisturePct: number | null }>()
  for (const t of ctx.tests) {
    if (t.source.testCategory !== 'FIELD' || t.source.testTypeCode !== 'FDT' || !t.results || !t.source.locationName) continue
    const fdtRes = t.results as unknown as FdtResult
    const pt = fdtRes.points?.[0]
    const dd = fdtRes.dryDensityMgM3 ?? pt?.dryDensityMgM3 ?? null
    const wd = fdtRes.wetDensityMgM3 ?? pt?.wetDensityMgM3 ?? null
    const mc = fdtRes.moistureContentPct ?? pt?.averageMoisturePct ?? null
    if (!fdtByLocation.has(t.source.locationName) && (dd != null || wd != null)) {
      fdtByLocation.set(t.source.locationName, { ref: t.source.testReference, dryDensityMgM3: dd, wetDensityMgM3: wd, moisturePct: mc })
    }
  }

  // 2. Soil Properties & Phase Relations
  const phaseProperties: SoilPhasePropertiesRow[] = []
  for (const b of bySample.values()) {
    if (!b.moisture && !b.gs && !b.ucs) continue
    let moisturePct = b.moisture?.res.averageMoisturePct ?? null
    let moistureSourceRef = b.moisture?.ref ?? null
    if (moisturePct == null && b.ucs?.raw?.moistureContentPct != null) {
      moisturePct = b.ucs.raw.moistureContentPct
      moistureSourceRef = `${b.ucs.ref} (UCS specimen)`
    }

    let bulkDensityMgM3: number | null = null
    let dryDensityMgM3: number | null = null
    let densitySourceRef: string | null = null
    let densityBasis: string | null = null

    if (b.ucs?.raw?.bulkDensityMgM3 != null) {
      bulkDensityMgM3 = b.ucs.raw.bulkDensityMgM3
      densitySourceRef = b.ucs.ref
      densityBasis = 'UCS intact specimen bulk density'
    } else if (b.locationName && fdtByLocation.has(b.locationName)) {
      const fdtMatch = fdtByLocation.get(b.locationName)!
      bulkDensityMgM3 = fdtMatch.wetDensityMgM3
      dryDensityMgM3 = fdtMatch.dryDensityMgM3
      densitySourceRef = fdtMatch.ref
      densityBasis = `Location-matched in-situ FDT density (${b.locationName})`
    }

    const gs = b.gs?.res.averageGs ?? null
    const rel = computeSoilPhaseRelations({
      moisturePct,
      bulkDensityMgM3,
      dryDensityMgM3,
      specificGravityGs: gs
    })

    phaseProperties.push({
      sampleId: b.sampleId,
      sampleReference: b.sampleReference,
      locationName: b.locationName,
      boreholeReference: b.boreholeReference,
      depthFromM: b.depthFromM,
      depthToM: b.depthToM,
      naturalMoisturePct: moisturePct,
      moistureSourceRef,
      bulkDensityMgM3: rel.bulkDensityMgM3,
      densitySourceRef,
      densityBasis,
      dryDensityMgM3: rel.dryDensityMgM3,
      specificGravityGs: gs,
      gsSourceRef: b.gs?.ref ?? null,
      voidRatio: rel.voidRatio,
      porosityPct: rel.porosityPct,
      degreeOfSaturationPct: rel.degreeOfSaturationPct,
      status: rel.status,
      missingInputs: rel.missingInputs,
      warnings: rel.warnings,
      formulaReference: 'ρd = ρb / (1 + w); e = (Gs·ρw / ρd) - 1; n = e / (1 + e); Sr = (w·Gs) / e'
    })
  }
  phaseProperties.sort((a, b) => a.sampleReference.localeCompare(b.sampleReference))

  // 3. Soil Compaction (Proctor + FDT Comparison)
  const proctorSummaries: ProctorAnalysisItem[] = []
  const proctorByLocation = new Map<string, { ref: string; mddMgM3: number; omcPct: number | null }>()

  for (const t of ctx.tests) {
    if (t.source.testCategory !== 'LAB' || t.source.testTypeCode !== 'PROCTOR' || !t.results) continue
    const res = t.results as unknown as ProctorResult
    const mddMgM3 = res.mddMgM3 ?? (res.mddKgM3 != null ? roundNum(res.mddKgM3 / 1000, 3) : null)
    const mddKgM3 = res.mddKgM3 ?? (res.mddMgM3 != null ? roundNum(res.mddMgM3 * 1000, 1) : null)

    if (mddMgM3 != null && t.source.locationName && !proctorByLocation.has(t.source.locationName)) {
      proctorByLocation.set(t.source.locationName, { ref: t.source.testReference, mddMgM3, omcPct: res.omcPct ?? null })
    }

    proctorSummaries.push({
      testId: t.source.testId,
      testReference: t.source.testReference,
      sampleReference: t.source.sampleReference,
      locationName: t.source.locationName,
      status: t.source.testStatus,
      effort: res.compactionEffort,
      mddMgM3,
      mddKgM3,
      omcPct: res.omcPct ?? null,
      methodUsed: res.methodUsed ?? null,
      standardCode: `${t.source.standardCode}:${t.source.editionYear}`,
      points: (res.points ?? []).map((p) => ({
        moisturePct: p.moisturePct,
        dryDensityMgM3: p.dryDensityMgM3,
        zavDryDensityMgM3: p.zavDryDensityMgM3
      })),
      fittedCurve: res.fittedCurve ?? []
    })
  }

  const fdtCompactionSpecs = ctx.limits.filter(
    (l) => l.testTypeCode === 'FDT' && (l.parameterKey === 'compactionPct' || l.parameterKey === 'statistics.meanCompactionPct')
  )
  const fdtPrimarySpec = fdtCompactionSpecs.find((l) => l.minValue != null) ?? null

  const fdtComparisons: FdtCompactionComparisonRow[] = []
  for (const t of ctx.tests) {
    if (t.source.testCategory !== 'FIELD' || t.source.testTypeCode !== 'FDT' || !t.results) continue
    const res = t.results as unknown as FdtResult
    const raw = t.rawInput as unknown as FdtRawInput | null
    const locName = t.source.locationName || 'Unassigned'
    const proctorMatch = proctorByLocation.get(locName) ?? null

    const evalRow = (
      pointId: string,
      wetD: number | null,
      dryD: number | null,
      mc: number | null,
      enteredMdd: number | null,
      enteredOmc: number | null,
      enteredCompPct: number | null
    ) => {
      const refMdd = enteredMdd ?? proctorMatch?.mddMgM3 ?? null
      const refMddSource: FdtCompactionComparisonRow['referenceMddSource'] =
        enteredMdd != null ? 'FDT_ENTERED' : proctorMatch ? 'PROCTOR_LOCATION_MATCH' : 'MISSING'
      const refProctorRef = enteredMdd == null && proctorMatch ? proctorMatch.ref : res.labRefNo || null
      const refOmc = enteredOmc ?? proctorMatch?.omcPct ?? null
      const moistDev = mc != null && refOmc != null ? roundNum(mc - refOmc, 2) : null
      const compactionPct =
        enteredCompPct ?? (dryD != null && refMdd != null && refMdd > 0 ? roundNum((dryD / refMdd) * 100, 1) : null)

      const minLimit = fdtPrimarySpec?.minValue ?? res.minCompactionSpecPct ?? raw?.minCompactionSpecPct ?? null
      const maxLimit = fdtPrimarySpec?.maxValue ?? null
      const specSource = fdtPrimarySpec
        ? `${fdtPrimarySpec.name}${fdtPrimarySpec.standardReference ? ` (${fdtPrimarySpec.standardReference})` : ''}`
        : minLimit != null
          ? 'FDT test sheet minimum compaction limit'
          : 'Not configured'

      let complianceStatus: ComplianceStatus = 'NOT_CONFIGURED'
      if (compactionPct == null) complianceStatus = 'INSUFFICIENT_DATA'
      else if (minLimit != null || maxLimit != null) {
        const evalRes = evaluateSpecLimit({ minValue: minLimit, maxValue: maxLimit }, compactionPct)
        complianceStatus = evalRes === 'PASS' ? 'PASS' : evalRes === 'FAIL' ? 'FAIL' : 'INSUFFICIENT_DATA'
      }

      fdtComparisons.push({
        testId: t.source.testId,
        testReference: t.source.testReference,
        pointId,
        locationName: locName,
        structureLayer: res.structureLayer || raw?.structureLayer || '—',
        status: t.source.testStatus,
        wetDensityMgM3: wetD,
        dryDensityMgM3: dryD,
        moistureContentPct: mc,
        referenceMddMgM3: refMdd,
        referenceMddSource: refMddSource,
        referenceProctorRef: refProctorRef,
        referenceOmcPct: refOmc,
        moistureDeviationFromOmcPct: moistDev,
        compactionPct,
        specMinCompactionPct: minLimit,
        specSource,
        complianceStatus
      })
    }

    if (res.points && res.points.length > 0) {
      for (const pt of res.points) {
        evalRow(
          pt.pointId,
          pt.wetDensityMgM3,
          pt.dryDensityMgM3,
          pt.averageMoisturePct,
          pt.mddMgM3,
          pt.omcPct,
          pt.compactionPct
        )
      }
    } else {
      evalRow(
        'Main Point',
        res.wetDensityMgM3,
        res.dryDensityMgM3,
        res.moistureContentPct,
        res.mddMgM3,
        null,
        res.compactionPct
      )
    }
  }

  // 4. Subgrade Analysis (CBR)
  const cbrLimits = ctx.limits.filter((l) => l.testTypeCode === 'CBR' && l.parameterKey === 'reportedCbrPct')
  const primaryCbrLimit = cbrLimits[0] ?? null
  const cbrSubgrade: CbrSubgradeRow[] = []

  for (const t of ctx.tests) {
    if (t.source.testCategory !== 'LAB' || t.source.testTypeCode !== 'CBR' || !t.results) continue
    const res = t.results as unknown as CbrResult
    const raw = (t.rawInput ?? {}) as Record<string, unknown>
    const soaked = raw['soaked'] === true
    const soakingHours = typeof raw['soakingHours'] === 'number' ? raw['soakingHours'] : null
    const rawSwell = typeof raw['swellPct'] === 'number' ? raw['swellPct'] : null
    const specimenSwells = (res.specimens ?? [])
      .map((s) => s.swellPct)
      .filter((v) => Number.isFinite(v))
    const maxSwellPct =
      specimenSwells.length > 0 ? roundNum(Math.max(...specimenSwells), 2) : rawSwell

    const orn = classifySubgradeOrn31(res.reportedCbrPct, soaked)
    let specComplianceStatus: ComplianceStatus = 'NOT_CONFIGURED'
    let specLimitText = 'Not configured'
    if (primaryCbrLimit) {
      const lim = { minValue: primaryCbrLimit.minValue, maxValue: primaryCbrLimit.maxValue }
      specLimitText = `${lim.minValue ?? '−∞'} to ${lim.maxValue ?? '+∞'}% (${primaryCbrLimit.name})`
      const ev = evaluateSpecLimit(lim, res.reportedCbrPct)
      specComplianceStatus = ev === 'PASS' ? 'PASS' : ev === 'FAIL' ? 'FAIL' : 'INSUFFICIENT_DATA'
    } else if (res.reportedCbrPct == null) {
      specComplianceStatus = 'INSUFFICIENT_DATA'
    }

    cbrSubgrade.push({
      testId: t.source.testId,
      testReference: t.source.testReference,
      sampleReference: t.source.sampleReference,
      locationName: t.source.locationName,
      status: t.source.testStatus,
      mode: res.mode === 'THREE_POINT' ? 'THREE_POINT' : 'SINGLE',
      soaked,
      soakingHours,
      cbr25Pct: res.cbr25Pct,
      cbr50Pct: res.cbr50Pct,
      reportedCbrPct: res.reportedCbrPct,
      governingPenetrationMm: res.governingPenetrationMm,
      maxSwellPct,
      targets: (res.threePointSummary?.targets ?? []).map((tg) => ({
        pctMdd: tg.pctMdd,
        cbrPct: tg.cbrPct,
        extrapolated: tg.extrapolated
      })),
      informationalSubgradeClass: orn.classCode,
      informationalSubgradeNote: orn.note,
      specComplianceStatus,
      specLimitText
    })
  }

  // 5. Dynamic Cone Penetrometer (DCP) Profiles & Layer Detection — Strictly Separate from Bearing Capacity
  const dcpSubgradeProfiles: DcpSubgradeProfileItem[] = []
  const dcpComparison: DcpPointComparisonRow[] = []
  const dcpBearingAssessments: FoundationGroundInvestigationSummary['dcpBearingAssessments'] = []

  for (const t of ctx.tests) {
    if (t.source.testCategory !== 'FIELD' || t.source.testTypeCode !== 'DCP' || !t.results) continue
    const res = t.results as unknown as DcpResult
    const raw = (t.rawInput ?? {}) as unknown as Partial<DcpRawInput>
    const pts: (DcpPointResult | DcpResult)[] = res.points && res.points.length > 0 ? res.points : [res]
    const locName = t.source.locationName || 'Unassigned'

    for (const pt of pts) {
      const pointLabel = 'testPoint' in pt && pt.testPoint ? pt.testPoint : raw.testPoint?.trim() || 'Main point'
      const corr: DcpCbrCorrelation =
        ('cbrCorrelation' in pt && pt.cbrCorrelation) || res.cbrCorrelation || raw.cbrCorrelation || 'HEARTLAND_TRL'
      const correlationFormula =
        corr === 'HEARTLAND_TRL'
          ? 'TRL ORN 8: log10(CBR) = 2.48 - 1.057 * log10(DPI)'
          : 'ASTM D6951 / USACE: CBR = min(100, 10^(2.465 - 1.12 * log10(DPI)))'

      const intervals = (pt.intervals ?? []).map((iv) => ({
        depthMidMm: iv.depthMidMm,
        fromDepthMm: iv.fromDepthMm,
        toDepthMm: iv.toDepthMm,
        dpiMmPerBlow: iv.dpiMmPerBlow,
        correlatedCbrPct: iv.empiricalCbrEstimatePct ?? deriveCbrPct(iv.dpiMmPerBlow, corr)
      }))

      const layers = detectDcpLayers(intervals, corr)

      dcpSubgradeProfiles.push({
        testId: t.source.testId,
        testReference: t.source.testReference,
        pointId: 'pointId' in pt ? pt.pointId : null,
        testPoint: pointLabel,
        locationName: locName,
        boreholeReference: t.source.boreholeReference,
        testDate: t.source.testDate,
        status: t.source.testStatus,
        soilProfileNotes: ('soilProfileNotes' in pt ? pt.soilProfileNotes : raw.soilProfileNotes) || '',
        totalBlows: pt.totalBlows,
        finalDepthMm: pt.finalDepthMm,
        averageDpiMmPerBlow: pt.averageDpiMmPerBlow,
        cbrCorrelation: corr,
        correlationFormula,
        layers,
        intervals,
        assumptions: [
          `Empirical CBR derived via explicitly selected correlation (${correlationFormula}).`,
          'Soil layers segmented deterministically when zone thickness >= 100 mm and DPI shifts >= 1.6x.',
          'DCP-derived CBR and allowable bearing capacity are kept strictly separate assessments.'
        ]
      })

      const dpis = intervals.map((i) => i.dpiMmPerBlow).filter((v) => Number.isFinite(v))
      const cbrs = intervals
        .map((i) => i.correlatedCbrPct)
        .filter((v): v is number => v != null && Number.isFinite(v))
      let weakestZoneDepthMm: string | null = null
      if (intervals.length > 0) {
        const weakest = intervals.reduce((w, cur) => (cur.dpiMmPerBlow > w.dpiMmPerBlow ? cur : w), intervals[0])
        weakestZoneDepthMm = `${roundNum(weakest.fromDepthMm, 0)}–${roundNum(weakest.toDepthMm, 0)} mm (DPI ${roundNum(weakest.dpiMmPerBlow, 1)})`
      }

      dcpComparison.push({
        testId: t.source.testId,
        testReference: t.source.testReference,
        testPoint: pointLabel,
        locationName: locName,
        finalDepthMm: pt.finalDepthMm,
        totalBlows: pt.totalBlows,
        averageDpiMmPerBlow: pt.averageDpiMmPerBlow,
        minDpiMmPerBlow: dpis.length > 0 ? roundNum(Math.min(...dpis), 2) : null,
        maxDpiMmPerBlow: dpis.length > 0 ? roundNum(Math.max(...dpis), 2) : null,
        weakestZoneDepthMm,
        minCorrelatedCbrPct: cbrs.length > 0 ? roundNum(Math.min(...cbrs), 1) : null,
        maxCorrelatedCbrPct: cbrs.length > 0 ? roundNum(Math.max(...cbrs), 1) : null,
        layerCount: layers.length
      })

      const bcRows = 'bearingCapacity' in pt && pt.bearingCapacity ? pt.bearingCapacity : res.bearingCapacity ?? []
      const bcSum = 'bearingSummary' in pt && pt.bearingSummary ? pt.bearingSummary : res.bearingSummary
      if (bcRows.length > 0) {
        dcpBearingAssessments.push({
          testId: t.source.testId,
          testReference: t.source.testReference,
          testPoint: pointLabel,
          locationName: locName,
          status: t.source.testStatus,
          factorOfSafety: bcSum?.factorOfSafety ?? 3,
          intervalM: bcSum?.intervalM ?? 0.3,
          minAllowableKpa: bcSum?.minAllowableKpa ?? null,
          maxAllowableKpa: bcSum?.maxAllowableKpa ?? null,
          rows: bcRows,
          separationDisclaimer:
            'Preliminary DCP bearing capacity correlation is reported separately from subgrade CBR and must not be substituted directly for foundation design without borehole/SPT verification.'
        })
      }
    }
  }

  // 6. Foundation & Ground Investigation Summaries (Boreholes, Groundwater, SPT, UCS, Separate DCP Bearing)
  const groundwaterObservations: FoundationGroundInvestigationSummary['groundwaterObservations'] = []
  const boreholes = ctx.boreholes.map((bh) => {
    const bhSamples = ctx.samples
      .filter((s) => s.boreholeId === bh.id)
      .sort((a, b) => (a.depthFromM ?? 0) - (b.depthFromM ?? 0))
    if (bh.groundwaterDepthM != null) {
      groundwaterObservations.push({
        sourceType: 'BOREHOLE',
        reference: bh.reference,
        locationName: bh.locationName,
        groundwaterDepthM: bh.groundwaterDepthM,
        note: `Recorded in borehole log (${bh.drillingMethod || 'method unspecified'}, total depth ${bh.depthM} m).`
      })
    }
    return {
      boreholeId: bh.id,
      reference: bh.reference,
      locationName: bh.locationName,
      depthM: bh.depthM,
      drillingMethod: bh.drillingMethod,
      groundLevelM: bh.groundLevelM,
      groundwaterDepthM: bh.groundwaterDepthM,
      notes: bh.notes,
      sampleLayers: bhSamples.map((s) => ({
        sampleReference: s.reference,
        depthFromM: s.depthFromM,
        depthToM: s.depthToM,
        description: s.description,
        uscsSymbol: uscsBySampleRef.get(s.reference) ?? null
      }))
    }
  })

  const sptAssessments: FoundationGroundInvestigationSummary['sptAssessments'] = []
  for (const t of ctx.tests) {
    if (t.source.testCategory !== 'FIELD' || t.source.testTypeCode !== 'SPT' || !t.results) continue
    const res = t.results as unknown as SptResult
    const raw = (t.rawInput ?? {}) as Record<string, unknown>
    if (typeof raw['groundwaterDepthM'] === 'number' && Number.isFinite(raw['groundwaterDepthM'])) {
      groundwaterObservations.push({
        sourceType: 'SPT',
        reference: t.source.testReference,
        locationName: t.source.locationName || 'Unassigned',
        groundwaterDepthM: raw['groundwaterDepthM'] as number,
        note: `Observed during SPT testing (${t.source.boreholeReference || 'point log'}).`
      })
    }

    const excelRows = res.excelRows ?? []
    const rows =
      excelRows.length > 0
        ? excelRows.map((r) => {
            const vals = [1, 2, 3, 4, 5, 6, 7]
              .map((w) => r.qall?.[w])
              .filter((v): v is number => v != null && Number.isFinite(v))
            return {
              bhNo: r.bhNo,
              depthFromM: r.depthFromM,
              depthToM: r.depthToM,
              measuredN: r.measuredN,
              isRefusal: r.isRefusal,
              n60: res.n60,
              n55: r.n55,
              soilConsistency: r.soilConsistency,
              qallB1Kpa: r.qall?.[1] ?? null,
              qallB2Kpa: r.qall?.[2] ?? null,
              qallB3Kpa: r.qall?.[3] ?? null,
              qallMinKpa: vals.length > 0 ? roundNum(Math.min(...vals), 1) : null,
              qallMaxKpa: vals.length > 0 ? roundNum(Math.max(...vals), 1) : null
            }
          })
        : [
            {
              bhNo: t.source.boreholeReference || 'BH-01',
              depthFromM: res.depthFromM,
              depthToM: res.depthToM,
              measuredN: res.measuredN ?? 0,
              isRefusal: res.refusal,
              n60: res.n60,
              n55: null,
              soilConsistency: res.refusal ? 'Refusal' : 'See SPT sheet',
              qallB1Kpa: null,
              qallB2Kpa: null,
              qallB3Kpa: null,
              qallMinKpa: res.minQallKpa ?? null,
              qallMaxKpa: res.maxQallKpa ?? null
            }
          ]

    sptAssessments.push({
      testId: t.source.testId,
      testReference: t.source.testReference,
      locationName: t.source.locationName || 'Unassigned',
      boreholeReference: t.source.boreholeReference,
      status: t.source.testStatus,
      rows,
      settlementBasisNote:
        'Bowles (1996) / Meyerhof SPT allowable bearing capacity (Qall) is based on a 25 mm tolerable settlement criterion across foundation widths B = 1–7 m.'
    })
  }

  const ucsAssessments: FoundationGroundInvestigationSummary['ucsAssessments'] = []
  for (const t of ctx.tests) {
    if (t.source.testCategory !== 'LAB' || t.source.testTypeCode !== 'UCS' || !t.results) continue
    const res = t.results as unknown as UcsResult
    ucsAssessments.push({
      testId: t.source.testId,
      testReference: t.source.testReference,
      sampleReference: t.source.sampleReference,
      locationName: t.source.locationName,
      status: t.source.testStatus,
      peakStrengthKpa: res.peakStrengthKpa,
      undrainedShearStrengthKpa: res.undrainedShearStrengthKpa,
      strainAtFailurePct: res.strainAtFailurePct,
      hToDRatio: res.hToDRatio,
      consistencyLabel: classifyCohesiveConsistencyFromUcs(res.peakStrengthKpa)
    })
  }

  const engineeringNotes: string[] = []
  if (groundwaterObservations.length === 0) {
    engineeringNotes.push('No groundwater depth observations have been recorded in borehole logs or SPT sheets.')
  } else {
    const shallowest = Math.min(
      ...groundwaterObservations
        .map((g) => g.groundwaterDepthM)
        .filter((d): d is number => d != null && Number.isFinite(d))
    )
    if (Number.isFinite(shallowest)) {
      engineeringNotes.push(
        `Shallowest observed groundwater table at ${roundNum(shallowest, 2)} m below ground level; verify dewatering and effective-stress bearing adjustments where footings approach water table.`
      )
    }
  }
  if (sptAssessments.length === 0 && dcpBearingAssessments.length > 0) {
    engineeringNotes.push(
      'Shallow DCP bearing estimates are present without deep SPT borehole logs; verify deeper compressible strata before structural foundation design.'
    )
  }

  return {
    engineVersion: SOIL_ANALYSIS_ENGINE_VERSION,
    classifications,
    phaseProperties,
    proctorSummaries,
    fdtComparisons,
    cbrSubgrade,
    dcpSubgradeProfiles,
    dcpComparison,
    foundation: {
      boreholes,
      groundwaterObservations,
      sptAssessments,
      ucsAssessments,
      dcpBearingAssessments,
      engineeringNotes
    },
    separationNotice:
      'Engineering Separation Rule: DCP-derived CBR (subgrade assessment) and allowable bearing capacity (DCP/SPT foundation assessment) are independent empirical interpretations and are never treated as interchangeable.'
  }
}
