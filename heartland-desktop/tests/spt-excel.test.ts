import { describe, expect, it } from 'vitest'
import {
  deriveSoilConsistency,
  parseSptBlowsText,
  computeSptExcelRow,
  computeSptWorkbook,
  hydrateSptExcelRows,
  roundSpt,
  SPT_DOC_META,
  SPT_FOUNDATION_WIDTHS,
  SPT_WIDTH_COEFFICIENTS
} from '../src/shared/sptMath'
import type { SptExcelRowInput, SptRawInput } from '../src/shared/field'
import { makeCtx, seedDirector, seedUser } from './helpers'
import { createClient } from '../src/main/services/clients'
import { createProject } from '../src/main/services/projects'
import { createLocation } from '../src/main/services/sitedata'
import { createFieldTest, listFieldStandards, saveFieldMeasurements, calculateFieldTest } from '../src/main/services/fieldTests'
import { generateSptXlsxBuffer } from '../src/main/services/sptExport'

describe('SPT Excel-Format Engineering Math (HLE/TF/FD/06)', () => {
  it('parses diverse blow count patterns and identifies refusal', () => {
    // Normal 3-part increments
    const p1 = parseSptBlowsText('4,5,7')
    expect(p1.seatingBlows).toBe(4)
    expect(p1.driveBlows1).toBe(5)
    expect(p1.driveBlows2).toBe(7)
    expect(p1.measuredN).toBe(12)
    expect(p1.isRefusal).toBe(false)

    // High blow count
    const p2 = parseSptBlowsText('5,8,39')
    expect(p2.measuredN).toBe(47)
    expect(p2.isRefusal).toBe(false)

    // Partial refusal
    const p3 = parseSptBlowsText('30,R,R')
    expect(p3.seatingBlows).toBe(30)
    expect(p3.measuredN).toBe(60)
    expect(p3.isRefusal).toBe(true)

    // Full refusal
    const p4 = parseSptBlowsText('R,R,R')
    expect(p4.measuredN).toBe(60)
    expect(p4.isRefusal).toBe(true)

    // Single 'R'
    const p5 = parseSptBlowsText('R')
    expect(p5.measuredN).toBe(100)
    expect(p5.isRefusal).toBe(true)

    // Direct numeric string
    const p6 = parseSptBlowsText('15')
    expect(p6.measuredN).toBe(15)
    expect(p6.isRefusal).toBe(false)
  })

  it('derives standard soil consistency correctly from N-value', () => {
    expect(deriveSoilConsistency(1)).toBe('Very Loose')
    expect(deriveSoilConsistency(3)).toBe('Loose')
    expect(deriveSoilConsistency(7)).toBe('Medium Dense')
    expect(deriveSoilConsistency(12)).toBe('Stiff')
    expect(deriveSoilConsistency(22)).toBe('Very Stiff')
    expect(deriveSoilConsistency(45)).toBe('Dense')
    expect(deriveSoilConsistency(60)).toBe('Very Dense')
  })

  it('matches exact Bowles (1996) Qall bearing capacity from Katine Ochero BH-01 @ 1.5m', () => {
    // Row 1: N = 12, CER = 1 * 0.91 * 0.75 * 1 * 1 = 0.6825 => N55 = 8.19
    const rowIn: SptExcelRowInput = {
      bhNo: 'BH-01 Km 34 + 080',
      depthFromM: 1.5,
      depthToM: 1.95,
      blowsText: '4,5,7',
      cn: 1,
      eta1: 0.91,
      eta2: 0.75,
      eta3: 1,
      eta4: 1
    }

    const computed = computeSptExcelRow(rowIn, 0)
    expect(computed.measuredN).toBe(12)
    expect(computed.cer).toBe(0.6825)
    expect(computed.n55).toBe(8.19)

    // Verify exact Bowles allowable bearing capacities:
    // B=1m: 8.19 * 26.6 = 217.854 kPa
    expect(computed.qall[1]).toBe(217.854)
    // B=2m: 8.19 * 21.98625 = 180.0674 kPa
    expect(computed.qall[2]).toBe(180.0674)
    // B=3m: 8.19 * 20.11625 = 164.7521 kPa
    expect(computed.qall[3]).toBe(164.7521)
    // B=4m: 8.19 * 19.2125 = 157.3504 kPa
    expect(computed.qall[4]).toBe(157.3504)
    // B=5m: 8.19 * 18.6800 = 152.9892 kPa
    expect(computed.qall[5]).toBe(152.9892)
    // B=6m: 8.19 * 18.32875 = 150.1125 kPa
    expect(computed.qall[6]).toBe(150.1125)
    // B=7m: 8.19 * 18.0800 = 148.0752 kPa
    expect(computed.qall[7]).toBe(148.0752)

    // Verify depth-adjusted Kd analysis:
    // D = 1.5, B = 1: Kd = 1 + 0.33*(1.5/1) = 1.495, Actual Kd = 1.33, Qn = 217.854
    expect(computed.kdAnalysis[1].kd).toBe(1.495)
    expect(computed.kdAnalysis[1].actualKd).toBe(1.33)
    expect(computed.kdAnalysis[1].qn).toBe(217.854)

    // D = 1.5, B = 2: Kd = 1 + 0.33*(1.5/2) = 1.2475, Actual Kd = 1.2475, Qn = 168.9002
    expect(computed.kdAnalysis[2].kd).toBe(1.2475)
    expect(computed.kdAnalysis[2].actualKd).toBe(1.2475)
    expect(computed.kdAnalysis[2].qn).toBe(168.9002)

    // D = 1.5, B = 3: Kd = 1 + 0.33*(1.5/3) = 1.165, Actual Kd = 1.165, Qn = 144.3129
    expect(computed.kdAnalysis[3].kd).toBe(1.165)
    expect(computed.kdAnalysis[3].actualKd).toBe(1.165)
    expect(computed.kdAnalysis[3].qn).toBe(144.3129)
  })

  it('replicates UHRC Buganda Road benchmark sample (10 depth intervals)', () => {
    const rawInput: SptRawInput = {
      depthFromM: 1.5,
      seatingBlows: 2,
      seatingPenetrationMm: 150,
      increment1Blows: 2,
      increment1PenetrationMm: 150,
      increment2Blows: 2,
      increment2PenetrationMm: 150,
      groundwaterDepthM: null,
      soilDescription: 'Very Dense',
      hammerType: 'Automatic trip hammer',
      energyRatioPct: null,
      cbFactor: null,
      csFactor: null,
      crFactor: null,
      entryMode: 'HEARTLAND_EXCEL',
      bhNo: 'BH-02',
      projectTitle: 'GEOTECHNICAL INVESTIGATIONS FOR THE FEASIBILITY STUDY OF UHRC',
      clientName: 'UGANDA HUMAN RIGHTS COMMISSION',
      excelRows: [
        { bhNo: 'BH-02', depthFromM: 1.5, depthToM: 1.95, blowsText: '2,2,2', measuredN: 4, cn: 1, eta1: 0.91, eta2: 0.75, eta3: 1, eta4: 1 },
        { bhNo: 'BH-02', depthFromM: 3.0, depthToM: 3.45, blowsText: '2,2,2', measuredN: 4, cn: 1, eta1: 0.91, eta2: 0.75, eta3: 1, eta4: 1 },
        { bhNo: 'BH-02', depthFromM: 4.5, depthToM: 4.95, blowsText: '3,3,4', measuredN: 7, cn: 1, eta1: 0.91, eta2: 0.75, eta3: 1, eta4: 1 },
        { bhNo: 'BH-02', depthFromM: 6.0, depthToM: 6.45, blowsText: '2,4,6', measuredN: 10, cn: 1, eta1: 0.91, eta2: 0.75, eta3: 1, eta4: 1 },
        { bhNo: 'BH-02', depthFromM: 7.5, depthToM: 7.95, blowsText: '4,4,6', measuredN: 10, cn: 1, eta1: 0.91, eta2: 0.75, eta3: 1, eta4: 1 },
        { bhNo: 'BH-02', depthFromM: 9.0, depthToM: 9.45, blowsText: '3,7,7', measuredN: 14, cn: 1, eta1: 0.91, eta2: 0.75, eta3: 1, eta4: 1 },
        { bhNo: 'BH-02', depthFromM: 10.5, depthToM: 10.95, blowsText: '4,7,8', measuredN: 15, cn: 1, eta1: 0.91, eta2: 0.75, eta3: 1, eta4: 1 },
        { bhNo: 'BH-02', depthFromM: 12.0, depthToM: 12.45, blowsText: '7,8,9', measuredN: 17, cn: 1, eta1: 0.91, eta2: 0.75, eta3: 1, eta4: 1 },
        { bhNo: 'BH-02', depthFromM: 13.5, depthToM: 13.95, blowsText: '7,8,10', measuredN: 18, cn: 1, eta1: 0.91, eta2: 0.75, eta3: 1, eta4: 1 },
        { bhNo: 'BH-02', depthFromM: 15.0, depthToM: 15.45, blowsText: '7,10,12', measuredN: 22, cn: 1, eta1: 0.91, eta2: 0.75, eta3: 1, eta4: 1 }
      ]
    }

    const { result, validation } = computeSptWorkbook(rawInput)
    expect(validation.filter((v) => v.severity === 'error')).toHaveLength(0)
    expect(result.excelRows).toHaveLength(10)

    // Check Row 0 (1.5m, N=4, N55=2.73)
    const r0 = result.excelRows![0]
    expect(r0.n55).toBe(2.73)
    expect(r0.qall[1]).toBe(72.618)
    expect(r0.qall[2]).toBe(60.0225)
    expect(r0.qall[7]).toBe(49.3584)

    // Check Row 9 (15.0m, N=22, N55=15.015)
    const r9 = result.excelRows![9]
    expect(r9.n55).toBe(15.015)
    expect(r9.qall[1]).toBe(399.399)
    expect(r9.qall[2]).toBe(330.1235)
    expect(r9.qall[7]).toBe(271.4712)

    expect(result.minQallKpa).toBe(49.3584)
    expect(result.maxQallKpa).toBe(399.399)
    expect(result.boreholeCount).toBe(1)
  })

  it('hydrates legacy single-drive SPT input into Excel rows seamlessly', () => {
    const legacy: SptRawInput = {
      depthFromM: 2.0,
      seatingBlows: 4,
      seatingPenetrationMm: 150,
      increment1Blows: 6,
      increment1PenetrationMm: 150,
      increment2Blows: 8,
      increment2PenetrationMm: 150,
      groundwaterDepthM: 3.5,
      soilDescription: 'Medium Dense Sand',
      hammerType: 'Automatic trip hammer',
      energyRatioPct: 60,
      cbFactor: 1.0,
      csFactor: 1.0,
      crFactor: 0.85
    }

    const hydrated = hydrateSptExcelRows(legacy)
    expect(hydrated).toHaveLength(1)
    expect(hydrated[0].depthFromM).toBe(2.0)
    expect(hydrated[0].depthToM).toBe(2.45)
    expect(hydrated[0].blowsText).toBe('4,6,8')
    expect(hydrated[0].measuredN).toBe(14)
    expect(hydrated[0].eta2).toBe(0.85)

    const { result } = computeSptWorkbook(legacy)
    expect(result.measuredN).toBe(14)
    expect(result.excelRows).toHaveLength(1)
    expect(result.excelRows![0].qall[1]).toBeGreaterThan(0)
  })
})

describe('SPT Excel Export & Service Integration', () => {
  it('generates a multi-sheet XLSX workbook buffer with live formulas and headers', async () => {
    const t = makeCtx()
    try {
      const dir = await seedDirector(t.ctx)
      const tech = await seedUser(t.ctx, dir, 'tech_spt', 'TECHNICIAN')
      const client = createClient(t.ctx.db, dir, { name: 'Uganda Highway Authority' })
      const proj = createProject(t.ctx.db, dir, {
        reference: 'PRJ-SPT-TEST',
        name: 'Katine Ochero Highway Investigation',
        clientId: client.id,
        location: 'Kaberamaido',
        projectType: 'Geotechnical Investigation',
        assignments: [{ userId: tech.id, role: 'TECHNICIAN' }]
      })
      const loc = createLocation(t.ctx.db, tech, {
        projectId: proj.id,
        name: 'Section Km 34'
      })
      const sptStd = listFieldStandards(t.ctx.db, { testTypeCode: 'SPT' })[0].id

      const ft1 = createFieldTest(t.ctx.db, tech, {
        projectId: proj.id,
        locationId: loc.id,
        testTypeCode: 'SPT',
        standardEditionId: sptStd,
        testReference: 'FT-SPT-0001'
      })

      saveFieldMeasurements(t.ctx.db, tech, {
        id: ft1.id,
        rawInput: {
          depthFromM: 1.5,
          seatingBlows: 4,
          seatingPenetrationMm: 150,
          increment1Blows: 5,
          increment1PenetrationMm: 150,
          increment2Blows: 7,
          increment2PenetrationMm: 150,
          groundwaterDepthM: null,
          soilDescription: 'Very Dense Silt',
          hammerType: 'Automatic trip hammer',
          energyRatioPct: null,
          cbFactor: null,
          csFactor: null,
          crFactor: null,
          entryMode: 'HEARTLAND_EXCEL',
          bhNo: 'BH-01 Km 34 + 080',
          projectTitle: 'Katine Ochero Road',
          clientName: 'SARI/ADMAS',
          location: 'Kaberamaido',
          testingDate: '2026-09-28',
          excelRows: [
            { bhNo: 'BH-01 Km 34 + 080', depthFromM: 1.5, depthToM: 1.95, blowsText: '4,5,7', measuredN: 12, cn: 1, eta1: 0.91, eta2: 0.75, eta3: 1, eta4: 1 },
            { bhNo: 'BH-01 Km 34 + 080', depthFromM: 3.0, depthToM: 3.45, blowsText: '5,8,39', measuredN: 47, cn: 1, eta1: 0.91, eta2: 0.75, eta3: 1, eta4: 1 },
            { bhNo: 'BH-01 Km 34 + 080', depthFromM: 4.5, depthToM: 4.95, blowsText: '30,R,R', measuredN: 60, cn: 1, eta1: 0.91, eta2: 0.75, eta3: 1, eta4: 1 }
          ]
        }
      })
      calculateFieldTest(t.ctx.db, tech, { id: ft1.id })

      // Generate single-test XLSX buffer
      const singleXlsx = generateSptXlsxBuffer(t.ctx.db, tech, { id: ft1.id })
      expect(singleXlsx.sheetCount).toBe(2)
      expect(singleXlsx.filename).toContain('HLE_TF_FD_06_SPT')
      expect(singleXlsx.buffer.subarray(0, 4).toString('ascii')).toBe('PK\x03\x04')
      expect(singleXlsx.buffer.length).toBeGreaterThan(2000)

      // Generate project-wide XLSX buffer
      const projXlsx = generateSptXlsxBuffer(t.ctx.db, tech, { projectId: proj.id })
      expect(projXlsx.sheetCount).toBe(2)
      expect(projXlsx.buffer.subarray(0, 4).toString('ascii')).toBe('PK\x03\x04')
    } finally {
      t.cleanup()
    }
  })
})
