import { useEffect, useMemo, useState } from 'react'
import {
  AlertTriangle,
  CalendarPlus,
  CheckCircle2,
  ClipboardCheck,
  Download,
  FileSpreadsheet,
  LineChart as LineChartIcon,
  Lock,
  Plus,
  RotateCcw,
  Thermometer
} from 'lucide-react'
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis
} from 'recharts'
import {
  ENV_DOC_META,
  ENV_STATUS_LABELS,
  type EnvMonitoringReadingRecord,
  type EnvMonitoringSheetRecord,
  type EnvSheetDetail,
  type EnvSheetStatus
} from '@shared/environment'
import { call } from '../api'
import { useAuth } from '../auth'
import { Alert, Field, Modal, PageHeader, Spinner, StatusBadge, fmtDate, useToast } from '../components/ui'
import { useAsync } from '../hooks'

const STATUS_TONE: Record<EnvSheetStatus, 'amber' | 'blue' | 'green'> = {
  OPEN: 'amber',
  REVIEWED: 'blue',
  APPROVED: 'green'
}

const MONTH_LABELS = [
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

const SHORT_MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC']

function monthTitle(ym: string): string {
  const [y, m] = ym.split('-').map(Number)
  return `${MONTH_LABELS[(m || 1) - 1] ?? ym} ${y || ''}`.trim()
}

function shortTab(ym: string): string {
  const [y, m] = ym.split('-').map(Number)
  return `${SHORT_MONTHS[(m || 1) - 1] ?? ym} ${y || ''}`.trim()
}

type ReadingField =
  | 'temp_0900'
  | 'humidity_0900'
  | 'temp_1530'
  | 'humidity_1530'
  | 'min_temp'
  | 'min_humidity'
  | 'max_temp'
  | 'max_humidity'
  | 'remarks'

const LETTERS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J', 'K']

export function EnvironmentMonitoringPage() {
  const { can } = useAuth()
  const toast = useToast()
  const canRecord = can('environment.record')
  const canApprove = can('environment.approve')

  const [selectedSheetId, setSelectedSheetId] = useState<number | null>(null)
  const [showChart, setShowChart] = useState(false)
  const [showCreateModal, setShowCreateModal] = useState(false)
  const [exportBusy, setExportBusy] = useState<'monthXlsx' | 'allXlsx' | 'pdf' | null>(null)

  const [editingCell, setEditingCell] = useState<{
    readingId: number
    field: ReadingField
    val: string
  } | null>(null)
  const [savingCell, setSavingCell] = useState<string | null>(null)

  // Limits & remarks local form synced with active sheet
  const [tempMin, setTempMin] = useState('18')
  const [tempMax, setTempMax] = useState('30')
  const [humMin, setHumMin] = useState('40')
  const [humMax, setHumMax] = useState('85')
  const [accRemarks, setAccRemarks] = useState('')
  const [metaBusy, setMetaBusy] = useState(false)

  const sheetsReq = useAsync(() => call<EnvMonitoringSheetRecord[]>('env:sheets:list'), [])

  useEffect(() => {
    const list = sheetsReq.data
    if (!list || list.length === 0) return
    if (selectedSheetId === null || !list.some((s) => s.id === selectedSheetId)) {
      setSelectedSheetId(list[0].id)
    }
  }, [sheetsReq.data, selectedSheetId])

  const detailReq = useAsync(
    () =>
      selectedSheetId !== null
        ? call<EnvSheetDetail>('env:sheets:get', { sheetId: selectedSheetId })
        : Promise.resolve(null),
    [selectedSheetId]
  )

  useEffect(() => {
    const s = detailReq.data?.sheet
    if (!s) return
    setTempMin(String(s.temp_min_c))
    setTempMax(String(s.temp_max_c))
    setHumMin(String(s.humidity_min_pct))
    setHumMax(String(s.humidity_max_pct))
    setAccRemarks(s.acceptance_remarks ?? '')
  }, [detailReq.data?.sheet])

  const reloadAll = () => {
    sheetsReq.reload()
    detailReq.reload()
  }

  const handleExport = async (kind: 'monthXlsx' | 'allXlsx' | 'pdf') => {
    if (!selectedSheetId && kind !== 'allXlsx') return
    setExportBusy(kind)
    try {
      const channel = kind === 'pdf' ? 'env:exportPdf' : 'env:exportXlsx'
      const res = await call<{ saved: boolean; path?: string; sheetCount?: number; rowCount?: number }>(channel, {
        sheetId: kind === 'allXlsx' ? undefined : selectedSheetId ?? undefined,
        allMonths: kind === 'allXlsx'
      })
      if (res.saved) {
        toast('success', `Exported ${res.sheetCount ?? 1} sheet(s) (${res.rowCount ?? 0} rows) to ${res.path}`)
      }
    } catch (e) {
      toast('error', (e as Error).message)
    } finally {
      setExportBusy(null)
    }
  }

  const saveReadingCell = async (r: EnvMonitoringReadingRecord, field: ReadingField, rawVal: string) => {
    setEditingCell(null)
    const sheet = detailReq.data?.sheet
    if (!sheet) return
    if (sheet.status === 'APPROVED') {
      toast('error', 'Sheet is approved and locked. Reopen it to edit readings.')
      return
    }

    const oldVal = r[field] === null || r[field] === undefined ? '' : String(r[field])
    if (rawVal.trim() === oldVal.trim()) return

    const parseOptNum = (txt: string, label: string, maxVal: number): number | null | 'ERR' => {
      const t = txt.trim()
      if (!t) return null
      const n = Number(t)
      if (!Number.isFinite(n) || n < -20 || n > maxVal) {
        toast('error', `Invalid value for ${label}`)
        return 'ERR'
      }
      return n
    }

    const next = {
      temp0900: r.temp_0900,
      humidity0900: r.humidity_0900,
      temp1530: r.temp_1530,
      humidity1530: r.humidity_1530,
      minTemp: r.min_temp,
      minHumidity: r.min_humidity,
      maxTemp: r.max_temp,
      maxHumidity: r.max_humidity,
      remarks: r.remarks
    }

    if (field === 'remarks') {
      next.remarks = rawVal.trim() || null
    } else {
      const isHum = field.includes('humidity')
      const parsed = parseOptNum(rawVal, field, isHum ? 100 : 80)
      if (parsed === 'ERR') return
      if (field === 'temp_0900') next.temp0900 = parsed
      if (field === 'humidity_0900') next.humidity0900 = parsed
      if (field === 'temp_1530') next.temp1530 = parsed
      if (field === 'humidity_1530') next.humidity1530 = parsed
      if (field === 'min_temp') next.minTemp = parsed
      if (field === 'min_humidity') next.minHumidity = parsed
      if (field === 'max_temp') next.maxTemp = parsed
      if (field === 'max_humidity') next.maxHumidity = parsed
    }

    const key = `${r.id}:${field}`
    setSavingCell(key)
    try {
      await call('env:reading:upsert', {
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

  const handleSaveMeta = async () => {
    const s = detailReq.data?.sheet
    if (!s) return
    setMetaBusy(true)
    try {
      await call('env:sheets:updateMeta', {
        sheetId: s.id,
        tempMinC: Number(tempMin),
        tempMaxC: Number(tempMax),
        humidityMinPct: Number(humMin),
        humidityMaxPct: Number(humMax),
        acceptanceRemarks: accRemarks.trim(),
        equipmentCode: s.equipment_code
      })
      toast('success', 'Saved acceptance criteria and limits')
      reloadAll()
    } catch (e) {
      toast('error', (e as Error).message)
    } finally {
      setMetaBusy(false)
    }
  }

  const handleSignOff = async (stage: 'REVIEW' | 'APPROVE' | 'REOPEN') => {
    const s = detailReq.data?.sheet
    if (!s) return
    setMetaBusy(true)
    try {
      await call('env:sheets:signOff', {
        sheetId: s.id,
        stage,
        remarks: accRemarks.trim() || undefined
      })
      toast(
        'success',
        stage === 'REVIEW'
          ? 'Marked reviewed by Quality Manager'
          : stage === 'APPROVE'
            ? 'Sheet approved by Technical Manager'
            : 'Sheet reopened for editing'
      )
      reloadAll()
    } catch (e) {
      toast('error', (e as Error).message)
    } finally {
      setMetaBusy(false)
    }
  }

  const detail = detailReq.data
  const sheet = detail?.sheet
  const stats = detail?.stats
  const readings = detail?.readings ?? []
  const locked = sheet?.status === 'APPROVED'

  const chartData = useMemo(
    () =>
      readings.map((r) => ({
        day: r.reading_date.slice(8, 10),
        temp0900: r.temp_0900,
        temp1530: r.temp_1530,
        hum0900: r.humidity_0900,
        hum1530: r.humidity_1530
      })),
    [readings]
  )

  const orderedSheets = useMemo(
    () => [...(sheetsReq.data ?? [])].sort((a, b) => a.year_month.localeCompare(b.year_month)),
    [sheetsReq.data]
  )

  const renderCell = (r: EnvMonitoringReadingRecord, field: ReadingField, bad?: boolean) => {
    const isEd = editingCell?.readingId === r.id && editingCell.field === field
    const isSav = savingCell === `${r.id}:${field}`
    const editable = canRecord && !locked
    const raw = r[field] === null || r[field] === undefined ? '' : String(r[field])

    if (isEd) {
      return (
        <input
          autoFocus
          type={field === 'remarks' ? 'text' : 'number'}
          step="any"
          className={`w-full border border-emerald-600 bg-white px-1.5 py-0.5 text-xs outline-none ${
            field === 'remarks' ? '' : 'text-right font-mono'
          }`}
          value={editingCell.val}
          onChange={(e) => setEditingCell({ readingId: r.id, field, val: e.target.value })}
          onBlur={() => void saveReadingCell(r, field, editingCell.val)}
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
        title={editable ? 'Click to edit cell' : locked ? 'Approved sheet is locked' : undefined}
        className={`min-h-[22px] px-1.5 py-0.5 ${field === 'remarks' ? 'text-left' : 'text-right font-mono'} ${
          editable ? 'cursor-text hover:bg-emerald-50/70' : ''
        } ${bad ? 'bg-red-50 font-semibold text-red-700' : ''} ${isSav ? 'opacity-50' : ''}`}
      >
        {raw === '' ? <span className="text-slate-300">—</span> : raw}
      </div>
    )
  }

  return (
    <div className="space-y-4">
      <PageHeader
        title="Temperature & Humidity Monitoring"
        subtitle={`Controlled Environmental Log (${ENV_DOC_META.docNo} & ${ENV_DOC_META.secondaryDocNo})`}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              className="btn-secondary btn-sm"
              onClick={() => setShowChart((v) => !v)}
            >
              <LineChartIcon className="h-4 w-4" />
              {showChart ? 'Hide Trend Chart' : 'Show Trend Chart'}
            </button>
            <button
              type="button"
              className="btn-sm inline-flex items-center gap-1.5 rounded-lg border border-emerald-700 bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white shadow-sm hover:bg-emerald-700 disabled:opacity-50"
              disabled={!sheet || exportBusy !== null}
              onClick={() => void handleExport('monthXlsx')}
            >
              <FileSpreadsheet className="h-4 w-4" />
              {exportBusy === 'monthXlsx' ? 'Exporting…' : 'Export Month Excel (.xlsx)'}
            </button>
            <button
              type="button"
              className="btn-secondary btn-sm"
              disabled={orderedSheets.length === 0 || exportBusy !== null}
              onClick={() => void handleExport('allXlsx')}
            >
              <FileSpreadsheet className="h-4 w-4 text-emerald-700" />
              {exportBusy === 'allXlsx' ? 'Exporting All…' : 'Export All Months (.xlsx)'}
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
                <Plus className="h-4 w-4" /> New Month Sheet
              </button>
            )}
          </div>
        }
      />

      {sheetsReq.error && <Alert>{sheetsReq.error}</Alert>}
      {detailReq.error && <Alert>{detailReq.error}</Alert>}

      {sheet && stats && (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-6">
          <div className="card p-3.5">
            <div className="flex items-center justify-between text-xs text-slate-500">
              <span>Period Days</span>
              <Thermometer className="h-4 w-4 text-brand-600" />
            </div>
            <div className="mt-1 text-2xl font-bold text-slate-900">{stats.daysTotal}</div>
            <div className="text-[11px] text-slate-500">{monthTitle(sheet.year_month)}</div>
          </div>

          <div className="card p-3.5">
            <div className="text-xs text-slate-500">09:00 AM Avg</div>
            <div className="mt-1 text-xl font-bold text-slate-900">
              {stats.temp0900.average ?? '—'} °C
            </div>
            <div className="text-[11px] text-slate-500">RH Avg: {stats.humidity0900.average ?? '—'} %</div>
          </div>

          <div className="card p-3.5">
            <div className="text-xs text-slate-500">15:30 PM Avg</div>
            <div className="mt-1 text-xl font-bold text-slate-900">
              {stats.temp1530.average ?? '—'} °C
            </div>
            <div className="text-[11px] text-slate-500">RH Avg: {stats.humidity1530.average ?? '—'} %</div>
          </div>

          <div className="card p-3.5">
            <div className="text-xs text-slate-500">Observed Range</div>
            <div className="mt-1 text-xl font-bold text-slate-900">
              {stats.minTemp.min ?? '—'} – {stats.maxTemp.max ?? '—'} °C
            </div>
            <div className="text-[11px] text-slate-500">
              Limits: {sheet.temp_min_c}–{sheet.temp_max_c} °C · {sheet.humidity_min_pct}–{sheet.humidity_max_pct}%
            </div>
          </div>

          <div className="card p-3.5">
            <div className="flex items-center justify-between text-xs text-slate-500">
              <span>Out-of-Range Days</span>
              <AlertTriangle className="h-4 w-4 text-red-600" />
            </div>
            <div className={`mt-1 text-2xl font-bold ${stats.outOfRangeDays > 0 ? 'text-red-700' : 'text-emerald-700'}`}>
              {stats.outOfRangeDays}
            </div>
            <div className="text-[11px] text-slate-500">Breaches vs acceptance criteria</div>
          </div>

          <div className="card p-3.5">
            <div className="flex items-center justify-between text-xs text-slate-500">
              <span>Form Status</span>
              {locked ? <Lock className="h-4 w-4 text-emerald-600" /> : <ClipboardCheck className="h-4 w-4 text-amber-600" />}
            </div>
            <div className="mt-1.5">
              <StatusBadge tone={STATUS_TONE[sheet.status]}>{ENV_STATUS_LABELS[sheet.status]}</StatusBadge>
            </div>
            <div className="mt-1 text-[11px] text-slate-500">{sheet.equipment_code || 'HEL/LAB/HUM/001'}</div>
          </div>
        </div>
      )}

      {showChart && readings.length > 0 && (
        <div className="card p-4">
          <div className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-600">
            Daily Temperature (°C) & Relative Humidity (%) Trend — {sheet ? monthTitle(sheet.year_month) : ''}
          </div>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={chartData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="day" tick={{ fontSize: 11 }} />
                <YAxis yAxisId="t" tick={{ fontSize: 11 }} domain={['auto', 'auto']} />
                <YAxis yAxisId="h" orientation="right" tick={{ fontSize: 11 }} domain={[0, 100]} />
                <Tooltip />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Line yAxisId="t" type="monotone" dataKey="temp0900" name="09:00 Temp (°C)" stroke="#2563eb" dot={false} />
                <Line yAxisId="t" type="monotone" dataKey="temp1530" name="15:30 Temp (°C)" stroke="#dc2626" dot={false} />
                <Line yAxisId="h" type="monotone" dataKey="hum0900" name="09:00 RH (%)" stroke="#059669" dot={false} strokeDasharray="4 2" />
                <Line yAxisId="h" type="monotone" dataKey="hum1530" name="15:30 RH (%)" stroke="#d97706" dot={false} strokeDasharray="4 2" />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}

      {detailReq.loading && !detail && <Spinner />}

      {sheet && stats && (
        <div className="overflow-hidden rounded-lg border border-slate-300 bg-white shadow-sm">
          {/* HEL/F/20a Controlled Form Header */}
          <div className="grid grid-cols-1 border-b border-slate-300 bg-slate-50 text-xs lg:grid-cols-12">
            <div className="border-b border-slate-300 px-3 py-2 lg:col-span-3 lg:border-b-0 lg:border-r">
              <div className="font-semibold text-slate-700">PROCEDURES MANUAL</div>
              <div className="text-slate-500">Location: {sheet.location_name}</div>
              <div className="text-slate-500">Sensor: {sheet.equipment_code || 'HEL/LAB/HUM/001'}</div>
            </div>
            <div className="flex flex-col justify-center border-b border-slate-300 px-3 py-2 text-center lg:col-span-6 lg:border-b-0 lg:border-r">
              <div className="text-sm font-bold tracking-wide text-slate-900">
                HEARTLAND ENGINEERING SERVICES — LABORATORY
              </div>
              <div className="text-xs font-semibold text-emerald-800">
                TEMPERATURE AND HUMIDITY MONITORING FORM — MONTH: {monthTitle(sheet.year_month)}
              </div>
            </div>
            <div className="grid grid-cols-2 gap-x-2 px-3 py-2 lg:col-span-3">
              <span className="font-semibold text-slate-600">Document No:</span>
              <span className="font-mono font-bold text-slate-900">{sheet.doc_no}</span>
              <span className="font-semibold text-slate-600">Rev / Issue:</span>
              <span className="font-mono text-slate-800">
                Rev.{sheet.rev_no} / Issue {sheet.issue_no}
              </span>
              <span className="font-semibold text-slate-600">Eff / Rev Date:</span>
              <span className="font-mono text-slate-800">
                {sheet.effective_date} → {sheet.revision_date}
              </span>
            </div>
          </div>

          {/* Excel Spreadsheet Grid */}
          <div className="max-h-[58vh] overflow-auto">
            <table className="w-full min-w-[1180px] border-collapse text-xs text-slate-800">
              <thead className="sticky top-0 z-20">
                <tr className="bg-slate-200 text-[10px] font-semibold text-slate-600">
                  <th className="sticky left-0 z-30 w-10 border border-slate-300 bg-slate-200 px-1 py-0.5 text-center">
                    #
                  </th>
                  {LETTERS.map((l) => (
                    <th key={l} className="border border-slate-300 bg-slate-200 px-1 py-0.5 text-center">
                      {l}
                    </th>
                  ))}
                </tr>
                <tr className="bg-[#1e3a5f] text-[11px] font-semibold text-white">
                  <th rowSpan={2} className="sticky left-0 z-30 border border-slate-400 bg-[#1e3a5f] px-1.5 py-1 text-center">
                    Row
                  </th>
                  <th rowSpan={2} className="w-28 border border-slate-400 px-2 py-1 text-left">
                    DATE
                  </th>
                  <th colSpan={2} className="border border-slate-400 px-2 py-1 text-center">
                    09:00 AM
                  </th>
                  <th colSpan={2} className="border border-slate-400 px-2 py-1 text-center">
                    15:30 PM
                  </th>
                  <th colSpan={2} className="border border-slate-400 px-2 py-1 text-center">
                    MIN (HEL/F/03 a)
                  </th>
                  <th colSpan={2} className="border border-slate-400 px-2 py-1 text-center">
                    MAX (HEL/F/03 a)
                  </th>
                  <th rowSpan={2} className="w-24 border border-slate-400 px-2 py-1 text-center">
                    Compliance
                  </th>
                  <th rowSpan={2} className="min-w-[180px] border border-slate-400 px-2 py-1 text-left">
                    Remarks
                  </th>
                </tr>
                <tr className="bg-[#274973] text-[10px] font-semibold text-slate-100">
                  <th className="w-20 border border-slate-400 px-1.5 py-1 text-right">Temp (°C)</th>
                  <th className="w-24 border border-slate-400 px-1.5 py-1 text-right">Humidity (%)</th>
                  <th className="w-20 border border-slate-400 px-1.5 py-1 text-right">Temp (°C)</th>
                  <th className="w-24 border border-slate-400 px-1.5 py-1 text-right">Humidity (%)</th>
                  <th className="w-20 border border-slate-400 px-1.5 py-1 text-right">Temp (°C)</th>
                  <th className="w-24 border border-slate-400 px-1.5 py-1 text-right">Humidity (%)</th>
                  <th className="w-20 border border-slate-400 px-1.5 py-1 text-right">Temp (°C)</th>
                  <th className="w-24 border border-slate-400 px-1.5 py-1 text-right">Humidity (%)</th>
                </tr>
              </thead>

              <tbody>
                {readings.map((r, idx) => {
                  const badT = (v: number | null) => v !== null && (v < sheet.temp_min_c || v > sheet.temp_max_c)
                  const badH = (v: number | null) => v !== null && (v < sheet.humidity_min_pct || v > sheet.humidity_max_pct)
                  const anyBad =
                    badT(r.temp_0900) ||
                    badH(r.humidity_0900) ||
                    badT(r.temp_1530) ||
                    badH(r.humidity_1530) ||
                    badT(r.min_temp) ||
                    badH(r.min_humidity) ||
                    badT(r.max_temp) ||
                    badH(r.max_humidity)

                  return (
                    <tr key={r.id} className={idx % 2 === 1 ? 'bg-slate-50/70' : 'bg-white'}>
                      <td className="sticky left-0 z-10 border border-slate-300 bg-slate-100 px-1.5 py-1 text-center font-mono text-[11px] text-slate-500">
                        {idx + 8}
                      </td>
                      <td className="border border-slate-300 px-2 py-0.5 font-mono font-medium text-slate-800">
                        {r.reading_date}
                      </td>
                      <td className="border border-slate-300">{renderCell(r, 'temp_0900', badT(r.temp_0900))}</td>
                      <td className="border border-slate-300">{renderCell(r, 'humidity_0900', badH(r.humidity_0900))}</td>
                      <td className="border border-slate-300">{renderCell(r, 'temp_1530', badT(r.temp_1530))}</td>
                      <td className="border border-slate-300">{renderCell(r, 'humidity_1530', badH(r.humidity_1530))}</td>
                      <td className="border border-slate-300">{renderCell(r, 'min_temp', badT(r.min_temp))}</td>
                      <td className="border border-slate-300">{renderCell(r, 'min_humidity', badH(r.min_humidity))}</td>
                      <td className="border border-slate-300">{renderCell(r, 'max_temp', badT(r.max_temp))}</td>
                      <td className="border border-slate-300">{renderCell(r, 'max_humidity', badH(r.max_humidity))}</td>
                      <td className="border border-slate-300 px-1.5 py-0.5 text-center">
                        {anyBad ? (
                          <span className="inline-block rounded bg-red-100 px-1.5 py-0.5 text-[10px] font-semibold text-red-800">
                            OUT OF RANGE
                          </span>
                        ) : (
                          <span className="inline-block rounded bg-emerald-50 px-1.5 py-0.5 text-[10px] font-medium text-emerald-700">
                            OK
                          </span>
                        )}
                      </td>
                      <td className="border border-slate-300">{renderCell(r, 'remarks')}</td>
                    </tr>
                  )
                })}
              </tbody>

              {/* Statistical Summary Footer Rows (=AVERAGE, =STDEV, =MIN, =MAX) */}
              <tfoot className="bg-slate-200 font-semibold text-slate-900">
                {(
                  [
                    { label: 'Average =', pick: (c: typeof stats.temp0900) => c.average },
                    { label: 'St. Dev. =', pick: (c: typeof stats.temp0900) => c.stDev },
                    { label: 'Period Min =', pick: (c: typeof stats.temp0900) => c.min },
                    { label: 'Period Max =', pick: (c: typeof stats.temp0900) => c.max }
                  ] as const
                ).map((rowSpec, sIdx) => (
                  <tr key={rowSpec.label}>
                    <td className="sticky left-0 z-20 border border-slate-400 bg-slate-200 px-1.5 py-1 text-center font-mono text-[10px]">
                      fx
                    </td>
                    <td className="border border-slate-400 px-2 py-1">{rowSpec.label}</td>
                    {[
                      stats.temp0900,
                      stats.humidity0900,
                      stats.temp1530,
                      stats.humidity1530,
                      stats.minTemp,
                      stats.minHumidity,
                      stats.maxTemp,
                      stats.maxHumidity
                    ].map((cs, i) => (
                      <td key={i} className="border border-slate-400 px-1.5 py-1 text-right font-mono">
                        {rowSpec.pick(cs) ?? '—'}
                      </td>
                    ))}
                    <td className="border border-slate-400 px-1.5 py-1 text-center text-[10px]">
                      {sIdx === 0 ? `${stats.outOfRangeDays} alert(s)` : ''}
                    </td>
                    <td className="border border-slate-400 px-1.5 py-1 text-[10px] font-normal text-slate-600">
                      {sIdx === 0 ? `Excel =AVERAGE(), =STDEV(), =MIN(), =MAX()` : ''}
                    </td>
                  </tr>
                ))}
              </tfoot>
            </table>
          </div>

          {/* Bottom Excel Month Sheet Tabs */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-300 bg-slate-100 px-3 py-1.5">
            <div className="flex flex-wrap items-center gap-1">
              {orderedSheets.map((s) => {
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
                    {(s.out_of_range_count ?? 0) > 0 && (
                      <span className="ml-1 text-[10px] text-red-600">•</span>
                    )}
                  </button>
                )
              })}
            </div>
            {canRecord && (
              <button
                type="button"
                onClick={() => setShowCreateModal(true)}
                className="btn-secondary btn-sm text-xs"
              >
                <CalendarPlus className="h-3.5 w-3.5" /> New Month Sheet
              </button>
            )}
          </div>
        </div>
      )}

      {/* Acceptance Criteria & HEL/F/20a Sign-Off Panel */}
      {sheet && (
        <div className="card p-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                Acceptance Criteria & Controlled Sign-Off ({monthTitle(sheet.year_month)})
              </h3>
              <p className="text-xs text-slate-500">
                Approval locks daily cells against editing until explicitly reopened.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {canApprove && !locked && (
                <>
                  <button
                    type="button"
                    className="btn-secondary btn-sm"
                    disabled={metaBusy}
                    onClick={() => void handleSaveMeta()}
                  >
                    Save Limits & Remarks
                  </button>
                  <button
                    type="button"
                    className="btn-secondary btn-sm"
                    disabled={metaBusy}
                    onClick={() => void handleSignOff('REVIEW')}
                  >
                    <ClipboardCheck className="h-4 w-4" /> Mark Reviewed (QM)
                  </button>
                  <button
                    type="button"
                    className="btn-primary btn-sm"
                    disabled={metaBusy}
                    onClick={() => void handleSignOff('APPROVE')}
                  >
                    <CheckCircle2 className="h-4 w-4" /> Approve Sheet (TM)
                  </button>
                </>
              )}
              {canApprove && locked && (
                <button
                  type="button"
                  className="btn-secondary btn-sm"
                  disabled={metaBusy}
                  onClick={() => void handleSignOff('REOPEN')}
                >
                  <RotateCcw className="h-4 w-4" /> Reopen Sheet
                </button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Field label="Temp Min (°C)">
              <input
                type="number"
                step="any"
                className="input"
                disabled={!canApprove || locked}
                value={tempMin}
                onChange={(e) => setTempMin(e.target.value)}
              />
            </Field>
            <Field label="Temp Max (°C)">
              <input
                type="number"
                step="any"
                className="input"
                disabled={!canApprove || locked}
                value={tempMax}
                onChange={(e) => setTempMax(e.target.value)}
              />
            </Field>
            <Field label="Humidity Min (%)">
              <input
                type="number"
                step="any"
                className="input"
                disabled={!canApprove || locked}
                value={humMin}
                onChange={(e) => setHumMin(e.target.value)}
              />
            </Field>
            <Field label="Humidity Max (%)">
              <input
                type="number"
                step="any"
                className="input"
                disabled={!canApprove || locked}
                value={humMax}
                onChange={(e) => setHumMax(e.target.value)}
              />
            </Field>
          </div>

          <div className="mt-3 grid grid-cols-1 gap-3 lg:grid-cols-3">
            <div className="lg:col-span-1">
              <Field label="Remarks on Acceptance Criteria">
                <textarea
                  rows={2}
                  className="input"
                  disabled={!canApprove || locked}
                  value={accRemarks}
                  onChange={(e) => setAccRemarks(e.target.value)}
                />
              </Field>
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs">
              <div className="font-semibold text-slate-600">Reviewed by: Quality Manager</div>
              <div className="mt-1 font-medium text-slate-900">
                {sheet.reviewed_by_name ?? 'Pending Review'}
              </div>
              <div className="text-[11px] text-slate-500">{fmtDate(sheet.reviewed_at)}</div>
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs">
              <div className="font-semibold text-slate-600">Approved by: Technical Manager</div>
              <div className="mt-1 font-medium text-slate-900">
                {sheet.approved_by_name ?? 'Pending Approval'}
              </div>
              <div className="text-[11px] text-slate-500">{fmtDate(sheet.approved_at)}</div>
            </div>
          </div>
        </div>
      )}

      {showCreateModal && (
        <NewMonthSheetModal
          onClose={() => setShowCreateModal(false)}
          onCreated={(newSheet) => {
            setShowCreateModal(false)
            setSelectedSheetId(newSheet.sheet.id)
            sheetsReq.reload()
          }}
        />
      )}
    </div>
  )
}

function NewMonthSheetModal({
  onClose,
  onCreated
}: {
  onClose: () => void
  onCreated: (detail: EnvSheetDetail) => void
}) {
  const toast = useToast()
  const [yearMonth, setYearMonth] = useState(new Date().toISOString().slice(0, 7))
  const [locationName, setLocationName] = useState('MAIN LABORATORY')
  const [equipmentCode, setEquipmentCode] = useState('HEL/LAB/HUM/001')
  const [tempMin, setTempMin] = useState('18')
  const [tempMax, setTempMax] = useState('30')
  const [humMin, setHumMin] = useState('40')
  const [humMax, setHumMax] = useState('85')
  const [populateDays, setPopulateDays] = useState(true)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)

  const submit = async () => {
    setErr(null)
    setBusy(true)
    try {
      const created = await call<EnvSheetDetail>('env:sheets:create', {
        yearMonth,
        locationName: locationName.trim(),
        equipmentCode: equipmentCode.trim() || null,
        tempMinC: Number(tempMin),
        tempMaxC: Number(tempMax),
        humidityMinPct: Number(humMin),
        humidityMaxPct: Number(humMax),
        populateDays
      })
      toast('success', `Created HEL/F/20a sheet for ${yearMonth}`)
      onCreated(created)
    } catch (e) {
      setErr((e as Error).message)
      setBusy(false)
    }
  }

  return (
    <Modal
      title="Create Monthly Temperature & Humidity Sheet (HEL/F/20a)"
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
          <Field label="Month (YYYY-MM)">
            <input
              type="month"
              className="input"
              value={yearMonth}
              onChange={(e) => setYearMonth(e.target.value)}
            />
          </Field>
          <Field label="Location / Room">
            <input
              className="input"
              value={locationName}
              onChange={(e) => setLocationName(e.target.value)}
            />
          </Field>
        </div>
        <Field label="Hygrometer / Sensor Code">
          <input
            className="input"
            value={equipmentCode}
            onChange={(e) => setEquipmentCode(e.target.value)}
          />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Temp Min (°C)">
            <input type="number" step="any" className="input" value={tempMin} onChange={(e) => setTempMin(e.target.value)} />
          </Field>
          <Field label="Temp Max (°C)">
            <input type="number" step="any" className="input" value={tempMax} onChange={(e) => setTempMax(e.target.value)} />
          </Field>
          <Field label="Humidity Min (%)">
            <input type="number" step="any" className="input" value={humMin} onChange={(e) => setHumMin(e.target.value)} />
          </Field>
          <Field label="Humidity Max (%)">
            <input type="number" step="any" className="input" value={humMax} onChange={(e) => setHumMax(e.target.value)} />
          </Field>
        </div>
        <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-700">
          <input
            type="checkbox"
            checked={populateDays}
            onChange={(e) => setPopulateDays(e.target.checked)}
          />
          Pre-populate all calendar days of the month as editable Excel rows
        </label>
      </div>
    </Modal>
  )
}
