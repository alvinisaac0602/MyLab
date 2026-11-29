import type { MoistureTrialInput, SieveRowInput } from './lab'

/* ----------------------------- Fine Aggregate Raw Inputs ----------------------------- */

export interface AggregateSieveRowInput extends SieveRowInput {
  lowerLimitPct?: number | null
  upperLimitPct?: number | null
}

export interface AggregateSieveRawInput {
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
  ovenDryMassAG: number
  ssdMassBG: number
  pycnometerWaterMassCG: number
  pycnometerSampleWaterMassDG: number
  waterTempC: number | null
}

export interface FineAggSgRawInput {
  sampleDescription: string
  trials: FineAggSgTrialInput[]
}

export interface CoarseAggSgTrialInput {
  trialId: string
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

export interface AggregateAcvRawInput {
  sampleDescription?: string
  source?: string
  observations: string
  trials: AggregateFractionLossTrialInput[]
}

export interface AggregateAivRawInput {
  sampleDescription?: string
  source?: string
  observations: string
  trials: AggregateFractionLossTrialInput[]
}

export interface ShapeFractionRowInput {
  fractionLabel: string
  sieveRangeMm: string
  fractionMassG: number
  gaugeMassG: number
}

export interface FlakinessRawInput {
  observations: string
  fractions: ShapeFractionRowInput[]
}

export interface ElongationRawInput {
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
  sampleDescription: string
  source?: string
  specTitle?: string
  totalDryMassG: number
  dryMassAfterWashingG?: number | null
  washLossG?: number | null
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
  ssdMassAG?: number
  basketSampleWaterBG?: number | null
  emptyBasketWaterCG?: number | null
  ovenDryMassDG?: number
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
  sampleDescription?: string
  source?: string
  observations: string
  trials: AcvAivTrialResult[]
  averagePct: number | null
  spreadPct: number | null
}

export interface ShapeFractionRowResult {
  fractionLabel: string
  sieveRangeMm: string
  fractionMassG: number
  gaugeMassG: number
  pctInFraction: number
}

export interface ShapeIndexResult {
  indexKind: 'FLAKINESS' | 'ELONGATION'
  observations: string
  fractions: ShapeFractionRowResult[]
  totalTestedMassG: number
  totalGaugeMassG: number
  indexPct: number | null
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
