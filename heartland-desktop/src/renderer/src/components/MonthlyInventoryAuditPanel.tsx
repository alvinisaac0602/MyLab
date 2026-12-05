import { useEffect, useMemo, useState } from 'react'
import {
  CalendarCheck2,
  Check,
  CheckCheck,
  CheckCircle2,
  ClipboardCheck,
  Lock,
  PlayCircle,
  RotateCcw
} from 'lucide-react'
import {
  INVENTORY_ITEM_STATUSES,
  INVENTORY_REGISTER_LABELS,
  INVENTORY_REGISTER_TYPES,
  INVENTORY_STATUS_LABELS,
  type InventoryItemStatus,
  type InventoryMonthlyAuditDetail,
  type InventoryMonthlyAuditLineRecord,
  type InventoryMonthlyAuditRecord,
  type InventoryRegisterType
} from '@shared/inventory'
import { call } from '../api'
import { useAsync } from '../hooks'
import { Alert, ConfirmDialog, Field, Modal, Spinner, StatusBadge, fmtDate, useToast } from './ui'

interface RowDraft {
  countedQty: string
  verifiedLocation: string
  verifiedCondition: string
  verifiedStatus: InventoryItemStatus
  remarks: string
}

export function MonthlyInventoryAuditPanel({
  canManage,
  onInventoryUpdated
}: {
  canManage: boolean
  onInventoryUpdated: () => void
}) {
  const toast = useToast()
  const [periodYm, setPeriodYm] = useState(() => new Date().toISOString().slice(0, 7))
  const [selectedAuditId, setSelectedAuditId] = useState<number | null>(null)
  const [regFilter, setRegFilter] = useState<'ALL' | InventoryRegisterType>('ALL')
  const [checkFilter, setCheckFilter] = useState<'ALL' | 'UNCHECKED' | 'CHECKED' | 'DISCREPANCY'>('UNCHECKED')
  const [search, setSearch] = useState('')
  const [drafts, setDrafts] = useState<Record<number, RowDraft>>({})
  const [savingItemId, setSavingItemId] = useState<number | null>(null)
  const [starting, setStarting] = useState(false)
  const [showBulkConfirm, setShowBulkConfirm] = useState(false)
  const [showCompleteModal, setShowCompleteModal] = useState(false)
  const [completeNotes, setCompleteNotes] = useState('')
  const [completing, setCompleting] = useState(false)
  const [showReopenDialog, setShowReopenDialog] = useState(false)

  const auditsReq = useAsync(() => call<InventoryMonthlyAuditRecord[]>('inventory:monthly:list'), [])

  useEffect(() => {
    const list = auditsReq.data
    if (!list || list.length === 0) {
      setSelectedAuditId(null)
      return
    }
    const matchingPeriod = list.find((a) => a.period_ym === periodYm)
    if (matchingPeriod) {
      if (selectedAuditId !== matchingPeriod.id) setSelectedAuditId(matchingPeriod.id)
    } else if (selectedAuditId === null || !list.some((a) => a.id === selectedAuditId)) {
      setSelectedAuditId(list[0].id)
      setPeriodYm(list[0].period_ym)
    }
  }, [auditsReq.data, periodYm])

  const detailReq = useAsync(
    () =>
      selectedAuditId !== null
        ? call<InventoryMonthlyAuditDetail>('inventory:monthly:get', { auditId: selectedAuditId })
        : Promise.resolve(null),
    [selectedAuditId]
  )

  const detail = detailReq.data
  const audit = detail?.audit
  const lines = detail?.lines ?? []

  useEffect(() => {
    if (!detail) return
    const next: Record<number, RowDraft> = {}
    for (const l of detail.lines) {
      next[l.inventory_item_id] = {
        countedQty: String(l.counted_qty),
        verifiedLocation: l.verified_location ?? '',
        verifiedCondition: l.verified_condition ?? '',
        verifiedStatus: l.verified_status,
        remarks: l.remarks ?? ''
      }
    }
    setDrafts(next)
  }, [detail])

  const updateDraft = (itemId: number, patch: Partial<RowDraft>) => {
    setDrafts((prev) => {
      const cur = prev[itemId]
      if (!cur) return prev
      return { ...prev, [itemId]: { ...cur, ...patch } }
    })
  }

  const refreshAudit = () => {
    auditsReq.reload()
    detailReq.reload()
    onInventoryUpdated()
  }

  const startPeriodAudit = async (ym = periodYm) => {
    setStarting(true)
    try {
      const created = await call<InventoryMonthlyAuditDetail>('inventory:monthly:start', { periodYm: ym })
      toast('success', `Monthly check ready for ${created.audit.period_label}`)
      setPeriodYm(created.audit.period_ym)
      setSelectedAuditId(created.audit.id)
      setCheckFilter('UNCHECKED')
      auditsReq.reload()
      detailReq.reload()
      onInventoryUpdated()
    } catch (e) {
      toast('error', (e as Error).message)
    } finally {
      setStarting(false)
    }
  }

  const handleCheckRow = async (line: InventoryMonthlyAuditLineRecord) => {
    if (!audit) return
    const draft = drafts[line.inventory_item_id]
    if (!draft) return
    const qty = Number(draft.countedQty)
    if (!Number.isFinite(qty) || qty < 0) {
      toast('error', `Enter a valid quantity for ${line.item_name}`)
      return
    }
    setSavingItemId(line.inventory_item_id)
    try {
      await call<InventoryMonthlyAuditDetail>('inventory:monthly:checkItem', {
        auditId: audit.id,
        inventoryItemId: line.inventory_item_id,
        countedQty: qty,
        verifiedLocation: draft.verifiedLocation.trim() || null,
        verifiedCondition: draft.verifiedCondition.trim() || null,
        verifiedStatus: draft.verifiedStatus,
        remarks: draft.remarks.trim() || null
      })
      toast('success', `Checked & updated "${line.item_name}"`)
      refreshAudit()
    } catch (e) {
      toast('error', (e as Error).message)
    } finally {
      setSavingItemId(null)
    }
  }

  const isLineDiscrepancy = (l: InventoryMonthlyAuditLineRecord) =>
    l.checked === 1 &&
    (Math.abs(l.counted_qty - l.expected_qty) > 1e-6 ||
      (l.verified_location ?? '') !== (l.previous_location ?? '') ||
      (l.verified_condition ?? '') !== (l.previous_condition ?? '') ||
      l.verified_status !== l.previous_status)

  const filteredLines = useMemo(() => {
    const q = search.trim().toLowerCase()
    return lines.filter((l) => {
      if (regFilter !== 'ALL' && l.register_type !== regFilter) return false
      if (checkFilter === 'UNCHECKED' && l.checked === 1) return false
      if (checkFilter === 'CHECKED' && l.checked === 0) return false
      if (checkFilter === 'DISCREPANCY' && !isLineDiscrepancy(l)) return false
      if (q) {
        const hay = `${l.item_no} ${l.item_name} ${l.code ?? ''} ${l.verified_location ?? ''} ${l.verified_condition ?? ''}`.toLowerCase()
        if (!hay.includes(q)) return false
      }
      return true
    })
  }, [lines, regFilter, checkFilter, search])

  const filteredUncheckedIds = useMemo(
    () => filteredLines.filter((l) => l.checked === 0).map((l) => l.inventory_item_id),
    [filteredLines]
  )

  const remaining = audit ? Math.max(0, audit.total_items - audit.checked_items) : 0
  const pct = audit && audit.total_items > 0 ? Math.round((audit.checked_items / audit.total_items) * 100) : 0
  const locked = audit?.status === 'COMPLETED'
  const selectedExists = Boolean(auditsReq.data?.some((a) => a.period_ym === periodYm))

  return (
    <div className="space-y-4">
      <div className="card p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <ClipboardCheck className="h-4 w-4 text-brand-600" />
              <h3 className="text-sm font-bold text-slate-900">
                Monthly Physical Inventory Check &amp; Register Update
              </h3>
              {audit ? (
                <StatusBadge tone={audit.status === 'COMPLETED' ? 'green' : 'amber'}>
                  {audit.status === 'COMPLETED' ? 'Completed & Signed Off' : 'In Progress'}
                </StatusBadge>
              ) : (
                <StatusBadge tone="slate">Not Started for {periodYm}</StatusBadge>
              )}
            </div>
            <p className="text-xs text-slate-500">
              Every active item across Equipment, Stationery, and Office Equipment must be checked, updated if needed, and recorded in the audit ledger before signing off the month.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1.5">
              <label className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Month:</label>
              <input
                type="month"
                className="input h-8 w-40 py-1 text-xs"
                value={periodYm}
                onChange={(e) => {
                  const val = e.target.value
                  if (val) setPeriodYm(val)
                }}
              />
            </div>
            {auditsReq.data && auditsReq.data.length > 0 && (
              <select
                className="input h-8 w-48 py-1 text-xs"
                value={selectedAuditId ?? ''}
                onChange={(e) => {
                  const id = Number(e.target.value)
                  const picked = auditsReq.data?.find((a) => a.id === id)
                  if (picked) {
                    setPeriodYm(picked.period_ym)
                    setSelectedAuditId(picked.id)
                  }
                }}
              >
                {auditsReq.data.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.period_label} ({a.checked_items}/{a.total_items})
                  </option>
                ))}
              </select>
            )}
            {canManage && (!audit || !selectedExists) && (
              <button
                type="button"
                className="btn-primary btn-sm"
                disabled={starting}
                onClick={() => void startPeriodAudit(periodYm)}
              >
                <PlayCircle className="h-3.5 w-3.5" />
                {starting ? 'Starting…' : `Start ${periodYm} Check`}
              </button>
            )}
            {canManage && audit && audit.status === 'IN_PROGRESS' && (
              <button
                type="button"
                className="btn-success btn-sm"
                disabled={remaining > 0}
                title={
                  remaining > 0
                    ? `Check all ${remaining} remaining item(s) before completing`
                    : 'Complete & sign off this month'
                }
                onClick={() => {
                  setCompleteNotes(audit.notes ?? '')
                  setShowCompleteModal(true)
                }}
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                Complete &amp; Sign Off ({audit.checked_items}/{audit.total_items})
              </button>
            )}
            {canManage && audit && audit.status === 'COMPLETED' && (
              <button
                type="button"
                className="btn-secondary btn-sm"
                onClick={() => setShowReopenDialog(true)}
              >
                <RotateCcw className="h-3.5 w-3.5" /> Reopen Month
              </button>
            )}
          </div>
        </div>

        {audit && (
          <div className="mt-4 space-y-2 border-t border-slate-100 pt-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex flex-wrap items-center gap-4">
                <span>
                  <strong className="text-slate-900">{audit.checked_items}</strong> of{' '}
                  <strong className="text-slate-900">{audit.total_items}</strong> items checked ({pct}%)
                </span>
                <span className={remaining > 0 ? 'font-semibold text-amber-700' : 'font-semibold text-emerald-700'}>
                  {remaining > 0 ? `${remaining} remaining to check` : 'All items checked'}
                </span>
                <span className="text-slate-600">
                  <strong>{audit.discrepancy_items}</strong> adjusted / changed
                </span>
              </div>
              <div className="text-[11px] text-slate-500">
                Started by {audit.started_by_username} ({fmtDate(audit.started_at)})
                {audit.completed_at && audit.completed_by_username && (
                  <> · Signed off by {audit.completed_by_username} ({fmtDate(audit.completed_at)})</>
                )}
              </div>
            </div>
            <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
              <div
                className={`h-full transition-all duration-300 ${
                  remaining === 0 ? 'bg-emerald-600' : 'bg-brand-600'
                }`}
                style={{ width: `${pct}%` }}
              />
            </div>
          </div>
        )}
      </div>

      {!audit && !detailReq.loading && (
        <div className="card flex flex-col items-center justify-center gap-3 p-10 text-center">
          <CalendarCheck2 className="h-10 w-10 text-brand-500" />
          <div className="text-sm font-semibold text-slate-900">
            No Monthly Inventory Check Started for {periodYm}
          </div>
          <p className="max-w-md text-xs text-slate-500">
            Start this month&apos;s inventory check to snapshot all active items across Equipment, Stationery, and Office Equipment and verify each item&apos;s quantity, location, condition, and status.
          </p>
          {canManage && (
            <button
              type="button"
              className="btn-primary"
              disabled={starting}
              onClick={() => void startPeriodAudit(periodYm)}
            >
              <PlayCircle className="h-4 w-4" />
              {starting ? 'Starting Monthly Check…' : `Start Monthly Check for ${periodYm}`}
            </button>
          )}
        </div>
      )}

      {detailReq.loading && !detail && <Spinner />}
      {detailReq.error && <Alert>{detailReq.error}</Alert>}

      {audit && detail && (
        <div className="space-y-3">
          {locked && (
            <Alert kind="info">
              <span className="inline-flex items-center gap-1.5">
                <Lock className="h-3.5 w-3.5" />
                {audit.period_label} inventory check was completed on {fmtDate(audit.completed_at)} by{' '}
                {audit.completed_by_username}. All {audit.total_items} item(s) verified. Reopen to make further edits.
              </span>
            </Alert>
          )}

          <div className="card flex flex-wrap items-center gap-2 p-3">
            <input
              className="input w-56"
              placeholder="Filter item no, name, code, room…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            <select
              className="input w-48"
              value={regFilter}
              onChange={(e) => setRegFilter(e.target.value as 'ALL' | InventoryRegisterType)}
            >
              <option value="ALL">All Registers ({lines.length})</option>
              {INVENTORY_REGISTER_TYPES.map((rt) => (
                <option key={rt} value={rt}>
                  {INVENTORY_REGISTER_LABELS[rt]}
                </option>
              ))}
            </select>
            <select
              className="input w-44"
              value={checkFilter}
              onChange={(e) => setCheckFilter(e.target.value as typeof checkFilter)}
            >
              <option value="UNCHECKED">Unchecked Only ({remaining})</option>
              <option value="ALL">All Items ({lines.length})</option>
              <option value="CHECKED">Checked ({audit.checked_items})</option>
              <option value="DISCREPANCY">Changed / Adjusted ({audit.discrepancy_items})</option>
            </select>

            {canManage && !locked && filteredUncheckedIds.length > 0 && (
              <button
                type="button"
                className="btn-secondary btn-sm ml-auto"
                onClick={() => setShowBulkConfirm(true)}
              >
                <CheckCheck className="h-3.5 w-3.5 text-emerald-700" />
                Mark {filteredUncheckedIds.length} Filtered Unchecked as Verified
              </button>
            )}
          </div>

          <div className="overflow-hidden rounded-lg border border-slate-300 bg-white shadow-sm">
            <div className="max-h-[58vh] overflow-auto">
              <table className="w-full min-w-[1160px] border-collapse text-xs text-slate-800">
                <thead className="sticky top-0 z-10 bg-[#1e3a5f] text-[11px] font-semibold text-white">
                  <tr>
                    <th className="w-12 border border-slate-400 px-2 py-1.5 text-center">No.</th>
                    <th className="min-w-[210px] border border-slate-400 px-2 py-1.5 text-left">Item &amp; Code</th>
                    <th className="w-28 border border-slate-400 px-2 py-1.5 text-left">Register</th>
                    <th className="w-20 border border-slate-400 px-2 py-1.5 text-right">Prev Qty</th>
                    <th className="w-24 border border-slate-400 px-2 py-1.5 text-right">Checked Qty</th>
                    <th className="w-36 border border-slate-400 px-2 py-1.5 text-left">Location</th>
                    <th className="w-40 border border-slate-400 px-2 py-1.5 text-left">Condition</th>
                    <th className="w-36 border border-slate-400 px-2 py-1.5 text-left">Status</th>
                    <th className="w-44 border border-slate-400 px-2 py-1.5 text-left">Check Remarks</th>
                    <th className="w-32 border border-slate-400 px-2 py-1.5 text-center">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredLines.length === 0 ? (
                    <tr>
                      <td colSpan={10} className="px-4 py-8 text-center text-slate-500">
                        {remaining === 0 && checkFilter === 'UNCHECKED'
                          ? 'Every item in this monthly check has been verified! Switch filter to "All Items" to review or click "Complete & Sign Off".'
                          : 'No items match the current filter.'}
                      </td>
                    </tr>
                  ) : (
                    filteredLines.map((l, idx) => {
                      const d = drafts[l.inventory_item_id] ?? {
                        countedQty: String(l.counted_qty),
                        verifiedLocation: l.verified_location ?? '',
                        verifiedCondition: l.verified_condition ?? '',
                        verifiedStatus: l.verified_status,
                        remarks: l.remarks ?? ''
                      }
                      const qtyNum = Number(d.countedQty)
                      const qtyDelta = Number.isFinite(qtyNum) ? qtyNum - l.expected_qty : 0
                      const editable = canManage && !locked
                      const busyRow = savingItemId === l.inventory_item_id

                      return (
                        <tr
                          key={l.id}
                          className={
                            l.checked === 1
                              ? 'bg-emerald-50/35'
                              : idx % 2 === 1
                                ? 'bg-slate-50/60'
                                : 'bg-white'
                          }
                        >
                          <td className="border border-slate-300 px-2 py-1 text-center font-mono font-semibold text-slate-600">
                            {l.item_no}
                          </td>
                          <td className="border border-slate-300 px-2 py-1">
                            <div className="font-medium text-slate-900">{l.item_name}</div>
                            <div className="font-mono text-[10px] text-slate-500">
                              {l.code || '—'} · {l.unit}
                            </div>
                          </td>
                          <td className="border border-slate-300 px-2 py-1 text-[11px] text-slate-600">
                            {INVENTORY_REGISTER_LABELS[l.register_type]}
                          </td>
                          <td className="border border-slate-300 px-2 py-1 text-right font-mono text-slate-600">
                            {l.expected_qty}
                          </td>
                          <td className="border border-slate-300 p-0">
                            <input
                              type="number"
                              step="any"
                              min="0"
                              disabled={!editable || busyRow}
                              className="h-7 w-full bg-transparent px-1.5 text-right font-mono text-xs outline-none focus:bg-white focus:ring-2 focus:ring-inset focus:ring-brand-600 disabled:text-slate-600"
                              value={d.countedQty}
                              onChange={(e) => updateDraft(l.inventory_item_id, { countedQty: e.target.value })}
                            />
                            {Math.abs(qtyDelta) > 1e-6 && (
                              <div
                                className={`px-1 text-right font-mono text-[10px] ${
                                  qtyDelta > 0 ? 'text-emerald-700' : 'text-red-700'
                                }`}
                              >
                                {qtyDelta > 0 ? `+${qtyDelta}` : qtyDelta}
                              </div>
                            )}
                          </td>
                          <td className="border border-slate-300 p-0">
                            <input
                              type="text"
                              disabled={!editable || busyRow}
                              className="h-7 w-full bg-transparent px-1.5 text-xs outline-none focus:bg-white focus:ring-2 focus:ring-inset focus:ring-brand-600 disabled:text-slate-600"
                              value={d.verifiedLocation}
                              onChange={(e) => updateDraft(l.inventory_item_id, { verifiedLocation: e.target.value })}
                            />
                          </td>
                          <td className="border border-slate-300 p-0">
                            <input
                              type="text"
                              disabled={!editable || busyRow}
                              className="h-7 w-full bg-transparent px-1.5 text-xs outline-none focus:bg-white focus:ring-2 focus:ring-inset focus:ring-brand-600 disabled:text-slate-600"
                              value={d.verifiedCondition}
                              onChange={(e) => updateDraft(l.inventory_item_id, { verifiedCondition: e.target.value })}
                            />
                          </td>
                          <td className="border border-slate-300 p-0">
                            <select
                              disabled={!editable || busyRow}
                              className="h-7 w-full bg-transparent px-1 text-xs outline-none focus:bg-white focus:ring-2 focus:ring-inset focus:ring-brand-600 disabled:text-slate-600"
                              value={d.verifiedStatus}
                              onChange={(e) =>
                                updateDraft(l.inventory_item_id, {
                                  verifiedStatus: e.target.value as InventoryItemStatus
                                })
                              }
                            >
                              {INVENTORY_ITEM_STATUSES.map((st) => (
                                <option key={st} value={st}>
                                  {INVENTORY_STATUS_LABELS[st]}
                                </option>
                              ))}
                            </select>
                          </td>
                          <td className="border border-slate-300 p-0">
                            <input
                              type="text"
                              placeholder="Notes / discrepancies"
                              disabled={!editable || busyRow}
                              className="h-7 w-full bg-transparent px-1.5 text-xs outline-none focus:bg-white focus:ring-2 focus:ring-inset focus:ring-brand-600 disabled:text-slate-600"
                              value={d.remarks}
                              onChange={(e) => updateDraft(l.inventory_item_id, { remarks: e.target.value })}
                            />
                          </td>
                          <td className="border border-slate-300 px-1.5 py-1 text-center">
                            {editable ? (
                              <button
                                type="button"
                                disabled={busyRow}
                                onClick={() => void handleCheckRow(l)}
                                className={`inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] font-semibold transition-colors ${
                                  l.checked === 1
                                    ? 'border border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                                    : 'bg-brand-600 text-white hover:bg-brand-700'
                                }`}
                              >
                                <Check className="h-3 w-3" />
                                {busyRow ? 'Saving…' : l.checked === 1 ? 'Update' : 'Check & Save'}
                              </button>
                            ) : (
                              <span className="text-[11px] font-medium text-emerald-700">
                                {l.checked === 1 ? 'Checked' : 'Unchecked'}
                              </span>
                            )}
                            {l.checked === 1 && l.checked_by_username && (
                              <div className="mt-0.5 text-[10px] text-slate-400">
                                {l.checked_by_username} · {l.checked_at ? l.checked_at.slice(0, 10) : ''}
                              </div>
                            )}
                          </td>
                        </tr>
                      )
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {showBulkConfirm && audit && (
        <ConfirmDialog
          title="Bulk Verify Unchecked Items"
          message={`Mark all ${filteredUncheckedIds.length} currently filtered unchecked item(s) as verified at their current recorded quantities, locations, and conditions? Each item will be logged with a physical count record for ${audit.period_label}.`}
          confirmLabel={`Verify ${filteredUncheckedIds.length} Item(s)`}
          onCancel={() => setShowBulkConfirm(false)}
          onConfirm={async () => {
            await call<InventoryMonthlyAuditDetail>('inventory:monthly:bulkCheck', {
              auditId: audit.id,
              inventoryItemIds: filteredUncheckedIds
            })
            toast('success', `Verified ${filteredUncheckedIds.length} inventory item(s)`)
            setShowBulkConfirm(false)
            refreshAudit()
          }}
        />
      )}

      {showCompleteModal && audit && (
        <Modal
          title={`Complete Monthly Inventory Check — ${audit.period_label}`}
          onClose={() => setShowCompleteModal(false)}
          footer={
            <>
              <button
                type="button"
                className="btn-secondary"
                disabled={completing}
                onClick={() => setShowCompleteModal(false)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="btn-success"
                disabled={completing}
                onClick={async () => {
                  setCompleting(true)
                  try {
                    await call<InventoryMonthlyAuditDetail>('inventory:monthly:complete', {
                      auditId: audit.id,
                      notes: completeNotes.trim() || null
                    })
                    toast('success', `${audit.period_label} monthly inventory check completed & signed off`)
                    setShowCompleteModal(false)
                    refreshAudit()
                  } catch (e) {
                    toast('error', (e as Error).message)
                  } finally {
                    setCompleting(false)
                  }
                }}
              >
                <CheckCircle2 className="h-4 w-4" />
                {completing ? 'Completing…' : 'Sign Off Monthly Check'}
              </button>
            </>
          }
        >
          <div className="space-y-3 text-xs">
            <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-emerald-900">
              All <strong>{audit.total_items}</strong> active inventory items have been checked ({audit.discrepancy_items}{' '}
              updated/adjusted). Signing off will update the register revision date to today and lock this month&apos;s audit record.
            </div>
            <Field label="Monthly Sign-Off Notes (optional)">
              <textarea
                rows={3}
                className="input"
                placeholder="e.g. Monthly physical stock count completed across Lab Rooms 1–8 and Admin store."
                value={completeNotes}
                onChange={(e) => setCompleteNotes(e.target.value)}
              />
            </Field>
          </div>
        </Modal>
      )}

      {showReopenDialog && audit && (
        <ConfirmDialog
          title={`Reopen ${audit.period_label} Inventory Check`}
          message="Reopening allows editing monthly check quantities, conditions, and statuses again. State the reason for reopening."
          confirmLabel="Reopen Month"
          requireReason
          onCancel={() => setShowReopenDialog(false)}
          onConfirm={async (reason) => {
            await call<InventoryMonthlyAuditDetail>('inventory:monthly:reopen', {
              auditId: audit.id,
              reason
            })
            toast('success', `Reopened ${audit.period_label} inventory check`)
            setShowReopenDialog(false)
            refreshAudit()
          }}
        />
      )}
    </div>
  )
}
