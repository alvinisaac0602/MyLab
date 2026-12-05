import { useMemo, useRef, useState, type ClipboardEvent, type KeyboardEvent } from 'react'
import {
  ClipboardPaste,
  Copy,
  Download,
  FileSpreadsheet,
  Layers,
  Plus,
  RotateCcw,
  Save,
  Trash2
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
  DCP_DOC_META,
  type DcpCbrCorrelation,
  type DcpExcelRowInput,
  type DcpPointInput,
  type DcpPointResult,
  type DcpProjectSummaryItem,
  type DcpRawInput,
  type DcpResult
} from '@shared/field'
import { computeDcpWorkbook, excelRowsToReadings, hydrateDcpPoints } from '@shared/dcpMath'
import { call } from '../../api'
import { useLaboratory } from '../../labProfile'
import { useAsync } from '../../hooks'
import { NumInput, Alert, EmptyState, useToast } from '../../components/ui'
import { useDraftAutosave } from '../../utils/testDrafts'

export const DEFAULT_DCP_INPUT: DcpRawInput = {
  initialDepthMm: 0,
  soilProfileNotes: '',
  includeEmpiricalCbrEstimate: true,
  entryMode: 'HEARTLAND_EXCEL',
  zeroReadingMm: 0,
  testStartDepthM: 0,
  rodExtensionOffsetMm: 0,
  cbrCorrelation: 'HEARTLAND_TRL',
  bearingIntervalM: 0.3,
  bearingFactorOfSafety: 3,
  excelRows: [{ blows: 0, scaleReadingMm: 0 }],
  readings: []
}

const SERIES_COLORS = ['#1d4ed8', '#0f766e', '#b45309', '#7c3aed', '#be123c', '#0369a1']

interface AllowableBearingSeries {
  key: string
  name: string
  color: string
  rows: { depthM: number; allowableBearingKpa: number }[]
}

function AllowableBearingDepthChart({
  title,
  heightClass = 'h-72',
  series
}: {
  title: string
  heightClass?: string
  series: AllowableBearingSeries[]
}) {
  const { chartData, minNegDepth } = useMemo(() => {
    const depthSet = new Set<number>()
    for (const s of series) {
      for (const r of s.rows) {
        if (Number.isFinite(r.depthM) && Number.isFinite(r.allowableBearingKpa)) {
          depthSet.add(Number(r.depthM.toFixed(2)))
        }
      }
    }
    const depths = Array.from(depthSet).sort((a, b) => a - b)
    const maxDepth = depths.length > 0 ? Math.max(...depths) : 0.3
    const bound = -Number(Math.max(0.3, Math.ceil(maxDepth / 0.3) * 0.3).toFixed(2))
    const rows = depths.map((d) => {
      const entry: Record<string, number> = { negDepthM: -d }
      for (const s of series) {
        const match = s.rows.find((r) => Math.abs(r.depthM - d) < 1e-4)
        if (match) entry[s.key] = match.allowableBearingKpa
      }
      return entry
    })
    return { chartData: rows, minNegDepth: bound }
  }, [series])

  if (chartData.length === 0) return null
  const showLegend = series.length > 1

  return (
    <div className={`${heightClass} rounded border border-slate-300 bg-white p-3`}>
      <div className="mb-1 text-xs font-semibold text-slate-700">{title}</div>
      <ResponsiveContainer>
        <LineChart
          layout="vertical"
          data={chartData}
          margin={{ top: 38, right: 24, bottom: showLegend ? 28 : 14, left: 16 }}
        >
          <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
          <XAxis
            type="number"
            orientation="top"
            domain={[0, 'auto']}
            tick={{ fontSize: 11 }}
            label={{
              value: 'Allowable Bearing Capacity (kPa)',
              position: 'top',
              offset: 16,
              fontSize: 11
            }}
          />
          <YAxis
            dataKey="negDepthM"
            type="number"
            reversed
            domain={[minNegDepth, 0]}
            tickFormatter={(v: number) => (Math.abs(v) < 1e-6 ? '0.0' : Number(v).toFixed(1))}
            tick={{ fontSize: 11 }}
            label={{
              value: 'Depth (m)',
              angle: -90,
              position: 'insideLeft',
              offset: 2,
              fontSize: 11
            }}
          />
          <ReferenceLine y={0} stroke="#475569" strokeWidth={1.2} />
          <ReferenceLine x={0} stroke="#475569" strokeWidth={1.2} />
          <Tooltip
            labelFormatter={(v) => `Depth: ${Number(v).toFixed(2)} m`}
            formatter={(val, name) => [
              val != null && val !== '' ? `${Number(val).toFixed(1)} kPa` : '—',
              String(name ?? '')
            ]}
          />
          {showLegend && <Legend verticalAlign="bottom" wrapperStyle={{ fontSize: 11, paddingTop: 6 }} />}
          {series.map((s) => (
            <Line
              key={s.key}
              type="linear"
              dataKey={s.key}
              name={s.name}
              stroke={s.color}
              strokeWidth={2}
              connectNulls
              dot={{ r: 3 }}
              activeDot={{ r: 5 }}
            />
          ))}
        </LineChart>
      </ResponsiveContainer>
    </div>
  )
}

type DcpSheetTab = 'DCP_SHEET' | 'BEARING_CAPACITY' | 'PLOT_SUMMARY'

export interface DcpTestPanelProps {
  testId?: number
  projectId?: number
  projectName?: string
  locationName?: string
  testReference?: string
  testDate?: string | null
  technicianName?: string | null
  initialInput: DcpRawInput | null
  result: DcpResult | null
  canEdit: boolean
  busy: boolean
  canGenerateReport: boolean
  reportDisabledReason?: string
  onExportPdf: () => Promise<void>
  onSave: (input: DcpRawInput) => Promise<void>
}

export function DcpTestPanel({
  testId,
  projectId,
  projectName,
  locationName,
  testReference,
  testDate,
  technicianName: defaultTechName,
  initialInput,
  result,
  canEdit,
  busy,
  canGenerateReport,
  reportDisabledReason,
  onExportPdf,
  onSave
}: DcpTestPanelProps) {
  const toast = useToast()
  const { profile } = useLaboratory()
  const labHeading = (profile?.name || 'Laboratory').toUpperCase()
  const gridRef = useRef<HTMLTableElement>(null)
  const init = initialInput ?? DEFAULT_DCP_INPUT
  const hydratedPoints = useMemo(
    () =>
      hydrateDcpPoints(
        init,
        locationName || testReference || 'POINT 1',
        init.technicianName || defaultTechName || ''
      ),
    [init, locationName, testReference, defaultTechName]
  )

  const [activeTab, setActiveTab] = useState<DcpSheetTab>('DCP_SHEET')
  const [points, setPoints] = useState<DcpPointInput[]>(hydratedPoints)
  const [activePointIdx, setActivePointIdx] = useState<number>(0)
  const [analystName, setAnalystName] = useState(init.analystName ?? '')
  const [qualityManagerName, setQualityManagerName] = useState(init.qualityManagerName ?? '')

  const [showPasteBox, setShowPasteBox] = useState(false)
  const [pasteText, setPasteText] = useState('')
  const [exportBusy, setExportBusy] = useState<'point' | 'project' | null>(null)

  const safePointIdx = Math.min(activePointIdx, Math.max(0, points.length - 1))
  const activePoint = points[safePointIdx] ?? hydratedPoints[0]

  const updateActivePoint = (patch: Partial<DcpPointInput> | ((prev: DcpPointInput) => DcpPointInput)) => {
    setPoints((prev) =>
      prev.map((pt, i) => {
        if (i !== safePointIdx) return pt
        return typeof patch === 'function' ? patch(pt) : { ...pt, ...patch }
      })
    )
  }

  const primaryPoint = points[0] ?? activePoint
  const draftInput: DcpRawInput = useMemo(
    () => ({
      initialDepthMm: (primaryPoint?.testStartDepthM ?? 0) * 1000,
      soilProfileNotes: primaryPoint?.soilProfileNotes ?? '',
      includeEmpiricalCbrEstimate: true,
      entryMode: 'HEARTLAND_EXCEL',
      testPoint: primaryPoint?.testPoint ?? '',
      weather: primaryPoint?.weather ?? 'SUNNY',
      technicianName: primaryPoint?.technicianName ?? '',
      analystName,
      qualityManagerName,
      zeroReadingMm: primaryPoint?.zeroReadingMm ?? 0,
      testStartDepthM: primaryPoint?.testStartDepthM ?? 0,
      rodExtensionOffsetMm: primaryPoint?.rodExtensionOffsetMm ?? 0,
      cbrCorrelation: primaryPoint?.cbrCorrelation ?? 'HEARTLAND_TRL',
      bearingIntervalM: primaryPoint?.bearingIntervalM ?? 0.3,
      bearingFactorOfSafety: primaryPoint?.bearingFactorOfSafety ?? 3,
      excelRows: primaryPoint?.excelRows ?? [{ blows: 0, scaleReadingMm: 0 }],
      bearingOverrides: primaryPoint?.bearingOverrides ?? [],
      points,
      readings: excelRowsToReadings(
        primaryPoint?.zeroReadingMm ?? 0,
        primaryPoint?.testStartDepthM ?? 0,
        primaryPoint?.rodExtensionOffsetMm ?? 0,
        primaryPoint?.excelRows ?? []
      )
    }),
    [points, primaryPoint, analystName, qualityManagerName]
  )

  useDraftAutosave(() => draftInput, canEdit)

  // Live instant Excel calculation on every keystroke; prefers saved run when read-only
  const liveCalc = useMemo(() => computeDcpWorkbook(draftInput), [draftInput])
  const liveRes = liveCalc.result
  const displayRes = result?.excelRows && !canEdit ? result : liveRes

  const activePointRes: DcpPointResult = useMemo(() => {
    const fromPts = displayRes.points?.[safePointIdx]
    if (fromPts) return fromPts
    return {
      pointId: activePoint.pointId || `pt_${safePointIdx + 1}`,
      testPoint: activePoint.testPoint || `POINT ${safePointIdx + 1}`,
      soilProfileNotes: activePoint.soilProfileNotes ?? '',
      weather: activePoint.weather ?? '',
      technicianName: activePoint.technicianName ?? '',
      totalBlows: displayRes.totalBlows,
      initialDepthMm: displayRes.initialDepthMm,
      finalDepthMm: displayRes.finalDepthMm,
      totalPenetrationMm: displayRes.totalPenetrationMm,
      averageDpiMmPerBlow: displayRes.averageDpiMmPerBlow,
      cbrCorrelation: activePoint.cbrCorrelation ?? displayRes.cbrCorrelation ?? 'HEARTLAND_TRL',
      zeroReadingMm: activePoint.zeroReadingMm ?? 0,
      testStartDepthM: activePoint.testStartDepthM ?? 0,
      rodExtensionOffsetMm: activePoint.rodExtensionOffsetMm ?? 0,
      intervals: displayRes.intervals ?? [],
      penetrationCurve: displayRes.penetrationCurve ?? [],
      dpiCurve: displayRes.dpiCurve ?? [],
      excelRows: displayRes.excelRows ?? [],
      cbrStepCurve: displayRes.cbrStepCurve ?? [],
      bearingCapacity: displayRes.bearingCapacity ?? [],
      bearingSummary: displayRes.bearingSummary ?? {
        intervalM: activePoint.bearingIntervalM ?? 0.3,
        factorOfSafety: activePoint.bearingFactorOfSafety ?? 3,
        minAllowableKpa: null,
        maxAllowableKpa: null
      }
    }
  }, [displayRes, safePointIdx, activePoint])

  const projectSummaryReq = useAsync(
    () =>
      activeTab === 'PLOT_SUMMARY' && projectId
        ? call<DcpProjectSummaryItem[]>('field:dcpProjectSummary', { projectId })
        : Promise.resolve([] as DcpProjectSummaryItem[]),
    [activeTab, projectId, result?.totalBlows, result?.points?.length]
  )

  const handleAddPoint = () => {
    const newIdx = points.length
    const newPt: DcpPointInput = {
      pointId: `pt_${Date.now()}_${newIdx + 1}`,
      testPoint: `POINT ${newIdx + 1}`,
      soilProfileNotes: '',
      weather: activePoint.weather ?? 'SUNNY',
      technicianName: activePoint.technicianName ?? defaultTechName ?? '',
      zeroReadingMm: 0,
      testStartDepthM: 0,
      rodExtensionOffsetMm: activePoint.rodExtensionOffsetMm ?? 0,
      cbrCorrelation: activePoint.cbrCorrelation ?? 'HEARTLAND_TRL',
      bearingIntervalM: activePoint.bearingIntervalM ?? 0.3,
      bearingFactorOfSafety: activePoint.bearingFactorOfSafety ?? 3,
      excelRows: [{ blows: 0, scaleReadingMm: 0, rodExtended: false }],
      bearingOverrides: []
    }
    setPoints((prev) => [...prev, newPt])
    setActivePointIdx(newIdx)
  }

  const handleDuplicatePoint = (idx: number) => {
    const src = points[idx]
    if (!src) return
    const copyPt: DcpPointInput = {
      ...src,
      pointId: `pt_${Date.now()}_${points.length + 1}`,
      testPoint: `${src.testPoint || `POINT ${idx + 1}`} (Copy)`,
      excelRows: src.excelRows.map((r) => ({ ...r })),
      bearingOverrides: src.bearingOverrides ? src.bearingOverrides.map((o) => ({ ...o })) : []
    }
    setPoints((prev) => [...prev.slice(0, idx + 1), copyPt, ...prev.slice(idx + 1)])
    setActivePointIdx(idx + 1)
  }

  const handleRemovePoint = (idx: number) => {
    if (points.length <= 1) return
    setPoints((prev) => prev.filter((_, i) => i !== idx))
    setActivePointIdx((cur) => {
      if (cur > idx) return cur - 1
      if (cur === idx) return Math.max(0, idx - 1)
      return cur
    })
  }

  const excelRows = activePoint.excelRows
  const setExcelRows = (updater: DcpExcelRowInput[] | ((prev: DcpExcelRowInput[]) => DcpExcelRowInput[])) =>
    updateActivePoint((pt) => ({
      ...pt,
      excelRows: typeof updater === 'function' ? updater(pt.excelRows) : updater
    }))

  const updateRow = (idx: number, patch: Partial<DcpExcelRowInput>) =>
    setExcelRows((prev) => prev.map((r, i) => (i === idx ? { ...r, ...patch } : r)))

  const handleAddRow = () => {
    const last = excelRows[excelRows.length - 1]
    setExcelRows((prev) => [
      ...prev,
      {
        blows: last?.blows ?? 1,
        scaleReadingMm: last?.scaleReadingMm ?? activePoint.zeroReadingMm,
        rodExtended: false
      }
    ])
  }

  const parseAndApplyTsv = (rawText: string, replaceAll: boolean) => {
    const lines = rawText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean)
    const parsed: DcpExcelRowInput[] = []
    for (const line of lines) {
      const parts = line.split(/[\t,;]+/).map((p) => p.trim())
      if (parts.length < 2) continue
      const b = Number(parts[0])
      const s = Number(parts[1])
      if (Number.isFinite(b) && b > 0 && Number.isFinite(s) && s >= 0) {
        parsed.push({ blows: Math.round(b), scaleReadingMm: s, rodExtended: false })
      }
    }
    if (parsed.length === 0) {
      toast('error', 'No valid "Blows<tab>Scale Reading" numeric pairs detected.')
      return
    }
    setExcelRows((prev) => (replaceAll ? parsed : [...prev, ...parsed]))
    setShowPasteBox(false)
    setPasteText('')
    toast('success', `Imported ${parsed.length} DCP reading row(s)`)
  }

  const handleCellPaste = (e: ClipboardEvent<HTMLInputElement>, startIdx: number) => {
    const text = e.clipboardData.getData('text')
    if (!text.includes('\n') && !text.includes('\t')) return
    const lines = text
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean)
    if (lines.length <= 1 && !text.includes('\t')) return
    e.preventDefault()
    const parsed: DcpExcelRowInput[] = []
    for (const line of lines) {
      const parts = line.split(/[\t,;]+/).map((p) => p.trim())
      if (parts.length >= 2) {
        const b = Number(parts[0])
        const s = Number(parts[1])
        if (Number.isFinite(b) && b > 0 && Number.isFinite(s) && s >= 0) {
          parsed.push({ blows: Math.round(b), scaleReadingMm: s, rodExtended: false })
        }
      }
    }
    if (parsed.length > 0) {
      setExcelRows((prev) => [...prev.slice(0, startIdx), ...parsed, ...prev.slice(startIdx + parsed.length)])
      toast('success', `Pasted ${parsed.length} row(s) starting at Row ${startIdx + 1}`)
    }
  }

  const handleGridKeyDown = (e: KeyboardEvent<HTMLInputElement>, rIdx: number, colIdx: 0 | 1) => {
    const moveTo = (nextR: number, nextC: 0 | 1) => {
      const target = gridRef.current?.querySelector<HTMLInputElement>(
        `input[data-dcp-cell="${nextR}-${nextC}"]`
      )
      target?.focus()
      target?.select()
    }
    if (e.key === 'Enter' || e.key === 'ArrowDown') {
      e.preventDefault()
      if (rIdx + 1 < excelRows.length) moveTo(rIdx + 1, colIdx)
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      if (rIdx - 1 >= 0) moveTo(rIdx - 1, colIdx)
    } else if (e.key === 'ArrowRight' && colIdx === 0 && e.currentTarget.selectionStart === e.currentTarget.value.length) {
      e.preventDefault()
      moveTo(rIdx, 1)
    } else if (e.key === 'ArrowLeft' && colIdx === 1 && e.currentTarget.selectionStart === 0) {
      e.preventDefault()
      moveTo(rIdx, 0)
    }
  }

  const handleExportXlsx = async (scope: 'point' | 'project') => {
    if (!testId && !projectId) return
    setExportBusy(scope)
    try {
      const payload = scope === 'point' && testId ? { id: testId } : { projectId }
      const res = await call<{ saved: boolean; path?: string; sheetCount?: number; rowCount?: number }>(
        'field:exportDcpXlsx',
        payload
      )
      if (res.saved) {
        toast('success', `Exported ${res.sheetCount ?? 0} Excel worksheet(s) to ${res.path}`)
      }
    } catch (e) {
      toast('error', (e as Error).message)
    } finally {
      setExportBusy(null)
    }
  }

  const setOverrideDn = (depthM: number, valStr: string) => {
    const trimmed = valStr.trim()
    updateActivePoint((pt) => {
      const prevOverrides = pt.bearingOverrides ?? []
      const filtered = prevOverrides.filter((o) => Math.abs(o.depthM - depthM) > 1e-4)
      if (!trimmed) return { ...pt, bearingOverrides: filtered }
      const num = Number(trimmed)
      if (!Number.isFinite(num) || num <= 0) return pt
      return { ...pt, bearingOverrides: [...filtered, { depthM, penetrationIndexMmPerBlow: num }] }
    })
  }

  // Merge all live/saved points of current test with other DCP tests in project for Plot Summary
  const plotItems = useMemo(() => {
    const saved = projectSummaryReq.data ?? []
    const currentPoints: DcpProjectSummaryItem[] = points.map((pt, idx) => {
      const ptRes = (displayRes.points?.[idx] ?? (idx === 0 ? activePointRes : undefined))
      return {
        id: testId ?? 0,
        pointId: pt.pointId || `pt_${idx + 1}`,
        testReference: testReference ?? 'CURRENT',
        testPoint: pt.testPoint?.trim() || `POINT ${idx + 1}`,
        locationName: locationName ?? '',
        testDate: testDate ?? null,
        status: 'DRAFT',
        soilDescription: pt.soilProfileNotes ?? '',
        zeroReadingMm: pt.zeroReadingMm ?? 0,
        testStartDepthM: pt.testStartDepthM ?? 0,
        totalBlows: ptRes?.totalBlows ?? 0,
        finalDepthMm: ptRes?.finalDepthMm ?? 0,
        averageDpiMmPerBlow: ptRes?.averageDpiMmPerBlow ?? null,
        bearingCapacity: ptRes?.bearingCapacity ?? [],
        bearingSummary: ptRes?.bearingSummary ?? {
          intervalM: pt.bearingIntervalM ?? 0.3,
          factorOfSafety: pt.bearingFactorOfSafety ?? 3,
          minAllowableKpa: null,
          maxAllowableKpa: null
        }
      }
    })
    if (!testId) return currentPoints
    const others = saved.filter((s) => s.id !== testId)
    return [...currentPoints, ...others]
  }, [
    projectSummaryReq.data,
    points,
    displayRes.points,
    activePointRes,
    testId,
    testReference,
    locationName,
    testDate
  ])

  const pointSeriesForSummary: AllowableBearingSeries[] = useMemo(
    () => {
      const items = plotItems
        .filter((item) => item.bearingCapacity.length > 0)
        .sort(
          (a, b) =>
            a.id - b.id ||
            a.testReference.localeCompare(b.testReference) ||
            a.locationName.localeCompare(b.locationName) ||
            a.testStartDepthM - b.testStartDepthM
        )
      const groups: DcpProjectSummaryItem[][] = []

      for (const item of items) {
        const group = groups[groups.length - 1]
        const previous = group?.[group.length - 1]
        const continuesPrevious =
          previous != null &&
          previous.id === item.id &&
          previous.testReference === item.testReference &&
          previous.locationName === item.locationName &&
          item.testStartDepthM > previous.testStartDepthM + 0.01 &&
          Math.abs(previous.finalDepthMm / 1000 - item.testStartDepthM) <= 0.1

        if (continuesPrevious && group) group.push(item)
        else groups.push([item])
      }

      return groups.map((group, idx) => {
        const rowsByDepth = new Map<number, (typeof group)[number]['bearingCapacity'][number]>()
        for (const item of group) {
          for (const row of item.bearingCapacity) rowsByDepth.set(Number(row.depthM.toFixed(2)), row)
        }
        const labels = group.map((item) => item.testPoint)
        return {
          key: `pt_${idx}_${group.map((item) => `${item.id}_${item.pointId ?? item.testPoint}`).join('_')}`,
          name: labels.join(' → '),
          color: SERIES_COLORS[idx % SERIES_COLORS.length],
          rows: Array.from(rowsByDepth.entries())
            .sort(([a], [b]) => a - b)
            .map(([depthM, row]) => ({ ...row, depthM }))
        }
      })
    },
    [plotItems]
  )

  const excelComputedRows = activePointRes.excelRows ?? []
  const cbrValues = excelComputedRows
    .map((r) => r.cbrPct)
    .filter((v): v is number => v !== null && Number.isFinite(v))

  const hasPointError = (idx: number) =>
    points.length === 1
      ? liveCalc.validation.some((v) => v.severity === 'error')
      : liveCalc.validation.some((v) => v.severity === 'error' && v.field.startsWith(`points[${idx}].`))

  const numInputCls =
    'h-7 w-full bg-transparent px-2 text-right font-mono text-xs outline-none focus:bg-white focus:ring-1 focus:ring-brand-500'
  const textInputCls =
    'h-7 w-full bg-transparent px-2 text-xs outline-none focus:bg-white focus:ring-1 focus:ring-brand-500'

  return (
    <div className="space-y-4">
      {/* Controlled Laboratory Excel Header Banner */}
      <div className="overflow-hidden rounded-lg border border-slate-400 bg-white shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-300 bg-slate-100 px-3 py-2">
          <div>
            <div className="text-xs font-bold tracking-wide text-slate-900">
              {labHeading}
            </div>
            <div className="text-[11px] font-semibold text-brand-800">{DCP_DOC_META.title}</div>
          </div>
          <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-700">
            <span>
              <strong>Doc No.:</strong> {DCP_DOC_META.docNo}
            </span>
            <span>
              <strong>Rev:</strong> {DCP_DOC_META.revNo}
            </span>
            <span>
              <strong>Issue:</strong> {DCP_DOC_META.issueNo}
            </span>
            <span>
              <strong>Effective:</strong> {DCP_DOC_META.effectiveDate}
            </span>
          </div>
        </div>

        {/* Workbook Action Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-3 py-2">
          <div className="flex flex-wrap items-center gap-2">
            {canEdit && (
              <>
                <button type="button" className="btn-secondary btn-sm" onClick={handleAddRow}>
                  <Plus className="h-3.5 w-3.5" /> Add row
                </button>
                <button
                  type="button"
                  className="btn-secondary btn-sm"
                  onClick={() => setShowPasteBox((v) => !v)}
                >
                  <ClipboardPaste className="h-3.5 w-3.5" /> Paste Excel Rows
                </button>
              </>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {(testId || projectId) && (
              <>
                {testId && (
                  <button
                    type="button"
                    className="btn-secondary btn-sm"
                    disabled={exportBusy !== null}
                    onClick={() => void handleExportXlsx('point')}
                  >
                    <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-700" />
                    {exportBusy === 'point' ? 'Exporting…' : 'Export Excel (.xlsx)'}
                  </button>
                )}
                {testId && (
                  <button
                    type="button"
                    className="btn-secondary btn-sm"
                    disabled={exportBusy !== null || busy || !canGenerateReport}
                    title={!canGenerateReport ? reportDisabledReason : 'Save the tested DCP point results as a PDF'}
                    onClick={() => void onExportPdf()}
                  >
                    <Download className="h-3.5 w-3.5 text-brand-700" /> Save DCP Report PDF
                  </button>
                )}
                {projectId && (
                  <button
                    type="button"
                    className="btn-secondary btn-sm"
                    disabled={exportBusy !== null}
                    onClick={() => void handleExportXlsx('project')}
                  >
                    <Layers className="h-3.5 w-3.5 text-brand-700" />
                    {exportBusy === 'project' ? 'Exporting…' : 'Export Project DCP (.xlsx)'}
                  </button>
                )}
              </>
            )}
            {canEdit && (
              <button
                type="button"
                className="btn-primary btn-sm"
                disabled={busy}
                onClick={() => void onSave(draftInput)}
              >
                <Save className="h-3.5 w-3.5" /> Save raw measurements
              </button>
            )}
          </div>
        </div>

        {/* Test Points Selector Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-300 bg-slate-100/80 px-3 py-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="mr-1 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
              Test Points ({points.length}):
            </span>
            {points.map((pt, idx) => {
              const isSelected = idx === safePointIdx
              const ptRes = displayRes.points?.[idx]
              const ptErr = hasPointError(idx)
              const label = pt.testPoint?.trim() || `POINT ${idx + 1}`
              return (
                <div
                  key={pt.pointId || idx}
                  className={`inline-flex items-center gap-1 rounded border px-2 py-1 text-xs transition ${
                    isSelected
                      ? 'border-brand-600 bg-brand-600 text-white shadow-sm'
                      : 'border-slate-300 bg-white text-slate-700 hover:border-slate-400 hover:bg-slate-50'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => setActivePointIdx(idx)}
                    className="flex items-center gap-1.5 font-medium"
                  >
                    {ptErr && (
                      <span
                        className="inline-block h-2 w-2 rounded-full bg-red-500 ring-1 ring-white"
                        title="Validation error on this point"
                      />
                    )}
                    <span>{label}</span>
                    {ptRes && (
                      <span
                        className={`font-mono text-[10px] ${isSelected ? 'text-brand-100' : 'text-slate-400'}`}
                      >
                        ({ptRes.totalBlows}b / {(ptRes.finalDepthMm / 1000).toFixed(2)}m)
                      </span>
                    )}
                  </button>
                  {canEdit && (
                    <>
                      <button
                        type="button"
                        onClick={() => handleDuplicatePoint(idx)}
                        title="Duplicate test point"
                        className={`ml-0.5 rounded p-0.5 ${
                          isSelected ? 'text-brand-100 hover:bg-brand-700 hover:text-white' : 'text-slate-400 hover:bg-slate-200 hover:text-slate-700'
                        }`}
                      >
                        <Copy className="h-3 w-3" />
                      </button>
                      {points.length > 1 && (
                        <button
                          type="button"
                          onClick={() => handleRemovePoint(idx)}
                          title="Remove test point"
                          className={`rounded p-0.5 ${
                            isSelected ? 'text-brand-100 hover:bg-red-600 hover:text-white' : 'text-slate-400 hover:bg-red-50 hover:text-red-600'
                          }`}
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      )}
                    </>
                  )}
                </div>
              )
            })}
          </div>
          {canEdit && (
            <button type="button" className="btn-secondary btn-sm" onClick={handleAddPoint}>
              <Plus className="h-3.5 w-3.5" /> Add Point
            </button>
          )}
        </div>

        {/* Excel-style Workbook Sheet Tabs */}
        <div className="flex items-center gap-1 border-b border-slate-300 bg-slate-200/70 px-3 pt-1.5">
          {[
            { id: 'DCP_SHEET' as const, label: `1. ${activePoint.testPoint || 'DCP Test Sheet'} (${DCP_DOC_META.docNo})` },
            { id: 'BEARING_CAPACITY' as const, label: '2. Bearing Capacities' },
            { id: 'PLOT_SUMMARY' as const, label: `3. Plot Summary (${DCP_DOC_META.plotDocNo})` }
          ].map((tab) => {
            const active = activeTab === tab.id
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`rounded-t border border-b-0 px-3 py-1.5 text-xs font-semibold transition ${
                  active
                    ? 'border-slate-400 bg-white text-brand-800 shadow-sm'
                    : 'border-transparent bg-slate-100/70 text-slate-600 hover:bg-white/60 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            )
          })}
        </div>

        {/* Paste Helper Drawer */}
        {showPasteBox && canEdit && (
          <div className="border-b border-slate-300 bg-amber-50/70 p-3">
            <div className="mb-1 flex items-center justify-between text-xs font-semibold text-slate-800">
              <span>Paste two columns from Excel (`No of Blows` &lt;Tab&gt; `Scale Reading mm`)</span>
              <button type="button" className="text-slate-500 hover:text-slate-800" onClick={() => setShowPasteBox(false)}>
                Close
              </button>
            </div>
            <textarea
              className="input font-mono text-xs"
              rows={4}
              placeholder={'1\t160\n1\t235\n1\t300'}
              value={pasteText}
              onChange={(e) => setPasteText(e.target.value)}
            />
            <div className="mt-2 flex gap-2">
              <button type="button" className="btn-primary btn-sm" onClick={() => parseAndApplyTsv(pasteText, true)}>
                Replace grid rows
              </button>
              <button type="button" className="btn-secondary btn-sm" onClick={() => parseAndApplyTsv(pasteText, false)}>
                Append rows
              </button>
            </div>
          </div>
        )}

        {/* Live Validation Warnings */}
        {liveCalc.validation.length > 0 && (
          <div className="space-y-1 border-b border-slate-200 p-3">
            {liveCalc.validation.map((v, i) => (
              <Alert key={i} kind={v.severity === 'error' ? 'error' : 'warning'}>
                {v.message}
              </Alert>
            ))}
          </div>
        )}

        {/* ======================= TAB 1: DCP TEST SHEET ======================= */}
        {activeTab === 'DCP_SHEET' && (
          <div className="space-y-4 p-3">
            {/* Controlled Excel Metadata Table */}
            <table className="w-full border-collapse border border-slate-400 text-xs">
              <tbody>
                <tr>
                  <td className="w-36 border border-slate-300 bg-slate-100 px-2 py-1 font-semibold">Project Name</td>
                  <td className="border border-slate-300 bg-white px-2 py-1">{projectName || '—'}</td>
                  <td className="w-36 border border-slate-300 bg-slate-100 px-2 py-1 font-semibold">Technician</td>
                  <td className={`border border-slate-300 p-0 ${canEdit ? 'bg-sky-50/50' : 'bg-white'}`}>
                    <input
                      className={textInputCls}
                      disabled={!canEdit}
                      value={activePoint.technicianName ?? ''}
                      onChange={(e) => updateActivePoint({ technicianName: e.target.value })}
                    />
                  </td>
                  <td className="w-40 border border-slate-300 bg-slate-100 px-2 py-1 font-semibold">
                    DCP Zero Reading (mm)
                  </td>
                  <td className={`w-28 border border-slate-300 p-0 ${canEdit ? 'bg-sky-50/50' : 'bg-white'}`}>
                    <NumInput
                      className={numInputCls}
                      disabled={!canEdit}
                      value={activePoint.zeroReadingMm}
                      onChangeNumber={(n) => updateActivePoint({ zeroReadingMm: n })}
                    />
                  </td>
                </tr>
                <tr>
                  <td className="border border-slate-300 bg-slate-100 px-2 py-1 font-semibold">Test Point</td>
                  <td className={`border border-slate-300 p-0 ${canEdit ? 'bg-sky-50/50' : 'bg-white'}`}>
                    <input
                      className={textInputCls}
                      disabled={!canEdit}
                      placeholder="e.g. FOUNDATION_RHS_SURFACE"
                      value={activePoint.testPoint}
                      onChange={(e) => updateActivePoint({ testPoint: e.target.value })}
                    />
                  </td>
                  <td className="border border-slate-300 bg-slate-100 px-2 py-1 font-semibold">Weather</td>
                  <td className={`border border-slate-300 p-0 ${canEdit ? 'bg-sky-50/50' : 'bg-white'}`}>
                    <input
                      className={textInputCls}
                      disabled={!canEdit}
                      value={activePoint.weather ?? ''}
                      onChange={(e) => updateActivePoint({ weather: e.target.value })}
                    />
                  </td>
                  <td className="border border-slate-300 bg-slate-100 px-2 py-1 font-semibold">
                    Test Started at (m)
                  </td>
                  <td className={`border border-slate-300 p-0 ${canEdit ? 'bg-sky-50/50' : 'bg-white'}`}>
                    <NumInput
                      className={numInputCls}
                      disabled={!canEdit}
                      value={activePoint.testStartDepthM}
                      onChangeNumber={(n) => updateActivePoint({ testStartDepthM: n })}
                    />
                  </td>
                </tr>
                <tr>
                  <td className="border border-slate-300 bg-slate-100 px-2 py-1 font-semibold">Soil Description</td>
                  <td className={`border border-slate-300 p-0 ${canEdit ? 'bg-sky-50/50' : 'bg-white'}`}>
                    <input
                      className={textInputCls}
                      disabled={!canEdit}
                      placeholder="e.g. Reddish Brown Gravely SILT"
                      value={activePoint.soilProfileNotes}
                      onChange={(e) => updateActivePoint({ soilProfileNotes: e.target.value })}
                    />
                  </td>
                  <td className="border border-slate-300 bg-slate-100 px-2 py-1 font-semibold">CBR Correlation</td>
                  <td className={`border border-slate-300 p-0 ${canEdit ? 'bg-sky-50/50' : 'bg-white'}`}>
                    <select
                      className={textInputCls}
                      disabled={!canEdit}
                      value={activePoint.cbrCorrelation ?? 'HEARTLAND_TRL'}
                      onChange={(e) => updateActivePoint({ cbrCorrelation: e.target.value as DcpCbrCorrelation })}
                    >
                      <option value="HEARTLAND_TRL">TRL / Road Note 8 (2.48 - 1.057 log DN)</option>
                      <option value="ASTM_USACE">ASTM D6951 (2.465 - 1.12 log DN)</option>
                    </select>
                  </td>
                  <td className="border border-slate-300 bg-slate-100 px-2 py-1 font-semibold">
                    Rod Ext. Offset (mm)
                  </td>
                  <td className={`border border-slate-300 p-0 ${canEdit ? 'bg-sky-50/50' : 'bg-white'}`}>
                    <NumInput
                      className={numInputCls}
                      disabled={!canEdit}
                      value={activePoint.rodExtensionOffsetMm}
                      onChangeNumber={(n) => updateActivePoint({ rodExtensionOffsetMm: n })}
                    />
                  </td>
                </tr>
              </tbody>
            </table>

            {/* Summary KPI Strip */}
            <div className="grid grid-cols-5 gap-2 text-xs">
              <div className="rounded border border-slate-200 bg-slate-50 px-3 py-2">
                <div className="text-slate-500">Total Blows</div>
                <div className="font-mono text-sm font-bold text-slate-900">{activePointRes.totalBlows}</div>
              </div>
              <div className="rounded border border-slate-200 bg-slate-50 px-3 py-2">
                <div className="text-slate-500">Final Depth Corrected</div>
                <div className="font-mono text-sm font-bold text-slate-900">
                  {activePointRes.finalDepthMm} mm ({(activePointRes.finalDepthMm / 1000).toFixed(2)} m)
                </div>
              </div>
              <div className="rounded border border-slate-200 bg-brand-50 px-3 py-2">
                <div className="text-brand-700">Average DPI</div>
                <div className="font-mono text-sm font-bold text-brand-900">
                  {activePointRes.averageDpiMmPerBlow != null ? `${activePointRes.averageDpiMmPerBlow} mm/blow` : '—'}
                </div>
              </div>
              <div className="rounded border border-slate-200 bg-slate-50 px-3 py-2">
                <div className="text-slate-500">CBR Range (%)</div>
                <div className="font-mono text-sm font-bold text-slate-900">
                  {cbrValues.length > 0
                    ? `${Math.min(...cbrValues).toFixed(1)} – ${Math.max(...cbrValues).toFixed(1)}%`
                    : '—'}
                </div>
              </div>
              <div className="rounded border border-slate-200 bg-emerald-50 px-3 py-2">
                <div className="text-emerald-700">Allowable BC Range</div>
                <div className="font-mono text-sm font-bold text-emerald-900">
                  {activePointRes.bearingSummary?.minAllowableKpa != null
                    ? `${activePointRes.bearingSummary.minAllowableKpa.toFixed(1)} – ${activePointRes.bearingSummary.maxAllowableKpa?.toFixed(1)} kPa`
                    : '—'}
                </div>
              </div>
            </div>

            {/* Interactive Spreadsheet Data Table (A..H + Rod Ext) */}
            <div className="max-h-[430px] overflow-auto rounded border border-slate-400">
              <table ref={gridRef} className="w-full border-collapse text-xs">
                <thead className="sticky top-0 z-10 bg-slate-800 text-white">
                  <tr className="bg-slate-700 text-[10px] font-semibold text-slate-200">
                    <th className="w-10 border border-slate-600 px-1 py-0.5 text-center">#</th>
                    <th className="border border-slate-600 px-2 py-0.5 text-center">A</th>
                    <th className="border border-slate-600 px-2 py-0.5 text-center">B</th>
                    <th className="border border-slate-600 px-2 py-0.5 text-center">C</th>
                    <th className="border border-slate-600 px-2 py-0.5 text-center">D</th>
                    <th className="border border-slate-600 px-2 py-0.5 text-center">E</th>
                    <th className="border border-slate-600 px-2 py-0.5 text-center">F</th>
                    <th className="border border-slate-600 px-2 py-0.5 text-center">G</th>
                    <th className="border border-slate-600 px-2 py-0.5 text-center">H</th>
                    <th className="border border-slate-600 px-2 py-0.5 text-center">Ext</th>
                    {canEdit && <th className="w-10 border border-slate-600 px-1 py-0.5" />}
                  </tr>
                  <tr>
                    <th className="border border-slate-600 px-1 py-1.5 text-center">Row</th>
                    <th className="border border-slate-600 px-2 py-1.5 text-center">No of Blows</th>
                    <th className="border border-slate-600 px-2 py-1.5 text-center">Total Blows</th>
                    <th className="border border-slate-600 px-2 py-1.5 text-center">Scale Reading (mm)</th>
                    <th className="border border-slate-600 px-2 py-1.5 text-center">Reading (mm)</th>
                    <th className="border border-slate-600 px-2 py-1.5 text-center">Depth Corrected (mm)</th>
                    <th className="border border-slate-600 px-2 py-1.5 text-center">Pen. Rate Incr. (mm/blow)</th>
                    <th className="border border-slate-600 px-2 py-1.5 text-center">Pen. Rate Cumul. (mm/blow)</th>
                    <th className="border border-slate-600 px-2 py-1.5 text-center">CBR (%)</th>
                    <th
                      className="border border-slate-600 px-2 py-1.5 text-center"
                      title="Check if extension rod was added before this reading (shifts scale reading by previous reading minus extension offset)"
                    >
                      Rod Ext?
                    </th>
                    {canEdit && <th className="border border-slate-600 px-1 py-1.5" />}
                  </tr>
                </thead>
                <tbody>
                  {/* Row 0 seating baseline */}
                  {excelComputedRows[0] && (
                    <tr className="bg-slate-100 font-mono text-slate-600">
                      <td className="border border-slate-300 px-1 py-1 text-center text-[11px]">0</td>
                      <td className="border border-slate-300 px-2 py-1 text-right">0</td>
                      <td className="border border-slate-300 px-2 py-1 text-right">0</td>
                      <td className="border border-slate-300 px-2 py-1 text-right">
                        {excelComputedRows[0].scaleReadingMm}
                      </td>
                      <td className="border border-slate-300 px-2 py-1 text-right">
                        {excelComputedRows[0].readingMm}
                      </td>
                      <td className="border border-slate-300 px-2 py-1 text-right">
                        {excelComputedRows[0].depthCorrectedMm}
                      </td>
                      <td className="border border-slate-300 px-2 py-1 text-right">—</td>
                      <td className="border border-slate-300 px-2 py-1 text-right">—</td>
                      <td className="border border-slate-300 px-2 py-1 text-right">—</td>
                      <td className="border border-slate-300 px-2 py-1 text-center text-[10px]">ZERO</td>
                      {canEdit && <td className="border border-slate-300 px-1 py-1" />}
                    </tr>
                  )}

                  {excelRows.map((row, idx) => {
                    const comp = excelComputedRows[idx + 1]
                    return (
                      <tr key={idx} className={row.rodExtended ? 'bg-amber-50/50' : 'hover:bg-slate-50'}>
                        <td className="border border-slate-300 bg-slate-50 px-1 py-0.5 text-center font-mono text-[11px] text-slate-500">
                          {idx + 1}
                        </td>
                        <td className={`border border-slate-300 p-0 ${canEdit ? 'bg-sky-50/50' : 'bg-white'}`}>
                          <NumInput
                            data-dcp-cell={`${idx}-0`}
                            className={numInputCls}
                            disabled={!canEdit}
                            value={row.blows}
                            onChangeNumber={(n) => updateRow(idx, { blows: Math.round(n) })}
                            onPaste={(e) => handleCellPaste(e, idx)}
                            onKeyDown={(e) => handleGridKeyDown(e, idx, 0)}
                          />
                        </td>
                        <td className="border border-slate-300 px-2 py-1 text-right font-mono text-slate-700">
                          {comp?.totalBlows ?? '—'}
                        </td>
                        <td className={`border border-slate-300 p-0 ${canEdit ? 'bg-sky-50/50' : 'bg-white'}`}>
                          <NumInput
                            data-dcp-cell={`${idx}-1`}
                            className={numInputCls}
                            disabled={!canEdit}
                            value={row.scaleReadingMm}
                            onChangeNumber={(n) => updateRow(idx, { scaleReadingMm: n })}
                            onPaste={(e) => handleCellPaste(e, idx)}
                            onKeyDown={(e) => handleGridKeyDown(e, idx, 1)}
                          />
                        </td>
                        <td className="border border-slate-300 px-2 py-1 text-right font-mono text-slate-700">
                          {comp ? comp.readingMm.toFixed(1) : '—'}
                        </td>
                        <td className="border border-slate-300 px-2 py-1 text-right font-mono font-semibold text-slate-900">
                          {comp ? comp.depthCorrectedMm.toFixed(1) : '—'}
                        </td>
                        <td className="border border-slate-300 px-2 py-1 text-right font-mono text-brand-800">
                          {comp?.incrementalRateMmPerBlow != null ? comp.incrementalRateMmPerBlow.toFixed(2) : '—'}
                        </td>
                        <td className="border border-slate-300 px-2 py-1 text-right font-mono text-slate-600">
                          {comp?.cumulativeRateMmPerBlow != null ? comp.cumulativeRateMmPerBlow.toFixed(2) : '—'}
                        </td>
                        <td className="border border-slate-300 px-2 py-1 text-right font-mono font-semibold text-emerald-800">
                          {comp?.cbrPct != null ? comp.cbrPct.toFixed(2) : '—'}
                        </td>
                        <td className="border border-slate-300 px-2 py-1 text-center">
                          <input
                            type="checkbox"
                            disabled={!canEdit}
                            checked={!!row.rodExtended}
                            onChange={(e) => updateRow(idx, { rodExtended: e.target.checked })}
                          />
                        </td>
                        {canEdit && (
                          <td className="border border-slate-300 px-1 py-0.5 text-center">
                            {excelRows.length > 1 && (
                              <button
                                type="button"
                                className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600"
                                onClick={() => setExcelRows((p) => p.filter((_, i) => i !== idx))}
                                title="Delete row"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </td>
                        )}
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>

            {/* Sign-off Metadata Row matching Excel footer */}
            <div className="grid grid-cols-2 gap-3 rounded border border-slate-300 bg-slate-50 p-2.5 text-xs">
              <div className="flex items-center gap-2">
                <span className="w-32 font-semibold text-slate-600">Laboratory Analyst:</span>
                <input
                  className="input h-7 flex-1 text-xs"
                  disabled={!canEdit}
                  value={analystName}
                  onChange={(e) => setAnalystName(e.target.value)}
                />
              </div>
              <div className="flex items-center gap-2">
                <span className="w-32 font-semibold text-slate-600">Quality Manager:</span>
                <input
                  className="input h-7 flex-1 text-xs"
                  disabled={!canEdit}
                  value={qualityManagerName}
                  onChange={(e) => setQualityManagerName(e.target.value)}
                />
              </div>
            </div>

            {/* Dual Workbook Charts (CBR vs Depth, Blows vs Penetration Depth) */}
            {activePointRes.penetrationCurve.length >= 2 && (
              <div className="grid grid-cols-2 gap-4">
                <div className="h-72 rounded border border-slate-300 bg-white p-3">
                  <div className="mb-1 text-xs font-semibold text-slate-700">CBR (%) vs Depth (mm)</div>
                  <ResponsiveContainer>
                    <LineChart
                      data={activePointRes.cbrStepCurve ?? []}
                      margin={{ top: 10, right: 20, bottom: 22, left: 8 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                      <XAxis
                        dataKey="cbrPct"
                        type="number"
                        tick={{ fontSize: 11 }}
                        label={{ value: 'CBR (%)', position: 'insideBottom', offset: -12, fontSize: 11 }}
                      />
                      <YAxis
                        dataKey="depthMm"
                        type="number"
                        reversed
                        tick={{ fontSize: 11 }}
                        label={{ value: 'Depth (mm)', angle: -90, position: 'insideLeft', fontSize: 11 }}
                      />
                      <Tooltip />
                      <Line
                        type="linear"
                        dataKey="depthMm"
                        name="Depth (mm)"
                        stroke="#059669"
                        strokeWidth={2}
                        dot={false}
                      />
                    </LineChart>
                  </ResponsiveContainer>
                </div>

                <div className="h-72 rounded border border-slate-300 bg-white p-3">
                  <div className="mb-1 text-xs font-semibold text-slate-700">
                    No of Blows vs Penetration Depth (mm)
                  </div>
                  <ResponsiveContainer>
                    <LineChart
                      data={activePointRes.penetrationCurve}
                      margin={{ top: 10, right: 20, bottom: 22, left: 8 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                      <XAxis
                        dataKey="cumulativeBlows"
                        type="number"
                        tick={{ fontSize: 11 }}
                        label={{ value: 'Total Blows', position: 'insideBottom', offset: -12, fontSize: 11 }}
                      />
                      <YAxis
                        dataKey="depthMm"
                        type="number"
                        reversed
                        tick={{ fontSize: 11 }}
                        label={{ value: 'Depth (mm)', angle: -90, position: 'insideLeft', fontSize: 11 }}
                      />
                      <Tooltip />
                      <Line
                        type="monotone"
                        dataKey="depthMm"
                        name="Depth (mm)"
                        stroke="#2563eb"
                        strokeWidth={2}
                        dot={{ r: 2.5 }}
                      />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              </div>
            )}
          </div>
        )}

        {/* ======================= TAB 2: BEARING CAPACITIES ======================= */}
        {activeTab === 'BEARING_CAPACITY' && (
          <div className="space-y-4 p-3">
            <div className="flex flex-wrap items-center justify-between gap-3 rounded border border-slate-300 bg-slate-50 px-3 py-2 text-xs">
              <div>
                <div className="font-bold text-slate-900">{DCP_DOC_META.bcTitle}</div>
                <div className="text-slate-500">
                  Document No.: {DCP_DOC_META.bcDocNo} · Test Point: {activePoint.testPoint || '—'}
                </div>
              </div>
              <div className="flex items-center gap-4">
                <label className="flex items-center gap-1.5 font-medium text-slate-700">
                  Interval (m):
                  <NumInput
                    className="input h-7 w-20 text-right font-mono text-xs"
                    disabled={!canEdit}
                    value={activePoint.bearingIntervalM ?? 0.3}
                    onChangeNumber={(n) => updateActivePoint({ bearingIntervalM: n })}
                    onBlur={() => {
                      const val = activePoint.bearingIntervalM ?? 0.3
                      if (!Number.isFinite(val) || val < 0.1) updateActivePoint({ bearingIntervalM: 0.3 })
                    }}
                  />
                </label>
                <label className="flex items-center gap-1.5 font-medium text-slate-700">
                  Factor of Safety (FS):
                  <NumInput
                    className="input h-7 w-20 text-right font-mono text-xs"
                    disabled={!canEdit}
                    value={activePoint.bearingFactorOfSafety ?? 3}
                    onChangeNumber={(n) => updateActivePoint({ bearingFactorOfSafety: n })}
                    onBlur={() => {
                      const val = activePoint.bearingFactorOfSafety ?? 3
                      if (!Number.isFinite(val) || val < 1) updateActivePoint({ bearingFactorOfSafety: 3 })
                    }}
                  />
                </label>
              </div>
            </div>

            {!activePointRes.bearingCapacity || activePointRes.bearingCapacity.length === 0 ? (
              <EmptyState
                title="No bearing capacity intervals yet"
                hint={`Reach at least ${activePoint.bearingIntervalM ?? 0.3} m penetration depth on Tab 1 to sample bearing capacities.`}
              />
            ) : (
              <>
                <div className="overflow-auto rounded border border-slate-400">
                  <table className="w-full border-collapse text-xs">
                    <thead className="bg-slate-800 text-white">
                      <tr>
                        <th className="border border-slate-600 px-2 py-2 text-left">Location / Point</th>
                        <th className="border border-slate-600 px-2 py-2 text-right">Depth (m)</th>
                        <th className="border border-slate-600 px-2 py-2 text-right">
                          Penetration Index DN (mm/blow)
                        </th>
                        <th className="border border-slate-600 px-2 py-2 text-right">Approx. N-value</th>
                        <th className="border border-slate-600 px-2 py-2 text-right">UCS qu (kPa)</th>
                        <th className="border border-slate-600 px-2 py-2 text-right">Undrained Cohesion Cu (kPa)</th>
                        <th className="border border-slate-600 px-2 py-2 text-right">Ultimate BC (kPa)</th>
                        <th className="border border-slate-600 px-2 py-2 text-right">Allowable BC (kPa)</th>
                      </tr>
                    </thead>
                    <tbody>
                      {activePointRes.bearingCapacity.map((b, i) => (
                        <tr key={b.depthM} className="hover:bg-slate-50">
                          <td className="border border-slate-300 bg-slate-50 px-2 py-1 font-medium text-slate-800">
                            {i === 0 ? activePoint.testPoint || locationName || '—' : ''}
                          </td>
                          <td className="border border-slate-300 px-2 py-1 text-right font-mono font-semibold">
                            {b.depthM.toFixed(1)}
                          </td>
                          <td className={`border border-slate-300 p-0 ${canEdit ? 'bg-sky-50/50' : 'bg-white'}`}>
                            <div className="flex items-center justify-end gap-1 px-1">
                              {b.isManualOverride && canEdit && (
                                <button
                                  type="button"
                                  onClick={() => setOverrideDn(b.depthM, '')}
                                  className="text-amber-600 hover:text-amber-800"
                                  title="Reset to auto-sampled DCP value"
                                >
                                  <RotateCcw className="h-3 w-3" />
                                </button>
                              )}
                              <NumInput
                                className="h-7 w-20 bg-transparent text-right font-mono text-xs outline-none"
                                disabled={!canEdit}
                                value={b.penetrationIndexMmPerBlow}
                                onChangeText={(v) => setOverrideDn(b.depthM, v)}
                              />
                            </div>
                          </td>
                          <td className="border border-slate-300 px-2 py-1 text-right font-mono">
                            {b.approxNValue.toFixed(2)}
                          </td>
                          <td className="border border-slate-300 px-2 py-1 text-right font-mono">
                            {b.ucsQuKpa.toFixed(1)}
                          </td>
                          <td className="border border-slate-300 px-2 py-1 text-right font-mono">
                            {b.undrainedCohesionCuKpa.toFixed(1)}
                          </td>
                          <td className="border border-slate-300 px-2 py-1 text-right font-mono">
                            {b.ultimateBearingKpa.toFixed(1)}
                          </td>
                          <td className="border border-slate-300 px-2 py-1 text-right font-mono font-bold text-brand-800">
                            {b.allowableBearingKpa.toFixed(1)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {/* Allowable Bearing Capacity vs Depth Chart (Quadrant IV: +X at top, -Y going down) */}
                <AllowableBearingDepthChart
                  title={`Allowable Bearing Capacity (kPa) vs Depth (m) — ${activePoint.testPoint || 'Current Point'}`}
                  heightClass="h-72"
                  series={[
                    {
                      key: 'allowable',
                      name: activePoint.testPoint || 'Allowable BC (kPa)',
                      color: SERIES_COLORS[safePointIdx % SERIES_COLORS.length],
                      rows: activePointRes.bearingCapacity
                    }
                  ]}
                />

                {/* Verbatim Scheme-Design Engineering Notes */}
                <div className="space-y-1 rounded border border-slate-200 bg-slate-50 p-3 text-[11px] text-slate-600">
                  <p>
                    • For cohesive soils, qu = 13.1 × Design N-value is used for unconfined compressive strength qu,
                    undrained cohesion Cu = qu / 2, Ultimate bearing capacity = 5.14 × Cu, and Allowable bearing capacity
                    is evaluated using Factor of Safety FS = {activePoint.bearingFactorOfSafety ?? 3}.
                  </p>
                  <p>
                    • Estimates of Allowable Bearing capacity with settlement limited to approximately 25 mm for
                    cohesionless soils (Published by Terzaghi and Peck, 1967).
                  </p>
                  <p className="font-medium text-amber-800">
                    • Estimates of presumed allowable bearing capacity values are for scheme design, not detailed design.
                  </p>
                </div>
              </>
            )}
          </div>
        )}

        {/* ======================= TAB 3: PLOT SUMMARY (HLE/TF/S/1-0) ======================= */}
        {activeTab === 'PLOT_SUMMARY' && (
          <div className="space-y-4 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded border border-slate-300 bg-slate-50 px-3 py-2 text-xs">
              <div>
                <div className="font-bold text-slate-900">
                  {DCP_DOC_META.bcTitle} — PROJECT SUMMARY ({DCP_DOC_META.plotDocNo})
                </div>
                <div className="text-slate-500">
                  {projectName || 'Current Project'} · {plotItems.length} DCP point(s) consolidated
                </div>
              </div>
              {projectId && (
                <button
                  type="button"
                  className="btn-primary btn-sm"
                  disabled={exportBusy !== null}
                  onClick={() => void handleExportXlsx('project')}
                >
                  <FileSpreadsheet className="h-3.5 w-3.5" />
                  {exportBusy === 'project' ? 'Exporting…' : 'Export Full Multi-Point Workbook (.xlsx)'}
                </button>
              )}
            </div>

            {pointSeriesForSummary.length > 0 && (
              <AllowableBearingDepthChart
                title="Allowable Bearing Capacity (kPa) vs Depth (m) — All DCP Points"
                heightClass="h-80"
                series={pointSeriesForSummary}
              />
            )}

            <div className="overflow-auto rounded border border-slate-400">
              <table className="w-full border-collapse text-xs">
                <thead className="bg-slate-800 text-white">
                  <tr>
                    <th className="border border-slate-600 px-2 py-2 text-left">Test Point</th>
                    <th className="border border-slate-600 px-2 py-2 text-right">Depth (m)</th>
                    <th className="border border-slate-600 px-2 py-2 text-right">DN (mm/blow)</th>
                    <th className="border border-slate-600 px-2 py-2 text-right">Approx. N</th>
                    <th className="border border-slate-600 px-2 py-2 text-right">qu (kPa)</th>
                    <th className="border border-slate-600 px-2 py-2 text-right">Cu (kPa)</th>
                    <th className="border border-slate-600 px-2 py-2 text-right">Ultimate BC (kPa)</th>
                    <th className="border border-slate-600 px-2 py-2 text-right">Allowable BC (kPa)</th>
                    <th className="border border-slate-600 px-2 py-2 text-right">Point Min / Max (kPa)</th>
                  </tr>
                </thead>
                <tbody>
                  {plotItems.flatMap((item, itemIdx) =>
                    item.bearingCapacity.map((b, idx) => (
                      <tr key={`${item.id}-${item.pointId ?? itemIdx}-${b.depthM}`} className="hover:bg-slate-50">
                        <td className="border border-slate-300 bg-slate-50 px-2 py-1 font-semibold text-slate-800">
                          {idx === 0 ? `${item.testPoint} (${item.testReference})` : ''}
                        </td>
                        <td className="border border-slate-300 px-2 py-1 text-right font-mono">{b.depthM.toFixed(1)}</td>
                        <td className="border border-slate-300 px-2 py-1 text-right font-mono">
                          {b.penetrationIndexMmPerBlow.toFixed(2)}
                        </td>
                        <td className="border border-slate-300 px-2 py-1 text-right font-mono">
                          {b.approxNValue.toFixed(2)}
                        </td>
                        <td className="border border-slate-300 px-2 py-1 text-right font-mono">{b.ucsQuKpa.toFixed(1)}</td>
                        <td className="border border-slate-300 px-2 py-1 text-right font-mono">
                          {b.undrainedCohesionCuKpa.toFixed(1)}
                        </td>
                        <td className="border border-slate-300 px-2 py-1 text-right font-mono">
                          {b.ultimateBearingKpa.toFixed(1)}
                        </td>
                        <td className="border border-slate-300 px-2 py-1 text-right font-mono font-bold text-brand-800">
                          {b.allowableBearingKpa.toFixed(1)}
                        </td>
                        <td className="border border-slate-300 px-2 py-1 text-right font-mono text-[11px] text-slate-600">
                          {idx === 0 && item.bearingSummary.minAllowableKpa != null
                            ? `${item.bearingSummary.minAllowableKpa.toFixed(1)} – ${item.bearingSummary.maxAllowableKpa?.toFixed(1)}`
                            : ''}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
