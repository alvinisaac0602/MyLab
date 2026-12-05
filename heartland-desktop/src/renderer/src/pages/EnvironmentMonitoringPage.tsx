import { useEffect, useMemo, useState } from 'react'
import {
  AlertTriangle,
  CalendarPlus,
  CheckCircle2,
  ClipboardCheck,
  Download,
  Droplets,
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
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis
} from 'recharts'
import {
  ENV_DOC_META,
  ENV_MONITOR_LABELS,
  ENV_STATUS_LABELS,
  type EnvMonitorType,
  type EnvMonitoringReadingRecord,
  type EnvMonitoringSheetRecord,
  type EnvSheetDetail,
  type EnvSheetStatus
} from '@shared/environment'
import { parseClipboardGrid, sanitizeNumericCellValue } from '../utils/excelGridNav'
import { call } from '../api'
import { useAuth } from '../auth'
import { useLaboratory } from '../labProfile'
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

const ROOM_LETTERS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J', 'K']
const TANK_LETTERS = ['A', 'B', 'C', 'D', 'E', 'F', 'G']

const ROOM_FIELD_ORDER: ReadingField[] = [
  'temp_0900',
  'humidity_0900',
  'temp_1530',
  'humidity_1530',
  'min_temp',
  'min_humidity',
  'max_temp',
  'max_humidity',
  'remarks'
]

const TANK_FIELD_ORDER: ReadingField[] = ['temp_0900', 'temp_1530', 'min_temp', 'max_temp', 'remarks']

export function EnvironmentMonitoringPage() {
  const { can } = useAuth()
  const { profile } = useLaboratory()
  const toast = useToast()
  const canRecord = can('environment.record')
  const canApprove = can('environment.approve')

  const [monitorSection, setMonitorSection] = useState<EnvMonitorType>('ROOM_TEMP_HUMIDITY')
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
  const [pasting, setPasting] = useState(false)

  // Limits & remarks local form synced with active sheet
  const [tempMin, setTempMin] = useState('18')
  const [tempMax, setTempMax] = useState('30')
  const [humMin, setHumMin] = useState('40')
  const [humMax, setHumMax] = useState('85')
  const [accRemarks, setAccRemarks] = useState('')
  const [metaBusy, setMetaBusy] = useState(false)

  const sheetsReq = useAsync(() => call<EnvMonitoringSheetRecord[]>('env:sheets:list'), [])

  const sectionSheets = useMemo(
    () =>
      (sheetsReq.data ?? []).filter(
        (s) => (s.monitor_type ?? 'ROOM_TEMP_HUMIDITY') === monitorSection
      ),
    [sheetsReq.data, monitorSection]
  )

  useEffect(() => {
    if (sectionSheets.length === 0) {
      setSelectedSheetId(null)
      return
    }
    if (selectedSheetId === null || !sectionSheets.some((s) => s.id === selectedSheetId)) {
      setSelectedSheetId(sectionSheets[0].id)
    }
  }, [sectionSheets, selectedSheetId])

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
  const isCuringTank = (sheet?.monitor_type ?? monitorSection) === 'CURING_TANK'
  const fieldOrder = isCuringTank ? TANK_FIELD_ORDER : ROOM_FIELD_ORDER
  const locked = sheet?.status === 'APPROVED'

  const chartData = useMemo(
    () =>
      readings.map((r) => ({
        day: r.reading_date.slice(8, 10),
        temp0900: r.temp_0900,
        temp1530: r.temp_1530,
        minTemp: r.min_temp,
        maxTemp: r.max_temp,
        hum0900: r.humidity_0900,
        hum1530: r.humidity_1530
      })),
    [readings]
  )

  const orderedSheets = useMemo(
    () => [...sectionSheets].sort((a, b) => a.year_month.localeCompare(b.year_month)),
    [sectionSheets]
  )

  const roomCount = useMemo(
    () => (sheetsReq.data ?? []).filter((s) => (s.monitor_type ?? 'ROOM_TEMP_HUMIDITY') === 'ROOM_TEMP_HUMIDITY').length,
    [sheetsReq.data]
  )
  const tankCount = useMemo(
    () => (sheetsReq.data ?? []).filter((s) => s.monitor_type === 'CURING_TANK').length,
    [sheetsReq.data]
  )

  const focusGridCell = (rowIdx: number, colIdx: number) => {
    if (!canRecord || locked) return
    const targetRow = readings[rowIdx]
    const targetField = fieldOrder[colIdx]
    if (!targetRow || !targetField) return
    const raw =
      targetRow[targetField] === null || targetRow[targetField] === undefined
        ? ''
        : String(targetRow[targetField])
    setEditingCell({ readingId: targetRow.id, field: targetField, val: raw })
  }

  const handleCellPaste = async (
    e: React.ClipboardEvent<HTMLInputElement>,
    startRowIdx: number,
    startColIdx: number
  ) => {
    if (!sheet || !canRecord || locked) return
    const rawText = e.clipboardData.getData('text/plain')
    if (!rawText) return
    const matrix = parseClipboardGrid(rawText)
    if (matrix.length === 0) return
    if (matrix.length === 1 && matrix[0].length === 1) {
      // Single cell paste: sanitize numeric value automatically if numeric column
      const field = fieldOrder[startColIdx]
      if (field && field !== 'remarks') {
        e.preventDefault()
        setEditingCell({
          readingId: readings[startRowIdx].id,
          field,
          val: sanitizeNumericCellValue(matrix[0][0], true)
        })
      }
      return
    }

    e.preventDefault()
    setEditingCell(null)
    setPasting(true)
    try {
      const updates: {
        readingDate: string
        temp0900: number | null
        humidity0900: number | null
        temp1530: number | null
        humidity1530: number | null
        minTemp: number | null
        minHumidity: number | null
        maxTemp: number | null
        maxHumidity: number | null
        remarks: string | null
      }[] = []

      for (let rOff = 0; rOff < matrix.length; rOff++) {
        const targetRow = readings[startRowIdx + rOff]
        if (!targetRow) break
        const next = {
          readingDate: targetRow.reading_date,
          temp0900: targetRow.temp_0900,
          humidity0900: targetRow.humidity_0900,
          temp1530: targetRow.temp_1530,
          humidity1530: targetRow.humidity_1530,
          minTemp: targetRow.min_temp,
          minHumidity: targetRow.min_humidity,
          maxTemp: targetRow.max_temp,
          maxHumidity: targetRow.max_humidity,
          remarks: targetRow.remarks
        }

        const rowVals = matrix[rOff]
        for (let cOff = 0; cOff < rowVals.length; cOff++) {
          const targetField = fieldOrder[startColIdx + cOff]
          if (!targetField) break
          const cellTxt = rowVals[cOff].trim()
          if (targetField === 'remarks') {
            next.remarks = cellTxt || null
          } else {
            const cleaned = sanitizeNumericCellValue(cellTxt, true)
            const num = cleaned === '' ? null : Number(cleaned)
            const isHum = targetField.includes('humidity')
            if (num !== null && (!Number.isFinite(num) || num < (isHum ? 0 : -20) || num > (isHum ? 100 : 80))) {
              continue
            }
            if (targetField === 'temp_0900') next.temp0900 = num
            else if (targetField === 'humidity_0900') next.humidity0900 = num
            else if (targetField === 'temp_1530') next.temp1530 = num
            else if (targetField === 'humidity_1530') next.humidity1530 = num
            else if (targetField === 'min_temp') next.minTemp = num
            else if (targetField === 'min_humidity') next.minHumidity = num
            else if (targetField === 'max_temp') next.maxTemp = num
            else if (targetField === 'max_humidity') next.maxHumidity = num
          }
        }
        updates.push(next)
      }

      if (updates.length > 0) {
        await call('env:reading:bulkUpsert', { sheetId: sheet.id, readings: updates })
        toast('success', `Pasted readings across ${updates.length} day(s)`)
        reloadAll()
      }
    } catch (err) {
      toast('error', (err as Error).message)
    } finally {
      setPasting(false)
    }
  }

  const renderCell = (
    r: EnvMonitoringReadingRecord,
    rowIdx: number,
    colIdx: number,
    field: ReadingField,
    bad?: boolean
  ) => {
    const isEd = editingCell?.readingId === r.id && editingCell.field === field
    const isSav = savingCell === `${r.id}:${field}` || pasting
    const editable = canRecord && !locked
    const raw = r[field] === null || r[field] === undefined ? '' : String(r[field])

    if (isEd) {
      return (
        <input
          autoFocus
          type="text"
          inputMode={field === 'remarks' ? 'text' : 'decimal'}
          className={`w-full border border-emerald-600 bg-white px-1.5 py-0.5 text-xs outline-none ${
            field === 'remarks' ? '' : 'text-right font-mono'
          }`}
          value={editingCell.val}
          onChange={(e) => setEditingCell({ readingId: r.id, field, val: e.target.value })}
          onPaste={(e) => void handleCellPaste(e, rowIdx, colIdx)}
          onBlur={() => void saveReadingCell(r, field, editingCell.val)}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              setEditingCell(null)
            } else if (e.key === 'Enter' || e.key === 'ArrowDown') {
              e.preventDefault()
              const val = editingCell.val
              void saveReadingCell(r, field, val)
              focusGridCell(rowIdx + 1, colIdx)
            } else if (e.key === 'ArrowUp') {
              e.preventDefault()
              const val = editingCell.val
              void saveReadingCell(r, field, val)
              focusGridCell(rowIdx - 1, colIdx)
            } else if (e.key === 'Tab') {
              e.preventDefault()
              const val = editingCell.val
              void saveReadingCell(r, field, val)
              if (e.shiftKey) {
                if (colIdx > 0) focusGridCell(rowIdx, colIdx - 1)
                else if (rowIdx > 0) focusGridCell(rowIdx - 1, fieldOrder.length - 1)
              } else {
                if (colIdx + 1 < fieldOrder.length) focusGridCell(rowIdx, colIdx + 1)
                else if (rowIdx + 1 < readings.length) focusGridCell(rowIdx + 1, 0)
              }
            } else if (
              e.key === 'ArrowRight' &&
              e.currentTarget.selectionStart === editingCell.val.length &&
              e.currentTarget.selectionEnd === editingCell.val.length
            ) {
              e.preventDefault()
              const val = editingCell.val
              void saveReadingCell(r, field, val)
              focusGridCell(rowIdx, colIdx + 1)
            } else if (
              e.key === 'ArrowLeft' &&
              e.currentTarget.selectionStart === 0 &&
              e.currentTarget.selectionEnd === 0
            ) {
              e.preventDefault()
              const val = editingCell.val
              void saveReadingCell(r, field, val)
              focusGridCell(rowIdx, colIdx - 1)
            }
          }}
        />
      )
    }

    return (
      <div
        onClick={() => {
          if (editable) setEditingCell({ readingId: r.id, field, val: raw })
        }}
        title={editable ? 'Click to edit, or paste from Excel (Ctrl+V)' : locked ? 'Approved sheet is locked' : undefined}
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
        subtitle={`Controlled Environmental Log (${ENV_DOC_META.docNo}, ${ENV_DOC_META.curingTankDocNo} & ${ENV_DOC_META.secondaryDocNo})`}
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
              disabled={(sheetsReq.data?.length ?? 0) === 0 || exportBusy !== null}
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
                <Plus className="h-4 w-4" />
                {monitorSection === 'CURING_TANK' ? 'New Curing Tank Sheet' : 'New Month Sheet'}
              </button>
            )}
          </div>
        }
      />

      {/* Room vs Curing Tanks Section Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2">
        <div className="flex flex-wrap gap-1">
          <button
            type="button"
            onClick={() => setMonitorSection('ROOM_TEMP_HUMIDITY')}
            className={`inline-flex items-center gap-1.5 border-b-2 px-3.5 py-1.5 text-sm font-medium transition-colors ${
              monitorSection === 'ROOM_TEMP_HUMIDITY'
                ? 'border-brand-600 text-brand-700'
                : 'border-transparent text-slate-600 hover:border-slate-300 hover:text-slate-900'
            }`}
          >
            <Thermometer className="h-4 w-4" />
            {ENV_MONITOR_LABELS.ROOM_TEMP_HUMIDITY} ({roomCount})
          </button>
          <button
            type="button"
            onClick={() => setMonitorSection('CURING_TANK')}
            className={`inline-flex items-center gap-1.5 border-b-2 px-3.5 py-1.5 text-sm font-medium transition-colors ${
              monitorSection === 'CURING_TANK'
                ? 'border-brand-600 text-brand-700'
                : 'border-transparent text-slate-600 hover:border-slate-300 hover:text-slate-900'
            }`}
          >
            <Droplets className="h-4 w-4" />
            {ENV_MONITOR_LABELS.CURING_TANK} ({tankCount})
          </button>
        </div>
        {canRecord && !locked && sheet && (
          <span className="text-[11px] text-slate-500">
            Click any cell to type · Arrow keys / Enter / Tab move between cells · Paste ranges directly from Excel (Ctrl+V)
          </span>
        )}
      </div>

      {sheetsReq.error && <Alert>{sheetsReq.error}</Alert>}
      {detailReq.error && <Alert>{detailReq.error}</Alert>}

      {!sheetsReq.loading && orderedSheets.length === 0 && (
        <div className="card flex flex-col items-center justify-center gap-3 p-10 text-center">
          <Droplets className="h-10 w-10 text-brand-500" />
          <div className="text-sm font-semibold text-slate-900">
            {monitorSection === 'CURING_TANK'
              ? 'No Curing Tank Water Temperature Sheets Yet'
              : 'No Laboratory Room Temperature & Humidity Sheets Yet'}
          </div>
          <p className="max-w-md text-xs text-slate-500">
            {monitorSection === 'CURING_TANK'
              ? 'Create a monthly curing tank temperature sheet (e.g., CURING TANK 1, 18–22 °C per BS EN 12390-2) to log 09:00 AM, 15:30 PM, min, and max water temperatures.'
              : 'Create a monthly laboratory room temperature and humidity monitoring sheet.'}
          </p>
          {canRecord && (
            <button
              type="button"
              className="btn-primary"
              onClick={() => setShowCreateModal(true)}
            >
              <Plus className="h-4 w-4" />
              {monitorSection === 'CURING_TANK' ? 'Create Curing Tank Temperature Sheet' : 'Create Month Sheet'}
            </button>
          )}
        </div>
      )}

      {sheet && stats && (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-6">
          <div className="card p-3.5">
            <div className="flex items-center justify-between text-xs text-slate-500">
              <span>Period Days</span>
              {isCuringTank ? (
                <Droplets className="h-4 w-4 text-brand-600" />
              ) : (
                <Thermometer className="h-4 w-4 text-brand-600" />
              )}
            </div>
            <div className="mt-1 text-2xl font-bold text-slate-900">{stats.daysTotal}</div>
            <div className="text-[11px] text-slate-500">{monthTitle(sheet.year_month)}</div>
          </div>

          <div className="card p-3.5">
            <div className="text-xs text-slate-500">
              {isCuringTank ? '09:00 Water Temp Avg' : '09:00 AM Avg'}
            </div>
            <div className="mt-1 text-xl font-bold text-slate-900">
              {stats.temp0900.average ?? '—'} °C
            </div>
            <div className="text-[11px] text-slate-500">
              {isCuringTank
                ? `Min/Max: ${stats.temp0900.min ?? '—'}–${stats.temp0900.max ?? '—'} °C`
                : `RH Avg: ${stats.humidity0900.average ?? '—'} %`}
            </div>
          </div>

          <div className="card p-3.5">
            <div className="text-xs text-slate-500">
              {isCuringTank ? '15:30 Water Temp Avg' : '15:30 PM Avg'}
            </div>
            <div className="mt-1 text-xl font-bold text-slate-900">
              {stats.temp1530.average ?? '—'} °C
            </div>
            <div className="text-[11px] text-slate-500">
              {isCuringTank
                ? `Min/Max: ${stats.temp1530.min ?? '—'}–${stats.temp1530.max ?? '—'} °C`
                : `RH Avg: ${stats.humidity1530.average ?? '—'} %`}
            </div>
          </div>

          <div className="card p-3.5">
            <div className="text-xs text-slate-500">Observed Range</div>
            <div className="mt-1 text-xl font-bold text-slate-900">
              {stats.minTemp.min ?? '—'} – {stats.maxTemp.max ?? '—'} °C
            </div>
            <div className="text-[11px] text-slate-500">
              {isCuringTank
                ? `Tank Limits: ${sheet.temp_min_c}–${sheet.temp_max_c} °C`
                : `Limits: ${sheet.temp_min_c}–${sheet.temp_max_c} °C · ${sheet.humidity_min_pct}–${sheet.humidity_max_pct}%`}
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
            {isCuringTank
              ? `Daily Curing Tank Water Temperature (°C) Trend — ${sheet ? `${sheet.location_name} (${monthTitle(sheet.year_month)})` : ''}`
              : `Daily Temperature (°C) & Relative Humidity (%) Trend — ${sheet ? monthTitle(sheet.year_month) : ''}`}
          </div>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={chartData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="day" tick={{ fontSize: 11 }} />
                <YAxis yAxisId="t" tick={{ fontSize: 11 }} domain={['auto', 'auto']} />
                {!isCuringTank && (
                  <YAxis yAxisId="h" orientation="right" tick={{ fontSize: 11 }} domain={[0, 100]} />
                )}
                <Tooltip />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                {sheet && (
                  <ReferenceLine
                    yAxisId="t"
                    y={sheet.temp_min_c}
                    stroke="#0284c7"
                    strokeDasharray="3 3"
                    label={{ value: `Min ${sheet.temp_min_c}°C`, position: 'insideBottomLeft', fontSize: 10 }}
                  />
                )}
                {sheet && (
                  <ReferenceLine
                    yAxisId="t"
                    y={sheet.temp_max_c}
                    stroke="#dc2626"
                    strokeDasharray="3 3"
                    label={{ value: `Max ${sheet.temp_max_c}°C`, position: 'insideTopLeft', fontSize: 10 }}
                  />
                )}
                <Line
                  yAxisId="t"
                  type="monotone"
                  dataKey="temp0900"
                  name={isCuringTank ? '09:00 Water Temp (°C)' : '09:00 Temp (°C)'}
                  stroke="#2563eb"
                  dot={false}
                />
                <Line
                  yAxisId="t"
                  type="monotone"
                  dataKey="temp1530"
                  name={isCuringTank ? '15:30 Water Temp (°C)' : '15:30 Temp (°C)'}
                  stroke="#dc2626"
                  dot={false}
                />
                {!isCuringTank && (
                  <Line yAxisId="h" type="monotone" dataKey="hum0900" name="09:00 RH (%)" stroke="#059669" dot={false} strokeDasharray="4 2" />
                )}
                {!isCuringTank && (
                  <Line yAxisId="h" type="monotone" dataKey="hum1530" name="15:30 RH (%)" stroke="#d97706" dot={false} strokeDasharray="4 2" />
                )}
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}

      {detailReq.loading && !detail && <Spinner />}

      {sheet && stats && (
        <div className="overflow-hidden rounded-lg border border-slate-300 bg-white shadow-sm">
          {/* HEL/F/20a or HEL/F/20b Controlled Form Header */}
          <div className="grid grid-cols-1 border-b border-slate-300 bg-slate-50 text-xs lg:grid-cols-12">
            <div className="border-b border-slate-300 px-3 py-2 lg:col-span-3 lg:border-b-0 lg:border-r">
              <div className="font-semibold text-slate-700">PROCEDURES MANUAL</div>
              <div className="text-slate-500">
                {isCuringTank ? `Tank: ${sheet.location_name}` : `Location: ${sheet.location_name}`}
              </div>
              <div className="text-slate-500">
                {isCuringTank ? 'Thermometer' : 'Sensor'}: {sheet.equipment_code || (isCuringTank ? 'HEL/LAB/CT/001' : 'HEL/LAB/HUM/001')}
              </div>
            </div>
            <div className="flex flex-col justify-center border-b border-slate-300 px-3 py-2 text-center lg:col-span-6 lg:border-b-0 lg:border-r">
              <div className="text-sm font-bold tracking-wide text-slate-900">
                {(profile?.name || 'Laboratory').toUpperCase()}
              </div>
              <div className="text-xs font-semibold text-emerald-800">
                {isCuringTank
                  ? `CURING TANK WATER TEMPERATURE LOG — ${sheet.location_name} (${monthTitle(sheet.year_month)})`
                  : `TEMPERATURE AND HUMIDITY MONITORING FORM — MONTH: ${monthTitle(sheet.year_month)}`}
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
            <table className={`w-full ${isCuringTank ? 'min-w-[820px]' : 'min-w-[1180px]'} border-collapse text-xs text-slate-800`}>
              <thead className="sticky top-0 z-20">
                <tr className="bg-slate-200 text-[10px] font-semibold text-slate-600">
                  <th className="sticky left-0 z-30 w-10 border border-slate-300 bg-slate-200 px-1 py-0.5 text-center">
                    #
                  </th>
                  {(isCuringTank ? TANK_LETTERS : ROOM_LETTERS).map((l) => (
                    <th key={l} className="border border-slate-300 bg-slate-200 px-1 py-0.5 text-center">
                      {l}
                    </th>
                  ))}
                </tr>
                {isCuringTank ? (
                  <tr className="bg-[#1e3a5f] text-[11px] font-semibold text-white">
                    <th className="sticky left-0 z-30 border border-slate-400 bg-[#1e3a5f] px-1.5 py-1.5 text-center">
                      Row
                    </th>
                    <th className="w-28 border border-slate-400 px-2 py-1.5 text-left">DATE</th>
                    <th className="w-32 border border-slate-400 px-2 py-1.5 text-right">09:00 AM Water Temp (°C)</th>
                    <th className="w-32 border border-slate-400 px-2 py-1.5 text-right">15:30 PM Water Temp (°C)</th>
                    <th className="w-28 border border-slate-400 px-2 py-1.5 text-right">MIN Temp (°C)</th>
                    <th className="w-28 border border-slate-400 px-2 py-1.5 text-right">MAX Temp (°C)</th>
                    <th className="w-24 border border-slate-400 px-2 py-1.5 text-center">Compliance</th>
                    <th className="min-w-[180px] border border-slate-400 px-2 py-1.5 text-left">Remarks</th>
                  </tr>
                ) : (
                  <>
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
                  </>
                )}
              </thead>

              <tbody>
                {readings.map((r, idx) => {
                  const badT = (v: number | null) => v !== null && (v < sheet.temp_min_c || v > sheet.temp_max_c)
                  const badH = (v: number | null) => v !== null && (v < sheet.humidity_min_pct || v > sheet.humidity_max_pct)
                  const anyBad = isCuringTank
                    ? badT(r.temp_0900) || badT(r.temp_1530) || badT(r.min_temp) || badT(r.max_temp)
                    : badT(r.temp_0900) ||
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
                        {idx + (isCuringTank ? 7 : 8)}
                      </td>
                      <td className="border border-slate-300 px-2 py-0.5 font-mono font-medium text-slate-800">
                        {r.reading_date}
                      </td>
                      {isCuringTank ? (
                        <>
                          <td className="border border-slate-300">{renderCell(r, idx, 0, 'temp_0900', badT(r.temp_0900))}</td>
                          <td className="border border-slate-300">{renderCell(r, idx, 1, 'temp_1530', badT(r.temp_1530))}</td>
                          <td className="border border-slate-300">{renderCell(r, idx, 2, 'min_temp', badT(r.min_temp))}</td>
                          <td className="border border-slate-300">{renderCell(r, idx, 3, 'max_temp', badT(r.max_temp))}</td>
                        </>
                      ) : (
                        <>
                          <td className="border border-slate-300">{renderCell(r, idx, 0, 'temp_0900', badT(r.temp_0900))}</td>
                          <td className="border border-slate-300">{renderCell(r, idx, 1, 'humidity_0900', badH(r.humidity_0900))}</td>
                          <td className="border border-slate-300">{renderCell(r, idx, 2, 'temp_1530', badT(r.temp_1530))}</td>
                          <td className="border border-slate-300">{renderCell(r, idx, 3, 'humidity_1530', badH(r.humidity_1530))}</td>
                          <td className="border border-slate-300">{renderCell(r, idx, 4, 'min_temp', badT(r.min_temp))}</td>
                          <td className="border border-slate-300">{renderCell(r, idx, 5, 'min_humidity', badH(r.min_humidity))}</td>
                          <td className="border border-slate-300">{renderCell(r, idx, 6, 'max_temp', badT(r.max_temp))}</td>
                          <td className="border border-slate-300">{renderCell(r, idx, 7, 'max_humidity', badH(r.max_humidity))}</td>
                        </>
                      )}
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
                      <td className="border border-slate-300">
                        {renderCell(r, idx, isCuringTank ? 4 : 8, 'remarks')}
                      </td>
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
                    {(isCuringTank
                      ? [stats.temp0900, stats.temp1530, stats.minTemp, stats.maxTemp]
                      : [
                          stats.temp0900,
                          stats.humidity0900,
                          stats.temp1530,
                          stats.humidity1530,
                          stats.minTemp,
                          stats.minHumidity,
                          stats.maxTemp,
                          stats.maxHumidity
                        ]
                    ).map((cs, i) => (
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
                    {isCuringTank ? ` · ${s.location_name}` : ''}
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
                <CalendarPlus className="h-3.5 w-3.5" />
                {monitorSection === 'CURING_TANK' ? 'New Curing Tank Sheet' : 'New Month Sheet'}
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

          <div className={`grid gap-3 ${isCuringTank ? 'grid-cols-2' : 'grid-cols-2 sm:grid-cols-4'}`}>
            <Field label={isCuringTank ? 'Water Temp Min (°C)' : 'Temp Min (°C)'}>
              <input
                type="number"
                step="any"
                className="input"
                disabled={!canApprove || locked}
                value={tempMin}
                onChange={(e) => setTempMin(e.target.value)}
              />
            </Field>
            <Field label={isCuringTank ? 'Water Temp Max (°C)' : 'Temp Max (°C)'}>
              <input
                type="number"
                step="any"
                className="input"
                disabled={!canApprove || locked}
                value={tempMax}
                onChange={(e) => setTempMax(e.target.value)}
              />
            </Field>
            {!isCuringTank && (
              <>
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
              </>
            )}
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
          defaultMonitorType={monitorSection}
          onClose={() => setShowCreateModal(false)}
          onCreated={(newSheet) => {
            setShowCreateModal(false)
            setMonitorSection(newSheet.sheet.monitor_type ?? 'ROOM_TEMP_HUMIDITY')
            setSelectedSheetId(newSheet.sheet.id)
            sheetsReq.reload()
          }}
        />
      )}
    </div>
  )
}

function NewMonthSheetModal({
  defaultMonitorType,
  onClose,
  onCreated
}: {
  defaultMonitorType: EnvMonitorType
  onClose: () => void
  onCreated: (detail: EnvSheetDetail) => void
}) {
  const toast = useToast()
  const [monitorType, setMonitorType] = useState<EnvMonitorType>(defaultMonitorType)
  const [yearMonth, setYearMonth] = useState(new Date().toISOString().slice(0, 7))
  const [locationName, setLocationName] = useState(
    defaultMonitorType === 'CURING_TANK' ? 'CURING TANK 1' : 'MAIN LABORATORY'
  )
  const [equipmentCode, setEquipmentCode] = useState(
    defaultMonitorType === 'CURING_TANK' ? 'HEL/LAB/CT/001' : 'HEL/LAB/HUM/001'
  )
  const [tempMin, setTempMin] = useState(
    String(defaultMonitorType === 'CURING_TANK' ? ENV_DOC_META.defaultCuringTempMinC : ENV_DOC_META.defaultTempMinC)
  )
  const [tempMax, setTempMax] = useState(
    String(defaultMonitorType === 'CURING_TANK' ? ENV_DOC_META.defaultCuringTempMaxC : ENV_DOC_META.defaultTempMaxC)
  )
  const [humMin, setHumMin] = useState(String(ENV_DOC_META.defaultHumidityMinPct))
  const [humMax, setHumMax] = useState(String(ENV_DOC_META.defaultHumidityMaxPct))
  const [populateDays, setPopulateDays] = useState(true)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)

  const handleTypeSwitch = (nextType: EnvMonitorType) => {
    setMonitorType(nextType)
    if (nextType === 'CURING_TANK') {
      if (locationName === 'MAIN LABORATORY') setLocationName('CURING TANK 1')
      if (equipmentCode === 'HEL/LAB/HUM/001') setEquipmentCode('HEL/LAB/CT/001')
      setTempMin(String(ENV_DOC_META.defaultCuringTempMinC))
      setTempMax(String(ENV_DOC_META.defaultCuringTempMaxC))
    } else {
      if (locationName === 'CURING TANK 1') setLocationName('MAIN LABORATORY')
      if (equipmentCode === 'HEL/LAB/CT/001') setEquipmentCode('HEL/LAB/HUM/001')
      setTempMin(String(ENV_DOC_META.defaultTempMinC))
      setTempMax(String(ENV_DOC_META.defaultTempMaxC))
    }
  }

  const submit = async () => {
    setErr(null)
    setBusy(true)
    try {
      const created = await call<EnvSheetDetail>('env:sheets:create', {
        yearMonth,
        locationName: locationName.trim(),
        monitorType,
        equipmentCode: equipmentCode.trim() || null,
        tempMinC: Number(tempMin),
        tempMaxC: Number(tempMax),
        humidityMinPct: Number(humMin),
        humidityMaxPct: Number(humMax),
        populateDays
      })
      toast(
        'success',
        `Created ${monitorType === 'CURING_TANK' ? 'curing tank temperature' : ENV_DOC_META.docNo} sheet for ${yearMonth}`
      )
      onCreated(created)
    } catch (e) {
      setErr((e as Error).message)
      setBusy(false)
    }
  }

  return (
    <Modal
      title={
        monitorType === 'CURING_TANK'
          ? `Create Monthly Curing Tank Water Temperature Sheet (${ENV_DOC_META.curingTankDocNo})`
          : `Create Monthly Temperature & Humidity Sheet (${ENV_DOC_META.docNo})`
      }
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
        <Field label="Monitoring Type">
          <select
            className="input"
            value={monitorType}
            onChange={(e) => handleTypeSwitch(e.target.value as EnvMonitorType)}
          >
            <option value="ROOM_TEMP_HUMIDITY">{ENV_MONITOR_LABELS.ROOM_TEMP_HUMIDITY}</option>
            <option value="CURING_TANK">{ENV_MONITOR_LABELS.CURING_TANK}</option>
          </select>
        </Field>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label="Month (YYYY-MM)">
            <input
              type="month"
              className="input"
              value={yearMonth}
              onChange={(e) => setYearMonth(e.target.value)}
            />
          </Field>
          <Field label={monitorType === 'CURING_TANK' ? 'Curing Tank Name / No.' : 'Location / Room'}>
            <input
              className="input"
              placeholder={monitorType === 'CURING_TANK' ? 'CURING TANK 1' : 'MAIN LABORATORY'}
              value={locationName}
              onChange={(e) => setLocationName(e.target.value)}
            />
          </Field>
        </div>
        <Field label={monitorType === 'CURING_TANK' ? 'Thermometer / Tank Probe Code' : 'Hygrometer / Sensor Code'}>
          <input
            className="input"
            value={equipmentCode}
            onChange={(e) => setEquipmentCode(e.target.value)}
          />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label={monitorType === 'CURING_TANK' ? 'Water Temp Min (°C)' : 'Temp Min (°C)'}>
            <input type="number" step="any" className="input" value={tempMin} onChange={(e) => setTempMin(e.target.value)} />
          </Field>
          <Field label={monitorType === 'CURING_TANK' ? 'Water Temp Max (°C)' : 'Temp Max (°C)'}>
            <input type="number" step="any" className="input" value={tempMax} onChange={(e) => setTempMax(e.target.value)} />
          </Field>
          {monitorType === 'ROOM_TEMP_HUMIDITY' && (
            <>
              <Field label="Humidity Min (%)">
                <input type="number" step="any" className="input" value={humMin} onChange={(e) => setHumMin(e.target.value)} />
              </Field>
              <Field label="Humidity Max (%)">
                <input type="number" step="any" className="input" value={humMax} onChange={(e) => setHumMax(e.target.value)} />
              </Field>
            </>
          )}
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
