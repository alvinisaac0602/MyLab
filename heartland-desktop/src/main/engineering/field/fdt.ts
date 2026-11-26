import type { FdtRawInput, FdtResult, FieldCalculationOutput } from '@shared/field'
import type { ValidationIssue } from '@shared/lab'
import { round } from '../lab/moisture'

export function calculateFdt(input: FdtRawInput, engineVersion: string): FieldCalculationOutput<FdtResult> {
  const validation: ValidationIssue[] = []

  const sandUsedTotal = input.initialSandPlusCylinderMassG - input.finalSandPlusCylinderMassG
  const sandInHole = sandUsedTotal - input.coneCorrectionMassG
  if (sandUsedTotal <= 0 || sandInHole <= 0) {
    validation.push({
      severity: 'error',
      field: 'finalSandPlusCylinderMassG',
      message: 'Sand mass filling the test hole must be positive after subtracting the cone correction'
    })
  }

  let moisturePct: number | null = null
  if (input.moistureMode === 'DIRECT') {
    if (input.directMoisturePct == null) {
      validation.push({ severity: 'error', field: 'directMoisturePct', message: 'Direct moisture content (%) is required' })
    } else {
      moisturePct = input.directMoisturePct
    }
  } else {
    if (input.containerMassG == null || input.wetSoilPlusContainerG == null || input.drySoilPlusContainerG == null) {
      validation.push({
        severity: 'error',
        field: 'containerMassG',
        message: 'Container, wet soil + container, and dry soil + container masses are required'
      })
    } else {
      const dry = input.drySoilPlusContainerG - input.containerMassG
      const water = input.wetSoilPlusContainerG - input.drySoilPlusContainerG
      if (dry <= 0) {
        validation.push({
          severity: 'error',
          field: 'drySoilPlusContainerG',
          message: 'Dry soil + container mass must exceed container mass'
        })
      } else if (water < 0) {
        validation.push({
          severity: 'error',
          field: 'wetSoilPlusContainerG',
          message: 'Wet soil + container mass cannot be less than dry soil + container mass'
        })
      } else {
        moisturePct = (water / dry) * 100
      }
    }
  }

  const hasErrors = validation.some((v) => v.severity === 'error')
  if (hasErrors || moisturePct == null) {
    return {
      engineVersion,
      results: {
        sandInHoleMassG: null,
        holeVolumeCm3: null,
        wetDensityMgM3: null,
        moistureContentPct: null,
        dryDensityMgM3: null,
        mddMgM3: input.mddMgM3 != null ? round(input.mddMgM3, 3) : null,
        compactionPct: null
      },
      units: {
        sandInHoleMassG: 'g',
        holeVolumeCm3: 'cm³',
        wetDensityMgM3: 'Mg/m³',
        moistureContentPct: '%',
        dryDensityMgM3: 'Mg/m³',
        mddMgM3: 'Mg/m³',
        compactionPct: '%'
      },
      validation
    }
  }

  const holeVol = sandInHole / input.sandBulkDensityMgM3
  const wetDensity = input.wetExcavatedSoilMassG / holeVol
  const dryDensity = wetDensity / (1 + moisturePct / 100)
  const compaction = input.mddMgM3 != null ? (dryDensity / input.mddMgM3) * 100 : null

  if (compaction != null && compaction > 105) {
    validation.push({
      severity: 'warning',
      field: 'mddMgM3',
      message: `Compaction (${round(compaction, 1)}%) exceeds 105%; verify MDD reference, sand calibration and moisture content`
    })
  }

  return {
    engineVersion,
    results: {
      sandInHoleMassG: round(sandInHole, 1),
      holeVolumeCm3: round(holeVol, 1),
      wetDensityMgM3: round(wetDensity, 3),
      moistureContentPct: round(moisturePct, 1),
      dryDensityMgM3: round(dryDensity, 3),
      mddMgM3: input.mddMgM3 != null ? round(input.mddMgM3, 3) : null,
      compactionPct: compaction != null ? round(compaction, 1) : null
    },
    units: {
      sandInHoleMassG: 'g',
      holeVolumeCm3: 'cm³',
      wetDensityMgM3: 'Mg/m³',
      moistureContentPct: '%',
      dryDensityMgM3: 'Mg/m³',
      mddMgM3: 'Mg/m³',
      compactionPct: '%'
    },
    validation
  }
}
