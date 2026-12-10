import type { DcpIntervalResult } from './field'
import type { TestWorkflowStatus } from './lab'

export interface SpecParameterDef {
  key: string
  label: string
  units: string
  valueType?: 'NUMBER' | 'QUALITATIVE'
  allowedOptions?: string[]
}

export const SPEC_PARAMETER_CATALOG: Record<string, SpecParameterDef[]> = {
  MOISTURE_CONTENT: [{ key: 'averageMoisturePct', label: 'Average moisture content', units: '%' }],
  SIEVE_ANALYSIS: [
    { key: 'massLossPct', label: 'Mass balance discrepancy', units: '%' },
    { key: 'cu', label: 'Coefficient of uniformity (Cu)', units: '' },
    { key: 'cc', label: 'Coefficient of curvature (Cc)', units: '' },
    { key: 'gravelPct', label: 'Gravel fraction', units: '%' },
    { key: 'sandPct', label: 'Sand fraction', units: '%' },
    { key: 'finesPct', label: 'Fines (< 0.075 mm)', units: '%' },
    { key: 'gradingModulus', label: 'Grading modulus (GM)', units: '' },
    { key: 'finenessModulus', label: 'Fineness modulus (FM)', units: '' }
  ],
  ATTERBERG_LIMITS: [
    { key: 'liquidLimitPct', label: 'Liquid Limit (LL)', units: '%' },
    { key: 'plasticLimitPct', label: 'Plastic Limit (PL)', units: '%' },
    { key: 'plasticityIndexPct', label: 'Plasticity Index (PI)', units: '%' },
    { key: 'linearShrinkagePct', label: 'Linear Shrinkage (LS)', units: '%' },
    { key: 'plasticModulus', label: 'Plastic Modulus (PM)', units: '' },
    { key: 'shrinkageProduct', label: 'Shrinkage Product (SP)', units: '' }
  ],
  CBR: [
    { key: 'reportedCbrPct', label: 'Reported CBR', units: '%' },
    { key: 'cbr25Pct', label: 'CBR at 2.5 mm', units: '%' },
    { key: 'cbr50Pct', label: 'CBR at 5.0 mm', units: '%' },
    { key: 'mddKgM3', label: 'Reference MDD', units: 'kg/m³' },
    { key: 'omcPct', label: 'Reference OMC', units: '%' }
  ],
  CUBE_CRUSHING: [
    { key: 'averageStrengthMpa', label: 'Average compressive strength', units: 'MPa' },
    { key: 'minStrengthMpa', label: 'Minimum individual cube strength', units: 'MPa' },
    { key: 'maxStrengthMpa', label: 'Maximum individual cube strength', units: 'MPa' },
    { key: 'spreadPct', label: 'Strength spread', units: '%' },
    { key: 'averageDensityKgM3', label: 'Average concrete density', units: 'kg/m³' }
  ],
  PROCTOR: [
    { key: 'mddMgM3', label: 'Maximum Dry Density (MDD)', units: 'Mg/m³' },
    { key: 'mddKgM3', label: 'Maximum Dry Density (MDD)', units: 'kg/m³' },
    { key: 'omcPct', label: 'Optimum Moisture Content (OMC)', units: '%' }
  ],
  SPECIFIC_GRAVITY: [{ key: 'averageGs', label: 'Average Specific Gravity (Gs)', units: '' }],
  UCS: [
    { key: 'peakStrengthKpa', label: 'Unconfined Compressive Strength (qu)', units: 'kPa' },
    { key: 'undrainedShearStrengthKpa', label: 'Undrained Shear Strength (cu)', units: 'kPa' },
    { key: 'strainAtFailurePct', label: 'Axial strain at failure', units: '%' }
  ],
  FA_SIEVE_ANALYSIS: [
    { key: 'finenessModulus', label: 'Fineness Modulus (FM)', units: '' },
    { key: 'pctPassing75Um', label: 'Passing 0.075 mm (#200)', units: '%' },
    { key: 'massLossPct', label: 'Mass balance discrepancy', units: '%' },
    { key: 'cu', label: 'Coefficient of uniformity (Cu)', units: '' },
    { key: 'cc', label: 'Coefficient of curvature (Cc)', units: '' }
  ],
  FA_SPECIFIC_GRAVITY: [
    { key: 'averageBulkSgOd', label: 'Bulk Specific Gravity (Oven-Dry)', units: '' },
    { key: 'averageBulkSgSsd', label: 'Bulk Specific Gravity (SSD)', units: '' },
    { key: 'averageApparentSg', label: 'Apparent Specific Gravity', units: '' },
    { key: 'averageWaterAbsorptionPct', label: 'Water Absorption', units: '%' }
  ],
  FA_MOISTURE_CONTENT: [{ key: 'averageMoisturePct', label: 'Average moisture content', units: '%' }],
  FA_SILT_CLAY: [{ key: 'averagePctFiner75Um', label: 'Material finer than 75 µm (Silt & Clay)', units: '%' }],
  FA_PASSING_0063: [
    { key: 'averagePctPassing0063', label: 'Passing 0.063 mm sieve', units: '%' },
    { key: 'averagePctRetained0063', label: 'Retained on 0.063 mm sieve', units: '%' }
  ],
  FA_BULKING: [{ key: 'averageBulkingPct', label: 'Average bulking of sand', units: '%' }],
  FA_ORGANIC_IMPURITIES: [
    {
      key: 'conclusion',
      label: 'Organic impurities assessment conclusion',
      units: '',
      valueType: 'QUALITATIVE',
      allowedOptions: ['SATISFACTORY', 'REQUIRES_FURTHER_TESTING', 'UNSATISFACTORY']
    },
    {
      key: 'colourObserved',
      label: 'Organic colour plate observed',
      units: '',
      valueType: 'QUALITATIVE',
      allowedOptions: [
        'PLATE_1',
        'PLATE_2',
        'PLATE_3',
        'PLATE_4',
        'PLATE_5',
        'LIGHTER_THAN_STANDARD',
        'EQUAL_TO_STANDARD',
        'DARKER_THAN_STANDARD'
      ]
    }
  ],
  CA_SIEVE_ANALYSIS: [
    { key: 'pctPassing75Um', label: 'Passing 0.075 mm (#200)', units: '%' },
    { key: 'massLossPct', label: 'Mass balance discrepancy', units: '%' },
    { key: 'cu', label: 'Coefficient of uniformity (Cu)', units: '' },
    { key: 'cc', label: 'Coefficient of curvature (Cc)', units: '' }
  ],
  CA_SPECIFIC_GRAVITY: [
    { key: 'averageBulkSgOd', label: 'Bulk Specific Gravity (Oven-Dry)', units: '' },
    { key: 'averageBulkSgSsd', label: 'Bulk Specific Gravity (SSD)', units: '' },
    { key: 'averageApparentSg', label: 'Apparent Specific Gravity', units: '' },
    { key: 'averageWaterAbsorptionPct', label: 'Water Absorption', units: '%' }
  ],
  CA_ACV: [
    { key: 'averagePct', label: 'Aggregate Crushing Value (ACV)', units: '%' },
    { key: 'spreadPct', label: 'ACV trial spread', units: '%' }
  ],
  CA_AIV: [
    { key: 'averagePct', label: 'Aggregate Impact Value (AIV)', units: '%' },
    { key: 'spreadPct', label: 'AIV trial spread', units: '%' }
  ],
  CA_TFV: [
    { key: 'dry.tfvKn', label: '10% Fines Value (Dry)', units: 'kN' },
    { key: 'soaked.tfvKn', label: '10% Fines Value (Soaked)', units: 'kN' },
    { key: 'wetDryRatioPct', label: 'TFV Wet/Dry strength ratio', units: '%' }
  ],
  CA_FLAKINESS: [{ key: 'indexPct', label: 'Flakiness Index (FI)', units: '%' }],
  CA_ELONGATION: [{ key: 'indexPct', label: 'Elongation Index (EI)', units: '%' }],
  CA_LA_ABRASION: [{ key: 'abrasionLossPct', label: 'Los Angeles Abrasion Loss', units: '%' }],
  CA_MOISTURE_CONTENT: [{ key: 'averageMoisturePct', label: 'Average moisture content', units: '%' }],
  CA_BULK_DENSITY_VOIDS: [
    { key: 'averageBulkDensityKgM3', label: 'Compacted/Measured Bulk Density', units: 'kg/m³' },
    { key: 'averageBulkDensityMgM3', label: 'Compacted/Measured Bulk Density', units: 'Mg/m³' },
    { key: 'averageVoidsPct', label: 'Compacted/Measured Voids', units: '%' },
    { key: 'averageLooseKgM3', label: 'Loose Bulk Density', units: 'kg/m³' },
    { key: 'averageLooseVoidsPct', label: 'Loose Voids', units: '%' }
  ],
  SPT: [
    { key: 'measuredN', label: 'Measured SPT N-value', units: 'blows/300mm' },
    { key: 'n60', label: 'Corrected N60', units: 'blows/300mm' },
    { key: 'minQallKpa', label: 'Minimum allowable bearing (Qall)', units: 'kPa' },
    { key: 'maxQallKpa', label: 'Maximum allowable bearing (Qall)', units: 'kPa' }
  ],
  DCP: [
    { key: 'averageDpiMmPerBlow', label: 'Average DCP Penetration Index', units: 'mm/blow' },
    { key: 'bearingSummary.minAllowableKpa', label: 'Min DCP-estimated allowable bearing', units: 'kPa' },
    { key: 'bearingSummary.maxAllowableKpa', label: 'Max DCP-estimated allowable bearing', units: 'kPa' }
  ],
  FDT: [
    { key: 'dryDensityMgM3', label: 'Dry density', units: 'Mg/m³' },
    { key: 'compactionPct', label: '% Compaction', units: '%' },
    { key: 'statistics.meanCompactionPct', label: 'Mean % Compaction (all points)', units: '%' }
  ],
  REBOUND_HAMMER: [
    { key: 'correctedReboundNumber', label: 'Corrected rebound number', units: 'R' },
    { key: 'governingReboundIndex', label: 'Governing rebound index', units: 'R' },
    { key: 'stdDev', label: 'Rebound readings std. dev.', units: 'R' }
  ]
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
  specificationSetId?: number | null
  materialCategory?: string
  standardEditionId?: number | null
  comparisonMode?: 'RANGE' | 'QUALITATIVE_ALLOWLIST'
  allowedValues?: string[]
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
