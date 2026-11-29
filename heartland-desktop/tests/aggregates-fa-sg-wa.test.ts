import { rmSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { calculateFineAggregateSg } from '../src/main/engineering/lab/aggregates'
import {
  AGG_FA_SG_DOC_META,
  type AggregateSgResult,
  type FineAggSgRawInput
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
  buildFineSgSheet,
  buildGeneralSummarySheet,
  exportAggSgXlsx,
  generateAggSgXlsxBuffer
} from '../src/main/services/aggregateSgExport'
const SAMPLE_FINE_AGG_SG: FineAggSgRawInput = {
  sampleDescription: 'Quarry Dust',
  source: 'Quarry A',
  materialDescription: 'Quarry Dust (0–5 mm)',
  approvedBy: AGG_FA_SG_DOC_META.approvedBy,
  trials: [
    { trialId: 'Test 1', pycnometerNo: 'P-01', ssdMassBG: 500.0, pycnometerSampleWaterMassDG: 952.1, pycnometerWaterMassCG: 650.0, ovenDryMassAG: 496.5, waterTempC: 23 },
    { trialId: 'Test 2', pycnometerNo: 'P-02', ssdMassBG: 500.0, pycnometerSampleWaterMassDG: 951.9, pycnometerWaterMassCG: 650.0, ovenDryMassAG: 496.4, waterTempC: 23 }
  ]
}

const SAMPLE_FINE_SG_ALT: FineAggSgRawInput = {
  sampleDescription: 'Quarry Dust',
  source: 'Quarry B',
  materialDescription: 'Crushed Granite Quarry Dust',
  trials: [
    { trialId: 'Test 1', pycnometerNo: 'P-01', ssdMassBG: 500.0, pycnometerSampleWaterMassDG: 952.6, pycnometerWaterMassCG: 650.0, ovenDryMassAG: 496.8, waterTempC: 23 },
    { trialId: 'Test 2', pycnometerNo: 'P-02', ssdMassBG: 500.0, pycnometerSampleWaterMassDG: 952.8, pycnometerWaterMassCG: 650.0, ovenDryMassAG: 496.9, waterTempC: 23 }
  ]
}

describe('Fine Aggregate Specific Gravity & Water Absorption — HEL/TF/3-B (AASHTO T 84)', () => {
  it('defines exact HEL/TF/3-B controlled document metadata', () => {
    expect(AGG_FA_SG_DOC_META.formCode).toBe('HEL/TF/3-B')
    expect(AGG_FA_SG_DOC_META.standard).toBe('AASHTO T 84')
    expect(AGG_FA_SG_DOC_META.revNo).toBe('2')
    expect(AGG_FA_SG_DOC_META.issueNo).toBe('3')
    expect(AGG_FA_SG_DOC_META.effectiveDate).toBe('2025-05-01')
    expect(AGG_FA_SG_DOC_META.revisionDate).toBe('2030-04-30')
    expect(AGG_FA_SG_DOC_META.approvedBy).toBe('Eng. Lawrence Ojambo')
  })

  it('calculates AASHTO T 84 SG & Water Absorption with HEL/TF/3-B A/B/C/D mapping and rejects invalid masses', () => {
    // Test 1: A = 500.0, B = 952.1, C = 650.0, D = 496.5 => disp = 500 + 650 - 952.1 = 197.9
    // Bulk OD = 496.5 / 197.9 = 2.509; Bulk SSD = 500 / 197.9 = 2.527; App = 496.5 / (496.5 + 650 - 952.1) = 496.5 / 194.4 = 2.554
    // Water Abs = ((500 - 496.5) / 496.5) * 100 = 0.70
    const out = calculateFineAggregateSg(SAMPLE_FINE_AGG_SG, '1.1.0')
    expect(out.validation.filter((v) => v.severity === 'error')).toHaveLength(0)

    const t1 = out.results.trials[0]
    expect(t1.vesselNo).toBe('P-01')
    expect(t1.ssdMassAG).toBe(500)
    expect(t1.pycnometerSampleWaterBG).toBe(952.1)
    expect(t1.pycnometerWaterOnlyCG).toBe(650)
    expect(t1.ovenDryMassDG).toBe(496.5)
    expect(t1.displacedWaterG).toBe(197.9)
    expect(t1.bulkSgOd).toBe(2.509)
    expect(t1.bulkSgSsd).toBe(2.527)
    expect(t1.apparentSg).toBe(2.554)
    expect(t1.waterAbsorptionPct).toBe(0.7)

    const glaOut = calculateFineAggregateSg(SAMPLE_FINE_SG_ALT, '1.1.0')
    expect(glaOut.validation.filter((v) => v.severity === 'error')).toHaveLength(0)
    expect(glaOut.results.averageBulkSgOd).toBe(2.519)
    expect(glaOut.results.averageWaterAbsorptionPct).toBe(0.63)

    // Invalid: D (oven-dry) > A (SSD) and invalid A + C - B <= 0
    const bad = calculateFineAggregateSg(
      {
        sampleDescription: 'Bad Sample',
        trials: [
          {
            trialId: 'Bad 1',
            pycnometerNo: 'P-99',
            ssdMassBG: 480,
            ovenDryMassAG: 500,
            pycnometerWaterMassCG: 650,
            pycnometerSampleWaterMassDG: 960,
            waterTempC: 23
          },
          {
            trialId: 'Bad 2',
            pycnometerNo: 'P-100',
            ssdMassBG: 500,
            ovenDryMassAG: 495,
            pycnometerWaterMassCG: 650,
            pycnometerSampleWaterMassDG: 1200,
            waterTempC: 23
          }
        ]
      },
      '1.1.0'
    )
    expect(bad.validation.filter((v) => v.severity === 'error')).toHaveLength(2)
  })

  it('seeds AASHTO T 84:2022 for FA_SPECIFIC_GRAVITY, runs DB lifecycle, and exports HEL/TF/3-B Excel workbook', async () => {
    const { ctx, cleanup } = makeCtx()
    let tmpPath: string | null = null
    try {
      const director = await seedDirector(ctx)
      const client = createClient(ctx.db, director, { name: 'Jesani Materials Ltd', contactPerson: 'QC Lead' })
      const project = createProject(ctx.db, director, {
        clientId: client.id,
        name: 'Fine Aggregate Certification',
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

      const faSgStds = listStandards(ctx.db, { testTypeCode: 'FA_SPECIFIC_GRAVITY' })
      const aashtoT84 = faSgStds.find((s) => s.standardCode === 'AASHTO T 84' && s.editionYear === '2022')
      expect(aashtoT84).toBeDefined()

      const labTest = createLabTest(ctx.db, director, {
        projectId: project.id,
        sampleId: sample.id,
        testTypeCode: 'FA_SPECIFIC_GRAVITY',
        standardEditionId: aashtoT84!.id
      })

      const rawInput: FineAggSgRawInput = {
        ...SAMPLE_FINE_AGG_SG,
        projectName: project.name,
        clientName: client.name,
        sampleNo: sample.reference,
        preparedBy: director.fullName
      }

      saveLabMeasurements(ctx.db, director, { id: labTest.id, rawInput })
      const detail = calculateLabTest(ctx.db, director, { id: labTest.id })
      const current = detail.resultsHistory.find((r) => r.isCurrent)
      expect(current).toBeDefined()
      const res = current!.results as AggregateSgResult
      expect(res.source).toBe('Quarry A')
      expect(res.averageBulkSgOd).toBe(2.508)
      expect(res.averageWaterAbsorptionPct).toBe(0.72)

      tmpPath = `${process.env.TEMP || '.'}/HEL-TF-3-B-FA-SG-WA-test-${labTest.id}.xlsx`
      const out = exportAggSgXlsx(ctx.db, director, tmpPath, { id: labTest.id })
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
        test_type_code: 'FA_SPECIFIC_GRAVITY',
        test_date: '2026-11-29',
        technician_name: director.fullName,
        status: 'DRAFT',
        raw_json: JSON.stringify(rawInput),
        results_json: JSON.stringify(res)
      }

      const sheet = buildFineSgSheet(dbRow, rawInput, res, 0, 1)
      expect(sheet.name).toBe('S.G F.A')
      const summary = buildGeneralSummarySheet([{ row: dbRow, raw: rawInput, res }])
      expect(summary.name).toBe('GENERAL SUMMARY')

      const buf = generateAggSgXlsxBuffer([{ row: dbRow, raw: rawInput, res }])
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
