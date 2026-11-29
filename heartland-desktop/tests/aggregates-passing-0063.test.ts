import { rmSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { calculatePassing0063 } from '../src/main/engineering/lab/aggregates'
import {
  AGG_FA_PASSING_0063_DOC_META,
  type AggregatePassing0063RawInput,
  type AggregatePassing0063Result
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
  buildPassing0063Sheet,
  buildPassing0063SummarySheet,
  exportAggPassing0063Xlsx,
  generateAggPassing0063XlsxBuffer
} from '../src/main/services/aggregatePassing0063Export'
const SAMPLE_PASSING_0063: AggregatePassing0063RawInput = {
  source: 'Quarry A',
  sampleDescription: 'Quarry Dust (0–5 mm)',
  specMaxPassingPct: 5,
  approvedBy: AGG_FA_PASSING_0063_DOC_META.approvedBy,
  observations: '',
  trials: [
    { trialId: '1', initialDryMassAG: 500, dryMassAfterWashingBG: 483.0 },
    { trialId: '2', initialDryMassAG: 500, dryMassAfterWashingBG: 483.0 }
  ]
}

const SAMPLE_PASSING_0063_HIGH: AggregatePassing0063RawInput = {
  source: 'Quarry B',
  sampleDescription: 'Crushed Quarry Dust (0–5 mm)',
  specMaxPassingPct: 5,
  observations: '',
  trials: [
    { trialId: '1', initialDryMassAG: 500, dryMassAfterWashingBG: 466.5 },
    { trialId: '2', initialDryMassAG: 500, dryMassAfterWashingBG: 466.5 }
  ]
}

describe('Fine Aggregate Passing & Retained 0.063 mm Sieve — HEL/TF/3-D (AASHTO T 11)', () => {
  it('defines exact HEL/TF/3-D controlled metadata', () => {
    expect(AGG_FA_PASSING_0063_DOC_META.formCode).toBe('HEL/TF/3-D')
    expect(AGG_FA_PASSING_0063_DOC_META.standard).toBe('AASHTO T 11')
    expect(AGG_FA_PASSING_0063_DOC_META.sieveSizeMm).toBe(0.063)
    expect(AGG_FA_PASSING_0063_DOC_META.revNo).toBe('2')
    expect(AGG_FA_PASSING_0063_DOC_META.issueNo).toBe('3')
    expect(AGG_FA_PASSING_0063_DOC_META.effectiveDate).toBe('2025-05-01')
    expect(AGG_FA_PASSING_0063_DOC_META.revisionDate).toBe('2030-04-30')
    expect(AGG_FA_PASSING_0063_DOC_META.approvedBy).toBe('Eng. Lawrence Ojambo')
  })

  it('calculates AASHTO T 11 passing & retained 0.063 mm, skips blank columns, and validates B > A / spec limits', () => {
    const jesaniOut = calculatePassing0063(
      {
        ...SAMPLE_PASSING_0063,
        trials: [
          ...SAMPLE_PASSING_0063.trials,
          { trialId: '3', initialDryMassAG: 0, dryMassAfterWashingBG: 0 }
        ]
      },
      '1.1.0'
    )
    expect(jesaniOut.validation).toHaveLength(0)
    expect(jesaniOut.results.trials[2].active).toBe(false)
    expect(jesaniOut.results.trials[0].massPassingG).toBe(17)
    expect(jesaniOut.results.averagePctPassing0063).toBe(3.4)
    expect(jesaniOut.results.averagePctRetained0063).toBe(96.6)
    expect(jesaniOut.results.specPass).toBe(true)

    const glaOut = calculatePassing0063(SAMPLE_PASSING_0063_HIGH, '1.1.0')
    expect(glaOut.validation.filter((v) => v.severity === 'error')).toHaveLength(0)
    expect(glaOut.results.averagePctPassing0063).toBe(6.7)
    expect(glaOut.results.averagePctRetained0063).toBe(93.3)
    expect(glaOut.results.specPass).toBe(false)
    expect(glaOut.validation.some((v) => v.severity === 'warning' && v.field === 'specMaxPassingPct')).toBe(true)

    // Spread > 2% repeatability warning
    const spreadOut = calculatePassing0063(
      {
        observations: '',
        trials: [
          { trialId: '1', initialDryMassAG: 500, dryMassAfterWashingBG: 485 }, // 3.0%
          { trialId: '2', initialDryMassAG: 500, dryMassAfterWashingBG: 470 }  // 6.0%
        ]
      },
      '1.1.0'
    )
    expect(spreadOut.validation.some((v) => v.severity === 'warning' && v.message.includes('Repeatability'))).toBe(true)

    // Error when B > A
    const errOut = calculatePassing0063(
      {
        observations: '',
        trials: [{ trialId: '1', initialDryMassAG: 480, dryMassAfterWashingBG: 500 }]
      },
      '1.1.0'
    )
    expect(errOut.validation.some((v) => v.severity === 'error')).toBe(true)
    expect(errOut.results.averagePctPassing0063).toBeNull()
  })

  it('seeds FA_PASSING_0063 + AASHTO T 11:2020, runs DB lifecycle, and exports HEL/TF/3-D Excel workbook', async () => {
    const { ctx, cleanup } = makeCtx()
    let tmpPath: string | null = null
    try {
      const director = await seedDirector(ctx)
      const client = createClient(ctx.db, director, { name: 'Jesani Civil Ltd', contactPerson: 'QC Lead' })
      const project = createProject(ctx.db, director, {
        clientId: client.id,
        name: 'Aggregate Fines Verification',
        location: 'Kampala',
        projectType: 'Materials Testing'
      })
      const sample = createSample(ctx.db, director, {
        projectId: project.id,
        sampleType: 'BULK',
        description: 'Quarry Dust 0-5 mm',
        depthFromM: 0,
        depthToM: 0
      })

      const stds = listStandards(ctx.db, { testTypeCode: 'FA_PASSING_0063' })
      const aashtoT11 = stds.find((s) => s.standardCode === 'AASHTO T 11' && s.editionYear === '2020')
      expect(aashtoT11).toBeDefined()

      const labTest = createLabTest(ctx.db, director, {
        projectId: project.id,
        sampleId: sample.id,
        testTypeCode: 'FA_PASSING_0063',
        standardEditionId: aashtoT11!.id
      })

      const rawInput: AggregatePassing0063RawInput = {
        ...SAMPLE_PASSING_0063,
        projectName: project.name,
        clientName: client.name,
        sampleReference: sample.reference,
        preparedBy: director.fullName
      }

      saveLabMeasurements(ctx.db, director, { id: labTest.id, rawInput })
      const detail = calculateLabTest(ctx.db, director, { id: labTest.id })
      const current = detail.resultsHistory.find((r) => r.isCurrent)
      expect(current).toBeDefined()
      const res = current!.results as AggregatePassing0063Result
      expect(res.averagePctPassing0063).toBe(3.4)
      expect(res.averagePctRetained0063).toBe(96.6)
      expect(res.specPass).toBe(true)

      tmpPath = `${process.env.TEMP || '.'}/HEL-TF-3-D-Passing-0.063-test-${labTest.id}.xlsx`
      const out = exportAggPassing0063Xlsx(ctx.db, director, tmpPath, { id: labTest.id })
      expect(out.testsCount).toBe(1)
      expect(out.sheetsCount).toBe(2)

      const dbRow = {
        id: labTest.id,
        project_id: project.id,
        project_reference: project.reference,
        project_name: project.name,
        client_name: client.name,
        sample_reference: sample.reference,
        test_reference: detail.testReference,
        test_type_code: 'FA_PASSING_0063',
        test_date: '2026-11-29',
        technician_name: director.fullName,
        status: 'DRAFT',
        raw_json: JSON.stringify(rawInput),
        results_json: JSON.stringify(res)
      }

      const built = buildPassing0063Sheet(dbRow, rawInput, res, 0, 1)
      expect(built.sheet.name).toBe('Passing 0.063')
      const summary = buildPassing0063SummarySheet([{ row: dbRow, raw: rawInput, res, meta: built.meta }])
      expect(summary.name).toBe('SUMMARY')

      const buf = generateAggPassing0063XlsxBuffer([{ row: dbRow, raw: rawInput, res }])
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
