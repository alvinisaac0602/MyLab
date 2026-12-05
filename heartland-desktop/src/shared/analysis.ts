import type { DcpIntervalResult } from './field'
import type { TestWorkflowStatus } from './lab'

export interface SpecParameterDef {
  key: string
  label: string
  units: string
}

export const SPEC_PARAMETER_CATALOG: Record<string, SpecParameterDef[]> = {
  MOISTURE_CONTENT: [{ key: 'averageMoisturePct', label: 'Average moisture content', units: '%' }],
  SIEVE_ANALYSIS: [
    { key: 'massLossPct', label: 'Mass balance discrepancy', units: '%' },
    { key: 'cu', label: 'Coefficient of uniformity (Cu)', units: '' },
    { key: 'cc', label: 'Coefficient of curvature (Cc)', units: '' }
  ],
  ATTERBERG_LIMITS: [
    { key: 'liquidLimitPct', label: 'Liquid Limit (LL)', units: '%' },
    { key: 'plasticLimitPct', label: 'Plastic Limit (PL)', units: '%' },
    { key: 'plasticityIndexPct', label: 'Plasticity Index (PI)', units: '%' }
  ],
  CBR: [
    { key: 'reportedCbrPct', label: 'Reported CBR', units: '%' },
    { key: 'cbr25Pct', label: 'CBR at 2.5 mm', units: '%' },
    { key: 'cbr50Pct', label: 'CBR at 5.0 mm', units: '%' }
  ],
  CUBE_CRUSHING: [{ key: 'averageStrengthMpa', label: 'Average compressive strength', units: 'MPa' }],
  PROCTOR: [
    { key: 'mddMgM3', label: 'Maximum Dry Density (MDD)', units: 'Mg/m³' },
    { key: 'omcPct', label: 'Optimum Moisture Content (OMC)', units: '%' }
  ],
  SPECIFIC_GRAVITY: [{ key: 'averageGs', label: 'Average Specific Gravity (Gs)', units: '' }],
  UCS: [
    { key: 'peakStrengthKpa', label: 'Unconfined Compressive Strength (qu)', units: 'kPa' },
    { key: 'undrainedShearStrengthKpa', label: 'Undrained Shear Strength (cu)', units: 'kPa' }
  ],
  SPT: [
    { key: 'measuredN', label: 'Measured SPT N-value', units: 'blows/300mm' },
    { key: 'n60', label: 'Corrected N60', units: 'blows/300mm' }
  ],
  DCP: [{ key: 'averageDpiMmPerBlow', label: 'Average DCP Penetration Index', units: 'mm/blow' }],
  FDT: [
    { key: 'dryDensityMgM3', label: 'Dry density', units: 'Mg/m³' },
    { key: 'compactionPct', label: '% Compaction', units: '%' }
  ],
  REBOUND_HAMMER: [{ key: 'correctedReboundNumber', label: 'Corrected rebound number', units: 'R' }]
}

export interface CalculationVersionRecord {
  id: number
  moduleCode: string
  version: string
  description: string
  verifiedAt: string
}

export interface SpecificationLimitRecord {
  id: number
  projectId: number | null
  name: string
  testTypeCode: string
  testTypeName: string
  parameterKey: string
  minValue: number | null
  maxValue: number | null
  units: string
  standardReference: string
  notes: string
  createdByName: string | null
  createdAt: string
}

export interface SpecEvaluationRow {
  specId: number
  specName: string
  scope: 'GLOBAL' | 'PROJECT'
  testCategory: 'LAB' | 'FIELD'
  testId: number
  testReference: string
  testTypeCode: string
  testStatus?: string
  parameterKey: string
  actualValue: number | null
  minValue: number | null
  maxValue: number | null
  units: string
  status: 'PASS' | 'FAIL' | 'NOT_EVALUATED'
}

export interface SampleUscsClassification {
  sampleId: number
  sampleReference: string
  sieveTestRef: string | null
  atterbergTestRef: string | null
  pctPassing475: number | null
  pctPassing075: number | null
  cu: number | null
  cc: number | null
  liquidLimitPct: number | null
  plasticityIndexPct: number | null
  nonPlastic: boolean | null
  status: 'CLASSIFIED' | 'INCOMPLETE'
  symbol: string | null
  groupName: string
  notes: string
}

export interface DcpEngineeringProfile {
  testId: number
  testReference: string
  locationName: string
  boreholeReference: string | null
  testDate: string | null
  status: TestWorkflowStatus
  pointId: string | null
  testPoint: string
  soilProfileNotes: string
  testStartDepthM: number
  zeroReadingMm: number
  totalBlows: number
  finalDepthMm: number
  averageDpiMmPerBlow: number | null
  includeEmpiricalCbrEstimate: boolean
  correlationNote: string
  intervals: DcpIntervalResult[]
}

export interface InterpretationRecord {
  id: number
  projectId: number
  testCategory: 'PROJECT' | 'LAB' | 'FIELD'
  testId: number | null
  summary: string
  recommendation: string
  interpretedByName: string | null
  interpretedAt: string
}

export interface ProjectAnalysisSummary {
  projectId: number
  approvedOnly?: boolean
  approvedLabCount?: number
  approvedFieldCount?: number
  unapprovedLabCount?: number
  unapprovedFieldCount?: number
  uscsClassifications: SampleUscsClassification[]
  dcpProfiles: DcpEngineeringProfile[]
  specEvaluations: SpecEvaluationRow[]
  interpretations: InterpretationRecord[]
}
