import { rmSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { calculateTfv } from '../src/main/engineering/lab/aggregates'
import {
  AGG_TFV_DOC_META,
  type AggregateTfvRawInput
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
  exportAggTfvXlsx,
  generateAggTfvXlsxBuffer
} from '../src/main/services/aggregateTfvExport'
const SAMPLE_TFV_INPUT: AggregateTfvRawInput = {
  sampleDescription: 'Crushed Granite 10–14 mm',
  source: 'Quarry A',
  testSieveMm: 2.36,
  specMinTfvKn: 110,
  specMinWetDryPct: 75,
  approvedBy: AGG_TFV_DOC_META.approvedBy,
  observations: '',
  dryTrials: [
    { trialId: '1', crushingForceKn: 215, massAfterCrushingM1G: 2910, massRetainedM3G: 2622, massPassingM2G: 288, discarded: false },
    { trialId: '2', crushingForceKn: 215, massAfterCrushingM1G: 2905, massRetainedM3G: 2612, massPassingM2G: 293, discarded: false },
    { trialId: '3', crushingForceKn: 0, massAfterCrushingM1G: 0, massRetainedM3G: null, massPassingM2G: 0, discarded: false }
  ],
  soakedTrials: [
    { trialId: '1', crushingForceKn: 190, massAfterCrushingM1G: 2900, massRetainedM3G: 2605, massPassingM2G: 295, discarded: false },
    { trialId: '2', crushingForceKn: 190, massAfterCrushingM1G: 2895, massRetainedM3G: 2602, massPassingM2G: 293, discarded: false },
    { trialId: '3', crushingForceKn: 0, massAfterCrushingM1G: 0, massRetainedM3G: null, massPassingM2G: 0, discarded: false }
  ]
}

describe('Aggregate 10% Fines Value (TFV Dry & Soaked) — HEL/TF/2-F (BS 812: Part 111: 1990)', () => {
  it('defines exact HEL/TF/2-F controlled document metadata and thresholds', () => {
    expect(AGG_TFV_DOC_META.formCode).toBe('HEL/TF/2-F')
    expect(AGG_TFV_DOC_META.revNo).toBe('2')
    expect(AGG_TFV_DOC_META.issueNo).toBe('3')
    expect(AGG_TFV_DOC_META.effectiveDate).toBe('2025-05-01')
    expect(AGG_TFV_DOC_META.revisionDate).toBe('2030-04-30')
    expect(AGG_TFV_DOC_META.minFinesPct).toBe(7.5)
    expect(AGG_TFV_DOC_META.maxFinesPct).toBe(12.5)
    expect(AGG_TFV_DOC_META.defaultMinTfvKn).toBe(110)
    expect(AGG_TFV_DOC_META.defaultMinWetDryPct).toBe(75)
    expect(AGG_TFV_DOC_META.approvedBy).toBe('Eng. Lawrence Ojambo')
  })

  it('calculates exact BS 812-111 Dry & Soaked TFV and Wet/Dry ratio while ignoring empty columns', () => {
    // Dry 1: 288 / 2910 * 100 = 9.90%, Dry 2: 293 / 2905 * 100 = 10.09%, mean m = 10.00%, f = 215 -> F_dry = (14*215)/(10+4) = 215.0 kN
    // Soaked 1: 295 / 2900 * 100 = 10.17%, Soaked 2: 293 / 2895 * 100 = 10.12%, mean m = 10.15%, f = 190 -> F_soaked = (14*190)/(14.15) = 188.0 kN
    // Wet/Dry = 188.0 / 215.0 * 100 = 87.4%
    const out = calculateTfv(SAMPLE_TFV_INPUT, '1.1.0')
    expect(out.validation).toHaveLength(0)

    expect(out.results.dry.trials[2].active).toBe(false)
    expect(out.results.dry.averageFinesPctM).toBe(10)
    expect(out.results.dry.averageForceKn).toBe(215)
    expect(out.results.dry.tfvKn).toBe(215)

    expect(out.results.soaked.trials[2].active).toBe(false)
    expect(out.results.soaked.averageFinesPctM).toBe(10.15)
    expect(out.results.soaked.averageForceKn).toBe(190)
    expect(out.results.soaked.tfvKn).toBe(188)

    expect(out.results.wetDryRatioPct).toBe(87.4)
    expect(out.results.drySpecPass).toBe(true)
    expect(out.results.soakedSpecPass).toBe(true)
    expect(out.results.wetDrySpecPass).toBe(true)
  })

  it('flags out-of-window fines (7.5%–12.5%), excludes discarded runs, and flags >10g balance & spec failures', () => {
    const input: AggregateTfvRawInput = {
      specMinTfvKn: 110,
      specMinWetDryPct: 75,
      observations: '',
      dryTrials: [
        { trialId: '1', crushingForceKn: 100, massAfterCrushingM1G: 2800, massRetainedM3G: 2630, massPassingM2G: 170, discarded: true }, // 6.07% (<7.5% discarded)
        { trialId: '2', crushingForceKn: 140, massAfterCrushingM1G: 2800, massRetainedM3G: 2540, massPassingM2G: 280, discarded: false } // 10.0%
      ],
      soakedTrials: [
        { trialId: '1', crushingForceKn: 95, massAfterCrushingM1G: 2800, massRetainedM3G: 2500, massPassingM2G: 280, discarded: false } // M3+M2=2780 vs 2800 (-20g warn), F_soaked=95 < 110 (warn), Wet/Dry=67.9% < 75% (warn)
      ]
    }
    const out = calculateTfv(input, '1.1.0')
    expect(out.validation.some((v) => v.severity === 'warning' && v.message.includes('> 10 g'))).toBe(true)
    expect(out.validation.some((v) => v.severity === 'warning' && v.message.includes('> 110 kN'))).toBe(true)
    expect(out.validation.some((v) => v.severity === 'warning' && v.message.includes('> 75%'))).toBe(true)
    // Discarded dry trial 1 must not pollute average! Only trial 2 counts: f=140, m=10.0% => F_dry = 140.0 kN
    expect(out.results.dry.tfvKn).toBe(140)
    expect(out.results.soaked.tfvKn).toBe(95)
    expect(out.results.wetDryRatioPct).toBe(67.9)
    expect(out.results.drySpecPass).toBe(true)
    expect(out.results.soakedSpecPass).toBe(false)
    expect(out.results.wetDrySpecPass).toBe(false)

    // Non-discarded out-of-range trial triggers 7.5%-12.5% warning
    const outWarn = calculateTfv(
      {
        observations: '',
        dryTrials: [{ trialId: '1', crushingForceKn: 250, massAfterCrushingM1G: 2800, massPassingM2G: 420 }], // 15% > 12.5%
        soakedTrials: []
      },
      '1.1.0'
    )
    expect(outWarn.validation.some((v) => v.severity === 'warning' && v.message.includes('7.5%–12.5%'))).toBe(true)
  })

  it('seeds CA_TFV + BS 812-111:1990, runs DB lifecycle, and exports valid HEL/TF/2-F Excel workbook', async () => {
    const { ctx, cleanup } = makeCtx()
    let tmpPath: string | null = null
    try {
      const director = await seedDirector(ctx)
      const client = createClient(ctx.db, director, { name: 'GLA Quarry Ltd', contactPerson: 'Materials Lead' })
      const project = createProject(ctx.db, director, {
        clientId: client.id,
        name: 'GLA Quarry TFV Compliance',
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

      const tfvStds = listStandards(ctx.db, { testTypeCode: 'CA_TFV' })
      expect(tfvStds.some((s) => s.standardCode === 'BS 812-111' && s.editionYear === '1990')).toBe(true)

      const labTest = createLabTest(ctx.db, director, {
        projectId: project.id,
        sampleId: sample.id,
        testTypeCode: 'CA_TFV',
        standardEditionId: tfvStds[0].id
      })

      const rawInput: AggregateTfvRawInput = {
        ...SAMPLE_TFV_INPUT,
        projectName: project.name,
        clientName: client.name,
        sampleReference: sample.reference
      }

      saveLabMeasurements(ctx.db, director, { id: labTest.id, rawInput })
      const detail = calculateLabTest(ctx.db, director, { id: labTest.id })
      const current = detail.resultsHistory.find((r) => r.isCurrent)
      expect(current).toBeDefined()
      const tfvRes = current!.results as { dry: { tfvKn: number }; soaked: { tfvKn: number }; wetDryRatioPct: number }
      expect(tfvRes.dry.tfvKn).toBe(215)
      expect(tfvRes.soaked.tfvKn).toBe(188)
      expect(tfvRes.wetDryRatioPct).toBe(87.4)

      tmpPath = `${process.env.TEMP || '.'}/HEL-TF-2-F-TFV-test-${labTest.id}.xlsx`
      const out = exportAggTfvXlsx(ctx.db, director, tmpPath, { id: labTest.id })
      expect(out.testsCount).toBe(1)
      expect(out.sheetsCount).toBe(2)

      const buf = generateAggTfvXlsxBuffer([
        {
          row: {
            id: labTest.id,
            project_id: project.id,
            project_reference: project.reference,
            project_name: project.name,
            client_name: client.name,
            sample_reference: sample.reference,
            test_reference: detail.testReference,
            test_type_code: 'CA_TFV',
            test_date: '2026-11-29',
            technician_name: director.fullName,
            status: 'DRAFT',
            raw_json: JSON.stringify(rawInput),
            results_json: JSON.stringify(current!.results)
          },
          raw: rawInput,
          res: current!.results as ReturnType<typeof calculateTfv>['results']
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
