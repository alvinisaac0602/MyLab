import { rmSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { calculateAiv } from '../src/main/engineering/lab/aggregates'
import {
  AGG_AIV_DOC_META,
  type AggregateAivRawInput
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
  exportAggAivXlsx,
  generateAggAivXlsxBuffer
} from '../src/main/services/aggregateAivExport'
const SAMPLE_HEL_AIV_INPUT: AggregateAivRawInput = {
  sampleDescription: 'Crushed Granite 10–14 mm',
  source: 'Quarry A',
  specifiedLimit: '≤ 30% Wearing Surface / ≤ 45% Other Concrete',
  approvedBy: AGG_AIV_DOC_META.approvedBy,
  observations: '',
  trials: [
    {
      trialId: 'Run 1',
      aggregateFraction: '10–14 mm',
      testSieveMm: 2.36,
      initialMassG: 350.0,
      massAfterCrushingG: 350.0,
      retainedMassG: 292.2,
      passingMassG: 57.6,
      appliedLoadKn: null,
      blows: 15
    },
    {
      trialId: 'Run 2',
      aggregateFraction: '10–14 mm',
      testSieveMm: 2.36,
      initialMassG: 352.0,
      massAfterCrushingG: 351.8,
      retainedMassG: 293.8,
      passingMassG: 57.8,
      appliedLoadKn: null,
      blows: 15
    },
    {
      trialId: 'Run 3',
      aggregateFraction: '10–14 mm',
      testSieveMm: 2.36,
      initialMassG: 348.5,
      massAfterCrushingG: 348.4,
      retainedMassG: 290.5,
      passingMassG: 57.7,
      appliedLoadKn: null,
      blows: 15
    }
  ]
}

describe('Aggregate Impact Value (A.I.V.) — HEL/TF/2-G (BS 812: Part 112: 1990)', () => {
  it('defines exact HEL/TF/2-G controlled document metadata', () => {
    expect(AGG_AIV_DOC_META.formCode).toBe('HEL/TF/2-G')
    expect(AGG_AIV_DOC_META.revNo).toBe('2')
    expect(AGG_AIV_DOC_META.issueNo).toBe('3')
    expect(AGG_AIV_DOC_META.effectiveDate).toBe('2025-05-01')
    expect(AGG_AIV_DOC_META.revisionDate).toBe('2030-04-30')
    expect(AGG_AIV_DOC_META.massBalanceLimitG).toBe(1)
    expect(AGG_AIV_DOC_META.approvedBy).toBe('Eng. Lawrence Ojambo')
  })

  it('calculates 3-run AIV ((D / B) * 100), average, and spread within 1 g mass balance', () => {
    // Run 1: 57.6 / 350.0 = 16.5% (check: 292.2 + 57.6 = 349.8 vs 350.0 -> diff -0.2 g, OK)
    // Run 2: 57.8 / 351.8 = 16.4% (check: 293.8 + 57.8 = 351.6 vs 351.8 -> diff -0.2 g, OK)
    // Run 3: 57.7 / 348.4 = 16.6% (check: 290.5 + 57.7 = 348.2 vs 348.4 -> diff -0.2 g, OK)
    const out = calculateAiv(SAMPLE_HEL_AIV_INPUT, '1.1.0')
    expect(out.validation).toHaveLength(0)
    expect(out.results.trials.map((t) => t.valuePct)).toEqual([16.5, 16.4, 16.6])
    expect(out.results.averagePct).toBe(16.5)
    expect(out.results.spreadPct).toBe(0.2)
  })

  it('emits repeat-test warning when |(C + D) - B| > 1.0 g and passes when <= 1.0 g', () => {
    const exact1g: AggregateAivRawInput = {
      observations: '',
      trials: [
        {
          trialId: 'Run 1',
          aggregateFraction: '10–14 mm',
          testSieveMm: 2.36,
          initialMassG: 350.0,
          massAfterCrushingG: 350.0,
          retainedMassG: 293.0,
          passingMassG: 56.0, // C + D = 349.0 -> diff -1.0 g (boundary OK)
          blows: 15
        }
      ]
    }
    const okOut = calculateAiv(exact1g, '1.1.0')
    expect(okOut.validation).toHaveLength(0)

    const over1g: AggregateAivRawInput = {
      observations: '',
      trials: [
        {
          trialId: 'Run 1',
          aggregateFraction: '10–14 mm',
          testSieveMm: 2.36,
          initialMassG: 350.0,
          massAfterCrushingG: 350.0,
          retainedMassG: 296.0,
          passingMassG: 56.0, // C + D = 352.0 -> diff +2.0 g (> 1 g)
          blows: 15
        }
      ]
    }
    const warnOut = calculateAiv(over1g, '1.1.0')
    expect(
      warnOut.validation.some(
        (v) => v.severity === 'warning' && v.message.includes('> 1 g') && v.message.includes('repeat the test')
      )
    ).toBe(true)
  })

  it('rejects invalid masses when D > B or A <= 0', () => {
    const badD = calculateAiv(
      {
        observations: '',
        trials: [
          {
            trialId: 'Run 1',
            aggregateFraction: '10–14 mm',
            testSieveMm: 2.36,
            initialMassG: 350,
            massAfterCrushingG: 349,
            passingMassG: 360
          }
        ]
      },
      '1.1.0'
    )
    expect(badD.validation.some((v) => v.severity === 'error')).toBe(true)
    expect(badD.results.averagePct).toBeNull()

    const badA = calculateAiv(
      {
        observations: '',
        trials: [
          {
            trialId: 'Run 1',
            aggregateFraction: '10–14 mm',
            testSieveMm: 2.36,
            initialMassG: 0,
            passingMassG: 10
          }
        ]
      },
      '1.1.0'
    )
    expect(badA.validation.some((v) => v.severity === 'error')).toBe(true)
    expect(badA.results.averagePct).toBeNull()
  })

  it('runs full DB lifecycle and generates valid HEL/TF/2-G AIV Excel workbook buffer', async () => {
    const { ctx, cleanup } = makeCtx()
    let tmpPath: string | null = null
    try {
      const director = await seedDirector(ctx)
      const client = createClient(ctx.db, director, { name: 'GLA Quarry Ltd', contactPerson: 'Materials Lead' })
      const project = createProject(ctx.db, director, {
        clientId: client.id,
        name: 'GLA Quarry Impact Resistance',
        location: 'Kampala',
        projectType: 'Materials Testing'
      })
      const sample = createSample(ctx.db, director, {
        projectId: project.id,
        sampleType: 'BULK',
        description: 'C/Agg 10-14mm',
        depthFromM: 0,
        depthToM: 0
      })

      const aivStds = listStandards(ctx.db, { testTypeCode: 'CA_AIV' })
      expect(aivStds.length).toBeGreaterThan(0)

      const labTest = createLabTest(ctx.db, director, {
        projectId: project.id,
        sampleId: sample.id,
        testTypeCode: 'CA_AIV',
        standardEditionId: aivStds[0].id
      })

      const rawInput: AggregateAivRawInput = {
        ...SAMPLE_HEL_AIV_INPUT,
        projectName: project.name,
        clientName: client.name,
        sampleReference: sample.reference
      }

      saveLabMeasurements(ctx.db, director, { id: labTest.id, rawInput })
      const detail = calculateLabTest(ctx.db, director, { id: labTest.id })
      const current = detail.resultsHistory.find((r) => r.isCurrent)
      expect(current).toBeDefined()
      const res = current!.results as { averagePct: number; spreadPct: number }
      expect(res.averagePct).toBe(16.5)
      expect(res.spreadPct).toBe(0.2)

      tmpPath = `${process.env.TEMP || '.'}/HEL-TF-2-G-AIV-test-${labTest.id}.xlsx`
      const out = exportAggAivXlsx(ctx.db, director, tmpPath, { id: labTest.id })
      expect(out.testsCount).toBe(1)
      expect(out.sheetsCount).toBe(2)

      const buf = generateAggAivXlsxBuffer([
        {
          row: {
            id: labTest.id,
            project_id: project.id,
            project_reference: project.reference,
            project_name: project.name,
            client_name: client.name,
            sample_reference: sample.reference,
            test_reference: detail.testReference,
            test_type_code: 'CA_AIV',
            test_date: '2026-11-29',
            technician_name: director.fullName,
            status: 'DRAFT',
            raw_json: JSON.stringify(rawInput),
            results_json: JSON.stringify(current!.results)
          },
          raw: rawInput,
          res: current!.results as ReturnType<typeof calculateAiv>['results']
        }
      ])
      expect(buf[0]).toBe(0x50)
      expect(buf[1]).toBe(0x4b)
      expect(buf[2]).toBe(0x03)
      expect(buf[3]).toBe(0x04)
    } finally {
      if (tmpPath) rmSync(tmpPath, { force: true })
      cleanup()
    }
  })
})
