import { rmSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { calculateAggregateSieve } from '../src/main/engineering/lab/aggregates'
import {
  AGG_FA_SIEVE_DOC_META,
  FA_HEL_TF_3A_SIEVES,
  type AggregateSieveRawInput,
  type AggregateSieveResult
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
  buildFaSieveSheet,
  buildFaSieveSummarySheet,
  exportAggFaSieveXlsx,
  generateAggFaSieveXlsxBuffer
} from '../src/main/services/aggregateFaSieveExport'
const FA_SIEVE_FIXTURES = {
  RIVER_SAND: {
    sampleDescription: 'Natural River Sand (0–5 mm)',
    source: 'River Source',
    specTitle: 'BS 882:1992 (Table 4 — Medium M)',
    totalDryMassG: 500,
    dryMassAfterWashingG: 488,
    panMassG: 5,
    washingUsed: true,
    sieves: [
      { sieveSizeMm: 10, massRetainedG: 0, lowerLimitPct: 100, upperLimitPct: 100 },
      { sieveSizeMm: 6.3, massRetainedG: 0, lowerLimitPct: null, upperLimitPct: null },
      { sieveSizeMm: 4.75, massRetainedG: 15, lowerLimitPct: 89, upperLimitPct: 100 },
      { sieveSizeMm: 3.36, massRetainedG: 18, lowerLimitPct: null, upperLimitPct: null },
      { sieveSizeMm: 2.36, massRetainedG: 37, lowerLimitPct: 65, upperLimitPct: 100 },
      { sieveSizeMm: 2, massRetainedG: 14, lowerLimitPct: null, upperLimitPct: null },
      { sieveSizeMm: 1.18, massRetainedG: 71, lowerLimitPct: 45, upperLimitPct: 100 },
      { sieveSizeMm: 1, massRetainedG: 18, lowerLimitPct: null, upperLimitPct: null },
      { sieveSizeMm: 0.6, massRetainedG: 112, lowerLimitPct: 25, upperLimitPct: 80 },
      { sieveSizeMm: 0.425, massRetainedG: 48, lowerLimitPct: null, upperLimitPct: null },
      { sieveSizeMm: 0.3, massRetainedG: 72, lowerLimitPct: 5, upperLimitPct: 48 },
      { sieveSizeMm: 0.15, massRetainedG: 62, lowerLimitPct: 0, upperLimitPct: 15 },
      { sieveSizeMm: 0.075, massRetainedG: 16, lowerLimitPct: null, upperLimitPct: null }
    ]
  },
  QUARRY_DUST: {
    sampleDescription: 'Crushed Quarry Dust (0–5 mm)',
    source: 'Quarry A',
    specTitle: 'BS 882:1992 (Table 4 — Overall)',
    totalDryMassG: 500,
    dryMassAfterWashingG: 440,
    panMassG: 20,
    washingUsed: true,
    sieves: [
      { sieveSizeMm: 10, massRetainedG: 0, lowerLimitPct: 100, upperLimitPct: 100 },
      { sieveSizeMm: 6.3, massRetainedG: 0, lowerLimitPct: null, upperLimitPct: null },
      { sieveSizeMm: 4.75, massRetainedG: 12, lowerLimitPct: 89, upperLimitPct: 100 },
      { sieveSizeMm: 3.36, massRetainedG: 28, lowerLimitPct: null, upperLimitPct: null },
      { sieveSizeMm: 2.36, massRetainedG: 45, lowerLimitPct: 60, upperLimitPct: 100 },
      { sieveSizeMm: 2, massRetainedG: 20, lowerLimitPct: null, upperLimitPct: null },
      { sieveSizeMm: 1.18, massRetainedG: 62, lowerLimitPct: 30, upperLimitPct: 100 },
      { sieveSizeMm: 1, massRetainedG: 22, lowerLimitPct: null, upperLimitPct: null },
      { sieveSizeMm: 0.6, massRetainedG: 70, lowerLimitPct: 15, upperLimitPct: 100 },
      { sieveSizeMm: 0.425, massRetainedG: 35, lowerLimitPct: null, upperLimitPct: null },
      { sieveSizeMm: 0.3, massRetainedG: 48, lowerLimitPct: 5, upperLimitPct: 70 },
      { sieveSizeMm: 0.15, massRetainedG: 45, lowerLimitPct: 0, upperLimitPct: 15 },
      { sieveSizeMm: 0.075, massRetainedG: 33, lowerLimitPct: null, upperLimitPct: null }
    ]
  }
}

describe('Fine Aggregate Sieve Analysis — HEL/TF/3-A (BS EN 933-1:2012)', () => {
  it('defines exact HEL/TF/3-A controlled metadata and 13-sieve BS stack', () => {
    expect(AGG_FA_SIEVE_DOC_META.formCode).toBe('HEL/TF/3-A')
    expect(AGG_FA_SIEVE_DOC_META.standard).toBe('BS EN 933-1:2012')
    expect(AGG_FA_SIEVE_DOC_META.revNo).toBe('2')
    expect(AGG_FA_SIEVE_DOC_META.issueNo).toBe('3')
    expect(AGG_FA_SIEVE_DOC_META.effectiveDate).toBe('2025-05-01')
    expect(AGG_FA_SIEVE_DOC_META.revisionDate).toBe('2030-04-30')
    expect(AGG_FA_SIEVE_DOC_META.approvedBy).toBe('Eng. Lawrence Ojambo')
    expect(FA_HEL_TF_3A_SIEVES).toEqual([10, 6.3, 4.75, 3.36, 2.36, 2, 1.18, 1, 0.6, 0.425, 0.3, 0.15, 0.075])
  })

  it('computes BS EN 933-1 washing mass balance (M3 & M2), Fineness Modulus, D-values, and BS 882 compliance', () => {
    const washedInput: AggregateSieveRawInput = {
      ...FA_SIEVE_FIXTURES.RIVER_SAND,
      projectName: 'Highway Upgrading',
      clientName: 'Client A',
      sampleReference: 'FA-01'
    }

    const out = calculateAggregateSieve(washedInput, 'FINE', '1.1.0')
    expect(out.validation.filter((v) => v.severity === 'error')).toHaveLength(0)
    // Dry recovered = 483 (sieves) + 5 (pan) = 488 g == M2 (488 g) => 0% dry mass-balance error & NO false >1% warning!
    expect(out.validation.filter((v) => v.severity === 'warning')).toHaveLength(0)
    expect(out.results.sumMassRecoveredG).toBe(488)
    expect(out.results.washLossG).toBe(12)
    expect(out.results.washLossPct).toBe(2.4)
    expect(out.results.massLossPct).toBe(0)
    expect(out.results.pctPassing75Um).toBe(3.4)
    expect(out.results.finenessModulus).toBe(2.79)
    expect(out.results.specCompliant).toBe(true)
    expect(out.results.d10Mm).not.toBeNull()
    expect(out.results.d30Mm).not.toBeNull()
    expect(out.results.d60Mm).not.toBeNull()
    expect(out.results.cu).not.toBeNull()
    expect(out.results.cc).not.toBeNull()

    // Non-compliant Quarry Dust sample (excess fines passing 0.15 mm)
    const outOfSpec = calculateAggregateSieve(
      FA_SIEVE_FIXTURES.QUARRY_DUST,
      'FINE',
      '1.1.0'
    )
    expect(outOfSpec.results.specCompliant).toBe(false)

    // Invalid M2 > M3 triggers error
    const badWash = calculateAggregateSieve(
      {
        ...washedInput,
        totalDryMassG: 500,
        dryMassAfterWashingG: 520
      },
      'FINE',
      '1.1.0'
    )
    expect(badWash.validation.some((v) => v.severity === 'error' && v.field === 'dryMassAfterWashingG')).toBe(true)
  })

  it('seeds FA_SIEVE_ANALYSIS + BS EN 933-1:2012, runs DB lifecycle, and exports SUMMARY + Grading F.A Excel workbook', async () => {
    const { ctx, cleanup } = makeCtx()
    let tmpPath: string | null = null
    try {
      const director = await seedDirector(ctx)
      const client = createClient(ctx.db, director, { name: 'Jesani Construction', contactPerson: 'QC Engineer' })
      const project = createProject(ctx.db, director, {
        clientId: client.id,
        name: 'Kampala Aggregates Certification',
        location: 'Kampala',
        projectType: 'Materials Testing'
      })
      const sample = createSample(ctx.db, director, {
        projectId: project.id,
        sampleType: 'BULK',
        description: 'River Sand 0-5 mm',
        depthFromM: 0,
        depthToM: 0
      })

      const faStds = listStandards(ctx.db, { testTypeCode: 'FA_SIEVE_ANALYSIS' })
      const bsEn933 = faStds.find((s) => s.standardCode === 'BS EN 933-1' && s.editionYear === '2012')
      expect(bsEn933).toBeDefined()

      const labTest = createLabTest(ctx.db, director, {
        projectId: project.id,
        sampleId: sample.id,
        testTypeCode: 'FA_SIEVE_ANALYSIS',
        standardEditionId: bsEn933!.id
      })

      const rawInput: AggregateSieveRawInput = {
        ...FA_SIEVE_FIXTURES.RIVER_SAND,
        projectName: project.name,
        clientName: client.name,
        sampleReference: sample.reference,
        preparedBy: director.fullName
      }

      saveLabMeasurements(ctx.db, director, { id: labTest.id, rawInput })
      const detail = calculateLabTest(ctx.db, director, { id: labTest.id })
      const current = detail.resultsHistory.find((r) => r.isCurrent)
      expect(current).toBeDefined()
      const res = current!.results as AggregateSieveResult
      expect(res.finenessModulus).toBe(2.79)
      expect(res.pctPassing75Um).toBe(3.4)
      expect(res.specCompliant).toBe(true)

      tmpPath = `${process.env.TEMP || '.'}/HEL-TF-3-A-FA-Sieve-test-${labTest.id}.xlsx`
      const out = exportAggFaSieveXlsx(ctx.db, director, tmpPath, { id: labTest.id })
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
        test_type_code: 'FA_SIEVE_ANALYSIS',
        test_date: '2026-11-29',
        technician_name: director.fullName,
        status: 'DRAFT',
        raw_json: JSON.stringify(rawInput),
        results_json: JSON.stringify(res)
      }

      const builtDetail = buildFaSieveSheet(dbRow, rawInput, res, 0, 1)
      expect(builtDetail.sheet.name).toBe('Grading F.A')
      const summarySheet = buildFaSieveSummarySheet([{ row: dbRow, raw: rawInput, res, meta: builtDetail.meta }])
      expect(summarySheet.name).toBe('SUMMARY')

      const buf = generateAggFaSieveXlsxBuffer([{ row: dbRow, raw: rawInput, res }])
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
