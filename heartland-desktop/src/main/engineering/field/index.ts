import type {
  DcpRawInput,
  FdtRawInput,
  FieldCalculationOutput,
  FieldTestTypeCode,
  ReboundHammerRawInput,
  SptRawInput
} from '@shared/field'
import { calculateDcp } from './dcp'
import { calculateFdt } from './fdt'
import { calculateReboundHammer } from './reboundHammer'
import { calculateSpt } from './spt'

export const FIELD_CALCULATION_ENGINE_VERSION = '1.0.0'

export function runFieldCalculation(
  testTypeCode: FieldTestTypeCode,
  standardCode: string,
  rawInput: unknown
): FieldCalculationOutput {
  switch (testTypeCode) {
    case 'SPT':
      return calculateSpt(rawInput as SptRawInput, FIELD_CALCULATION_ENGINE_VERSION)
    case 'DCP':
      return calculateDcp(rawInput as DcpRawInput, FIELD_CALCULATION_ENGINE_VERSION)
    case 'FDT':
      return calculateFdt(rawInput as FdtRawInput, FIELD_CALCULATION_ENGINE_VERSION)
    case 'REBOUND_HAMMER':
      return calculateReboundHammer(rawInput as ReboundHammerRawInput, standardCode, FIELD_CALCULATION_ENGINE_VERSION)
  }
}
