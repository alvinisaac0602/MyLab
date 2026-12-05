import { useMemo, useState } from 'react'
import { useLaboratory } from '../labProfile'
import {
  AlertTriangle,
  Archive,
  ArrowLeftRight,
  CalendarCheck2,
  CheckCircle2,
  ClipboardCheck,
  Download,
  FileSpreadsheet,
  History,
  Link2,
  Package,
  Pencil,
  Plus,
  RotateCcw,
  Table2,
  List,
  Wrench
} from 'lucide-react'
import {
  INVENTORY_DOC_META,
  INVENTORY_ITEM_STATUSES,
  INVENTORY_MOVEMENT_LABELS,
  INVENTORY_MOVEMENT_TYPES,
  INVENTORY_REGISTER_LABELS,
  INVENTORY_REGISTER_TYPES,
  INVENTORY_STATUS_LABELS,
  type InventoryItemRecord,
  type InventoryItemStatus,
  type InventoryMovementType,
  type InventoryRegisterType,
  type InventoryStockMovementRecord,
  type InventorySummary
} from '@shared/inventory'
import { call } from '../api'
import { useAuth } from '../auth'
import { DataTable, type Column } from '../components/DataTable'
import { MonthlyInventoryAuditPanel } from '../components/MonthlyInventoryAuditPanel'
import {
  Alert,
  ConfirmDialog,
  Field,
  Modal,
  PageHeader,
  Spinner,
  StatusBadge,
  fmtDate,
  useToast
} from '../components/ui'
import { useAsync } from '../hooks'

const STATUS_TONE: Record<InventoryItemStatus, 'green' | 'red' | 'amber' | 'blue' | 'slate'> = {
  AVAILABLE: 'green',
  IN_USE: 'blue',
  LOW_STOCK: 'amber',
  OUT_OF_STOCK: 'red',
  MAINTENANCE_DUE: 'amber',
  CALIBRATION_DUE: 'red',
  DAMAGED: 'red',
  DISPOSED: 'slate'
}

type RegisterTab = 'ALL' | InventoryRegisterType

interface ItemFormState {
  id?: number
  registerType: InventoryRegisterType
  itemNo: string
  itemName: string
  code: string
  model: string
  serialNo: string
  capacityRange: string
  supplier: string
  manufacturer: string
  unit: string
  previousQty: string
  currentQty: string
  reorderLevel: string
  calibrationDate: string
  nextCalibrationDate: string
  location: string
  condition: string
  status: InventoryItemStatus
  remarks: string
}

const EMPTY_FORM: ItemFormState = {
  registerType: 'EQUIPMENT',
  itemNo: '',
  itemName: '',
  code: '',
  model: '',
  serialNo: '',
  capacityRange: '',
  supplier: '',
  manufacturer: '',
  unit: 'PC',
  previousQty: '0',
  currentQty: '1',
  reorderLevel: '0',
  calibrationDate: '',
  nextCalibrationDate: '',
  location: 'LAB - ',
  condition: 'Okay',
  status: 'AVAILABLE',
  remarks: ''
}

function itemToForm(item: InventoryItemRecord): ItemFormState {
  return {
    id: item.id,
    registerType: item.register_type,
    itemNo: item.item_no,
    itemName: item.item_name,
    code: item.code ?? '',
    model: item.model ?? '',
    serialNo: item.serial_no ?? '',
    capacityRange: item.capacity_range ?? '',
    supplier: item.supplier ?? '',
    manufacturer: item.manufacturer ?? '',
    unit: item.unit,
    previousQty: String(item.previous_qty),
    currentQty: String(item.current_qty),
    reorderLevel: String(item.reorder_level),
    calibrationDate: item.calibration_date ?? '',
    nextCalibrationDate: item.next_calibration_date ?? '',
    location: item.location ?? '',
    condition: item.condition ?? '',
    status: item.status,
    remarks: item.remarks ?? ''
  }
}

export function InventoryPage() {
  const { can } = useAuth()
  const toast = useToast()
  const canManage = can('inventory.manage')

  const [tab, setTab] = useState<RegisterTab>('EQUIPMENT')
  const [viewMode, setViewMode] = useState<'excel' | 'table' | 'monthly'>('excel')
  const [statusFilter, setStatusFilter] = useState<'' | InventoryItemStatus>('')
  const [locationFilter, setLocationFilter] = useState('')
  const [attentionOnly, setAttentionOnly] = useState(false)
  const [includeArchived, setIncludeArchived] = useState(false)
  const [search, setSearch] = useState('')
  const [exportBusy, setExportBusy] = useState<'xlsx' | 'pdf' | 'csv' | null>(null)

  const [editForm, setEditForm] = useState<ItemFormState | null>(null)
  const [adjustItem, setAdjustItem] = useState<InventoryItemRecord | null>(null)
  const [detailId, setDetailId] = useState<number | null>(null)
  const [archiveTarget, setArchiveTarget] = useState<InventoryItemRecord | null>(null)

  const filterKey = `${tab}|${statusFilter}|${locationFilter}|${attentionOnly}|${includeArchived}|${search}`

  const summaryReq = useAsync(() => call<InventorySummary>('inventory:summary'), [])
  const itemsReq = useAsync(
    () =>
      call<InventoryItemRecord[]>('inventory:list', {
        registerType: tab === 'ALL' ? undefined : tab,
        status: statusFilter || undefined,
        location: locationFilter || undefined,
        attentionOnly,
        includeArchived,
        search: search.trim() || undefined
      }),
    [filterKey]
  )

  const refreshAll = () => {
    summaryReq.reload()
    itemsReq.reload()
  }

  const todayIso = useMemo(() => new Date().toISOString().slice(0, 10), [])

  const handleExport = async (kind: 'xlsx' | 'pdf' | 'csv') => {
    setExportBusy(kind)
    try {
      const channel =
        kind === 'xlsx'
          ? 'inventory:exportXlsx'
          : kind === 'pdf'
            ? 'inventory:exportPdf'
            : 'inventory:exportCsv'
      const res = await call<{ saved: boolean; path?: string; rowCount?: number }>(channel, {
        registerType: tab === 'ALL' ? undefined : tab,
        location: locationFilter || undefined,
        includeArchived,
        search: search.trim() || undefined
      })
      if (res.saved) {
        toast('success', `Exported ${res.rowCount ?? 0} inventory record(s) to ${res.path}`)
      }
    } catch (e) {
      toast('error', (e as Error).message)
    } finally {
      setExportBusy(null)
    }
  }

  const handleSyncQms = async (item: InventoryItemRecord) => {
    try {
      const updated = await call<InventoryItemRecord>('inventory:syncQmsEquipment', { id: item.id })
      toast('success', `Linked "${updated.item_name}" to QMS Equipment ${updated.linked_equipment_code ?? ''}`)
      refreshAll()
    } catch (e) {
      toast('error', (e as Error).message)
    }
  }

  const columns: Column<InventoryItemRecord>[] = [
    {
      key: 'item_no',
      header: 'No.',
      sortValue: (r) => (Number.isFinite(Number(r.item_no)) ? Number(r.item_no) : 9999),
      render: (r) => (
        <div className="font-mono text-xs font-semibold text-slate-700">
          {r.item_no}
          {r.archived === 1 && <div className="text-[10px] font-normal text-slate-400">ARCHIVED</div>}
        </div>
      ),
      className: 'w-14'
    },
    {
      key: 'item_name',
      header: 'Item & Description',
      sortValue: (r) => r.item_name,
      render: (r) => (
        <div className="max-w-xs">
          <button
            type="button"
            onClick={() => setDetailId(r.id)}
            className="text-left font-medium text-brand-700 hover:underline"
          >
            {r.item_name}
          </button>
          <div className="text-[11px] text-slate-500">
            {INVENTORY_REGISTER_LABELS[r.register_type]}
          </div>
          {r.remarks && <div className="mt-0.5 line-clamp-2 text-xs text-slate-600">{r.remarks}</div>}
        </div>
      )
    },
    {
      key: 'code',
      header: 'Unique ID / Model / S/N',
      sortValue: (r) => r.code ?? r.serial_no ?? '',
      render: (r) => (
        <div className="space-y-0.5 text-xs">
          {r.code ? (
            <span className="inline-block rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] font-medium text-slate-800">
              {r.code}
            </span>
          ) : (
            <span className="text-slate-400">—</span>
          )}
          {(r.model || r.serial_no) && (
            <div className="text-[11px] text-slate-500">
              {[r.model ? `Mod: ${r.model}` : null, r.serial_no ? `S/N: ${r.serial_no}` : null]
                .filter(Boolean)
                .join(' · ')}
            </div>
          )}
        </div>
      )
    },
    {
      key: 'qty',
      header: 'Quantity',
      sortValue: (r) => r.current_qty,
      render: (r) => (
        <div className="text-xs">
          <div className="font-semibold text-slate-900">
            {r.current_qty} <span className="font-normal text-slate-500">{r.unit}</span>
          </div>
          <div className="text-[11px] text-slate-400">
            Prev: {r.previous_qty}
            {r.last_counted_at ? ` · Checked ${r.last_counted_at.slice(0, 10)}` : ''}
          </div>
        </div>
      )
    },
    {
      key: 'location',
      header: 'Location',
      sortValue: (r) => r.location ?? '',
      render: (r) => <span className="text-xs text-slate-700">{r.location || '—'}</span>
    },
    {
      key: 'calibration',
      header: 'Calibration',
      sortValue: (r) => r.next_calibration_date ?? '',
      render: (r) => {
        if (!r.calibration_date && !r.next_calibration_date) {
          return <span className="text-xs text-slate-400">N/A</span>
        }
        const overdue = Boolean(r.next_calibration_date && r.next_calibration_date < todayIso)
        return (
          <div className="text-xs">
            <div className="text-slate-600">Cal: {r.calibration_date ?? '—'}</div>
            <div className={overdue ? 'font-semibold text-red-700' : 'text-slate-700'}>
              Due: {r.next_calibration_date ?? '—'}
            </div>
          </div>
        )
      }
    },
    {
      key: 'status',
      header: 'Condition & Status',
      sortValue: (r) => r.status,
      render: (r) => (
        <div className="space-y-1">
          <StatusBadge tone={STATUS_TONE[r.status]}>{INVENTORY_STATUS_LABELS[r.status]}</StatusBadge>
          {r.condition && <div className="max-w-[180px] text-[11px] text-slate-600">{r.condition}</div>}
        </div>
      )
    },
    {
      key: 'qms',
      header: 'QMS Link',
      sortValue: (r) => r.linked_equipment_code ?? '',
      render: (r) =>
        r.linked_equipment_id ? (
          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700">
            <Link2 className="h-3 w-3" /> {r.linked_equipment_code}
          </span>
        ) : r.register_type === 'STATIONERY' ? (
          <span className="text-[11px] text-slate-400">Consumable</span>
        ) : canManage ? (
          <button
            type="button"
            onClick={() => handleSyncQms(r)}
            className="btn-secondary px-2 py-1 text-[11px]"
            title="Link or register into QMS Equipment Register"
          >
            <Link2 className="h-3 w-3" /> Sync QMS
          </button>
        ) : (
          <span className="text-[11px] text-slate-400">Unlinked</span>
        )
    },
    {
      key: 'actions',
      header: 'Actions',
      render: (r) => (
        <div className="flex flex-wrap gap-1">
          <button
            type="button"
            className="btn-secondary px-2 py-1 text-xs"
            onClick={() => setDetailId(r.id)}
            title="View details and stock movement history"
          >
            <History className="h-3.5 w-3.5" />
          </button>
          {canManage && r.archived === 0 && (
            <button
              type="button"
              className="btn-secondary px-2 py-1 text-xs"
              onClick={() => setAdjustItem(r)}
              title="Issue, receive, transfer or audit count stock"
            >
              <ArrowLeftRight className="h-3.5 w-3.5" />
            </button>
          )}
          {canManage && (
            <button
              type="button"
              className="btn-secondary px-2 py-1 text-xs"
              onClick={() => setEditForm(itemToForm(r))}
              title="Edit inventory item"
            >
              <Pencil className="h-3.5 w-3.5" />
            </button>
          )}
          {canManage && (
            <button
              type="button"
              className="btn-secondary px-2 py-1 text-xs"
              onClick={() => setArchiveTarget(r)}
              title={r.archived === 1 ? 'Restore item' : 'Archive item'}
            >
              {r.archived === 1 ? <RotateCcw className="h-3.5 w-3.5" /> : <Archive className="h-3.5 w-3.5" />}
            </button>
          )}
        </div>
      )
    }
  ]

  const sum = summaryReq.data
  const countByReg = useMemo(() => {
    const m = new Map<InventoryRegisterType, number>()
    for (const b of sum?.byRegister ?? []) m.set(b.register_type, b.total_items)
    return m
  }, [sum])

  return (
    <div className="space-y-4">
      <PageHeader
        title="Laboratory & Store Inventory"
        subtitle={`Controlled Inventory Register (${INVENTORY_DOC_META.docNo} · Issue ${INVENTORY_DOC_META.issueNo} · Rev ${INVENTORY_DOC_META.revisionDate})`}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              className="btn-sm inline-flex items-center gap-1.5 rounded-lg border border-emerald-700 bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white shadow-sm hover:bg-emerald-700 disabled:opacity-50"
              disabled={exportBusy !== null}
              onClick={() => handleExport('xlsx')}
            >
              <FileSpreadsheet className="h-4 w-4" />
              {exportBusy === 'xlsx' ? 'Exporting Excel…' : 'Export Excel (.xlsx)'}
            </button>
            <button
              type="button"
              className="btn-secondary btn-sm"
              disabled={exportBusy !== null}
              onClick={() => handleExport('csv')}
            >
              <FileSpreadsheet className="h-4 w-4" />
              {exportBusy === 'csv' ? 'Exporting CSV…' : 'Export CSV'}
            </button>
            <button
              type="button"
              className="btn-secondary btn-sm"
              disabled={exportBusy !== null}
              onClick={() => handleExport('pdf')}
            >
              <Download className="h-4 w-4" />
              {exportBusy === 'pdf' ? 'Generating PDF…' : 'Export HEL/EI/31 PDF'}
            </button>
            {canManage && (
              <button
                type="button"
                className="btn-primary btn-sm"
                onClick={() =>
                  setEditForm({
                    ...EMPTY_FORM,
                    registerType: tab === 'ALL' ? 'EQUIPMENT' : tab
                  })
                }
              >
                <Plus className="h-4 w-4" /> Add Item
              </button>
            )}
          </div>
        }
      />

      {sum && (
        <div
          className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border px-4 py-2.5 text-xs ${
            sum.monthlyCheck.status === 'COMPLETED'
              ? 'border-emerald-200 bg-emerald-50/70 text-emerald-900'
              : sum.monthlyCheck.status === 'IN_PROGRESS'
                ? 'border-brand-200 bg-brand-50/70 text-brand-950'
                : 'border-amber-200 bg-amber-50/80 text-amber-950'
          }`}
        >
          <div className="flex items-center gap-2.5">
            <CalendarCheck2
              className={`h-4 w-4 shrink-0 ${
                sum.monthlyCheck.status === 'COMPLETED'
                  ? 'text-emerald-700'
                  : sum.monthlyCheck.status === 'IN_PROGRESS'
                    ? 'text-brand-700'
                    : 'text-amber-700'
              }`}
            />
            <div>
              {sum.monthlyCheck.status === 'COMPLETED' ? (
                <span>
                  <strong>{sum.monthlyCheck.currentPeriodLabel}</strong> monthly inventory check completed ({sum.monthlyCheck.checkedItems}/{sum.monthlyCheck.totalItems} items checked
                  {sum.monthlyCheck.completedByUsername ? ` · signed off by ${sum.monthlyCheck.completedByUsername}` : ''}).
                </span>
              ) : sum.monthlyCheck.status === 'IN_PROGRESS' ? (
                <span>
                  <strong>{sum.monthlyCheck.currentPeriodLabel} Monthly Check in progress:</strong>{' '}
                  <strong>{sum.monthlyCheck.checkedItems}</strong> of <strong>{sum.monthlyCheck.totalItems}</strong> items checked ({sum.monthlyCheck.remainingItems} remaining).
                </span>
              ) : (
                <span>
                  <strong>Monthly Check Due ({sum.monthlyCheck.currentPeriodLabel}):</strong> All {sum.monthlyCheck.totalItems} active inventory items must be checked and updated for this month.
                  {sum.monthlyCheck.lastCompletedPeriodLabel && (
                    <span className="ml-1 text-slate-600">
                      Last completed: {sum.monthlyCheck.lastCompletedPeriodLabel}.
                    </span>
                  )}
                </span>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={() => setViewMode('monthly')}
            className={`btn-sm ${
              sum.monthlyCheck.status === 'COMPLETED' ? 'btn-secondary' : 'btn-primary'
            }`}
          >
            <ClipboardCheck className="h-3.5 w-3.5" />
            {sum.monthlyCheck.status === 'COMPLETED'
              ? 'View Monthly Log'
              : sum.monthlyCheck.status === 'IN_PROGRESS'
                ? `Continue Monthly Check (${sum.monthlyCheck.remainingItems} left)`
                : 'Start Monthly Check'}
          </button>
        </div>
      )}

      {sum && (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-6">
          <div className="card p-3.5">
            <div className="flex items-center justify-between text-xs text-slate-500">
              <span>Active Items</span>
              <Package className="h-4 w-4 text-brand-600" />
            </div>
            <div className="mt-1 text-2xl font-bold text-slate-900">{sum.totalActiveItems}</div>
            <div className="text-[11px] text-slate-500">{sum.totalArchivedItems} archived</div>
          </div>

          <div className="card p-3.5">
            <div className="flex items-center justify-between text-xs text-slate-500">
              <span>Total Units On Hand</span>
              <ClipboardCheck className="h-4 w-4 text-slate-500" />
            </div>
            <div className="mt-1 text-2xl font-bold text-slate-900">{sum.totalUnitsOnHand}</div>
            <div className="text-[11px] text-slate-500">Across 3 registers</div>
          </div>

          <button
            type="button"
            onClick={() => {
              setAttentionOnly(true)
              setStatusFilter('')
            }}
            className="card p-3.5 text-left transition-colors hover:border-amber-400"
          >
            <div className="flex items-center justify-between text-xs text-slate-500">
              <span>Low / Out of Stock</span>
              <AlertTriangle className="h-4 w-4 text-amber-600" />
            </div>
            <div className="mt-1 text-2xl font-bold text-amber-700">{sum.lowOrOutOfStockCount}</div>
            <div className="text-[11px] text-slate-500">Click to filter attention</div>
          </button>

          <button
            type="button"
            onClick={() => {
              setTab('EQUIPMENT')
              setAttentionOnly(true)
              setStatusFilter('')
            }}
            className="card p-3.5 text-left transition-colors hover:border-red-400"
          >
            <div className="flex items-center justify-between text-xs text-slate-500">
              <span>Calibration Overdue</span>
              <AlertTriangle className="h-4 w-4 text-red-600" />
            </div>
            <div className="mt-1 text-2xl font-bold text-red-700">{sum.calibrationOverdueCount}</div>
            <div className="text-[11px] text-slate-500">{sum.calibrationDueSoonCount} due within 30d</div>
          </button>

          <button
            type="button"
            onClick={() => {
              setStatusFilter('DAMAGED')
              setAttentionOnly(false)
            }}
            className="card p-3.5 text-left transition-colors hover:border-red-400"
          >
            <div className="flex items-center justify-between text-xs text-slate-500">
              <span>Damaged / Repair</span>
              <Wrench className="h-4 w-4 text-red-600" />
            </div>
            <div className="mt-1 text-2xl font-bold text-slate-900">{sum.damagedOrMaintenanceCount}</div>
            <div className="text-[11px] text-slate-500">Faulty or maintenance due</div>
          </button>

          <div className="card p-3.5">
            <div className="flex items-center justify-between text-xs text-slate-500">
              <span>Linked to QMS</span>
              <CheckCircle2 className="h-4 w-4 text-emerald-600" />
            </div>
            <div className="mt-1 text-2xl font-bold text-emerald-700">{sum.linkedToQmsCount}</div>
            <div className="text-[11px] text-slate-500">Synced to QMS Equipment</div>
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2">
        <div className="flex flex-wrap gap-1">
          {(
            [
              ...INVENTORY_REGISTER_TYPES.map((rt) => ({
                key: rt,
                label: `${INVENTORY_REGISTER_LABELS[rt]} (${countByReg.get(rt) ?? '—'})`
              })),
              { key: 'ALL' as const, label: `All Registers (${sum?.totalActiveItems ?? '—'})` }
            ] as { key: RegisterTab; label: string }[]
          ).map((t) => {
            const active = tab === t.key
            return (
              <button
                key={t.key}
                type="button"
                onClick={() => setTab(t.key)}
                className={`border-b-2 px-3.5 py-1.5 text-sm font-medium transition-colors ${
                  active
                    ? 'border-brand-600 text-brand-700'
                    : 'border-transparent text-slate-600 hover:border-slate-300 hover:text-slate-900'
                }`}
              >
                {t.label}
              </button>
            )
          })}
        </div>

        <div className="inline-flex rounded-lg border border-slate-200 bg-slate-100 p-0.5 text-xs">
          <button
            type="button"
            onClick={() => setViewMode('excel')}
            className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 font-medium transition-colors ${
              viewMode === 'excel' ? 'bg-white text-emerald-700 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Table2 className="h-3.5 w-3.5" /> Excel Sheet
          </button>
          <button
            type="button"
            onClick={() => setViewMode('table')}
            className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 font-medium transition-colors ${
              viewMode === 'table' ? 'bg-white text-brand-700 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <List className="h-3.5 w-3.5" /> Card Table
          </button>
          <button
            type="button"
            onClick={() => setViewMode('monthly')}
            className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 font-medium transition-colors ${
              viewMode === 'monthly' ? 'bg-white text-brand-700 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <ClipboardCheck className="h-3.5 w-3.5" />
            Monthly Check
            {sum && (
              <span
                className={`rounded-full px-1.5 py-0.2 text-[10px] font-bold ${
                  sum.monthlyCheck.status === 'COMPLETED'
                    ? 'bg-emerald-100 text-emerald-800'
                    : 'bg-amber-100 text-amber-800'
                }`}
              >
                {sum.monthlyCheck.status === 'COMPLETED' ? 'Done' : sum.monthlyCheck.remainingItems}
              </span>
            )}
          </button>
        </div>
      </div>

      {itemsReq.error && <Alert>{itemsReq.error}</Alert>}

      {viewMode === 'monthly' ? (
        <MonthlyInventoryAuditPanel canManage={canManage} onInventoryUpdated={refreshAll} />
      ) : viewMode === 'excel' ? (
        <div className="space-y-3">
          <div className="card flex flex-wrap items-center gap-2 p-3">
            <input
              className="input w-56"
              placeholder="Search name, ID, model, room…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            <select
              className="input w-44"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as '' | InventoryItemStatus)}
            >
              <option value="">All statuses</option>
              {INVENTORY_ITEM_STATUSES.map((st) => (
                <option key={st} value={st}>
                  {INVENTORY_STATUS_LABELS[st]}
                </option>
              ))}
            </select>
            <select
              className="input w-48"
              value={locationFilter}
              onChange={(e) => setLocationFilter(e.target.value)}
            >
              <option value="">All locations</option>
              {(sum?.locations ?? []).map((loc) => (
                <option key={loc} value={loc}>
                  {loc}
                </option>
              ))}
            </select>
            <label className="flex cursor-pointer items-center gap-1.5 text-xs text-slate-700">
              <input
                type="checkbox"
                checked={attentionOnly}
                onChange={(e) => setAttentionOnly(e.target.checked)}
              />
              Attention only
            </label>
            <label className="flex cursor-pointer items-center gap-1.5 text-xs text-slate-700">
              <input
                type="checkbox"
                checked={includeArchived}
                onChange={(e) => setIncludeArchived(e.target.checked)}
              />
              Archived
            </label>
            {(statusFilter || locationFilter || attentionOnly || includeArchived || search) && (
              <button
                type="button"
                className="btn-secondary btn-sm"
                onClick={() => {
                  setStatusFilter('')
                  setLocationFilter('')
                  setAttentionOnly(false)
                  setIncludeArchived(false)
                  setSearch('')
                }}
              >
                Reset
              </button>
            )}
            {canManage && (
              <span className="ml-auto text-[11px] text-slate-500">
                Click any white cell to edit inline · Enter/blur saves · Esc cancels
              </span>
            )}
          </div>

          <ExcelInventorySheet
            tab={tab}
            rows={itemsReq.data ?? []}
            canManage={canManage}
            todayIso={todayIso}
            countByReg={countByReg}
            totalActive={sum?.totalActiveItems ?? 0}
            onSelectTab={setTab}
            onViewDetail={(id) => setDetailId(id)}
            onAdjust={(r) => setAdjustItem(r)}
            onSyncQms={handleSyncQms}
            onArchive={(r) => setArchiveTarget(r)}
            onInlineSaved={refreshAll}
            onAddRow={() =>
              setEditForm({
                ...EMPTY_FORM,
                registerType: tab === 'ALL' ? 'EQUIPMENT' : tab
              })
            }
          />
        </div>
      ) : (
        <DataTable
          rows={itemsReq.data ?? []}
          columns={columns}
          rowKey={(r) => r.id}
          pageSize={25}
          emptyTitle="No inventory records found"
          emptyHint="Try clearing one of the active filters or add a new item."
          toolbar={
            <div className="flex flex-wrap items-center gap-2">
              <input
                className="input w-56"
                placeholder="Search name, ID, model, room…"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
              <select
                className="input w-44"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as '' | InventoryItemStatus)}
              >
                <option value="">All statuses</option>
                {INVENTORY_ITEM_STATUSES.map((st) => (
                  <option key={st} value={st}>
                    {INVENTORY_STATUS_LABELS[st]}
                  </option>
                ))}
              </select>
              <select
                className="input w-48"
                value={locationFilter}
                onChange={(e) => setLocationFilter(e.target.value)}
              >
                <option value="">All locations</option>
                {(sum?.locations ?? []).map((loc) => (
                  <option key={loc} value={loc}>
                    {loc}
                  </option>
                ))}
              </select>
              <label className="flex cursor-pointer items-center gap-1.5 text-xs text-slate-700">
                <input
                  type="checkbox"
                  checked={attentionOnly}
                  onChange={(e) => setAttentionOnly(e.target.checked)}
                />
                Attention only
              </label>
              <label className="flex cursor-pointer items-center gap-1.5 text-xs text-slate-700">
                <input
                  type="checkbox"
                  checked={includeArchived}
                  onChange={(e) => setIncludeArchived(e.target.checked)}
                />
                Archived
              </label>
              {(statusFilter || locationFilter || attentionOnly || includeArchived || search) && (
                <button
                  type="button"
                  className="btn-secondary btn-sm"
                  onClick={() => {
                    setStatusFilter('')
                    setLocationFilter('')
                    setAttentionOnly(false)
                    setIncludeArchived(false)
                    setSearch('')
                  }}
                >
                  Reset
                </button>
              )}
            </div>
          }
        />
      )}

      {itemsReq.loading && !itemsReq.data && <Spinner />}

      {editForm && (
        <InventoryItemModal
          initial={editForm}
          onClose={() => setEditForm(null)}
          onSaved={() => {
            setEditForm(null)
            refreshAll()
          }}
        />
      )}

      {adjustItem && (
        <StockAdjustModal
          item={adjustItem}
          onClose={() => setAdjustItem(null)}
          onAdjusted={() => {
            setAdjustItem(null)
            refreshAll()
          }}
        />
      )}

      {detailId !== null && (
        <InventoryDetailModal
          itemId={detailId}
          canManage={canManage}
          onClose={() => setDetailId(null)}
          onAdjust={(item) => {
            setDetailId(null)
            setAdjustItem(item)
          }}
          onEdit={(item) => {
            setDetailId(null)
            setEditForm(itemToForm(item))
          }}
          onSyncQms={handleSyncQms}
        />
      )}

      {archiveTarget && (
        <ConfirmDialog
          title={archiveTarget.archived === 1 ? 'Restore Inventory Item' : 'Archive Inventory Item'}
          message={
            archiveTarget.archived === 1
              ? `Restore "${archiveTarget.item_name}" (${archiveTarget.item_no}) back to active stock?`
              : `Archive "${archiveTarget.item_name}" (${archiveTarget.item_no})? Historical stock movements will remain preserved.`
          }
          confirmLabel={archiveTarget.archived === 1 ? 'Restore' : 'Archive'}
          danger={archiveTarget.archived === 0}
          requireReason
          onCancel={() => setArchiveTarget(null)}
          onConfirm={async (reason) => {
            await call('inventory:archive', {
              id: archiveTarget.id,
              archived: archiveTarget.archived === 0,
              reason
            })
            toast(
              'success',
              archiveTarget.archived === 1 ? 'Inventory item restored' : 'Inventory item archived'
            )
            setArchiveTarget(null)
            refreshAll()
          }}
        />
      )}
    </div>
  )
}

function InventoryItemModal({
  initial,
  onClose,
  onSaved
}: {
  initial: ItemFormState
  onClose: () => void
  onSaved: () => void
}) {
  const toast = useToast()
  const [f, setF] = useState<ItemFormState>(initial)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const isEdit = f.id !== undefined

  const submit = async () => {
    setErr(null)
    const prevQ = Number(f.previousQty)
    const currQ = Number(f.currentQty)
    const reord = Number(f.reorderLevel)
    if (!Number.isFinite(prevQ) || prevQ < 0 || !Number.isFinite(currQ) || currQ < 0 || !Number.isFinite(reord) || reord < 0) {
      setErr('Quantities and reorder level must be non-negative numbers')
      return
    }
    setBusy(true)
    try {
      const payload = {
        registerType: f.registerType,
        itemNo: f.itemNo.trim(),
        itemName: f.itemName.trim(),
        code: f.code.trim() || null,
        model: f.model.trim() || null,
        serialNo: f.serialNo.trim() || null,
        capacityRange: f.capacityRange.trim() || null,
        supplier: f.supplier.trim() || null,
        manufacturer: f.manufacturer.trim() || null,
        unit: f.unit.trim() || 'PC',
        previousQty: prevQ,
        currentQty: currQ,
        reorderLevel: reord,
        calibrationDate: f.calibrationDate.trim() || null,
        nextCalibrationDate: f.nextCalibrationDate.trim() || null,
        location: f.location.trim() || null,
        condition: f.condition.trim() || null,
        status: f.status,
        remarks: f.remarks.trim() || null
      }
      if (isEdit) {
        await call('inventory:update', { ...payload, id: f.id })
        toast('success', `Updated "${payload.itemName}"`)
      } else {
        await call('inventory:create', payload)
        toast('success', `Added "${payload.itemName}" to inventory`)
      }
      onSaved()
    } catch (e) {
      setErr((e as Error).message)
      setBusy(false)
    }
  }

  return (
    <Modal
      title={isEdit ? `Edit Inventory Item — ${f.itemName}` : 'Add Inventory Item (HEL/EI/31)'}
      onClose={onClose}
      wide
      footer={
        <>
          <button type="button" className="btn-secondary" onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button type="button" className="btn-primary" onClick={submit} disabled={busy}>
            {busy ? 'Saving…' : isEdit ? 'Save Changes' : 'Create Item'}
          </button>
        </>
      }
    >
      <div className="space-y-3">
        {err && <Alert>{err}</Alert>}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <Field label="Register">
            <select
              className="input"
              value={f.registerType}
              onChange={(e) => setF({ ...f, registerType: e.target.value as InventoryRegisterType })}
            >
              {INVENTORY_REGISTER_TYPES.map((rt) => (
                <option key={rt} value={rt}>
                  {INVENTORY_REGISTER_LABELS[rt]}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Item No.">
            <input
              className="input"
              placeholder="e.g. 84"
              value={f.itemNo}
              onChange={(e) => setF({ ...f, itemNo: e.target.value })}
            />
          </Field>
          <Field label="Unit">
            <input
              className="input"
              placeholder="PC / Set / RIM / Box"
              value={f.unit}
              onChange={(e) => setF({ ...f, unit: e.target.value })}
            />
          </Field>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label="Item Name">
            <input
              className="input"
              value={f.itemName}
              onChange={(e) => setF({ ...f, itemName: e.target.value })}
            />
          </Field>
          <Field label="Unique ID / Asset Code">
            <input
              className="input"
              placeholder="e.g. HEL/LAB/BAL/006"
              value={f.code}
              onChange={(e) => setF({ ...f, code: e.target.value })}
            />
          </Field>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <Field label="Model No.">
            <input className="input" value={f.model} onChange={(e) => setF({ ...f, model: e.target.value })} />
          </Field>
          <Field label="Serial No.">
            <input className="input" value={f.serialNo} onChange={(e) => setF({ ...f, serialNo: e.target.value })} />
          </Field>
          <Field label="Supplier">
            <input className="input" value={f.supplier} onChange={(e) => setF({ ...f, supplier: e.target.value })} />
          </Field>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <Field label="Previous Qty">
            <input
              type="number"
              min="0"
              step="any"
              className="input"
              value={f.previousQty}
              onChange={(e) => setF({ ...f, previousQty: e.target.value })}
            />
          </Field>
          <Field label="Current Qty">
            <input
              type="number"
              min="0"
              step="any"
              className="input"
              value={f.currentQty}
              onChange={(e) => setF({ ...f, currentQty: e.target.value })}
            />
          </Field>
          <Field label="Reorder Level">
            <input
              type="number"
              min="0"
              step="any"
              className="input"
              value={f.reorderLevel}
              onChange={(e) => setF({ ...f, reorderLevel: e.target.value })}
            />
          </Field>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <Field label="Location (Area / Room / Bench)">
            <input className="input" value={f.location} onChange={(e) => setF({ ...f, location: e.target.value })} />
          </Field>
          <Field label="Date of Calibration">
            <input
              type="date"
              className="input"
              value={f.calibrationDate}
              onChange={(e) => setF({ ...f, calibrationDate: e.target.value })}
            />
          </Field>
          <Field label="Next Calibration Due">
            <input
              type="date"
              className="input"
              value={f.nextCalibrationDate}
              onChange={(e) => setF({ ...f, nextCalibrationDate: e.target.value })}
            />
          </Field>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label="Condition of Equipment">
            <input className="input" value={f.condition} onChange={(e) => setF({ ...f, condition: e.target.value })} />
          </Field>
          <Field label="Status">
            <select
              className="input"
              value={f.status}
              onChange={(e) => setF({ ...f, status: e.target.value as InventoryItemStatus })}
            >
              {INVENTORY_ITEM_STATUSES.map((st) => (
                <option key={st} value={st}>
                  {INVENTORY_STATUS_LABELS[st]}
                </option>
              ))}
            </select>
          </Field>
        </div>

        <Field label="Description / Specification / Remarks">
          <textarea
            rows={2}
            className="input"
            value={f.remarks}
            onChange={(e) => setF({ ...f, remarks: e.target.value })}
          />
        </Field>
      </div>
    </Modal>
  )
}

function StockAdjustModal({
  item,
  onClose,
  onAdjusted
}: {
  item: InventoryItemRecord
  onClose: () => void
  onAdjusted: () => void
}) {
  const toast = useToast()
  const [movementType, setMovementType] = useState<InventoryMovementType>('ISSUE')
  const [quantity, setQuantity] = useState('1')
  const [referenceNo, setReferenceNo] = useState('')
  const [locationTo, setLocationTo] = useState(item.location ?? '')
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)

  const submit = async () => {
    setErr(null)
    const qtyNum = Number(quantity)
    if (!Number.isFinite(qtyNum) || qtyNum < 0) {
      setErr('Quantity must be zero or positive')
      return
    }
    setBusy(true)
    try {
      await call('inventory:adjustStock', {
        id: item.id,
        movementType,
        quantity: movementType === 'TRANSFER' ? 0 : qtyNum,
        referenceNo: referenceNo.trim() || null,
        locationTo: locationTo.trim() || null,
        reason: reason.trim()
      })
      toast('success', `Stock updated for "${item.item_name}"`)
      onAdjusted()
    } catch (e) {
      setErr((e as Error).message)
      setBusy(false)
    }
  }

  return (
    <Modal
      title={`Stock Movement — ${item.item_name} (No. ${item.item_no})`}
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn-secondary" onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button type="button" className="btn-primary" onClick={submit} disabled={busy}>
            {busy ? 'Recording…' : 'Record Movement'}
          </button>
        </>
      }
    >
      <div className="space-y-3">
        <div className="rounded-lg bg-slate-50 p-3 text-xs text-slate-700">
          On Hand: <strong>{item.current_qty} {item.unit}</strong> · Current Location:{' '}
          <strong>{item.location || '—'}</strong>
        </div>
        {err && <Alert>{err}</Alert>}
        <Field label="Movement Type">
          <select
            className="input"
            value={movementType}
            onChange={(e) => setMovementType(e.target.value as InventoryMovementType)}
          >
            {INVENTORY_MOVEMENT_TYPES.map((mt) => (
              <option key={mt} value={mt}>
                {INVENTORY_MOVEMENT_LABELS[mt]}
              </option>
            ))}
          </select>
        </Field>
        {movementType !== 'TRANSFER' && (
          <Field
            label={
              movementType === 'AUDIT_ADJUSTMENT'
                ? `Verified Count (${item.unit})`
                : `Quantity (${item.unit})`
            }
          >
            <input
              type="number"
              min="0"
              step="any"
              className="input"
              value={quantity}
              onChange={(e) => setQuantity(e.target.value)}
            />
          </Field>
        )}
        {movementType === 'TRANSFER' && (
          <Field label="New Location">
            <input
              className="input"
              placeholder="e.g. LAB - ROOM 3"
              value={locationTo}
              onChange={(e) => setLocationTo(e.target.value)}
            />
          </Field>
        )}
        <Field label="Reference / Voucher / Request No. (optional)">
          <input
            className="input"
            placeholder="e.g. REQ-2026-041"
            value={referenceNo}
            onChange={(e) => setReferenceNo(e.target.value)}
          />
        </Field>
        <Field label="Reason / Audit Notes">
          <textarea
            rows={2}
            className="input"
            placeholder="Issued to technician / monthly physical count / broken in Room 1"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
          />
        </Field>
      </div>
    </Modal>
  )
}

function InventoryDetailModal({
  itemId,
  canManage,
  onClose,
  onAdjust,
  onEdit,
  onSyncQms
}: {
  itemId: number
  canManage: boolean
  onClose: () => void
  onAdjust: (item: InventoryItemRecord) => void
  onEdit: (item: InventoryItemRecord) => void
  onSyncQms: (item: InventoryItemRecord) => Promise<void>
}) {
  const req = useAsync(
    () => call<{ item: InventoryItemRecord; movements: InventoryStockMovementRecord[] }>('inventory:get', { id: itemId }),
    [itemId]
  )

  return (
    <Modal
      title={req.data ? `${req.data.item.item_name} — Stock & Asset Ledger` : 'Inventory Record'}
      onClose={onClose}
      wide
      footer={
        req.data && canManage ? (
          <>
            {req.data.item.register_type !== 'STATIONERY' && !req.data.item.linked_equipment_id && (
              <button
                type="button"
                className="btn-secondary"
                onClick={async () => {
                  await onSyncQms(req.data!.item)
                  req.reload()
                }}
              >
                <Link2 className="h-4 w-4" /> Sync to QMS Equipment
              </button>
            )}
            <button type="button" className="btn-secondary" onClick={() => onEdit(req.data!.item)}>
              <Pencil className="h-4 w-4" /> Edit
            </button>
            {req.data.item.archived === 0 && (
              <button type="button" className="btn-primary" onClick={() => onAdjust(req.data!.item)}>
                <ArrowLeftRight className="h-4 w-4" /> Adjust Stock
              </button>
            )}
          </>
        ) : undefined
      }
    >
      {req.loading && <Spinner />}
      {req.error && <Alert>{req.error}</Alert>}
      {req.data && (
        <div className="space-y-4 text-xs">
          <div className="grid grid-cols-2 gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3 sm:grid-cols-4">
            <div>
              <div className="text-slate-500">Document / No.</div>
              <div className="font-semibold text-slate-900">
                {req.data.item.doc_no} · No. {req.data.item.item_no}
              </div>
            </div>
            <div>
              <div className="text-slate-500">Unique ID / Code</div>
              <div className="font-mono font-semibold text-slate-900">{req.data.item.code || '—'}</div>
            </div>
            <div>
              <div className="text-slate-500">On Hand / Prev</div>
              <div className="font-semibold text-slate-900">
                {req.data.item.current_qty} {req.data.item.unit} (prev {req.data.item.previous_qty})
              </div>
            </div>
            <div>
              <div className="text-slate-500">Status</div>
              <div className="mt-0.5">
                <StatusBadge tone={STATUS_TONE[req.data.item.status]}>
                  {INVENTORY_STATUS_LABELS[req.data.item.status]}
                </StatusBadge>
              </div>
            </div>
            <div>
              <div className="text-slate-500">Location</div>
              <div className="font-medium text-slate-800">{req.data.item.location || '—'}</div>
            </div>
            <div>
              <div className="text-slate-500">Model / S/N</div>
              <div className="font-medium text-slate-800">
                {req.data.item.model || '—'} / {req.data.item.serial_no || '—'}
              </div>
            </div>
            <div>
              <div className="text-slate-500">Calibration</div>
              <div className="font-medium text-slate-800">
                {req.data.item.calibration_date ?? 'N/A'} → {req.data.item.next_calibration_date ?? 'N/A'}
              </div>
            </div>
            <div>
              <div className="text-slate-500">QMS Equipment</div>
              <div className="font-medium text-slate-800">
                {req.data.item.linked_equipment_code
                  ? `${req.data.item.linked_equipment_code} (${req.data.item.linked_equipment_status})`
                  : 'Not linked'}
              </div>
            </div>
            {req.data.item.remarks && (
              <div className="col-span-2 sm:col-span-4">
                <div className="text-slate-500">Description / Remarks</div>
                <div className="text-slate-800">{req.data.item.remarks}</div>
              </div>
            )}
          </div>

          <div>
            <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-600">
              Append-Only Stock & Count Ledger ({req.data.movements.length})
            </h4>
            {req.data.movements.length === 0 ? (
              <p className="rounded-lg border border-dashed border-slate-200 p-4 text-center text-slate-500">
                No post-seed movements recorded yet. Baseline reflects the HEL/EI/31 April 2025 register.
              </p>
            ) : (
              <div className="max-h-60 overflow-auto rounded-lg border border-slate-200">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 text-slate-600">
                    <tr>
                      <th className="px-3 py-2">When</th>
                      <th className="px-3 py-2">Type</th>
                      <th className="px-3 py-2">Delta</th>
                      <th className="px-3 py-2">Qty</th>
                      <th className="px-3 py-2">Reason / Ref</th>
                      <th className="px-3 py-2">By</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {req.data.movements.map((m) => (
                      <tr key={m.id}>
                        <td className="px-3 py-2 whitespace-nowrap text-slate-500">{fmtDate(m.performed_at)}</td>
                        <td className="px-3 py-2 font-medium">{INVENTORY_MOVEMENT_LABELS[m.movement_type]}</td>
                        <td className="px-3 py-2 font-mono">
                          {m.delta_qty > 0 ? `+${m.delta_qty}` : m.delta_qty}
                        </td>
                        <td className="px-3 py-2">
                          {m.previous_qty} → <strong>{m.new_qty}</strong>
                        </td>
                        <td className="px-3 py-2 text-slate-700">
                          {m.reason}
                          {m.reference_no ? ` (${m.reference_no})` : ''}
                        </td>
                        <td className="px-3 py-2 text-slate-500">{m.performed_by_username}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}
    </Modal>
  )
}


type EditableCol =
  | 'item_no'
  | 'item_name'
  | 'unit'
  | 'previous_qty'
  | 'current_qty'
  | 'remarks'
  | 'model'
  | 'serial_no'
  | 'code'
  | 'loc_current'
  | 'loc_precise'
  | 'condition'
  | 'calibration_date'
  | 'next_calibration_date'
  | 'supplier'

function splitLocParts(location: string | null): [string, string] {
  const s = (location || '').trim()
  if (!s) return ['', '']
  const sep = s.indexOf(' - ')
  if (sep >= 0) return [s.slice(0, sep).trim(), s.slice(sep + 3).trim()]
  return [s, '']
}

function joinLocParts(cur: string, pre: string): string | null {
  const parts = [cur.trim(), pre.trim()].filter(Boolean)
  return parts.length > 0 ? parts.join(' - ') : null
}

const EXCEL_COL_LETTERS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J', 'K', 'L', 'M', 'N', 'O', 'P', 'Q']

function ExcelInventorySheet({
  tab,
  rows,
  canManage,
  todayIso,
  countByReg,
  totalActive,
  onSelectTab,
  onViewDetail,
  onAdjust,
  onSyncQms,
  onArchive,
  onInlineSaved,
  onAddRow
}: {
  tab: RegisterTab
  rows: InventoryItemRecord[]
  canManage: boolean
  todayIso: string
  countByReg: Map<InventoryRegisterType, number>
  totalActive: number
  onSelectTab: (tab: RegisterTab) => void
  onViewDetail: (id: number) => void
  onAdjust: (item: InventoryItemRecord) => void
  onSyncQms: (item: InventoryItemRecord) => Promise<void>
  onArchive: (item: InventoryItemRecord) => void
  onInlineSaved: () => void
  onAddRow: () => void
}) {
  const toast = useToast()
  const { profile } = useLaboratory()
  const [editing, setEditing] = useState<{ rowId: number; col: EditableCol; val: string } | null>(null)
  const [savingKey, setSavingKey] = useState<string | null>(null)

  const sheetHeading =
    tab === 'EQUIPMENT'
      ? `${INVENTORY_DOC_META.periodLabel} EQUIPMENT INVENTORY`
      : tab === 'STATIONERY'
        ? `${INVENTORY_DOC_META.periodLabel} STATIONARY INVENTORY`
        : tab === 'OFFICE_EQUIPMENT'
          ? `${INVENTORY_DOC_META.periodLabel} OFFICE EQUIPMENT INVENTORY`
          : `${INVENTORY_DOC_META.periodLabel} CONSOLIDATED INVENTORY`

  const totals = useMemo(() => {
    let prev = 0
    let curr = 0
    for (const r of rows) {
      prev += r.previous_qty
      curr += r.current_qty
    }
    return {
      prev: Math.round(prev * 100) / 100,
      curr: Math.round(curr * 100) / 100
    }
  }, [rows])

  const getCellRaw = (r: InventoryItemRecord, col: EditableCol): string => {
    const [curLoc, preLoc] = splitLocParts(r.location)
    switch (col) {
      case 'item_no':
        return r.item_no
      case 'item_name':
        return r.item_name
      case 'unit':
        return r.unit
      case 'previous_qty':
        return String(r.previous_qty)
      case 'current_qty':
        return String(r.current_qty)
      case 'remarks':
        return r.remarks ?? ''
      case 'model':
        return r.model ?? ''
      case 'serial_no':
        return r.serial_no ?? ''
      case 'code':
        return r.code ?? ''
      case 'loc_current':
        return curLoc
      case 'loc_precise':
        return preLoc
      case 'condition':
        return r.condition ?? ''
      case 'calibration_date':
        return r.calibration_date ?? ''
      case 'next_calibration_date':
        return r.next_calibration_date ?? ''
      case 'supplier':
        return r.supplier ?? ''
    }
  }

  const commitEdit = async (r: InventoryItemRecord, col: EditableCol, rawVal: string) => {
    setEditing(null)
    const initial = getCellRaw(r, col)
    if (rawVal.trim() === initial.trim()) return

    const prevQty = col === 'previous_qty' ? Number(rawVal) : r.previous_qty
    const currQty = col === 'current_qty' ? Number(rawVal) : r.current_qty
    if (!Number.isFinite(prevQty) || prevQty < 0 || !Number.isFinite(currQty) || currQty < 0) {
      toast('error', 'Quantities must be zero or positive numbers')
      return
    }
    const itemNo = col === 'item_no' ? rawVal.trim() : r.item_no
    const itemName = col === 'item_name' ? rawVal.trim() : r.item_name
    if (!itemNo || itemName.length < 2) {
      toast('error', 'Item No. and Name (min 2 chars) are required')
      return
    }

    const [curLoc, preLoc] = splitLocParts(r.location)
    const nextLocation =
      col === 'loc_current'
        ? joinLocParts(rawVal, preLoc)
        : col === 'loc_precise'
          ? joinLocParts(curLoc, rawVal)
          : r.location

    const key = `${r.id}:${col}`
    setSavingKey(key)
    try {
      await call('inventory:update', {
        id: r.id,
        registerType: r.register_type,
        itemNo,
        itemName,
        code: (col === 'code' ? rawVal.trim() : r.code) || null,
        model: (col === 'model' ? rawVal.trim() : r.model) || null,
        serialNo: (col === 'serial_no' ? rawVal.trim() : r.serial_no) || null,
        capacityRange: r.capacity_range,
        supplier: (col === 'supplier' ? rawVal.trim() : r.supplier) || null,
        manufacturer: r.manufacturer,
        unit: (col === 'unit' ? rawVal.trim() : r.unit) || 'PC',
        previousQty: prevQty,
        currentQty: currQty,
        reorderLevel: r.reorder_level,
        calibrationDate: (col === 'calibration_date' ? rawVal.trim() : r.calibration_date) || null,
        nextCalibrationDate:
          (col === 'next_calibration_date' ? rawVal.trim() : r.next_calibration_date) || null,
        location: nextLocation,
        condition: (col === 'condition' ? rawVal.trim() : r.condition) || null,
        remarks: (col === 'remarks' ? rawVal.trim() : r.remarks) || null
      })
      toast('success', `Saved "${itemName}"`)
      onInlineSaved()
    } catch (e) {
      toast('error', (e as Error).message)
    } finally {
      setSavingKey(null)
    }
  }

  const renderEditableCell = (
    r: InventoryItemRecord,
    col: EditableCol,
    opts?: { type?: 'text' | 'number' | 'date'; alignRight?: boolean; placeholder?: string; className?: string }
  ) => {
    const isEditing = editing?.rowId === r.id && editing.col === col
    const isSaving = savingKey === `${r.id}:${col}`
    const raw = getCellRaw(r, col)
    const editable = canManage && r.archived === 0

    if (isEditing) {
      return (
        <input
          autoFocus
          type={opts?.type ?? 'text'}
          step={opts?.type === 'number' ? 'any' : undefined}
          min={opts?.type === 'number' ? '0' : undefined}
          className={`w-full border border-emerald-600 bg-white px-1.5 py-0.5 text-xs text-slate-900 outline-none ${
            opts?.alignRight ? 'text-right font-mono' : ''
          }`}
          value={editing.val}
          onChange={(e) => setEditing({ rowId: r.id, col, val: e.target.value })}
          onBlur={() => void commitEdit(r, col, editing.val)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.currentTarget.blur()
            } else if (e.key === 'Escape') {
              setEditing(null)
            }
          }}
        />
      )
    }

    const displayVal =
      raw !== ''
        ? raw
        : col === 'calibration_date' || col === 'next_calibration_date'
          ? 'N/A'
          : opts?.placeholder ?? ''

    return (
      <div
        onClick={() => {
          if (editable) setEditing({ rowId: r.id, col, val: raw })
        }}
        title={editable ? 'Click to edit cell' : undefined}
        className={`min-h-[22px] px-1.5 py-0.5 ${editable ? 'cursor-text hover:bg-emerald-50/70' : ''} ${
          isSaving ? 'opacity-50' : ''
        } ${opts?.alignRight ? 'text-right font-mono' : ''} ${opts?.className ?? ''}`}
      >
        {displayVal}
      </div>
    )
  }

  return (
    <div className="overflow-hidden rounded-lg border border-slate-300 bg-white shadow-sm">
      {/* HEL/EI/31 Controlled Excel Sheet Banner */}
      <div className="grid grid-cols-1 border-b border-slate-300 bg-slate-50 text-xs lg:grid-cols-12">
        <div className="border-b border-slate-300 px-3 py-2 lg:col-span-3 lg:border-b-0 lg:border-r">
          <div className="font-semibold text-slate-700">Section: FORMS</div>
          <div className="text-slate-500">Effective Date: {INVENTORY_DOC_META.effectiveDate}</div>
        </div>
        <div className="flex flex-col justify-center border-b border-slate-300 px-3 py-2 text-center lg:col-span-6 lg:border-b-0 lg:border-r">
          <div className="text-sm font-bold tracking-wide text-slate-900">
            {(profile?.name || 'Laboratory').toUpperCase()}
          </div>
          <div className="text-xs font-semibold text-emerald-800">{sheetHeading}</div>
        </div>
        <div className="grid grid-cols-2 gap-x-2 px-3 py-2 lg:col-span-3">
          <span className="font-semibold text-slate-600">Document No:</span>
          <span className="font-mono font-bold text-slate-900">{INVENTORY_DOC_META.docNo}</span>
          <span className="font-semibold text-slate-600">ISSUE NO.:</span>
          <span className="font-mono text-slate-800">{INVENTORY_DOC_META.issueNo}</span>
          <span className="font-semibold text-slate-600">Revision Date:</span>
          <span className="font-mono text-slate-800">{INVENTORY_DOC_META.revisionDate}</span>
        </div>
      </div>

      {/* Horizontal Excel Grid */}
      <div className="max-h-[62vh] overflow-auto">
        <table className="min-w-[1650px] border-collapse text-xs text-slate-800">
          <thead className="sticky top-0 z-20">
            {/* Excel Column Letter Bar */}
            <tr className="bg-slate-200 text-[10px] font-semibold text-slate-600">
              <th className="sticky left-0 z-30 w-10 border border-slate-300 bg-slate-200 px-1 py-0.5 text-center">
                #
              </th>
              {EXCEL_COL_LETTERS.map((ltr) => (
                <th key={ltr} className="border border-slate-300 bg-slate-200 px-1.5 py-0.5 text-center">
                  {ltr}
                </th>
              ))}
            </tr>
            {/* HEL/EI/31 Column Headers */}
            <tr className="bg-[#1e3a5f] text-[11px] font-semibold text-white">
              <th className="sticky left-0 z-30 border border-slate-400 bg-[#1e3a5f] px-1.5 py-1.5 text-center">
                Row
              </th>
              <th className="w-16 border border-slate-400 px-2 py-1.5 text-left">No.</th>
              <th className="min-w-[160px] border border-slate-400 px-2 py-1.5 text-left">Name</th>
              <th className="w-16 border border-slate-400 px-2 py-1.5 text-center">Unit</th>
              <th className="w-24 border border-slate-400 px-2 py-1.5 text-right">Previous Qty</th>
              <th className="w-24 border border-slate-400 px-2 py-1.5 text-right">Current Qty</th>
              <th className="min-w-[240px] border border-slate-400 px-2 py-1.5 text-left">Description</th>
              <th className="w-28 border border-slate-400 px-2 py-1.5 text-left">Model No.</th>
              <th className="w-32 border border-slate-400 px-2 py-1.5 text-left">Serial No.</th>
              <th className="w-40 border border-slate-400 px-2 py-1.5 text-left">Unique ID No.</th>
              <th className="w-28 border border-slate-400 px-2 py-1.5 text-left">Current Location</th>
              <th className="w-40 border border-slate-400 px-2 py-1.5 text-left">Precise Current Location</th>
              <th className="min-w-[170px] border border-slate-400 px-2 py-1.5 text-left">
                Condition of Equipment
              </th>
              <th className="w-32 border border-slate-400 px-2 py-1.5 text-left">Date of calibration</th>
              <th className="w-32 border border-slate-400 px-2 py-1.5 text-left">Date of Next calibration</th>
              <th className="w-32 border border-slate-400 px-2 py-1.5 text-left">Supplier</th>
              <th className="w-36 border border-slate-400 px-2 py-1.5 text-left">Status / QMS</th>
              <th className="w-28 border border-slate-400 px-2 py-1.5 text-center">Actions</th>
            </tr>
          </thead>

          <tbody>
            {rows.length === 0 ? (
              <tr>
                <td colSpan={18} className="border border-slate-300 px-4 py-10 text-center text-slate-500">
                  No records match the current sheet filters.
                </td>
              </tr>
            ) : (
              rows.map((r, idx) => {
                const isRed =
                  r.status === 'DAMAGED' || r.status === 'OUT_OF_STOCK' || r.status === 'CALIBRATION_DUE'
                const isAmber = r.status === 'LOW_STOCK' || r.status === 'MAINTENANCE_DUE'
                const overdue = Boolean(r.next_calibration_date && r.next_calibration_date < todayIso)
                const rowBg =
                  r.archived === 1
                    ? 'bg-slate-100 text-slate-400'
                    : idx % 2 === 1
                      ? 'bg-slate-50/70'
                      : 'bg-white'
                const condTint = isRed
                  ? 'bg-red-50 font-medium text-red-800'
                  : isAmber
                    ? 'bg-amber-50 font-medium text-amber-800'
                    : ''

                return (
                  <tr key={r.id} className={rowBg}>
                    <td className="sticky left-0 z-10 border border-slate-300 bg-slate-100 px-1.5 py-1 text-center font-mono text-[11px] text-slate-500">
                      {idx + 7}
                    </td>
                    <td className="border border-slate-300 font-mono">
                      {renderEditableCell(r, 'item_no')}
                    </td>
                    <td className="border border-slate-300 font-medium text-slate-900">
                      {renderEditableCell(r, 'item_name')}
                    </td>
                    <td className="border border-slate-300 text-center">
                      {renderEditableCell(r, 'unit')}
                    </td>
                    <td className="border border-slate-300">
                      {renderEditableCell(r, 'previous_qty', { type: 'number', alignRight: true })}
                    </td>
                    <td className="border border-slate-300 font-semibold">
                      {renderEditableCell(r, 'current_qty', { type: 'number', alignRight: true })}
                    </td>
                    <td className="border border-slate-300">
                      {renderEditableCell(r, 'remarks')}
                    </td>
                    <td className="border border-slate-300 font-mono text-[11px]">
                      {renderEditableCell(r, 'model')}
                    </td>
                    <td className="border border-slate-300 font-mono text-[11px]">
                      {renderEditableCell(r, 'serial_no')}
                    </td>
                    <td className="border border-slate-300 font-mono text-[11px] text-slate-900">
                      {renderEditableCell(r, 'code')}
                    </td>
                    <td className="border border-slate-300">
                      {renderEditableCell(r, 'loc_current')}
                    </td>
                    <td className="border border-slate-300">
                      {renderEditableCell(r, 'loc_precise')}
                    </td>
                    <td className={`border border-slate-300 ${condTint}`}>
                      {renderEditableCell(r, 'condition')}
                    </td>
                    <td className="border border-slate-300 font-mono text-[11px]">
                      {renderEditableCell(r, 'calibration_date', { type: 'date' })}
                    </td>
                    <td
                      className={`border border-slate-300 font-mono text-[11px] ${
                        overdue ? 'bg-red-50 font-semibold text-red-700' : ''
                      }`}
                    >
                      {renderEditableCell(r, 'next_calibration_date', { type: 'date' })}
                    </td>
                    <td className="border border-slate-300">
                      {renderEditableCell(r, 'supplier')}
                    </td>
                    <td className="border border-slate-300 px-1.5 py-1">
                      <div className="flex flex-col gap-1">
                        <StatusBadge tone={STATUS_TONE[r.status]}>
                          {INVENTORY_STATUS_LABELS[r.status]}
                        </StatusBadge>
                        {r.linked_equipment_id && (
                          <span className="inline-flex items-center gap-1 text-[10px] font-medium text-emerald-700">
                            <Link2 className="h-3 w-3" /> {r.linked_equipment_code}
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="border border-slate-300 px-1 py-1 text-center">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => onViewDetail(r.id)}
                          className="rounded border border-slate-200 bg-white p-1 text-slate-600 hover:bg-slate-100"
                          title="View details & stock ledger"
                        >
                          <History className="h-3.5 w-3.5" />
                        </button>
                        {canManage && r.archived === 0 && (
                          <button
                            type="button"
                            onClick={() => onAdjust(r)}
                            className="rounded border border-slate-200 bg-white p-1 text-slate-600 hover:bg-slate-100"
                            title="Stock movement / audit count"
                          >
                            <ArrowLeftRight className="h-3.5 w-3.5" />
                          </button>
                        )}
                        {canManage && r.register_type !== 'STATIONERY' && !r.linked_equipment_id && (
                          <button
                            type="button"
                            onClick={() => void onSyncQms(r)}
                            className="rounded border border-slate-200 bg-white p-1 text-emerald-700 hover:bg-emerald-50"
                            title="Sync to QMS Equipment Register"
                          >
                            <Link2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                        {canManage && (
                          <button
                            type="button"
                            onClick={() => onArchive(r)}
                            className="rounded border border-slate-200 bg-white p-1 text-slate-600 hover:bg-slate-100"
                            title={r.archived === 1 ? 'Restore row' : 'Archive row'}
                          >
                            {r.archived === 1 ? (
                              <RotateCcw className="h-3.5 w-3.5" />
                            ) : (
                              <Archive className="h-3.5 w-3.5" />
                            )}
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                )
              })
            )}
          </tbody>

          {/* Excel Totals Footer */}
          <tfoot className="sticky bottom-0 z-20 bg-slate-200 font-semibold text-slate-900">
            <tr>
              <td className="sticky left-0 z-30 border border-slate-400 bg-slate-200 px-1.5 py-1.5 text-center text-[11px]">
                Σ
              </td>
              <td className="border border-slate-400 px-2 py-1.5">TOTAL</td>
              <td className="border border-slate-400 px-2 py-1.5">{rows.length} row(s)</td>
              <td className="border border-slate-400 px-2 py-1.5" />
              <td className="border border-slate-400 px-2 py-1.5 text-right font-mono">{totals.prev}</td>
              <td className="border border-slate-400 px-2 py-1.5 text-right font-mono">{totals.curr}</td>
              <td colSpan={12} className="border border-slate-400 px-2 py-1.5 text-[11px] font-normal text-slate-600">
                Excel Worksheet Totals (`=SUM(D7:D{Math.max(7, rows.length + 6)})`, `=SUM(E7:E{Math.max(7, rows.length + 6)})`)
              </td>
            </tr>
          </tfoot>
        </table>
      </div>

      {/* Bottom Excel Workbook Sheet Tabs Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-300 bg-slate-100 px-3 py-1.5">
        <div className="flex flex-wrap items-center gap-1">
          {(
            [
              { key: 'EQUIPMENT', label: `EQUIPMENT INVENTORY (${countByReg.get('EQUIPMENT') ?? '—'})` },
              { key: 'STATIONERY', label: `STATIONERY INVENTORY (${countByReg.get('STATIONERY') ?? '—'})` },
              {
                key: 'OFFICE_EQUIPMENT',
                label: `OFFICE EQUIPMENT INVENTORY (${countByReg.get('OFFICE_EQUIPMENT') ?? '—'})`
              },
              { key: 'ALL', label: `ALL SHEETS (${totalActive})` }
            ] as { key: RegisterTab; label: string }[]
          ).map((s) => {
            const active = tab === s.key
            return (
              <button
                key={s.key}
                type="button"
                onClick={() => onSelectTab(s.key)}
                className={`rounded-t border px-3 py-1 text-[11px] font-semibold transition-colors ${
                  active
                    ? 'border-emerald-600 bg-white text-emerald-800 shadow-sm'
                    : 'border-slate-300 bg-slate-200/70 text-slate-600 hover:bg-white'
                }`}
              >
                {s.label}
              </button>
            )
          })}
        </div>
        {canManage && (
          <button type="button" onClick={onAddRow} className="btn-secondary btn-sm text-xs">
            <Plus className="h-3.5 w-3.5" /> Add Row
          </button>
        )}
      </div>
    </div>
  )
}
