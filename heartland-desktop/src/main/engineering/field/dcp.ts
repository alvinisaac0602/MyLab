import type { DcpRawInput, DcpResult, FieldCalculationOutput } from '@shared/field'
import { computeDcpWorkbook } from '@shared/dcpMath'

export function calculateDcp(input: DcpRawInput, engineVersion: string): FieldCalculationOutput<DcpResult> {
  const { result, validation } = computeDcpWorkbook(input)

  return {
    engineVersion,
    results: result,
    units: {
      initialDepthMm: 'mm',
      finalDepthMm: 'mm',
      totalPenetrationMm: 'mm',
      averageDpiMmPerBlow: 'mm/blow',
      dpiMmPerBlow: 'mm/blow',
      empiricalCbrEstimatePct: '%',
      allowableBearingKpa: 'kPa',
      ultimateBearingKpa: 'kPa',
      undrainedCohesionCuKpa: 'kPa',
      ucsQuKpa: 'kPa'
    },
    validation
  }
}
