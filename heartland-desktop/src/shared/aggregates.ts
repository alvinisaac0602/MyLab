import type { MoistureTrialInput, SieveRowInput } from './lab'

export const AGG_SG_DOC_META = {
  formCode: 'HEL/TF/2-B',
  title: 'SPECIFIC GRAVITY & WATER ABSORPTION',
  standard: 'BS EN 1097-6:2013',
  legacyStandard: 'BS 812: Part 2: 1975',
  astmStandard: 'ASTM C127',
  section: 'TEST FORMS',
  revNo: '2',
  issueNo: '3',
  effectiveDate: '2025-05-01',
  revisionDate: '2030-04-30',
  approvedBy: 'Eng. Lawrence Ojambo'
} as const

export const AGG_SHAPE_DOC_META = {
  formCode: 'HEL/TF/2-E',
  title: 'FLAKINESS INDEX (FI) & ELONGATION INDEX (EI)',
  standardFi: 'BS 812: 105.1: 1989',
  standardEi: 'BS 812: 105.2: 1990',
  section: 'TEST FORMS',
  revNo: '2',
  issueNo: '3',
  effectiveDate: '2025-05-01',
  revisionDate: '2030-04-30',
  approvedBy: 'Eng. Lawrence Ojambo'
} as const

export const AGG_AIV_DOC_META = {
  formCode: 'HEL/TF/2-G',
  title: 'AGGREGATE IMPACT VALUE (A.I.V)',
  standard: 'BS 812: Part 112: 1990 (Form Ref: BS 812 PART 110:1990)',
  section: 'TEST FORMS',
  revNo: '2',
  issueNo: '3',
  effectiveDate: '2025-05-01',
  revisionDate: '2030-04-30',
  massBalanceLimitG: 1,
  approvedBy: 'Eng. Lawrence Ojambo'
} as const

export const AGG_TFV_DOC_META = {
  formCode: 'HEL/TF/2-F',
  title: "DETERMINATION OF AGGREGATE'S 10% FINES VALUE DRY AND SOAKED",
  standard: 'BS 812: Part 111: 1990 (Form Ref: BS 812 PART 111:112:1990)',
  section: 'TEST FORMS',
  revNo: '2',
  issueNo: '3',
  effectiveDate: '2025-05-01',
  revisionDate: '2030-04-30',
  minFinesPct: 7.5,
  maxFinesPct: 12.5,
  defaultMinTfvKn: 110,
  defaultMinWetDryPct: 75,
  approvedBy: 'Eng. Lawrence Ojambo'
} as const

export const AGG_FA_SIEVE_DOC_META = {
  formCode: 'HEL/TF/3-A',
  title: 'PARTICLE SIZE DISTRIBUTION',
  standard: 'BS EN 933-1:2012',
  specStandard: 'BS 882:1992',
  section: 'TEST FORMS',
  revNo: '2',
  issueNo: '3',
  effectiveDate: '2025-05-01',
  revisionDate: '2030-04-30',
  approvedBy: 'Eng. Lawrence Ojambo'
} as const

export const AGG_FA_SG_DOC_META = {
  formCode: 'HEL/TF/3-B',
  title: 'SPECIFIC GRAVITY & WATER ABSORPTION',
  standard: 'AASHTO T 84',
  formStandardLabel: 'ASSHTO: T84',
  astmStandard: 'ASTM C128',
  bsStandard: 'BS EN 1097-6:2022',
  section: 'TEST FORMS',
  revNo: '2',
  issueNo: '3',
  effectiveDate: '2025-05-01',
  revisionDate: '2030-04-30',
  approvedBy: 'Eng. Lawrence Ojambo'
} as const

export const AGG_FA_PASSING_0063_DOC_META = {
  formCode: 'HEL/TF/3-D',
  title: 'RETAINED AND PASSING 0.063mm SIEVE',
  standard: 'AASHTO T 11',
  bsStandard: 'BS EN 933-1',
  sieveSizeMm: 0.063,
  section: 'TEST FORMS',
  revNo: '2',
  issueNo: '3',
  effectiveDate: '2025-05-01',
  revisionDate: '2030-04-30',
  approvedBy: 'Eng. Lawrence Ojambo'
} as const

export const FA_HEL_TF_3A_SIEVES = [10, 6.3, 4.75, 3.36, 2.36, 2, 1.18, 1, 0.6, 0.425, 0.3, 0.15, 0.075] as const

export const BS812_FLAKINESS_FRACTIONS = [
  { passingMm: 63, retainedMm: 50, slotWidthMm: 33.9 },
  { passingMm: 50, retainedMm: 37.5, slotWidthMm: 26.3 },
  { passingMm: 37.5, retainedMm: 28, slotWidthMm: 19.7 },
  { passingMm: 28, retainedMm: 20, slotWidthMm: 14.4 },
  { passingMm: 20, retainedMm: 14, slotWidthMm: 10.2 },
  { passingMm: 14, retainedMm: 10, slotWidthMm: 7.2 },
  { passingMm: 10, retainedMm: 6.3, slotWidthMm: 4.9 }
] as const

export const BS812_ELONGATION_FRACTIONS = [
  { passingMm: 50, retainedMm: 37.5, pinGapMm: 78.75 },
  { passingMm: 37.5, retainedMm: 28, pinGapMm: 58.95 },
  { passingMm: 28, retainedMm: 20, pinGapMm: 43.2 },
  { passingMm: 20, retainedMm: 14, pinGapMm: 30.6 },
  { passingMm: 14, retainedMm: 10, pinGapMm: 21.6 },
  { passingMm: 10, retainedMm: 6.3, pinGapMm: 14.67 }
] as const

/* ----------------------------- Fine Aggregate Raw Inputs ----------------------------- */

export interface AggregateSieveRowInput extends SieveRowInput {
  lowerLimitPct?: number | null
  upperLimitPct?: number | null
}

export interface AggregateSieveRawInput {
  projectName?: string
  clientName?: string
  sampleReference?: string
  samplingDate?: string
  testingDate?: string
  technicianName?: string
  preparedBy?: string
  checkedBy?: string
  approvedBy?: string
  sampleDescription: string
  source?: string
  specTitle?: string
  totalDryMassG: number
  dryMassAfterWashingG?: number | null
  panMassG: number
  washingUsed: boolean
  sieves: AggregateSieveRowInput[]
}

export interface FineAggSgTrialInput {
  trialId: string
  pycnometerNo?: string
  ovenDryMassAG: number
  ssdMassBG: number
  pycnometerWaterMassCG: number
  pycnometerSampleWaterMassDG: number
  waterTempC: number | null
}

export interface FineAggSgRawInput {
  sampleDescription: string
  projectName?: string
  clientName?: string
  sampleNo?: string
  source?: string
  materialDescription?: string
  samplingDate?: string
  testingDate?: string
  technicianName?: string
  preparedBy?: string
  checkedBy?: string
  approvedBy?: string
  trials: FineAggSgTrialInput[]
}

export interface CoarseAggSgTrialInput {
  trialId: string
  vesselNo?: string
  ovenDryMassInAirAG: number
  ssdMassInAirBG: number
  apparentMassInWaterCG: number
  basketSampleInWaterBG?: number | null
  emptyBasketInWaterCG?: number | null
  waterTempC: number | null
}

export interface CoarseAggSgRawInput {
  sampleDescription: string
  method?: 'WIRE_BASKET' | 'VESSEL'
  source?: string
  materialDescription?: string
  projectName?: string
  clientName?: string
  sampleNo?: string
  technicianName?: string
  testedBy?: string
  checkedBy?: string
  approvedBy?: string
  trials: CoarseAggSgTrialInput[]
}

export interface SiltClayTrialInput {
  trialId: string
  initialDryMassG: number
  finalDryMassG: number
}

export interface SiltClayRawInput {
  washingMethod: string
  observations: string
  trials: SiltClayTrialInput[]
}

export interface Passing0063TrialInput {
  trialId: string
  initialDryMassAG: number
  dryMassAfterWashingBG: number
}

export interface AggregatePassing0063RawInput {
  projectName?: string
  clientName?: string
  sampleReference?: string
  samplingDate?: string
  testingDate?: string
  source?: string
  sampleDescription?: string
  technicianName?: string
  specMaxPassingPct?: number | null
  preparedBy?: string
  checkedBy?: string
  approvedBy?: string
  observations: string
  trials: Passing0063TrialInput[]
}

export interface SandBulkingTrialInput {
  trialId: string
  initialWetVolumeMl: number
  saturatedVolumeMl: number
}

export interface SandBulkingRawInput {
  moistureCondition: string
  observations: string
  trials: SandBulkingTrialInput[]
}

export type OrganicColourPlate =
  | 'PLATE_1'
  | 'PLATE_2'
  | 'PLATE_3'
  | 'PLATE_4'
  | 'PLATE_5'
  | 'LIGHTER_THAN_STANDARD'
  | 'EQUAL_TO_STANDARD'
  | 'DARKER_THAN_STANDARD'

export interface OrganicImpuritiesRawInput {
  preparationMethod: string
  colourObserved: OrganicColourPlate
  standardReference: string
  observations: string
  conclusion: 'SATISFACTORY' | 'REQUIRES_FURTHER_TESTING' | 'UNSATISFACTORY'
}

/* ----------------------------- Coarse Aggregate Raw Inputs ----------------------------- */

export interface AggregateFractionLossTrialInput {
  trialId: string
  aggregateFraction: string
  testSieveMm: number
  initialMassG: number
  massAfterCrushingG?: number | null
  retainedMassG?: number | null
  passingMassG: number
  appliedLoadKn?: number | null
  blows?: number | null
}

export interface AcvAivHeaderFields {
  projectName?: string
  clientName?: string
  sampleReference?: string
  samplingDate?: string
  testingDate?: string
  technicianName?: string
  sampleDescription?: string
  source?: string
  specifiedLimit?: string
  preparedBy?: string
  checkedBy?: string
  approvedBy?: string
}

export interface AggregateAcvRawInput extends AcvAivHeaderFields {
  observations: string
  trials: AggregateFractionLossTrialInput[]
}

export interface AggregateAivRawInput extends AcvAivHeaderFields {
  observations: string
  trials: AggregateFractionLossTrialInput[]
}

export interface TfvTrialInput {
  trialId: string
  crushingForceKn: number
  massAfterCrushingM1G: number
  massRetainedM3G?: number | null
  massPassingM2G: number
  discarded?: boolean
}

export interface AggregateTfvRawInput {
  projectName?: string
  clientName?: string
  sampleReference?: string
  samplingDate?: string
  testingDate?: string
  source?: string
  technicianName?: string
  sampleDescription?: string
  testSieveMm?: number
  specMinTfvKn?: number | null
  specMinWetDryPct?: number | null
  testedBy?: string
  checkedBy?: string
  approvedBy?: string
  observations: string
  dryTrials: TfvTrialInput[]
  soakedTrials: TfvTrialInput[]
}

export interface ShapeFractionRowInput {
  fractionLabel: string
  sieveRangeMm: string
  passingMm?: number | null
  retainedMm?: number | null
  gaugeDimensionMm?: number | null
  fractionMassG: number
  gaugeMassG: number
  retainedMassG?: number | null
}

export interface ShapeIndexHeaderFields {
  projectName?: string
  clientName?: string
  sampleReference?: string
  samplingDate?: string
  testingDate?: string
  technicianName?: string
  sampleDescription?: string
  materialSource?: string
  totalSampleMassG?: number | null
  preparedBy?: string
  checkedBy?: string
  approvedBy?: string
  companionTotalSampleMassG?: number | null
  companionFractions?: ShapeFractionRowInput[]
}

export interface FlakinessRawInput extends ShapeIndexHeaderFields {
  observations: string
  fractions: ShapeFractionRowInput[]
}

export interface ElongationRawInput extends ShapeIndexHeaderFields {
  observations: string
  fractions: ShapeFractionRowInput[]
}

export type LaGradingCode = 'A' | 'B' | 'C' | 'D' | '1' | '2' | '3'

export interface LaAbrasionRawInput {
  grading: LaGradingCode
  revolutions: number
  steelBallCount: number
  abrasiveChargeMassG: number | null
  initialMassG: number
  finalRetainedMassG: number
  testSieveMm: number
  observations: string
}

export interface BulkDensityTrialInput {
  trialId: string
  measureMassG: number
  measurePlusAggMassG: number
  measureVolumeL: number
  volumeCm3?: number | null
  aggregateSg: number | null
}

export interface BulkDensityVoidsRawInput {
  compactionMethod: 'LOOSE' | 'COMPACTED'
  sampleSource?: string
  sampleDescription?: string
  observations: string
  trials: BulkDensityTrialInput[]
  looseTrials?: BulkDensityTrialInput[]
}

export type AggregateMoistureRawInput = {
  trials: MoistureTrialInput[]
}

/* ----------------------------- Calculated Results ----------------------------- */

export interface AggregateSieveRowResult {
  sieveSizeMm: number
  massRetainedG: number
  cumMassRetainedG: number
  pctRetained: number
  cumPctRetained: number
  pctPassing: number
  lowerLimitPct?: number | null
  upperLimitPct?: number | null
  withinSpec?: boolean | null
}

export interface AggregateSieveResult {
  kind: 'FINE' | 'COARSE'
  projectName?: string
  clientName?: string
  sampleReference?: string
  samplingDate?: string
  testingDate?: string
  technicianName?: string
  preparedBy?: string
  checkedBy?: string
  approvedBy?: string
  sampleDescription: string
  source?: string
  specTitle?: string
  totalDryMassG: number
  dryMassAfterWashingG?: number | null
  washLossG?: number | null
  washLossPct?: number | null
  panMassG: number
  panCumPctRetained?: number
  sumMassRecoveredG: number
  massLossG: number
  massLossPct: number
  totalPctRetained: number
  pctPassing75Um: number | null
  finenessModulus: number | null
  specCompliant?: boolean | null
  rows: AggregateSieveRowResult[]
  d10Mm: number | null
  d30Mm: number | null
  d60Mm: number | null
  cu: number | null
  cc: number | null
  curve: { sieveSizeMm: number; pctPassing: number; lowerLimitPct?: number | null; upperLimitPct?: number | null }[]
}

export interface AggregateSgTrialResult {
  trialId: string
  vesselNo?: string
  ssdMassAG?: number
  basketSampleWaterBG?: number | null
  emptyBasketWaterCG?: number | null
  pycnometerSampleWaterBG?: number | null
  pycnometerWaterOnlyCG?: number | null
  ovenDryMassDG?: number
  displacedWaterG?: number
  bulkSgOd: number
  bulkSgSsd: number
  apparentSg: number
  waterAbsorptionPct: number
}

export interface AggregateSgResult {
  kind: 'FINE' | 'COARSE'
  sampleDescription: string
  method?: 'WIRE_BASKET' | 'VESSEL'
  source?: string
  materialDescription?: string
  projectName?: string
  clientName?: string
  sampleNo?: string
  samplingDate?: string
  testingDate?: string
  technicianName?: string
  testedBy?: string
  preparedBy?: string
  checkedBy?: string
  approvedBy?: string
  trials: AggregateSgTrialResult[]
  averageBulkSgOd: number | null
  averageBulkSgSsd: number | null
  averageApparentSg: number | null
  averageWaterAbsorptionPct: number | null
}

export interface SiltClayTrialResult {
  trialId: string
  initialDryMassG: number
  finalDryMassG: number
  lossMassG: number
  pctFiner75Um: number
}

export interface SiltClayResult {
  washingMethod: string
  observations: string
  trials: SiltClayTrialResult[]
  averagePctFiner75Um: number | null
}

export interface SandBulkingTrialResult {
  trialId: string
  initialWetVolumeMl: number
  saturatedVolumeMl: number
  bulkingPct: number
}

export interface SandBulkingResult {
  moistureCondition: string
  observations: string
  trials: SandBulkingTrialResult[]
  averageBulkingPct: number | null
}

export interface OrganicImpuritiesResult {
  preparationMethod: string
  colourObserved: OrganicColourPlate
  standardReference: string
  observations: string
  conclusion: 'SATISFACTORY' | 'REQUIRES_FURTHER_TESTING' | 'UNSATISFACTORY'
  qualitativeSummary: string
}

export interface AcvAivTrialResult {
  trialId: string
  aggregateFraction: string
  testSieveMm: number
  initialMassG: number
  massAfterCrushingG?: number | null
  retainedMassG?: number | null
  massCheckDiffG?: number | null
  passingMassG: number
  valuePct: number
}

export interface AcvAivResult {
  testKind: 'ACV' | 'AIV'
  projectName?: string
  clientName?: string
  sampleReference?: string
  samplingDate?: string
  testingDate?: string
  technicianName?: string
  sampleDescription?: string
  source?: string
  specifiedLimit?: string
  preparedBy?: string
  checkedBy?: string
  approvedBy?: string
  observations: string
  trials: AcvAivTrialResult[]
  averagePct: number | null
  spreadPct: number | null
}

export interface TfvTrialResult {
  trialId: string
  crushingForceKn: number
  massAfterCrushingM1G: number
  massRetainedM3G: number | null
  massPassingM2G: number
  massCheckDiffG: number | null
  finesPctM: number | null
  withinSpecRange: boolean
  discarded: boolean
  active: boolean
}

export interface TfvSectionResult {
  condition: 'DRY' | 'SOAKED'
  trials: TfvTrialResult[]
  averageFinesPctM: number | null
  averageForceKn: number | null
  tfvKn: number | null
}

export interface AggregateTfvResult {
  projectName?: string
  clientName?: string
  sampleReference?: string
  samplingDate?: string
  testingDate?: string
  source?: string
  technicianName?: string
  sampleDescription?: string
  testSieveMm: number
  specMinTfvKn: number
  specMinWetDryPct: number
  testedBy?: string
  checkedBy?: string
  approvedBy?: string
  observations: string
  dry: TfvSectionResult
  soaked: TfvSectionResult
  wetDryRatioPct: number | null
  drySpecPass: boolean | null
  soakedSpecPass: boolean | null
  wetDrySpecPass: boolean | null
}

export interface ShapeFractionRowResult {
  fractionLabel: string
  sieveRangeMm: string
  passingMm?: number | null
  retainedMm?: number | null
  gaugeDimensionMm?: number | null
  fractionMassG: number
  pctFraction?: number
  gaugeMassG: number
  retainedMassG?: number
  pctInFraction: number
  excludedBelow5Pct?: boolean
}

export interface ShapeSectionSummaryResult {
  indexKind: 'FLAKINESS' | 'ELONGATION'
  totalSampleMassG?: number | null
  fractions: ShapeFractionRowResult[]
  subTotalMassG: number
  subTotalGaugeMassG: number
  totalTestedMassG: number
  totalGaugeMassG: number
  indexPct: number | null
}

export interface ShapeIndexResult {
  indexKind: 'FLAKINESS' | 'ELONGATION'
  observations: string
  projectName?: string
  clientName?: string
  sampleReference?: string
  samplingDate?: string
  testingDate?: string
  technicianName?: string
  sampleDescription?: string
  materialSource?: string
  totalSampleMassG?: number | null
  preparedBy?: string
  checkedBy?: string
  approvedBy?: string
  fractions: ShapeFractionRowResult[]
  subTotalMassG?: number
  subTotalGaugeMassG?: number
  totalTestedMassG: number
  totalGaugeMassG: number
  indexPct: number | null
  companionResult?: ShapeSectionSummaryResult | null
}

export interface LaAbrasionResult {
  grading: LaGradingCode
  revolutions: number
  steelBallCount: number
  abrasiveChargeMassG: number | null
  initialMassG: number
  finalRetainedMassG: number
  lossMassG: number
  testSieveMm: number
  abrasionLossPct: number | null
  observations: string
}

export interface BulkDensityTrialResult {
  trialId: string
  measureMassG?: number
  measurePlusAggMassG?: number
  netAggregateMassG: number
  measureVolumeL: number
  volumeCm3?: number
  densityGCm3?: number
  bulkDensityKgM3: number
  bulkDensityMgM3: number
  voidsPct: number | null
}

export interface BulkDensityVoidsResult {
  compactionMethod: 'LOOSE' | 'COMPACTED'
  sampleSource?: string
  sampleDescription?: string
  observations: string
  trials: BulkDensityTrialResult[]
  averageRoddedGCm3?: number | null
  averageBulkDensityKgM3: number | null
  averageBulkDensityMgM3: number | null
  averageVoidsPct: number | null
  looseTrials?: BulkDensityTrialResult[]
  averageLooseGCm3?: number | null
  averageLooseKgM3?: number | null
  averageLooseVoidsPct?: number | null
}

export interface Passing0063TrialResult {
  trialId: string
  active: boolean
  initialDryMassAG: number
  dryMassAfterWashingBG: number
  massPassingG: number | null
  pctPassing0063: number | null
  pctRetained0063: number | null
}

export interface AggregatePassing0063Result {
  projectName?: string
  clientName?: string
  sampleReference?: string
  samplingDate?: string
  testingDate?: string
  source?: string
  sampleDescription?: string
  technicianName?: string
  specMaxPassingPct: number | null
  preparedBy?: string
  checkedBy?: string
  approvedBy?: string
  observations: string
  trials: Passing0063TrialResult[]
  averagePctPassing0063: number | null
  averagePctRetained0063: number | null
  specPass: boolean | null
}
