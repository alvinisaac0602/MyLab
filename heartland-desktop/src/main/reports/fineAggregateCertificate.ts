import { LAB_TEST_SUBCATEGORIES, type LabTestDetail, type LabTestTypeCode } from '@shared/lab'
import type { SampleRecord } from '@shared/types'

export const FINE_AGGREGATE_CERTIFICATE_TYPES = [
  'FA_SIEVE_ANALYSIS',
  'FA_SPECIFIC_GRAVITY',
  'FA_MOISTURE_CONTENT',
  'FA_SILT_CLAY',
  'FA_PASSING_0063',
  'FA_BULKING',
  'FA_ORGANIC_IMPURITIES'
] as const

export type FineAggregateTestType = Extract<LabTestTypeCode, (typeof FINE_AGGREGATE_CERTIFICATE_TYPES)[number]>

export interface FineAggregateCertificateSample {
  sampleId: number
  sampleReference: string
  sampleDescription: string
  receivedAt: string | null
  sampledByName: string | null
  tests: Partial<Record<FineAggregateTestType, LabTestDetail>>
}

export interface FineAggregateCertificateData {
  samples: FineAggregateCertificateSample[]
}

function isFineAggregateTestType(code: LabTestTypeCode): code is FineAggregateTestType {
  return LAB_TEST_SUBCATEGORIES[code] === 'FINE_AGGREGATE'
}

function isLaterTest(candidate: LabTestDetail, existing: LabTestDetail): boolean {
  const candidateDate = candidate.testDate ?? ''
  const existingDate = existing.testDate ?? ''
  if (candidateDate !== existingDate) return candidateDate > existingDate
  if (candidate.updatedAt !== existing.updatedAt) return candidate.updatedAt > existing.updatedAt
  return candidate.id > existing.id
}

export function buildFineAggregateCertificateData(
  tests: LabTestDetail[],
  sampleRecords: SampleRecord[]
): FineAggregateCertificateData {
  const latestBySampleAndType = new Map<string, LabTestDetail>()
  for (const test of tests) {
    if (
      !isFineAggregateTestType(test.testTypeCode) ||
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
  const samples = new Map<number, FineAggregateCertificateSample>()

  for (const test of latestTests) {
    if (!isFineAggregateTestType(test.testTypeCode)) continue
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
