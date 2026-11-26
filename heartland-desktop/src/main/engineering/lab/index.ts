import type {
  AtterbergRawInput,
  CalculationOutput,
  CbrRawInput,
  CubeCrushingRawInput,
  ImplementedLabTestCode,
  MoistureRawInput,
  ProctorRawInput,
  SieveRawInput,
  SpecificGravityRawInput,
  UcsRawInput
} from '@shared/lab'
import { calculateAtterbergLimits } from './atterberg'
import { calculateCbr } from './cbr'
import { calculateCubeCrushing } from './cubeCrushing'
import { calculateMoistureContent } from './moisture'
import { calculateProctor } from './proctor'
import { calculateSieveAnalysis } from './sieve'
import { calculateSpecificGravity } from './specificGravity'
import { calculateUcs } from './ucs'

export const CALCULATION_ENGINE_VERSION = '1.0.0'

export function runLabCalculation(
  testTypeCode: ImplementedLabTestCode,
  standardCode: string,
  rawInput: unknown
): CalculationOutput {
  switch (testTypeCode) {
    case 'MOISTURE_CONTENT':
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
  }
}
