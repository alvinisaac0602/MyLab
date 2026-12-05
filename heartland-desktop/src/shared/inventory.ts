export const INVENTORY_REGISTER_TYPES = ['EQUIPMENT', 'STATIONERY', 'OFFICE_EQUIPMENT'] as const
export type InventoryRegisterType = (typeof INVENTORY_REGISTER_TYPES)[number]

export const INVENTORY_REGISTER_LABELS: Record<InventoryRegisterType, string> = {
  EQUIPMENT: 'Laboratory & Field Equipment',
  STATIONERY: 'Stationery & Forms',
  OFFICE_EQUIPMENT: 'Office Equipment'
}

export const INVENTORY_ITEM_STATUSES = [
  'AVAILABLE',
  'IN_USE',
  'LOW_STOCK',
  'OUT_OF_STOCK',
  'MAINTENANCE_DUE',
  'CALIBRATION_DUE',
  'DAMAGED',
  'DISPOSED'
] as const
export type InventoryItemStatus = (typeof INVENTORY_ITEM_STATUSES)[number]

export const INVENTORY_STATUS_LABELS: Record<InventoryItemStatus, string> = {
  AVAILABLE: 'Available',
  IN_USE: 'In Use',
  LOW_STOCK: 'Low Stock',
  OUT_OF_STOCK: 'Out of Stock',
  MAINTENANCE_DUE: 'Maintenance Due',
  CALIBRATION_DUE: 'Calibration Due',
  DAMAGED: 'Damaged',
  DISPOSED: 'Disposed'
}

export const INVENTORY_MOVEMENT_TYPES = [
  'RECEIPT',
  'ISSUE',
  'RETURN',
  'AUDIT_ADJUSTMENT',
  'TRANSFER',
  'DAMAGED_WRITE_OFF'
] as const
export type InventoryMovementType = (typeof INVENTORY_MOVEMENT_TYPES)[number]

export const INVENTORY_MOVEMENT_LABELS: Record<InventoryMovementType, string> = {
  RECEIPT: 'Stock Receipt',
  ISSUE: 'Stock Issue',
  RETURN: 'Return to Store',
  AUDIT_ADJUSTMENT: 'Audit Count Adjustment',
  TRANSFER: 'Location Transfer',
  DAMAGED_WRITE_OFF: 'Damaged / Write-Off'
}

export const INVENTORY_DOC_META = {
  docNo: 'HEL/EI/31',
  issueNo: '1',
  effectiveDate: '2023-07-30',
  revisionDate: '2025-07-30',
  periodLabel: 'APRIL 2025'
} as const

export interface InventoryItemRecord {
  id: number
  register_type: InventoryRegisterType
  item_no: string
  item_name: string
  code: string | null
  model: string | null
  serial_no: string | null
  capacity_range: string | null
  supplier: string | null
  manufacturer: string | null
  unit: string
  previous_qty: number
  current_qty: number
  reorder_level: number
  calibration_date: string | null
  next_calibration_date: string | null
  location: string | null
  condition: string | null
  status: InventoryItemStatus
  remarks: string | null
  linked_equipment_id: number | null
  linked_equipment_code: string | null
  linked_equipment_status: string | null
  doc_no: string
  issue_no: string
  effective_date: string | null
  revision_date: string | null
  last_counted_at: string | null
  last_counted_by_username: string | null
  archived: number
  created_by: number | null
  created_by_username: string | null
  created_at: string
  updated_at: string
}

export interface InventoryStockMovementRecord {
  id: number
  inventory_item_id: number
  movement_type: InventoryMovementType
  delta_qty: number
  previous_qty: number
  new_qty: number
  reference_no: string | null
  location_to: string | null
  reason: string
  performed_by: number
  performed_by_username: string
  performed_at: string
}

export interface InventoryRegisterBreakdown {
  register_type: InventoryRegisterType
  label: string
  total_items: number
  total_current_qty: number
  low_or_out_of_stock: number
  calibration_overdue: number
  calibration_due_soon: number
  linked_to_qms: number
}

export const INVENTORY_MONTHLY_AUDIT_STATUSES = ['IN_PROGRESS', 'COMPLETED'] as const
export type InventoryMonthlyAuditStatus = (typeof INVENTORY_MONTHLY_AUDIT_STATUSES)[number]

export interface InventoryMonthlyAuditRecord {
  id: number
  period_ym: string
  period_label: string
  status: InventoryMonthlyAuditStatus
  started_by: number
  started_by_username: string
  started_at: string
  completed_by: number | null
  completed_by_username: string | null
  completed_at: string | null
  notes: string | null
  total_items: number
  checked_items: number
  discrepancy_items: number
  updated_at: string
}

export interface InventoryMonthlyAuditLineRecord {
  id: number
  audit_id: number
  inventory_item_id: number
  register_type: InventoryRegisterType
  item_no: string
  item_name: string
  code: string | null
  unit: string
  expected_qty: number
  counted_qty: number
  previous_location: string | null
  verified_location: string | null
  previous_condition: string | null
  verified_condition: string | null
  previous_status: InventoryItemStatus
  verified_status: InventoryItemStatus
  remarks: string | null
  checked: number
  checked_by: number | null
  checked_by_username: string | null
  checked_at: string | null
}

export interface InventoryMonthlyAuditDetail {
  audit: InventoryMonthlyAuditRecord
  lines: InventoryMonthlyAuditLineRecord[]
}

export interface InventoryMonthlyCheckOverview {
  currentPeriodYm: string
  currentPeriodLabel: string
  status: 'NOT_STARTED' | InventoryMonthlyAuditStatus
  auditId: number | null
  totalItems: number
  checkedItems: number
  remainingItems: number
  discrepancyItems: number
  startedAt: string | null
  completedAt: string | null
  completedByUsername: string | null
  lastCompletedPeriodYm: string | null
  lastCompletedPeriodLabel: string | null
  lastCompletedAt: string | null
}

export interface InventorySummary {
  totalActiveItems: number
  totalArchivedItems: number
  totalUnitsOnHand: number
  lowOrOutOfStockCount: number
  calibrationOverdueCount: number
  calibrationDueSoonCount: number
  missingCalibrationCount: number
  damagedOrMaintenanceCount: number
  linkedToQmsCount: number
  locations: string[]
  byRegister: InventoryRegisterBreakdown[]
  monthlyCheck: InventoryMonthlyCheckOverview
}
