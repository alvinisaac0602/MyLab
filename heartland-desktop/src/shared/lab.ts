export * from './aggregates'

export type LabTestSubCategory = 'SOIL' | 'CONCRETE' | 'FINE_AGGREGATE' | 'COARSE_AGGREGATE'

export const LAB_TEST_TYPES = [
  'SIEVE_ANALYSIS',
  'ATTERBERG_LIMITS',
  'CBR',
  'CUBE_CRUSHING',
  'MOISTURE_CONTENT',
  'PROCTOR',
  'SPECIFIC_GRAVITY',
  'UCS',
  'FA_SIEVE_ANALYSIS',
  'FA_SPECIFIC_GRAVITY',
  'FA_MOISTURE_CONTENT',
  'FA_SILT_CLAY',
  'FA_PASSING_0063',
  'FA_BULKING',
  'FA_ORGANIC_IMPURITIES',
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
] as const

export type LabTestTypeCode = (typeof LAB_TEST_TYPES)[number]

export const IMPLEMENTED_LAB_TESTS = LAB_TEST_TYPES

export type ImplementedLabTestCode = (typeof IMPLEMENTED_LAB_TESTS)[number]

export const LAB_TEST_LABELS: Record<LabTestTypeCode, string> = {
  SIEVE_ANALYSIS: 'Sieve Analysis',
  ATTERBERG_LIMITS: 'Atterberg Limits',
  CBR: 'California Bearing Ratio (CBR)',
  CUBE_CRUSHING: 'Concrete Cube Crushing',
  MOISTURE_CONTENT: 'Moisture Content',
  PROCTOR: 'Proctor Compaction',
  SPECIFIC_GRAVITY: 'Specific Gravity',
  UCS: 'Unconfined Compressive Strength',
  FA_SIEVE_ANALYSIS: 'Fine Aggregate — Sieve Analysis (PSD)',
  FA_SPECIFIC_GRAVITY: 'Fine Aggregate — Specific Gravity & Water Absorption',
  FA_MOISTURE_CONTENT: 'Fine Aggregate — Moisture Content',
  FA_SILT_CLAY: 'Fine Aggregate — Silt & Clay (< 75 µm)',
  FA_PASSING_0063: 'Fine Aggregate — Passing & Retained 0.063 mm Sieve',
  FA_BULKING: 'Fine Aggregate — Bulking of Sand',
  FA_ORGANIC_IMPURITIES: 'Fine Aggregate — Organic Impurities',
  CA_SIEVE_ANALYSIS: 'Coarse Aggregate — Sieve Analysis (PSD)',
  CA_SPECIFIC_GRAVITY: 'Coarse Aggregate — Specific Gravity & Water Absorption',
  CA_ACV: 'Coarse Aggregate — Aggregate Crushing Value (ACV)',
  CA_AIV: 'Coarse Aggregate — Aggregate Impact Value (AIV)',
  CA_TFV: 'Coarse Aggregate — 10% Fines Value (TFV)',
  CA_FLAKINESS: 'Coarse Aggregate — Flakiness Index',
  CA_ELONGATION: 'Coarse Aggregate — Elongation Index',
  CA_LA_ABRASION: 'Coarse Aggregate — Los Angeles Abrasion',
  CA_MOISTURE_CONTENT: 'Coarse Aggregate — Moisture Content',
  CA_BULK_DENSITY_VOIDS: 'Coarse Aggregate — Bulk Density & Voids'
}

export const LAB_TEST_SUBCATEGORIES: Record<LabTestTypeCode, LabTestSubCategory> = {
  SIEVE_ANALYSIS: 'SOIL',
  ATTERBERG_LIMITS: 'SOIL',
  CBR: 'SOIL',
  CUBE_CRUSHING: 'CONCRETE',
  MOISTURE_CONTENT: 'SOIL',
  PROCTOR: 'SOIL',
  SPECIFIC_GRAVITY: 'SOIL',
  UCS: 'SOIL',
  FA_SIEVE_ANALYSIS: 'FINE_AGGREGATE',
  FA_SPECIFIC_GRAVITY: 'FINE_AGGREGATE',
  FA_MOISTURE_CONTENT: 'FINE_AGGREGATE',
  FA_SILT_CLAY: 'FINE_AGGREGATE',
  FA_PASSING_0063: 'FINE_AGGREGATE',
  FA_BULKING: 'FINE_AGGREGATE',
  FA_ORGANIC_IMPURITIES: 'FINE_AGGREGATE',
  CA_SIEVE_ANALYSIS: 'COARSE_AGGREGATE',
  CA_SPECIFIC_GRAVITY: 'COARSE_AGGREGATE',
  CA_ACV: 'COARSE_AGGREGATE',
  CA_AIV: 'COARSE_AGGREGATE',
  CA_TFV: 'COARSE_AGGREGATE',
  CA_FLAKINESS: 'COARSE_AGGREGATE',
  CA_ELONGATION: 'COARSE_AGGREGATE',
  CA_LA_ABRASION: 'COARSE_AGGREGATE',
  CA_MOISTURE_CONTENT: 'COARSE_AGGREGATE',
  CA_BULK_DENSITY_VOIDS: 'COARSE_AGGREGATE'
}

export const LAB_SUBCATEGORY_LABELS: Record<LabTestSubCategory, string> = {
  SOIL: 'Soils',
  CONCRETE: 'Concrete',
  FINE_AGGREGATE: 'Fine Aggregates',
  COARSE_AGGREGATE: 'Coarse Aggregates'
}

export const TEST_WORKFLOW_STATUSES = [
  'DRAFT',
  'SUBMITTED',
  'UNDER_REVIEW',
  'CORRECTION_REQUESTED',
  'APPROVED',
  'RELEASED'
] as const

export type TestWorkflowStatus = (typeof TEST_WORKFLOW_STATUSES)[number]

export const TEST_WORKFLOW_LABELS: Record<TestWorkflowStatus, string> = {
  DRAFT: 'Draft',
  SUBMITTED: 'Submitted',
  UNDER_REVIEW: 'Under review',
  CORRECTION_REQUESTED: 'Correction requested',
  APPROVED: 'Approved',
  RELEASED: 'Released'
}

export interface ValidationIssue {
  severity: 'error' | 'warning'
  field?: string
  message: string
}

/* ----------------------------- Raw Input Contracts ----------------------------- */

export interface MoistureTrialInput {
  containerId: string
  containerMassG: number
  wetSoilPlusContainerG: number
  drySoilPlusContainerG: number
}

export interface MoistureRawInput {
  trials: MoistureTrialInput[]
}

export interface SieveRowInput {
  sieveSizeMm: number
  massRetainedG: number
}

export interface SieveRawInput {
  totalDryMassG: number
  dryMassAfterWashingG?: number | null
  panMassG: number
  washingUsed: boolean
  sieves: SieveRowInput[]
  wetSoilBeforeSoakingLabel?: string
  wetSoilBeforeSoakingMassG?: number | null
  preSoakMoistureTrials?: MoistureTrialInput[]
}

export type AtterbergMethod = 'CONE_PENETROMETER' | 'CASAGRANDE'

export interface AtterbergConeReadingInput {
  initialDialMm: number
  finalDialMm: number
  containerId: string
  containerMassG: number
  wetSoilPlusContainerG: number
  drySoilPlusContainerG: number
}

export interface AtterbergConePointInput {
  readings: AtterbergConeReadingInput[]
}

export interface AtterbergLlTrialInput {
  containerId: string
  blows: number
  containerMassG: number
  wetSoilPlusContainerG: number
  drySoilPlusContainerG: number
}

export interface AtterbergRawInput {
  method?: AtterbergMethod
  nonPlastic: boolean
  llTrials: AtterbergLlTrialInput[]
  plTrials: MoistureTrialInput[]
  conePoints?: AtterbergConePointInput[]
  pctPassing425Um?: number | null
  mouldNo?: string
  initialLengthMm?: number | null
  finalLengthMm?: number | null
}

export type CbrMode = 'THREE_POINT' | 'SINGLE'

export interface CbrEffortSpecimenInput {
  label: string
  mouldNo: string
  mouldPlusWetSoilG: number
  mouldMassG: number
  mouldVolumeCm3: number
  initialSwellDialMm: number
  finalSwellDialMm: number
  afterSoakingMoisturePct?: number | null
  gaugeReadings: number[]
}

export interface CbrReadingInput {
  penetrationMm: number
  load: number
}

export interface CbrRawInput {
  mode?: CbrMode
  specimenId: string
  loadUnit: 'kN' | 'N'
  soaked: boolean
  soakingHours: number | null
  soakingDays?: number | null
  swellPct: number | null
  applyConcavityCorrection: boolean
  zeroOffsetMm: number
  readings: CbrReadingInput[]
  provingRingLabel?: string
  provingRingFactor?: number
  standardLoad25Kn?: number | null
  standardLoad50Kn?: number | null
  mddKgM3?: number | null
  omcPct?: number | null
  soilBatchMassG?: number | null
  airDryMoistureTrials?: MoistureTrialInput[]
  beforeSoakingMoistureTrials?: MoistureTrialInput[]
  penetrationsMm?: number[]
  specimens?: CbrEffortSpecimenInput[]
}

export interface CubeSpecimenInput {
  cubeId: string
  testItem?: string
  dateMade?: string
  dateTested?: string
  lengthMm: number
  widthMm: number
  heightMm: number
  massG: number | null
  failureLoadKn: number
  requiredStrengthMpa?: number | null
  failureMode: string
}

export interface CubeCrushingRawInput {
  certificateNo?: string
  sampleReceptionDate?: string
  reportIssueDate?: string
  sampler?: string
  quantityReceived?: string
  preparedBy?: string
  reviewedBy?: string
  approvedBy?: string
  concreteGrade: string
  targetStrengthMpa: number | null
  castingDate: string
  testingDate: string
  curingCondition: string
  specimens: CubeSpecimenInput[]
}

export interface ProctorPointInput {
  pointId: string
  waterAddedMl?: number | null
  containerId?: string
  wetSoilPlusMouldG: number
  moistureMode: 'DIRECT' | 'OVEN_DRY'
  directMoisturePct: number | null
  containerMassG: number | null
  wetSoilPlusContainerG: number | null
  drySoilPlusContainerG: number | null
}

export interface ProctorRawInput {
  compactionEffort: 'STANDARD' | 'MODIFIED'
  mouldVolumeCm3: number
  mouldMassG: number
  specificGravityGs: number | null
  points: ProctorPointInput[]
}

export interface SpecificGravityTrialInput {
  pycnometerId: string
  m1PycnometerEmptyG: number
  m2PycnometerDrySoilG: number
  m3PycnometerSoilWaterG: number
  m4PycnometerWaterG: number
  testTemperatureC: number | null
}

export interface SpecificGravityRawInput {
  trials: SpecificGravityTrialInput[]
}

export interface UcsReadingInput {
  deformationMm: number
  load: number
}

export interface UcsRawInput {
  specimenId: string
  diameterMm: number
  heightMm: number
  loadUnit: 'kN' | 'N'
  bulkDensityMgM3: number | null
  moistureContentPct: number | null
  readings: UcsReadingInput[]
}

import type {
  AggregateAcvRawInput,
  AggregateAivRawInput,
  AggregatePassing0063RawInput,
  AggregateTfvRawInput,
  AggregateMoistureRawInput,
  AggregateSieveRawInput,
  BulkDensityVoidsRawInput,
  CoarseAggSgRawInput,
  ElongationRawInput,
  FineAggSgRawInput,
  FlakinessRawInput,
  LaAbrasionRawInput,
  OrganicImpuritiesRawInput,
  SandBulkingRawInput,
  SiltClayRawInput
} from './aggregates'

export type LabRawInput =
  | MoistureRawInput
  | SieveRawInput
  | AtterbergRawInput
  | CbrRawInput
  | CubeCrushingRawInput
  | ProctorRawInput
  | SpecificGravityRawInput
  | UcsRawInput
  | AggregateSieveRawInput
  | FineAggSgRawInput
  | CoarseAggSgRawInput
  | AggregateMoistureRawInput
  | SiltClayRawInput
  | AggregatePassing0063RawInput
  | SandBulkingRawInput
  | OrganicImpuritiesRawInput
  | AggregateAcvRawInput
  | AggregateAivRawInput
  | AggregateTfvRawInput
  | FlakinessRawInput
  | ElongationRawInput
  | LaAbrasionRawInput
  | BulkDensityVoidsRawInput

/* ----------------------------- Calculated Results ----------------------------- */

export interface MoistureTrialResult {
  containerId: string
  waterMassG: number
  drySoilMassG: number
  moisturePct: number
}

export interface MoistureResult {
  trials: MoistureTrialResult[]
  averageMoisturePct: number | null
}

export interface SieveRowResult {
  sieveSizeMm: number
  massRetainedG: number
  cumMassRetainedG: number
  pctRetained: number
  cumPctRetained: number
  pctPassing: number
}

export interface SieveResult {
  totalDryMassG: number
  dryMassAfterWashingG: number | null
  washLossG: number
  wetSoilBeforeSoakingLabel?: string | null
  wetSoilBeforeSoakingMassG?: number | null
  preSoakMoistureTrials?: MoistureTrialResult[]
  averagePreSoakMoisturePct?: number | null
  initialDryMassBeforeSoakingG?: number | null
  panMassG: number
  sumMassG: number
  massLossG: number
  massLossPct: number
  gradingErrorPass: boolean
  panCumMassRetainedG: number
  panCumPctRetained: number
  panPctPassing: number
  gravelPct: number | null
  sandPct: number | null
  finesPct: number | null
  gradingModulus: number | null
  finenessModulus: number | null
  rows: SieveRowResult[]
  d10Mm: number | null
  d30Mm: number | null
  d60Mm: number | null
  cu: number | null
  cc: number | null
  curve: { sieveSizeMm: number; pctPassing: number }[]
}

export interface AtterbergLlPoint {
  containerId: string
  blows: number
  moisturePct: number
}

export interface AtterbergConePointResult {
  pointIndex: number
  readings: {
    containerId: string
    initialDialMm: number
    finalDialMm: number
    penetrationMm: number
    waterMassG: number
    drySoilMassG: number
    moisturePct: number
  }[]
  avgPenetrationMm: number
  avgMoisturePct: number
  fittedPenetrationMm: number | null
}

export interface AtterbergResult {
  method: AtterbergMethod
  nonPlastic: boolean
  llPoints: AtterbergLlPoint[]
  conePoints: AtterbergConePointResult[]
  plPoints: MoistureTrialResult[]
  liquidLimitPct: number | null
  plasticLimitPct: number | null
  plasticityIndexPct: number | null
  rSquared: number | null
  coneSlope: number | null
  coneIntercept: number | null
  pctPassing425Um: number | null
  mouldNo: string
  initialLengthMm: number | null
  finalLengthMm: number | null
  linearShrinkagePct: number | null
  plasticModulus: number | null
  shrinkageProduct: number | null
  uscsPlasticityClass: string | null
  classificationNote: string
  flowCurve: { blows: number; moisturePct: number; fittedPct: number }[]
}

export interface CbrCurvePoint {
  rawPenetrationMm: number
  correctedPenetrationMm: number
  loadKn: number
}

export interface CbrEffortSpecimenResult {
  label: string
  mouldNo: string
  wetSoilMassG: number
  bulkDensityKgM3: number | null
  dryDensityKgM3: number | null
  relativeCompactionPct: number | null
  afterSoakingMoisturePct?: number | null
  swellDiffMm: number
  swellPct: number
  loadAt25Kn: number | null
  loadAt50Kn: number | null
  cbr25Pct: number | null
  cbr50Pct: number | null
  reportedCbrPct: number | null
  governingPenetrationMm: 2.5 | 5.0 | null
  curve: CbrCurvePoint[]
}

export interface CbrCompactionTargetResult {
  pctMdd: number
  targetDryDensityKgM3: number
  cbrPct: number | null
  cbrPiecewisePct: number | null
  extrapolated: boolean
}

export interface CbrThreePointSummary {
  mddKgM3: number | null
  omcPct: number | null
  nmcPct: number | null
  slope: number | null
  intercept: number | null
  rSquared: number | null
  points: {
    label: string
    dryDensityKgM3: number
    moisturePct: number | null
    swellPct: number
    cbr25Pct: number
    cbr50Pct: number
    reportedCbrPct: number
  }[]
  targets: CbrCompactionTargetResult[]
}

export interface CbrResult {
  mode?: CbrMode
  specimenId: string
  standardRef25Kn: number
  standardRef50Kn: number
  provingRingFactor?: number
  airDryMoisturePct?: number | null
  beforeSoakingMoisturePct?: number | null
  waterToBeAddedMl?: number | null
  mddKgM3?: number | null
  omcPct?: number | null
  loadAt25Kn: number | null
  loadAt50Kn: number | null
  cbr25Pct: number | null
  cbr50Pct: number | null
  reportedCbrPct: number | null
  governingPenetrationMm: 2.5 | 5.0 | null
  curve: CbrCurvePoint[]
  specimens?: CbrEffortSpecimenResult[]
  threePointSummary?: CbrThreePointSummary | null
}

export interface CubeSpecimenResult {
  cubeId: string
  testItem?: string
  dateMade?: string
  dateTested?: string
  ageDays?: number | null
  sizeLabel?: string
  massG?: number | null
  loadedAreaMm2: number
  failureLoadKn: number
  compressiveStrengthMpa: number
  requiredStrengthMpa?: number | null
  status?: 'PASS' | 'FAIL' | null
  densityKgM3: number | null
  failureMode: string
}

export interface CubeCrushingResult {
  certificateNo?: string
  sampleReceptionDate?: string
  sampler?: string
  quantityReceived?: string
  concreteGrade: string
  targetStrengthMpa?: number | null
  ageDays: number | null
  specimens: CubeSpecimenResult[]
  averageStrengthMpa: number | null
  averageDensityKgM3?: number | null
  minStrengthMpa: number | null
  maxStrengthMpa: number | null
  spreadPct: number | null
  passedCount?: number
  failedCount?: number
  evaluatedCount?: number
  meetsTarget: boolean | null
}

export interface ProctorPointResult {
  pointId: string
  waterAddedMl?: number | null
  containerId?: string
  wetSoilMassG?: number
  moisturePct: number
  wetDensityMgM3: number
  wetDensityKgM3?: number
  dryDensityMgM3: number
  dryDensityKgM3?: number
  waterMassG?: number | null
  drySoilMassG?: number | null
  zavDryDensityMgM3: number | null
}

export interface ProctorResult {
  compactionEffort: 'STANDARD' | 'MODIFIED'
  points: ProctorPointResult[]
  mddMgM3: number | null
  mddKgM3?: number | null
  omcPct: number | null
  methodUsed: 'CURVE_PEAK' | 'QUADRATIC_FIT' | 'PEAK_MEASURED' | null
  fittedCurve: { moisturePct: number; fittedDryDensityMgM3: number; zavDryDensityMgM3: number | null }[]
}

export interface SpecificGravityTrialResult {
  pycnometerId: string
  drySoilMassG: number
  displacedWaterMassG: number
  specificGravity: number
}

export interface SpecificGravityResult {
  trials: SpecificGravityTrialResult[]
  averageGs: number | null
}

export interface UcsPointResult {
  deformationMm: number
  axialStrainPct: number
  correctedAreaMm2: number
  loadKn: number
  stressKpa: number
}

export interface UcsResult {
  specimenId: string
  initialAreaMm2: number
  hToDRatio: number
  peakStrengthKpa: number | null
  undrainedShearStrengthKpa: number | null
  strainAtFailurePct: number | null
  curve: UcsPointResult[]
}

export interface CalculationOutput<T = unknown> {
  engineVersion: string
  results: T
  units: Record<string, string>
  validation: ValidationIssue[]
}

/* ----------------------------- Persistence Records ----------------------------- */

export interface StandardEditionRecord {
  id: number
  standardId: number
  standardCode: string
  body: 'BS' | 'ASTM' | 'AASHTO' | 'EN' | 'PROJECT'
  standardTitle: string
  testTypeCode: string
  editionYear: string
  testMethod: string
  unitsSystem: string
  verificationStatus: 'VERIFIED' | 'AWAITING_VERIFICATION'
  referenceNotes: string
  apparatusNotes?: string
  specimenPrepNotes?: string
}

export interface LabTestSummary {
  id: number
  projectId: number
  projectReference: string
  projectName: string
  sampleId: number
  sampleReference: string
  locationId?: number | null
  locationName?: string | null
  boreholeReference?: string | null
  depthFromM?: number | null
  depthToM?: number | null
  sampleDescription?: string | null
  testTypeCode: LabTestTypeCode
  subCategory?: LabTestSubCategory
  testTypeName: string
  standardEditionId: number
  standardCode: string
  editionYear: string
  testMethod: string
  testReference: string
  testDate: string | null
  technicianId: number | null
  technicianName: string | null
  status: TestWorkflowStatus
  hasCurrentResult: boolean
  updatedAt: string
}

export interface LabMeasurementRecord {
  id: number
  labTestId: number
  revisionNo: number
  rawInput: LabRawInput
  enteredByName: string | null
  enteredAt: string
}

export interface LabResultRecord {
  id: number
  labTestId: number
  measurementId: number
  runNo: number
  calculationVersion: string
  standardCode: string
  editionYear: string
  results: unknown
  units: Record<string, string>
  validation: ValidationIssue[]
  isCurrent: boolean
  calculatedByName: string | null
  calculatedAt: string
}

export interface LinkedSievePassing425 {
  sieveTestId: number
  sieveTestReference: string
  locationName: string | null
  pctPassing425Um: number
  matchBasis: 'SAMPLE' | 'LOCATION_DEPTH' | 'LOCATION'
}

export interface LinkedProctorReference {
  proctorTestId: number
  proctorTestReference: string
  locationName: string | null
  mddKgM3: number
  omcPct: number
  compactionEffort: 'STANDARD' | 'MODIFIED'
  matchBasis: 'SAMPLE' | 'LOCATION_DEPTH' | 'LOCATION'
}

export interface LabTestDetail extends LabTestSummary {
  notes: string
  projectStatus: string
  measurements: LabMeasurementRecord[]
  resultsHistory: LabResultRecord[]
  linkedSievePassing425?: LinkedSievePassing425 | null
  linkedProctor?: LinkedProctorReference | null
}
