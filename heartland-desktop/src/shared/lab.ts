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
  'MOISTURE_CONTENT'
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
  panMassG: number
  washingUsed: boolean
  sieves: SieveRowInput[]
}

export interface AtterbergLlTrialInput {
  containerId: string
  blows: number
  containerMassG: number
  wetSoilPlusContainerG: number
  drySoilPlusContainerG: number
}

export interface AtterbergRawInput {
  nonPlastic: boolean
  llTrials: AtterbergLlTrialInput[]
  plTrials: MoistureTrialInput[]
}

export interface CbrReadingInput {
  penetrationMm: number
  load: number
}

export interface CbrRawInput {
  specimenId: string
  loadUnit: 'kN' | 'N'
  soaked: boolean
  soakingHours: number | null
  swellPct: number | null
  applyConcavityCorrection: boolean
  zeroOffsetMm: number
  readings: CbrReadingInput[]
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

export type LabRawInput =
  | MoistureRawInput
  | SieveRawInput
  | AtterbergRawInput
  | CbrRawInput
  | CubeCrushingRawInput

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
  pctRetained: number
  cumPctRetained: number
  pctPassing: number
}

export interface SieveResult {
  totalDryMassG: number
  panMassG: number
  sumMassG: number
  massLossG: number
  massLossPct: number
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

export interface AtterbergResult {
  nonPlastic: boolean
  llPoints: AtterbergLlPoint[]
  plPoints: MoistureTrialResult[]
  liquidLimitPct: number | null
  plasticLimitPct: number | null
  plasticityIndexPct: number | null
  rSquared: number | null
  uscsPlasticityClass: string | null
  classificationNote: string
  flowCurve: { blows: number; moisturePct: number; fittedPct: number }[]
}

export interface CbrCurvePoint {
  rawPenetrationMm: number
  correctedPenetrationMm: number
  loadKn: number
}

export interface CbrResult {
  specimenId: string
  standardRef25Kn: number
  standardRef50Kn: number
  loadAt25Kn: number | null
  loadAt50Kn: number | null
  cbr25Pct: number | null
  cbr50Pct: number | null
  reportedCbrPct: number | null
  governingPenetrationMm: 2.5 | 5.0 | null
  curve: CbrCurvePoint[]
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
  testTypeCode: LabTestTypeCode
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
