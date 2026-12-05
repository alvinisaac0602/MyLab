import { LAB_TEST_SUBCATEGORIES, type LabTestDetail, type LabTestTypeCode } from '@shared/lab'
import type { SampleRecord } from '@shared/types'

export const SOIL_SUMMARY_TEST_TYPES = [
  'SIEVE_ANALYSIS',
  'ATTERBERG_LIMITS',
  'MOISTURE_CONTENT',
  'PROCTOR',
  'CBR',
  'SPECIFIC_GRAVITY',
  'UCS'
] as const

export type SoilSummaryTestType = Extract<LabTestTypeCode, (typeof SOIL_SUMMARY_TEST_TYPES)[number]>

export interface SoilSummarySample {
  sampleId: number
  sampleReference: string
  sampleDescription: string
  receivedAt: string | null
  sampledByName: string | null
  tests: Partial<Record<SoilSummaryTestType, LabTestDetail>>
}

export interface SoilSummaryData {
  samples: SoilSummarySample[]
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

export function buildSoilSummaryData(tests: LabTestDetail[], sampleRecords: SampleRecord[]): SoilSummaryData {
  const latestBySampleAndType = new Map<string, LabTestDetail>()
  for (const test of tests) {
    if (
      !isSoilTestType(test.testTypeCode) ||
      !test.resultsHistory.some((result) => result.isCurrent) ||
      (test.status !== 'APPROVED' && test.status !== 'RELEASED')
    ) {
      continue
    }

    const key = `${test.sampleId}:${test.testTypeCode}`
    const existing = latestBySampleAndType.get(key)
    if (!existing || isLaterTest(test, existing)) latestBySampleAndType.set(key, test)
  }

  const sampleById = new Map(sampleRecords.map((sample) => [sample.id, sample]))
  const latestTests = [...latestBySampleAndType.values()].sort(
    (a, b) => a.sampleReference.localeCompare(b.sampleReference) || a.testTypeCode.localeCompare(b.testTypeCode)
  )
  const samples = new Map<number, SoilSummarySample>()

  for (const test of latestTests) {
    if (!isSoilTestType(test.testTypeCode)) continue
    let sample = samples.get(test.sampleId)
    if (!sample) {
      const sampleRecord = sampleById.get(test.sampleId)
      sample = {
        sampleId: test.sampleId,
        sampleReference: sampleRecord?.reference ?? test.sampleReference,
        sampleDescription: sampleRecord?.description ?? '',
        receivedAt: sampleRecord?.receivedAt ?? sampleRecord?.dateSampled ?? null,
        sampledByName: sampleRecord?.sampledByName ?? null,
        tests: {}
      }
      samples.set(test.sampleId, sample)
    }
    sample.tests[test.testTypeCode] = test
  }

  return { samples: [...samples.values()] }
}
