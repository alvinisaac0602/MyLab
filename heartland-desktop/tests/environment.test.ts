import { describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { inflateRawSync } from 'node:zlib'
import { DatabaseSync } from 'node:sqlite'
import { currentSchemaVersion, migrate, openDatabase } from '../src/main/db/database'
import { migrations, seedReferenceData } from '../src/main/db/migrations'
import { hasPermission } from '../src/main/services/permissions'
import * as environment from '../src/main/services/environment'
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

describe('HEL/F/20a Temperature & Humidity Monitoring & Migration v11', () => {
  it('seeds all 9 monthly sheets (2025-01..2025-09, 273 days) idempotently with normalized humidity', () => {
    const { ctx, cleanup } = makeCtx()
    try {
      expect(currentSchemaVersion(ctx.db)).toBeGreaterThanOrEqual(11)

      const sheets = environment.listEnvSheets(ctx.db)
      expect(sheets.length).toBe(9)
      const totalReadings = sheets.reduce((acc, s) => acc + (s.reading_count ?? 0), 0)
      expect(totalReadings).toBe(273)

      const jan = sheets.find((s) => s.year_month === '2025-01')!
      const janDetail = environment.getEnvSheet(ctx.db, jan.id)
      expect(janDetail.readings.length).toBe(31)
      expect(janDetail.readings[0].reading_date).toBe('2025-01-01')
      expect(janDetail.readings[0].temp_0900).toBe(26)
      expect(janDetail.readings[0].humidity_0900).toBe(59)
      expect(janDetail.readings[0].min_humidity).toBe(54)
      expect(janDetail.readings[0].max_humidity).toBe(89)
      expect(janDetail.stats.temp0900.count).toBe(31)
      expect(janDetail.stats.temp0900.average).toBeGreaterThan(20)
      expect(janDetail.stats.temp0900.stDev).toBeGreaterThan(0)

      // Shifted June 15 row must have humidity normalized cleanly
      const jun = sheets.find((s) => s.year_month === '2025-06')!
      const junDetail = environment.getEnvSheet(ctx.db, jun.id)
      const jun15 = junDetail.readings.find((r) => r.reading_date === '2025-06-15')!
      expect(jun15.humidity_0900).toBe(55)

      seedReferenceData(ctx.db)
      expect(environment.listEnvSheets(ctx.db).length).toBe(9)
    } finally {
      cleanup()
    }
  })

  it('migrates cleanly from schema v10 to v11 and seeds HEL/F/20a once', () => {
    const dir = mkdtempSync(join(tmpdir(), 'hl-env-mig-'))
    const file = join(dir, 'legacy-v10.db')
    try {
      const legacy = new DatabaseSync(file)
      legacy.exec('PRAGMA foreign_keys = ON;')
      legacy.exec('BEGIN IMMEDIATE')
      for (const m of migrations.filter((x) => x.version <= 10)) {
        legacy.exec(m.sql)
      }
      legacy.exec('PRAGMA user_version = 10')
      legacy.exec('COMMIT')
      legacy.close()

      const db = openDatabase(file)
      try {
        expect(currentSchemaVersion(db)).toBe(10)
        migrate(db)
        expect(currentSchemaVersion(db)).toBeGreaterThanOrEqual(11)
        seedReferenceData(db)

        const sheets = environment.listEnvSheets(db)
        expect(sheets.length).toBe(9)
      } finally {
        db.close()
      }
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('creates monthly Excel sheets, upserts readings, enforces sign-off lock and role permissions', async () => {
    const { ctx, cleanup } = makeCtx()
    try {
      const director = await seedDirector(ctx)
      const engineer = await seedUser(ctx, director, 'env_eng', 'ENGINEER')
      const tech = await seedUser(ctx, director, 'env_tech', 'TECHNICIAN')

      expect(hasPermission(tech, 'environment.view')).toBe(true)
      expect(hasPermission(tech, 'environment.record')).toBe(true)
      expect(hasPermission(tech, 'environment.approve')).toBe(false)
      expect(hasPermission(engineer, 'environment.approve')).toBe(true)

      const created = environment.createEnvSheet(ctx.db, tech, {
        yearMonth: '2026-11',
        locationName: 'CONCRETE CURING ROOM',
        equipmentCode: 'HEL/LAB/HUM/002',
        tempMinC: 18,
        tempMaxC: 25,
        humidityMinPct: 50,
        humidityMaxPct: 95,
        populateDays: true
      })
      expect(created.readings.length).toBe(30)
      expect(created.readings[0].reading_date).toBe('2026-11-01')

      const updated = environment.upsertEnvReading(ctx.db, tech, {
        sheetId: created.sheet.id,
        readingDate: '2026-11-01',
        temp0900: 27.5, // breaches 25 max -> out-of-range
        humidity0900: 68,
        temp1530: 22.0,
        humidity1530: 70,
        remarks: 'HVAC filter inspection'
      })
      expect(updated.stats.outOfRangeDays).toBe(1)

      const reviewed = environment.signOffEnvSheet(ctx.db, engineer, {
        sheetId: created.sheet.id,
        stage: 'REVIEW',
        remarks: 'Checked against calibration certificate'
      })
      expect(reviewed.sheet.status).toBe('REVIEWED')

      const approved = environment.signOffEnvSheet(ctx.db, director, {
        sheetId: created.sheet.id,
        stage: 'APPROVE'
      })
      expect(approved.sheet.status).toBe('APPROVED')

      expect(() =>
        environment.upsertEnvReading(ctx.db, tech, {
          sheetId: created.sheet.id,
          readingDate: '2026-11-02',
          temp0900: 21
        })
      ).toThrow(/locked/i)

      const reopened = environment.signOffEnvSheet(ctx.db, director, {
        sheetId: created.sheet.id,
        stage: 'REOPEN'
      })
      expect(reopened.sheet.status).toBe('OPEN')

      const afterReopen = environment.upsertEnvReading(ctx.db, tech, {
        sheetId: created.sheet.id,
        readingDate: '2026-11-02',
        temp0900: 21
      })
      expect(afterReopen.readings.find((r) => r.reading_date === '2026-11-02')?.temp_0900).toBe(21)
    } finally {
      cleanup()
    }
  })

  it('generates multi-sheet HEL/F/20a .xlsx with statistical formulas and PDF export', async () => {
    const { ctx, cleanup } = makeCtx()
    try {
      const xlsx = environment.generateEnvXlsxBuffer(ctx.db, { allMonths: true })
      expect(xlsx.sheetCount).toBe(9)
      expect(xlsx.rowCount).toBe(273)
      expect(xlsx.buffer.subarray(0, 4).equals(Buffer.from([0x50, 0x4b, 0x03, 0x04]))).toBe(true)

      const entries = readZipEntries(xlsx.buffer)
      const wbXml = entries.get('xl/workbook.xml')!.toString('utf8')
      expect(wbXml).toContain('JAN 2025')
      expect(wbXml).toContain('SEP 2025')

      const janXml = entries.get('xl/worksheets/sheet1.xml')!.toString('utf8')
      expect(janXml).toContain('HEL/F/20a')
      expect(janXml).toContain('AVERAGE(B8:B38)')
      expect(janXml).toContain('STDEV(B8:B38)')
      expect(janXml).toContain('MIN(B8:B38)')
      expect(janXml).toContain('MAX(B8:B38)')

      const sheets = environment.listEnvSheets(ctx.db)
      const janId = sheets.find((s) => s.year_month === '2025-01')!.id
      const pdf = await environment.generateEnvPdfBuffer(ctx.db, { sheetId: janId })
      expect(pdf.sheetCount).toBe(1)
      expect(pdf.rowCount).toBe(31)
      expect(pdf.buffer.subarray(0, 5).toString('ascii')).toBe('%PDF-')
    } finally {
      cleanup()
    }
  })

  it('supports Curing Tank water temperature sheets, bulk Excel paste upsert, and tank-specific exports', async () => {
    const { ctx, cleanup } = makeCtx()
    try {
      const director = await seedDirector(ctx)
      const tech = await seedUser(ctx, director, 'tech-ct', 'TECHNICIAN')

      const tank1 = environment.createEnvSheet(ctx.db, tech, {
        yearMonth: '2026-12',
        locationName: 'CURING TANK 1',
        monitorType: 'CURING_TANK',
        equipmentCode: 'HEL/LAB/CT/001',
        tempMinC: 18,
        tempMaxC: 22,
        populateDays: true
      })
      expect(tank1.sheet.monitor_type).toBe('CURING_TANK')
      expect(tank1.sheet.doc_no).toBe('HEL/F/20b')
      expect(tank1.readings.length).toBe(31)

      // Bulk paste multi-day readings (one out of range < 18°C; humidity fields ignored for curing tanks)
      const updated = environment.bulkUpsertEnvReadings(ctx.db, tech, {
        sheetId: tank1.sheet.id,
        readings: [
          {
            readingDate: '2026-12-01',
            temp0900: 20.1,
            humidity0900: null,
            temp1530: 20.4,
            humidity1530: null,
            minTemp: 19.6,
            maxTemp: 20.8,
            remarks: 'Normal heater operation'
          },
          {
            readingDate: '2026-12-02',
            temp0900: 17.2, // out of 18–22 °C range
            humidity0900: null,
            temp1530: 19.8,
            humidity1530: null,
            minTemp: 17.0,
            maxTemp: 20.1,
            remarks: 'Thermostat adjusted'
          }
        ]
      })
      expect(updated.stats.temp0900.count).toBe(2)
      expect(updated.stats.outOfRangeDays).toBe(1)

      // Create second tank in same month to ensure multi-sheet XLSX tab deduplication works cleanly
      environment.createEnvSheet(ctx.db, tech, {
        yearMonth: '2026-12',
        locationName: 'CURING TANK 2',
        monitorType: 'CURING_TANK',
        equipmentCode: 'HEL/LAB/CT/002',
        tempMinC: 18,
        tempMaxC: 22,
        populateDays: true
      })

      const tankXlsx = environment.generateEnvXlsxBuffer(ctx.db, { sheetId: tank1.sheet.id })
      expect(tankXlsx.sheetCount).toBe(1)
      const entries = readZipEntries(tankXlsx.buffer)
      const sheetXml = entries.get('xl/worksheets/sheet1.xml')!.toString('utf8')
      expect(sheetXml).toContain('CURING TANK WATER TEMPERATURE MONITORING FORM')
      expect(sheetXml).toContain('HEL/F/20b')

      const allXlsx = environment.generateEnvXlsxBuffer(ctx.db, { allMonths: true })
      expect(allXlsx.sheetCount).toBe(11)

      const tankPdf = await environment.generateEnvPdfBuffer(ctx.db, { sheetId: tank1.sheet.id })
      expect(tankPdf.sheetCount).toBe(1)
      expect(tankPdf.buffer.subarray(0, 5).toString('ascii')).toBe('%PDF-')
    } finally {
      cleanup()
    }
  })
})
