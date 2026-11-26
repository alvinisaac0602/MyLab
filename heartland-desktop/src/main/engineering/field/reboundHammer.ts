import type { FieldCalculationOutput, ReboundHammerRawInput, ReboundHammerResult } from '@shared/field'
import type { ValidationIssue } from '@shared/lab'
import { round } from '../lab/moisture'

const DISCLAIMER =
  'Rebound hammer readings measure surface hardness (rebound number) only and are NOT equivalent to direct compressive-strength testing of concrete.'

export function calculateReboundHammer(
  input: ReboundHammerRawInput,
  standardCode: string,
  engineVersion: string
): FieldCalculationOutput<ReboundHammerResult> {
  const validation: ValidationIssue[] = []
  const count = input.readings.length

  if (count === 0) {
    validation.push({ severity: 'error', field: 'readings', message: 'At least one rebound reading is required' })
    return {
      engineVersion,
      results: {
        concreteElementId: input.concreteElementId,
        orientation: input.orientation,
        orientationCorrection: input.orientationCorrection,
        count: 0,
        rawMean: null,
        rawMedian: null,
        minReading: null,
        maxReading: null,
        stdDev: null,
        outlierCount: 0,
        governingReboundIndex: null,
        correctedReboundNumber: null,
        disclaimer: DISCLAIMER
      },
      units: { rawMean: 'R', rawMedian: 'R', governingReboundIndex: 'R', correctedReboundNumber: 'R' },
      validation
    }
  }

  if (count < 9) {
    validation.push({
      severity: 'warning',
      field: 'readings',
      message: `Only ${count} readings entered (BS EN 12504-2 requires at least 9; ASTM C805 requires at least 10)`
    })
  }

  const sorted = [...input.readings].sort((a, b) => a - b)
  const rawMeanVal = input.readings.reduce((a, b) => a + b, 0) / count
  const rawMedianVal =
    count % 2 === 1 ? sorted[(count - 1) / 2] : (sorted[count / 2 - 1] + sorted[count / 2]) / 2
  const variance = count > 1 ? input.readings.reduce((s, r) => s + (r - rawMeanVal) ** 2, 0) / (count - 1) : 0
  const stdDevVal = Math.sqrt(variance)

  const isAstm = standardCode.toUpperCase().startsWith('ASTM')
  let outlierCount = 0
  let governing = rawMedianVal

  if (isAstm) {
    const outliers = input.readings.filter((r) => Math.abs(r - rawMeanVal) > 6)
    outlierCount = outliers.length
    if (outlierCount > 2) {
      governing = rawMeanVal
      validation.push({
        severity: 'warning',
        field: 'readings',
        message: `${outlierCount} readings differ from the mean by > 6 units; per ASTM C805, discard the entire set and take a new set of readings`
      })
    } else if (outlierCount > 0) {
      const kept = input.readings.filter((r) => Math.abs(r - rawMeanVal) <= 6)
      governing = kept.reduce((a, b) => a + b, 0) / kept.length
      validation.push({
        severity: 'warning',
        field: 'readings',
        message: `${outlierCount} outlier reading(s) differing by > 6 units from the mean were discarded per ASTM C805`
      })
    } else {
      governing = rawMeanVal
    }
  } else {
    const outliers = input.readings.filter((r) => Math.abs(r - rawMedianVal) > 6)
    outlierCount = outliers.length
    if (outlierCount / count > 0.2) {
      validation.push({
        severity: 'warning',
        field: 'readings',
        message: `More than 20% of readings (${outlierCount}/${count}) differ from the median by > 6 units; per BS EN 12504-2, discard and re-test`
      })
    }
    governing = rawMedianVal
  }

  const corrected = governing + input.orientationCorrection

  return {
    engineVersion,
    results: {
      concreteElementId: input.concreteElementId,
      orientation: input.orientation,
      orientationCorrection: round(input.orientationCorrection, 1),
      count,
      rawMean: round(rawMeanVal, 1),
      rawMedian: round(rawMedianVal, 1),
      minReading: sorted[0],
      maxReading: sorted[count - 1],
      stdDev: round(stdDevVal, 2),
      outlierCount,
      governingReboundIndex: round(governing, 1),
      correctedReboundNumber: round(corrected, 1),
      disclaimer: DISCLAIMER
    },
    units: {
      rawMean: 'R',
      rawMedian: 'R',
      governingReboundIndex: 'R',
      correctedReboundNumber: 'R'
    },
    validation
  }
}
