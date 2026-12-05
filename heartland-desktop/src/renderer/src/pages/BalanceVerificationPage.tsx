import { useEffect, useMemo, useState } from 'react'
import {
  Activity,
  AlertTriangle,
  CalendarPlus,
  CheckCircle2,
  ClipboardCheck,
  Download,
  FileSpreadsheet,
  Lock,
  Plus,
  RotateCcw,
  Scale,
  Table2
} from 'lucide-react'
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis
} from 'recharts'
import {
  BALANCE_DOC_META,
  BALANCE_MASS_SLOTS,
  BALANCE_STATUS_LABELS,
  type BalanceSheetDetail,
  type BalanceSheetStatus,
  type BalanceVerificationReadingRecord,
  type BalanceVerificationSheetRecord
} from '@shared/balance'
import { call } from '../api'
import { useAuth } from '../auth'
import { useLaboratory } from '../labProfile'
import { Alert, Field, Modal, PageHeader, Spinner, StatusBadge, fmtDate, useToast } from '../components/ui'
import { useAsync } from '../hooks'

const STATUS_TONE: Record<BalanceSheetStatus, 'amber' | 'blue' | 'green'> = {
  OPEN: 'amber',
  REVIEWED: 'blue',
  APPROVED: 'green'
}

const SHORT_MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC']

function shortTab(ym: string): string {
  const [y, m] = ym.split('-').map(Number)
  return `${SHORT_MONTHS[(m || 1) - 1] ?? ym} ${y || ''}`.trim()
}

function fmtStat(n: number | null | undefined, digits = 4): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return '—'
  return Number(n.toFixed(digits)).toString()
}

type EditableBalanceField =
  | 'reading_time'
  | 'temp_c'
  | 'initial_reading'
  | 'mass_50'
  | 'mass_100'
  | 'mass_200'
  | 'mass_2000'
  | 'mass_5000'
  | 'remarks'

function massSlotField(m: number): EditableBalanceField {
  if (m === 50) return 'mass_50'
  if (m === 100) return 'mass_100'
  if (m === 200) return 'mass_200'
  if (m === 2000) return 'mass_2000'
  return 'mass_5000'
}

function excelColLetter(zeroBased: number): string {
  let n = zeroBased + 1
  let s = ''
  while (n > 0) {
    const rem = (n - 1) % 26
    s = String.fromCharCode(65 + rem) + s
    n = Math.floor((n - 1) / 26)
  }
  return s
}

export function BalanceVerificationPage() {
  const { can } = useAuth()
  const { profile } = useLaboratory()
  const toast = useToast()
  const canRecord = can('balance.record')
  const canApprove = can('balance.approve')

  const [selectedBalance, setSelectedBalance] = useState<string>('')
  const [selectedSheetId, setSelectedSheetId] = useState<number | null>(null)
  const [subView, setSubView] = useState<'sheet' | 'card'>('sheet')
  const [showCreateModal, setShowCreateModal] = useState(false)
  const [exportBusy, setExportBusy] = useState<'sheetXlsx' | 'balXlsx' | 'pdf' | null>(null)

  const [editingCell, setEditingCell] = useState<{
    readingId: number
    field: EditableBalanceField
    val: string
  } | null>(null)
  const [savingCell, setSavingCell] = useState<string | null>(null)
  const [signOffRemarks, setSignOffRemarks] = useState('')
  const [signOffBusy, setSignOffBusy] = useState(false)

  const sheetsReq = useAsync(() => call<BalanceVerificationSheetRecord[]>('balance:sheets:list'), [])

  const balances = useMemo(() => {
    const set = new Set<string>()
    for (const s of sheetsReq.data ?? []) set.add(s.balance_name)
    return Array.from(set)
  }, [sheetsReq.data])

  useEffect(() => {
    if (balances.length === 0) return
    if (!selectedBalance || !balances.includes(selectedBalance)) {
      setSelectedBalance(balances[0])
    }
  }, [balances, selectedBalance])

  const sheetsForBalance = useMemo(() => {
    return [...(sheetsReq.data ?? [])]
      .filter((s) => !selectedBalance || s.balance_name === selectedBalance)
      .sort((a, b) => a.year_month.localeCompare(b.year_month))
  }, [sheetsReq.data, selectedBalance])

  useEffect(() => {
    if (sheetsForBalance.length === 0) return
    if (selectedSheetId === null || !sheetsForBalance.some((s) => s.id === selectedSheetId)) {
      setSelectedSheetId(sheetsForBalance[0].id)
    }
  }, [sheetsForBalance, selectedSheetId])

  const detailReq = useAsync(
    () =>
      selectedSheetId !== null
        ? call<BalanceSheetDetail>('balance:sheets:get', { sheetId: selectedSheetId })
        : Promise.resolve(null),
    [selectedSheetId]
  )

  useEffect(() => {
    if (detailReq.data?.sheet) {
      setSignOffRemarks(detailReq.data.sheet.remarks ?? '')
    }
  }, [detailReq.data?.sheet])

  const reloadAll = () => {
    sheetsReq.reload()
    detailReq.reload()
  }

  const handleExport = async (kind: 'sheetXlsx' | 'balXlsx' | 'pdf') => {
    setExportBusy(kind)
    try {
      const channel = kind === 'pdf' ? 'balance:exportPdf' : 'balance:exportXlsx'
      const payload =
        kind === 'balXlsx'
          ? { balanceName: selectedBalance || undefined }
          : { sheetId: selectedSheetId ?? undefined }
      const res = await call<{ saved: boolean; path?: string; sheetCount?: number; rowCount?: number }>(channel, payload)
      if (res.saved) {
        toast('success', `Exported ${res.rowCount ?? 0} verification row(s) to ${res.path}`)
      }
    } catch (e) {
      toast('error', (e as Error).message)
    } finally {
      setExportBusy(null)
    }
  }

  const saveCell = async (r: BalanceVerificationReadingRecord, field: EditableBalanceField, rawVal: string) => {
    setEditingCell(null)
    const sheet = detailReq.data?.sheet
    if (!sheet) return
    if (sheet.status === 'APPROVED') {
      toast('error', 'Approved balance sheet is locked. Reopen before editing.')
      return
    }
    const oldVal = r[field] === null || r[field] === undefined ? '' : String(r[field])
    if (rawVal.trim() === oldVal.trim()) return

    const next = {
      readingTime: r.reading_time,
      tempC: r.temp_c,
      initialReading: r.initial_reading,
      mass50: r.mass_50,
      mass100: r.mass_100,
      mass200: r.mass_200,
      mass2000: r.mass_2000,
      mass5000: r.mass_5000,
      remarks: r.remarks
    }

    if (field === 'reading_time') {
      next.readingTime = rawVal.trim() || null
    } else if (field === 'remarks') {
      next.remarks = rawVal.trim() || null
    } else {
      const t = rawVal.trim()
      if (t === '') {
        if (field === 'initial_reading') next.initialReading = 0
        else if (field === 'temp_c') next.tempC = null
        else if (field === 'mass_50') next.mass50 = null
        else if (field === 'mass_100') next.mass100 = null
        else if (field === 'mass_200') next.mass200 = null
        else if (field === 'mass_2000') next.mass2000 = null
        else if (field === 'mass_5000') next.mass5000 = null
      } else {
        const num = Number(t)
        if (!Number.isFinite(num)) {
          toast('error', `Invalid numeric entry for ${field}`)
          return
        }
        if (field === 'temp_c') next.tempC = num
        else if (field === 'initial_reading') next.initialReading = num
        else if (field === 'mass_50') next.mass50 = num
        else if (field === 'mass_100') next.mass100 = num
        else if (field === 'mass_200') next.mass200 = num
        else if (field === 'mass_2000') next.mass2000 = num
        else if (field === 'mass_5000') next.mass5000 = num
      }
    }

    setSavingCell(`${r.id}:${field}`)
    try {
      await call('balance:reading:upsert', {
        sheetId: sheet.id,
        readingDate: r.reading_date,
        ...next
      })
      toast('success', `Saved ${r.reading_date}`)
      reloadAll()
    } catch (e) {
      toast('error', (e as Error).message)
    } finally {
      setSavingCell(null)
    }
  }

  const handleSignOff = async (stage: 'PREPARE' | 'APPROVE' | 'REOPEN') => {
    const s = detailReq.data?.sheet
    if (!s) return
    setSignOffBusy(true)
    try {
      await call('balance:sheets:signOff', {
        sheetId: s.id,
        stage,
        remarks: signOffRemarks.trim() || undefined
      })
      toast(
        'success',
        stage === 'PREPARE'
          ? 'Marked prepared'
          : stage === 'APPROVE'
            ? 'Control card approved & locked'
            : 'Control card reopened'
      )
      reloadAll()
    } catch (e) {
      toast('error', (e as Error).message)
    } finally {
      setSignOffBusy(false)
    }
  }

  const detail = detailReq.data
  const sheet = detail?.sheet
  const stats = detail?.stats
  const readings = detail?.readings ?? []
  const locked = sheet?.status === 'APPROVED'

  const chartData = useMemo(() => {
    if (!stats) return []
    return readings
      .filter((r) => typeof r.total_g === 'number')
      .map((r) => ({
        day: r.reading_date.slice(8, 10),
        date: r.reading_date,
        total: r.total_g,
        avg: stats.average,
        wHigh: stats.warningHigh,
        wLow: stats.warningLow,
        aHigh: stats.alarmHigh,
        aLow: stats.alarmLow
      }))
  }, [readings, stats])

  const renderEditable = (
    r: BalanceVerificationReadingRecord,
    field: EditableBalanceField,
    isText = false
  ) => {
    const isEd = editingCell?.readingId === r.id && editingCell.field === field
    const isSav = savingCell === `${r.id}:${field}`
    const editable = canRecord && !locked
    const raw = r[field] === null || r[field] === undefined ? '' : String(r[field])

    if (isEd) {
      return (
        <input
          autoFocus
          type={isText ? 'text' : 'number'}
          step="any"
          className={`w-full border border-emerald-600 bg-white px-1.5 py-0.5 text-xs outline-none ${
            isText ? '' : 'text-right font-mono'
          }`}
          value={editingCell.val}
          onChange={(e) => setEditingCell({ readingId: r.id, field, val: e.target.value })}
          onBlur={() => void saveCell(r, field, editingCell.val)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') e.currentTarget.blur()
            else if (e.key === 'Escape') setEditingCell(null)
          }}
        />
      )
    }

    return (
      <div
        onClick={() => {
          if (editable) setEditingCell({ readingId: r.id, field, val: raw })
        }}
        title={editable ? 'Click to edit cell' : undefined}
        className={`min-h-[22px] px-1.5 py-0.5 ${isText ? 'text-left' : 'text-right font-mono'} ${
          editable ? 'cursor-text hover:bg-emerald-50/70' : ''
        } ${isSav ? 'opacity-50' : ''}`}
      >
        {raw === '' ? <span className="text-slate-300">—</span> : raw}
      </div>
    )
  }

  const activeMasses = sheet?.active_masses ?? [50, 100, 200]
  const colLetters = Array.from({ length: 6 + activeMasses.length }, (_, i) => excelColLetter(i))

  return (
    <div className="space-y-4">
      <PageHeader
        title="Balance Verification & Shewhart Control Cards"
        subtitle={`Procedures Manual (${BALANCE_DOC_META.docNo} & ${BALANCE_DOC_META.secondaryDocNo})`}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              className="btn-sm inline-flex items-center gap-1.5 rounded-lg border border-emerald-700 bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white shadow-sm hover:bg-emerald-700 disabled:opacity-50"
              disabled={!sheet || exportBusy !== null}
              onClick={() => void handleExport('sheetXlsx')}
            >
              <FileSpreadsheet className="h-4 w-4" />
              {exportBusy === 'sheetXlsx' ? 'Exporting…' : 'Export Month Excel (.xlsx)'}
            </button>
            <button
              type="button"
              className="btn-secondary btn-sm"
              disabled={!selectedBalance || exportBusy !== null}
              onClick={() => void handleExport('balXlsx')}
            >
              <FileSpreadsheet className="h-4 w-4 text-emerald-700" />
              {exportBusy === 'balXlsx' ? 'Exporting Balance…' : 'Export Balance Workbook (.xlsx)'}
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
              <button
                type="button"
                className="btn-primary btn-sm"
                onClick={() => setShowCreateModal(true)}
              >
                <Plus className="h-4 w-4" /> New Balance Sheet
              </button>
            )}
          </div>
        }
      />

      {/* Balance Selector Bar + View Mode Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2">
        <div className="flex flex-wrap items-center gap-1.5">
          {balances.map((b) => (
            <button
              key={b}
              type="button"
              onClick={() => setSelectedBalance(b)}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors ${
                selectedBalance === b
                  ? 'border-brand-600 bg-brand-50 text-brand-700'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              <Scale className="h-3.5 w-3.5" />
              {b}
            </button>
          ))}
        </div>

        <div className="inline-flex rounded-lg border border-slate-200 bg-slate-100 p-0.5 text-xs">
          <button
            type="button"
            onClick={() => setSubView('sheet')}
            className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 font-medium transition-colors ${
              subView === 'sheet' ? 'bg-white text-emerald-700 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Table2 className="h-3.5 w-3.5" /> Daily Verification Sheet (Excel)
          </button>
          <button
            type="button"
            onClick={() => setSubView('card')}
            className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 font-medium transition-colors ${
              subView === 'card' ? 'bg-white text-brand-700 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Activity className="h-3.5 w-3.5" /> Control Card (Chart & Limits)
          </button>
        </div>
      </div>

      {sheetsReq.error && <Alert>{sheetsReq.error}</Alert>}
      {detailReq.error && <Alert>{detailReq.error}</Alert>}

      {sheet && stats && (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-6">
          <div className="card p-3.5">
            <div className="text-xs text-slate-500">Nominal Total</div>
            <div className="mt-1 text-xl font-bold text-slate-900">{sheet.nominal_total_g} g</div>
            <div className="text-[11px] text-slate-500">
              {sheet.equipment_code || '—'} · Cal {sheet.calibration_mass_g}g
            </div>
          </div>

          <div className="card p-3.5">
            <div className="text-xs text-slate-500">Period Average</div>
            <div className="mt-1 text-xl font-bold text-slate-900">{fmtStat(stats.average, 3)} g</div>
            <div className="text-[11px] text-slate-500">{stats.count} day(s) recorded</div>
          </div>

          <div className="card p-3.5">
            <div className="text-xs text-slate-500">Std Dev (s)</div>
            <div className="mt-1 text-xl font-bold text-slate-900">{fmtStat(stats.stdDev, 4)} g</div>
            <div className="text-[11px] text-slate-500">2s={fmtStat(stats.twoSigma, 3)} · 3s={fmtStat(stats.threeSigma, 3)}</div>
          </div>

          <div className="card p-3.5">
            <div className="text-xs text-slate-500">Warning Limit (±2s)</div>
            <div className="mt-1 text-sm font-bold text-amber-700">
              {fmtStat(stats.warningLow, 2)} – {fmtStat(stats.warningHigh, 2)} g
            </div>
            <div className="text-[11px] text-slate-500">2 consecutive on same side</div>
          </div>

          <div className="card p-3.5">
            <div className="text-xs text-slate-500">Alarm Limit (±3s)</div>
            <div className="mt-1 text-sm font-bold text-red-700">
              {fmtStat(stats.alarmLow, 2)} – {fmtStat(stats.alarmHigh, 2)} g
            </div>
            <div className="text-[11px] text-slate-500">1 value beyond ±3s</div>
          </div>

          <div className="card p-3.5">
            <div className="flex items-center justify-between text-xs text-slate-500">
              <span>Rule Alerts & Status</span>
              {stats.violations.length > 0 ? (
                <AlertTriangle className="h-4 w-4 text-red-600" />
              ) : (
                <CheckCircle2 className="h-4 w-4 text-emerald-600" />
              )}
            </div>
            <div className={`mt-1 text-xl font-bold ${stats.violations.length > 0 ? 'text-red-700' : 'text-emerald-700'}`}>
              {stats.violations.length} Alert(s)
            </div>
            <div className="mt-0.5">
              <StatusBadge tone={STATUS_TONE[sheet.status]}>{BALANCE_STATUS_LABELS[sheet.status]}</StatusBadge>
            </div>
          </div>
        </div>
      )}

      {detailReq.loading && !detail && <Spinner />}

      {sheet && stats && subView === 'sheet' && (
        <div className="overflow-hidden rounded-lg border border-slate-300 bg-white shadow-sm">
          {/* HEL/F/15 C Controlled Header */}
          <div className="grid grid-cols-1 border-b border-slate-300 bg-slate-50 text-xs lg:grid-cols-12">
            <div className="border-b border-slate-300 px-3 py-2 lg:col-span-4 lg:border-b-0 lg:border-r">
              <div className="font-semibold text-slate-800">
                Verification of: {sheet.balance_name} ({sheet.equipment_code ?? '—'})
              </div>
              <div className="text-slate-600">
                Calibration Mass: {sheet.calibration_mass_g} {sheet.unit} · Month: {shortTab(sheet.year_month)}
              </div>
              <div className="text-[11px] text-slate-500">
                Corrective Rules: (1) Value beyond ±3s · (2) 2 consec. beyond ±2s · (3) 11 consec. same side
              </div>
            </div>
            <div className="flex flex-col justify-center border-b border-slate-300 px-3 py-2 text-center lg:col-span-5 lg:border-b-0 lg:border-r">
              <div className="text-sm font-bold tracking-wide text-slate-900">
                {(profile?.name || 'Laboratory').toUpperCase()}
              </div>
              <div className="text-xs font-semibold text-emerald-800">
                PROCEDURES MANUAL — SECTION: TEST FORMS · BALANCE VERIFICATION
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

          {/* Excel Verification Spreadsheet */}
          <div className="max-h-[58vh] overflow-auto">
            <table className="w-full min-w-[1040px] border-collapse text-xs text-slate-800">
              <thead className="sticky top-0 z-20">
                <tr className="bg-slate-200 text-[10px] font-semibold text-slate-600">
                  <th className="sticky left-0 z-30 w-10 border border-slate-300 bg-slate-200 px-1 py-0.5 text-center">
                    #
                  </th>
                  {colLetters.map((l) => (
                    <th key={l} className="border border-slate-300 bg-slate-200 px-1 py-0.5 text-center">
                      {l}
                    </th>
                  ))}
                </tr>
                <tr className="bg-[#1e3a5f] text-[11px] font-semibold text-white">
                  <th className="sticky left-0 z-30 border border-slate-400 bg-[#1e3a5f] px-1.5 py-1.5 text-center">
                    Row
                  </th>
                  <th className="w-28 border border-slate-400 px-2 py-1.5 text-left">DATE</th>
                  <th className="w-24 border border-slate-400 px-2 py-1.5 text-center">TIME</th>
                  <th className="w-20 border border-slate-400 px-2 py-1.5 text-right">TEMP (°C)</th>
                  <th className="w-20 border border-slate-400 px-2 py-1.5 text-right">INITIAL</th>
                  {activeMasses.map((m) => (
                    <th key={m} className="w-24 border border-slate-400 px-2 py-1.5 text-right">
                      {m} g
                    </th>
                  ))}
                  <th className="w-28 border border-slate-400 px-2 py-1.5 text-right">
                    TOTAL ({sheet.nominal_total_g}g)
                  </th>
                  <th className="min-w-[180px] border border-slate-400 px-2 py-1.5 text-left">
                    REMARKS / STATUS
                  </th>
                </tr>
              </thead>

              <tbody>
                {readings.map((r, idx) => {
                  const isAlarm = r.point_status === 'ALARM_3S'
                  const isWarn = r.point_status === 'WARNING_2S'
                  return (
                    <tr key={r.id} className={idx % 2 === 1 ? 'bg-slate-50/70' : 'bg-white'}>
                      <td className="sticky left-0 z-10 border border-slate-300 bg-slate-100 px-1.5 py-1 text-center font-mono text-[11px] text-slate-500">
                        {idx + 7}
                      </td>
                      <td className="border border-slate-300 px-2 py-0.5 font-mono font-medium text-slate-800">
                        {r.reading_date}
                      </td>
                      <td className="border border-slate-300 font-mono">{renderEditable(r, 'reading_time', true)}</td>
                      <td className="border border-slate-300">{renderEditable(r, 'temp_c')}</td>
                      <td className="border border-slate-300">{renderEditable(r, 'initial_reading')}</td>
                      {activeMasses.map((m) => (
                        <td key={m} className="border border-slate-300">
                          {renderEditable(r, massSlotField(m))}
                        </td>
                      ))}
                      <td
                        className={`border border-slate-300 px-2 py-0.5 text-right font-mono font-bold ${
                          isAlarm
                            ? 'bg-red-100 text-red-800'
                            : isWarn
                              ? 'bg-amber-100 text-amber-900'
                              : 'bg-slate-50 text-slate-900'
                        }`}
                      >
                        {r.total_g ?? '—'}
                      </td>
                      <td className="border border-slate-300">
                        <div className="flex items-center gap-1.5">
                          {isAlarm && (
                            <span className="ml-1 rounded bg-red-100 px-1.5 py-0.5 text-[10px] font-bold text-red-800">
                              ±3s ALARM
                            </span>
                          )}
                          {isWarn && (
                            <span className="ml-1 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-800">
                              ±2s WARN
                            </span>
                          )}
                          <div className="flex-1">{renderEditable(r, 'remarks', true)}</div>
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>

              <tfoot className="bg-slate-200 font-semibold text-slate-900">
                <tr>
                  <td className="sticky left-0 z-20 border border-slate-400 bg-slate-200 px-1.5 py-1 text-center font-mono text-[10px]">
                    fx
                  </td>
                  <td colSpan={3 + activeMasses.length} className="border border-slate-400 px-2 py-1 text-right">
                    Period Average (=AVERAGE) / Std Dev (=STDEV):
                  </td>
                  <td className="border border-slate-400 px-2 py-1 text-right font-mono">
                    {fmtStat(stats.average, 4)} / {fmtStat(stats.stdDev, 4)}
                  </td>
                  <td className="border border-slate-400 px-2 py-1 text-[11px] font-normal text-slate-600">
                    Excel Row Totals use `=SUM(...)`
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>

          {/* Bottom Month Sheet Tabs */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-300 bg-slate-100 px-3 py-1.5">
            <div className="flex flex-wrap items-center gap-1">
              {sheetsForBalance.map((s) => {
                const active = s.id === sheet.id
                return (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => setSelectedSheetId(s.id)}
                    className={`rounded-t border px-3 py-1 text-[11px] font-semibold transition-colors ${
                      active
                        ? 'border-emerald-600 bg-white text-emerald-800 shadow-sm'
                        : 'border-slate-300 bg-slate-200/70 text-slate-600 hover:bg-white'
                    }`}
                  >
                    {shortTab(s.year_month)}
                    {(s.violation_count ?? 0) > 0 && <span className="ml-1 text-[10px] text-red-600">•</span>}
                  </button>
                )
              })}
            </div>
            {canRecord && (
              <button type="button" onClick={() => setShowCreateModal(true)} className="btn-secondary btn-sm text-xs">
                <CalendarPlus className="h-3.5 w-3.5" /> New Month Sheet
              </button>
            )}
          </div>
        </div>
      )}

      {sheet && stats && subView === 'card' && (
        <div className="space-y-4">
          {/* Shewhart Control Chart */}
          <div className="card p-4">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">
                  Shewhart Control Chart — {sheet.balance_name} ({shortTab(sheet.year_month)})
                </h3>
                <p className="text-xs text-slate-500">
                  Average {fmtStat(stats.average, 4)} g · Warning ±2s [{fmtStat(stats.warningLow, 3)},{' '}
                  {fmtStat(stats.warningHigh, 3)}] · Alarm ±3s [{fmtStat(stats.alarmLow, 3)},{' '}
                  {fmtStat(stats.alarmHigh, 3)}]
                </p>
              </div>
            </div>
            <div className="h-72 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={chartData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="day" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} domain={['auto', 'auto']} />
                  <Tooltip />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                  {stats.average !== null && (
                    <ReferenceLine y={stats.average} stroke="#0f172a" strokeDasharray="3 3" label="Avg" />
                  )}
                  {stats.warningHigh !== null && (
                    <ReferenceLine y={stats.warningHigh} stroke="#d97706" strokeDasharray="4 4" label="+2s" />
                  )}
                  {stats.warningLow !== null && (
                    <ReferenceLine y={stats.warningLow} stroke="#d97706" strokeDasharray="4 4" label="-2s" />
                  )}
                  {stats.alarmHigh !== null && (
                    <ReferenceLine y={stats.alarmHigh} stroke="#dc2626" label="+3s" />
                  )}
                  {stats.alarmLow !== null && (
                    <ReferenceLine y={stats.alarmLow} stroke="#dc2626" label="-3s" />
                  )}
                  <Line type="monotone" dataKey="total" name="Measured Total (g)" stroke="#2563eb" strokeWidth={2} dot={{ r: 3 }} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Corrective Action Rule Violations */}
          <div className="card p-4">
            <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-600">
              HEL/F/15 C Corrective Action Rules Evaluation ({stats.violations.length} triggered)
            </h4>
            {stats.violations.length === 0 ? (
              <p className="text-xs text-emerald-700">
                All daily readings satisfy ±2s, ±3s and 11-point run stability rules.
              </p>
            ) : (
              <div className="space-y-1.5">
                {stats.violations.map((v, i) => (
                  <div
                    key={`${v.ruleCode}-${v.readingDate}-${i}`}
                    className={`rounded-lg border px-3 py-2 text-xs ${
                      v.severity === 'ALARM'
                        ? 'border-red-200 bg-red-50 text-red-900'
                        : 'border-amber-200 bg-amber-50 text-amber-900'
                    }`}
                  >
                    <strong>{v.ruleTitle}</strong> ({v.readingDate}): {v.detail}
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Control Card Table Mirror */}
          <div className="overflow-hidden rounded-lg border border-slate-300 bg-white shadow-sm">
            <div className="max-h-96 overflow-auto">
              <table className="w-full border-collapse text-xs">
                <thead className="sticky top-0 bg-[#1e3a5f] text-white">
                  <tr>
                    <th className="border border-slate-400 px-3 py-1.5 text-left">Date</th>
                    <th className="border border-slate-400 px-3 py-1.5 text-right">Values (g)</th>
                    <th className="border border-slate-400 px-3 py-1.5 text-right">Average</th>
                    <th className="border border-slate-400 px-3 py-1.5 text-right">Avg +2s</th>
                    <th className="border border-slate-400 px-3 py-1.5 text-right">Avg +3s</th>
                    <th className="border border-slate-400 px-3 py-1.5 text-right">Avg -2s</th>
                    <th className="border border-slate-400 px-3 py-1.5 text-right">Avg -3s</th>
                    <th className="border border-slate-400 px-3 py-1.5 text-center">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {readings.map((r, idx) => (
                    <tr key={r.id} className={idx % 2 === 1 ? 'bg-slate-50/70' : 'bg-white'}>
                      <td className="border border-slate-300 px-3 py-1 font-mono">{r.reading_date}</td>
                      <td className="border border-slate-300 px-3 py-1 text-right font-mono font-semibold">{r.total_g ?? '—'}</td>
                      <td className="border border-slate-300 px-3 py-1 text-right font-mono">{fmtStat(stats.average, 6)}</td>
                      <td className="border border-slate-300 px-3 py-1 text-right font-mono">{fmtStat(stats.warningHigh, 6)}</td>
                      <td className="border border-slate-300 px-3 py-1 text-right font-mono">{fmtStat(stats.alarmHigh, 6)}</td>
                      <td className="border border-slate-300 px-3 py-1 text-right font-mono">{fmtStat(stats.warningLow, 6)}</td>
                      <td className="border border-slate-300 px-3 py-1 text-right font-mono">{fmtStat(stats.alarmLow, 6)}</td>
                      <td className="border border-slate-300 px-3 py-1 text-center font-semibold">
                        <span
                          className={
                            r.point_status === 'ALARM_3S'
                              ? 'text-red-700'
                              : r.point_status === 'WARNING_2S'
                                ? 'text-amber-700'
                                : 'text-emerald-700'
                          }
                        >
                          {r.point_status ?? 'OK'}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Controlled Sign-Off Panel */}
      {sheet && (
        <div className="card p-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                HEL/F/15 C Verification Sign-Off ({sheet.balance_name} · {shortTab(sheet.year_month)})
              </h3>
              <p className="text-xs text-slate-500">Approval locks daily weight cells until explicitly reopened.</p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {canApprove && !locked && (
                <>
                  <button
                    type="button"
                    className="btn-secondary btn-sm"
                    disabled={signOffBusy}
                    onClick={() => void handleSignOff('PREPARE')}
                  >
                    <ClipboardCheck className="h-4 w-4" /> Mark Prepared
                  </button>
                  <button
                    type="button"
                    className="btn-primary btn-sm"
                    disabled={signOffBusy}
                    onClick={() => void handleSignOff('APPROVE')}
                  >
                    <Lock className="h-4 w-4" /> Review & Approve
                  </button>
                </>
              )}
              {canApprove && locked && (
                <button
                  type="button"
                  className="btn-secondary btn-sm"
                  disabled={signOffBusy}
                  onClick={() => void handleSignOff('REOPEN')}
                >
                  <RotateCcw className="h-4 w-4" /> Reopen Sheet
                </button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 lg:grid-cols-3">
            <Field label="Verification Remarks">
              <textarea
                rows={2}
                className="input"
                disabled={!canApprove || locked}
                value={signOffRemarks}
                onChange={(e) => setSignOffRemarks(e.target.value)}
              />
            </Field>
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs">
              <div className="font-semibold text-slate-600">Prepared by</div>
              <div className="mt-1 font-medium text-slate-900">{sheet.prepared_by_name ?? 'Pending'}</div>
              <div className="text-[11px] text-slate-500">{fmtDate(sheet.prepared_at)}</div>
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs">
              <div className="font-semibold text-slate-600">Review & Approve by</div>
              <div className="mt-1 font-medium text-slate-900">{sheet.approved_by_name ?? 'Pending'}</div>
              <div className="text-[11px] text-slate-500">{fmtDate(sheet.approved_at)}</div>
            </div>
          </div>
        </div>
      )}

      {showCreateModal && (
        <NewBalanceSheetModal
          defaultBalance={selectedBalance || '40KG BALANCE'}
          onClose={() => setShowCreateModal(false)}
          onCreated={(created) => {
            setShowCreateModal(false)
            setSelectedBalance(created.sheet.balance_name)
            setSelectedSheetId(created.sheet.id)
            sheetsReq.reload()
          }}
        />
      )}
    </div>
  )
}

function NewBalanceSheetModal({
  defaultBalance,
  onClose,
  onCreated
}: {
  defaultBalance: string
  onClose: () => void
  onCreated: (detail: BalanceSheetDetail) => void
}) {
  const toast = useToast()
  const [balanceName, setBalanceName] = useState(defaultBalance)
  const [equipmentCode, setEquipmentCode] = useState('HEL/LAB/BAL/002')
  const [calibrationMassG, setCalibrationMassG] = useState('40000')
  const [yearMonth, setYearMonth] = useState(new Date().toISOString().slice(0, 7))
  const [selectedMasses, setSelectedMasses] = useState<number[]>([50, 100, 200, 2000, 5000])
  const [populateDays, setPopulateDays] = useState(true)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)

  const toggleMass = (m: number) => {
    setSelectedMasses((prev) => (prev.includes(m) ? prev.filter((x) => x !== m) : [...prev, m]))
  }

  const submit = async () => {
    setErr(null)
    if (selectedMasses.length === 0) {
      setErr('Select at least one check weight slot')
      return
    }
    setBusy(true)
    try {
      const created = await call<BalanceSheetDetail>('balance:sheets:create', {
        balanceName: balanceName.trim(),
        equipmentCode: equipmentCode.trim() || null,
        calibrationMassG: Number(calibrationMassG),
        yearMonth,
        activeMasses: selectedMasses,
        populateDays
      })
      toast('success', `Created HEL/F/15 C sheet for ${balanceName} (${yearMonth})`)
      onCreated(created)
    } catch (e) {
      setErr((e as Error).message)
      setBusy(false)
    }
  }

  return (
    <Modal
      title="New Balance Verification & Control Card (HEL/F/15 C)"
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn-secondary" onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button type="button" className="btn-primary" onClick={() => void submit()} disabled={busy}>
            {busy ? 'Creating…' : 'Create Excel Sheet'}
          </button>
        </>
      }
    >
      <div className="space-y-3">
        {err && <Alert>{err}</Alert>}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label="Verification of (Balance Name)">
            <input className="input" value={balanceName} onChange={(e) => setBalanceName(e.target.value)} />
          </Field>
          <Field label="Identification No.">
            <input className="input" value={equipmentCode} onChange={(e) => setEquipmentCode(e.target.value)} />
          </Field>
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label="Calibration Mass Capacity (g)">
            <input
              type="number"
              className="input"
              value={calibrationMassG}
              onChange={(e) => setCalibrationMassG(e.target.value)}
            />
          </Field>
          <Field label="Month (YYYY-MM)">
            <input type="month" className="input" value={yearMonth} onChange={(e) => setYearMonth(e.target.value)} />
          </Field>
        </div>
        <Field label="Active Check Weight Columns">
          <div className="flex flex-wrap gap-2 pt-1">
            {BALANCE_MASS_SLOTS.map((m) => (
              <label key={m} className="inline-flex cursor-pointer items-center gap-1.5 rounded border border-slate-200 px-2.5 py-1 text-xs">
                <input
                  type="checkbox"
                  checked={selectedMasses.includes(m)}
                  onChange={() => toggleMass(m)}
                />
                {m} g
              </label>
            ))}
          </div>
        </Field>
        <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-700">
          <input type="checkbox" checked={populateDays} onChange={(e) => setPopulateDays(e.target.checked)} />
          Pre-populate all calendar days of the month as editable Excel rows
        </label>
      </div>
    </Modal>
  )
}
