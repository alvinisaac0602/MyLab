import { deriveCbrPct } from '@shared/dcpMath'
import type {
  AcvAivResult,
  AggregateSieveResult,
  AggregateTfvResult,
  LaAbrasionResult,
  ShapeIndexResult
} from '@shared/aggregates'
import type { DcpCbrCorrelation, DcpPointResult, DcpRawInput, DcpResult, FdtRawInput, FdtResult } from '@shared/field'
import type { AtterbergResult, CbrResult, ProctorResult, SieveResult } from '@shared/lab'
import type {
  ComplianceStatus,
  GradingEnvelopeEvaluation,
  ModuleReadinessDescriptor,
  OtherMaterialsReadinessData,
  RoadAlignmentPointRow,
  RoadLayerSampleRow,
  RoadMaterialsAnalysisData
} from '@shared/engineeringAnalysis'
import type { LoadedProjectTest, MaterialAnalyzerContext } from './types'
import { classifyAashto } from './aashto'
import { evaluateSpecLimit, extractParameterValue } from './specs'
import { classifyUscs } from './uscs'

export const ROAD_MATERIALS_ENGINE_VERSION = '1.0.0'

function roundRoad(v: number, decimals = 2): number {
  const f = 10 ** decimals
  return Math.round((v + Number.EPSILON) * f) / f
}

function findSoilPassing(rows: SieveResult['rows'] | undefined, targetMm: number, tol: number): number | null {
  if (!rows || rows.length === 0) return null
  const hit = rows.find((r) => Math.abs(r.sieveSizeMm - targetMm) <= tol)
  return hit && Number.isFinite(hit.pctPassing) ? hit.pctPassing : null
}

export function buildRoadMaterialsAnalysis(
  ctx: MaterialAnalyzerContext,
  envelopeEvaluations: GradingEnvelopeEvaluation[]
): RoadMaterialsAnalysisData {
  const sampleInfoById = new Map(ctx.samples.map((s) => [s.id, s]))
  const roadLabTypes = new Set([
    'SIEVE_ANALYSIS',
    'ATTERBERG_LIMITS',
    'PROCTOR',
    'CBR',
    'CA_SIEVE_ANALYSIS',
    'CA_ACV',
    'CA_AIV',
    'CA_TFV',
    'CA_LA_ABRASION',
    'CA_FLAKINESS'
  ])

  interface SampleRoadBundle {
    sampleId: number
    sampleReference: string
    locationName: string | null
    depthRange: string
    materialDescription: string
    tests: LoadedProjectTest[]
  }

  const bySample = new Map<number, SampleRoadBundle>()
  for (const t of ctx.tests) {
    if (t.source.testCategory !== 'LAB' || !roadLabTypes.has(t.source.testTypeCode) || !t.source.hasCurrentResult || !t.results) {
      continue
    }
    const sid = t.source.sampleId ?? -t.source.testId
    let b = bySample.get(sid)
    if (!b) {
      const sInfo = t.source.sampleId != null ? sampleInfoById.get(t.source.sampleId) : undefined
      const dFrom = t.source.depthFromM ?? sInfo?.depthFromM ?? null
      const dTo = t.source.depthToM ?? sInfo?.depthToM ?? null
      b = {
        sampleId: sid,
        sampleReference: t.source.sampleReference || t.source.testReference,
        locationName: t.source.locationName ?? sInfo?.locationName ?? null,
        depthRange: dFrom != null ? `${dFrom}–${dTo ?? dFrom} m` : '—',
        materialDescription: sInfo?.description || '',
        tests: []
      }
      bySample.set(sid, b)
    }
    b.tests.push(t)
  }

  const envByTestId = new Map(envelopeEvaluations.map((e) => [e.source.testId, e]))
  const samples: RoadLayerSampleRow[] = []

  for (const b of bySample.values()) {
    const getTest = (code: string) => b.tests.find((x) => x.source.testTypeCode === code)
    const soilSieve = getTest('SIEVE_ANALYSIS')?.results as unknown as SieveResult | undefined
    const atter = getTest('ATTERBERG_LIMITS')?.results as unknown as AtterbergResult | undefined
    const proctor = getTest('PROCTOR')?.results as unknown as ProctorResult | undefined
    const cbrT = getTest('CBR')
    const cbr = cbrT?.results as unknown as CbrResult | undefined
    const cbrRaw = (cbrT?.rawInput ?? {}) as Record<string, unknown>

    const caSieve = getTest('CA_SIEVE_ANALYSIS')?.results as unknown as AggregateSieveResult | undefined
    const acv = getTest('CA_ACV')?.results as unknown as AcvAivResult | undefined
    const aiv = getTest('CA_AIV')?.results as unknown as AcvAivResult | undefined
    const tfv = getTest('CA_TFV')?.results as unknown as AggregateTfvResult | undefined
    const la = getTest('CA_LA_ABRASION')?.results as unknown as LaAbrasionResult | undefined
    const fi = getTest('CA_FLAKINESS')?.results as unknown as ShapeIndexResult | undefined

    const hasSoilSide = !!(soilSieve || atter || proctor || cbr)
    const hasCaSide = !!(caSieve || acv || aiv || tfv || la || fi)
    const materialNature: RoadLayerSampleRow['materialNature'] =
      hasSoilSide && hasCaSide
        ? 'COMPOSITE'
        : hasCaSide
          ? 'CRUSHED_STONE_AGGREGATE'
          : 'NATURAL_GRAVEL_SOIL'

    // Classification (Soil / Gravel)
    let uscsSymbol: string | null = null
    let aashtoSymbol: string | null = null
    if (soilSieve || atter) {
      const p475 = findSoilPassing(soilSieve?.rows, 4.75, 0.05)
      const p2000 = findSoilPassing(soilSieve?.rows, 2.0, 0.05)
      const p0425 = findSoilPassing(soilSieve?.rows, 0.425, 0.015) ?? atter?.pctPassing425Um ?? null
      const p075 = findSoilPassing(soilSieve?.rows, 0.075, 0.005)
      uscsSymbol = classifyUscs({
        pctPassing475: p475,
        pctPassing075: p075,
        cu: soilSieve?.cu ?? null,
        cc: soilSieve?.cc ?? null,
        ll: atter?.liquidLimitPct ?? null,
        pi: atter?.plasticityIndexPct ?? null,
        nonPlastic: atter?.nonPlastic ?? null
      }).symbol
      aashtoSymbol = classifyAashto({
        pctPassing2000: p2000,
        pctPassing0425: p0425,
        pctPassing0075: p075,
        ll: atter?.liquidLimitPct ?? null,
        pi: atter?.plasticityIndexPct ?? null,
        nonPlastic: atter?.nonPlastic ?? null
      }).fullSymbol
    }

    const mddMgM3 =
      proctor?.mddMgM3 ?? (proctor?.mddKgM3 != null ? roundRoad(proctor.mddKgM3 / 1000, 3) : null)

    const cbrSoaked = cbrT ? cbrRaw['soaked'] === true : null
    const cbrTargets = cbr?.threePointSummary?.targets ?? []
    const cbr95MddPct = cbrTargets.find((tg) => tg.pctMdd === 95)?.cbrPct ?? null
    const cbr98MddPct = cbrTargets.find((tg) => tg.pctMdd === 98)?.cbrPct ?? null

    const specSwells = (cbr?.specimens ?? []).map((sp) => sp.swellPct).filter((v) => Number.isFinite(v))
    const rawSwell = typeof cbrRaw['swellPct'] === 'number' ? cbrRaw['swellPct'] : null
    const maxSwellPct = specSwells.length > 0 ? roundRoad(Math.max(...specSwells), 2) : rawSwell

    // Evaluate configured spec limits & envelopes
    let specPassCount = 0
    let specFailCount = 0
    for (const t of b.tests) {
      const matching = ctx.limits.filter((l) => l.testTypeCode === t.source.testTypeCode)
      for (const lim of matching) {
        const val = extractParameterValue(t.results, lim.parameterKey)
        if (typeof val === 'number') {
          const ev = evaluateSpecLimit({ minValue: lim.minValue, maxValue: lim.maxValue }, val)
          if (ev === 'PASS') specPassCount++
          else if (ev === 'FAIL') specFailCount++
        }
      }
      const envEval = envByTestId.get(t.source.testId)
      if (envEval) {
        if (envEval.overallStatus === 'PASS') specPassCount++
        else if (envEval.overallStatus === 'FAIL') specFailCount++
      }
    }

    const overallStatus: ComplianceStatus =
      specFailCount > 0 ? 'FAIL' : specPassCount > 0 ? 'PASS' : 'NOT_CONFIGURED'

    const observations: string[] = []
    if (maxSwellPct != null && maxSwellPct > 1.0) {
      observations.push(`Elevated CBR swell (${maxSwellPct}% > 1.0%); verify expansive clay potential.`)
    }
    if (cbrSoaked === false) {
      observations.push('CBR tested unsoaked; check whether pavement specification requires 4-day soaked CBR.')
    }
    if (tfv?.wetDryRatioPct != null && tfv.wetDryRatioPct < 75) {
      observations.push(`TFV Wet/Dry ratio ${tfv.wetDryRatioPct}% (< 75% durability threshold).`)
    }
    if (atter?.plasticityIndexPct != null && atter.plasticityIndexPct > 15) {
      observations.push(`PI = ${atter.plasticityIndexPct}% exceeds typical 15% natural gravel base guideline.`)
    }

    samples.push({
      sampleId: b.sampleId,
      sampleReference: b.sampleReference,
      locationName: b.locationName,
      depthRange: b.depthRange,
      materialDescription: b.materialDescription || caSieve?.sampleDescription || '—',
      materialNature,
      gradingModulus: soilSieve?.gradingModulus ?? null,
      finesPct: soilSieve?.finesPct ?? caSieve?.pctPassing75Um ?? null,
      liquidLimitPct: atter?.liquidLimitPct ?? null,
      plasticityIndexPct: atter?.plasticityIndexPct ?? null,
      linearShrinkagePct: atter?.linearShrinkagePct ?? null,
      plasticModulus: atter?.plasticModulus ?? null,
      shrinkageProduct: atter?.shrinkageProduct ?? null,
      uscsSymbol,
      aashtoSymbol,
      mddMgM3,
      omcPct: proctor?.omcPct ?? null,
      cbrSoaked,
      cbrReportedPct: cbr?.reportedCbrPct ?? null,
      cbr95MddPct,
      cbr98MddPct,
      maxSwellPct,
      acvPct: acv?.averagePct ?? null,
      aivPct: aiv?.averagePct ?? null,
      tfvDryKn: tfv?.dry?.tfvKn ?? null,
      tfvSoakedKn: tfv?.soaked?.tfvKn ?? null,
      tfvWetDryRatioPct: tfv?.wetDryRatioPct ?? null,
      laAbrasionLossPct: la?.abrasionLossPct ?? null,
      flakinessIndexPct: fi?.indexPct ?? null,
      testRefs: b.tests.map((t) => ({
        testId: t.source.testId,
        testReference: t.source.testReference,
        testTypeCode: t.source.testTypeCode
      })),
      specPassCount,
      specFailCount,
      overallStatus,
      observations
    })
  }
  samples.sort((a, b) => a.sampleReference.localeCompare(b.sampleReference))

  // Location-based Alignment Field Verification (FDT + DCP)
  const fdtSpecMin =
    ctx.limits.find(
      (l) => l.testTypeCode === 'FDT' && (l.parameterKey === 'compactionPct' || l.parameterKey === 'statistics.meanCompactionPct') && l.minValue != null
    )?.minValue ?? null

  interface AlignAccum {
    locationName: string
    fdtCompactions: number[]
    fdtFailCount: number
    dcpDpis: number[]
    dcpMinCbrs: number[]
    dcpPointCount: number
  }
  const alignMap = new Map<string, AlignAccum>()
  const ensureAlign = (locName: string): AlignAccum => {
    let a = alignMap.get(locName)
    if (!a) {
      a = { locationName: locName, fdtCompactions: [], fdtFailCount: 0, dcpDpis: [], dcpMinCbrs: [], dcpPointCount: 0 }
      alignMap.set(locName, a)
    }
    return a
  }

  for (const t of ctx.tests) {
    if (t.source.testCategory !== 'FIELD' || !t.source.hasCurrentResult || !t.results) continue
    const locName = t.source.locationName || 'Unassigned'
    if (t.source.testTypeCode === 'FDT') {
      const a = ensureAlign(locName)
      const res = t.results as unknown as FdtResult
      const raw = (t.rawInput ?? {}) as unknown as Partial<FdtRawInput>
      const minLim = fdtSpecMin ?? res.minCompactionSpecPct ?? raw.minCompactionSpecPct ?? null
      const comps =
        res.points && res.points.length > 0
          ? res.points.map((p) => p.compactionPct).filter((v): v is number => v != null && Number.isFinite(v))
          : res.compactionPct != null
            ? [res.compactionPct]
            : []
      for (const c of comps) {
        a.fdtCompactions.push(c)
        if (minLim != null && c < minLim) a.fdtFailCount++
      }
    } else if (t.source.testTypeCode === 'DCP') {
      const a = ensureAlign(locName)
      const res = t.results as unknown as DcpResult
      const raw = (t.rawInput ?? {}) as unknown as Partial<DcpRawInput>
      const pts: (DcpPointResult | DcpResult)[] = res.points && res.points.length > 0 ? res.points : [res]
      for (const pt of pts) {
        a.dcpPointCount++
        if (pt.averageDpiMmPerBlow != null && Number.isFinite(pt.averageDpiMmPerBlow)) {
          a.dcpDpis.push(pt.averageDpiMmPerBlow)
        }
        const corr: DcpCbrCorrelation =
          ('cbrCorrelation' in pt && pt.cbrCorrelation) || res.cbrCorrelation || raw.cbrCorrelation || 'HEARTLAND_TRL'
        const ivCbrs = (pt.intervals ?? [])
          .map((iv) => iv.empiricalCbrEstimatePct ?? deriveCbrPct(iv.dpiMmPerBlow, corr))
          .filter((v): v is number => v != null && Number.isFinite(v))
        if (ivCbrs.length > 0) a.dcpMinCbrs.push(Math.min(...ivCbrs))
      }
    }
  }

  const alignmentPoints: RoadAlignmentPointRow[] = [...alignMap.values()]
    .map((a) => ({
      locationName: a.locationName,
      fdtPointCount: a.fdtCompactions.length,
      meanCompactionPct:
        a.fdtCompactions.length > 0
          ? roundRoad(a.fdtCompactions.reduce((x, y) => x + y, 0) / a.fdtCompactions.length, 1)
          : null,
      minCompactionPct: a.fdtCompactions.length > 0 ? roundRoad(Math.min(...a.fdtCompactions), 1) : null,
      fdtFailCount: a.fdtFailCount,
      dcpPointCount: a.dcpPointCount,
      avgDpiMmPerBlow:
        a.dcpDpis.length > 0 ? roundRoad(a.dcpDpis.reduce((x, y) => x + y, 0) / a.dcpDpis.length, 2) : null,
      minCorrelatedCbrPct: a.dcpMinCbrs.length > 0 ? roundRoad(Math.min(...a.dcpMinCbrs), 1) : null
    }))
    .sort((a, b) => a.locationName.localeCompare(b.locationName))

  const engineeringNotes: string[] = []
  const highSwellCount = samples.filter((s) => s.maxSwellPct != null && s.maxSwellPct > 1.0).length
  if (highSwellCount > 0) {
    engineeringNotes.push(`${highSwellCount} road/earthworks sample(s) recorded CBR swell > 1.0%.`)
  }
  const totalFdtFails = alignmentPoints.reduce((acc, a) => acc + a.fdtFailCount, 0)
  if (totalFdtFails > 0) {
    engineeringNotes.push(`${totalFdtFails} field density point(s) failed configured compaction limits along the alignment.`)
  }

  return {
    engineVersion: ROAD_MATERIALS_ENGINE_VERSION,
    samples,
    alignmentPoints,
    engineeringNotes,
    disclaimer:
      'Road Base, Sub-base & Earthworks analysis synthesizes stored Soil, Aggregate, FDT, and DCP records without substituting for formal pavement structural thickness design.'
  }
}

export function buildBituminousReadinessDescriptor(): ModuleReadinessDescriptor {
  return {
    moduleTitle: 'Module F — Bituminous & Asphalt Materials Analysis',
    status: 'AWAITING_TEST_MODULES',
    supportedParameters: [
      { parameter: 'Bitumen Penetration (25 °C)', typicalUnits: '0.1 mm (dmm)', referenceStandards: 'ASTM D5 / BS EN 1426', moduleStatus: 'NOT_YET_CONFIGURED' },
      { parameter: 'Softening Point (Ring & Ball)', typicalUnits: '°C', referenceStandards: 'ASTM D36 / BS EN 1427', moduleStatus: 'NOT_YET_CONFIGURED' },
      { parameter: 'Ductility of Bituminous Materials', typicalUnits: 'cm', referenceStandards: 'ASTM D113', moduleStatus: 'NOT_YET_CONFIGURED' },
      { parameter: 'Flash & Fire Point (Cleveland Open Cup)', typicalUnits: '°C', referenceStandards: 'ASTM D92', moduleStatus: 'NOT_YET_CONFIGURED' },
      { parameter: 'Specific Gravity of Semi-Solid Bituminous Materials', typicalUnits: '—', referenceStandards: 'ASTM D70', moduleStatus: 'NOT_YET_CONFIGURED' },
      { parameter: 'Asphalt Mix Aggregate Grading', typicalUnits: '% passing', referenceStandards: 'ASTM D5444 / EN 12697-2', moduleStatus: 'NOT_YET_CONFIGURED' },
      { parameter: 'Bitumen Content (Solvent Extraction / Ignition)', typicalUnits: '% by mass', referenceStandards: 'ASTM D2172 / D6307 / EN 12697-1', moduleStatus: 'NOT_YET_CONFIGURED' },
      { parameter: 'Marshall Stability', typicalUnits: 'kN', referenceStandards: 'ASTM D6927 / EN 12697-34', moduleStatus: 'NOT_YET_CONFIGURED' },
      { parameter: 'Marshall Flow', typicalUnits: 'mm', referenceStandards: 'ASTM D6927 / EN 12697-34', moduleStatus: 'NOT_YET_CONFIGURED' },
      { parameter: 'Compacted Asphalt Bulk Specific Gravity / Density', typicalUnits: 'Mg/m³', referenceStandards: 'ASTM D2726 / EN 12697-6', moduleStatus: 'NOT_YET_CONFIGURED' },
      { parameter: 'Air Voids (Va)', typicalUnits: '%', referenceStandards: 'ASTM D3203 / EN 12697-8', moduleStatus: 'NOT_YET_CONFIGURED' },
      { parameter: 'Voids in Mineral Aggregate (VMA)', typicalUnits: '%', referenceStandards: 'MS-2 / EN 12697-8', moduleStatus: 'NOT_YET_CONFIGURED' },
      { parameter: 'Voids Filled with Bitumen (VFB)', typicalUnits: '%', referenceStandards: 'MS-2 / EN 12697-8', moduleStatus: 'NOT_YET_CONFIGURED' }
    ],
    architectureNote:
      'Bituminous and asphalt laboratory test entry modules are not currently implemented in MyLab. No calculations or mix-design properties are generated without validated raw test records.'
  }
}

export function buildOtherMaterialsReadiness(ctx: MaterialAnalyzerContext): OtherMaterialsReadinessData {
  const specialSamples = ctx.samples
    .filter((s) => s.sampleType === 'CORE' || s.sampleType === 'WATER' || s.sampleType === 'OTHER')
    .map((s) => ({
      sampleId: s.id,
      sampleReference: s.reference,
      sampleType: s.sampleType,
      locationName: s.locationName,
      depthRange: s.depthFromM != null ? `${s.depthFromM}–${s.depthToM ?? s.depthFromM} m` : '—',
      description: s.description || '—'
    }))

  return {
    status: 'AWAITING_TEST_MODULES',
    categories: [
      {
        name: 'Road Base, Sub-base & Lateritic Materials',
        typicalTests: 'PSD, Atterberg (LL/PI/LS/PM/SP), Proctor, Soaked CBR & Swell, FDT, DCP, ACV/AIV/TFV/LA/FI',
        applicableStandards: 'BS 1377 / AASHTO T 180 / BS 812 / TRL ORN 31',
        status: 'COVERED_BY_ROAD_AND_SOIL_MODULES'
      },
      {
        name: 'Cement-Stabilised & Soil-Stabilised Materials',
        typicalTests: 'Stabilised UCS (7d), ITS, Wetting-Drying / Freezing-Thawing Durability, Stabiliser Demand',
        applicableStandards: 'ASTM D1633 / D559 / BS 1924',
        status: 'NO_LAB_MODULE_YET'
      },
      {
        name: 'Rock & Dimension Stone',
        typicalTests: 'Point Load Index (Is50), Uniaxial Compressive Strength, Rock Water Absorption',
        applicableStandards: 'ASTM D5731 / ASTM D7012 / ISRM',
        status: 'NO_LAB_MODULE_YET'
      },
      {
        name: 'Masonry Units & Concrete Blocks',
        typicalTests: 'Block Compressive Strength, Dimensions, Efflorescence & Water Absorption',
        applicableStandards: 'BS EN 771 / BS EN 772-1 / ASTM C140',
        status: 'NO_LAB_MODULE_YET'
      },
      {
        name: 'Reinforcing Steel',
        typicalTests: 'Tensile Yield/Ultimate Strength, % Elongation, Bend/Rebend, Linear Mass',
        applicableStandards: 'BS 4449 / ASTM A615',
        status: 'NO_LAB_MODULE_YET'
      },
      {
        name: 'Water Used in Construction / Concrete Mixing',
        typicalTests: 'pH, Chlorides, Sulfates, Total Dissolved Solids, Suspended Solids',
        applicableStandards: 'BS EN 1008 / ASTM C1602',
        status: 'NO_LAB_MODULE_YET'
      }
    ],
    tracedUnclassifiedSamples: specialSamples,
    architectureNote:
      'Road Base, Sub-base & Lateritic materials are actively analysed via existing Soil, Aggregate & Field modules. Other material families are cleanly registered for future lab-module expansion without fabricating test data or acceptance limits.'
  }
}
