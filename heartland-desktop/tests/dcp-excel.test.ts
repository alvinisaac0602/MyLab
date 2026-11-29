import { describe, expect, it } from 'vitest'
import { computeDcpWorkbook, computeDcpBearingRow, hydrateDcpExcelRows, excelRowsToReadings } from '../src/shared/dcpMath'
import type { DcpRawInput } from '../src/shared/field'
import { makeCtx, seedDirector, seedUser } from './helpers'
import { createClient } from '../src/main/services/clients'
import { createProject } from '../src/main/services/projects'
import { createLocation } from '../src/main/services/sitedata'
import { createFieldTest, saveFieldMeasurements, calculateFieldTest, listFieldStandards } from '../src/main/services/fieldTests'
import { generateDcpXlsxBuffer, getDcpProjectSummary } from '../src/main/services/dcpExport'

describe('DCP Excel-Format Engineering Math', () => {
  it('computes exact Nakayomba FDN_RHS_SURFACE rows including rod extension and CBR %', () => {
    const input: DcpRawInput = {
      initialDepthMm: 0,
      soilProfileNotes: 'Reddish Brown Gravely SILT',
      includeEmpiricalCbrEstimate: true,
      entryMode: 'HEARTLAND_EXCEL',
      zeroReadingMm: 75,
      testStartDepthM: 0,
      rodExtensionOffsetMm: 25,
      cbrCorrelation: 'HEARTLAND_TRL',
      bearingIntervalM: 0.3,
      bearingFactorOfSafety: 3,
      excelRows: [
        // Row 17 in Excel: blows 1, scale 160 -> reading 160, depth 85, incrRate 85, CBR = 2.758
        { blows: 1, scaleReadingMm: 160 },
        // Row 18: blows 1, scale 235 -> reading 235, depth 160, incrRate 75, CBR = 3.148
        { blows: 1, scaleReadingMm: 235 },
        // Row 19: blows 1, scale 300 -> reading 300, depth 225, incrRate 65, CBR = 3.662
        { blows: 1, scaleReadingMm: 300 },
        // Row 38 (rod extended): blows 2, scale 80 -> reading 355 (prev reading 300, shift 300-25=275, 275+80=355), depth 280, incrRate 27.5, CBR = 9.091
        { blows: 2, scaleReadingMm: 80, rodExtended: true }
      ],
      readings: []
    }

    const { result, validation } = computeDcpWorkbook(input)
    expect(validation.filter((v) => v.severity === 'error')).toHaveLength(0)

    const rows = result.excelRows!
    expect(rows).toHaveLength(5) // Row 0 + 4 readings

    // Row 0
    expect(rows[0]).toMatchObject({
      rowIndex: 0,
      totalBlows: 0,
      readingMm: 75,
      depthCorrectedMm: 0
    })

    // Row 1
    expect(rows[1]).toMatchObject({
      rowIndex: 1,
      totalBlows: 1,
      readingMm: 160,
      depthCorrectedMm: 85,
      incrementalRateMmPerBlow: 85,
      cbrPct: 2.76
    })

    // Row 2
    expect(rows[2]).toMatchObject({
      rowIndex: 2,
      totalBlows: 2,
      readingMm: 235,
      depthCorrectedMm: 160,
      incrementalRateMmPerBlow: 75,
      cbrPct: 3.15
    })

    // Row 4 (Rod extension check)
    expect(rows[4]).toMatchObject({
      rowIndex: 4,
      totalBlows: 5,
      scaleReadingMm: 80,
      rodExtended: true,
      readingMm: 355,
      depthCorrectedMm: 280,
      incrementalRateMmPerBlow: 27.5,
      cbrPct: 9.09
    })
  })

  it('matches Bearing Capacities formulas per Terzaghi & Peck (1967)', () => {
    // DN = 56 mm/blow, FS = 3
    const row = computeDcpBearingRow(0.3, 56, 3)
    // Allowable = 10^(3.21 - 0.809 * log10(56)) = 62.48 kPa
    expect(row.allowableBearingKpa).toBe(62.48)
    // Ultimate = 62.4776... * 3 = 187.43 kPa
    expect(row.ultimateBearingKpa).toBe(187.43)
    // Cu = 187.43 / 5.14 = 36.46 kPa
    expect(row.undrainedCohesionCuKpa).toBe(36.46)
    // qu = Cu * 2 = 72.93 kPa
    expect(row.ucsQuKpa).toBe(72.93)
    // N = qu / 13.1 = 5.57
    expect(row.approxNValue).toBe(5.567)
  })

  it('handles pit bottom start depth (testStartDepthM = 2) cleanly', () => {
    const input: DcpRawInput = {
      initialDepthMm: 2000,
      soilProfileNotes: 'Pit bottom test',
      includeEmpiricalCbrEstimate: true,
      entryMode: 'HEARTLAND_EXCEL',
      zeroReadingMm: 100,
      testStartDepthM: 2,
      rodExtensionOffsetMm: 25,
      cbrCorrelation: 'HEARTLAND_TRL',
      bearingIntervalM: 0.3,
      bearingFactorOfSafety: 3,
      excelRows: [
        { blows: 1, scaleReadingMm: 149 },
        { blows: 1, scaleReadingMm: 173 }
      ],
      readings: []
    }

    const { result, validation } = computeDcpWorkbook(input)
    expect(validation.filter((v) => v.severity === 'error')).toHaveLength(0)

    const rows = result.excelRows!
    // Row 0 starts at 2000 mm depth
    expect(rows[0].readingMm).toBe(2100)
    expect(rows[0].depthCorrectedMm).toBe(2000)

    // Row 1: reading = 149 + 2000 = 2149 mm, depth = 2049 mm, deltaPen = 49 mm, incrRate = 49 mm/blow
    expect(rows[1].readingMm).toBe(2149)
    expect(rows[1].depthCorrectedMm).toBe(2049)
    expect(rows[1].incrementalRateMmPerBlow).toBe(49)

    // Row 2: reading = 173 + 2000 = 2173 mm, depth = 2073 mm, deltaPen = 24 mm, incrRate = 24 mm/blow
    expect(rows[2].readingMm).toBe(2173)
    expect(rows[2].depthCorrectedMm).toBe(2073)
    expect(rows[2].incrementalRateMmPerBlow).toBe(24)
  })

  it('hydrates legacy readings into Excel rows and converts back seamlessly', () => {
    const legacy: DcpRawInput = {
      initialDepthMm: 0,
      soilProfileNotes: 'Legacy test',
      includeEmpiricalCbrEstimate: false,
      readings: [
        { cumulativeBlows: 0, penetrationMm: 0 },
        { cumulativeBlows: 5, penetrationMm: 100 },
        { cumulativeBlows: 15, penetrationMm: 250 }
      ]
    }

    const hydrated = hydrateDcpExcelRows(legacy)
    expect(hydrated.excelRows).toHaveLength(2)
    expect(hydrated.excelRows[0]).toEqual({ blows: 5, scaleReadingMm: 100, rodExtended: false })
    expect(hydrated.excelRows[1]).toEqual({ blows: 10, scaleReadingMm: 250, rodExtended: false })

    const convertedBack = excelRowsToReadings(
      hydrated.zeroReadingMm,
      hydrated.testStartDepthM,
      hydrated.rodExtensionOffsetMm,
      hydrated.excelRows
    )
    expect(convertedBack).toEqual(legacy.readings)
  })
})

describe('DCP Excel Export & Multi-Point Summary', () => {
  it('generates multi-sheet workbook buffer with live formulas and queries project DCP summary', async () => {
    const t = makeCtx()
    try {
      const dir = await seedDirector(t.ctx)
      const tech = await seedUser(t.ctx, dir, 'tech_dcp', 'TECHNICIAN')
      const client = createClient(t.ctx.db, dir, { name: 'Ministry of Works' })
      const proj = createProject(t.ctx.db, dir, {
        reference: 'PRJ-DCP-TEST',
        name: 'DCP Bridge Project',
        clientId: client.id,
        location: 'Sironko',
        projectType: 'Geotechnical Investigation',
        assignments: [
          { userId: tech.id, role: 'TECHNICIAN' }
        ]
      })
      const loc = createLocation(t.ctx.db, tech, {
        projectId: proj.id,
        name: 'Abutment RHS'
      })
      const dcpStd = listFieldStandards(t.ctx.db, { testTypeCode: 'DCP' })[0].id

      const ft1 = createFieldTest(t.ctx.db, tech, {
        projectId: proj.id,
        locationId: loc.id,
        testTypeCode: 'DCP',
        standardEditionId: dcpStd,
        testReference: 'FT-DCP-0001'
      })

      saveFieldMeasurements(t.ctx.db, tech, {
        id: ft1.id,
        rawInput: {
          initialDepthMm: 0,
          soilProfileNotes: 'Reddish Silt',
          includeEmpiricalCbrEstimate: true,
          entryMode: 'HEARTLAND_EXCEL',
          testPoint: 'FDN_RHS',
          zeroReadingMm: 75,
          testStartDepthM: 0,
          rodExtensionOffsetMm: 25,
          cbrCorrelation: 'HEARTLAND_TRL',
          bearingIntervalM: 0.3,
          bearingFactorOfSafety: 3,
          excelRows: [
            { blows: 1, scaleReadingMm: 160 },
            { blows: 1, scaleReadingMm: 235 },
            { blows: 1, scaleReadingMm: 350 },
            { blows: 2, scaleReadingMm: 450 }
          ],
          readings: []
        }
      })
      calculateFieldTest(t.ctx.db, tech, { id: ft1.id })

      // Generate single-point XLSX
      const singleXlsx = generateDcpXlsxBuffer(t.ctx.db, tech, { id: ft1.id })
      expect(singleXlsx.sheetCount).toBe(3) // FDN_RHS, BC_FDN_RHS, Plot
      expect(singleXlsx.buffer.subarray(0, 4).toString('ascii')).toBe('PK\x03\x04')

      // Query project summary
      const summary = getDcpProjectSummary(t.ctx.db, tech, proj.id)
      expect(summary).toHaveLength(1)
      expect(summary[0].testPoint).toBe('FDN_RHS')
      expect(summary[0].bearingCapacity.length).toBeGreaterThan(0)
      expect(summary[0].totalBlows).toBe(5)

      // Generate project-wide XLSX
      const projXlsx = generateDcpXlsxBuffer(t.ctx.db, tech, { projectId: proj.id })
      expect(projXlsx.sheetCount).toBe(3)
      expect(projXlsx.buffer.length).toBeGreaterThan(2000)
    } finally {
      t.cleanup()
    }
  })
})
