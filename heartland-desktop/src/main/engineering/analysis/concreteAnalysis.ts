import type { ReboundHammerRawInput, ReboundHammerResult } from '@shared/field'
import type { CubeCrushingRawInput, CubeCrushingResult } from '@shared/lab'
import type {
  CementModuleReadiness,
  ComplianceStatus,
  ConcreteAgeDevelopmentSeries,
  ConcreteAnalysisData,
  ConcreteBatchSummaryRow,
  ConcreteGradeSummaryRow,
  ConcreteSpecimenAnalysisRow,
  ConcreteTargetSource,
  ReboundHammerAnalysisRow
} from '@shared/engineeringAnalysis'
import type { MaterialAnalyzerContext } from './types'
import { evaluateSpecLimit, extractParameterValue } from './specs'

export const CONCRETE_ANALYSIS_ENGINE_VERSION = '1.0.0'

function roundConc(v: number, decimals = 2): number {
  const f = 10 ** decimals
  return Math.round((v + Number.EPSILON) * f) / f
}

function sampleStdDev(values: number[]): number | null {
  if (values.length < 2) return null
  const mean = values.reduce((a, b) => a + b, 0) / values.length
  const variance = values.reduce((acc, x) => acc + (x - mean) ** 2, 0) / (values.length - 1)
  return roundConc(Math.sqrt(variance), 2)
}

function isNormalFailureMode(mode: string): boolean {
  const clean = mode.trim().toLowerCase()
  if (!clean) return true
  return clean.includes('satisfactory') || clean.includes('normal')
}

export function buildConcreteAnalysis(ctx: MaterialAnalyzerContext): ConcreteAnalysisData {
  const sampleInfoById = new Map(ctx.samples.map((s) => [s.id, s]))
  const cubeLimits = ctx.limits.filter((l) => l.testTypeCode === 'CUBE_CRUSHING')
  const specMinAvgLimit = cubeLimits.find((l) => l.parameterKey === 'averageStrengthMpa' && l.minValue != null)?.minValue ?? null
  const specMinIndLimit = cubeLimits.find((l) => l.parameterKey === 'minStrengthMpa' && l.minValue != null)?.minValue ?? null
  const specFallbackTarget = specMinIndLimit ?? specMinAvgLimit

  const specimens: ConcreteSpecimenAnalysisRow[] = []
  const batches: ConcreteBatchSummaryRow[] = []

  for (const t of ctx.tests) {
    if (t.source.testCategory !== 'LAB' || t.source.testTypeCode !== 'CUBE_CRUSHING' || !t.source.hasCurrentResult || !t.results) {
      continue
    }
    const res = t.results as unknown as CubeCrushingResult
    const raw = (t.rawInput ?? {}) as unknown as Partial<CubeCrushingRawInput>
    const sInfo = t.source.sampleId != null ? sampleInfoById.get(t.source.sampleId) : undefined

    const grade = res.concreteGrade || raw.concreteGrade || 'Unspecified'
    const mixLabel = sInfo?.description || res.quantityReceived || grade
    const castingDate = raw.castingDate || res.specimens?.[0]?.dateMade || ''
    const testingDate = raw.testingDate || res.specimens?.[0]?.dateTested || ''
    const curingCondition = raw.curingCondition || '—'
    const testTarget = res.targetStrengthMpa ?? raw.targetStrengthMpa ?? null
    const batchAvg = res.averageStrengthMpa

    let batchPassed = 0
    let batchFailed = 0
    const strengths: number[] = []

    for (const sp of res.specimens ?? []) {
      strengths.push(sp.compressiveStrengthMpa)

      let targetStrengthMpa: number | null = null
      let targetSource: ConcreteTargetSource = 'NOT_CONFIGURED'
      if (sp.requiredStrengthMpa != null) {
        targetStrengthMpa = sp.requiredStrengthMpa
        targetSource = 'SPECIMEN_REQUIRED'
      } else if (testTarget != null) {
        targetStrengthMpa = testTarget
        targetSource = 'TEST_TARGET'
      } else if (specFallbackTarget != null) {
        targetStrengthMpa = specFallbackTarget
        targetSource = 'SPECIFICATION_SET'
      }

      const pctOfTarget =
        targetStrengthMpa != null && targetStrengthMpa > 0
          ? roundConc((sp.compressiveStrengthMpa / targetStrengthMpa) * 100, 1)
          : null

      const lowStrengthReasons: string[] = []
      if (targetStrengthMpa != null && sp.compressiveStrengthMpa < targetStrengthMpa) {
        lowStrengthReasons.push(
          `Below target strength (${sp.compressiveStrengthMpa} MPa < ${targetStrengthMpa} MPa)`
        )
      }
      if (batchAvg != null && batchAvg > 0 && (batchAvg - sp.compressiveStrengthMpa) / batchAvg > 0.15) {
        const dropPct = roundConc(((batchAvg - sp.compressiveStrengthMpa) / batchAvg) * 100, 1)
        lowStrengthReasons.push(`${dropPct}% below batch mean (${batchAvg} MPa)`)
      }
      if (!isNormalFailureMode(sp.failureMode)) {
        lowStrengthReasons.push(`Non-standard failure mode (${sp.failureMode})`)
      }

      const isLowStrength = lowStrengthReasons.length > 0
      let complianceStatus: ComplianceStatus = 'NOT_CONFIGURED'
      if (targetStrengthMpa != null) {
        const pass = sp.compressiveStrengthMpa >= targetStrengthMpa
        complianceStatus = pass ? (isLowStrength ? 'WARNING' : 'PASS') : 'FAIL'
        if (pass) batchPassed++
        else batchFailed++
      } else if (isLowStrength) {
        complianceStatus = 'WARNING'
      }

      specimens.push({
        testId: t.source.testId,
        testReference: t.source.testReference,
        testStatus: t.source.testStatus,
        sampleId: t.source.sampleId,
        sampleReference: t.source.sampleReference,
        locationName: t.source.locationName,
        concreteGrade: grade,
        mixLabel,
        castingDate: sp.dateMade || castingDate,
        testingDate: sp.dateTested || testingDate,
        ageDays: sp.ageDays ?? res.ageDays ?? null,
        curingCondition,
        cubeId: sp.cubeId,
        sizeLabel: sp.sizeLabel || '150x150x150',
        failureLoadKn: sp.failureLoadKn,
        compressiveStrengthMpa: sp.compressiveStrengthMpa,
        densityKgM3: sp.densityKgM3,
        failureMode: sp.failureMode || 'Satisfactory',
        targetStrengthMpa,
        targetSource,
        pctOfTarget,
        isLowStrength,
        lowStrengthReasons,
        complianceStatus
      })
    }

    const batchTarget = testTarget ?? specMinAvgLimit ?? specMinIndLimit
    const batchTargetSource: ConcreteTargetSource =
      testTarget != null ? 'TEST_TARGET' : batchTarget != null ? 'SPECIFICATION_SET' : 'NOT_CONFIGURED'
    const highSpreadFlag = res.spreadPct != null && res.spreadPct > 15

    let batchCompliance: ComplianceStatus = 'NOT_CONFIGURED'
    if (cubeLimits.length > 0) {
      let anyFail = false
      let anyPass = false
      for (const lim of cubeLimits) {
        const val = extractParameterValue(t.results, lim.parameterKey)
        if (typeof val === 'number') {
          const ev = evaluateSpecLimit({ minValue: lim.minValue, maxValue: lim.maxValue }, val)
          if (ev === 'FAIL') anyFail = true
          else if (ev === 'PASS') anyPass = true
        }
      }
      if (anyFail || batchFailed > 0) batchCompliance = 'FAIL'
      else if (highSpreadFlag) batchCompliance = 'WARNING'
      else if (anyPass) batchCompliance = 'PASS'
    } else if (batchTarget != null) {
      if (batchFailed > 0 || (res.averageStrengthMpa != null && res.averageStrengthMpa < batchTarget)) {
        batchCompliance = 'FAIL'
      } else if (highSpreadFlag) {
        batchCompliance = 'WARNING'
      } else {
        batchCompliance = 'PASS'
      }
    } else if (highSpreadFlag) {
      batchCompliance = 'WARNING'
    }

    batches.push({
      testId: t.source.testId,
      testReference: t.source.testReference,
      testStatus: t.source.testStatus,
      sampleReference: t.source.sampleReference,
      locationName: t.source.locationName,
      concreteGrade: grade,
      mixLabel,
      castingDate,
      testingDate,
      ageDays: res.ageDays,
      curingCondition,
      specimenCount: res.specimens?.length ?? 0,
      averageStrengthMpa: res.averageStrengthMpa,
      minStrengthMpa: res.minStrengthMpa,
      maxStrengthMpa: res.maxStrengthMpa,
      stdDevMpa: sampleStdDev(strengths),
      spreadPct: res.spreadPct,
      averageDensityKgM3: res.averageDensityKgM3 ?? null,
      targetStrengthMpa: batchTarget,
      targetSource: batchTargetSource,
      passedCount: batchPassed,
      failedCount: batchFailed,
      highSpreadFlag,
      complianceStatus: batchCompliance
    })
  }

  // Group summaries by concrete grade
  const byGrade = new Map<string, ConcreteSpecimenAnalysisRow[]>()
  for (const sp of specimens) {
    const arr = byGrade.get(sp.concreteGrade) ?? []
    arr.push(sp)
    byGrade.set(sp.concreteGrade, arr)
  }

  const gradeSummaries: ConcreteGradeSummaryRow[] = []
  const strengthDevelopment: ConcreteAgeDevelopmentSeries[] = []

  for (const [grade, list] of [...byGrade.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
    const testIds = new Set(list.map((x) => x.testId))
    const strs = list.map((x) => x.compressiveStrengthMpa)
    const dens = list.map((x) => x.densityKgM3).filter((d): d is number => d != null && Number.isFinite(d))
    const agesSet = new Set(list.map((x) => x.ageDays).filter((a): a is number => a != null && Number.isFinite(a)))
    const agesTestedDays = [...agesSet].sort((a, b) => a - b)

    gradeSummaries.push({
      concreteGrade: grade,
      batchCount: testIds.size,
      specimenCount: list.length,
      averageStrengthMpa: strs.length > 0 ? roundConc(strs.reduce((a, b) => a + b, 0) / strs.length, 2) : null,
      minStrengthMpa: strs.length > 0 ? roundConc(Math.min(...strs), 2) : null,
      maxStrengthMpa: strs.length > 0 ? roundConc(Math.max(...strs), 2) : null,
      averageDensityKgM3: dens.length > 0 ? Math.round(dens.reduce((a, b) => a + b, 0) / dens.length) : null,
      lowStrengthCount: list.filter((x) => x.isLowStrength).length,
      agesTestedDays
    })

    // Curing-age strength development points
    const byAge = new Map<number, ConcreteSpecimenAnalysisRow[]>()
    for (const sp of list) {
      if (sp.ageDays == null || !Number.isFinite(sp.ageDays)) continue
      const arr = byAge.get(sp.ageDays) ?? []
      arr.push(sp)
      byAge.set(sp.ageDays, arr)
    }
    if (byAge.size > 0) {
      const points = [...byAge.entries()]
        .sort((a, b) => a[0] - b[0])
        .map(([ageDays, ageSpecs]) => {
          const vals = ageSpecs.map((s) => s.compressiveStrengthMpa)
          const targets = ageSpecs.map((s) => s.targetStrengthMpa).filter((t): t is number => t != null)
          return {
            ageDays,
            specimenCount: ageSpecs.length,
            averageStrengthMpa: roundConc(vals.reduce((a, b) => a + b, 0) / vals.length, 2),
            minStrengthMpa: roundConc(Math.min(...vals), 2),
            maxStrengthMpa: roundConc(Math.max(...vals), 2),
            targetStrengthMpa: targets.length > 0 ? targets[0] : null
          }
        })
      strengthDevelopment.push({ concreteGrade: grade, points })
    }
  }

  const allDensities = specimens.map((s) => s.densityKgM3).filter((d): d is number => d != null && Number.isFinite(d))
  const densityStats = {
    count: allDensities.length,
    minKgM3: allDensities.length > 0 ? Math.min(...allDensities) : null,
    avgKgM3: allDensities.length > 0 ? Math.round(allDensities.reduce((a, b) => a + b, 0) / allDensities.length) : null,
    maxKgM3: allDensities.length > 0 ? Math.max(...allDensities) : null,
    outlierCount: allDensities.filter((d) => d < 2000 || d > 2600).length
  }

  // Rebound Hammer NDT Summaries (Strictly separated; never auto-converted to compressive MPa)
  const rhLimits = ctx.limits.filter((l) => l.testTypeCode === 'REBOUND_HAMMER')
  const reboundHammerSummaries: ReboundHammerAnalysisRow[] = []

  for (const t of ctx.tests) {
    if (t.source.testCategory !== 'FIELD' || t.source.testTypeCode !== 'REBOUND_HAMMER' || !t.source.hasCurrentResult || !t.results) {
      continue
    }
    const res = t.results as unknown as ReboundHammerResult
    const raw = (t.rawInput ?? {}) as unknown as Partial<ReboundHammerRawInput>

    let specComplianceStatus: ComplianceStatus = 'NOT_CONFIGURED'
    if (rhLimits.length > 0) {
      let anyFail = false
      let anyPass = false
      for (const lim of rhLimits) {
        const val = extractParameterValue(t.results, lim.parameterKey)
        if (typeof val === 'number') {
          const ev = evaluateSpecLimit({ minValue: lim.minValue, maxValue: lim.maxValue }, val)
          if (ev === 'FAIL') anyFail = true
          else if (ev === 'PASS') anyPass = true
        }
      }
      specComplianceStatus = anyFail ? 'FAIL' : anyPass ? 'PASS' : 'INSUFFICIENT_DATA'
    }

    const highVariabilityFlag = (res.stdDev != null && res.stdDev > 5) || res.outlierCount >= 2

    reboundHammerSummaries.push({
      testId: t.source.testId,
      testReference: t.source.testReference,
      testStatus: t.source.testStatus,
      locationName: t.source.locationName || 'Unassigned',
      testDate: t.source.testDate,
      concreteElementId: res.concreteElementId || raw.concreteElementId || '—',
      testLocationNote: raw.testLocationNote || '',
      hammerSerialNo: raw.hammerSerialNo || '—',
      calibrationDate: raw.calibrationDate ?? null,
      orientation: res.orientation,
      orientationCorrection: res.orientationCorrection,
      count: res.count,
      rawMean: res.rawMean,
      rawMedian: res.rawMedian,
      minReading: res.minReading,
      maxReading: res.maxReading,
      stdDev: res.stdDev,
      outlierCount: res.outlierCount,
      governingReboundIndex: res.governingReboundIndex,
      correctedReboundNumber: res.correctedReboundNumber,
      highVariabilityFlag,
      specComplianceStatus,
      disclaimer:
        res.disclaimer ||
        'Surface hardness index only (BS EN 12504-2 / ASTM C805). Do not convert directly to concrete strength or certify structural adequacy without calibration cores.'
    })
  }

  const lowStrengthSpecimens = specimens.filter((s) => s.isLowStrength)
  const engineeringNotes: string[] = []
  if (lowStrengthSpecimens.length > 0) {
    engineeringNotes.push(
      `${lowStrengthSpecimens.length} cube specimen(s) flagged for low strength, > 15% batch drop, or abnormal failure mode; review concrete placement records and core/NDT follow-up if needed.`
    )
  }
  if (densityStats.outlierCount > 0) {
    engineeringNotes.push(
      `${densityStats.outlierCount} concrete cube specimen(s) measured saturated density outside 2000–2600 kg/m³; verify specimen compaction or weighing records.`
    )
  }
  if (reboundHammerSummaries.some((r) => r.highVariabilityFlag)) {
    engineeringNotes.push(
      'One or more Rebound Hammer readings exhibit high scatter (Std Dev > 5 or >= 2 outliers); review surface preparation and carbonation.'
    )
  }

  return {
    engineVersion: CONCRETE_ANALYSIS_ENGINE_VERSION,
    specimens,
    batches,
    gradeSummaries,
    strengthDevelopment,
    lowStrengthSpecimens,
    reboundHammerSummaries,
    densityStats,
    structuralAdequacyDisclaimer:
      'Engineering Caution: Concrete cube compressive strength and Rebound Hammer indices represent tested specimens only and do NOT automatically certify in-situ structural adequacy. Final structural assessment requires review by a qualified Structural/Materials Engineer.',
    unavailableTestsNote:
      'Concrete Cylinder Compressive Strength does not currently have a dedicated lab test module in MyLab (Cube Crushing & Rebound Hammer are active).',
    engineeringNotes
  }
}

export function buildCementReadinessDescriptor(): CementModuleReadiness {
  return {
    status: 'AWAITING_TEST_MODULES',
    supportedParameters: [
      {
        parameter: 'Fineness (Blaine / Sieve Residue)',
        typicalUnits: 'm²/kg or %',
        referenceStandards: 'BS EN 196-6 / ASTM C204',
        moduleStatus: 'NOT_YET_CONFIGURED'
      },
      {
        parameter: 'Standard Consistency',
        typicalUnits: '% water',
        referenceStandards: 'BS EN 196-3 / ASTM C187',
        moduleStatus: 'NOT_YET_CONFIGURED'
      },
      {
        parameter: 'Initial Setting Time',
        typicalUnits: 'min',
        referenceStandards: 'BS EN 196-3 / ASTM C191',
        moduleStatus: 'NOT_YET_CONFIGURED'
      },
      {
        parameter: 'Final Setting Time',
        typicalUnits: 'min',
        referenceStandards: 'BS EN 196-3 / ASTM C191',
        moduleStatus: 'NOT_YET_CONFIGURED'
      },
      {
        parameter: 'Soundness (Le Chatelier / Autoclave)',
        typicalUnits: 'mm or %',
        referenceStandards: 'BS EN 196-3 / ASTM C151',
        moduleStatus: 'NOT_YET_CONFIGURED'
      },
      {
        parameter: 'Cement Mortar Compressive Strength (2d / 7d / 28d)',
        typicalUnits: 'MPa',
        referenceStandards: 'BS EN 196-1 / ASTM C109',
        moduleStatus: 'NOT_YET_CONFIGURED'
      },
      {
        parameter: 'Specific Gravity of Cement',
        typicalUnits: '—',
        referenceStandards: 'ASTM C188',
        moduleStatus: 'NOT_YET_CONFIGURED'
      }
    ],
    architectureNote:
      'No Cement laboratory test entry modules are currently implemented in MyLab. Per strict engineering integrity rules, no fabricated inputs, formulas, or acceptance limits are generated until validated Cement test modules are enabled.'
  }
}
