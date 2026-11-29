import type {
  AggregateAcvRawInput,
  AggregateAivRawInput,
  AggregatePassing0063RawInput,
  AggregateTfvRawInput,
  AggregateSieveRawInput,
  AtterbergRawInput,
  BulkDensityVoidsRawInput,
  CalculationOutput,
  CbrRawInput,
  CoarseAggSgRawInput,
  CubeCrushingRawInput,
  ElongationRawInput,
  FineAggSgRawInput,
  FlakinessRawInput,
  ImplementedLabTestCode,
  LaAbrasionRawInput,
  MoistureRawInput,
  OrganicImpuritiesRawInput,
  ProctorRawInput,
  SandBulkingRawInput,
  SieveRawInput,
  SiltClayRawInput,
  SpecificGravityRawInput,
  UcsRawInput
} from '@shared/lab'
import {
  calculateAcv,
  calculateAggregateSieve,
  calculateAiv,
  calculateBulkDensityVoids,
  calculateCoarseAggregateSg,
  calculateElongation,
  calculateFineAggregateSg,
  calculateFlakiness,
  calculateLaAbrasion,
  calculateOrganicImpurities,
  calculatePassing0063,
  calculateSandBulking,
  calculateSiltClay,
  calculateTfv
} from './aggregates'
import { calculateAtterbergLimits } from './atterberg'
import { calculateCbr } from './cbr'
import { calculateCubeCrushing } from './cubeCrushing'
import { calculateMoistureContent } from './moisture'
import { calculateProctor } from './proctor'
import { calculateSieveAnalysis } from './sieve'
import { calculateSpecificGravity } from './specificGravity'
import { calculateUcs } from './ucs'

export const CALCULATION_ENGINE_VERSION = '1.1.0'

export function runLabCalculation(
  testTypeCode: ImplementedLabTestCode,
  standardCode: string,
  rawInput: unknown
): CalculationOutput {
  switch (testTypeCode) {
    case 'MOISTURE_CONTENT':
    case 'FA_MOISTURE_CONTENT':
    case 'CA_MOISTURE_CONTENT':
      return calculateMoistureContent(rawInput as MoistureRawInput, CALCULATION_ENGINE_VERSION)
    case 'SIEVE_ANALYSIS':
      return calculateSieveAnalysis(rawInput as SieveRawInput, CALCULATION_ENGINE_VERSION)
    case 'ATTERBERG_LIMITS':
      return calculateAtterbergLimits(rawInput as AtterbergRawInput, CALCULATION_ENGINE_VERSION)
    case 'CBR':
      return calculateCbr(rawInput as CbrRawInput, standardCode, CALCULATION_ENGINE_VERSION)
    case 'CUBE_CRUSHING':
      return calculateCubeCrushing(rawInput as CubeCrushingRawInput, CALCULATION_ENGINE_VERSION)
    case 'PROCTOR':
      return calculateProctor(rawInput as ProctorRawInput, CALCULATION_ENGINE_VERSION)
    case 'SPECIFIC_GRAVITY':
      return calculateSpecificGravity(rawInput as SpecificGravityRawInput, CALCULATION_ENGINE_VERSION)
    case 'UCS':
      return calculateUcs(rawInput as UcsRawInput, CALCULATION_ENGINE_VERSION)
    case 'FA_SIEVE_ANALYSIS':
      return calculateAggregateSieve(rawInput as AggregateSieveRawInput, 'FINE', CALCULATION_ENGINE_VERSION)
    case 'CA_SIEVE_ANALYSIS':
      return calculateAggregateSieve(rawInput as AggregateSieveRawInput, 'COARSE', CALCULATION_ENGINE_VERSION)
    case 'FA_SPECIFIC_GRAVITY':
      return calculateFineAggregateSg(rawInput as FineAggSgRawInput, CALCULATION_ENGINE_VERSION)
    case 'CA_SPECIFIC_GRAVITY':
      return calculateCoarseAggregateSg(rawInput as CoarseAggSgRawInput, CALCULATION_ENGINE_VERSION)
    case 'FA_SILT_CLAY':
      return calculateSiltClay(rawInput as SiltClayRawInput, CALCULATION_ENGINE_VERSION)
    case 'FA_PASSING_0063':
      return calculatePassing0063(rawInput as AggregatePassing0063RawInput, CALCULATION_ENGINE_VERSION)
    case 'FA_BULKING':
      return calculateSandBulking(rawInput as SandBulkingRawInput, CALCULATION_ENGINE_VERSION)
    case 'FA_ORGANIC_IMPURITIES':
      return calculateOrganicImpurities(rawInput as OrganicImpuritiesRawInput, CALCULATION_ENGINE_VERSION)
    case 'CA_ACV':
      return calculateAcv(rawInput as AggregateAcvRawInput, CALCULATION_ENGINE_VERSION)
    case 'CA_AIV':
      return calculateAiv(rawInput as AggregateAivRawInput, CALCULATION_ENGINE_VERSION)
    case 'CA_TFV':
      return calculateTfv(rawInput as AggregateTfvRawInput, CALCULATION_ENGINE_VERSION)
    case 'CA_FLAKINESS':
      return calculateFlakiness(rawInput as FlakinessRawInput, CALCULATION_ENGINE_VERSION)
    case 'CA_ELONGATION':
      return calculateElongation(rawInput as ElongationRawInput, CALCULATION_ENGINE_VERSION)
    case 'CA_LA_ABRASION':
      return calculateLaAbrasion(rawInput as LaAbrasionRawInput, CALCULATION_ENGINE_VERSION)
    case 'CA_BULK_DENSITY_VOIDS':
      return calculateBulkDensityVoids(rawInput as BulkDensityVoidsRawInput, CALCULATION_ENGINE_VERSION)
  }
}
