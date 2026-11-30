import {
  normalizeFdtTrayKey,
  type FdtMoistureContainerResult,
  type FdtPointResult,
  type FdtRawInput,
  type FdtResult,
  type FdtStatisticsResult,
  type FdtTrayCalibrationInput,
  type FieldCalculationOutput
} from '@shared/field'
import type { ValidationIssue } from '@shared/lab'
import { round } from '../lab/moisture'

const STUDENT_T_BY_N: Record<number, number> = {
  3: 1.89,
  4: 1.64,
  5: 1.53,
  6: 1.48,
  7: 1.44,
  8: 1.42,
  9: 1.4,
  10: 1.38
}

function getStudentT(n: number): number | null {
  if (n < 3) return null
  if (STUDENT_T_BY_N[n] != null) return STUDENT_T_BY_N[n]
  return 1.38
}

const FDT_UNITS = {
  sandInHoleMassG: 'g',
  holeVolumeCm3: 'cm³',
  wetDensityMgM3: 'Mg/m³',
  moistureContentPct: '%',
  dryDensityMgM3: 'Mg/m³',
  mddMgM3: 'Mg/m³',
  compactionPct: '%'
}

function calculateMultiPointFdt(input: FdtRawInput, engineVersion: string): FieldCalculationOutput<FdtResult> {
  const validation: ValidationIssue[] = []
  const ptsInput = input.points ?? []
  const pointResults: FdtPointResult[] = []
  const rawCompactions: number[] = []
  const trayMap = new Map<string, FdtTrayCalibrationInput>()
  for (const tc of input.trayCalibrations ?? []) {
    const key = normalizeFdtTrayKey(tc.trayNumber)
    if (key) trayMap.set(key, tc)
  }

  ptsInput.forEach((pt, idx) => {
    const label = pt.pointId || `Point ${idx + 1}`
    const trayKey = normalizeFdtTrayKey(pt.trayNumber)
    const trayCal = trayKey ? trayMap.get(trayKey) : undefined
    const effectiveD =
      pt.coneCorrectionMassG > 0
        ? pt.coneCorrectionMassG
        : (trayCal?.coneCorrectionMassG ?? pt.coneCorrectionMassG)
    const effectiveF =
      pt.sandBulkDensityMgM3 > 0
        ? pt.sandBulkDensityMgM3
        : (trayCal?.sandBulkDensityMgM3 ?? (input.sandBulkDensityMgM3 > 0 ? input.sandBulkDensityMgM3 : 0))

    const cMass = pt.massOfSandG - pt.massOfResidueG
    const eMass = cMass - effectiveD
    let sandInHoleMassG: number | null = null
    let holeVolumeCm3: number | null = null
    let wetDensityMgM3: number | null = null

    if (cMass <= 0 || eMass <= 0) {
      validation.push({
        severity: 'error',
        field: 'points',
        message: `${label}: Mass of sand in hole (C - D) must be positive`
      })
    } else if (effectiveF <= 0) {
      validation.push({
        severity: 'error',
        field: 'points',
        message: `${label}: Sand density (F) must be positive${trayKey ? ` for ${trayKey}` : ''}`
      })
    } else {
      sandInHoleMassG = eMass
      holeVolumeCm3 = eMass / effectiveF
      wetDensityMgM3 = holeVolumeCm3 > 0 ? pt.wetExcavatedSoilMassG / holeVolumeCm3 : null
    }

    const containerResults: FdtMoistureContainerResult[] = []
    const validMcs: number[] = []

    pt.containers.forEach((cn, cIdx) => {
      const hasAny = cn.wetPlusContainerG != null || cn.dryPlusContainerG != null || cn.containerMassG != null
      if (!hasAny) return
      if (cn.wetPlusContainerG == null || cn.dryPlusContainerG == null || cn.containerMassG == null) {
        validation.push({
          severity: 'error',
          field: 'points',
          message: `${label} Tin ${cIdx + 1}: Wet, dry and container masses are required`
        })
        containerResults.push({
          containerNo: cn.containerNo,
          wetPlusContainerG: cn.wetPlusContainerG ?? null,
          dryPlusContainerG: cn.dryPlusContainerG ?? null,
          containerMassG: cn.containerMassG ?? null,
          waterMassG: null,
          drySoilMassG: null,
          moisturePct: null
        })
        return
      }
      const water = cn.wetPlusContainerG - cn.dryPlusContainerG
      const dry = cn.dryPlusContainerG - cn.containerMassG
      if (dry <= 0) {
        validation.push({
          severity: 'error',
          field: 'points',
          message: `${label} Tin ${cIdx + 1}: Dry mass + container must exceed container mass`
        })
      } else if (water < 0) {
        validation.push({
          severity: 'error',
          field: 'points',
          message: `${label} Tin ${cIdx + 1}: Wet mass + container cannot be less than dry mass + container`
        })
      } else {
        const mc = (water / dry) * 100
        validMcs.push(mc)
        containerResults.push({
          containerNo: cn.containerNo,
          wetPlusContainerG: round(cn.wetPlusContainerG, 2),
          dryPlusContainerG: round(cn.dryPlusContainerG, 2),
          containerMassG: round(cn.containerMassG, 2),
          waterMassG: round(water, 2),
          drySoilMassG: round(dry, 2),
          moisturePct: round(mc, 2)
        })
        return
      }
      containerResults.push({
        containerNo: cn.containerNo,
        wetPlusContainerG: cn.wetPlusContainerG,
        dryPlusContainerG: cn.dryPlusContainerG,
        containerMassG: cn.containerMassG,
        waterMassG: null,
        drySoilMassG: null,
        moisturePct: null
      })
    })

    if (validMcs.length === 0) {
      validation.push({
        severity: 'error',
        field: 'points',
        message: `${label}: At least one valid moisture container determination is required`
      })
    }

    const avgMc = validMcs.length > 0 ? validMcs.reduce((a, b) => a + b, 0) / validMcs.length : null
    const dd = wetDensityMgM3 != null && avgMc != null ? (100 * wetDensityMgM3) / (100 + avgMc) : null
    const rc = dd != null && pt.mddMgM3 != null && pt.mddMgM3 > 0 ? (dd / pt.mddMgM3) * 100 : null

    if (rc != null) {
      rawCompactions.push(rc)
      if (rc > 105) {
        validation.push({
          severity: 'warning',
          field: 'points',
          message: `${label}: Compaction (${round(rc, 1)}%) exceeds 105%; verify MDD and calibration`
        })
      }
    }

    pointResults.push({
      pointId: label,
      offsetFromClM: pt.offsetFromClM ?? null,
      testDepthMm: pt.testDepthMm ?? null,
      trayNumber: pt.trayNumber ?? '',
      massOfSandG: round(pt.massOfSandG, 1),
      massOfResidueG: round(pt.massOfResidueG, 1),
      sandConeRingHoleG: round(cMass, 1),
      coneCorrectionMassG: round(effectiveD, 1),
      sandInHoleMassG: sandInHoleMassG != null ? round(sandInHoleMassG, 1) : null,
      sandBulkDensityMgM3: effectiveF,
      holeVolumeCm3: holeVolumeCm3 != null ? round(holeVolumeCm3, 2) : null,
      wetExcavatedSoilMassG: round(pt.wetExcavatedSoilMassG, 1),
      wetDensityMgM3: wetDensityMgM3 != null ? round(wetDensityMgM3, 4) : null,
      containers: containerResults,
      averageMoisturePct: avgMc != null ? round(avgMc, 2) : null,
      omcPct: pt.omcPct ?? null,
      dryDensityMgM3: dd != null ? round(dd, 4) : null,
      mddMgM3: pt.mddMgM3 != null ? round(pt.mddMgM3, 4) : null,
      compactionPct: rc != null ? round(rc, 2) : null
    })
  })

  const hasErrors = validation.some((v) => v.severity === 'error')
  const count = !hasErrors ? rawCompactions.length : 0
  const meanRaw = count > 0 ? rawCompactions.reduce((a, b) => a + b, 0) / count : null
  const stdDevRaw =
    count >= 2 && meanRaw != null
      ? Math.sqrt(rawCompactions.reduce((acc, x) => acc + (x - meanRaw) ** 2, 0) / (count - 1))
      : null
  const studentT = count >= 3 ? getStudentT(count) : null
  const kFactorRaw = studentT != null && count > 0 ? studentT / Math.sqrt(count) : 0
  const minSpec = input.minCompactionSpecPct ?? null
  const passingCriteriaRaw = minSpec != null ? minSpec + kFactorRaw * (stdDevRaw ?? 0) : null
  const status: 'PASSED' | 'FAILED' | null =
    meanRaw != null && passingCriteriaRaw != null ? (meanRaw >= passingCriteriaRaw ? 'PASSED' : 'FAILED') : null

  const statistics: FdtStatisticsResult = {
    meanCompactionPct: meanRaw != null ? round(meanRaw, 2) : null,
    stdDevPct: stdDevRaw != null ? round(stdDevRaw, 2) : null,
    count,
    studentT,
    kFactor: round(kFactorRaw, 4),
    minSpecPct: minSpec,
    passingCriteriaPct: passingCriteriaRaw != null ? round(passingCriteriaRaw, 2) : null,
    status
  }

  const avgField = (vals: (number | null)[], dp: number): number | null => {
    if (hasErrors) return null
    const valid = vals.filter((v): v is number => v != null)
    return valid.length > 0 ? round(valid.reduce((a, b) => a + b, 0) / valid.length, dp) : null
  }

  return {
    engineVersion,
    results: {
      labRefNo: input.labRefNo?.trim() || '',
      materialDescription: input.materialDescription?.trim() || '',
      structureLayer: input.structureLayer?.trim() || '',
      testPosition: input.testPosition?.trim() || '',
      minCompactionSpecPct: minSpec,
      remark: input.remark?.trim() || '',
      sandInHoleMassG: avgField(pointResults.map((p) => p.sandInHoleMassG), 1),
      holeVolumeCm3: avgField(pointResults.map((p) => p.holeVolumeCm3), 1),
      wetDensityMgM3: avgField(pointResults.map((p) => p.wetDensityMgM3), 3),
      moistureContentPct: avgField(pointResults.map((p) => p.averageMoisturePct), 1),
      dryDensityMgM3: avgField(pointResults.map((p) => p.dryDensityMgM3), 3),
      mddMgM3: avgField(pointResults.map((p) => p.mddMgM3), 3),
      compactionPct: meanRaw != null && !hasErrors ? round(meanRaw, 1) : null,
      points: pointResults,
      statistics
    },
    units: FDT_UNITS,
    validation
  }
}

export function calculateFdt(input: FdtRawInput, engineVersion: string): FieldCalculationOutput<FdtResult> {
  if (input.points && input.points.length > 0) {
    return calculateMultiPointFdt(input, engineVersion)
  }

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
      units: FDT_UNITS,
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
    units: FDT_UNITS,
    validation
  }
}
