import type { CalculationVersionRecord, SpecificationLimitRecord } from './analysis'
import type { TestWorkflowStatus } from './lab'

export const ANALYSIS_MATERIAL_CATEGORIES = [
  'SOIL',
  'FINE_AGGREGATE',
  'COARSE_AGGREGATE',
  'CONCRETE',
  'ROAD_MATERIALS',
  'CEMENT',
  'BITUMINOUS',
  'OTHER_MATERIALS'
] as const

export type AnalysisMaterialCategory = (typeof ANALYSIS_MATERIAL_CATEGORIES)[number]

export type AnalyzerAvailability = 'ACTIVE' | 'AWAITING_TEST_MODULES'

export interface MaterialCategoryMeta {
  code: AnalysisMaterialCategory
  label: string
  shortLabel: string
  description: string
  availability: AnalyzerAvailability
  testTypeCodes: string[]
  plannedTestsNote?: string
}

export const ANALYSIS_MATERIAL_CATALOG: MaterialCategoryMeta[] = [
  {
    code: 'SOIL',
    label: 'Geotechnical & Soil',
    shortLabel: 'Soils',
    description:
      'Soil classification (Sieve, Atterberg, USCS), moisture, specific gravity, Proctor compaction, CBR subgrade, UCS, SPT, DCP & FDT.',
    availability: 'ACTIVE',
    testTypeCodes: [
      'MOISTURE_CONTENT',
      'SIEVE_ANALYSIS',
      'ATTERBERG_LIMITS',
      'PROCTOR',
      'CBR',
      'SPECIFIC_GRAVITY',
      'UCS',
      'SPT',
      'DCP',
      'FDT'
    ]
  },
  {
    code: 'FINE_AGGREGATE',
    label: 'Fine Aggregates',
    shortLabel: 'Fine Agg.',
    description:
      'Fine aggregate PSD, fineness modulus, < 75 µm & < 0.063 mm fines, SG & water absorption, moisture content, sand bulking & organic impurities.',
    availability: 'ACTIVE',
    testTypeCodes: [
      'FA_SIEVE_ANALYSIS',
      'FA_SPECIFIC_GRAVITY',
      'FA_MOISTURE_CONTENT',
      'FA_SILT_CLAY',
      'FA_PASSING_0063',
      'FA_BULKING',
      'FA_ORGANIC_IMPURITIES'
    ]
  },
  {
    code: 'COARSE_AGGREGATE',
    label: 'Coarse Aggregates',
    shortLabel: 'Coarse Agg.',
    description:
      'Coarse aggregate PSD, SG & absorption, bulk density & voids, flakiness & elongation indices, ACV, AIV, 10% fines (TFV), LA abrasion & moisture.',
    availability: 'ACTIVE',
    testTypeCodes: [
      'CA_SIEVE_ANALYSIS',
      'CA_SPECIFIC_GRAVITY',
      'CA_ACV',
      'CA_AIV',
      'CA_TFV',
      'CA_FLAKINESS',
      'CA_ELONGATION',
      'CA_LA_ABRASION',
      'CA_MOISTURE_CONTENT',
      'CA_BULK_DENSITY_VOIDS'
    ]
  },
  {
    code: 'CONCRETE',
    label: 'Concrete',
    shortLabel: 'Concrete',
    description:
      'Concrete cube compressive strength, density, target strength checks & Rebound Hammer surface hardness index (non-certifying).',
    availability: 'ACTIVE',
    testTypeCodes: ['CUBE_CRUSHING', 'REBOUND_HAMMER']
  },
  {
    code: 'ROAD_MATERIALS',
    label: 'Road Base, Sub-base & Earthworks',
    shortLabel: 'Road / Earthworks',
    description:
      'Combined road-layer and earthworks evaluation across soil classification, Proctor/CBR, field compaction (FDT), DCP and aggregate strength tests.',
    availability: 'ACTIVE',
    testTypeCodes: [
      'SIEVE_ANALYSIS',
      'ATTERBERG_LIMITS',
      'PROCTOR',
      'CBR',
      'FDT',
      'DCP',
      'CA_SIEVE_ANALYSIS',
      'CA_ACV',
      'CA_AIV',
      'CA_TFV',
      'CA_LA_ABRASION',
      'CA_FLAKINESS'
    ]
  },
  {
    code: 'CEMENT',
    label: 'Cement',
    shortLabel: 'Cement',
    description: 'Fineness, standard consistency, initial & final setting times, soundness, compressive strength & specific gravity.',
    availability: 'AWAITING_TEST_MODULES',
    testTypeCodes: [],
    plannedTestsNote:
      'No Cement laboratory test entry modules are currently configured in MyLab. This category is registered cleanly in the modular analysis architecture for future integration without inventing inputs or limits.'
  },
  {
    code: 'BITUMINOUS',
    label: 'Bituminous & Asphalt Materials',
    shortLabel: 'Bituminous',
    description: 'Penetration, softening point, ductility, flash/fire point, bitumen content, Marshall stability/flow, VMA & VFB.',
    availability: 'AWAITING_TEST_MODULES',
    testTypeCodes: [],
    plannedTestsNote:
      'No Bituminous or Asphalt laboratory test entry modules are currently configured in MyLab. Calculations will only be activated once validated raw test inputs exist.'
  },
  {
    code: 'OTHER_MATERIALS',
    label: 'Other Construction Materials',
    shortLabel: 'Other Materials',
    description: 'Cement/soil-stabilised layers, rock & stone, masonry blocks, steel reinforcement & construction water.',
    availability: 'AWAITING_TEST_MODULES',
    testTypeCodes: [],
    plannedTestsNote:
      'Stabilised materials, masonry units, rock/stone, reinforcing steel and construction water do not yet have dedicated laboratory test entry modules in MyLab. Samples typed CORE, WATER or OTHER remain traceable in the Sample Register.'
  }
]

export type ComplianceStatus = 'PASS' | 'FAIL' | 'WARNING' | 'NOT_CONFIGURED' | 'INSUFFICIENT_DATA'

export type AssessmentScope = 'MATERIAL' | 'PROJECT_WIDE'

export type AssessmentStatus = 'DRAFT' | 'UNDER_REVIEW' | 'REVISION_REQUESTED' | 'APPROVED'

export type AssessmentAction =
  | 'CREATED'
  | 'UPDATED'
  | 'SUBMITTED'
  | 'REVIEW_STARTED'
  | 'REVISION_REQUESTED'
  | 'APPROVED'
  | 'REOPENED'

export interface TraceableSourceRef {
  testCategory: 'LAB' | 'FIELD'
  testId: number
  testReference: string
  testTypeCode: string
  testTypeName: string
  testStatus: TestWorkflowStatus
  hasCurrentResult: boolean
  sampleId: number | null
  sampleReference: string | null
  sampleType: string | null
  locationId: number | null
  locationName: string | null
  boreholeId: number | null
  boreholeReference: string | null
  depthFromM: number | null
  depthToM: number | null
  standardCode: string
  editionYear: string
  testMethod: string
  resultRunNo: number | null
  calculationVersion: string | null
  testDate: string | null
}

export interface TraceableMetric {
  id: string
  materialCategory: AnalysisMaterialCategory
  parameterKey: string
  parameterLabel: string
  measuredSummary: string
  calculatedValue: number | string | null
  unit: string
  calculationMethod: string
  formulaReference: string
  engineVersion: string
  standardReference: string
  specName: string | null
  acceptanceLimitsText: string
  minValue: number | null
  maxValue: number | null
  allowedValues?: string[]
  complianceStatus: ComplianceStatus
  assumptions: string[]
  limitations: string[]
  source: TraceableSourceRef
}

export interface DataQualityFlag {
  id: string
  severity: 'info' | 'warning' | 'error'
  materialCategory: AnalysisMaterialCategory | 'PROJECT_WIDE'
  code: string
  message: string
  sourceRef?: TraceableSourceRef
}

export interface GradingEnvelopePointRecord {
  id: number
  specificationSetId: number
  testTypeCode: string
  sieveSizeMm: number
  minPassingPct: number | null
  maxPassingPct: number | null
  notes: string
}

export interface GradingEnvelopeEvalRow {
  sieveSizeMm: number
  actualPctPassing: number | null
  minPassingPct: number | null
  maxPassingPct: number | null
  status: ComplianceStatus
}

export interface GradingEnvelopeEvaluation {
  specificationSetId: number
  specificationSetName: string
  testTypeCode: string
  source: TraceableSourceRef
  overallStatus: ComplianceStatus
  rows: GradingEnvelopeEvalRow[]
}

export interface SpecificationSetRecord {
  id: number
  projectId: number | null
  name: string
  materialCategory: string
  standardCode: string
  editionYear: string
  description: string
  isActive: boolean
  createdByName: string | null
  createdAt: string
  updatedAt: string
  limitCount: number
  envelopeCount: number
  limits: SpecificationLimitRecord[]
  gradingEnvelopes: GradingEnvelopePointRecord[]
}

export interface ProjectSampleGroup {
  sampleId: number
  sampleReference: string
  sampleType: string
  locationId: number | null
  locationName: string | null
  boreholeId: number | null
  boreholeReference: string | null
  depthFromM: number | null
  depthToM: number | null
  tests: TraceableSourceRef[]
}

export interface ProjectLocationGroup {
  locationId: number | null
  locationName: string
  boreholeReferences: string[]
  sampleCount: number
  testCount: number
  tests: TraceableSourceRef[]
}

export interface MaterialCategorySummary {
  category: AnalysisMaterialCategory
  label: string
  shortLabel: string
  description: string
  availability: AnalyzerAvailability
  testCount: number
  approvedTestCount: number
  sampleCount: number
  locationCount: number
  passCount: number
  failCount: number
  warningCount: number
  notConfiguredCount: number
  insufficientDataCount: number
  metrics: TraceableMetric[]
  gradingEvaluations: GradingEnvelopeEvaluation[]
  flags: DataQualityFlag[]
  tests: TraceableSourceRef[]
  plannedTestsNote?: string
  soilAnalysis?: SoilGeotechAnalysisData
  fineAggregateAnalysis?: FineAggregateAnalysisData
  coarseAggregateAnalysis?: CoarseAggregateAnalysisData
  concreteAnalysis?: ConcreteAnalysisData
  cementReadiness?: CementModuleReadiness
  roadMaterialsAnalysis?: RoadMaterialsAnalysisData
  bituminousReadiness?: ModuleReadinessDescriptor
  otherMaterialsReadiness?: OtherMaterialsReadinessData
}

/* ----------------------------- Module A: Geotechnical & Soil Analysis ----------------------------- */

export interface AashtoClassificationResult {
  status: 'CLASSIFIED' | 'INCOMPLETE'
  group: string | null
  groupIndex: number | null
  fullSymbol: string | null
  subgradeRating: string
  standardReference: string
  notes: string
}

export interface SoilClassificationRow {
  sampleId: number
  sampleReference: string
  locationName: string | null
  boreholeReference: string | null
  depthFromM: number | null
  depthToM: number | null
  sieveTestId: number | null
  sieveTestRef: string | null
  atterbergTestId: number | null
  atterbergTestRef: string | null
  pctPassing475: number | null
  pctPassing2000: number | null
  pctPassing0425: number | null
  pctPassing075: number | null
  gravelPct: number | null
  sandPct: number | null
  finesPct: number | null
  d10Mm: number | null
  d30Mm: number | null
  d60Mm: number | null
  cu: number | null
  cc: number | null
  gradingModulus: number | null
  finenessModulus: number | null
  sieveCurve: { sieveSizeMm: number; pctPassing: number }[]
  liquidLimitPct: number | null
  plasticLimitPct: number | null
  plasticityIndexPct: number | null
  nonPlastic: boolean | null
  linearShrinkagePct: number | null
  plasticModulus: number | null
  shrinkageProduct: number | null
  hydrometerNote: string
  uscs: {
    status: 'CLASSIFIED' | 'INCOMPLETE'
    symbol: string | null
    groupName: string
    notes: string
  }
  aashto: AashtoClassificationResult
}

export interface SoilPhasePropertiesRow {
  sampleId: number
  sampleReference: string
  locationName: string | null
  boreholeReference: string | null
  depthFromM: number | null
  depthToM: number | null
  naturalMoisturePct: number | null
  moistureSourceRef: string | null
  bulkDensityMgM3: number | null
  densitySourceRef: string | null
  densityBasis: string | null
  dryDensityMgM3: number | null
  specificGravityGs: number | null
  gsSourceRef: string | null
  voidRatio: number | null
  porosityPct: number | null
  degreeOfSaturationPct: number | null
  status: 'COMPLETE' | 'PARTIAL' | 'INCONSISTENT'
  missingInputs: string[]
  warnings: string[]
  formulaReference: string
}

export interface ProctorAnalysisItem {
  testId: number
  testReference: string
  sampleReference: string | null
  locationName: string | null
  status: TestWorkflowStatus
  effort: 'STANDARD' | 'MODIFIED'
  mddMgM3: number | null
  mddKgM3: number | null
  omcPct: number | null
  methodUsed: string | null
  standardCode: string
  points: { moisturePct: number; dryDensityMgM3: number; zavDryDensityMgM3: number | null }[]
  fittedCurve: { moisturePct: number; fittedDryDensityMgM3: number; zavDryDensityMgM3: number | null }[]
}

export interface FdtCompactionComparisonRow {
  testId: number
  testReference: string
  pointId: string
  locationName: string
  structureLayer: string
  status: TestWorkflowStatus
  wetDensityMgM3: number | null
  dryDensityMgM3: number | null
  moistureContentPct: number | null
  referenceMddMgM3: number | null
  referenceMddSource: 'FDT_ENTERED' | 'PROCTOR_LOCATION_MATCH' | 'MISSING'
  referenceProctorRef: string | null
  referenceOmcPct: number | null
  moistureDeviationFromOmcPct: number | null
  compactionPct: number | null
  specMinCompactionPct: number | null
  specSource: string
  complianceStatus: ComplianceStatus
}

export interface CbrSubgradeRow {
  testId: number
  testReference: string
  sampleReference: string | null
  locationName: string | null
  status: TestWorkflowStatus
  mode: 'SINGLE' | 'THREE_POINT'
  soaked: boolean
  soakingHours: number | null
  cbr25Pct: number | null
  cbr50Pct: number | null
  reportedCbrPct: number | null
  governingPenetrationMm: 2.5 | 5.0 | null
  maxSwellPct: number | null
  targets: { pctMdd: number; cbrPct: number | null; extrapolated: boolean }[]
  informationalSubgradeClass: string | null
  informationalSubgradeNote: string
  specComplianceStatus: ComplianceStatus
  specLimitText: string
}

export interface DcpDetectedLayer {
  layerNo: number
  fromDepthMm: number
  toDepthMm: number
  thicknessMm: number
  intervalCount: number
  weightedMeanDpiMmPerBlow: number
  minDpiMmPerBlow: number
  maxDpiMmPerBlow: number
  correlatedCbrPct: number | null
}

export interface DcpSubgradeProfileItem {
  testId: number
  testReference: string
  pointId: string | null
  testPoint: string
  locationName: string
  boreholeReference: string | null
  testDate: string | null
  status: TestWorkflowStatus
  soilProfileNotes: string
  totalBlows: number
  finalDepthMm: number
  averageDpiMmPerBlow: number | null
  cbrCorrelation: 'HEARTLAND_TRL' | 'ASTM_USACE'
  correlationFormula: string
  layers: DcpDetectedLayer[]
  intervals: {
    depthMidMm: number
    fromDepthMm: number
    toDepthMm: number
    dpiMmPerBlow: number
    correlatedCbrPct: number | null
  }[]
  assumptions: string[]
}

export interface DcpPointComparisonRow {
  testId: number
  testReference: string
  testPoint: string
  locationName: string
  finalDepthMm: number
  totalBlows: number
  averageDpiMmPerBlow: number | null
  minDpiMmPerBlow: number | null
  maxDpiMmPerBlow: number | null
  weakestZoneDepthMm: string | null
  minCorrelatedCbrPct: number | null
  maxCorrelatedCbrPct: number | null
  layerCount: number
}

export interface FoundationGroundInvestigationSummary {
  boreholes: {
    boreholeId: number
    reference: string
    locationName: string
    depthM: number
    drillingMethod: string
    groundLevelM: number | null
    groundwaterDepthM: number | null
    notes: string
    sampleLayers: {
      sampleReference: string
      depthFromM: number | null
      depthToM: number | null
      description: string
      uscsSymbol: string | null
    }[]
  }[]
  groundwaterObservations: {
    sourceType: 'BOREHOLE' | 'SPT'
    reference: string
    locationName: string
    groundwaterDepthM: number | null
    note: string
  }[]
  sptAssessments: {
    testId: number
    testReference: string
    locationName: string
    boreholeReference: string | null
    status: TestWorkflowStatus
    rows: {
      bhNo: string
      depthFromM: number
      depthToM: number
      measuredN: number
      isRefusal: boolean
      n60: number | null
      n55: number | null
      soilConsistency: string
      qallB1Kpa: number | null
      qallB2Kpa: number | null
      qallB3Kpa: number | null
      qallMinKpa: number | null
      qallMaxKpa: number | null
    }[]
    settlementBasisNote: string
  }[]
  ucsAssessments: {
    testId: number
    testReference: string
    sampleReference: string | null
    locationName: string | null
    status: TestWorkflowStatus
    peakStrengthKpa: number | null
    undrainedShearStrengthKpa: number | null
    strainAtFailurePct: number | null
    hToDRatio: number | null
    consistencyLabel: string | null
  }[]
  dcpBearingAssessments: {
    testId: number
    testReference: string
    testPoint: string
    locationName: string
    status: TestWorkflowStatus
    factorOfSafety: number
    intervalM: number
    minAllowableKpa: number | null
    maxAllowableKpa: number | null
    rows: {
      depthM: number
      penetrationIndexMmPerBlow: number
      approxNValue: number
      ucsQuKpa: number
      undrainedCohesionCuKpa: number
      ultimateBearingKpa: number
      allowableBearingKpa: number
    }[]
    separationDisclaimer: string
  }[]
  engineeringNotes: string[]
}

export interface SoilGeotechAnalysisData {
  engineVersion: string
  classifications: SoilClassificationRow[]
  phaseProperties: SoilPhasePropertiesRow[]
  proctorSummaries: ProctorAnalysisItem[]
  fdtComparisons: FdtCompactionComparisonRow[]
  cbrSubgrade: CbrSubgradeRow[]
  dcpSubgradeProfiles: DcpSubgradeProfileItem[]
  dcpComparison: DcpPointComparisonRow[]
  foundation: FoundationGroundInvestigationSummary
  separationNotice: string
}

export interface EngineeringAssessmentReviewRecord {
  id: number
  assessmentId: number
  projectId: number
  action: AssessmentAction
  fromStatus: string
  toStatus: string
  comments: string
  actedByName: string | null
  actedAt: string
}

export interface EngineeringAssessmentRecord {
  id: number
  projectId: number
  scope: AssessmentScope
  materialCategory: string
  specificationSetId: number | null
  specificationSetName: string | null
  title: string
  status: AssessmentStatus
  observations: string
  findings: string
  recommendations: string
  limitations: string
  unsuitableMaterialsNote: string
  sourceSnapshot: Record<string, unknown>
  calculationVersions: Record<string, string>
  preparedByName: string | null
  reviewedByName: string | null
  approvedByName: string | null
  createdAt: string
  updatedAt: string
  submittedAt: string | null
  reviewedAt: string | null
  approvedAt: string | null
  reviews?: EngineeringAssessmentReviewRecord[]
}

export interface EngineeringAnalysisWorkspaceData {
  projectId: number
  projectReference: string
  projectName: string
  projectType: string
  approvedOnly: boolean
  selectedSpecificationSetId: number | null
  filters: {
    locationId: number | null
    sampleId: number | null
    materialCategory: AnalysisMaterialCategory | null
  }
  availableSpecificationSets: SpecificationSetRecord[]
  counts: {
    totalLabTests: number
    approvedLabTests: number
    unapprovedLabTests: number
    totalFieldTests: number
    approvedFieldTests: number
    unapprovedFieldTests: number
    totalSamples: number
    totalLocations: number
  }
  locations: ProjectLocationGroup[]
  samples: ProjectSampleGroup[]
  categories: MaterialCategorySummary[]
  allFlags: DataQualityFlag[]
  assessments: EngineeringAssessmentRecord[]
  calculationVersions: CalculationVersionRecord[]
  projectAssessment: ProjectWideAssessmentData
}

/* ----------------------------- Modules B & C: Fine & Coarse Aggregate Analysis ----------------------------- */

export interface AggregateSurfaceMoistureState {
  moisturePct: number | null
  waterAbsorptionPct: number | null
  freeSurfaceMoisturePct: number | null
  stateLabel: 'WET_FREE_MOISTURE' | 'ABSORPTIVE_DRY' | 'NEAR_SSD' | 'INSUFFICIENT_DATA'
  engineeringNote: string
}

export interface FineAggregateSampleRow {
  sampleId: number
  sampleReference: string
  locationName: string | null
  source: string | null
  materialDescription: string | null
  // Grading
  sieveTestId: number | null
  sieveTestRef: string | null
  finenessModulus: number | null
  fmDescriptor: string
  pctPassing475: number | null
  pctPassing236: number | null
  pctPassing118: number | null
  pctPassing060: number | null
  pctPassing030: number | null
  pctPassing015: number | null
  pctPassing0075: number | null
  massLossPct: number | null
  cu: number | null
  cc: number | null
  worksheetSpecTitle: string | null
  worksheetSpecCompliant: boolean | null
  envelopeStatus: ComplianceStatus
  sieveCurve: { sieveSizeMm: number; pctPassing: number; lowerLimitPct?: number | null; upperLimitPct?: number | null }[]
  // Fines (< 75 µm & < 0.063 mm)
  siltClayTestId: number | null
  siltClayRef: string | null
  siltClayPct75Um: number | null
  passing0063TestId: number | null
  passing0063Ref: string | null
  pctPassing0063: number | null
  pctRetained0063: number | null
  passing0063SpecPass: boolean | null
  // Physical (SG, Absorption, Moisture, Bulking)
  sgTestId: number | null
  sgRef: string | null
  bulkSgOd: number | null
  bulkSgSsd: number | null
  apparentSg: number | null
  waterAbsorptionPct: number | null
  moistureTestId: number | null
  moistureRef: string | null
  moisturePct: number | null
  moistureState: AggregateSurfaceMoistureState
  bulkingTestId: number | null
  bulkingRef: string | null
  bulkingPct: number | null
  // Chemical / Organic
  organicTestId: number | null
  organicRef: string | null
  organicColour: string | null
  organicConclusion: string | null
  organicStandardRef: string | null
  organicComplianceStatus: ComplianceStatus
  // Compliance summary
  specPassCount: number
  specFailCount: number
  overallStatus: ComplianceStatus
}

export interface FineAggregateAnalysisData {
  engineVersion: string
  samples: FineAggregateSampleRow[]
  envelopeEvaluations: GradingEnvelopeEvaluation[]
  unavailableTestsNote: string
  engineeringNotes: string[]
}

export interface CoarseAggregateSampleRow {
  sampleId: number
  sampleReference: string
  locationName: string | null
  source: string | null
  materialDescription: string | null
  // Grading
  sieveTestId: number | null
  sieveTestRef: string | null
  observedNominalMaxMm: number | null
  pctPassing75Um: number | null
  massLossPct: number | null
  cu: number | null
  cc: number | null
  worksheetSpecTitle: string | null
  worksheetSpecCompliant: boolean | null
  envelopeStatus: ComplianceStatus
  sieveCurve: { sieveSizeMm: number; pctPassing: number; lowerLimitPct?: number | null; upperLimitPct?: number | null }[]
  // Physical (SG, Absorption, Moisture, Bulk Density & Voids)
  sgTestId: number | null
  sgRef: string | null
  sgMethod: string | null
  bulkSgOd: number | null
  bulkSgSsd: number | null
  apparentSg: number | null
  waterAbsorptionPct: number | null
  moistureTestId: number | null
  moistureRef: string | null
  moisturePct: number | null
  moistureState: AggregateSurfaceMoistureState
  bulkDensityTestId: number | null
  bulkDensityRef: string | null
  roddedBulkDensityKgM3: number | null
  roddedBulkDensityMgM3: number | null
  roddedVoidsPct: number | null
  looseBulkDensityKgM3: number | null
  looseVoidsPct: number | null
  // Shape (FI / EI)
  flakinessTestId: number | null
  flakinessRef: string | null
  flakinessIndexPct: number | null
  elongationTestId: number | null
  elongationRef: string | null
  elongationIndexPct: number | null
  combinedShapeIndexPct: number | null
  // Mechanical Strength
  acvTestId: number | null
  acvRef: string | null
  acvPct: number | null
  aivTestId: number | null
  aivRef: string | null
  aivPct: number | null
  tfvTestId: number | null
  tfvRef: string | null
  tfvDryKn: number | null
  tfvSoakedKn: number | null
  tfvWetDryRatioPct: number | null
  tfvDryPass: boolean | null
  tfvSoakedPass: boolean | null
  tfvWetDryPass: boolean | null
  laTestId: number | null
  laRef: string | null
  laGrading: string | null
  laRevolutions: number | null
  laAbrasionLossPct: number | null
  // Compliance summary
  specPassCount: number
  specFailCount: number
  overallStatus: ComplianceStatus
}

export interface CoarseAggregateAnalysisData {
  engineVersion: string
  samples: CoarseAggregateSampleRow[]
  envelopeEvaluations: GradingEnvelopeEvaluation[]
  unavailableTestsNote: string
  engineeringNotes: string[]
}

/* ----------------------------- Modules D & E: Concrete & Cement Analysis ----------------------------- */

export type ConcreteTargetSource = 'SPECIMEN_REQUIRED' | 'TEST_TARGET' | 'SPECIFICATION_SET' | 'NOT_CONFIGURED'

export interface ConcreteSpecimenAnalysisRow {
  testId: number
  testReference: string
  testStatus: TestWorkflowStatus
  sampleId: number | null
  sampleReference: string | null
  locationName: string | null
  concreteGrade: string
  mixLabel: string
  castingDate: string
  testingDate: string
  ageDays: number | null
  curingCondition: string
  cubeId: string
  sizeLabel: string
  failureLoadKn: number
  compressiveStrengthMpa: number
  densityKgM3: number | null
  failureMode: string
  targetStrengthMpa: number | null
  targetSource: ConcreteTargetSource
  pctOfTarget: number | null
  isLowStrength: boolean
  lowStrengthReasons: string[]
  complianceStatus: ComplianceStatus
}

export interface ConcreteBatchSummaryRow {
  testId: number
  testReference: string
  testStatus: TestWorkflowStatus
  sampleReference: string | null
  locationName: string | null
  concreteGrade: string
  mixLabel: string
  castingDate: string
  testingDate: string
  ageDays: number | null
  curingCondition: string
  specimenCount: number
  averageStrengthMpa: number | null
  minStrengthMpa: number | null
  maxStrengthMpa: number | null
  stdDevMpa: number | null
  spreadPct: number | null
  averageDensityKgM3: number | null
  targetStrengthMpa: number | null
  targetSource: ConcreteTargetSource
  passedCount: number
  failedCount: number
  highSpreadFlag: boolean
  complianceStatus: ComplianceStatus
}

export interface ConcreteAgeDevelopmentPoint {
  ageDays: number
  specimenCount: number
  averageStrengthMpa: number
  minStrengthMpa: number
  maxStrengthMpa: number
  targetStrengthMpa: number | null
}

export interface ConcreteAgeDevelopmentSeries {
  concreteGrade: string
  points: ConcreteAgeDevelopmentPoint[]
}

export interface ConcreteGradeSummaryRow {
  concreteGrade: string
  batchCount: number
  specimenCount: number
  averageStrengthMpa: number | null
  minStrengthMpa: number | null
  maxStrengthMpa: number | null
  averageDensityKgM3: number | null
  lowStrengthCount: number
  agesTestedDays: number[]
}

export interface ReboundHammerAnalysisRow {
  testId: number
  testReference: string
  testStatus: TestWorkflowStatus
  locationName: string
  testDate: string | null
  concreteElementId: string
  testLocationNote: string
  hammerSerialNo: string
  calibrationDate: string | null
  orientation: string
  orientationCorrection: number
  count: number
  rawMean: number | null
  rawMedian: number | null
  minReading: number | null
  maxReading: number | null
  stdDev: number | null
  outlierCount: number
  governingReboundIndex: number | null
  correctedReboundNumber: number | null
  highVariabilityFlag: boolean
  specComplianceStatus: ComplianceStatus
  disclaimer: string
}

export interface ConcreteAnalysisData {
  engineVersion: string
  specimens: ConcreteSpecimenAnalysisRow[]
  batches: ConcreteBatchSummaryRow[]
  gradeSummaries: ConcreteGradeSummaryRow[]
  strengthDevelopment: ConcreteAgeDevelopmentSeries[]
  lowStrengthSpecimens: ConcreteSpecimenAnalysisRow[]
  reboundHammerSummaries: ReboundHammerAnalysisRow[]
  densityStats: {
    count: number
    minKgM3: number | null
    avgKgM3: number | null
    maxKgM3: number | null
    outlierCount: number
  }
  structuralAdequacyDisclaimer: string
  unavailableTestsNote: string
  engineeringNotes: string[]
}

export interface CementPlannedPropertyDescriptor {
  parameter: string
  typicalUnits: string
  referenceStandards: string
  moduleStatus: 'NOT_YET_CONFIGURED'
}

export interface CementModuleReadiness {
  status: 'AWAITING_TEST_MODULES'
  supportedParameters: CementPlannedPropertyDescriptor[]
  architectureNote: string
}

/* ----------------------------- Modules F & G: Road Base/Sub-base, Bituminous & Other Construction Materials ----------------------------- */

export interface RoadLayerSampleRow {
  sampleId: number
  sampleReference: string
  locationName: string | null
  depthRange: string
  materialDescription: string
  materialNature: 'NATURAL_GRAVEL_SOIL' | 'CRUSHED_STONE_AGGREGATE' | 'COMPOSITE'
  // Gradation & Plasticity
  gradingModulus: number | null
  finesPct: number | null
  liquidLimitPct: number | null
  plasticityIndexPct: number | null
  linearShrinkagePct: number | null
  plasticModulus: number | null
  shrinkageProduct: number | null
  uscsSymbol: string | null
  aashtoSymbol: string | null
  // Compaction & CBR Bearing
  mddMgM3: number | null
  omcPct: number | null
  cbrSoaked: boolean | null
  cbrReportedPct: number | null
  cbr95MddPct: number | null
  cbr98MddPct: number | null
  maxSwellPct: number | null
  // Crushed Stone Strength & Shape
  acvPct: number | null
  aivPct: number | null
  tfvDryKn: number | null
  tfvSoakedKn: number | null
  tfvWetDryRatioPct: number | null
  laAbrasionLossPct: number | null
  flakinessIndexPct: number | null
  // Traceability & Compliance
  testRefs: { testId: number; testReference: string; testTypeCode: string }[]
  specPassCount: number
  specFailCount: number
  overallStatus: ComplianceStatus
  observations: string[]
}

export interface RoadAlignmentPointRow {
  locationName: string
  fdtPointCount: number
  meanCompactionPct: number | null
  minCompactionPct: number | null
  fdtFailCount: number
  dcpPointCount: number
  avgDpiMmPerBlow: number | null
  minCorrelatedCbrPct: number | null
}

export interface RoadMaterialsAnalysisData {
  engineVersion: string
  samples: RoadLayerSampleRow[]
  alignmentPoints: RoadAlignmentPointRow[]
  engineeringNotes: string[]
  disclaimer: string
}

export interface ModuleReadinessParameter {
  parameter: string
  typicalUnits: string
  referenceStandards: string
  moduleStatus: 'NOT_YET_CONFIGURED'
}

export interface ModuleReadinessDescriptor {
  moduleTitle: string
  status: 'AWAITING_TEST_MODULES'
  supportedParameters: ModuleReadinessParameter[]
  architectureNote: string
}

export interface OtherMaterialCategoryDescriptor {
  name: string
  typicalTests: string
  applicableStandards: string
  status: 'COVERED_BY_ROAD_AND_SOIL_MODULES' | 'NO_LAB_MODULE_YET'
}

export interface OtherMaterialsReadinessData {
  status: 'AWAITING_TEST_MODULES'
  categories: OtherMaterialCategoryDescriptor[]
  tracedUnclassifiedSamples: {
    sampleId: number
    sampleReference: string
    sampleType: string
    locationName: string | null
    depthRange: string
    description: string
  }[]
  architectureNote: string
}

/* ----------------------------- Stage 7: Project-Wide Engineering Assessment & Reporting Payload ----------------------------- */

export interface ProjectLocationComparisonRow {
  locationId: number | null
  locationName: string
  boreholeCount: number
  shallowestGroundwaterM: number | null
  sampleCount: number
  totalTests: number
  approvedTests: number
  uscsSymbols: string[]
  aashtoSymbols: string[]
  cbrRangePct: string | null
  fdtMeanCompactionPct: number | null
  dcpAvgDpiMmPerBlow: number | null
  faFmRange: string | null
  caAcvRange: string | null
  concreteMeanMpa: number | null
  concreteLowStrengthCount: number
  passCount: number
  failCount: number
  warningCount: number
  notConfiguredCount: number
  attentionLevel: 'ATTENTION_REQUIRED' | 'REVIEW' | 'SATISFACTORY' | 'PENDING_SPECS'
}

export interface ProjectMaterialComplianceRow {
  category: AnalysisMaterialCategory
  label: string
  testCount: number
  approvedTestCount: number
  sampleCount: number
  locationCount: number
  passCount: number
  failCount: number
  warningCount: number
  notConfiguredCount: number
  flagCount: number
  latestAssessmentStatus: AssessmentStatus | 'NONE'
}

export interface CrossLocationVariationRow {
  id: string
  materialCategory: AnalysisMaterialCategory
  parameterLabel: string
  unit: string
  sampleCount: number
  minValue: number
  maxValue: number
  meanValue: number
  spreadPct: number | null
  minLocation: string
  maxLocation: string
  highVariationFlag: boolean
  note: string
}

export interface UnsuitableMaterialFlag {
  id: string
  severity: 'high' | 'medium'
  materialCategory: AnalysisMaterialCategory
  locationName: string
  sampleReference: string | null
  sourceTestId: number | null
  sourceTestCategory: 'LAB' | 'FIELD' | null
  sourceTestRef: string | null
  reason: string
  suggestedAction: string
}

export interface InvestigationGapItem {
  id: string
  severity: 'warning' | 'info'
  category: 'UNTESTED_SAMPLE' | 'MISSING_COMPANION_TEST' | 'UNAPPROVED_QA' | 'MISSING_SPECIFICATION' | 'MISSING_SITE_LOG'
  locationName: string | null
  reference: string
  message: string
}

export interface ProjectWideAssessmentData {
  engineVersion: string
  locationMatrix: ProjectLocationComparisonRow[]
  materialOverview: ProjectMaterialComplianceRow[]
  propertyVariations: CrossLocationVariationRow[]
  unsuitableMaterials: UnsuitableMaterialFlag[]
  investigationGaps: InvestigationGapItem[]
  preliminaryObservations: string[]
  nonCertificationDisclaimer: string
}

export interface EngineeringAnalysisReportPayload {
  generatedAt: string
  projectId: number
  projectReference: string
  projectName: string
  projectType: string
  approvedOnly: boolean
  selectedSpecificationSetName: string | null
  calculationVersions: CalculationVersionRecord[]
  materialSummaries: MaterialCategorySummary[]
  projectAssessment: ProjectWideAssessmentData
  selectedAssessment: EngineeringAssessmentRecord | null
  nonCertificationDisclaimer: string
}
