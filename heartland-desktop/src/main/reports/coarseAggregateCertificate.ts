import { LAB_TEST_SUBCATEGORIES, type LabTestDetail, type LabTestTypeCode } from '@shared/lab'
import type { SampleRecord } from '@shared/types'

export const COARSE_AGGREGATE_SUMMARY_TYPES = ['CA_SIEVE_ANALYSIS', 'CA_FLAKINESS', 'CA_LA_ABRASION'] as const

export type CoarseAggregateTestType = Extract<
  LabTestTypeCode,
  | 'CA_SIEVE_ANALYSIS'
  | 'CA_SPECIFIC_GRAVITY'
  | 'CA_ACV'
  | 'CA_AIV'
  | 'CA_TFV'
  | 'CA_FLAKINESS'
  | 'CA_ELONGATION'
  | 'CA_LA_ABRASION'
  | 'CA_MOISTURE_CONTENT'
  | 'CA_BULK_DENSITY_VOIDS'
>

export interface CoarseAggregateCertificateSample {
  sampleId: number
  sampleReference: string
  sampleDescription: string
  receivedAt: string | null
  sampledByName: string | null
  tests: Partial<Record<CoarseAggregateTestType, LabTestDetail>>
}

export interface CoarseAggregateCertificateData {
  samples: CoarseAggregateCertificateSample[]
  supplementaryTests: LabTestDetail[]
}

const summaryTypes = new Set<LabTestTypeCode>(COARSE_AGGREGATE_SUMMARY_TYPES)

function isCoarseAggregateTestType(code: LabTestTypeCode): code is CoarseAggregateTestType {
  return LAB_TEST_SUBCATEGORIES[code] === 'COARSE_AGGREGATE'
}

function isLaterTest(candidate: LabTestDetail, existing: LabTestDetail): boolean {
  const candidateDate = candidate.testDate ?? ''
  const existingDate = existing.testDate ?? ''
  if (candidateDate !== existingDate) return candidateDate > existingDate
  if (candidate.updatedAt !== existing.updatedAt) return candidate.updatedAt > existing.updatedAt
  return candidate.id > existing.id
}

export function buildCoarseAggregateCertificateData(
  tests: LabTestDetail[],
  sampleRecords: SampleRecord[]
): CoarseAggregateCertificateData {
  const latestBySampleAndType = new Map<string, LabTestDetail>()
  for (const test of tests) {
    if (
      !isCoarseAggregateTestType(test.testTypeCode) ||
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
  const samples = new Map<number, CoarseAggregateCertificateSample>()
  const latestTests = [...latestBySampleAndType.values()].sort(
    (a, b) => a.sampleReference.localeCompare(b.sampleReference) || a.testTypeCode.localeCompare(b.testTypeCode)
  )

  for (const test of latestTests) {
    if (!isCoarseAggregateTestType(test.testTypeCode)) continue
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

  return {
    samples: [...samples.values()],
    supplementaryTests: latestTests.filter((test) => !summaryTypes.has(test.testTypeCode))
  }
}
