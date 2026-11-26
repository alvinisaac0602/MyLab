export const LAB_TEST_TYPES = [
  'SIEVE_ANALYSIS',
  'ATTERBERG_LIMITS',
  'CBR',
  'CUBE_CRUSHING',
  'MOISTURE_CONTENT',
  'PROCTOR',
  'SPECIFIC_GRAVITY',
  'UCS'
] as const

export type LabTestTypeCode = (typeof LAB_TEST_TYPES)[number]

export const IMPLEMENTED_LAB_TESTS = [
  'SIEVE_ANALYSIS',
  'ATTERBERG_LIMITS',
  'CBR',
  'CUBE_CRUSHING',
  'MOISTURE_CONTENT',
  'PROCTOR',
  'SPECIFIC_GRAVITY',
  'UCS'
] as const

export type ImplementedLabTestCode = (typeof IMPLEMENTED_LAB_TESTS)[number]

export const LAB_TEST_LABELS: Record<LabTestTypeCode, string> = {
  SIEVE_ANALYSIS: 'Sieve Analysis',
  ATTERBERG_LIMITS: 'Atterberg Limits',
  CBR: 'California Bearing Ratio (CBR)',
  CUBE_CRUSHING: 'Concrete Cube Crushing',
  MOISTURE_CONTENT: 'Moisture Content',
  PROCTOR: 'Proctor Compaction',
  SPECIFIC_GRAVITY: 'Specific Gravity',
  UCS: 'Unconfined Compressive Strength'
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
  lengthMm: number
  widthMm: number
  heightMm: number
  massG: number | null
  failureLoadKn: number
  failureMode: string
}

export interface CubeCrushingRawInput {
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

export type LabRawInput =
  | MoistureRawInput
  | SieveRawInput
  | AtterbergRawInput
  | CbrRawInput
  | CubeCrushingRawInput
  | ProctorRawInput
  | SpecificGravityRawInput
  | UcsRawInput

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

export interface CbrResult {
  mode?: CbrMode
  specimenId: string
  standardRef25Kn: number
  standardRef50Kn: number
  provingRingFactor?: number
  airDryMoisturePct?: number | null
  beforeSoakingMoisturePct?: number | null
  waterToBeAddedMl?: number | null
  loadAt25Kn: number | null
  loadAt50Kn: number | null
  cbr25Pct: number | null
  cbr50Pct: number | null
  reportedCbrPct: number | null
  governingPenetrationMm: 2.5 | 5.0 | null
  curve: CbrCurvePoint[]
  specimens?: CbrEffortSpecimenResult[]
}

export interface CubeSpecimenResult {
  cubeId: string
  loadedAreaMm2: number
  failureLoadKn: number
  compressiveStrengthMpa: number
  densityKgM3: number | null
  failureMode: string
}

export interface CubeCrushingResult {
  concreteGrade: string
  ageDays: number | null
  specimens: CubeSpecimenResult[]
  averageStrengthMpa: number | null
  minStrengthMpa: number | null
  maxStrengthMpa: number | null
  spreadPct: number | null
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
  methodUsed: 'QUADRATIC_FIT' | 'PEAK_MEASURED' | null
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
}

export interface LabTestSummary {
  id: number
  projectId: number
  projectReference: string
  projectName: string
  sampleId: number
  sampleReference: string
  testTypeCode: LabTestTypeCode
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

export interface LabTestDetail extends LabTestSummary {
  notes: string
  projectStatus: string
  measurements: LabMeasurementRecord[]
  resultsHistory: LabResultRecord[]
}
