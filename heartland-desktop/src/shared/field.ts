import type { TestWorkflowStatus, ValidationIssue } from './lab'

export const FIELD_TEST_TYPES = ['SPT', 'DCP', 'FDT', 'REBOUND_HAMMER'] as const
export type FieldTestTypeCode = (typeof FIELD_TEST_TYPES)[number]

export const FIELD_TEST_LABELS: Record<FieldTestTypeCode, string> = {
  SPT: 'Standard Penetration Test (SPT)',
  DCP: 'Dynamic Cone Penetrometer (DCP)',
  FDT: 'Field Density Test (FDT)',
  REBOUND_HAMMER: 'Rebound Hammer'
}

export const REBOUND_ORIENTATIONS = [
  'HORIZONTAL',
  'UPWARD_90',
  'DOWNWARD_90',
  'UPWARD_45',
  'DOWNWARD_45'
] as const
export type ReboundOrientation = (typeof REBOUND_ORIENTATIONS)[number]

export const REBOUND_ORIENTATION_LABELS: Record<ReboundOrientation, string> = {
  HORIZONTAL: 'Horizontal (0°)',
  UPWARD_90: 'Upward (+90°)',
  DOWNWARD_90: 'Downward (-90°)',
  UPWARD_45: 'Upward (+45°)',
  DOWNWARD_45: 'Downward (-45°)'
}

/* ----------------------------- Raw Input Contracts ----------------------------- */

export interface SptRawInput {
  depthFromM: number
  seatingBlows: number
  seatingPenetrationMm: number
  increment1Blows: number
  increment1PenetrationMm: number
  increment2Blows: number
  increment2PenetrationMm: number
  groundwaterDepthM: number | null
  soilDescription: string
  hammerType: string
  energyRatioPct: number | null
  cbFactor: number | null
  csFactor: number | null
  crFactor: number | null
}

export interface DcpReadingInput {
  cumulativeBlows: number
  penetrationMm: number
}

export interface DcpRawInput {
  initialDepthMm: number
  soilProfileNotes: string
  includeEmpiricalCbrEstimate: boolean
  readings: DcpReadingInput[]
}

export interface FdtMoistureContainerInput {
  containerNo: string
  wetPlusContainerG: number | null
  dryPlusContainerG: number | null
  containerMassG: number | null
}

export interface FdtPointInput {
  pointId: string
  offsetFromClM?: number | null
  testDepthMm?: number | null
  trayNumber?: string
  massOfSandG: number
  massOfResidueG: number
  coneCorrectionMassG: number
  sandBulkDensityMgM3: number
  wetExcavatedSoilMassG: number
  omcPct?: number | null
  mddMgM3: number | null
  containers: FdtMoistureContainerInput[]
}

export interface FdtCalibrationInput {
  conePours: { trayNo?: string; beforeG: number; afterG: number }[]
  sandPours: { cylinderNo?: string; beforeG: number; afterG: number }[]
  canVolumeCm3: number
}

export interface FdtRawInput {
  labRefNo?: string
  materialDescription?: string
  structureLayer?: string
  testPosition?: string
  minCompactionSpecPct?: number | null
  remark?: string
  sandBulkDensityMgM3: number
  coneCorrectionMassG: number
  initialSandPlusCylinderMassG: number
  finalSandPlusCylinderMassG: number
  wetExcavatedSoilMassG: number
  moistureMode: 'DIRECT' | 'OVEN_DRY'
  directMoisturePct: number | null
  containerMassG: number | null
  wetSoilPlusContainerG: number | null
  drySoilPlusContainerG: number | null
  mddMgM3: number | null
  points?: FdtPointInput[]
  calibration?: FdtCalibrationInput
}

export interface ReboundHammerRawInput {
  concreteElementId: string
  testLocationNote: string
  hammerSerialNo: string
  calibrationDate: string | null
  orientation: ReboundOrientation
  orientationCorrection: number
  readings: number[]
}

export type FieldRawInput = SptRawInput | DcpRawInput | FdtRawInput | ReboundHammerRawInput

/* ----------------------------- Calculated Results ----------------------------- */

export interface SptResult {
  depthFromM: number
  depthToM: number
  seatingBlows: number
  seatingPenetrationMm: number
  testDrivePenetrationMm: number
  totalPenetrationMm: number
  measuredN: number | null
  refusal: boolean
  n60: number | null
  correctionApplied: boolean
  correctionNote: string
}

export interface DcpIntervalResult {
  fromDepthMm: number
  toDepthMm: number
  depthMidMm: number
  deltaBlows: number
  deltaPenetrationMm: number
  dpiMmPerBlow: number
  empiricalCbrEstimatePct: number | null
}

export interface DcpResult {
  totalBlows: number
  initialDepthMm: number
  finalDepthMm: number
  totalPenetrationMm: number
  averageDpiMmPerBlow: number | null
  includeEmpiricalCbrEstimate: boolean
  correlationNote: string
  intervals: DcpIntervalResult[]
  penetrationCurve: { cumulativeBlows: number; depthMm: number }[]
  dpiCurve: { depthMidMm: number; dpiMmPerBlow: number }[]
}

export interface FdtMoistureContainerResult {
  containerNo: string
  wetPlusContainerG: number | null
  dryPlusContainerG: number | null
  containerMassG: number | null
  waterMassG: number | null
  drySoilMassG: number | null
  moisturePct: number | null
}

export interface FdtPointResult {
  pointId: string
  offsetFromClM: number | null
  testDepthMm: number | null
  trayNumber: string
  massOfSandG: number
  massOfResidueG: number
  sandConeRingHoleG: number
  coneCorrectionMassG: number
  sandInHoleMassG: number | null
  sandBulkDensityMgM3: number
  holeVolumeCm3: number | null
  wetExcavatedSoilMassG: number
  wetDensityMgM3: number | null
  containers: FdtMoistureContainerResult[]
  averageMoisturePct: number | null
  omcPct: number | null
  dryDensityMgM3: number | null
  mddMgM3: number | null
  compactionPct: number | null
}

export interface FdtStatisticsResult {
  meanCompactionPct: number | null
  stdDevPct: number | null
  count: number
  studentT: number | null
  kFactor: number
  minSpecPct: number | null
  passingCriteriaPct: number | null
  status: 'PASSED' | 'FAILED' | null
}

export interface FdtResult {
  labRefNo?: string
  materialDescription?: string
  structureLayer?: string
  testPosition?: string
  minCompactionSpecPct?: number | null
  remark?: string
  sandInHoleMassG: number | null
  holeVolumeCm3: number | null
  wetDensityMgM3: number | null
  moistureContentPct: number | null
  dryDensityMgM3: number | null
  mddMgM3: number | null
  compactionPct: number | null
  points?: FdtPointResult[]
  statistics?: FdtStatisticsResult
}

export interface ReboundHammerResult {
  concreteElementId: string
  orientation: ReboundOrientation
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
  disclaimer: string
}

export interface FieldCalculationOutput<T = unknown> {
  engineVersion: string
  results: T
  units: Record<string, string>
  validation: ValidationIssue[]
}

/* ----------------------------- Persistence Records ----------------------------- */

export interface FieldTestSummary {
  id: number
  projectId: number
  projectReference: string
  projectName: string
  locationId: number
  locationName: string
  boreholeId: number | null
  boreholeReference: string | null
  testTypeCode: FieldTestTypeCode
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

export interface FieldMeasurementRecord {
  id: number
  fieldTestId: number
  revisionNo: number
  rawInput: FieldRawInput
  enteredByName: string | null
  enteredAt: string
}

export interface FieldResultRecord {
  id: number
  fieldTestId: number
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

export interface FieldTestDetail extends FieldTestSummary {
  notes: string
  projectStatus: string
  measurements: FieldMeasurementRecord[]
  resultsHistory: FieldResultRecord[]
}
