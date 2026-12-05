import {
  LAB_TEST_SUBCATEGORIES,
  type AtterbergResult,
  type BulkDensityVoidsResult,
  type CbrResult,
  type LabTestDetail,
  type LabTestTypeCode,
  type MoistureResult,
  type ProctorResult,
  type SieveResult,
  type SpecificGravityResult,
  type UcsResult
} from '@shared/lab'
import type { SampleRecord } from '@shared/types'
import { classifyUscs } from '../engineering/analysis/uscs'

export const SOIL_SUMMARY_TEST_TYPES = [
  'SIEVE_ANALYSIS',
  'ATTERBERG_LIMITS',
  'MOISTURE_CONTENT',
  'PROCTOR',
  'CBR',
  'SPECIFIC_GRAVITY',
  'UCS'
] as const

export const SUMMARY_SIEVE_SIZES_MM = [
  75, 63, 50, 37.5, 28, 19, 9.5, 6.3, 4.75, 2, 1.18, 0.6, 0.425, 0.3, 0.15, 0.075
] as const

export type SoilSummaryTestType = Extract<LabTestTypeCode, (typeof SOIL_SUMMARY_TEST_TYPES)[number]>

export interface SoilSummaryComputedRow {
  locationLabel: string
  materialDescription: string
  sievePassingByMm: Record<number, number | null>
  gravelPct: number | null
  sandPct: number | null
  finesPct: number | null
  gradingModulus: number | null
  llPct: number | null
  plPct: number | null
  piPct: number | null
  lsPct: number | null
  pm: number | null
  sp: number | null
  nonPlastic: boolean | null
  bdKgM3: number | null
  bdUndisturbedKgM3: number | null
  nmcPct: number | null
  uscsSymbol: string | null
  uscsGroupName: string | null
  mddKgM3: number | null
  omcPct: number | null
  cbr98Pct: number | null
  cbr95Pct: number | null
  cbr93Pct: number | null
  reportedCbrPct: number | null
  swellPct: number | null
  particleDensityGs: number | null
  particleDensityKgM3: number | null
  ucsPeakKpa: number | null
}

export interface SoilSummarySample {
  sampleId: number
  sampleReference: string
  sampleDescription: string
  receivedAt: string | null
  sampledByName: string | null
  tests: Partial<Record<SoilSummaryTestType, LabTestDetail>>
  bulkDensityTest?: LabTestDetail
  computed: SoilSummaryComputedRow
}

export interface SoilSummaryData {
  samples: SoilSummarySample[]
  hasCompactionOrStrengthData: boolean
  uscsLegend: { symbol: string; groupName: string }[]
}

export interface BuildSoilSummaryOptions {
  approvedOnly?: boolean
}

function isSoilTestType(code: LabTestTypeCode): code is SoilSummaryTestType {
  return LAB_TEST_SUBCATEGORIES[code] === 'SOIL'
}

function isLaterTest(candidate: LabTestDetail, existing: LabTestDetail): boolean {
  const candidateDate = candidate.testDate ?? ''
  const existingDate = existing.testDate ?? ''
  if (candidateDate !== existingDate) return candidateDate > existingDate
  if (candidate.updatedAt !== existing.updatedAt) return candidate.updatedAt > existing.updatedAt
  return candidate.id > existing.id
}

function currentResult<T>(test: LabTestDetail | undefined): T | undefined {
  return test?.resultsHistory.find((r) => r.isCurrent)?.results as T | undefined
}

function findSievePassing(sieve: SieveResult | undefined, targetMm: number): number | null {
  if (!sieve?.rows?.length) return null
  const row = sieve.rows.find((r) => Math.abs(r.sieveSizeMm - targetMm) < 0.005)
  return row && Number.isFinite(row.pctPassing) ? row.pctPassing : null
}

function computeRowMetrics(
  sample: Omit<SoilSummarySample, 'computed'>,
  sampleRecord: SampleRecord | undefined
): SoilSummaryComputedRow {
  const sieve = currentResult<SieveResult>(sample.tests.SIEVE_ANALYSIS)
  const atterberg = currentResult<AtterbergResult>(sample.tests.ATTERBERG_LIMITS)
  const moisture = currentResult<MoistureResult>(sample.tests.MOISTURE_CONTENT)
  const proctor = currentResult<ProctorResult>(sample.tests.PROCTOR)
  const cbr = currentResult<CbrResult>(sample.tests.CBR)
  const sg = currentResult<SpecificGravityResult>(sample.tests.SPECIFIC_GRAVITY)
  const ucs = currentResult<UcsResult>(sample.tests.UCS)
  const bulk = currentResult<BulkDensityVoidsResult>(sample.bulkDensityTest)

  const sievePassingByMm: Record<number, number | null> = {}
  for (const mm of SUMMARY_SIEVE_SIZES_MM) {
    sievePassingByMm[mm] = findSievePassing(sieve, mm)
  }

  const p2 = sievePassingByMm[2]
  const p0425 = sievePassingByMm[0.425]
  const p0075 = sievePassingByMm[0.075]
  const p475 = sievePassingByMm[4.75]

  const gravelPct = sieve?.gravelPct ?? null
  const sandPct = sieve?.sandPct ?? null
  const finesPct = sieve?.finesPct ?? null
  const gradingModulus =
    sieve?.gradingModulus ??
    (p2 != null && p0425 != null && p0075 != null ? (300 - p2 - p0425 - p0075) / 100 : null)

  const llPct = atterberg && !atterberg.nonPlastic ? atterberg.liquidLimitPct ?? null : null
  const plPct = atterberg && !atterberg.nonPlastic ? atterberg.plasticLimitPct ?? null : null
  const piPct = atterberg && !atterberg.nonPlastic ? atterberg.plasticityIndexPct ?? null : null
  const lsPct = atterberg && !atterberg.nonPlastic ? atterberg.linearShrinkagePct ?? null : null
  const nonPlastic = atterberg ? atterberg.nonPlastic : null

  const passing425ForModulus = atterberg?.pctPassing425Um ?? p0425
  const pm =
    atterberg && !atterberg.nonPlastic
      ? atterberg.plasticModulus ?? (piPct != null && passing425ForModulus != null ? piPct * passing425ForModulus : null)
      : null
  const sp =
    atterberg && !atterberg.nonPlastic
      ? atterberg.shrinkageProduct ?? (lsPct != null && passing425ForModulus != null ? lsPct * passing425ForModulus : null)
      : null

  const bdKgM3 =
    bulk?.averageLooseKgM3 ?? (bulk?.compactionMethod === 'LOOSE' ? bulk.averageBulkDensityKgM3 : bulk?.averageBulkDensityKgM3 ?? null)
  const bdUndisturbedKgM3 =
    bulk?.averageRoddedGCm3 != null
      ? bulk.averageRoddedGCm3 * 1000
      : bulk?.compactionMethod === 'COMPACTED'
        ? bulk.averageBulkDensityKgM3
        : null

  const nmcPct = moisture?.averageMoisturePct ?? null

  const uscs = classifyUscs({
    pctPassing475: p475,
    pctPassing075: p0075,
    cu: sieve?.cu ?? null,
    cc: sieve?.cc ?? null,
    ll: llPct,
    pi: piPct,
    nonPlastic
  })

  const mddKgM3 =
    proctor?.mddKgM3 ??
    (proctor?.mddMgM3 != null ? proctor.mddMgM3 * 1000 : null) ??
    cbr?.threePointSummary?.mddKgM3 ??
    cbr?.mddKgM3 ??
    null
  const omcPct = proctor?.omcPct ?? cbr?.threePointSummary?.omcPct ?? cbr?.omcPct ?? null

  const targets = cbr?.threePointSummary?.targets ?? []
  const cbr98Pct = targets.find((t) => Math.round(t.pctMdd) === 98)?.cbrPct ?? null
  const cbr95Pct = targets.find((t) => Math.round(t.pctMdd) === 95)?.cbrPct ?? null
  const cbr93Pct = targets.find((t) => Math.round(t.pctMdd) === 93)?.cbrPct ?? null
  const reportedCbrPct = cbr?.reportedCbrPct ?? null

  const cbrRaw = sample.tests.CBR?.measurements[0]?.rawInput as { swellPct?: number | null } | undefined
  const specimenSwells = [
    ...(cbr?.threePointSummary?.points?.map((pt) => pt.swellPct) ?? []),
    ...(cbr?.specimens?.map((spRow) => spRow.swellPct) ?? []),
    ...(cbrRaw?.swellPct != null ? [cbrRaw.swellPct] : [])
  ].filter((v): v is number => v != null && Number.isFinite(v))
  const swellPct = specimenSwells.length > 0 ? Math.max(...specimenSwells) : null

  const particleDensityGs = sg?.averageGs ?? null
  const particleDensityKgM3 = particleDensityGs != null ? particleDensityGs * 1000 : null
  const ucsPeakKpa = ucs?.peakStrengthKpa ?? null

  const anyTest = Object.values(sample.tests).find(Boolean) ?? sample.bulkDensityTest
  const rawDescCandidate = [
    sample.tests.SIEVE_ANALYSIS,
    sample.tests.ATTERBERG_LIMITS,
    sample.tests.PROCTOR,
    sample.tests.CBR,
    sample.tests.MOISTURE_CONTENT
  ]
    .map((t) => {
      const raw = t?.measurements[0]?.rawInput as Record<string, unknown> | undefined
      return typeof raw?.sampleDescription === 'string'
        ? raw.sampleDescription
        : typeof raw?.materialDescription === 'string'
          ? raw.materialDescription
          : ''
    })
    .find((s) => s.trim().length > 0)

  const materialDescription =
    rawDescCandidate?.trim() ||
    sample.sampleDescription.trim() ||
    sampleRecord?.description?.trim() ||
    anyTest?.sampleDescription?.trim() ||
    '—'

  const locationLabel =
    sampleRecord?.boreholeReference?.trim() ||
    sampleRecord?.locationName?.trim() ||
    anyTest?.boreholeReference?.trim() ||
    anyTest?.locationName?.trim() ||
    sample.sampleReference

  return {
    locationLabel,
    materialDescription,
    sievePassingByMm,
    gravelPct,
    sandPct,
    finesPct,
    gradingModulus,
    llPct,
    plPct,
    piPct,
    lsPct,
    pm,
    sp,
    nonPlastic,
    bdKgM3,
    bdUndisturbedKgM3,
    nmcPct,
    uscsSymbol: uscs.symbol,
    uscsGroupName: uscs.symbol ? uscs.groupName : null,
    mddKgM3,
    omcPct,
    cbr98Pct,
    cbr95Pct,
    cbr93Pct,
    reportedCbrPct,
    swellPct,
    particleDensityGs,
    particleDensityKgM3,
    ucsPeakKpa
  }
}

export function buildSoilSummaryData(
  tests: LabTestDetail[],
  sampleRecords: SampleRecord[],
  options: BuildSoilSummaryOptions = {}
): SoilSummaryData {
  const approvedOnly = options.approvedOnly ?? true
  const latestBySampleAndType = new Map<string, LabTestDetail>()
  const latestBulkBySample = new Map<number, LabTestDetail>()

  for (const test of tests) {
    const hasCurrent = test.resultsHistory.some((result) => result.isCurrent)
    const statusOk = !approvedOnly || test.status === 'APPROVED' || test.status === 'RELEASED'
    if (!hasCurrent || !statusOk) continue

    if (isSoilTestType(test.testTypeCode)) {
      const key = `${test.sampleId}:${test.testTypeCode}`
      const existing = latestBySampleAndType.get(key)
      if (!existing || isLaterTest(test, existing)) latestBySampleAndType.set(key, test)
    } else if (test.testTypeCode === 'CA_BULK_DENSITY_VOIDS') {
      const existing = latestBulkBySample.get(test.sampleId)
      if (!existing || isLaterTest(test, existing)) latestBulkBySample.set(test.sampleId, test)
    }
  }

  const sampleById = new Map(sampleRecords.map((sample) => [sample.id, sample]))
  const latestTests = [...latestBySampleAndType.values()].sort(
    (a, b) => a.sampleReference.localeCompare(b.sampleReference) || a.testTypeCode.localeCompare(b.testTypeCode)
  )
  const samplesMap = new Map<number, Omit<SoilSummarySample, 'computed'>>()

  for (const test of latestTests) {
    if (!isSoilTestType(test.testTypeCode)) continue
    let sample = samplesMap.get(test.sampleId)
    if (!sample) {
      const sampleRecord = sampleById.get(test.sampleId)
      sample = {
        sampleId: test.sampleId,
        sampleReference: sampleRecord?.reference ?? test.sampleReference,
        sampleDescription: sampleRecord?.description ?? '',
        receivedAt: sampleRecord?.receivedAt ?? sampleRecord?.dateSampled ?? null,
        sampledByName: sampleRecord?.sampledByName ?? null,
        tests: {},
        bulkDensityTest: latestBulkBySample.get(test.sampleId)
      }
      samplesMap.set(test.sampleId, sample)
    }
    sample.tests[test.testTypeCode] = test
  }

  const uscsSeen = new Map<string, string>()
  let hasCompactionOrStrengthData = false
  const samples: SoilSummarySample[] = [...samplesMap.values()].map((rawSample) => {
    const computed = computeRowMetrics(rawSample, sampleById.get(rawSample.sampleId))
    if (computed.uscsSymbol && computed.uscsGroupName) {
      uscsSeen.set(computed.uscsSymbol, computed.uscsGroupName)
    }
    if (
      rawSample.tests.PROCTOR ||
      rawSample.tests.CBR ||
      rawSample.tests.SPECIFIC_GRAVITY ||
      rawSample.tests.UCS
    ) {
      hasCompactionOrStrengthData = true
    }
    return { ...rawSample, computed }
  })

  return {
    samples,
    hasCompactionOrStrengthData,
    uscsLegend: [...uscsSeen.entries()].map(([symbol, groupName]) => ({ symbol, groupName }))
  }
}
