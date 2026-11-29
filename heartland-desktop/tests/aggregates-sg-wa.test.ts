import { describe, expect, it } from 'vitest'
import { calculateCoarseAggregateSg } from '../src/main/engineering/lab/aggregates'
import {
  AGG_SG_DOC_META,
  type CoarseAggSgRawInput
} from '../src/shared/aggregates'
import { makeCtx, seedDirector } from './helpers'
import { createClient } from '../src/main/services/clients'
import { createProject } from '../src/main/services/projects'
import { createSample } from '../src/main/services/samples'
import {
  createLabTest,
  listStandards,
  saveLabMeasurements,
  calculateLabTest
} from '../src/main/services/labTests'
import {
  generateAggSgXlsxBuffer,
  exportAggSgXlsx
} from '../src/main/services/aggregateSgExport'
const COARSE_SG_FIXTURES = {
  '5-14mm': {
    sampleDescription: 'C/Agg 5-14mm',
    materialDescription: 'Crushed Granite 5-14mm',
    source: 'Quarry A',
    method: 'VESSEL' as const,
    trials: [
      { trialId: 'Test 1', vesselNo: 'V-01', ssdMassInAirBG: 1810.5, basketSampleInWaterBG: 3518.2, emptyBasketInWaterCG: 2401.1, ovenDryMassInAirAG: 1801.1, apparentMassInWaterCG: 1117.1, waterTempC: 23 },
      { trialId: 'Test 2', vesselNo: 'V-02', ssdMassInAirBG: 1811.2, basketSampleInWaterBG: 3518.9, emptyBasketInWaterCG: 2401.1, ovenDryMassInAirAG: 1801.8, apparentMassInWaterCG: 1117.8, waterTempC: 23 }
    ]
  },
  '12-20mm': {
    sampleDescription: 'C/Agg 12-20mm',
    materialDescription: 'Crushed Granite 12-20mm',
    source: 'Quarry A',
    method: 'VESSEL' as const,
    trials: [
      { trialId: 'Test 1', vesselNo: 'V-01', ssdMassInAirBG: 1812.8, basketSampleInWaterBG: 3520.4, emptyBasketInWaterCG: 2402.0, ovenDryMassInAirAG: 1803.4, apparentMassInWaterCG: 1118.4, waterTempC: 23 },
      { trialId: 'Test 2', vesselNo: 'V-02', ssdMassInAirBG: 1813.5, basketSampleInWaterBG: 3521.1, emptyBasketInWaterCG: 2402.0, ovenDryMassInAirAG: 1804.1, apparentMassInWaterCG: 1119.1, waterTempC: 23 }
    ]
  }
}

describe('Aggregate Specific Gravity & Water Absorption (HEL/TF/2-B — BS EN 1097-6:2013)', () => {
  it('has correct controlled document metadata according to HEL/TF/2-B', () => {
    expect(AGG_SG_DOC_META.formCode).toBe('HEL/TF/2-B')
    expect(AGG_SG_DOC_META.revNo).toBe('2')
    expect(AGG_SG_DOC_META.issueNo).toBe('3')
    expect(AGG_SG_DOC_META.effectiveDate).toBe('2025-05-01')
    expect(AGG_SG_DOC_META.revisionDate).toBe('2030-04-30')
    expect(AGG_SG_DOC_META.standard).toBe('BS EN 1097-6:2013')
    expect(AGG_SG_DOC_META.section).toBe('TEST FORMS')
    expect(AGG_SG_DOC_META.approvedBy).toBe('Eng. Lawrence Ojambo')
  })

  it('calculates exact relative densities and water absorption for GLA QUARRY 5-10mm (Vessel Method)', () => {
    const raw: CoarseAggSgRawInput = {
      sampleDescription: 'C/Agg 5-10mm',
      method: 'VESSEL',
      source: 'GLA QUARRY',
      materialDescription: 'Crushed Granite 5-10mm',
      trials: [
        {
          trialId: 'Test 1',
          vesselNo: 'V-01',
          ssdMassInAirBG: 1802.4, // A
          basketSampleInWaterBG: 3512.6, // B
          emptyBasketInWaterCG: 2399.8, // C
          ovenDryMassInAirAG: 1797.4, // D
          apparentMassInWaterCG: 1112.8,
          waterTempC: 23
        },
        {
          trialId: 'Test 2',
          vesselNo: 'V-02',
          ssdMassInAirBG: 1803.1, // A
          basketSampleInWaterBG: 3513.0, // B
          emptyBasketInWaterCG: 2399.8, // C
          ovenDryMassInAirAG: 1798.1, // D
          apparentMassInWaterCG: 1113.2,
          waterTempC: 23
        }
      ]
    }

    const { results, validation } = calculateCoarseAggregateSg(raw, '1.0.0')
    expect(validation.filter((v) => v.severity === 'error')).toHaveLength(0)

    // Test 1:
    // Displaced water = 1802.4 - (3512.6 - 2399.8) = 1802.4 - 1112.8 = 689.6 g
    // Bulk SG (OD) = 1797.4 / 689.6 = 2.606
    // Bulk SG (SSD) = 1802.4 / 689.6 = 2.614
    // Apparent SG = 1797.4 / (1797.4 - 1112.8) = 1797.4 / 684.6 = 2.625
    // Water Absorption = ((1802.4 - 1797.4) / 1797.4) * 100 = 0.278%
    const t1 = results.trials[0]
    expect(t1.vesselNo).toBe('V-01')
    expect(t1.bulkSgOd).toBe(2.606)
    expect(t1.bulkSgSsd).toBe(2.614)
    expect(t1.apparentSg).toBe(2.625)
    expect(t1.waterAbsorptionPct).toBe(0.278)

    // Test 2:
    // Displaced water = 1803.1 - (3513.0 - 2399.8) = 1803.1 - 1113.2 = 689.9 g
    // Bulk SG (OD) = 1798.1 / 689.9 = 2.606
    // Bulk SG (SSD) = 1803.1 / 689.9 = 2.614
    // Apparent SG = 1798.1 / (1798.1 - 1113.2) = 1798.1 / 684.9 = 2.625
    // Water Absorption = ((1803.1 - 1798.1) / 1798.1) * 100 = 0.278%
    const t2 = results.trials[1]
    expect(t2.vesselNo).toBe('V-02')
    expect(t2.bulkSgOd).toBe(2.606)
    expect(t2.bulkSgSsd).toBe(2.614)
    expect(t2.apparentSg).toBe(2.625)
    expect(t2.waterAbsorptionPct).toBe(0.278)

    // Averages
    expect(results.averageBulkSgOd).toBe(2.606)
    expect(results.averageBulkSgSsd).toBe(2.614)
    expect(results.averageApparentSg).toBe(2.625)
    expect(results.averageWaterAbsorptionPct).toBe(0.278)
  })

  it('calculates 5-14mm and 12-20mm aggregate SG & absorption fixtures correctly', () => {
    const p5_14 = COARSE_SG_FIXTURES['5-14mm']
    const res5_14 = calculateCoarseAggregateSg(p5_14, '1.0.0')
    expect(res5_14.results.averageBulkSgOd).toBe(2.598)
    expect(res5_14.results.averageBulkSgSsd).toBe(2.612)
    expect(res5_14.results.averageApparentSg).toBe(2.634)
    expect(res5_14.results.averageWaterAbsorptionPct).toBe(0.522)

    const p12_20 = COARSE_SG_FIXTURES['12-20mm']
    const res12_20 = calculateCoarseAggregateSg(p12_20, '1.0.0')
    expect(res12_20.results.averageBulkSgOd).toBe(2.598)
    expect(res12_20.results.averageBulkSgSsd).toBe(2.611)
    expect(res12_20.results.averageApparentSg).toBe(2.633)
    expect(res12_20.results.averageWaterAbsorptionPct).toBe(0.521)
  })

  it('generates an official Excel .xlsx workbook with GENERAL SUMMARY and HEL/TF/2-B sheet', () => {
    const raw: CoarseAggSgRawInput = {
      sampleDescription: 'GLA QUARRY C/Agg 5-10mm',
      method: 'VESSEL',
      source: 'GLA QUARRY',
      materialDescription: 'Crushed Granite 5-10mm',
      projectName: 'Kampala Infrastructure Upgrade',
      clientName: 'UNRA',
      sampleNo: 'CA-001',
      technicianName: 'John Doe',
      trials: [
        {
          trialId: 'Test 1',
          vesselNo: 'V-01',
          ssdMassInAirBG: 1802.4,
          basketSampleInWaterBG: 3512.6,
          emptyBasketInWaterCG: 2399.8,
          ovenDryMassInAirAG: 1797.4,
          apparentMassInWaterCG: 1112.8,
          waterTempC: 23
        },
        {
          trialId: 'Test 2',
          vesselNo: 'V-02',
          ssdMassInAirBG: 1803.1,
          basketSampleInWaterBG: 3513.0,
          emptyBasketInWaterCG: 2399.8,
          ovenDryMassInAirAG: 1798.1,
          apparentMassInWaterCG: 1113.2,
          waterTempC: 23
        }
      ]
    }
    const res = calculateCoarseAggregateSg(raw, '1.0.0').results

    const mockRow = {
      id: 101,
      project_id: 1,
      project_reference: 'PRJ-2026-001',
      project_name: 'Kampala Infrastructure Upgrade',
      client_name: 'UNRA',
      sample_reference: 'CA-001',
      test_reference: 'CA-SG-001',
      test_type_code: 'CA_SPECIFIC_GRAVITY',
      test_date: '2026-11-29',
      technician_name: 'John Doe',
      status: 'APPROVED',
      raw_json: JSON.stringify(raw),
      results_json: JSON.stringify(res)
    }

    const buf = generateAggSgXlsxBuffer([{ row: mockRow, raw, res }])
    expect(buf).toBeInstanceOf(Buffer)
    expect(buf.length).toBeGreaterThan(1000)

    // Verify ZIP magic header PK\x03\x04
    expect(buf[0]).toBe(0x50)
    expect(buf[1]).toBe(0x4b)
    expect(buf[2]).toBe(0x03)
    expect(buf[3]).toBe(0x04)
  })

  it('integrates with database lifecycle: create lab test, save measurements, calculate, export xlsx', async () => {
    const { ctx, cleanup } = makeCtx()
    try {
      const director = await seedDirector(ctx)

    const client = createClient(ctx.db, director, {
      name: 'Tororo Cement Ltd',
      contactPerson: 'Quality Director'
    })
    const project = createProject(ctx.db, director, {
      clientId: client.id,
      name: 'Tororo Clinker Aggregates Study',
      location: 'Tororo Quarry',
      projectType: 'Materials Testing'
    })
    const sample = createSample(ctx.db, director, {
      projectId: project.id,
      sampleType: 'BULK',
      description: 'Coarse Aggregate (12-20mm)',
      depthFromM: 0,
      depthToM: 0
    })

    const standards = listStandards(ctx.db, { testTypeCode: 'CA_SPECIFIC_GRAVITY' })
    expect(standards.some((s) => s.standardCode === 'BS EN 1097-6' && s.editionYear === '2013')).toBe(true)
    const bsEn2013 = standards.find((s) => s.standardCode === 'BS EN 1097-6' && s.editionYear === '2013')!
    const stdEditionId = bsEn2013.id

    const labTest = createLabTest(ctx.db, director, {
      projectId: project.id,
      sampleId: sample.id,
      testTypeCode: 'CA_SPECIFIC_GRAVITY',
      standardEditionId: stdEditionId
    })

    const rawInput: CoarseAggSgRawInput = {
      sampleDescription: 'Tororo 12-20mm Sample',
      method: 'VESSEL',
      source: 'Tororo Quarry',
      materialDescription: 'Crushed Limestone 12-20mm',
      projectName: project.name,
      clientName: client.name,
      sampleNo: 'TOR-12-20',
      technicianName: 'Director Tester',
      trials: [
        {
          trialId: 'Test 1',
          vesselNo: 'V-01',
          ssdMassInAirBG: 1812.8,
          basketSampleInWaterBG: 3520.4,
          emptyBasketInWaterCG: 2402.0,
          ovenDryMassInAirAG: 1803.4,
          apparentMassInWaterCG: 1118.4,
          waterTempC: 23
        },
        {
          trialId: 'Test 2',
          vesselNo: 'V-02',
          ssdMassInAirBG: 1813.5,
          basketSampleInWaterBG: 3521.1,
          emptyBasketInWaterCG: 2402.0,
          ovenDryMassInAirAG: 1804.1,
          apparentMassInWaterCG: 1119.1,
          waterTempC: 23
        }
      ]
    }

    saveLabMeasurements(ctx.db, director, {
      id: labTest.id,
      rawInput
    })

    const calcRes = calculateLabTest(ctx.db, director, {
      id: labTest.id
    })
    const current = calcRes.resultsHistory.find((r) => r.isCurrent)
    expect(current?.results).toBeDefined()
    const aggRes = current!.results as unknown as { averageWaterAbsorptionPct: number; averageBulkSgOd: number }
    expect(aggRes.averageWaterAbsorptionPct).toBe(0.521)
    expect(aggRes.averageBulkSgOd).toBe(2.598)

    // Export Excel to temporary file
    const tmpPath = `${process.env.TEMP || '.'}/HEL-TF-2-B-test-${labTest.id}.xlsx`
    const exportResult = exportAggSgXlsx(ctx.db, director, tmpPath, { id: labTest.id })
    expect(exportResult.testsCount).toBe(1)
    expect(exportResult.sheetsCount).toBe(2)
    } finally {
      cleanup()
    }
  })
})
