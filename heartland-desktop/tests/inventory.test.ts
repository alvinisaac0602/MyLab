import { describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { inflateRawSync } from 'node:zlib'
import { DatabaseSync } from 'node:sqlite'
import { currentSchemaVersion, migrate, openDatabase } from '../src/main/db/database'
import { migrations, seedReferenceData } from '../src/main/db/migrations'
import { hasPermission } from '../src/main/services/permissions'
import * as qmsEquipment from '../src/main/services/qmsEquipment'
import * as inventory from '../src/main/services/inventory'
import { makeCtx, seedDirector, seedUser } from './helpers'

describe('HEL/EI/31 Inventory Management & Migration v10', () => {
  it('seeds all 164 April 2025 HEL/EI/31 items idempotently without blank trailing rows', () => {
    const { ctx, cleanup } = makeCtx()
    try {
      expect(currentSchemaVersion(ctx.db)).toBeGreaterThanOrEqual(10)

      const summary = inventory.getInventorySummary(ctx.db)
      expect(summary.totalActiveItems).toBe(164)
      expect(summary.byRegister.find((b) => b.register_type === 'EQUIPMENT')?.total_items).toBe(122)
      expect(summary.byRegister.find((b) => b.register_type === 'STATIONERY')?.total_items).toBe(21)
      expect(summary.byRegister.find((b) => b.register_type === 'OFFICE_EQUIPMENT')?.total_items).toBe(21)

      const allItems = inventory.listInventory(ctx.db, {})
      expect(allItems.length).toBe(164)
      expect(allItems.some((r) => r.item_name.trim() === '')).toBe(false)

      const bal001 = allItems.find((r) => r.code === 'HEL/LAB/BAL/001')
      expect(bal001?.item_name).toBe('Weigh Balance')
      expect(bal001?.status).toBe('DAMAGED')

      const bal003 = allItems.find((r) => r.code === 'HEL/LAB/BAL/003')
      expect(bal003?.calibration_date).toBe('2024-08-09')
      expect(bal003?.next_calibration_date).toBe('2025-08-09')

      const headed = allItems.filter((r) => r.item_name === 'Headed Paper')
      expect(headed.length).toBe(3)
      expect(headed.every((r) => r.unit === 'RIM' && r.current_qty === 1)).toBe(true)

      seedReferenceData(ctx.db)
      expect(inventory.getInventorySummary(ctx.db).totalActiveItems).toBe(164)
    } finally {
      cleanup()
    }
  })

  it('migrates cleanly from schema v9 to v10 and seeds HEL/EI/31 once', () => {
    const dir = mkdtempSync(join(tmpdir(), 'hl-inv-mig-'))
    const file = join(dir, 'legacy-v9.db')
    try {
      const legacy = new DatabaseSync(file)
      legacy.exec('PRAGMA foreign_keys = ON;')
      legacy.exec('BEGIN IMMEDIATE')
      for (const m of migrations.filter((x) => x.version <= 9)) {
        legacy.exec(m.sql)
      }
      legacy.exec('PRAGMA user_version = 9')
      legacy.exec('COMMIT')
      legacy.close()

      const db = openDatabase(file)
      try {
        expect(currentSchemaVersion(db)).toBe(9)
        migrate(db)
        expect(currentSchemaVersion(db)).toBeGreaterThanOrEqual(10)
        seedReferenceData(db)

        const count = (db.prepare('SELECT COUNT(*) AS n FROM inventory_items').get() as { n: number }).n
        expect(count).toBe(164)

        const firstId = (db.prepare('SELECT id FROM inventory_items LIMIT 1').get() as { id: number }).id
        db.prepare('DELETE FROM inventory_items WHERE id = ?').run(firstId)
        seedReferenceData(db)
        const countAfter = (db.prepare('SELECT COUNT(*) AS n FROM inventory_items').get() as { n: number }).n
        expect(countAfter).toBe(163)
      } finally {
        db.close()
      }
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('supports create, update, stock movements, overdraft guard, append-only ledger and archive/restore', async () => {
    const { ctx, cleanup } = makeCtx()
    try {
      const director = await seedDirector(ctx)

      const created = inventory.createInventoryItem(ctx.db, director, {
        registerType: 'STATIONERY',
        itemNo: '16',
        itemName: 'A4 Field Booklets',
        unit: 'Pcs',
        previousQty: 0,
        currentQty: 10,
        reorderLevel: 3,
        location: 'LAB - ROOM 4',
        condition: 'Okay'
      })
      expect(created.status).toBe('AVAILABLE')
      expect(inventory.getInventoryItem(ctx.db, created.id).movements.length).toBe(1)

      const issued = inventory.adjustInventoryStock(ctx.db, director, {
        id: created.id,
        movementType: 'ISSUE',
        quantity: 8,
        referenceNo: 'REQ-001',
        reason: 'Issued for site investigation'
      })
      expect(issued.item.previous_qty).toBe(10)
      expect(issued.item.current_qty).toBe(2)
      expect(issued.item.status).toBe('LOW_STOCK')

      expect(() =>
        inventory.adjustInventoryStock(ctx.db, director, {
          id: created.id,
          movementType: 'ISSUE',
          quantity: 5,
          reason: 'Should fail overdraft'
        })
      ).toThrow(/only 2 on hand/i)

      const transferred = inventory.adjustInventoryStock(ctx.db, director, {
        id: created.id,
        movementType: 'TRANSFER',
        quantity: 0,
        locationTo: 'LAB - ROOM 8A',
        reason: 'Moved to records room'
      })
      expect(transferred.item.location).toBe('LAB - ROOM 8A')
      expect(transferred.item.current_qty).toBe(2)

      const counted = inventory.adjustInventoryStock(ctx.db, director, {
        id: created.id,
        movementType: 'AUDIT_ADJUSTMENT',
        quantity: 6,
        reason: 'Monthly physical stock take'
      })
      expect(counted.item.current_qty).toBe(6)
      expect(counted.item.status).toBe('AVAILABLE')
      expect(counted.item.last_counted_at).toBeTruthy()

      const movId = counted.movements[0].id
      expect(() =>
        ctx.db.prepare("UPDATE inventory_stock_movements SET reason = 'tamper' WHERE id = ?").run(movId)
      ).toThrow(/append-only/)
      expect(() =>
        ctx.db.prepare('DELETE FROM inventory_stock_movements WHERE id = ?').run(movId)
      ).toThrow(/append-only/)

      inventory.archiveInventoryItem(ctx.db, director, { id: created.id, archived: true, reason: 'Discontinued' })
      expect(inventory.listInventory(ctx.db, { search: 'Field Booklets' }).length).toBe(0)
      expect(inventory.listInventory(ctx.db, { search: 'Field Booklets', includeArchived: true }).length).toBe(1)
    } finally {
      cleanup()
    }
  })

  it('syncs lab equipment to QMS equipment without duplication and blocks stationery sync', async () => {
    const { ctx, cleanup } = makeCtx()
    try {
      const director = await seedDirector(ctx)

      const cbrMachine = inventory.listInventory(ctx.db, { search: 'HEL/LAB/CBR/001' })[0]
      expect(cbrMachine).toBeDefined()

      const synced = inventory.syncInventoryToQmsEquipment(ctx.db, director, { id: cbrMachine.id })
      expect(synced.linked_equipment_id).toBeTruthy()
      expect(synced.linked_equipment_code).toBe('HEL/LAB/CBR/001')

      const qmsEq = qmsEquipment.getEquipment(ctx.db, synced.linked_equipment_id!)
      expect(qmsEq.category).toBe('CBR_APPARATUS')
      expect(qmsEq.serialNumber).toBe('181001')

      const syncedAgain = inventory.syncInventoryToQmsEquipment(ctx.db, director, { id: cbrMachine.id })
      expect(syncedAgain.linked_equipment_id).toBe(synced.linked_equipment_id)

      const preEq = qmsEquipment.createEquipment(ctx.db, director, {
        equipmentCode: 'HEL/LAB/OVEN/001',
        name: 'Matest Oven (Pre-registered)',
        category: 'DRYING_OVEN'
      })
      const invOven = inventory.listInventory(ctx.db, { search: 'HEL/LAB/OVEN/001' })[0]
      const linkedPre = inventory.syncInventoryToQmsEquipment(ctx.db, director, { id: invOven.id })
      expect(linkedPre.linked_equipment_id).toBe(preEq.id)

      const pen = inventory.listInventory(ctx.db, { registerType: 'STATIONERY' })[0]
      expect(() => inventory.syncInventoryToQmsEquipment(ctx.db, director, { id: pen.id })).toThrow(
        /Stationery consumables/
      )
    } finally {
      cleanup()
    }
  })

  it('generates HEL/EI/31 PDF and CSV exports and enforces role permissions', async () => {
    const { ctx, cleanup } = makeCtx()
    try {
      const director = await seedDirector(ctx)
      const engineer = await seedUser(ctx, director, 'eng1', 'ENGINEER')
      const tech = await seedUser(ctx, director, 'tech1', 'TECHNICIAN')

      expect(hasPermission(tech, 'inventory.view')).toBe(true)
      expect(hasPermission(tech, 'inventory.manage')).toBe(false)
      expect(hasPermission(engineer, 'inventory.manage')).toBe(true)
      expect(hasPermission(director, 'inventory.manage')).toBe(true)

      const csv = inventory.buildInventoryCsv(ctx.db, { registerType: 'STATIONERY' })
      expect(csv).toContain('Document No,Register,No.,Name')
      expect(csv).toContain('HEL/EI/31')
      expect(csv).toContain('Headed Paper')

      const pdf = await inventory.generateInventoryPdfBuffer(ctx.db, { registerType: 'OFFICE_EQUIPMENT' })
      expect(pdf.rowCount).toBe(21)
      expect(pdf.buffer.subarray(0, 5).toString('ascii')).toBe('%PDF-')

      const xlsx = inventory.generateInventoryXlsxBuffer(ctx.db, {})
      expect(xlsx.rowCount).toBe(164)
      expect(xlsx.buffer.subarray(0, 4).equals(Buffer.from([0x50, 0x4b, 0x03, 0x04]))).toBe(true)

      const zipEntries = readZipEntries(xlsx.buffer)
      expect(Array.from(zipEntries.keys())).toEqual([
        '[Content_Types].xml',
        '_rels/.rels',
        'xl/workbook.xml',
        'xl/_rels/workbook.xml.rels',
        'xl/styles.xml',
        'xl/worksheets/sheet1.xml',
        'xl/worksheets/sheet2.xml',
        'xl/worksheets/sheet3.xml'
      ])
      const wbXml = zipEntries.get('xl/workbook.xml')!.toString('utf8')
      expect(wbXml).toContain('EQUIPMENT INVENTORY')
      expect(wbXml).toContain('STATIONERY INVENTORY')
      expect(wbXml).toContain('OFFICE EQUIPMENT INVENTORY')

      const sheet1 = zipEntries.get('xl/worksheets/sheet1.xml')!.toString('utf8')
      expect(sheet1).toContain('HEL/EI/31')
      expect(sheet1).toContain('HEL/LAB/BAL/001')
      expect(sheet1).toContain('SUM(')

      const sheet2 = zipEntries.get('xl/worksheets/sheet2.xml')!.toString('utf8')
      expect(sheet2).toContain('Headed Paper')

      const sheet3 = zipEntries.get('xl/worksheets/sheet3.xml')!.toString('utf8')
      expect(sheet3).toContain('Heartland Stamp')
    } finally {
      cleanup()
    }
  })

  it('requires every active item to be checked & updated during monthly inventory audit before sign-off', async () => {
    const { ctx, cleanup } = makeCtx()
    try {
      const director = await seedDirector(ctx)
      const currentYm = new Date().toISOString().slice(0, 7)

      const initialSummary = inventory.getInventorySummary(ctx.db)
      expect(initialSummary.monthlyCheck.status).toBe('NOT_STARTED')
      expect(initialSummary.monthlyCheck.currentPeriodYm).toBe(currentYm)
      expect(initialSummary.monthlyCheck.remainingItems).toBe(164)

      const started = inventory.startOrGetMonthlyAudit(ctx.db, director, { periodYm: currentYm })
      expect(started.audit.status).toBe('IN_PROGRESS')
      expect(started.audit.total_items).toBe(164)
      expect(started.audit.checked_items).toBe(0)
      expect(started.lines.length).toBe(164)

      // Check and update one item with adjusted quantity & condition
      const firstLine = started.lines[0]
      const afterOne = inventory.checkMonthlyAuditItem(ctx.db, director, {
        auditId: started.audit.id,
        inventoryItemId: firstLine.inventory_item_id,
        countedQty: firstLine.expected_qty + 2,
        verifiedLocation: firstLine.previous_location,
        verifiedCondition: 'Verified good during monthly check',
        remarks: 'Found 2 extra units in store'
      })
      expect(afterOne.audit.checked_items).toBe(1)
      expect(afterOne.audit.discrepancy_items).toBe(1)

      const liveUpdated = inventory.getInventoryItem(ctx.db, firstLine.inventory_item_id)
      expect(liveUpdated.item.current_qty).toBe(firstLine.expected_qty + 2)
      expect(liveUpdated.item.condition).toBe('Verified good during monthly check')
      expect(liveUpdated.item.last_counted_at).toBeTruthy()
      expect(liveUpdated.movements[0].reference_no).toBe(`MONTHLY-${currentYm}`)

      // Completion MUST be blocked while 163 items are still unchecked
      expect(() =>
        inventory.completeMonthlyAudit(ctx.db, director, { auditId: started.audit.id })
      ).toThrow(/163 item\(s\) still unchecked/)

      // Bulk verify remaining unchecked items
      const remainingIds = afterOne.lines
        .filter((l) => l.checked === 0)
        .map((l) => l.inventory_item_id)
      const afterBulk = inventory.bulkCheckMonthlyAuditItems(ctx.db, director, {
        auditId: started.audit.id,
        inventoryItemIds: remainingIds
      })
      expect(afterBulk.audit.checked_items).toBe(164)

      // Now completion succeeds and updates summary + revision dates
      const completed = inventory.completeMonthlyAudit(ctx.db, director, {
        auditId: started.audit.id,
        notes: 'All 164 items verified'
      })
      expect(completed.audit.status).toBe('COMPLETED')
      expect(completed.audit.completed_by_username).toBe(director.username)

      const doneSummary = inventory.getInventorySummary(ctx.db)
      expect(doneSummary.monthlyCheck.status).toBe('COMPLETED')
      expect(doneSummary.monthlyCheck.remainingItems).toBe(0)

      // Completed month cannot be modified without explicit reopen
      expect(() =>
        inventory.checkMonthlyAuditItem(ctx.db, director, {
          auditId: started.audit.id,
          inventoryItemId: firstLine.inventory_item_id,
          countedQty: 1
        })
      ).toThrow(/completed and locked/i)

      const reopened = inventory.reopenMonthlyAudit(ctx.db, director, {
        auditId: started.audit.id,
        reason: 'Recount cube moulds in Room 3'
      })
      expect(reopened.audit.status).toBe('IN_PROGRESS')
    } finally {
      cleanup()
    }
  })
})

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
