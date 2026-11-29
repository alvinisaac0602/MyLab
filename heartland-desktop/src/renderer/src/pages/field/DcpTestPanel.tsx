import { useMemo, useRef, useState, type ClipboardEvent, type KeyboardEvent } from 'react'
import {
  ClipboardPaste,
  FileSpreadsheet,
  Layers,
  Plus,
  RotateCcw,
  Save,
  Sparkles,
  Trash2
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
  DCP_DOC_META,
  type DcpBearingOverrideInput,
  type DcpCbrCorrelation,
  type DcpExcelRowInput,
  type DcpProjectSummaryItem,
  type DcpRawInput,
  type DcpResult
} from '@shared/field'
import { computeDcpWorkbook, excelRowsToReadings, hydrateDcpExcelRows } from '@shared/dcpMath'
import { call } from '../../api'
import { useAsync } from '../../hooks'
import { Alert, EmptyState, useToast } from '../../components/ui'

/** Subset of Nakayomba FDN_RHS_SURFACE field readings (rows 17-42, including rod extension at row 38) for quick demo/verification. */
const NAKAYOMBA_SAMPLE_ROWS: DcpExcelRowInput[] = [
  { blows: 1, scaleReadingMm: 160 },
  { blows: 1, scaleReadingMm: 235 },
  { blows: 1, scaleReadingMm: 300 },
  { blows: 1, scaleReadingMm: 356 },
  { blows: 1, scaleReadingMm: 410 },
  { blows: 1, scaleReadingMm: 456 },
  { blows: 1, scaleReadingMm: 497 },
  { blows: 1, scaleReadingMm: 534 },
  { blows: 1, scaleReadingMm: 575 },
  { blows: 1, scaleReadingMm: 609 },
  { blows: 1, scaleReadingMm: 640 },
  { blows: 1, scaleReadingMm: 679 },
  { blows: 1, scaleReadingMm: 711 },
  { blows: 1, scaleReadingMm: 738 },
  { blows: 1, scaleReadingMm: 765 },
  { blows: 1, scaleReadingMm: 796 },
  { blows: 1, scaleReadingMm: 830 },
  { blows: 1, scaleReadingMm: 860 },
  { blows: 1, scaleReadingMm: 890 },
  { blows: 1, scaleReadingMm: 918 },
  { blows: 1, scaleReadingMm: 950 },
  { blows: 2, scaleReadingMm: 80, rodExtended: true },
  { blows: 2, scaleReadingMm: 142 },
  { blows: 2, scaleReadingMm: 202 },
  { blows: 2, scaleReadingMm: 274 },
  { blows: 2, scaleReadingMm: 345 },
  { blows: 2, scaleReadingMm: 407 },
  { blows: 2, scaleReadingMm: 461 },
  { blows: 2, scaleReadingMm: 508 },
  { blows: 2, scaleReadingMm: 546 },
  { blows: 2, scaleReadingMm: 581 },
  { blows: 2, scaleReadingMm: 604 },
  { blows: 2, scaleReadingMm: 635 },
  { blows: 2, scaleReadingMm: 670 },
  { blows: 2, scaleReadingMm: 701 },
  { blows: 2, scaleReadingMm: 735 },
  { blows: 2, scaleReadingMm: 760 },
  { blows: 2, scaleReadingMm: 794 },
  { blows: 2, scaleReadingMm: 820 },
  { blows: 2, scaleReadingMm: 850 },
  { blows: 2, scaleReadingMm: 879 },
  { blows: 2, scaleReadingMm: 908 },
  { blows: 2, scaleReadingMm: 935 },
  { blows: 2, scaleReadingMm: 963 }
]

export const DEFAULT_DCP_INPUT: DcpRawInput = {
  initialDepthMm: 0,
  soilProfileNotes: '',
  includeEmpiricalCbrEstimate: true,
  entryMode: 'HEARTLAND_EXCEL',
  zeroReadingMm: 75,
  testStartDepthM: 0,
  rodExtensionOffsetMm: 25,
  cbrCorrelation: 'HEARTLAND_TRL',
  bearingIntervalM: 0.3,
  bearingFactorOfSafety: 3,
  excelRows: [
    { blows: 1, scaleReadingMm: 160 },
    { blows: 1, scaleReadingMm: 235 },
    { blows: 1, scaleReadingMm: 300 },
    { blows: 1, scaleReadingMm: 356 },
    { blows: 1, scaleReadingMm: 410 }
  ],
  readings: [
    { cumulativeBlows: 0, penetrationMm: 0 },
    { cumulativeBlows: 1, penetrationMm: 85 },
    { cumulativeBlows: 2, penetrationMm: 160 },
    { cumulativeBlows: 3, penetrationMm: 225 },
    { cumulativeBlows: 4, penetrationMm: 281 },
    { cumulativeBlows: 5, penetrationMm: 335 }
  ]
}

const SERIES_COLORS = ['#1d4ed8', '#0f766e', '#b45309', '#7c3aed', '#be123c', '#0369a1']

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
  onSave
}: DcpTestPanelProps) {
  const toast = useToast()
  const gridRef = useRef<HTMLTableElement>(null)
  const init = initialInput ?? DEFAULT_DCP_INPUT
  const hydrated = useMemo(() => hydrateDcpExcelRows(init), [init])

  const [activeTab, setActiveTab] = useState<DcpSheetTab>('DCP_SHEET')
  const [testPoint, setTestPoint] = useState(init.testPoint ?? locationName ?? testReference ?? '')
  const [soilProfileNotes, setSoilProfileNotes] = useState(init.soilProfileNotes ?? '')
  const [weather, setWeather] = useState(init.weather ?? 'SUNNY')
  const [technicianName, setTechnicianName] = useState(init.technicianName || defaultTechName || '')
  const [analystName, setAnalystName] = useState(init.analystName ?? '')
  const [qualityManagerName, setQualityManagerName] = useState(init.qualityManagerName ?? '')

  const [zeroReadingMm, setZeroReadingMm] = useState<number>(hydrated.zeroReadingMm)
  const [testStartDepthM, setTestStartDepthM] = useState<number>(hydrated.testStartDepthM)
  const [rodExtensionOffsetMm, setRodExtensionOffsetMm] = useState<number>(hydrated.rodExtensionOffsetMm)
  const [cbrCorrelation, setCbrCorrelation] = useState<DcpCbrCorrelation>(
    init.cbrCorrelation ?? 'HEARTLAND_TRL'
  )
  const [bearingIntervalM, setBearingIntervalM] = useState<number>(init.bearingIntervalM ?? 0.3)
  const [bearingFactorOfSafety, setBearingFactorOfSafety] = useState<number>(
    init.bearingFactorOfSafety ?? 3
  )
  const [excelRows, setExcelRows] = useState<DcpExcelRowInput[]>(hydrated.excelRows)
  const [bearingOverrides, setBearingOverrides] = useState<DcpBearingOverrideInput[]>(
    init.bearingOverrides ?? []
  )

  const [showPasteBox, setShowPasteBox] = useState(false)
  const [pasteText, setPasteText] = useState('')
  const [exportBusy, setExportBusy] = useState<'point' | 'project' | null>(null)

  const draftInput: DcpRawInput = useMemo(
    () => ({
      initialDepthMm: testStartDepthM * 1000,
      soilProfileNotes,
      includeEmpiricalCbrEstimate: true,
      entryMode: 'HEARTLAND_EXCEL',
      testPoint,
      weather,
      technicianName,
      analystName,
      qualityManagerName,
      zeroReadingMm,
      testStartDepthM,
      rodExtensionOffsetMm,
      cbrCorrelation,
      bearingIntervalM,
      bearingFactorOfSafety,
      excelRows,
      bearingOverrides,
      readings: excelRowsToReadings(zeroReadingMm, testStartDepthM, rodExtensionOffsetMm, excelRows)
    }),
    [
      testPoint,
      soilProfileNotes,
      weather,
      technicianName,
      analystName,
      qualityManagerName,
      zeroReadingMm,
      testStartDepthM,
      rodExtensionOffsetMm,
      cbrCorrelation,
      bearingIntervalM,
      bearingFactorOfSafety,
      excelRows,
      bearingOverrides
    ]
  )

  // Live instant Excel calculation on every keystroke; prefers saved run if identical or live preview
  const liveCalc = useMemo(() => computeDcpWorkbook(draftInput), [draftInput])
  const liveRes = liveCalc.result
  const displayRes = result?.excelRows && !canEdit ? result : liveRes

  const projectSummaryReq = useAsync(
    () =>
      activeTab === 'PLOT_SUMMARY' && projectId
        ? call<DcpProjectSummaryItem[]>('field:dcpProjectSummary', { projectId })
        : Promise.resolve([] as DcpProjectSummaryItem[]),
    [activeTab, projectId, result?.totalBlows]
  )

  const updateRow = (idx: number, patch: Partial<DcpExcelRowInput>) =>
    setExcelRows((prev) => prev.map((r, i) => (i === idx ? { ...r, ...patch } : r)))

  const handleAddRow = () => {
    const last = excelRows[excelRows.length - 1]
    setExcelRows((prev) => [
      ...prev,
      {
        blows: last?.blows ?? 1,
        scaleReadingMm: last?.scaleReadingMm ?? zeroReadingMm,
        rodExtended: false
      }
    ])
  }

  const handleLoadSample = () => {
    setTestPoint(testPoint || 'FOUNDATION_RHS_SURFACE')
    setSoilProfileNotes('Reddish Brown Gravely SILT')
    setWeather('SUNNY')
    setZeroReadingMm(75)
    setTestStartDepthM(0)
    setRodExtensionOffsetMm(25)
    setCbrCorrelation('HEARTLAND_TRL')
    setBearingIntervalM(0.3)
    setBearingFactorOfSafety(3)
    setBearingOverrides([])
    setExcelRows(NAKAYOMBA_SAMPLE_ROWS)
    toast('success', 'Loaded Nakayomba FDN_RHS_SURFACE sample (44 readings incl. rod extension)')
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
    setBearingOverrides((prev) => {
      const filtered = prev.filter((o) => Math.abs(o.depthM - depthM) > 1e-4)
      if (!trimmed) return filtered
      const num = Number(trimmed)
      if (!Number.isFinite(num) || num <= 0) return prev
      return [...filtered, { depthM, penetrationIndexMmPerBlow: num }]
    })
  }

  // Merge live preview for current test with saved project points in Plot Summary
  const plotItems = useMemo(() => {
    const saved = projectSummaryReq.data ?? []
    const currentItem: DcpProjectSummaryItem = {
      id: testId ?? 0,
      testReference: testReference ?? 'CURRENT',
      testPoint: testPoint || locationName || 'Current Point',
      locationName: locationName ?? '',
      testDate: testDate ?? null,
      status: 'DRAFT',
      soilDescription: soilProfileNotes,
      zeroReadingMm,
      testStartDepthM,
      totalBlows: displayRes.totalBlows,
      finalDepthMm: displayRes.finalDepthMm,
      averageDpiMmPerBlow: displayRes.averageDpiMmPerBlow,
      bearingCapacity: displayRes.bearingCapacity ?? [],
      bearingSummary: displayRes.bearingSummary ?? {
        intervalM: bearingIntervalM,
        factorOfSafety: bearingFactorOfSafety,
        minAllowableKpa: null,
        maxAllowableKpa: null
      }
    }
    if (!testId) return [currentItem]
    const exists = saved.some((s) => s.id === testId)
    return exists ? saved.map((s) => (s.id === testId ? { ...s, ...currentItem, status: s.status } : s)) : [currentItem, ...saved]
  }, [
    projectSummaryReq.data,
    testId,
    testReference,
    testPoint,
    locationName,
    testDate,
    soilProfileNotes,
    zeroReadingMm,
    testStartDepthM,
    displayRes,
    bearingIntervalM,
    bearingFactorOfSafety
  ])

  const multiPointChartData = useMemo(() => {
    const depthSet = new Set<number>()
    for (const item of plotItems) {
      for (const b of item.bearingCapacity) depthSet.add(b.depthM)
    }
    const depths = Array.from(depthSet).sort((a, b) => a - b)
    return depths.map((d) => {
      const row: Record<string, number> = { depthM: d }
      plotItems.forEach((item, idx) => {
        const match = item.bearingCapacity.find((b) => Math.abs(b.depthM - d) < 1e-4)
        if (match) row[`pt_${idx}`] = match.allowableBearingKpa
      })
      return row
    })
  }, [plotItems])

  const excelComputedRows = displayRes.excelRows ?? []
  const cbrValues = excelComputedRows
    .map((r) => r.cbrPct)
    .filter((v): v is number => v !== null && Number.isFinite(v))

  const numInputCls =
    'h-7 w-full bg-transparent px-2 text-right font-mono text-xs outline-none focus:bg-white focus:ring-1 focus:ring-brand-500'
  const textInputCls =
    'h-7 w-full bg-transparent px-2 text-xs outline-none focus:bg-white focus:ring-1 focus:ring-brand-500'

  return (
    <div className="space-y-4">
      {/* Controlled Heartland Excel Header Banner */}
      <div className="overflow-hidden rounded-lg border border-slate-400 bg-white shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-300 bg-slate-100 px-3 py-2">
          <div>
            <div className="text-xs font-bold tracking-wide text-slate-900">
              HEARTLAND ENGINEERING SERVICES LABORATORY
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
                <button
                  type="button"
                  className="btn-secondary btn-sm"
                  onClick={handleLoadSample}
                  title="Load Nakayomba Suspension Bridge FDN_RHS_SURFACE verification readings"
                >
                  <Sparkles className="h-3.5 w-3.5" /> Load Nakayomba Sample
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

        {/* Excel-style Workbook Sheet Tabs */}
        <div className="flex items-center gap-1 border-b border-slate-300 bg-slate-200/70 px-3 pt-1.5">
          {[
            { id: 'DCP_SHEET' as const, label: `1. ${testPoint || 'DCP Test Sheet'} (${DCP_DOC_META.docNo})` },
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
                      value={technicianName}
                      onChange={(e) => setTechnicianName(e.target.value)}
                    />
                  </td>
                  <td className="w-40 border border-slate-300 bg-slate-100 px-2 py-1 font-semibold">
                    DCP Zero Reading (mm)
                  </td>
                  <td className={`w-28 border border-slate-300 p-0 ${canEdit ? 'bg-sky-50/50' : 'bg-white'}`}>
                    <input
                      className={numInputCls}
                      type="number"
                      step="any"
                      min="0"
                      disabled={!canEdit}
                      value={zeroReadingMm}
                      onChange={(e) => setZeroReadingMm(Number(e.target.value) || 0)}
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
                      value={testPoint}
                      onChange={(e) => setTestPoint(e.target.value)}
                    />
                  </td>
                  <td className="border border-slate-300 bg-slate-100 px-2 py-1 font-semibold">Weather</td>
                  <td className={`border border-slate-300 p-0 ${canEdit ? 'bg-sky-50/50' : 'bg-white'}`}>
                    <input
                      className={textInputCls}
                      disabled={!canEdit}
                      value={weather}
                      onChange={(e) => setWeather(e.target.value)}
                    />
                  </td>
                  <td className="border border-slate-300 bg-slate-100 px-2 py-1 font-semibold">
                    Test Started at (m)
                  </td>
                  <td className={`border border-slate-300 p-0 ${canEdit ? 'bg-sky-50/50' : 'bg-white'}`}>
                    <input
                      className={numInputCls}
                      type="number"
                      step="any"
                      min="0"
                      disabled={!canEdit}
                      value={testStartDepthM}
                      onChange={(e) => setTestStartDepthM(Number(e.target.value) || 0)}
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
                      value={soilProfileNotes}
                      onChange={(e) => setSoilProfileNotes(e.target.value)}
                    />
                  </td>
                  <td className="border border-slate-300 bg-slate-100 px-2 py-1 font-semibold">CBR Correlation</td>
                  <td className={`border border-slate-300 p-0 ${canEdit ? 'bg-sky-50/50' : 'bg-white'}`}>
                    <select
                      className={textInputCls}
                      disabled={!canEdit}
                      value={cbrCorrelation}
                      onChange={(e) => setCbrCorrelation(e.target.value as DcpCbrCorrelation)}
                    >
                      <option value="HEARTLAND_TRL">Heartland / TRL (2.48 - 1.057 log DN)</option>
                      <option value="ASTM_USACE">ASTM D6951 (2.465 - 1.12 log DN)</option>
                    </select>
                  </td>
                  <td className="border border-slate-300 bg-slate-100 px-2 py-1 font-semibold">
                    Rod Ext. Offset (mm)
                  </td>
                  <td className={`border border-slate-300 p-0 ${canEdit ? 'bg-sky-50/50' : 'bg-white'}`}>
                    <input
                      className={numInputCls}
                      type="number"
                      step="any"
                      min="0"
                      disabled={!canEdit}
                      value={rodExtensionOffsetMm}
                      onChange={(e) => setRodExtensionOffsetMm(Number(e.target.value) || 0)}
                    />
                  </td>
                </tr>
              </tbody>
            </table>

            {/* Summary KPI Strip */}
            <div className="grid grid-cols-5 gap-2 text-xs">
              <div className="rounded border border-slate-200 bg-slate-50 px-3 py-2">
                <div className="text-slate-500">Total Blows</div>
                <div className="font-mono text-sm font-bold text-slate-900">{displayRes.totalBlows}</div>
              </div>
              <div className="rounded border border-slate-200 bg-slate-50 px-3 py-2">
                <div className="text-slate-500">Final Depth Corrected</div>
                <div className="font-mono text-sm font-bold text-slate-900">
                  {displayRes.finalDepthMm} mm ({(displayRes.finalDepthMm / 1000).toFixed(2)} m)
                </div>
              </div>
              <div className="rounded border border-slate-200 bg-brand-50 px-3 py-2">
                <div className="text-brand-700">Average DPI</div>
                <div className="font-mono text-sm font-bold text-brand-900">
                  {displayRes.averageDpiMmPerBlow != null ? `${displayRes.averageDpiMmPerBlow} mm/blow` : '—'}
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
                  {displayRes.bearingSummary?.minAllowableKpa != null
                    ? `${displayRes.bearingSummary.minAllowableKpa.toFixed(1)} – ${displayRes.bearingSummary.maxAllowableKpa?.toFixed(1)} kPa`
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
                          <input
                            data-dcp-cell={`${idx}-0`}
                            className={numInputCls}
                            type="number"
                            min="1"
                            disabled={!canEdit}
                            value={row.blows}
                            onChange={(e) => updateRow(idx, { blows: Math.max(1, Math.round(Number(e.target.value) || 0)) })}
                            onPaste={(e) => handleCellPaste(e, idx)}
                            onKeyDown={(e) => handleGridKeyDown(e, idx, 0)}
                          />
                        </td>
                        <td className="border border-slate-300 px-2 py-1 text-right font-mono text-slate-700">
                          {comp?.totalBlows ?? '—'}
                        </td>
                        <td className={`border border-slate-300 p-0 ${canEdit ? 'bg-sky-50/50' : 'bg-white'}`}>
                          <input
                            data-dcp-cell={`${idx}-1`}
                            className={numInputCls}
                            type="number"
                            step="any"
                            min="0"
                            disabled={!canEdit}
                            value={row.scaleReadingMm}
                            onChange={(e) => updateRow(idx, { scaleReadingMm: Number(e.target.value) || 0 })}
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
            {displayRes.penetrationCurve.length >= 2 && (
              <div className="grid grid-cols-2 gap-4">
                <div className="h-72 rounded border border-slate-300 bg-white p-3">
                  <div className="mb-1 text-xs font-semibold text-slate-700">CBR (%) vs Depth (mm)</div>
                  <ResponsiveContainer>
                    <LineChart
                      data={displayRes.cbrStepCurve ?? []}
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
                      data={displayRes.penetrationCurve}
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
                  Document No.: {DCP_DOC_META.bcDocNo} · Test Point: {testPoint || '—'}
                </div>
              </div>
              <div className="flex items-center gap-4">
                <label className="flex items-center gap-1.5 font-medium text-slate-700">
                  Interval (m):
                  <input
                    className="input h-7 w-20 text-right font-mono text-xs"
                    type="number"
                    step="0.1"
                    min="0.1"
                    disabled={!canEdit}
                    value={bearingIntervalM}
                    onChange={(e) => setBearingIntervalM(Math.max(0.1, Number(e.target.value) || 0.3))}
                  />
                </label>
                <label className="flex items-center gap-1.5 font-medium text-slate-700">
                  Factor of Safety (FS):
                  <input
                    className="input h-7 w-20 text-right font-mono text-xs"
                    type="number"
                    step="0.5"
                    min="1"
                    disabled={!canEdit}
                    value={bearingFactorOfSafety}
                    onChange={(e) => setBearingFactorOfSafety(Math.max(1, Number(e.target.value) || 3))}
                  />
                </label>
              </div>
            </div>

            {!displayRes.bearingCapacity || displayRes.bearingCapacity.length === 0 ? (
              <EmptyState
                title="No bearing capacity intervals yet"
                hint={`Reach at least ${bearingIntervalM} m penetration depth on Tab 1 to sample bearing capacities.`}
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
                      {displayRes.bearingCapacity.map((b, i) => (
                        <tr key={b.depthM} className="hover:bg-slate-50">
                          <td className="border border-slate-300 bg-slate-50 px-2 py-1 font-medium text-slate-800">
                            {i === 0 ? testPoint || locationName || '—' : ''}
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
                              <input
                                className="h-7 w-20 bg-transparent text-right font-mono text-xs outline-none"
                                type="number"
                                step="any"
                                min="0.1"
                                disabled={!canEdit}
                                value={b.penetrationIndexMmPerBlow}
                                onChange={(e) => setOverrideDn(b.depthM, e.target.value)}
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

                {/* Allowable Bearing Capacity vs Depth Chart */}
                <div className="h-72 rounded border border-slate-300 bg-white p-3">
                  <div className="mb-1 text-xs font-semibold text-slate-700">
                    Allowable Bearing Capacity (kPa) vs Depth (m)
                  </div>
                  <ResponsiveContainer>
                    <LineChart
                      data={displayRes.bearingCapacity}
                      margin={{ top: 10, right: 20, bottom: 22, left: 10 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                      <XAxis
                        dataKey="allowableBearingKpa"
                        type="number"
                        tick={{ fontSize: 11 }}
                        label={{ value: 'Allowable Bearing Capacity (kPa)', position: 'insideBottom', offset: -12, fontSize: 11 }}
                      />
                      <YAxis
                        dataKey="depthM"
                        type="number"
                        reversed
                        tick={{ fontSize: 11 }}
                        label={{ value: 'Depth (m)', angle: -90, position: 'insideLeft', fontSize: 11 }}
                      />
                      <Tooltip />
                      <Line
                        type="monotone"
                        dataKey="allowableBearingKpa"
                        name="Allowable BC (kPa)"
                        stroke="#1d4ed8"
                        strokeWidth={2}
                        dot={{ r: 3 }}
                      />
                    </LineChart>
                  </ResponsiveContainer>
                </div>

                {/* Verbatim Scheme-Design Engineering Notes */}
                <div className="space-y-1 rounded border border-slate-200 bg-slate-50 p-3 text-[11px] text-slate-600">
                  <p>
                    • For cohesive soils, qu = 13.1 × Design N-value is used for unconfined compressive strength qu,
                    undrained cohesion Cu = qu / 2, Ultimate bearing capacity = 5.14 × Cu, and Allowable bearing capacity
                    is evaluated using Factor of Safety FS = {bearingFactorOfSafety}.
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

            {multiPointChartData.length > 0 && (
              <div className="h-80 rounded border border-slate-300 bg-white p-3">
                <div className="mb-1 text-xs font-semibold text-slate-700">
                  Allowable Bearing Capacity vs Depth — All Project DCP Points
                </div>
                <ResponsiveContainer>
                  <LineChart
                    data={multiPointChartData}
                    margin={{ top: 10, right: 20, bottom: 22, left: 10 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis
                      dataKey="depthM"
                      type="number"
                      tick={{ fontSize: 11 }}
                      label={{ value: 'Depth (m)', position: 'insideBottom', offset: -12, fontSize: 11 }}
                    />
                    <YAxis
                      tick={{ fontSize: 11 }}
                      label={{ value: 'Allowable BC (kPa)', angle: -90, position: 'insideLeft', fontSize: 11 }}
                    />
                    <Tooltip />
                    <Legend wrapperStyle={{ fontSize: 11 }} />
                    {plotItems.map((item, idx) => (
                      <Line
                        key={`${item.id}-${item.testPoint}`}
                        type="monotone"
                        dataKey={`pt_${idx}`}
                        name={item.testPoint}
                        stroke={SERIES_COLORS[idx % SERIES_COLORS.length]}
                        strokeWidth={2}
                        connectNulls
                        dot={{ r: 3 }}
                      />
                    ))}
                  </LineChart>
                </ResponsiveContainer>
              </div>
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
                  {plotItems.flatMap((item) =>
                    item.bearingCapacity.map((b, idx) => (
                      <tr key={`${item.id}-${item.testPoint}-${b.depthM}`} className="hover:bg-slate-50">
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
