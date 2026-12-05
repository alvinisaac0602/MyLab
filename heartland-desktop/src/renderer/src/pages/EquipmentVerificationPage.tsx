import { useEffect, useMemo, useState } from 'react'
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardList,
  Download,
  FileSpreadsheet,
  Lock,
  Plus,
  RotateCcw,
  Ruler
} from 'lucide-react'
import {
  computeMouldVolumeCm3,
  EQUIP_VERIF_APPARATUS_LABELS,
  EQUIP_VERIF_APPARATUS_TYPES,
  EQUIP_VERIF_DOC_META,
  type EquipVerifApparatusType,
  type EquipVerifItemCompliance,
  type EquipVerifItemRecord,
  type EquipVerifSheetDetail,
  type EquipVerifSheetRecord
} from '@shared/equipVerification'
import { call } from '../api'
import { useAuth } from '../auth'
import { useLaboratory } from '../labProfile'
import { Alert, Field, Modal, PageHeader, Spinner, StatusBadge, fmtDate, useToast } from '../components/ui'
import { useAsync } from '../hooks'

const COMP_TONE: Record<EquipVerifItemCompliance, 'green' | 'red' | 'amber'> = {
  PASS: 'green',
  OUT_OF_TOLERANCE: 'red',
  PENDING: 'amber'
}

const COMP_LABELS: Record<EquipVerifItemCompliance, string> = {
  PASS: 'Within Tolerance',
  OUT_OF_TOLERANCE: 'Out of Tolerance',
  PENDING: 'Pending'
}

type EditableItemField = 'measured_value' | 'secondary_measured' | 'remarks'

export function EquipmentVerificationPage() {
  const { can } = useAuth()
  const { profile } = useLaboratory()
  const toast = useToast()
  const canRecord = can('equipverif.record')
  const canApprove = can('equipverif.approve')

  const [activeApparatus, setActiveApparatus] = useState<EquipVerifApparatusType>('LINEAR_SHRINKAGE_MOULD')
  const [search, setSearch] = useState('')
  const [selectedSheetId, setSelectedSheetId] = useState<number | null>(null)
  const [showCreateModal, setShowCreateModal] = useState(false)
  const [exportBusy, setExportBusy] = useState<'unitXlsx' | 'catXlsx' | 'allXlsx' | 'pdf' | null>(null)

  const [editing, setEditing] = useState<{ itemId: number; field: EditableItemField; val: string } | null>(null)
  const [savingItem, setSavingItem] = useState<string | null>(null)

  const [verifiedByName, setVerifiedByName] = useState('')
  const [verifDate, setVerifDate] = useState('')
  const [sheetRemarks, setSheetRemarks] = useState('')
  const [mouldLabel, setMouldLabel] = useState('')
  const [mouldWeightG, setMouldWeightG] = useState('')
  const [mouldVolumeCm3, setMouldVolumeCm3] = useState('')
  const [metaBusy, setMetaBusy] = useState(false)

  const sheetsReq = useAsync(
    () =>
      call<EquipVerifSheetRecord[]>('equipVerif:sheets:list', {
        search: search.trim() || undefined
      }),
    [search]
  )

  const sheetsInCategory = useMemo(
    () => (sheetsReq.data ?? []).filter((s) => s.apparatus_type === activeApparatus),
    [sheetsReq.data, activeApparatus]
  )

  useEffect(() => {
    if (sheetsInCategory.length === 0) {
      setSelectedSheetId(null)
      return
    }
    if (selectedSheetId === null || !sheetsInCategory.some((s) => s.id === selectedSheetId)) {
      setSelectedSheetId(sheetsInCategory[0].id)
    }
  }, [sheetsInCategory, selectedSheetId])

  const detailReq = useAsync(
    () =>
      selectedSheetId !== null
        ? call<EquipVerifSheetDetail>('equipVerif:sheets:get', { sheetId: selectedSheetId })
        : Promise.resolve(null),
    [selectedSheetId]
  )

  useEffect(() => {
    const s = detailReq.data?.sheet
    if (!s) return
    setVerifiedByName(s.verified_by_name ?? '')
    setVerifDate(s.verification_date ?? '')
    setSheetRemarks(s.remarks ?? '')
    setMouldLabel(s.mould_label ?? '')
    setMouldWeightG(s.mould_weight_g != null ? String(s.mould_weight_g) : '')
    setMouldVolumeCm3(s.mould_volume_cm3 != null ? String(s.mould_volume_cm3) : '')
  }, [detailReq.data?.sheet])

  const reloadAll = () => {
    sheetsReq.reload()
    detailReq.reload()
  }

  const countByCategory = useMemo(() => {
    const m = new Map<EquipVerifApparatusType, { total: number; fails: number }>()
    for (const at of EQUIP_VERIF_APPARATUS_TYPES) m.set(at, { total: 0, fails: 0 })
    for (const s of sheetsReq.data ?? []) {
      const cur = m.get(s.apparatus_type)!
      cur.total += 1
      if ((s.fail_count ?? 0) > 0) cur.fails += 1
    }
    return m
  }, [sheetsReq.data])

  const handleExport = async (kind: 'unitXlsx' | 'catXlsx' | 'allXlsx' | 'pdf') => {
    setExportBusy(kind)
    try {
      const channel = kind === 'pdf' ? 'equipVerif:exportPdf' : 'equipVerif:exportXlsx'
      const payload =
        kind === 'allXlsx'
          ? { allSheets: true }
          : kind === 'catXlsx'
            ? { apparatusType: activeApparatus }
            : { sheetId: selectedSheetId ?? undefined }
      const res = await call<{ saved: boolean; path?: string; sheetCount?: number; rowCount?: number }>(channel, payload)
      if (res.saved) {
        toast('success', `Exported ${res.rowCount ?? 0} measurement row(s) to ${res.path}`)
      }
    } catch (e) {
      toast('error', (e as Error).message)
    } finally {
      setExportBusy(null)
    }
  }

  const commitItemCell = async (item: EquipVerifItemRecord, field: EditableItemField, rawVal: string) => {
    setEditing(null)
    const sheet = detailReq.data?.sheet
    if (!sheet) return
    if (sheet.status === 'APPROVED') {
      toast('error', 'Approved verification sheet is locked. Reopen before editing.')
      return
    }
    const oldVal = item[field] === null || item[field] === undefined ? '' : String(item[field])
    if (rawVal.trim() === oldVal.trim()) return

    let measuredValue = item.measured_value
    let secondaryMeasured = item.secondary_measured
    let remarks = item.remarks

    if (field === 'remarks') {
      remarks = rawVal.trim() || null
    } else {
      const t = rawVal.trim()
      if (t === '') {
        if (field === 'measured_value') measuredValue = null
        else secondaryMeasured = null
      } else {
        const num = Number(t)
        if (!Number.isFinite(num) || num < 0) {
          toast('error', 'Measured value must be zero or positive')
          return
        }
        if (field === 'measured_value') measuredValue = num
        else secondaryMeasured = num
      }
    }

    setSavingItem(`${item.id}:${field}`)
    try {
      await call('equipVerif:item:update', {
        itemId: item.id,
        measuredValue,
        secondaryMeasured,
        remarks
      })
      toast('success', `Saved "${item.component_name}"`)
      reloadAll()
    } catch (e) {
      toast('error', (e as Error).message)
    } finally {
      setSavingItem(null)
    }
  }

  const handleSaveMeta = async () => {
    if (!sheet) return
    const isMouldSheet = sheet.apparatus_type === 'MDD_MOULD' || sheet.apparatus_type === 'CBR_MOULD'
    const parsedWeight = mouldWeightG.trim() === '' ? null : Number(mouldWeightG)
    const parsedVolume = mouldVolumeCm3.trim() === '' ? null : Number(mouldVolumeCm3)
    if (isMouldSheet && ((parsedWeight !== null && (!Number.isFinite(parsedWeight) || parsedWeight <= 0)) || (parsedVolume !== null && (!Number.isFinite(parsedVolume) || parsedVolume <= 0)))) {
      toast('error', 'Mould weight and volume (excl. collar) must be positive numbers')
      return
    }
    setMetaBusy(true)
    try {
      await call('equipVerif:sheets:update', {
        sheetId: sheet.id,
        mouldLabel: isMouldSheet ? mouldLabel.trim() : undefined,
        mouldWeightG: isMouldSheet ? parsedWeight : undefined,
        mouldVolumeCm3: isMouldSheet ? parsedVolume : undefined,
        verifiedByName: verifiedByName.trim() || null,
        verificationDate: verifDate || undefined,
        remarks: sheetRemarks.trim()
      })
      toast('success', 'Saved verification metadata')
      reloadAll()
    } catch (e) {
      toast('error', (e as Error).message)
    } finally {
      setMetaBusy(false)
    }
  }

  const handleComputeMouldVolume = () => {
    const diaItem = items.find((it) => it.component_name.toLowerCase().includes('mould diameter'))
    const hgtItem = items.find((it) => it.component_name.toLowerCase().includes('mould height'))
    const vol = computeMouldVolumeCm3(diaItem?.measured_value ?? null, hgtItem?.measured_value ?? null)
    if (vol == null) {
      toast('error', 'Enter measured Mould Diameter (mm) and Mould Height (mm) first to compute volume')
      return
    }
    setMouldVolumeCm3(String(vol))
    toast('success', `Calculated cylinder volume: ${vol.toFixed(1)} cm³ (excl. collar)`)
  }

  const handleSignOff = async (stage: 'APPROVE' | 'REOPEN') => {
    if (!sheet) return
    setMetaBusy(true)
    try {
      await call('equipVerif:sheets:signOff', {
        sheetId: sheet.id,
        stage,
        remarks: sheetRemarks.trim() || undefined
      })
      toast('success', stage === 'APPROVE' ? 'Verification approved & locked' : 'Verification reopened')
      reloadAll()
    } catch (e) {
      toast('error', (e as Error).message)
    } finally {
      setMetaBusy(false)
    }
  }

  const detail = detailReq.data
  const sheet = detail?.sheet
  const items = detail?.items ?? []
  const locked = sheet?.status === 'APPROVED'
  const isFlakiness = sheet?.apparatus_type === 'FLAKINESS_INDEX'
  const letters = isFlakiness ? ['A', 'B', 'C', 'D', 'E', 'F', 'G'] : ['A', 'B', 'C', 'D', 'E', 'F']

  const renderEditableCell = (item: EquipVerifItemRecord, field: EditableItemField, bad?: boolean) => {
    const isEd = editing?.itemId === item.id && editing.field === field
    const isSav = savingItem === `${item.id}:${field}`
    const editable = canRecord && !locked
    const raw = item[field] === null || item[field] === undefined ? '' : String(item[field])

    if (isEd) {
      return (
        <input
          autoFocus
          type={field === 'remarks' ? 'text' : 'number'}
          step="any"
          className={`w-full border border-emerald-600 bg-white px-2 py-1 text-xs outline-none ${
            field === 'remarks' ? '' : 'text-right font-mono'
          }`}
          value={editing.val}
          onChange={(e) => setEditing({ itemId: item.id, field, val: e.target.value })}
          onBlur={() => void commitItemCell(item, field, editing.val)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') e.currentTarget.blur()
            else if (e.key === 'Escape') setEditing(null)
          }}
        />
      )
    }

    return (
      <div
        onClick={() => {
          if (editable) setEditing({ itemId: item.id, field, val: raw })
        }}
        title={editable ? 'Click to edit cell' : undefined}
        className={`min-h-[24px] px-2 py-1 ${field === 'remarks' ? 'text-left' : 'text-right font-mono font-semibold'} ${
          editable ? 'cursor-text hover:bg-emerald-50/70' : ''
        } ${bad ? 'bg-red-50 text-red-700' : ''} ${isSav ? 'opacity-50' : ''}`}
      >
        {raw === '' ? <span className="text-slate-300">—</span> : raw}
      </div>
    )
  }

  return (
    <div className="space-y-4">
      <PageHeader
        title="Equipment Dimensional Verification"
        subtitle={`Controlled Test Forms (${EQUIP_VERIF_DOC_META.docNo} & ${EQUIP_VERIF_DOC_META.secondaryDocNo}) — Moulds, Rammers, SSD, FI Gauge & ACV`}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              className="btn-sm inline-flex items-center gap-1.5 rounded-lg border border-emerald-700 bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white shadow-sm hover:bg-emerald-700 disabled:opacity-50"
              disabled={!sheet || exportBusy !== null}
              onClick={() => void handleExport('unitXlsx')}
            >
              <FileSpreadsheet className="h-4 w-4" />
              {exportBusy === 'unitXlsx' ? 'Exporting…' : 'Export Sheet Excel (.xlsx)'}
            </button>
            <button
              type="button"
              className="btn-secondary btn-sm"
              disabled={sheetsInCategory.length === 0 || exportBusy !== null}
              onClick={() => void handleExport('catXlsx')}
            >
              <FileSpreadsheet className="h-4 w-4 text-emerald-700" />
              {exportBusy === 'catXlsx' ? 'Exporting…' : 'Export Category (.xlsx)'}
            </button>
            <button
              type="button"
              className="btn-secondary btn-sm"
              disabled={(sheetsReq.data?.length ?? 0) === 0 || exportBusy !== null}
              onClick={() => void handleExport('allXlsx')}
            >
              <FileSpreadsheet className="h-4 w-4 text-emerald-700" />
              {exportBusy === 'allXlsx' ? 'Exporting All…' : 'Export All (.xlsx)'}
            </button>
            <button
              type="button"
              className="btn-secondary btn-sm"
              disabled={!sheet || exportBusy !== null}
              onClick={() => void handleExport('pdf')}
            >
              <Download className="h-4 w-4" />
              {exportBusy === 'pdf' ? 'Generating PDF…' : 'Export PDF'}
            </button>
            {canRecord && (
              <button type="button" className="btn-primary btn-sm" onClick={() => setShowCreateModal(true)}>
                <Plus className="h-4 w-4" /> New Verification Sheet
              </button>
            )}
          </div>
        }
      />

      {/* Apparatus Category Pills + Search */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2">
        <div className="flex flex-wrap gap-1.5">
          {EQUIP_VERIF_APPARATUS_TYPES.map((at) => {
            const meta = countByCategory.get(at) ?? { total: 0, fails: 0 }
            const active = activeApparatus === at
            return (
              <button
                key={at}
                type="button"
                onClick={() => setActiveApparatus(at)}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                  active
                    ? 'border-brand-600 bg-brand-50 text-brand-700'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                <Ruler className="h-3.5 w-3.5" />
                {EQUIP_VERIF_APPARATUS_LABELS[at]} ({meta.total})
                {meta.fails > 0 && (
                  <span className="rounded-full bg-red-100 px-1.5 text-[10px] font-bold text-red-700">
                    {meta.fails}
                  </span>
                )}
              </button>
            )
          })}
        </div>
        <input
          className="input w-52"
          placeholder="Filter by ID or verifier…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>

      {sheetsReq.error && <Alert>{sheetsReq.error}</Alert>}
      {detailReq.error && <Alert>{detailReq.error}</Alert>}

      {sheet && (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-6">
          <div className="card p-3.5">
            <div className="text-xs text-slate-500">Units in Category</div>
            <div className="mt-1 text-2xl font-bold text-slate-900">{sheetsInCategory.length}</div>
            <div className="text-[11px] text-slate-500">{EQUIP_VERIF_APPARATUS_LABELS[activeApparatus]}</div>
          </div>
          <div className="card p-3.5">
            <div className="text-xs text-slate-500">Active Unit ID</div>
            <div className="mt-1 truncate font-mono text-sm font-bold text-slate-900">{sheet.equipment_code}</div>
            <div className="text-[11px] text-slate-500">Date: {sheet.verification_date}</div>
          </div>
          <div className="card p-3.5">
            <div className="text-xs text-slate-500">Components Measured</div>
            <div className="mt-1 text-2xl font-bold text-slate-900">
              {sheet.measured_items ?? 0} / {sheet.total_items ?? items.length}
            </div>
            <div className="text-[11px] text-slate-500">Verified by: {sheet.verified_by_name || '—'}</div>
          </div>
          <div className="card p-3.5">
            <div className="flex items-center justify-between text-xs text-slate-500">
              <span>Within Tolerance</span>
              <CheckCircle2 className="h-4 w-4 text-emerald-600" />
            </div>
            <div className="mt-1 text-2xl font-bold text-emerald-700">{sheet.pass_count ?? 0}</div>
            <div className="text-[11px] text-slate-500">Passing checks</div>
          </div>
          <div className="card p-3.5">
            <div className="flex items-center justify-between text-xs text-slate-500">
              <span>Out of Tolerance</span>
              <AlertTriangle className="h-4 w-4 text-red-600" />
            </div>
            <div className={`mt-1 text-2xl font-bold ${(sheet.fail_count ?? 0) > 0 ? 'text-red-700' : 'text-slate-900'}`}>
              {sheet.fail_count ?? 0}
            </div>
            <div className="text-[11px] text-slate-500">{sheet.pending_count ?? 0} pending</div>
          </div>
          <div className="card p-3.5">
            <div className="flex items-center justify-between text-xs text-slate-500">
              <span>Form Status</span>
              {locked ? <Lock className="h-4 w-4 text-emerald-600" /> : <ClipboardList className="h-4 w-4 text-amber-600" />}
            </div>
            <div className="mt-1.5">
              <StatusBadge tone={locked ? 'green' : 'amber'}>
                {locked ? 'Approved (Locked)' : 'Open (Editable)'}
              </StatusBadge>
            </div>
            <div className="mt-1 text-[11px] text-slate-500">{sheet.doc_no}</div>
          </div>
        </div>
      )}

      {detailReq.loading && !detail && <Spinner />}

      {sheet ? (
        <div className="overflow-hidden rounded-lg border border-slate-300 bg-white shadow-sm">
          {/* HEL/F/15d Controlled Header */}
          <div className="grid grid-cols-1 border-b border-slate-300 bg-slate-50 text-xs lg:grid-cols-12">
            <div className="border-b border-slate-300 px-3 py-2 lg:col-span-4 lg:border-b-0 lg:border-r">
              <div className="flex flex-wrap items-center gap-1.5 font-semibold text-slate-800">
                <span>Identification No.: {sheet.equipment_code}</span>
                {sheet.mould_label && (
                  <span className="rounded bg-indigo-100 px-1.5 py-0.5 font-mono text-[11px] font-bold text-indigo-800">
                    Label: {sheet.mould_label}
                  </span>
                )}
              </div>
              <div className="text-slate-600">Workbook Sheet: {sheet.sheet_group}</div>
              <div className="text-slate-500">
                Verified By: {sheet.verified_by_name || '—'} · Date: {sheet.verification_date}
              </div>
            </div>
            <div className="flex flex-col justify-center border-b border-slate-300 px-3 py-2 text-center lg:col-span-5 lg:border-b-0 lg:border-r">
              <div className="text-sm font-bold tracking-wide text-slate-900">
                {(profile?.name || 'Laboratory').toUpperCase()}
              </div>
              <div className="text-xs font-semibold text-emerald-800">
                DOC.TITLE: EQUIPMENT VERIFICATION — {EQUIP_VERIF_APPARATUS_LABELS[sheet.apparatus_type].toUpperCase()}
              </div>
            </div>
            <div className="grid grid-cols-2 gap-x-2 px-3 py-2 lg:col-span-3">
              <span className="font-semibold text-slate-600">Document No:</span>
              <span className="font-mono font-bold text-slate-900">{sheet.doc_no}</span>
              <span className="font-semibold text-slate-600">Issue / Rev:</span>
              <span className="font-mono text-slate-800">
                {sheet.issue_no} / {sheet.rev_no}
              </span>
              <span className="font-semibold text-slate-600">Eff / Rev Date:</span>
              <span className="font-mono text-slate-800">
                {sheet.effective_date} → {sheet.revision_date}
              </span>
            </div>
          </div>

          {(sheet.apparatus_type === 'MDD_MOULD' || sheet.apparatus_type === 'CBR_MOULD') && (
            <div className="border-b border-slate-300 bg-indigo-50/40 px-3 py-2.5 text-xs">
              <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
                <div className="font-semibold text-indigo-950">
                  Mould Identification &amp; Properties — Exclusive of Collar (available in Proctor &amp; CBR tests)
                </div>
                <div className="flex items-center gap-2">
                  {canRecord && !locked && (
                    <>
                      <button type="button" className="btn-secondary btn-sm py-1 text-[11px]" onClick={handleComputeMouldVolume}>
                        Calc Volume from D &amp; H
                      </button>
                      <button type="button" className="btn-primary btn-sm py-1 text-[11px]" disabled={metaBusy} onClick={() => void handleSaveMeta()}>
                        Save Mould Details
                      </button>
                    </>
                  )}
                </div>
              </div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                <label className="block">
                  <span className="mb-0.5 block text-[11px] font-medium text-slate-600">Primary / Stamped Label (e.g. XM)</span>
                  <input
                    className="input h-8 py-1 font-mono text-xs"
                    placeholder="e.g. XM"
                    disabled={!canRecord || locked}
                    value={mouldLabel}
                    onChange={(e) => setMouldLabel(e.target.value)}
                  />
                </label>
                <label className="block">
                  <span className="mb-0.5 block text-[11px] font-medium text-slate-600">Weight of Mould excl. Collar (g)</span>
                  <input
                    type="number"
                    step="any"
                    min="0"
                    className="input h-8 py-1 font-mono text-xs"
                    placeholder="e.g. 4250"
                    disabled={!canRecord || locked}
                    value={mouldWeightG}
                    onChange={(e) => setMouldWeightG(e.target.value)}
                  />
                </label>
                <label className="block">
                  <span className="mb-0.5 block text-[11px] font-medium text-slate-600">Volume of Mould excl. Collar (cm³)</span>
                  <input
                    type="number"
                    step="any"
                    min="0"
                    className="input h-8 py-1 font-mono text-xs"
                    placeholder="e.g. 2305.2"
                    disabled={!canRecord || locked}
                    value={mouldVolumeCm3}
                    onChange={(e) => setMouldVolumeCm3(e.target.value)}
                  />
                </label>
              </div>
            </div>
          )}

          {/* Excel Measurement Grid */}
          <div className="overflow-x-auto">
            <table className="w-full min-w-[920px] border-collapse text-xs text-slate-800">
              <thead>
                <tr className="bg-slate-200 text-[10px] font-semibold text-slate-600">
                  <th className="w-10 border border-slate-300 bg-slate-200 px-1 py-0.5 text-center">#</th>
                  {letters.map((l) => (
                    <th key={l} className="border border-slate-300 bg-slate-200 px-2 py-0.5 text-center">
                      {l}
                    </th>
                  ))}
                </tr>
                <tr className="bg-[#1e3a5f] text-[11px] font-semibold text-white">
                  <th className="border border-slate-400 px-2 py-1.5 text-center">Row</th>
                  <th className="border border-slate-400 px-3 py-1.5 text-left">
                    {isFlakiness ? 'Gauge' : 'Component'}
                  </th>
                  {isFlakiness ? (
                    <>
                      <th className="w-32 border border-slate-400 px-2 py-1.5 text-right">Length Measured (mm)</th>
                      <th className="w-36 border border-slate-400 px-2 py-1.5 text-right">Length Recommended (mm)</th>
                      <th className="w-32 border border-slate-400 px-2 py-1.5 text-right">Width Measured (mm)</th>
                      <th className="w-36 border border-slate-400 px-2 py-1.5 text-right">Width Recommended (mm)</th>
                    </>
                  ) : (
                    <>
                      <th className="w-20 border border-slate-400 px-2 py-1.5 text-center">Unit</th>
                      <th className="w-32 border border-slate-400 px-2 py-1.5 text-right">Measured</th>
                      <th className="w-40 border border-slate-400 px-2 py-1.5 text-right">Recommended Spec</th>
                      <th className="w-36 border border-slate-400 px-2 py-1.5 text-center">Tolerance Band</th>
                    </>
                  )}
                  <th className="w-36 border border-slate-400 px-2 py-1.5 text-center">Status</th>
                  <th className="min-w-[180px] border border-slate-400 px-2 py-1.5 text-left">Remarks</th>
                </tr>
              </thead>

              <tbody>
                {items.map((item, idx) => {
                  const comp = item.compliance ?? 'PENDING'
                  const primaryBad =
                    item.measured_value !== null &&
                    ((item.min_limit !== null && item.measured_value < item.min_limit) ||
                      (item.max_limit !== null && item.measured_value > item.max_limit))
                  const secBad =
                    item.secondary_measured !== null &&
                    ((item.secondary_min !== null && item.secondary_measured < item.secondary_min) ||
                      (item.secondary_max !== null && item.secondary_measured > item.secondary_max))

                  return (
                    <tr key={item.id} className={idx % 2 === 1 ? 'bg-slate-50/70' : 'bg-white'}>
                      <td className="border border-slate-300 bg-slate-100 px-2 py-1 text-center font-mono text-[11px] text-slate-500">
                        {idx + 12}
                      </td>
                      <td className="border border-slate-300 px-3 py-1 font-medium text-slate-900">
                        {item.component_name}
                      </td>
                      {isFlakiness ? (
                        <>
                          <td className="border border-slate-300">
                            {renderEditableCell(item, 'measured_value', primaryBad)}
                          </td>
                          <td className="border border-slate-300 px-2 py-1 text-right font-mono text-slate-700">
                            {item.recommended_spec}
                          </td>
                          <td className="border border-slate-300">
                            {renderEditableCell(item, 'secondary_measured', secBad)}
                          </td>
                          <td className="border border-slate-300 px-2 py-1 text-right font-mono text-slate-700">
                            {item.secondary_recommended ?? '—'}
                          </td>
                        </>
                      ) : (
                        <>
                          <td className="border border-slate-300 px-2 py-1 text-center text-slate-600">
                            {item.unit}
                          </td>
                          <td className="border border-slate-300">
                            {renderEditableCell(item, 'measured_value', primaryBad)}
                          </td>
                          <td className="border border-slate-300 px-2 py-1 text-right font-mono text-slate-700">
                            {item.recommended_spec}
                          </td>
                          <td className="border border-slate-300 px-2 py-1 text-center font-mono text-[11px] text-slate-500">
                            {item.min_limit !== null || item.max_limit !== null
                              ? `${item.min_limit ?? '-∞'} .. ${item.max_limit ?? '+∞'}`
                              : 'Spec only'}
                          </td>
                        </>
                      )}
                      <td className="border border-slate-300 px-2 py-1 text-center">
                        <StatusBadge tone={COMP_TONE[comp]}>{COMP_LABELS[comp]}</StatusBadge>
                      </td>
                      <td className="border border-slate-300">{renderEditableCell(item, 'remarks')}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>

          {/* Bottom Excel Tabs for Apparatus Units */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-300 bg-slate-100 px-3 py-1.5">
            <div className="flex flex-wrap items-center gap-1">
              {sheetsInCategory.map((s) => {
                const active = s.id === sheet.id
                return (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => setSelectedSheetId(s.id)}
                    className={`rounded-t border px-2.5 py-1 font-mono text-[11px] font-semibold transition-colors ${
                      active
                        ? 'border-emerald-600 bg-white text-emerald-800 shadow-sm'
                        : 'border-slate-300 bg-slate-200/70 text-slate-600 hover:bg-white'
                    }`}
                  >
                    {s.equipment_code}
                    {s.mould_label && <span className="ml-1 rounded bg-indigo-100 px-1 text-[10px] text-indigo-800">{s.mould_label}</span>}
                    {(s.fail_count ?? 0) > 0 && <span className="ml-1 text-red-600">•</span>}
                  </button>
                )
              })}
            </div>
            {canRecord && (
              <span className="text-[11px] text-slate-500">
                Click Measured / Remarks cells to edit inline · Enter/blur saves · Esc cancels
              </span>
            )}
          </div>
        </div>
      ) : (
        <div className="card p-8 text-center text-sm text-slate-500">
          No verification sheets found for {EQUIP_VERIF_APPARATUS_LABELS[activeApparatus]}.
        </div>
      )}

      {/* Controlled Metadata & Technical Manager Sign-Off */}
      {sheet && (
        <div className="card p-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                HEL/F/15d Verification Sign-Off ({sheet.equipment_code})
              </h3>
              <p className="text-xs text-slate-500">
                Technical Manager approval locks dimensional entries until reopened.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {canRecord && !locked && (
                <button type="button" className="btn-secondary btn-sm" disabled={metaBusy} onClick={() => void handleSaveMeta()}>
                  Save Metadata & Remarks
                </button>
              )}
              {canApprove && !locked && (
                <button type="button" className="btn-primary btn-sm" disabled={metaBusy} onClick={() => void handleSignOff('APPROVE')}>
                  <Lock className="h-4 w-4" /> Approve (Technical Manager)
                </button>
              )}
              {canApprove && locked && (
                <button type="button" className="btn-secondary btn-sm" disabled={metaBusy} onClick={() => void handleSignOff('REOPEN')}>
                  <RotateCcw className="h-4 w-4" /> Reopen Sheet
                </button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 lg:grid-cols-4">
            <Field label="Verified By">
              <input
                className="input"
                disabled={!canRecord || locked}
                value={verifiedByName}
                onChange={(e) => setVerifiedByName(e.target.value)}
              />
            </Field>
            <Field label="Verification Date">
              <input
                type="date"
                className="input"
                disabled={!canRecord || locked}
                value={verifDate}
                onChange={(e) => setVerifDate(e.target.value)}
              />
            </Field>
            <Field label="Remarks">
              <input
                className="input"
                disabled={!canRecord || locked}
                value={sheetRemarks}
                onChange={(e) => setSheetRemarks(e.target.value)}
              />
            </Field>
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs">
              <div className="font-semibold text-slate-600">Approved by: Technical Manager</div>
              <div className="mt-1 font-medium text-slate-900">{sheet.approved_by_name ?? 'Pending Approval'}</div>
              <div className="text-[11px] text-slate-500">{fmtDate(sheet.approved_at)}</div>
              {(sheet.approved_by_signature || sheet.approved_by_stamp || sheet.laboratory_stamp) && (
                <div className="mt-2 flex items-center gap-2">
                  {sheet.approved_by_signature && (
                    <img
                      src={sheet.approved_by_signature}
                      alt="Approver signature"
                      className="h-9 max-w-[120px] rounded border border-slate-200 bg-white object-contain p-0.5"
                    />
                  )}
                  {(sheet.approved_by_stamp || sheet.laboratory_stamp) && (
                    <img
                      src={sheet.approved_by_stamp || sheet.laboratory_stamp || ''}
                      alt="Official laboratory stamp"
                      className="h-11 w-11 rounded object-contain"
                    />
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {showCreateModal && (
        <NewEquipVerifModal
          defaultApparatus={activeApparatus}
          onClose={() => setShowCreateModal(false)}
          onCreated={(created) => {
            setShowCreateModal(false)
            setActiveApparatus(created.sheet.apparatus_type)
            setSelectedSheetId(created.sheet.id)
            sheetsReq.reload()
          }}
        />
      )}
    </div>
  )
}

function NewEquipVerifModal({
  defaultApparatus,
  onClose,
  onCreated
}: {
  defaultApparatus: EquipVerifApparatusType
  onClose: () => void
  onCreated: (detail: EquipVerifSheetDetail) => void
}) {
  const toast = useToast()
  const [apparatusType, setApparatusType] = useState<EquipVerifApparatusType>(defaultApparatus)
  const [equipmentCode, setEquipmentCode] = useState('')
  const [mouldLabel, setMouldLabel] = useState('')
  const [mouldWeightG, setMouldWeightG] = useState('')
  const [mouldVolumeCm3, setMouldVolumeCm3] = useState('')
  const [verifiedByName, setVerifiedByName] = useState('')
  const [verificationDate, setVerificationDate] = useState(new Date().toISOString().slice(0, 10))
  const [variant, setVariant] = useState<'152MM' | '105MM_1L'>('152MM')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)

  const isMould = apparatusType === 'MDD_MOULD' || apparatusType === 'CBR_MOULD'

  const submit = async () => {
    setErr(null)
    setBusy(true)
    try {
      const created = await call<EquipVerifSheetDetail>('equipVerif:sheets:create', {
        apparatusType,
        equipmentCode: equipmentCode.trim(),
        mouldLabel: isMould ? mouldLabel.trim() : undefined,
        mouldWeightG: isMould && mouldWeightG.trim() !== '' ? Number(mouldWeightG) : null,
        mouldVolumeCm3: isMould && mouldVolumeCm3.trim() !== '' ? Number(mouldVolumeCm3) : null,
        verifiedByName: verifiedByName.trim(),
        verificationDate,
        variant
      })
      toast('success', `Created HEL/F/15d verification sheet for ${created.sheet.equipment_code}`)
      onCreated(created)
    } catch (e) {
      setErr((e as Error).message)
      setBusy(false)
    }
  }

  return (
    <Modal
      title="New Equipment Verification Sheet (HEL/F/15d)"
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn-secondary" onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button type="button" className="btn-primary" onClick={() => void submit()} disabled={busy || !equipmentCode.trim()}>
            {busy ? 'Creating…' : 'Create Excel Sheet'}
          </button>
        </>
      }
    >
      <div className="space-y-3">
        {err && <Alert>{err}</Alert>}
        <Field label="Apparatus Type">
          <select
            className="input"
            value={apparatusType}
            onChange={(e) => setApparatusType(e.target.value as EquipVerifApparatusType)}
          >
            {EQUIP_VERIF_APPARATUS_TYPES.map((at) => (
              <option key={at} value={at}>
                {EQUIP_VERIF_APPARATUS_LABELS[at]}
              </option>
            ))}
          </select>
        </Field>
        {apparatusType === 'MDD_MOULD' && (
          <Field label="Mould Specification">
            <select className="input" value={variant} onChange={(e) => setVariant(e.target.value as '152MM' | '105MM_1L')}>
              <option value="152MM">152 mm Dia × 127 mm Depth (ASTM / BS)</option>
              <option value="105MM_1L">105 mm Dia × 115 mm Depth (1 Litre)</option>
            </select>
          </Field>
        )}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label="Equipment Identification No.">
            <input
              className="input"
              placeholder="e.g. CBR/MLD/019"
              value={equipmentCode}
              onChange={(e) => setEquipmentCode(e.target.value)}
            />
          </Field>
          <Field label="Verification Date">
            <input
              type="date"
              className="input"
              value={verificationDate}
              onChange={(e) => setVerificationDate(e.target.value)}
            />
          </Field>
        </div>
        <Field label="Verified By (optional — defaults to your name)">
          <input className="input" value={verifiedByName} onChange={(e) => setVerifiedByName(e.target.value)} />
        </Field>
        {isMould && (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <Field label="Primary Label (e.g. XM)">
              <input className="input font-mono" placeholder="e.g. XM" value={mouldLabel} onChange={(e) => setMouldLabel(e.target.value)} />
            </Field>
            <Field label="Weight excl. Collar (g)">
              <input type="number" step="any" min="0" className="input font-mono" value={mouldWeightG} onChange={(e) => setMouldWeightG(e.target.value)} />
            </Field>
            <Field label="Volume excl. Collar (cm³)">
              <input type="number" step="any" min="0" className="input font-mono" value={mouldVolumeCm3} onChange={(e) => setMouldVolumeCm3(e.target.value)} />
            </Field>
          </div>
        )}
      </div>
    </Modal>
  )
}
