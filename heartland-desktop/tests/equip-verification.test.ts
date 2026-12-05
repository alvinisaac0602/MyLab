import { describe, it, expect } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { inflateRawSync } from 'node:zlib'
import { DatabaseSync } from 'node:sqlite'
import { openDatabase, migrate, currentSchemaVersion } from '../src/main/db/database'
import { migrations, seedReferenceData } from '../src/main/db/migrations'
import { hasPermission } from '../src/main/services/permissions'
import * as equipVerification from '../src/main/services/equipVerification'
import { getSettings, updateSettings } from '../src/main/services/settings'
import { getUserSignature, updateUserSignature } from '../src/main/services/users'
import { computeMouldVolumeCm3, EQUIP_VERIF_APPARATUS_TYPES } from '../src/shared/equipVerification'
import { makeCtx, seedDirector, seedUser } from './helpers'

const TINY_PNG_DATA_URL =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='

function readZipEntries(buf: Buffer): Record<string, string> {
  const entries: Record<string, string> = {}
  let offset = 0
  while (offset + 4 <= buf.length && buf.readUInt32LE(offset) === 0x04034b50) {
    const method = buf.readUInt16LE(offset + 8)
    const compSize = buf.readUInt32LE(offset + 18)
    const nameLen = buf.readUInt16LE(offset + 26)
    const extraLen = buf.readUInt16LE(offset + 28)
    const name = buf.subarray(offset + 30, offset + 30 + nameLen).toString('utf8')
    const dataStart = offset + 30 + nameLen + extraLen
    const raw = buf.subarray(dataStart, dataStart + compSize)
    const content = method === 8 ? inflateRawSync(raw) : raw
    entries[name] = content.toString('utf8')
    offset = dataStart + compSize
  }
  return entries
}

describe('Equipment Dimensional Verification (HEL/F/15d)', () => {
  it('seeds all 51 verification sheets with complete 6-item CBR & MDD mould templates idempotently', () => {
    const { ctx, cleanup } = makeCtx()
    try {
      expect(currentSchemaVersion(ctx.db)).toBeGreaterThanOrEqual(19)

      const allSheets = equipVerification.listEquipVerifSheets(ctx.db)
      expect(allSheets.length).toBe(51)

      const cbrSheets = allSheets.filter((s) => s.apparatus_type === 'CBR_MOULD')
      const mddSheets = allSheets.filter((s) => s.apparatus_type === 'MDD_MOULD')
      expect(cbrSheets.length).toBeGreaterThan(0)
      expect(mddSheets.length).toBeGreaterThan(0)
      for (const s of cbrSheets) {
        expect(s.total_items).toBe(6)
        const detail = equipVerification.getEquipVerifSheet(ctx.db, s.id)
        expect(detail.items.map((it) => it.component_name)).toEqual([
          'Collar Diameter',
          'Collar Height',
          'Mould Diameter',
          'Mould Height',
          'Mould Wall Thickness',
          'Base Thickness'
        ])
      }
      for (const s of mddSheets) {
        expect(s.total_items).toBe(6)
        const detail = equipVerification.getEquipVerifSheet(ctx.db, s.id)
        expect(detail.items.map((it) => it.component_name)).toEqual([
          'Collar Diameter',
          'Collar Height',
          'Mould Diameter',
          'Mould Height',
          'Radius, R',
          'Base Thickness'
        ])
      }

      const totalItems = allSheets.reduce((sum, s) => sum + (s.total_items ?? 0), 0)
      expect(totalItems).toBeGreaterThan(213)

      const categories = new Set(allSheets.map((s) => s.apparatus_type))
      for (const appType of EQUIP_VERIF_APPARATUS_TYPES) {
        expect(categories.has(appType)).toBe(true)
      }

      const codes = new Set(allSheets.map((s) => s.equipment_code))
      expect(codes.has('HEL/LAB/LSM/001')).toBe(true)
      expect(codes.has('HEL/LAB/MLD/020')).toBe(true)
      expect(codes.has('HEL/SSD/LAB/001')).toBe(true)
      expect(codes.has('CBR/MLD/001')).toBe(true)
      expect(codes.has('HEL/LAB/FI/001')).toBe(true)
      expect(codes.has('HEL/LAB/ACV/MLD/01')).toBe(true)
      expect(codes.has('HEL/LAB/MDD/RAM/001')).toBe(true)
      expect(codes.has('HEL/LAB/RAM/004')).toBe(true)

      const fiSheet = allSheets.find((s) => s.equipment_code === 'HEL/LAB/FI/001')!
      const fiDetail = equipVerification.getEquipVerifSheet(ctx.db, fiSheet.id)
      expect(fiDetail.items.length).toBe(7)
      expect(fiDetail.items[0].secondary_recommended).toBeTruthy()
      expect(fiDetail.items.every((it) => it.compliance === 'PENDING')).toBe(true)

      const lsmSheet = allSheets.find((s) => s.equipment_code === 'HEL/LAB/LSM/001')!
      const lsmDetail = equipVerification.getEquipVerifSheet(ctx.db, lsmSheet.id)
      expect(lsmDetail.items.length).toBe(4)
      expect(lsmDetail.items.some((it) => it.compliance === 'PASS')).toBe(true)

      // Idempotent re-seed keeps exact counts
      seedReferenceData(ctx.db)
      const after = equipVerification.listEquipVerifSheets(ctx.db)
      expect(after.length).toBe(51)
    } finally {
      cleanup()
    }
  })

  it('migrates cleanly from schema v12 to v13 on an existing database', () => {
    const dir = mkdtempSync(join(tmpdir(), 'heartland-equipverif-mig-'))
    const file = join(dir, 'legacy-v12.db')
    try {
      const legacy = new DatabaseSync(file)
      legacy.exec('PRAGMA foreign_keys = ON;')
      legacy.exec('BEGIN IMMEDIATE')
      for (const m of migrations.filter((x) => x.version <= 12)) {
        legacy.exec(m.sql)
      }
      legacy.exec('PRAGMA user_version = 12')
      legacy.exec('COMMIT')
      legacy.close()

      const db = openDatabase(file)
      try {
        expect(currentSchemaVersion(db)).toBe(12)
        migrate(db)
        expect(currentSchemaVersion(db)).toBeGreaterThanOrEqual(13)
        seedReferenceData(db)
        const sheets = equipVerification.listEquipVerifSheets(db)
        expect(sheets.length).toBe(51)
      } finally {
        db.close()
      }
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('creates 1L MDD sheets, evaluates single/dual tolerances, and enforces TM approval lock & permissions', async () => {
    const { ctx, cleanup } = makeCtx()
    try {
      const director = await seedDirector(ctx)
      const tech = await seedUser(ctx, director, 'tech_verif', 'TECHNICIAN')
      const engineer = await seedUser(ctx, director, 'eng_verif', 'ENGINEER')

      expect(hasPermission(tech, 'equipverif.view')).toBe(true)
      expect(hasPermission(tech, 'equipverif.record')).toBe(true)
      expect(hasPermission(tech, 'equipverif.approve')).toBe(false)
      expect(hasPermission(engineer, 'equipverif.approve')).toBe(true)

      // Create new 105mm 1L MDD Mould sheet
      const created = equipVerification.createEquipVerifSheet(ctx.db, tech, {
        apparatusType: 'MDD_MOULD',
        equipmentCode: 'HEL/LAB/MLD/099',
        verificationDate: '2025-05-15',
        variant: '105MM_1L'
      })
      expect(created.items.length).toBe(6)
      expect(created.items[0].recommended_spec).toBe('105 ± 0.5')
      expect(created.items.every((it) => it.compliance === 'PENDING')).toBe(true)

      // Update within tolerance -> PASS
      const passDetail = equipVerification.updateEquipVerifItem(ctx.db, tech, {
        itemId: created.items[0].id,
        measuredValue: 105.1,
        secondaryMeasured: null,
        remarks: 'Checked with digital caliper'
      })
      expect(passDetail.items[0].compliance).toBe('PASS')

      // Update out of tolerance -> OUT_OF_TOLERANCE
      const failDetail = equipVerification.updateEquipVerifItem(ctx.db, tech, {
        itemId: created.items[1].id,
        measuredValue: 55.0,
        secondaryMeasured: null,
        remarks: 'Collar worn'
      })
      expect(failDetail.items[1].compliance).toBe('OUT_OF_TOLERANCE')

      // Dual-column Flakiness Index check: Length passes, Width out-of-tolerance => OUT_OF_TOLERANCE
      const fiSheet = equipVerification.listEquipVerifSheets(ctx.db, { apparatusType: 'FLAKINESS_INDEX' })[0]
      const fiDetail = equipVerification.getEquipVerifSheet(ctx.db, fiSheet.id)
      const fiOut = equipVerification.updateEquipVerifItem(ctx.db, tech, {
        itemId: fiDetail.items[0].id,
        measuredValue: 100.0,
        secondaryMeasured: 35.2,
        remarks: 'Slot slightly wide'
      })
      expect(fiOut.items[0].compliance).toBe('OUT_OF_TOLERANCE')

      // TM approval locks editing; REOPEN unlocks editing
      const approved = equipVerification.signOffEquipVerifSheet(ctx.db, engineer, {
        sheetId: created.sheet.id,
        stage: 'APPROVE',
        remarks: 'Reviewed HEL/F/15d'
      })
      expect(approved.sheet.status).toBe('APPROVED')
      expect(() =>
        equipVerification.updateEquipVerifItem(ctx.db, tech, {
          itemId: created.items[0].id,
          measuredValue: 104.9,
          secondaryMeasured: null,
          remarks: null
        })
      ).toThrow(/locked/i)

      const reopened = equipVerification.signOffEquipVerifSheet(ctx.db, engineer, {
        sheetId: created.sheet.id,
        stage: 'REOPEN'
      })
      expect(reopened.sheet.status).toBe('OPEN')
      const editedAfterReopen = equipVerification.updateEquipVerifItem(ctx.db, tech, {
        itemId: created.items[1].id,
        measuredValue: 50.1,
        secondaryMeasured: null,
        remarks: 'Replaced collar'
      })
      expect(editedAfterReopen.items[1].compliance).toBe('PASS')
    } finally {
      cleanup()
    }
  })

  it('exports valid multi-sheet Excel (.xlsx) and printable PDF buffers', async () => {
    const { ctx, cleanup } = makeCtx()
    try {
      const xAll = equipVerification.generateEquipVerifXlsxBuffer(ctx.db, { allSheets: true })
      expect(xAll.sheetCount).toBe(26)
      expect(xAll.rowCount).toBeGreaterThan(213)
      expect(xAll.buffer.subarray(0, 2).toString('utf8')).toBe('PK')

      const entries = readZipEntries(xAll.buffer)
      expect(entries['xl/workbook.xml']).toContain('LINEAR SHRINKAGE MOULD_001-003')
      expect(entries['xl/workbook.xml']).toContain('FLAKINESS INDEX')
      const sheetsContent = Object.entries(entries)
        .filter(([name]) => name.startsWith('xl/worksheets/sheet'))
        .map(([, xml]) => xml)
        .join('\n')
      expect(sheetsContent).toContain('HEL/F/15d')
      expect(sheetsContent).toContain('HEL/LAB/LSM/001')
      expect(sheetsContent).toContain('HEL/LAB/FI/001')

      const cbrSheet = equipVerification.listEquipVerifSheets(ctx.db, { apparatusType: 'CBR_MOULD' })[0]
      const pdfRes = await equipVerification.generateEquipVerifPdfBuffer(ctx.db, { sheetId: cbrSheet.id })
      expect(pdfRes.rowCount).toBeGreaterThan(0)
      expect(pdfRes.rowCount).toBe(cbrSheet.total_items)
      expect(pdfRes.buffer.subarray(0, 5).toString('utf8')).toBe('%PDF-')
    } finally {
      cleanup()
    }
  })

  it('persists mould label (XM), weight & volume excl. collar, and embeds approver signature & stamp in PDF', async () => {
    const { ctx, cleanup } = makeCtx()
    try {
      const director = await seedDirector(ctx)
      const calcVol = computeMouldVolumeCm3(152, 127)
      expect(calcVol).toBeCloseTo(2304.4, 0)

      updateUserSignature(ctx.db, director, director.id, {
        signatureDataUrl: TINY_PNG_DATA_URL,
        stampDataUrl: TINY_PNG_DATA_URL
      })
      expect(getUserSignature(ctx.db, director.id).signatureDataUrl).toBe(TINY_PNG_DATA_URL)
      const curSettings = getSettings(ctx.db)
      updateSettings(ctx.db, director, { ...curSettings, laboratoryStampDataUrl: TINY_PNG_DATA_URL })

      const cbr = equipVerification.listEquipVerifSheets(ctx.db, { apparatusType: 'CBR_MOULD' })[0]
      const updated = equipVerification.updateEquipVerifSheet(ctx.db, director, {
        sheetId: cbr.id,
        mouldLabel: 'XM',
        mouldWeightG: 4250.5,
        mouldVolumeCm3: calcVol
      })
      expect(updated.sheet.mould_label).toBe('XM')
      expect(updated.sheet.mould_weight_g).toBeCloseTo(4250.5, 2)
      expect(updated.sheet.mould_volume_cm3).toBeCloseTo(calcVol!, 1)

      const approved = equipVerification.signOffEquipVerifSheet(ctx.db, director, {
        sheetId: cbr.id,
        stage: 'APPROVE',
        remarks: 'Verified with XM label'
      })
      expect(approved.sheet.approved_by_signature).toBe(TINY_PNG_DATA_URL)
      expect(approved.sheet.laboratory_stamp).toBe(TINY_PNG_DATA_URL)

      const moulds = equipVerification.listVerifiedMoulds(ctx.db, { apparatusType: 'CBR_MOULD' })
      const xmMould = moulds.find((m) => m.id === cbr.id)
      expect(xmMould?.mouldLabel).toBe('XM')
      expect(xmMould?.mouldWeightG).toBeCloseTo(4250.5, 2)

      const pdfRes = await equipVerification.generateEquipVerifPdfBuffer(ctx.db, { sheetId: cbr.id })
      expect(pdfRes.buffer.subarray(0, 5).toString('utf8')).toBe('%PDF-')
    } finally {
      cleanup()
    }
  })
})
