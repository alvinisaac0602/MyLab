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

export const SPT_DOC_META = {
  docNo: 'HLE/TF/FD/06',
  revNo: '01',
  issueNo: '1',
  section: 'Test Forms',
  effectiveDate: '2025-05-01',
  revisionDate: '2030-04-30',
  title: 'STANDARD PENETRATION TEST - ASTM D1586',
  subtitle: 'Analysis of Bearing Capacity from Standard Penetration Test'
} as const

export const SPT_FOUNDATION_WIDTHS = [1, 2, 3, 4, 5, 6, 7] as const
export type SptFoundationWidth = (typeof SPT_FOUNDATION_WIDTHS)[number]

export interface SptExcelRowInput {
  bhNo?: string
  depthFromM: number
  depthToM: number
  blowsText: string
  measuredN?: number | null
  soilConsistency?: string
  cn?: number
  eta1?: number
  eta2?: number
  eta3?: number
  eta4?: number
}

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
  // Heartland Excel-Format Enhancements (HLE/TF/FD/06)
  entryMode?: 'HEARTLAND_EXCEL' | 'LEGACY'
  bhNo?: string
  projectTitle?: string
  clientName?: string
  clientContact?: string
  clientAddress?: string
  location?: string
  testingDate?: string
  technicianName?: string
  qualityManagerName?: string
  excelRows?: SptExcelRowInput[]
}

export const DCP_DOC_META = {
  docNo: 'HEL/TF/FLD-DCP/03',
  bcDocNo: 'HLE/TF/S/1-1',
  plotDocNo: 'HLE/TF/S/1-0',
  revNo: '2',
  issueNo: '3',
  effectiveDate: '2025-05-01',
  revisionDate: '2030-04-30',
  title: 'DYNAMIC CONE PENETRATION TEST (Leonald Fernell & co)',
  bcTitle: 'EVALUATION OF BEARING CAPACITIES USING DCP DATA'
} as const

export type DcpCbrCorrelation = 'HEARTLAND_TRL' | 'ASTM_USACE'

export interface DcpReadingInput {
  cumulativeBlows: number
  penetrationMm: number
}

export interface DcpExcelRowInput {
  blows: number
  scaleReadingMm: number
  rodExtended?: boolean
}

export interface DcpBearingOverrideInput {
  depthM: number
  penetrationIndexMmPerBlow: number
}

export interface DcpPointInput {
  pointId?: string
  testPoint: string
  soilProfileNotes: string
  weather?: string
  technicianName?: string
  zeroReadingMm: number
  testStartDepthM: number
  rodExtensionOffsetMm: number
  cbrCorrelation?: DcpCbrCorrelation
  bearingIntervalM?: number
  bearingFactorOfSafety?: number
  excelRows: DcpExcelRowInput[]
  bearingOverrides?: DcpBearingOverrideInput[]
}

export interface DcpRawInput {
  initialDepthMm: number
  soilProfileNotes: string
  includeEmpiricalCbrEstimate: boolean
  readings: DcpReadingInput[]
  entryMode?: 'HEARTLAND_EXCEL' | 'LEGACY'
  testPoint?: string
  weather?: string
  technicianName?: string
  analystName?: string
  qualityManagerName?: string
  zeroReadingMm?: number
  testStartDepthM?: number
  rodExtensionOffsetMm?: number
  cbrCorrelation?: DcpCbrCorrelation
  bearingIntervalM?: number
  bearingFactorOfSafety?: number
  excelRows?: DcpExcelRowInput[]
  bearingOverrides?: DcpBearingOverrideInput[]
  points?: DcpPointInput[]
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

export interface FdtTrayCalibrationInput {
  trayNumber: string
  sandBulkDensityMgM3: number | null
  coneCorrectionMassG?: number | null
}

/** Normalizes tray identifiers such as "1", "Tray 1", or "TRAY 1" into a canonical key ("TRAY 1"). */
export function normalizeFdtTrayKey(tray?: string | null): string {
  const raw = (tray ?? '').trim().replace(/\s+/g, ' ').toUpperCase()
  if (!raw) return ''
  if (/^\d+$/.test(raw)) return `TRAY ${raw}`
  const m = /^TRAY\s*(\d+)$/.exec(raw)
  if (m) return `TRAY ${m[1]}`
  return raw
}

export interface FdtRawInput {
  certificateNo?: string
  reportIssueDate?: string
  preparedBy?: string
  reviewedBy?: string
  approvedBy?: string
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
  trayCalibrations?: FdtTrayCalibrationInput[]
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

export interface SptKdResultItem {
  kd: number
  actualKd: number
  qn: number
}

export interface SptExcelRowResult {
  rowIndex: number
  bhNo: string
  depthFromM: number
  depthToM: number
  blowsText: string
  seatingBlows: number | null
  driveBlows1: number | null
  driveBlows2: number | null
  measuredN: number
  isRefusal: boolean
  soilConsistency: string
  cn: number
  eta1: number
  eta2: number
  eta3: number
  eta4: number
  cer: number
  n55: number
  // Allowable Bearing Capacity (Qall, kPa) per foundation width B = 1..7 m
  qall: Record<number, number>
  // Depth-adjusted Kd & Qn analysis per width B = 1..7 m
  kdAnalysis: Record<number, SptKdResultItem>
}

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
  // Heartland Excel-Format Enhancements (HLE/TF/FD/06)
  excelRows?: SptExcelRowResult[]
  boreholeCount?: number
  minQallKpa?: number | null
  maxQallKpa?: number | null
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

export interface DcpExcelRowResult {
  rowIndex: number
  blows: number
  totalBlows: number
  scaleReadingMm: number
  rodExtended: boolean
  readingMm: number
  depthCorrectedMm: number
  incrementalRateMmPerBlow: number | null
  cumulativeRateMmPerBlow: number | null
  cbrPct: number | null
}

export interface DcpBearingCapacityRow {
  depthM: number
  penetrationIndexMmPerBlow: number
  isManualOverride: boolean
  sourceRowIndex: number | null
  approxNValue: number
  ucsQuKpa: number
  undrainedCohesionCuKpa: number
  ultimateBearingKpa: number
  allowableBearingKpa: number
}

export interface DcpBearingSummary {
  intervalM: number
  factorOfSafety: number
  minAllowableKpa: number | null
  maxAllowableKpa: number | null
}

export interface DcpPointResult {
  pointId: string
  testPoint: string
  soilProfileNotes: string
  weather: string
  technicianName: string
  totalBlows: number
  initialDepthMm: number
  finalDepthMm: number
  totalPenetrationMm: number
  averageDpiMmPerBlow: number | null
  cbrCorrelation: DcpCbrCorrelation
  zeroReadingMm: number
  testStartDepthM: number
  rodExtensionOffsetMm: number
  intervals: DcpIntervalResult[]
  penetrationCurve: { cumulativeBlows: number; depthMm: number }[]
  dpiCurve: { depthMidMm: number; dpiMmPerBlow: number }[]
  excelRows: DcpExcelRowResult[]
  cbrStepCurve: { depthMm: number; cbrPct: number }[]
  bearingCapacity: DcpBearingCapacityRow[]
  bearingSummary: DcpBearingSummary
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
  cbrCorrelation?: DcpCbrCorrelation
  zeroReadingMm?: number
  testStartDepthM?: number
  rodExtensionOffsetMm?: number
  excelRows?: DcpExcelRowResult[]
  cbrStepCurve?: { depthMm: number; cbrPct: number }[]
  bearingCapacity?: DcpBearingCapacityRow[]
  bearingSummary?: DcpBearingSummary
  points?: DcpPointResult[]
}

export interface DcpProjectSummaryItem {
  id: number
  pointId?: string
  testReference: string
  testPoint: string
  locationName: string
  testDate: string | null
  status: TestWorkflowStatus
  soilDescription: string
  zeroReadingMm: number
  testStartDepthM: number
  totalBlows: number
  finalDepthMm: number
  averageDpiMmPerBlow: number | null
  bearingCapacity: DcpBearingCapacityRow[]
  bearingSummary: DcpBearingSummary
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
