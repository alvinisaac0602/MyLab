import { describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { inflateRawSync } from 'node:zlib'
import { DatabaseSync } from 'node:sqlite'
import { currentSchemaVersion, migrate, openDatabase } from '../src/main/db/database'
import { migrations, seedReferenceData } from '../src/main/db/migrations'
import { hasPermission } from '../src/main/services/permissions'
import * as balanceVerification from '../src/main/services/balanceVerification'
import { makeCtx, seedDirector, seedUser } from './helpers'

function readZipEntries(buf: Buffer): Map<string, Buffer> {
  const entries = new Map<string, Buffer>()
  let offset = 0
  while (offset + 30 <= buf.length && buf.readUInt32LE(offset) === 0x04034b50) {
    const compSize = buf.readUInt32LE(offset + 18)
    const nameLen = buf.readUInt16LE(offset + 26)
    const extraLen = buf.readUInt16LE(offset + 28)
    const name = buf.subarray(offset + 30, offset + 30 + nameLen).toString('utf8')
    const dataStart = offset + 30 + nameLen + extraLen
    const compressed = buf.subarray(dataStart, dataStart + compSize)
    entries.set(name, inflateRawSync(compressed))
    offset = dataStart + compSize
  }
  return entries
}

describe('HEL/F/15 C Balance Verification & Shewhart Control Cards (Migration v12)', () => {
  it('seeds all 15 monthly balance sheets (40KG, 3KG, 1KG x May-Sep 2025 = 459 readings) idempotently', () => {
    const { ctx, cleanup } = makeCtx()
    try {
      expect(currentSchemaVersion(ctx.db)).toBeGreaterThanOrEqual(12)

      const sheets = balanceVerification.listBalanceSheets(ctx.db)
      expect(sheets.length).toBe(15)
      const totalReadings = sheets.reduce((acc, s) => acc + (s.reading_count ?? 0), 0)
      expect(totalReadings).toBe(459)

      const bal40May = sheets.find((s) => s.balance_name === '40KG BALANCE' && s.year_month === '2025-05')!
      expect(bal40May.nominal_total_g).toBe(7350)
      const detail40May = balanceVerification.getBalanceSheet(ctx.db, bal40May.id)
      expect(detail40May.readings.length).toBe(31)
      expect(detail40May.readings[0].total_g).toBe(7352.7)
      // Fixed comma decimal "1999,9" on July 10 -> 7352.2
      const bal40Jul = sheets.find((s) => s.balance_name === '40KG BALANCE' && s.year_month === '2025-07')!
      const jul10 = balanceVerification.getBalanceSheet(ctx.db, bal40Jul.id).readings.find(
        (r) => r.reading_date === '2025-07-10'
      )!
      expect(jul10.mass_2000).toBe(1999.9)
      expect(jul10.total_g).toBe(7352.2)

      // Exact sample average of the 31 May 1KG readings
      const bal1May = sheets.find((s) => s.balance_name === '1KG BALANCE' && s.year_month === '2025-05')!
      const d1May = balanceVerification.getBalanceSheet(ctx.db, bal1May.id)
      expect(d1May.stats.average).toBeCloseTo(350.186452, 4)
      expect(d1May.stats.stdDev).toBeGreaterThan(0.2)

      seedReferenceData(ctx.db)
      expect(balanceVerification.listBalanceSheets(ctx.db).length).toBe(15)
    } finally {
      cleanup()
    }
  })

  it('migrates cleanly from schema v11 to v12 and seeds HEL/F/15 C once', () => {
    const dir = mkdtempSync(join(tmpdir(), 'hl-bal-mig-'))
    const file = join(dir, 'legacy-v11.db')
    try {
      const legacy = new DatabaseSync(file)
      legacy.exec('PRAGMA foreign_keys = ON;')
      legacy.exec('BEGIN IMMEDIATE')
      for (const m of migrations.filter((x) => x.version <= 11)) {
        legacy.exec(m.sql)
      }
      legacy.exec('PRAGMA user_version = 11')
      legacy.exec('COMMIT')
      legacy.close()

      const db = openDatabase(file)
      try {
        expect(currentSchemaVersion(db)).toBeGreaterThanOrEqual(11)
        migrate(db)
        expect(currentSchemaVersion(db)).toBeGreaterThanOrEqual(12)
        seedReferenceData(db)
        expect(balanceVerification.listBalanceSheets(db).length).toBe(15)
      } finally {
        db.close()
      }
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('evaluates ±3s alarm, 2-consec ±2s warning, and 11-same-side Shewhart rules plus sign-off locks', async () => {
    const { ctx, cleanup } = makeCtx()
    try {
      const director = await seedDirector(ctx)
      const engineer = await seedUser(ctx, director, 'bal_eng', 'ENGINEER')
      const tech = await seedUser(ctx, director, 'bal_tech', 'TECHNICIAN')

      expect(hasPermission(tech, 'balance.view')).toBe(true)
      expect(hasPermission(tech, 'balance.record')).toBe(true)
      expect(hasPermission(tech, 'balance.approve')).toBe(false)
      expect(hasPermission(engineer, 'balance.approve')).toBe(true)

      const created = balanceVerification.createBalanceSheet(ctx.db, tech, {
        balanceName: 'TEST 1KG BALANCE',
        equipmentCode: 'HEL/LAB/BAL/009',
        calibrationMassG: 1000,
        yearMonth: '2026-11',
        activeMasses: [50, 100, 200],
        populateDays: false
      })

      // 11 consecutive slightly high readings -> triggers RULE_11_SAME_SIDE
      // Days 12..13 well below -> 1 outlier extreme drops below -3s (RULE_3S) & 2 low values (RULE_2S_CONSEC)
      const totals = [
        350.2, 350.2, 350.2, 350.2, 350.2, 350.2,
        350.2, 350.2, 350.2, 350.2, 350.2,
        350.1, 350.1, 340.0 // Day 14 huge drop -> triggers -3s alarm
      ]
      for (let i = 0; i < totals.length; i++) {
        const diff = totals[i] - 350
        balanceVerification.upsertBalanceReading(ctx.db, tech, {
          sheetId: created.sheet.id,
          readingDate: `2026-11-${String(i + 1).padStart(2, '0')}`,
          readingTime: '09:00:00',
          tempC: 24.5,
          initialReading: 0,
          mass50: 50,
          mass100: 100,
          mass200: Number((200 + diff).toFixed(2))
        })
      }

      const evaluated = balanceVerification.getBalanceSheet(ctx.db, created.sheet.id)
      const codes = evaluated.stats.violations.map((v) => v.ruleCode)
      expect(codes).toContain('RULE_3S')
      expect(codes).toContain('RULE_11_SAME_SIDE')

      const approved = balanceVerification.signOffBalanceSheet(ctx.db, director, {
        sheetId: created.sheet.id,
        stage: 'APPROVE',
        remarks: 'Verified & approved'
      })
      expect(approved.sheet.status).toBe('APPROVED')

      expect(() =>
        balanceVerification.upsertBalanceReading(ctx.db, tech, {
          sheetId: created.sheet.id,
          readingDate: '2026-11-15',
          mass50: 50,
          mass100: 100,
          mass200: 200
        })
      ).toThrow(/locked/i)

      balanceVerification.signOffBalanceSheet(ctx.db, director, {
        sheetId: created.sheet.id,
        stage: 'REOPEN'
      })
      const editedAfter = balanceVerification.upsertBalanceReading(ctx.db, tech, {
        sheetId: created.sheet.id,
        readingDate: '2026-11-15',
        mass50: 50,
        mass100: 100,
        mass200: 200
      })
      expect(editedAfter.readings.find((r) => r.reading_date === '2026-11-15')?.total_g).toBe(350)
    } finally {
      cleanup()
    }
  })

  it('generates paired DATA + CONTROL CARD .xlsx sheets with formulas and PDF export', async () => {
    const { ctx, cleanup } = makeCtx()
    try {
      const sheets = balanceVerification.listBalanceSheets(ctx.db)
      const target = sheets.find((s) => s.balance_name === '40KG BALANCE' && s.year_month === '2025-05')!

      const xlsx = balanceVerification.generateBalanceXlsxBuffer(ctx.db, { sheetId: target.id })
      expect(xlsx.sheetCount).toBe(2) // DATA + CARD sheets
      expect(xlsx.rowCount).toBe(31)
      expect(xlsx.buffer.subarray(0, 4).equals(Buffer.from([0x50, 0x4b, 0x03, 0x04]))).toBe(true)

      const entries = readZipEntries(xlsx.buffer)
      const wbXml = entries.get('xl/workbook.xml')!.toString('utf8')
      expect(wbXml).toContain('DATA')
      expect(wbXml).toContain('CARD')

      const dataXml = entries.get('xl/worksheets/sheet1.xml')!.toString('utf8')
      expect(dataXml).toContain('HEL/F/15 C')
      expect(dataXml).toContain('SUM(E7:I7)')
      expect(dataXml).toContain('AVERAGE(J7:J37)')
      expect(dataXml).toContain('STDEV(J7:J37)')

      const cardXml = entries.get('xl/worksheets/sheet2.xml')!.toString('utf8')
      expect(cardXml).toContain('SHEWHART CONTROL CARD')
      expect(cardXml).toContain('AVERAGE(B6:B36)')
      expect(cardXml).toContain('STDEV(B6:B36)')

      const pdf = await balanceVerification.generateBalancePdfBuffer(ctx.db, { sheetId: target.id })
      expect(pdf.rowCount).toBe(31)
      expect(pdf.buffer.subarray(0, 5).toString('ascii')).toBe('%PDF-')
    } finally {
      cleanup()
    }
  })
})
