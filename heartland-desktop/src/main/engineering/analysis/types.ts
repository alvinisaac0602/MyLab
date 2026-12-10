import type { SpecificationLimitRecord } from '@shared/analysis'
import type {
  AnalysisMaterialCategory,
  GradingEnvelopePointRecord,
  MaterialCategoryMeta,
  MaterialCategorySummary,
  TraceableSourceRef
} from '@shared/engineeringAnalysis'

export interface LoadedProjectTest {
  source: TraceableSourceRef
  rawInput: Record<string, unknown> | null
  results: Record<string, unknown> | null
}

export interface LoadedSampleContext {
  id: number
  reference: string
  sampleType: string
  description: string
  locationId: number | null
  locationName: string | null
  boreholeId: number | null
  boreholeReference: string | null
  depthFromM: number | null
  depthToM: number | null
}

export interface LoadedBoreholeContext {
  id: number
  reference: string
  locationId: number
  locationName: string
  depthM: number
  drillingMethod: string
  groundLevelM: number | null
  groundwaterDepthM: number | null
  notes: string
}

export interface MaterialAnalyzerContext {
  projectId: number
  meta: MaterialCategoryMeta
  tests: LoadedProjectTest[]
  samples: LoadedSampleContext[]
  boreholes: LoadedBoreholeContext[]
  limits: SpecificationLimitRecord[]
  gradingEnvelopes: GradingEnvelopePointRecord[]
  selectedSpecificationSetId: number | null
  selectedSpecificationSetName: string | null
  engineVersion: string
}

export interface MaterialCategoryAnalyzer {
  category: AnalysisMaterialCategory
  analyze: (ctx: MaterialAnalyzerContext) => MaterialCategorySummary
}
