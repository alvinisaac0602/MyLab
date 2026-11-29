import { rmSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import {
  calculateElongation,
  calculateFlakiness
} from '../src/main/engineering/lab/aggregates'
import {
  AGG_SHAPE_DOC_META,
  BS812_ELONGATION_FRACTIONS,
  BS812_FLAKINESS_FRACTIONS,
  type ElongationRawInput,
  type FlakinessRawInput
} from '../src/shared/aggregates'
import { makeCtx, seedDirector } from './helpers'
import { createClient } from '../src/main/services/clients'
import { createProject } from '../src/main/services/projects'
import { createSample } from '../src/main/services/samples'
import {
  calculateLabTest,
  createLabTest,
  listStandards,
  saveLabMeasurements
} from '../src/main/services/labTests'
import {
  exportAggShapeXlsx,
  generateAggShapeXlsxBuffer
} from '../src/main/services/aggregateShapeExport'
const SAMPLE_FLAKINESS_INPUT: FlakinessRawInput = {
  sampleDescription: 'C/Agg 12-20mm',
  materialSource: 'Quarry A',
  approvedBy: AGG_SHAPE_DOC_META.approvedBy,
  observations: '',
  fractions: BS812_FLAKINESS_FRACTIONS.map((f) => {
    if (f.passingMm === 28 && f.retainedMm === 20) {
      return { fractionLabel: '28–20 mm', sieveRangeMm: '28 / 20', passingMm: 28, retainedMm: 20, gaugeDimensionMm: 14.4, fractionMassG: 140, gaugeMassG: 20 }
    }
    if (f.passingMm === 20 && f.retainedMm === 14) {
      return { fractionLabel: '20–14 mm', sieveRangeMm: '20 / 14', passingMm: 20, retainedMm: 14, gaugeDimensionMm: 10.2, fractionMassG: 1850, gaugeMassG: 418 }
    }
    if (f.passingMm === 14 && f.retainedMm === 10) {
      return { fractionLabel: '14–10 mm', sieveRangeMm: '14 / 10', passingMm: 14, retainedMm: 10, gaugeDimensionMm: 7.2, fractionMassG: 810, gaugeMassG: 227 }
    }
    return { fractionLabel: `${f.passingMm}–${f.retainedMm} mm`, sieveRangeMm: `${f.passingMm} / ${f.retainedMm}`, passingMm: f.passingMm, retainedMm: f.retainedMm, gaugeDimensionMm: f.slotWidthMm, fractionMassG: 0, gaugeMassG: 0 }
  })
}

const SAMPLE_ELONGATION_INPUT: ElongationRawInput = {
  sampleDescription: 'C/Agg 12-20mm',
  materialSource: 'Quarry A',
  approvedBy: AGG_SHAPE_DOC_META.approvedBy,
  observations: '',
  fractions: BS812_ELONGATION_FRACTIONS.map((f) => {
    if (f.passingMm === 20 && f.retainedMm === 14) {
      return { fractionLabel: '20–14 mm', sieveRangeMm: '20 / 14', passingMm: 20, retainedMm: 14, gaugeDimensionMm: 30.6, fractionMassG: 1500, gaugeMassG: 315 }
    }
    if (f.passingMm === 14 && f.retainedMm === 10) {
      return { fractionLabel: '14–10 mm', sieveRangeMm: '14 / 10', passingMm: 14, retainedMm: 10, gaugeDimensionMm: 21.6, fractionMassG: 700, gaugeMassG: 168 }
    }
    return { fractionLabel: `${f.passingMm}–${f.retainedMm} mm`, sieveRangeMm: `${f.passingMm} / ${f.retainedMm}`, passingMm: f.passingMm, retainedMm: f.retainedMm, gaugeDimensionMm: f.pinGapMm, fractionMassG: 0, gaugeMassG: 0 }
  }),
  companionFractions: SAMPLE_FLAKINESS_INPUT.fractions
}

describe('Flakiness Index (FI) & Elongation Index (EI) — HEL/TF/2-E (BS 812: 105.1 / 105.2)', () => {
  it('defines exact HEL/TF/2-E controlled metadata and BS 812 sieve/gauge dimensions', () => {
    expect(AGG_SHAPE_DOC_META.formCode).toBe('HEL/TF/2-E')
    expect(AGG_SHAPE_DOC_META.revNo).toBe('2')
    expect(AGG_SHAPE_DOC_META.issueNo).toBe('3')
    expect(AGG_SHAPE_DOC_META.effectiveDate).toBe('2025-05-01')
    expect(AGG_SHAPE_DOC_META.revisionDate).toBe('2030-04-30')
    expect(AGG_SHAPE_DOC_META.standardFi).toBe('BS 812: 105.1: 1989')
    expect(AGG_SHAPE_DOC_META.standardEi).toBe('BS 812: 105.2: 1990')
    expect(AGG_SHAPE_DOC_META.approvedBy).toBe('Eng. Lawrence Ojambo')

    expect(BS812_FLAKINESS_FRACTIONS.map((f) => f.slotWidthMm)).toEqual([33.9, 26.3, 19.7, 14.4, 10.2, 7.2, 4.9])
    expect(BS812_ELONGATION_FRACTIONS.map((f) => f.pinGapMm)).toEqual([78.75, 58.95, 43.2, 30.6, 21.6, 14.67])
    for (const f of BS812_ELONGATION_FRACTIONS) {
      expect(f.pinGapMm).toBeCloseTo(1.8 * 0.5 * (f.passingMm + f.retainedMm), 2)
    }
  })

  it('calculates Flakiness Index (FI) with zero-mass rows and < 5% fraction exclusion', () => {
    // GLA QUARRY C/Agg 12-20mm default benchmark:
    // 28-20: 140g (5.0% - included), 20-14: 1850g (66.1%), 14-10: 810g (28.9%) -> FI = 665 / 2800 = 23.8%
    const bench = calculateFlakiness(SAMPLE_FLAKINESS_INPUT, '1.1.0')
    expect(bench.validation.filter((v) => v.severity === 'error')).toHaveLength(0)
    expect(bench.results.subTotalMassG).toBe(2800)
    expect(bench.results.totalTestedMassG).toBe(2800)
    expect(bench.results.totalGaugeMassG).toBe(665)
    expect(bench.results.indexPct).toBe(23.8)

    // Exclude < 5% minor fraction test:
    // 28-20mm = 100g (3.57% < 5% -> EXCLUDED, passing 60g)
    // 20-14mm = 1890g (67.5% -> included, passing 418g)
    // 14-10mm = 810g (28.93% -> included, passing 227g)
    // Included total = 2700g, included passing = 645g -> FI = 645/2700 = 23.9% (whereas unexcluded would be 705/2800 = 25.2%)
    const exclInput: FlakinessRawInput = {
      observations: '',
      fractions: [
        { fractionLabel: '28–20 mm', sieveRangeMm: '28 / 20', passingMm: 28, retainedMm: 20, gaugeDimensionMm: 14.4, fractionMassG: 100, gaugeMassG: 60 },
        { fractionLabel: '20–14 mm', sieveRangeMm: '20 / 14', passingMm: 20, retainedMm: 14, gaugeDimensionMm: 10.2, fractionMassG: 1890, gaugeMassG: 418 },
        { fractionLabel: '14–10 mm', sieveRangeMm: '14 / 10', passingMm: 14, retainedMm: 10, gaugeDimensionMm: 7.2, fractionMassG: 810, gaugeMassG: 227 },
        { fractionLabel: '10–6.3 mm', sieveRangeMm: '10 / 6.3', passingMm: 10, retainedMm: 6.3, gaugeDimensionMm: 4.9, fractionMassG: 0, gaugeMassG: 0 }
      ]
    }
    const res = calculateFlakiness(exclInput, '1.1.0')
    expect(res.results.subTotalMassG).toBe(2800)
    expect(res.results.fractions[0].excludedBelow5Pct).toBe(true)
    expect(res.results.fractions[1].excludedBelow5Pct).toBe(false)
    expect(res.results.totalTestedMassG).toBe(2700)
    expect(res.results.totalGaugeMassG).toBe(645)
    expect(res.results.indexPct).toBe(23.9)
  })

  it('calculates Elongation Index (EI) with < 5% exclusion and companion FI section', () => {
    const input: ElongationRawInput = {
      ...SAMPLE_ELONGATION_INPUT,
      fractions: [
        { fractionLabel: '50–37.5 mm', sieveRangeMm: '50 / 37.5', passingMm: 50, retainedMm: 37.5, gaugeDimensionMm: 78.75, fractionMassG: 0, gaugeMassG: 0 },
        { fractionLabel: '37.5–28 mm', sieveRangeMm: '37.5 / 28', passingMm: 37.5, retainedMm: 28, gaugeDimensionMm: 58.95, fractionMassG: 60, gaugeMassG: 30 }, // 3% -> excluded
        { fractionLabel: '28–20 mm', sieveRangeMm: '28 / 20', passingMm: 28, retainedMm: 20, gaugeDimensionMm: 43.2, fractionMassG: 0, gaugeMassG: 0 },
        { fractionLabel: '20–14 mm', sieveRangeMm: '20 / 14', passingMm: 20, retainedMm: 14, gaugeDimensionMm: 30.6, fractionMassG: 1240, gaugeMassG: 248 },
        { fractionLabel: '14–10 mm', sieveRangeMm: '14 / 10', passingMm: 14, retainedMm: 10, gaugeDimensionMm: 21.6, fractionMassG: 700, gaugeMassG: 140 },
        { fractionLabel: '10–6.3 mm', sieveRangeMm: '10 / 6.3', passingMm: 10, retainedMm: 6.3, gaugeDimensionMm: 14.67, fractionMassG: 0, gaugeMassG: 0 }
      ],
      companionFractions: SAMPLE_FLAKINESS_INPUT.fractions
    }

    const res = calculateElongation(input, '1.1.0')
    expect(res.validation.filter((v) => v.severity === 'error')).toHaveLength(0)
    expect(res.results.subTotalMassG).toBe(2000)
    // Included: 1240 + 700 = 1940g; Retained = 248 + 140 = 388g -> EI = 388 / 1940 = 20.0%
    expect(res.results.totalTestedMassG).toBe(1940)
    expect(res.results.totalGaugeMassG).toBe(388)
    expect(res.results.indexPct).toBe(20.0)
    expect(res.results.companionResult).not.toBeNull()
    expect(res.results.companionResult!.indexKind).toBe('FLAKINESS')
    expect(res.results.companionResult!.indexPct).toBe(23.8)
  })

  it('flags validation errors when gauge mass exceeds fraction mass or all fractions are zero', () => {
    const badGauge = calculateFlakiness(
      {
        observations: '',
        fractions: [{ fractionLabel: '20–14 mm', sieveRangeMm: '20 / 14', fractionMassG: 500, gaugeMassG: 600 }]
      },
      '1.1.0'
    )
    expect(badGauge.validation.some((v) => v.severity === 'error' && v.message.includes('cannot exceed'))).toBe(true)
    expect(badGauge.results.indexPct).toBeNull()

    const allZero = calculateElongation(
      {
        observations: '',
        fractions: [{ fractionLabel: '20–14 mm', sieveRangeMm: '20 / 14', fractionMassG: 0, gaugeMassG: 0 }]
      },
      '1.1.0'
    )
    expect(allZero.validation.some((v) => v.severity === 'error' && v.message.includes('positive mass'))).toBe(true)
    expect(allZero.results.indexPct).toBeNull()
  })

  it('runs full DB lifecycle and generates valid HEL/TF/2-E Excel workbook buffer', async () => {
    const { ctx, cleanup } = makeCtx()
    let tmpPath: string | null = null
    try {
      const director = await seedDirector(ctx)
      const client = createClient(ctx.db, director, { name: 'GLA Quarry Ltd', contactPerson: 'Lab Lead' })
      const project = createProject(ctx.db, director, {
        clientId: client.id,
        name: 'GLA Quarry Shape Testing',
        location: 'Kampala',
        projectType: 'Materials Testing'
      })
      const sample = createSample(ctx.db, director, {
        projectId: project.id,
        sampleType: 'BULK',
        description: 'C/Agg 12-20mm',
        depthFromM: 0,
        depthToM: 0
      })

      const fiStds = listStandards(ctx.db, { testTypeCode: 'CA_FLAKINESS' })
      expect(fiStds.length).toBeGreaterThan(0)

      const labTest = createLabTest(ctx.db, director, {
        projectId: project.id,
        sampleId: sample.id,
        testTypeCode: 'CA_FLAKINESS',
        standardEditionId: fiStds[0].id
      })

      const rawInput: FlakinessRawInput = {
        ...SAMPLE_FLAKINESS_INPUT,
        projectName: project.name,
        clientName: client.name,
        sampleReference: sample.reference,
        totalSampleMassG: 2800,
        companionTotalSampleMassG: 2200,
        companionFractions: SAMPLE_ELONGATION_INPUT.fractions
      }

      saveLabMeasurements(ctx.db, director, { id: labTest.id, rawInput })
      const detail = calculateLabTest(ctx.db, director, { id: labTest.id })
      const current = detail.resultsHistory.find((r) => r.isCurrent)
      expect(current).toBeDefined()
      const shapeRes = current!.results as { indexPct: number; companionResult?: { indexPct: number } }
      expect(shapeRes.indexPct).toBe(23.8)
      expect(shapeRes.companionResult?.indexPct).toBe(22.0)

      tmpPath = `${process.env.TEMP || '.'}/HEL-TF-2-E-test-${labTest.id}.xlsx`
      const out = exportAggShapeXlsx(ctx.db, director, tmpPath, { id: labTest.id })
      expect(out.testsCount).toBe(1)
      expect(out.sheetsCount).toBe(2)

      const directBuf = generateAggShapeXlsxBuffer([
        {
          row: {
            id: labTest.id,
            project_id: project.id,
            project_reference: project.reference,
            project_name: project.name,
            client_name: client.name,
            sample_reference: sample.reference,
            test_reference: detail.testReference,
            test_type_code: 'CA_FLAKINESS',
            test_date: '2026-11-29',
            technician_name: director.fullName,
            status: 'DRAFT',
            raw_json: JSON.stringify(rawInput),
            results_json: JSON.stringify(current!.results)
          },
          raw: rawInput,
          res: current!.results as ReturnType<typeof calculateFlakiness>['results']
        }
      ])
      expect(directBuf[0]).toBe(0x50)
      expect(directBuf[1]).toBe(0x4b)
      expect(directBuf[2]).toBe(0x03)
      expect(directBuf[3]).toBe(0x04)
    } finally {
      if (tmpPath) rmSync(tmpPath, { force: true })
      cleanup()
    }
  })
})
