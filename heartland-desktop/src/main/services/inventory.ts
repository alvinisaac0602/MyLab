import { writeFileSync } from 'node:fs'
import PDFDocument from 'pdfkit'
import type { z } from 'zod'
import type { EquipmentCategory, EquipmentCondition, EquipmentStatus } from '@shared/qms'
import {
  INVENTORY_DOC_META,
  INVENTORY_REGISTER_LABELS,
  INVENTORY_REGISTER_TYPES,
  INVENTORY_STATUS_LABELS,
  type InventoryItemRecord,
  type InventoryItemStatus,
  type InventoryMonthlyAuditDetail,
  type InventoryMonthlyAuditLineRecord,
  type InventoryMonthlyAuditRecord,
  type InventoryMonthlyCheckOverview,
  type InventoryRegisterBreakdown,
  type InventoryRegisterType,
  type InventoryStockMovementRecord,
  type InventorySummary
} from '@shared/inventory'
import {
  inventoryAdjustStockSchema,
  inventoryArchiveSchema,
  inventoryCreateSchema,
  inventoryExportSchema,
  inventoryListSchema,
  inventoryMonthlyAuditBulkCheckSchema,
  inventoryMonthlyAuditCheckItemSchema,
  inventoryMonthlyAuditCompleteSchema,
  inventoryMonthlyAuditReopenSchema,
  inventoryMonthlyAuditStartSchema,
  inventorySyncQmsSchema,
  inventoryUpdateSchema
} from '@shared/schemas-inventory'
import type { SessionUser } from '@shared/types'
import { transaction, type Db } from '../db/database'
import { mapDbError } from './access'
import { audit } from './audit'
import { AppError } from './errors'
import { getActiveLaboratoryProfile } from './laboratoryProfiles'
import { createEquipment } from './qmsEquipment'
import { buildXlsxWorkbook, type XlsxCell, type XlsxSheet, type XlsxStyleId } from './xlsxWriter'

const INVENTORY_SELECT = `
SELECT i.*,
       u_cb.username AS created_by_username,
       u_lc.username AS last_counted_by_username,
       eq.equipment_code AS linked_equipment_code,
       eq.status AS linked_equipment_status
FROM inventory_items i
LEFT JOIN users u_cb ON u_cb.id = i.created_by
LEFT JOIN users u_lc ON u_lc.id = i.last_counted_by
LEFT JOIN equipment eq ON eq.id = i.linked_equipment_id
`

function addDaysIso(isoDate: string, days: number): string {
  const d = new Date(`${isoDate}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + days)
  return d.toISOString().slice(0, 10)
}

function escapeLike(val: string): string {
  return `%${val.replace(/[\\%_]/g, (c) => `\\${c}`)}%`
}

function inferAutomaticStatus(
  registerType: InventoryRegisterType,
  currentQty: number,
  reorderLevel: number,
  condition: string | null,
  nextCalibrationDate: string | null,
  explicitStatus?: InventoryItemStatus
): InventoryItemStatus {
  if (explicitStatus && explicitStatus !== 'AVAILABLE' && explicitStatus !== 'LOW_STOCK' && explicitStatus !== 'OUT_OF_STOCK') {
    if (currentQty <= 0 && explicitStatus !== 'DISPOSED' && explicitStatus !== 'DAMAGED') {
      return 'OUT_OF_STOCK'
    }
    return explicitStatus
  }
  if (currentQty <= 0) return 'OUT_OF_STOCK'
  const cl = (condition || '').toLowerCase()
  if (
    /doesn['\u2019]t power|damaged|broken|out of use|spoilt|none operational|doesn['\u2019]t satsify|missing/.test(cl)
  ) {
    return 'DAMAGED'
  }
  if (/needs repair|to be repaired|misbehaves/.test(cl)) {
    return 'MAINTENANCE_DUE'
  }
  const today = new Date().toISOString().slice(0, 10)
  if (nextCalibrationDate && nextCalibrationDate < today) {
    return 'CALIBRATION_DUE'
  }
  if (reorderLevel > 0 && currentQty <= reorderLevel) return 'LOW_STOCK'
  if (registerType === 'STATIONERY' && currentQty <= 2 && reorderLevel === 0) return 'LOW_STOCK'
  return explicitStatus ?? 'AVAILABLE'
}

function inferQmsCategory(itemName: string): EquipmentCategory {
  const n = itemName.toLowerCase()
  if (n.includes('weigh') || n.includes('balance') || n.includes('verification weight')) return 'WEIGHING_BALANCE'
  if (n.includes('penetrometer') && !n.includes('dynamic')) return 'PENETROMETER'
  if (n.includes('cbr') || n.includes('load ring') || n.includes('proving ring') || n.includes('spacer')) return 'CBR_APPARATUS'
  if (n.includes('sieve')) return 'SIEVES'
  if (n.includes('oven')) return 'DRYING_OVEN'
  if (n.includes('compression')) return 'COMPRESSION_MACHINE'
  if (n.includes('mdd') || n.includes('rammer')) return 'COMPACTION_EQUIPMENT'
  if (n.includes('cube') || n.includes('slump') || n.includes('rebound')) return 'CONCRETE_TESTING'
  if (n.includes('hygrometer') || n.includes('thermometer')) return 'ENVIRONMENTAL_MONITORING'
  if (n.includes('dynamic cone') || n.includes('sand pouring') || n.includes('fdt') || n.includes('calibrating can')) {
    return 'FIELD_TESTING'
  }
  return 'OTHER'
}

function mapConditionToQms(condition: string | null): EquipmentCondition {
  const cl = (condition || '').toLowerCase()
  if (/doesn['\u2019]t power|damaged|broken|out of use|spoilt|none operational/.test(cl)) return 'FAULTY'
  if (/needs repair|to be repaired|misbehaves|missing|doesn['\u2019]t satsify/.test(cl)) return 'DEGRADED'
  if (/storage/.test(cl)) return 'FAIR'
  return 'GOOD'
}

function mapStatusToQms(status: InventoryItemStatus, condition: string | null, nextCalDate: string | null): EquipmentStatus {
  const today = new Date().toISOString().slice(0, 10)
  if (status === 'DAMAGED' || /out of use|doesn['\u2019]t power|damaged|broken/.test((condition || '').toLowerCase())) {
    return 'OUT_OF_SERVICE'
  }
  if (status === 'MAINTENANCE_DUE') return 'UNDER_MAINTENANCE'
  if (status === 'DISPOSED') return 'RETIRED'
  if (status === 'CALIBRATION_DUE' || (nextCalDate && nextCalDate <= today)) return 'CALIBRATION_DUE'
  return 'IN_SERVICE'
}

export function getInventorySummary(db: Db): InventorySummary {
  const today = new Date().toISOString().slice(0, 10)
  const soon = addDaysIso(today, 30)

  const rows = db
    .prepare(
      `SELECT register_type, current_qty, reorder_level, status, next_calibration_date, linked_equipment_id, archived, location
       FROM inventory_items`
    )
    .all() as unknown as {
    register_type: InventoryRegisterType
    current_qty: number
    reorder_level: number
    status: InventoryItemStatus
    next_calibration_date: string | null
    linked_equipment_id: number | null
    archived: number
    location: string | null
  }[]

  const active = rows.filter((r) => r.archived === 0)
  const archivedCount = rows.length - active.length
  const locSet = new Set<string>()
  for (const r of active) {
    if (r.location && r.location.trim()) locSet.add(r.location.trim())
  }

  let totalUnitsOnHand = 0
  let lowOrOutOfStockCount = 0
  let calibrationOverdueCount = 0
  let calibrationDueSoonCount = 0
  let missingCalibrationCount = 0
  let damagedOrMaintenanceCount = 0
  let linkedToQmsCount = 0

  const byMap = new Map<InventoryRegisterType, InventoryRegisterBreakdown>()
  for (const rt of INVENTORY_REGISTER_TYPES) {
    byMap.set(rt, {
      register_type: rt,
      label: INVENTORY_REGISTER_LABELS[rt],
      total_items: 0,
      total_current_qty: 0,
      low_or_out_of_stock: 0,
      calibration_overdue: 0,
      calibration_due_soon: 0,
      linked_to_qms: 0
    })
  }

  for (const r of active) {
    const b = byMap.get(r.register_type)!
    b.total_items += 1
    b.total_current_qty += r.current_qty
    totalUnitsOnHand += r.current_qty

    const isLowOrOut =
      r.status === 'OUT_OF_STOCK' ||
      r.status === 'LOW_STOCK' ||
      r.current_qty <= 0 ||
      (r.reorder_level > 0 && r.current_qty <= r.reorder_level)
    if (isLowOrOut) {
      lowOrOutOfStockCount += 1
      b.low_or_out_of_stock += 1
    }

    if (r.next_calibration_date) {
      if (r.next_calibration_date < today) {
        calibrationOverdueCount += 1
        b.calibration_overdue += 1
      } else if (r.next_calibration_date <= soon) {
        calibrationDueSoonCount += 1
        b.calibration_due_soon += 1
      }
    } else if (r.register_type === 'EQUIPMENT') {
      missingCalibrationCount += 1
    }

    if (r.status === 'DAMAGED' || r.status === 'MAINTENANCE_DUE') {
      damagedOrMaintenanceCount += 1
    }

    if (r.linked_equipment_id != null) {
      linkedToQmsCount += 1
      b.linked_to_qms += 1
    }
  }

  return {
    totalActiveItems: active.length,
    totalArchivedItems: archivedCount,
    totalUnitsOnHand: Math.round(totalUnitsOnHand * 100) / 100,
    lowOrOutOfStockCount,
    calibrationOverdueCount,
    calibrationDueSoonCount,
    missingCalibrationCount,
    damagedOrMaintenanceCount,
    linkedToQmsCount,
    locations: Array.from(locSet).sort((a, b) => a.localeCompare(b)),
    byRegister: INVENTORY_REGISTER_TYPES.map((rt) => byMap.get(rt)!),
    monthlyCheck: getMonthlyCheckOverview(db, active.length)
  }
}

export function listInventory(db: Db, input: z.input<typeof inventoryListSchema> = {}): InventoryItemRecord[] {
  const f = inventoryListSchema.parse(input)
  const like = f.search ? escapeLike(f.search) : null
  const today = new Date().toISOString().slice(0, 10)
  const rows = db
    .prepare(
      `${INVENTORY_SELECT}
       WHERE (?1 = 1 OR i.archived = 0)
         AND (?2 IS NULL OR i.register_type = ?2)
         AND (?3 IS NULL OR i.status = ?3)
         AND (?4 IS NULL OR i.location = ?4)
         AND (?5 = 0 OR (
               i.status IN ('LOW_STOCK','OUT_OF_STOCK','MAINTENANCE_DUE','CALIBRATION_DUE','DAMAGED')
               OR i.current_qty <= 0
               OR (i.reorder_level > 0 AND i.current_qty <= i.reorder_level)
               OR (i.next_calibration_date IS NOT NULL AND i.next_calibration_date < ?7)
             ))
         AND (?6 IS NULL OR (
               i.item_no LIKE ?6 ESCAPE '\\'
               OR i.item_name LIKE ?6 ESCAPE '\\'
               OR COALESCE(i.code, '') LIKE ?6 ESCAPE '\\'
               OR COALESCE(i.model, '') LIKE ?6 ESCAPE '\\'
               OR COALESCE(i.serial_no, '') LIKE ?6 ESCAPE '\\'
               OR COALESCE(i.location, '') LIKE ?6 ESCAPE '\\'
               OR COALESCE(i.condition, '') LIKE ?6 ESCAPE '\\'
               OR COALESCE(i.remarks, '') LIKE ?6 ESCAPE '\\'
               OR COALESCE(i.supplier, '') LIKE ?6 ESCAPE '\\'
             ))
       ORDER BY
         CASE i.register_type WHEN 'EQUIPMENT' THEN 1 WHEN 'STATIONERY' THEN 2 ELSE 3 END,
         CASE WHEN i.item_no GLOB '[0-9]*' THEN CAST(i.item_no AS INTEGER) ELSE 999999 END,
         i.item_no,
         i.id`
    )
    .all(
      f.includeArchived ? 1 : 0,
      f.registerType ?? null,
      f.status ?? null,
      f.location ?? null,
      f.attentionOnly ? 1 : 0,
      like,
      today
    ) as unknown as InventoryItemRecord[]
  return rows
}

export function getInventoryItem(
  db: Db,
  id: number
): { item: InventoryItemRecord; movements: InventoryStockMovementRecord[] } {
  const item = db
    .prepare(`${INVENTORY_SELECT} WHERE i.id = ?`)
    .get(id) as unknown as InventoryItemRecord | undefined
  if (!item) throw new AppError('NOT_FOUND', 'Inventory item not found')
  const movements = db
    .prepare(
      `SELECT m.*, u.username AS performed_by_username
       FROM inventory_stock_movements m
       JOIN users u ON u.id = m.performed_by
       WHERE m.inventory_item_id = ?
       ORDER BY m.performed_at DESC, m.id DESC`
    )
    .all(id) as unknown as InventoryStockMovementRecord[]
  return { item, movements }
}

export function createInventoryItem(
  db: Db,
  actor: SessionUser,
  input: z.input<typeof inventoryCreateSchema>
): InventoryItemRecord {
  const d = inventoryCreateSchema.parse(input)
  const calDate = d.calibrationDate || null
  const nextCalDate = d.nextCalibrationDate || null
  const status = inferAutomaticStatus(
    d.registerType,
    d.currentQty,
    d.reorderLevel,
    d.condition,
    nextCalDate,
    d.status
  )

  try {
    const newId = transaction(db, () => {
      const res = db
        .prepare(
          `INSERT INTO inventory_items (
            register_type, item_no, item_name, code, model, serial_no,
            capacity_range, supplier, manufacturer, unit, previous_qty, current_qty,
            reorder_level, calibration_date, next_calibration_date, location,
            condition, status, remarks, doc_no, issue_no, effective_date, revision_date,
            last_counted_at, last_counted_by, created_by
          ) VALUES (
            ?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?
          )`
        )
        .run(
          d.registerType,
          d.itemNo,
          d.itemName,
          d.code,
          d.model,
          d.serialNo,
          d.capacityRange,
          d.supplier,
          d.manufacturer,
          d.unit,
          d.previousQty,
          d.currentQty,
          d.reorderLevel,
          calDate,
          nextCalDate,
          d.location,
          d.condition,
          status,
          d.remarks,
          INVENTORY_DOC_META.docNo,
          INVENTORY_DOC_META.issueNo,
          INVENTORY_DOC_META.effectiveDate,
          INVENTORY_DOC_META.revisionDate,
          new Date().toISOString(),
          actor.id,
          actor.id
        )
      const insertedId = Number(res.lastInsertRowid)
      if (d.currentQty > 0) {
        db.prepare(
          `INSERT INTO inventory_stock_movements (
            inventory_item_id, movement_type, delta_qty, previous_qty, new_qty,
            reference_no, location_to, reason, performed_by
          ) VALUES (?,?,?,?,?,?,?,?,?)`
        ).run(
          insertedId,
          'RECEIPT',
          d.currentQty,
          0,
          d.currentQty,
          d.code ?? d.itemNo,
          d.location,
          'Initial item registration',
          actor.id
        )
      }
      audit(db, {
        userId: actor.id,
        username: actor.username,
        action: 'INVENTORY_ITEM_CREATED',
        entityType: 'inventory_item',
        entityId: insertedId,
        newValue: {
          registerType: d.registerType,
          itemNo: d.itemNo,
          itemName: d.itemName,
          code: d.code,
          currentQty: d.currentQty,
          status
        }
      })
      return insertedId
    })
    return getInventoryItem(db, newId).item
  } catch (e) {
    mapDbError(e, { 'UNIQUE constraint failed': 'Duplicate inventory record' })
  }
}

export function updateInventoryItem(
  db: Db,
  actor: SessionUser,
  input: z.input<typeof inventoryUpdateSchema>
): InventoryItemRecord {
  const d = inventoryUpdateSchema.parse(input)
  const calDate = d.calibrationDate || null
  const nextCalDate = d.nextCalibrationDate || null

  return transaction(db, () => {
    const existing = db
      .prepare('SELECT * FROM inventory_items WHERE id = ?')
      .get(d.id) as unknown as InventoryItemRecord | undefined
    if (!existing) throw new AppError('NOT_FOUND', 'Inventory item not found')

    const status = inferAutomaticStatus(
      d.registerType,
      d.currentQty,
      d.reorderLevel,
      d.condition,
      nextCalDate,
      d.status
    )

    const delta = d.currentQty - existing.current_qty
    db.prepare(
      `UPDATE inventory_items
       SET register_type = ?, item_no = ?, item_name = ?, code = ?, model = ?, serial_no = ?,
           capacity_range = ?, supplier = ?, manufacturer = ?, unit = ?,
           previous_qty = ?, current_qty = ?, reorder_level = ?,
           calibration_date = ?, next_calibration_date = ?,
           location = ?, condition = ?, status = ?, remarks = ?,
           updated_at = datetime('now')
       WHERE id = ?`
    ).run(
      d.registerType,
      d.itemNo,
      d.itemName,
      d.code,
      d.model,
      d.serialNo,
      d.capacityRange,
      d.supplier,
      d.manufacturer,
      d.unit,
      d.previousQty,
      d.currentQty,
      d.reorderLevel,
      calDate,
      nextCalDate,
      d.location,
      d.condition,
      status,
      d.remarks,
      d.id
    )

    if (delta !== 0) {
      db.prepare(
        `INSERT INTO inventory_stock_movements (
          inventory_item_id, movement_type, delta_qty, previous_qty, new_qty,
          reference_no, location_to, reason, performed_by
        ) VALUES (?,?,?,?,?,?,?,?,?)`
      ).run(
        d.id,
        'AUDIT_ADJUSTMENT',
        delta,
        existing.current_qty,
        d.currentQty,
        d.code ?? d.itemNo,
        d.location,
        'Direct quantity update on inventory record',
        actor.id
      )
    }

    audit(db, {
      userId: actor.id,
      username: actor.username,
      action: 'INVENTORY_ITEM_UPDATED',
      entityType: 'inventory_item',
      entityId: d.id,
      previousValue: {
        itemName: existing.item_name,
        currentQty: existing.current_qty,
        location: existing.location,
        status: existing.status
      },
      newValue: {
        itemName: d.itemName,
        currentQty: d.currentQty,
        location: d.location,
        status
      }
    })

    return getInventoryItem(db, d.id).item
  })
}

export function adjustInventoryStock(
  db: Db,
  actor: SessionUser,
  input: z.input<typeof inventoryAdjustStockSchema>
): { item: InventoryItemRecord; movements: InventoryStockMovementRecord[] } {
  const d = inventoryAdjustStockSchema.parse(input)

  return transaction(db, () => {
    const existing = db
      .prepare('SELECT * FROM inventory_items WHERE id = ?')
      .get(d.id) as unknown as InventoryItemRecord | undefined
    if (!existing) throw new AppError('NOT_FOUND', 'Inventory item not found')
    if (existing.archived === 1) {
      throw new AppError('VALIDATION', 'Cannot adjust stock on an archived inventory item')
    }

    let newQty = existing.current_qty
    let delta = 0
    if (d.movementType === 'RECEIPT' || d.movementType === 'RETURN') {
      if (d.quantity <= 0) throw new AppError('VALIDATION', 'Quantity must be greater than zero')
      delta = d.quantity
      newQty = existing.current_qty + d.quantity
    } else if (d.movementType === 'ISSUE' || d.movementType === 'DAMAGED_WRITE_OFF') {
      if (d.quantity <= 0) throw new AppError('VALIDATION', 'Quantity must be greater than zero')
      if (d.quantity > existing.current_qty) {
        throw new AppError(
          'VALIDATION',
          `Cannot ${d.movementType === 'ISSUE' ? 'issue' : 'write off'} ${d.quantity} ${existing.unit}; only ${existing.current_qty} on hand`
        )
      }
      delta = -d.quantity
      newQty = existing.current_qty - d.quantity
    } else if (d.movementType === 'AUDIT_ADJUSTMENT') {
      newQty = d.quantity
      delta = newQty - existing.current_qty
    } else if (d.movementType === 'TRANSFER') {
      if (!d.locationTo || !d.locationTo.trim()) {
        throw new AppError('VALIDATION', 'Target location is required for TRANSFER')
      }
      delta = 0
      newQty = existing.current_qty
    }

    const nextLocation =
      d.movementType === 'TRANSFER' && d.locationTo && d.locationTo.trim()
        ? d.locationTo.trim()
        : existing.location

    const nextCondition =
      d.movementType === 'DAMAGED_WRITE_OFF' ? `Damaged / written off: ${d.reason}` : existing.condition

    const forcedStatus: InventoryItemStatus | undefined =
      d.movementType === 'DAMAGED_WRITE_OFF' && newQty === 0
        ? 'DAMAGED'
        : existing.status === 'DAMAGED' || existing.status === 'MAINTENANCE_DUE' || existing.status === 'DISPOSED'
          ? existing.status
          : undefined

    const nextStatus = inferAutomaticStatus(
      existing.register_type,
      newQty,
      existing.reorder_level,
      nextCondition,
      existing.next_calibration_date,
      forcedStatus
    )

    const nowIso = new Date().toISOString()
    const isCount = d.movementType === 'AUDIT_ADJUSTMENT'
    db.prepare(
      `UPDATE inventory_items
       SET previous_qty = ?,
           current_qty = ?,
           location = ?,
           condition = ?,
           status = ?,
           last_counted_at = CASE WHEN ? = 1 THEN ? ELSE last_counted_at END,
           last_counted_by = CASE WHEN ? = 1 THEN ? ELSE last_counted_by END,
           updated_at = datetime('now')
       WHERE id = ?`
    ).run(
      existing.current_qty,
      newQty,
      nextLocation,
      nextCondition,
      nextStatus,
      isCount ? 1 : 0,
      nowIso,
      isCount ? 1 : 0,
      actor.id,
      d.id
    )

    db.prepare(
      `INSERT INTO inventory_stock_movements (
        inventory_item_id, movement_type, delta_qty, previous_qty, new_qty,
        reference_no, location_to, reason, performed_by
      ) VALUES (?,?,?,?,?,?,?,?,?)`
    ).run(
      d.id,
      d.movementType,
      delta,
      existing.current_qty,
      newQty,
      d.referenceNo,
      nextLocation,
      d.reason,
      actor.id
    )

    audit(db, {
      userId: actor.id,
      username: actor.username,
      action: 'INVENTORY_STOCK_ADJUSTED',
      entityType: 'inventory_item',
      entityId: d.id,
      previousValue: { currentQty: existing.current_qty, location: existing.location, status: existing.status },
      newValue: {
        movementType: d.movementType,
        delta,
        currentQty: newQty,
        location: nextLocation,
        status: nextStatus
      },
      reason: d.reason
    })

    return getInventoryItem(db, d.id)
  })
}

export function archiveInventoryItem(
  db: Db,
  actor: SessionUser,
  input: z.input<typeof inventoryArchiveSchema>
): InventoryItemRecord {
  const d = inventoryArchiveSchema.parse(input)
  return transaction(db, () => {
    const existing = db
      .prepare('SELECT id, archived, item_name FROM inventory_items WHERE id = ?')
      .get(d.id) as { id: number; archived: number; item_name: string } | undefined
    if (!existing) throw new AppError('NOT_FOUND', 'Inventory item not found')
    db.prepare("UPDATE inventory_items SET archived = ?, updated_at = datetime('now') WHERE id = ?").run(
      d.archived ? 1 : 0,
      d.id
    )
    audit(db, {
      userId: actor.id,
      username: actor.username,
      action: d.archived ? 'INVENTORY_ITEM_ARCHIVED' : 'INVENTORY_ITEM_RESTORED',
      entityType: 'inventory_item',
      entityId: d.id,
      previousValue: { archived: existing.archived === 1 },
      newValue: { archived: d.archived },
      reason: d.reason
    })
    return getInventoryItem(db, d.id).item
  })
}

export function syncInventoryToQmsEquipment(
  db: Db,
  actor: SessionUser,
  input: z.input<typeof inventorySyncQmsSchema>
): InventoryItemRecord {
  const d = inventorySyncQmsSchema.parse(input)

  const existing = db
    .prepare('SELECT * FROM inventory_items WHERE id = ?')
    .get(d.id) as unknown as InventoryItemRecord | undefined
  if (!existing) throw new AppError('NOT_FOUND', 'Inventory item not found')
  if (existing.register_type === 'STATIONERY') {
    throw new AppError('VALIDATION', 'Stationery consumables cannot be linked as QMS equipment')
  }
  if (existing.linked_equipment_id != null) {
    return getInventoryItem(db, d.id).item
  }

  const candidateCode = (existing.code || `INV-${existing.register_type.slice(0, 3)}-${existing.id}`).trim()

  const existingEq = db
    .prepare('SELECT id, equipment_code FROM equipment WHERE LOWER(equipment_code) = LOWER(?)')
    .get(candidateCode) as { id: number; equipment_code: string } | undefined

  if (existingEq) {
    transaction(db, () => {
      db.prepare("UPDATE inventory_items SET linked_equipment_id = ?, updated_at = datetime('now') WHERE id = ?").run(
        existingEq.id,
        d.id
      )
      audit(db, {
        userId: actor.id,
        username: actor.username,
        action: 'INVENTORY_LINKED_QMS_EQUIPMENT',
        entityType: 'inventory_item',
        entityId: d.id,
        newValue: { equipmentId: existingEq.id, equipmentCode: existingEq.equipment_code, reusedExisting: true }
      })
    })
    return getInventoryItem(db, d.id).item
  }

  const eqName =
    existing.remarks && existing.remarks.length > 0 && existing.remarks.length <= 80 && existing.remarks !== existing.item_name
      ? `${existing.item_name} — ${existing.remarks}`
      : existing.item_name

  const category = (d.category as EquipmentCategory | undefined) ?? inferQmsCategory(existing.item_name)
  const created = createEquipment(db, actor, {
    equipmentCode: candidateCode,
    name: eqName.slice(0, 160),
    category,
    manufacturer: existing.manufacturer ?? existing.supplier ?? '',
    model: existing.model ?? '',
    serialNumber: existing.serial_no ?? '',
    location: existing.location ?? '',
    responsibleUserId: actor.id,
    dateAcquired: null,
    commissioningDate: null,
    measurementRange: existing.capacity_range ?? '',
    accuracySpec: '',
    calibrationIntervalDays: d.calibrationIntervalDays ?? (existing.calibration_date ? 365 : null),
    nextCalibrationDate: existing.next_calibration_date ?? '',
    verificationIntervalDays: null,
    nextVerificationDate: '',
    maintenanceIntervalDays: null,
    nextMaintenanceDate: '',
    condition: mapConditionToQms(existing.condition),
    status: mapStatusToQms(existing.status, existing.condition, existing.next_calibration_date),
    restrictionMode: 'WARN',
    operatingInstructionsDocId: null,
    applicableTestTypes: [],
    notes: `Synced from Inventory (${INVENTORY_DOC_META.docNo} No. ${existing.item_no}). ${existing.remarks ?? ''}`.trim()
  })

  transaction(db, () => {
    if (existing.calibration_date) {
      db.prepare('UPDATE equipment SET last_calibration_date = ? WHERE id = ?').run(
        existing.calibration_date,
        created.id
      )
    }
    db.prepare("UPDATE inventory_items SET linked_equipment_id = ?, updated_at = datetime('now') WHERE id = ?").run(
      created.id,
      d.id
    )
    audit(db, {
      userId: actor.id,
      username: actor.username,
      action: 'INVENTORY_LINKED_QMS_EQUIPMENT',
      entityType: 'inventory_item',
      entityId: d.id,
      newValue: { equipmentId: created.id, equipmentCode: created.equipmentCode, reusedExisting: false }
    })
  })

  return getInventoryItem(db, d.id).item
}

function csvCell(value: unknown): string {
  const s = value == null ? '' : String(value)
  if (/[",\r\n]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`
  }
  return s
}

export function buildInventoryCsv(db: Db, input: z.input<typeof inventoryExportSchema> = {}): string {
  const f = inventoryExportSchema.parse(input)
  const items = listInventory(db, {
    registerType: f.registerType,
    location: f.location,
    includeArchived: f.includeArchived,
    search: f.search
  })

  const headers = [
    'Document No',
    'Register',
    'No.',
    'Name',
    'Unique ID / Code',
    'Description / Remarks',
    'Model No.',
    'Serial No.',
    'Unit',
    'Previous Qty',
    'Current Qty',
    'Reorder Level',
    'Location',
    'Condition',
    'Status',
    'Date of Calibration',
    'Date of Next Calibration',
    'Supplier',
    'QMS Equipment Code'
  ]

  const lines = [headers.map(csvCell).join(',')]
  for (const r of items) {
    lines.push(
      [
        r.doc_no,
        INVENTORY_REGISTER_LABELS[r.register_type],
        r.item_no,
        r.item_name,
        r.code ?? '',
        r.remarks ?? '',
        r.model ?? '',
        r.serial_no ?? '',
        r.unit,
        r.previous_qty,
        r.current_qty,
        r.reorder_level,
        r.location ?? '',
        r.condition ?? '',
        INVENTORY_STATUS_LABELS[r.status],
        r.calibration_date ?? 'N/A',
        r.next_calibration_date ?? 'N/A',
        r.supplier ?? '',
        r.linked_equipment_code ?? ''
      ]
        .map(csvCell)
        .join(',')
    )
  }
  return lines.join('\r\n') + '\r\n'
}

export function exportInventoryCsv(
  db: Db,
  actor: SessionUser,
  targetPath: string,
  input: z.input<typeof inventoryExportSchema> = {}
): { path: string; rowCount: number } {
  const f = inventoryExportSchema.parse(input)
  const items = listInventory(db, f)
  const csv = buildInventoryCsv(db, f)
  writeFileSync(targetPath, csv, 'utf8')
  audit(db, {
    userId: actor.id,
    username: actor.username,
    action: 'INVENTORY_EXPORTED_CSV',
    entityType: 'inventory_export',
    entityId: 0,
    newValue: { targetPath, rowCount: items.length, registerType: f.registerType ?? 'ALL' }
  })
  return { path: targetPath, rowCount: items.length }
}

export async function generateInventoryPdfBuffer(
  db: Db,
  input: z.input<typeof inventoryExportSchema> = {}
): Promise<{ buffer: Buffer; rowCount: number }> {
  const f = inventoryExportSchema.parse(input)
  const items = listInventory(db, {
    registerType: f.registerType,
    location: f.location,
    includeArchived: f.includeArchived,
    search: f.search
  })

  const doc = new PDFDocument({ size: 'A4', layout: 'landscape', margin: 28, bufferPages: true })
  const chunks: Buffer[] = []
  doc.on('data', (c: Buffer) => chunks.push(c))

  const pageWidth = doc.page.width - 56 // 841.89 - 56 = 785.89
  const cols = [
    { key: 'no', label: 'No.', w: 30, align: 'left' as const },
    { key: 'name', label: 'Item Name', w: 98, align: 'left' as const },
    { key: 'unit', label: 'Unit', w: 32, align: 'center' as const },
    { key: 'prev', label: 'Prev', w: 32, align: 'right' as const },
    { key: 'curr', label: 'Curr', w: 32, align: 'right' as const },
    { key: 'desc', label: 'Description / Remarks', w: 158, align: 'left' as const },
    { key: 'id', label: 'Unique ID / Model / S/N', w: 98, align: 'left' as const },
    { key: 'loc', label: 'Location', w: 86, align: 'left' as const },
    { key: 'cond', label: 'Condition / Status', w: 96, align: 'left' as const },
    { key: 'cal', label: 'Calibration / Next Due', w: 72, align: 'left' as const },
    { key: 'sup', label: 'Supplier', w: 52, align: 'left' as const }
  ]
  const totalW = cols.reduce((acc, c) => acc + c.w, 0)
  const scale = pageWidth / totalW
  for (const c of cols) c.w = c.w * scale

  const labHeading = getActiveLaboratoryProfile(db).name.toUpperCase()
  const drawFormHeader = (sectionTitle: string) => {
    const startY = 26
    doc.lineWidth(0.75).strokeColor('#334155')
    doc.rect(28, startY, pageWidth, 50).stroke()

    const metaW = 195
    const metaX = 28 + pageWidth - metaW
    doc.moveTo(metaX, startY).lineTo(metaX, startY + 50).stroke()

    doc.font('Helvetica-Bold').fontSize(11).fillColor('#0f172a')
    doc.text(labHeading, 36, startY + 7, { width: metaX - 44 })
    doc.font('Helvetica').fontSize(8.5).fillColor('#334155')
    doc.text('Section: FORMS  |  Inventory Control Register', 36, startY + 22, { width: metaX - 44 })
    doc.font('Helvetica-Bold').fontSize(9.5).fillColor('#0f172a')
    doc.text(sectionTitle, 36, startY + 34, { width: metaX - 44 })

    doc.font('Helvetica-Bold').fontSize(8).fillColor('#0f172a')
    doc.text(`Document No: ${INVENTORY_DOC_META.docNo}`, metaX + 8, startY + 6, { width: metaW - 14 })
    doc.font('Helvetica').fontSize(7.5).fillColor('#334155')
    doc.text(`Issue No: ${INVENTORY_DOC_META.issueNo}`, metaX + 8, startY + 18, { width: metaW - 14 })
    doc.text(`Effective Date: ${INVENTORY_DOC_META.effectiveDate}`, metaX + 8, startY + 29, { width: metaW - 14 })
    doc.text(`Revision Date: ${INVENTORY_DOC_META.revisionDate}`, metaX + 8, startY + 40, { width: metaW - 14 })
    return startY + 56
  }

  const drawTableHeader = (y: number) => {
    const rowH = 20
    doc.save()
    doc.rect(28, y, pageWidth, rowH).fill('#e2e8f0')
    doc.restore()
    doc.lineWidth(0.6).strokeColor('#475569').rect(28, y, pageWidth, rowH).stroke()
    let x = 28
    doc.font('Helvetica-Bold').fontSize(7).fillColor('#0f172a')
    for (const c of cols) {
      doc.text(c.label, x + 3, y + 6, { width: c.w - 6, align: c.align, ellipsis: true, lineBreak: false })
      x += c.w
      if (x < 28 + pageWidth - 1) {
        doc.moveTo(x, y).lineTo(x, y + rowH).stroke()
      }
    }
    return y + rowH
  }

  const groups: InventoryRegisterType[] = f.registerType
    ? [f.registerType]
    : INVENTORY_REGISTER_TYPES.filter((rt) => items.some((i) => i.register_type === rt))

  if (groups.length === 0) {
    const y0 = drawFormHeader('INVENTORY REGISTER (EMPTY SELECTION)')
    drawTableHeader(y0)
    doc.font('Helvetica').fontSize(9).fillColor('#475569').text('No inventory records matched the active filters.', 32, y0 + 28)
  } else {
    groups.forEach((reg, gIdx) => {
      if (gIdx > 0) doc.addPage()
      const sectionLabel =
        reg === 'EQUIPMENT'
          ? 'EQUIPMENT INVENTORY REGISTER'
          : reg === 'STATIONERY'
            ? 'STATIONERY INVENTORY REGISTER'
            : 'OFFICE EQUIPMENT INVENTORY REGISTER'
      let y = drawFormHeader(sectionLabel)
      y = drawTableHeader(y)
      const subset = items.filter((i) => i.register_type === reg)

      for (let idx = 0; idx < subset.length; idx++) {
        const r = subset[idx]
        const idParts = [r.code, r.model ? `M:${r.model}` : null, r.serial_no ? `S:${r.serial_no}` : null].filter(Boolean)
        const condText = [r.condition, `[${INVENTORY_STATUS_LABELS[r.status]}]`].filter(Boolean).join(' ')
        const calText =
          r.calibration_date || r.next_calibration_date
            ? `Cal: ${r.calibration_date ?? '—'}\nDue: ${r.next_calibration_date ?? '—'}`
            : 'N/A'

        const vals: Record<string, string> = {
          no: r.item_no,
          name: r.item_name,
          unit: r.unit,
          prev: String(r.previous_qty),
          curr: String(r.current_qty),
          desc: r.remarks ?? '',
          id: idParts.join(' / '),
          loc: r.location ?? '',
          cond: condText,
          cal: calText,
          sup: r.supplier ?? ''
        }

        doc.font('Helvetica').fontSize(6.8)
        let rowH = 16
        for (const c of cols) {
          const h = doc.heightOfString(vals[c.key] || '', { width: c.w - 6 }) + 6
          if (h > rowH) rowH = h
        }
        rowH = Math.min(rowH, 48)

        if (y + rowH > doc.page.height - 36) {
          doc.addPage()
          y = drawFormHeader(`${sectionLabel} (cont.)`)
          y = drawTableHeader(y)
        }

        if (idx % 2 === 1) {
          doc.save().rect(28, y, pageWidth, rowH).fill('#f8fafc').restore()
        }
        doc.lineWidth(0.4).strokeColor('#cbd5e1').rect(28, y, pageWidth, rowH).stroke()

        let x = 28
        doc.font('Helvetica').fontSize(6.8).fillColor('#0f172a')
        for (const c of cols) {
          doc.text(vals[c.key] || '', x + 3, y + 3, {
            width: c.w - 6,
            height: rowH - 4,
            align: c.align,
            ellipsis: true
          })
          x += c.w
          if (x < 28 + pageWidth - 1) {
            doc.moveTo(x, y).lineTo(x, y + rowH).stroke()
          }
        }
        y += rowH
      }
    })
  }

  const range = doc.bufferedPageRange()
  const generatedAt = new Date().toISOString().slice(0, 16).replace('T', ' ')
  for (let i = range.start; i < range.start + range.count; i++) {
    doc.switchToPage(i)
    doc.font('Helvetica').fontSize(7).fillColor('#64748b').text(
      `${INVENTORY_DOC_META.docNo} (Issue ${INVENTORY_DOC_META.issueNo})  |  Generated ${generatedAt} UTC  |  Page ${i + 1} of ${range.count}`,
      28,
      doc.page.height - 22,
      { width: pageWidth, align: 'right', lineBreak: false }
    )
  }

  doc.end()
  const buffer = await new Promise<Buffer>((resolve, reject) => {
    doc.on('end', () => resolve(Buffer.concat(chunks)))
    doc.on('error', reject)
  })
  return { buffer, rowCount: items.length }
}

export async function exportInventoryPdf(
  db: Db,
  actor: SessionUser,
  targetPath: string,
  input: z.input<typeof inventoryExportSchema> = {}
): Promise<{ path: string; rowCount: number }> {
  const f = inventoryExportSchema.parse(input)
  const { buffer, rowCount } = await generateInventoryPdfBuffer(db, f)
  writeFileSync(targetPath, buffer)
  audit(db, {
    userId: actor.id,
    username: actor.username,
    action: 'INVENTORY_EXPORTED_PDF',
    entityType: 'inventory_export',
    entityId: 0,
    newValue: { targetPath, rowCount, registerType: f.registerType ?? 'ALL' }
  })
  return { path: targetPath, rowCount }
}

function splitLocation(location: string | null): [string, string] {
  const s = (location || '').trim()
  if (!s) return ['', '']
  const sep = s.indexOf(' - ')
  if (sep >= 0) {
    return [s.slice(0, sep).trim(), s.slice(sep + 3).trim()]
  }
  return [s, '']
}

const XLSX_SHEET_TITLES: Record<InventoryRegisterType, { tab: string; heading: string }> = {
  EQUIPMENT: { tab: 'EQUIPMENT INVENTORY', heading: 'EQUIPMENT INVENTORY' },
  STATIONERY: { tab: 'STATIONERY INVENTORY', heading: 'STATIONERY INVENTORY' },
  OFFICE_EQUIPMENT: { tab: 'OFFICE EQUIPMENT INVENTORY', heading: 'OFFICE EQUIPMENT INVENTORY' }
}

export function generateInventoryXlsxBuffer(
  db: Db,
  input: z.input<typeof inventoryExportSchema> = {}
): { buffer: Buffer; rowCount: number } {
  const f = inventoryExportSchema.parse(input)
  const items = listInventory(db, {
    registerType: f.registerType,
    location: f.location,
    includeArchived: f.includeArchived,
    search: f.search
  })

  const targetRegisters: InventoryRegisterType[] = f.registerType
    ? [f.registerType]
    : [...INVENTORY_REGISTER_TYPES]

  const headers = [
    'No.',
    'Name',
    'Unit',
    'Previous Qty',
    'Current Qty',
    'Description',
    'Model No.',
    'Serial No.',
    'Unique ID No.',
    'Current Location',
    'Precise Current Location',
    'Condition of Equipment',
    'Date of calibration',
    'Date of Next calibration',
    'Supplier',
    'Status'
  ]
  const colWidths = [8, 28, 9, 13, 13, 44, 15, 16, 22, 16, 22, 26, 17, 19, 18, 16]

  const sheets: XlsxSheet[] = targetRegisters.map((reg) => {
    const subset = items.filter((i) => i.register_type === reg)
    const meta = XLSX_SHEET_TITLES[reg]

    const headerMetaRow = (leftText: string, midText: string, rightLabel: string, rightVal: string): XlsxCell[] => {
      const cells: XlsxCell[] = Array.from({ length: 16 }, () => ({ value: '', style: 2 as XlsxStyleId }))
      cells[0] = { value: leftText, style: 2 }
      cells[3] = { value: midText, style: 1 }
      cells[12] = { value: rightLabel, style: 2 }
      cells[14] = { value: rightVal, style: 2 }
      return cells
    }

    const bannerRow: XlsxCell[] = Array.from({ length: 16 }, () => ({ value: '', style: 3 as XlsxStyleId }))
    bannerRow[0] = { value: `${INVENTORY_DOC_META.periodLabel} ${meta.heading}`, style: 3 }

    const colHeaderRow: XlsxCell[] = headers.map((h) => ({ value: h, style: 4 }))

    const labHeading = getActiveLaboratoryProfile(db).name.toUpperCase()
    const rows: XlsxCell[][] = [
      headerMetaRow('', labHeading, 'Document No:', INVENTORY_DOC_META.docNo),
      headerMetaRow('Section: FORMS', '', 'ISSUE NO.:', INVENTORY_DOC_META.issueNo),
      headerMetaRow(`Effective Date: ${INVENTORY_DOC_META.effectiveDate}`, '', 'Revision Date:', INVENTORY_DOC_META.revisionDate),
      headerMetaRow('Register Scope:', INVENTORY_REGISTER_LABELS[reg], 'Records:', String(subset.length)),
      bannerRow,
      colHeaderRow
    ]

    let prevSum = 0
    let currSum = 0
    for (const r of subset) {
      prevSum += r.previous_qty
      currSum += r.current_qty
      const [curLoc, preLoc] = splitLocation(r.location)
      const isRed = r.status === 'DAMAGED' || r.status === 'OUT_OF_STOCK' || r.status === 'CALIBRATION_DUE'
      const isAmber = r.status === 'LOW_STOCK' || r.status === 'MAINTENANCE_DUE'
      const statusStyle: XlsxStyleId = isRed ? 7 : isAmber ? 8 : 5

      rows.push([
        { value: r.item_no, style: 5 },
        { value: r.item_name, style: 5 },
        { value: r.unit, style: 5 },
        { value: r.previous_qty, style: 6 },
        { value: r.current_qty, style: 6 },
        { value: r.remarks ?? '', style: 5 },
        { value: r.model ?? '', style: 5 },
        { value: r.serial_no ?? '', style: 5 },
        { value: r.code ?? '', style: 5 },
        { value: curLoc, style: 5 },
        { value: preLoc, style: 5 },
        { value: r.condition ?? '', style: statusStyle },
        { value: r.calibration_date ?? 'N/A', style: 5 },
        { value: r.next_calibration_date ?? 'N/A', style: isRed && r.next_calibration_date ? 7 : 5 },
        { value: r.supplier ?? '', style: 5 },
        { value: INVENTORY_STATUS_LABELS[r.status], style: statusStyle }
      ])
    }

    const firstDataRow = 7
    const lastDataRow = Math.max(firstDataRow, firstDataRow + subset.length - 1)
    const totalsRow: XlsxCell[] = Array.from({ length: 16 }, () => ({ value: '', style: 9 as XlsxStyleId }))
    totalsRow[0] = { value: 'TOTAL', style: 9 }
    totalsRow[1] = { value: `${subset.length} item(s)`, style: 9 }
    if (subset.length > 0) {
      totalsRow[3] = { value: prevSum, formula: `SUM(D${firstDataRow}:D${lastDataRow})`, style: 9 }
      totalsRow[4] = { value: currSum, formula: `SUM(E${firstDataRow}:E${lastDataRow})`, style: 9 }
    } else {
      totalsRow[3] = { value: 0, style: 9 }
      totalsRow[4] = { value: 0, style: 9 }
    }
    rows.push(totalsRow)

    return {
      name: meta.tab,
      columns: colWidths,
      freezeRow: 6,
      autoFilter: 'A6:P6',
      merges: [
        'A1:C1', 'D1:L1', 'M1:N1', 'O1:P1',
        'A2:C2', 'D2:L2', 'M2:N2', 'O2:P2',
        'A3:C3', 'D3:L3', 'M3:N3', 'O3:P3',
        'A4:C4', 'D4:L4', 'M4:N4', 'O4:P4',
        'A5:P5'
      ],
      rows
    }
  })

  return {
    buffer: buildXlsxWorkbook(sheets),
    rowCount: items.length
  }
}

export function exportInventoryXlsx(
  db: Db,
  actor: SessionUser,
  targetPath: string,
  input: z.input<typeof inventoryExportSchema> = {}
): { path: string; rowCount: number } {
  const f = inventoryExportSchema.parse(input)
  const { buffer, rowCount } = generateInventoryXlsxBuffer(db, f)
  writeFileSync(targetPath, buffer)
  audit(db, {
    userId: actor.id,
    username: actor.username,
    action: 'INVENTORY_EXPORTED_XLSX',
    entityType: 'inventory_export',
    entityId: 0,
    newValue: { targetPath, rowCount, registerType: f.registerType ?? 'ALL' }
  })
  return { path: targetPath, rowCount }
}

/* ----------------------------- Monthly Inventory Check & Update ----------------------------- */

const AUDIT_MONTH_NAMES = [
  'JANUARY',
  'FEBRUARY',
  'MARCH',
  'APRIL',
  'MAY',
  'JUNE',
  'JULY',
  'AUGUST',
  'SEPTEMBER',
  'OCTOBER',
  'NOVEMBER',
  'DECEMBER'
]

function formatPeriodLabel(periodYm: string): string {
  const [y, m] = periodYm.split('-').map(Number)
  return `${AUDIT_MONTH_NAMES[(m || 1) - 1] ?? periodYm} ${y || ''}`.trim()
}

function getMonthlyCheckOverview(db: Db, activeCount: number): InventoryMonthlyCheckOverview {
  const currentPeriodYm = new Date().toISOString().slice(0, 7)
  const currentPeriodLabel = formatPeriodLabel(currentPeriodYm)

  const cur = db
    .prepare(
      `SELECT a.*, u.username AS completed_by_username
       FROM inventory_monthly_audits a
       LEFT JOIN users u ON u.id = a.completed_by
       WHERE a.period_ym = ?`
    )
    .get(currentPeriodYm) as
    | (InventoryMonthlyAuditRecord & { completed_by_username: string | null })
    | undefined

  const lastCompleted = db
    .prepare(
      `SELECT period_ym, period_label, completed_at
       FROM inventory_monthly_audits
       WHERE status = 'COMPLETED'
       ORDER BY period_ym DESC
       LIMIT 1`
    )
    .get() as { period_ym: string; period_label: string; completed_at: string | null } | undefined

  if (!cur) {
    return {
      currentPeriodYm,
      currentPeriodLabel,
      status: 'NOT_STARTED',
      auditId: null,
      totalItems: activeCount,
      checkedItems: 0,
      remainingItems: activeCount,
      discrepancyItems: 0,
      startedAt: null,
      completedAt: null,
      completedByUsername: null,
      lastCompletedPeriodYm: lastCompleted?.period_ym ?? null,
      lastCompletedPeriodLabel: lastCompleted?.period_label ?? null,
      lastCompletedAt: lastCompleted?.completed_at ?? null
    }
  }

  return {
    currentPeriodYm,
    currentPeriodLabel,
    status: cur.status,
    auditId: cur.id,
    totalItems: cur.total_items,
    checkedItems: cur.checked_items,
    remainingItems: Math.max(0, cur.total_items - cur.checked_items),
    discrepancyItems: cur.discrepancy_items,
    startedAt: cur.started_at,
    completedAt: cur.completed_at,
    completedByUsername: cur.completed_by_username,
    lastCompletedPeriodYm: lastCompleted?.period_ym ?? null,
    lastCompletedPeriodLabel: lastCompleted?.period_label ?? null,
    lastCompletedAt: lastCompleted?.completed_at ?? null
  }
}

const AUDIT_SELECT = `
SELECT a.*,
       u_sb.username AS started_by_username,
       u_cb.username AS completed_by_username
FROM inventory_monthly_audits a
JOIN users u_sb ON u_sb.id = a.started_by
LEFT JOIN users u_cb ON u_cb.id = a.completed_by
`

function syncActiveItemsIntoAudit(db: Db, auditId: number): void {
  const activeItems = db
    .prepare('SELECT * FROM inventory_items WHERE archived = 0')
    .all() as unknown as InventoryItemRecord[]

  const ins = db.prepare(
    `INSERT OR IGNORE INTO inventory_monthly_audit_lines (
      audit_id, inventory_item_id, register_type, item_no, item_name, code, unit,
      expected_qty, counted_qty, previous_location, verified_location,
      previous_condition, verified_condition, previous_status, verified_status,
      remarks, checked
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)`
  )

  for (const item of activeItems) {
    ins.run(
      auditId,
      item.id,
      item.register_type,
      item.item_no,
      item.item_name,
      item.code,
      item.unit,
      item.current_qty,
      item.current_qty,
      item.location,
      item.location,
      item.condition,
      item.condition,
      item.status,
      item.status,
      item.remarks
    )
  }

  recomputeMonthlyAuditCounts(db, auditId)
}

function recomputeMonthlyAuditCounts(db: Db, auditId: number): void {
  const stats = db
    .prepare(
      `SELECT COUNT(*) AS total_items,
              COALESCE(SUM(CASE WHEN checked = 1 THEN 1 ELSE 0 END), 0) AS checked_items,
              COALESCE(SUM(CASE
                WHEN checked = 1 AND (
                  ABS(counted_qty - expected_qty) > 1e-6
                  OR COALESCE(verified_location, '') <> COALESCE(previous_location, '')
                  OR COALESCE(verified_condition, '') <> COALESCE(previous_condition, '')
                  OR verified_status <> previous_status
                ) THEN 1 ELSE 0 END), 0) AS discrepancy_items
       FROM inventory_monthly_audit_lines
       WHERE audit_id = ?`
    )
    .get(auditId) as { total_items: number; checked_items: number; discrepancy_items: number }

  db.prepare(
    `UPDATE inventory_monthly_audits
     SET total_items = ?, checked_items = ?, discrepancy_items = ?, updated_at = datetime('now')
     WHERE id = ?`
  ).run(stats.total_items, stats.checked_items, stats.discrepancy_items, auditId)
}

export function listMonthlyAudits(db: Db): InventoryMonthlyAuditRecord[] {
  return db
    .prepare(`${AUDIT_SELECT} ORDER BY a.period_ym DESC`)
    .all() as unknown as InventoryMonthlyAuditRecord[]
}

export function getMonthlyAudit(db: Db, auditId: number): InventoryMonthlyAuditDetail {
  const auditRow = db
    .prepare(`${AUDIT_SELECT} WHERE a.id = ?`)
    .get(auditId) as unknown as InventoryMonthlyAuditRecord | undefined
  if (!auditRow) throw new AppError('NOT_FOUND', 'Monthly inventory check not found')

  if (auditRow.status === 'IN_PROGRESS') {
    transaction(db, () => syncActiveItemsIntoAudit(db, auditId))
  }

  const refreshed = db
    .prepare(`${AUDIT_SELECT} WHERE a.id = ?`)
    .get(auditId) as unknown as InventoryMonthlyAuditRecord

  const lines = db
    .prepare(
      `SELECT l.*, u.username AS checked_by_username
       FROM inventory_monthly_audit_lines l
       LEFT JOIN users u ON u.id = l.checked_by
       WHERE l.audit_id = ?
       ORDER BY
         CASE l.register_type WHEN 'EQUIPMENT' THEN 1 WHEN 'STATIONERY' THEN 2 ELSE 3 END,
         CASE WHEN l.item_no GLOB '[0-9]*' THEN CAST(l.item_no AS INTEGER) ELSE 999999 END,
         l.item_no,
         l.id`
    )
    .all(auditId) as unknown as InventoryMonthlyAuditLineRecord[]

  return { audit: refreshed, lines }
}

export function startOrGetMonthlyAudit(
  db: Db,
  actor: SessionUser,
  input: z.input<typeof inventoryMonthlyAuditStartSchema> = {}
): InventoryMonthlyAuditDetail {
  const d = inventoryMonthlyAuditStartSchema.parse(input)
  const periodYm = d.periodYm ?? new Date().toISOString().slice(0, 7)

  const existing = db
    .prepare('SELECT id FROM inventory_monthly_audits WHERE period_ym = ?')
    .get(periodYm) as { id: number } | undefined

  if (existing) {
    return getMonthlyAudit(db, existing.id)
  }

  const auditId = transaction(db, () => {
    const label = formatPeriodLabel(periodYm)
    const res = db
      .prepare(
        `INSERT INTO inventory_monthly_audits (period_ym, period_label, status, started_by, notes)
         VALUES (?, ?, 'IN_PROGRESS', ?, ?)`
      )
      .run(periodYm, label, actor.id, d.notes ?? null)
    const id = Number(res.lastInsertRowid)
    syncActiveItemsIntoAudit(db, id)

    audit(db, {
      userId: actor.id,
      username: actor.username,
      action: 'INVENTORY_MONTHLY_AUDIT_STARTED',
      entityType: 'inventory_monthly_audit',
      entityId: id,
      newValue: { periodYm, periodLabel: label }
    })
    return id
  })

  return getMonthlyAudit(db, auditId)
}

export function checkMonthlyAuditItem(
  db: Db,
  actor: SessionUser,
  input: z.input<typeof inventoryMonthlyAuditCheckItemSchema>
): InventoryMonthlyAuditDetail {
  const d = inventoryMonthlyAuditCheckItemSchema.parse(input)

  transaction(db, () => {
    const auditRow = db
      .prepare('SELECT * FROM inventory_monthly_audits WHERE id = ?')
      .get(d.auditId) as unknown as InventoryMonthlyAuditRecord | undefined
    if (!auditRow) throw new AppError('NOT_FOUND', 'Monthly inventory check not found')
    if (auditRow.status === 'COMPLETED') {
      throw new AppError('CONFLICT', 'This monthly inventory check is completed and locked. Reopen it to edit.')
    }

    const line = db
      .prepare('SELECT * FROM inventory_monthly_audit_lines WHERE audit_id = ? AND inventory_item_id = ?')
      .get(d.auditId, d.inventoryItemId) as unknown as InventoryMonthlyAuditLineRecord | undefined
    if (!line) throw new AppError('NOT_FOUND', 'Item is not in this monthly inventory checklist')

    const liveItem = db
      .prepare('SELECT * FROM inventory_items WHERE id = ?')
      .get(d.inventoryItemId) as unknown as InventoryItemRecord | undefined
    if (!liveItem) throw new AppError('NOT_FOUND', 'Inventory item no longer exists')

    const nextLoc = d.verifiedLocation !== undefined && d.verifiedLocation !== null ? d.verifiedLocation : liveItem.location
    const nextCond = d.verifiedCondition !== undefined && d.verifiedCondition !== null ? d.verifiedCondition : liveItem.condition
    const nextStatus = inferAutomaticStatus(
      liveItem.register_type,
      d.countedQty,
      liveItem.reorder_level,
      nextCond,
      liveItem.next_calibration_date,
      d.verifiedStatus
    )
    const nowIso = new Date().toISOString()

    db.prepare(
      `UPDATE inventory_monthly_audit_lines
       SET counted_qty = ?,
           verified_location = ?,
           verified_condition = ?,
           verified_status = ?,
           remarks = ?,
           checked = 1,
           checked_by = ?,
           checked_at = ?
       WHERE id = ?`
    ).run(d.countedQty, nextLoc, nextCond, nextStatus, d.remarks ?? null, actor.id, nowIso, line.id)

    db.prepare(
      `UPDATE inventory_items
       SET previous_qty = ?,
           current_qty = ?,
           location = ?,
           condition = ?,
           status = ?,
           remarks = COALESCE(?, remarks),
           last_counted_at = ?,
           last_counted_by = ?,
           updated_at = datetime('now')
       WHERE id = ?`
    ).run(
      liveItem.current_qty,
      d.countedQty,
      nextLoc,
      nextCond,
      nextStatus,
      d.remarks,
      nowIso,
      actor.id,
      liveItem.id
    )

    const delta = d.countedQty - liveItem.current_qty
    db.prepare(
      `INSERT INTO inventory_stock_movements (
        inventory_item_id, movement_type, delta_qty, previous_qty, new_qty,
        reference_no, location_to, reason, performed_by
      ) VALUES (?,?,?,?,?,?,?,?,?)`
    ).run(
      liveItem.id,
      'AUDIT_ADJUSTMENT',
      delta,
      liveItem.current_qty,
      d.countedQty,
      `MONTHLY-${auditRow.period_ym}`,
      nextLoc,
      d.remarks ? `Monthly check (${auditRow.period_label}): ${d.remarks}` : `Monthly check (${auditRow.period_label})`,
      actor.id
    )

    recomputeMonthlyAuditCounts(db, d.auditId)

    audit(db, {
      userId: actor.id,
      username: actor.username,
      action: 'INVENTORY_MONTHLY_ITEM_CHECKED',
      entityType: 'inventory_monthly_audit_line',
      entityId: line.id,
      previousValue: {
        qty: liveItem.current_qty,
        location: liveItem.location,
        condition: liveItem.condition,
        status: liveItem.status
      },
      newValue: {
        periodYm: auditRow.period_ym,
        countedQty: d.countedQty,
        location: nextLoc,
        condition: nextCond,
        status: nextStatus
      }
    })
  })

  return getMonthlyAudit(db, d.auditId)
}

export function bulkCheckMonthlyAuditItems(
  db: Db,
  actor: SessionUser,
  input: z.input<typeof inventoryMonthlyAuditBulkCheckSchema>
): InventoryMonthlyAuditDetail {
  const d = inventoryMonthlyAuditBulkCheckSchema.parse(input)

  transaction(db, () => {
    const auditRow = db
      .prepare('SELECT * FROM inventory_monthly_audits WHERE id = ?')
      .get(d.auditId) as unknown as InventoryMonthlyAuditRecord | undefined
    if (!auditRow) throw new AppError('NOT_FOUND', 'Monthly inventory check not found')
    if (auditRow.status === 'COMPLETED') {
      throw new AppError('CONFLICT', 'This monthly inventory check is completed and locked. Reopen it to edit.')
    }

    const nowIso = new Date().toISOString()
    let checkedCount = 0

    for (const itemId of d.inventoryItemIds) {
      const line = db
        .prepare('SELECT * FROM inventory_monthly_audit_lines WHERE audit_id = ? AND inventory_item_id = ?')
        .get(d.auditId, itemId) as unknown as InventoryMonthlyAuditLineRecord | undefined
      if (!line || line.checked === 1) continue

      const liveItem = db
        .prepare('SELECT * FROM inventory_items WHERE id = ?')
        .get(itemId) as unknown as InventoryItemRecord | undefined
      if (!liveItem) continue

      const nextStatus = inferAutomaticStatus(
        liveItem.register_type,
        liveItem.current_qty,
        liveItem.reorder_level,
        liveItem.condition,
        liveItem.next_calibration_date,
        liveItem.status
      )

      db.prepare(
        `UPDATE inventory_monthly_audit_lines
         SET counted_qty = ?,
             verified_location = ?,
             verified_condition = ?,
             verified_status = ?,
             remarks = COALESCE(?, remarks),
             checked = 1,
             checked_by = ?,
             checked_at = ?
         WHERE id = ?`
      ).run(
        liveItem.current_qty,
        liveItem.location,
        liveItem.condition,
        nextStatus,
        d.remarks ?? null,
        actor.id,
        nowIso,
        line.id
      )

      db.prepare(
        `UPDATE inventory_items
         SET status = ?, last_counted_at = ?, last_counted_by = ?, updated_at = datetime('now')
         WHERE id = ?`
      ).run(nextStatus, nowIso, actor.id, liveItem.id)

      db.prepare(
        `INSERT INTO inventory_stock_movements (
          inventory_item_id, movement_type, delta_qty, previous_qty, new_qty,
          reference_no, location_to, reason, performed_by
        ) VALUES (?,?,?,?,?,?,?,?,?)`
      ).run(
        liveItem.id,
        'AUDIT_ADJUSTMENT',
        0,
        liveItem.current_qty,
        liveItem.current_qty,
        `MONTHLY-${auditRow.period_ym}`,
        liveItem.location,
        d.remarks
          ? `Monthly check verified (${auditRow.period_label}): ${d.remarks}`
          : `Monthly check verified (${auditRow.period_label}) — no change`,
        actor.id
      )

      checkedCount += 1
    }

    recomputeMonthlyAuditCounts(db, d.auditId)

    audit(db, {
      userId: actor.id,
      username: actor.username,
      action: 'INVENTORY_MONTHLY_BULK_CHECKED',
      entityType: 'inventory_monthly_audit',
      entityId: d.auditId,
      newValue: { periodYm: auditRow.period_ym, itemsVerified: checkedCount }
    })
  })

  return getMonthlyAudit(db, d.auditId)
}

export function completeMonthlyAudit(
  db: Db,
  actor: SessionUser,
  input: z.input<typeof inventoryMonthlyAuditCompleteSchema>
): InventoryMonthlyAuditDetail {
  const d = inventoryMonthlyAuditCompleteSchema.parse(input)

  transaction(db, () => {
    const auditRow = db
      .prepare('SELECT * FROM inventory_monthly_audits WHERE id = ?')
      .get(d.auditId) as unknown as InventoryMonthlyAuditRecord | undefined
    if (!auditRow) throw new AppError('NOT_FOUND', 'Monthly inventory check not found')
    if (auditRow.status === 'COMPLETED') {
      throw new AppError('CONFLICT', 'Monthly inventory check is already completed')
    }

    syncActiveItemsIntoAudit(db, d.auditId)
    const remaining = (
      db
        .prepare('SELECT COUNT(*) AS n FROM inventory_monthly_audit_lines WHERE audit_id = ? AND checked = 0')
        .get(d.auditId) as { n: number }
    ).n
    if (remaining > 0) {
      throw new AppError(
        'VALIDATION',
        `Cannot complete monthly inventory check: ${remaining} item(s) still unchecked. All active inventory items must be checked and updated first.`
      )
    }

    const todayIso = new Date().toISOString().slice(0, 10)
    db.prepare(
      `UPDATE inventory_monthly_audits
       SET status = 'COMPLETED',
           completed_by = ?,
           completed_at = datetime('now'),
           notes = COALESCE(?, notes),
           updated_at = datetime('now')
       WHERE id = ?`
    ).run(actor.id, d.notes ?? null, d.auditId)

    db.prepare(
      `UPDATE inventory_items
       SET revision_date = ?, updated_at = datetime('now')
       WHERE archived = 0`
    ).run(todayIso)

    audit(db, {
      userId: actor.id,
      username: actor.username,
      action: 'INVENTORY_MONTHLY_AUDIT_COMPLETED',
      entityType: 'inventory_monthly_audit',
      entityId: d.auditId,
      newValue: { periodYm: auditRow.period_ym, revisionDate: todayIso }
    })
  })

  return getMonthlyAudit(db, d.auditId)
}

export function reopenMonthlyAudit(
  db: Db,
  actor: SessionUser,
  input: z.input<typeof inventoryMonthlyAuditReopenSchema>
): InventoryMonthlyAuditDetail {
  const d = inventoryMonthlyAuditReopenSchema.parse(input)

  transaction(db, () => {
    const auditRow = db
      .prepare('SELECT * FROM inventory_monthly_audits WHERE id = ?')
      .get(d.auditId) as unknown as InventoryMonthlyAuditRecord | undefined
    if (!auditRow) throw new AppError('NOT_FOUND', 'Monthly inventory check not found')
    if (auditRow.status !== 'COMPLETED') {
      throw new AppError('CONFLICT', 'Monthly inventory check is already open')
    }

    db.prepare(
      `UPDATE inventory_monthly_audits
       SET status = 'IN_PROGRESS',
           completed_by = NULL,
           completed_at = NULL,
           updated_at = datetime('now')
       WHERE id = ?`
    ).run(d.auditId)

    syncActiveItemsIntoAudit(db, d.auditId)

    audit(db, {
      userId: actor.id,
      username: actor.username,
      action: 'INVENTORY_MONTHLY_AUDIT_REOPENED',
      entityType: 'inventory_monthly_audit',
      entityId: d.auditId,
      reason: d.reason
    })
  })

  return getMonthlyAudit(db, d.auditId)
}
