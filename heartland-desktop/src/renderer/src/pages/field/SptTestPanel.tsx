import { useMemo, useState, type ClipboardEvent } from 'react'
import {
  ClipboardPaste,
  FileSpreadsheet,
  Layers,
  Plus,
  RotateCcw,
  Save,
  Sparkles,
  Trash2,
  TrendingDown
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
  SPT_DOC_META,
  SPT_FOUNDATION_WIDTHS,
  type SptExcelRowInput,
  type SptRawInput,
  type SptResult
} from '@shared/field'
import {
  computeSptWorkbook,
  hydrateSptExcelRows,
  roundSpt
} from '@shared/sptMath'
import { call } from '../../api'
import { EmptyState, useToast } from '../../components/ui'

/** Benchmark dataset from Katine Ochero Road (BH-01..BH-04) */
const KATINE_OCHERO_SAMPLE_ROWS: SptExcelRowInput[] = [
  { bhNo: 'BH-01 Km 34 + 080', depthFromM: 1.5, depthToM: 1.95, blowsText: '4,5,7', measuredN: 12, soilConsistency: 'Very Dense', cn: 1, eta1: 0.91, eta2: 0.75, eta3: 1, eta4: 1 },
  { bhNo: 'BH-01 Km 34 + 080', depthFromM: 3.0, depthToM: 3.45, blowsText: '5,8,39', measuredN: 47, soilConsistency: 'Very Dense', cn: 1, eta1: 0.91, eta2: 0.75, eta3: 1, eta4: 1 },
  { bhNo: 'BH-01 Km 34 + 080', depthFromM: 4.5, depthToM: 4.95, blowsText: '30,R,R', measuredN: 60, soilConsistency: 'Very Dense', cn: 1, eta1: 0.91, eta2: 0.75, eta3: 1, eta4: 1 },
  { bhNo: 'BH-02 Km 34 + 380', depthFromM: 1.5, depthToM: 1.95, blowsText: '8,11,13', measuredN: 24, soilConsistency: 'Very Dense', cn: 1, eta1: 0.91, eta2: 0.75, eta3: 1, eta4: 1 },
  { bhNo: 'BH-02 Km 34 + 380', depthFromM: 3.0, depthToM: 3.45, blowsText: '5,4,8', measuredN: 12, soilConsistency: 'Very Dense', cn: 1, eta1: 0.91, eta2: 0.75, eta3: 1, eta4: 1 },
  { bhNo: 'BH-02 Km 34 + 380', depthFromM: 4.5, depthToM: 4.95, blowsText: '3,6,8', measuredN: 14, soilConsistency: 'Very Dense', cn: 1, eta1: 0.91, eta2: 0.75, eta3: 1, eta4: 1 },
  { bhNo: 'BH-03 Km 34 + 700', depthFromM: 1.5, depthToM: 1.95, blowsText: '3,3,6', measuredN: 9, soilConsistency: 'Very Dense', cn: 1, eta1: 0.91, eta2: 0.75, eta3: 1, eta4: 1 },
  { bhNo: 'BH-03 Km 34 + 700', depthFromM: 3.0, depthToM: 3.45, blowsText: '3,4,6', measuredN: 10, soilConsistency: 'Very Dense', cn: 1, eta1: 0.91, eta2: 0.75, eta3: 1, eta4: 1 },
  { bhNo: 'BH-03 Km 34 + 700', depthFromM: 4.5, depthToM: 4.95, blowsText: '8,10,11', measuredN: 21, soilConsistency: 'Very Dense', cn: 1, eta1: 0.91, eta2: 0.75, eta3: 1, eta4: 1 },
  { bhNo: 'BH-04 Km 35 + 020', depthFromM: 1.5, depthToM: 1.95, blowsText: '4,5,8', measuredN: 13, soilConsistency: 'Very Dense', cn: 1, eta1: 0.91, eta2: 0.75, eta3: 1, eta4: 1 },
  { bhNo: 'BH-04 Km 35 + 020', depthFromM: 3.0, depthToM: 3.45, blowsText: 'R,R,R', measuredN: 60, soilConsistency: 'Very Dense', cn: 1, eta1: 0.91, eta2: 0.75, eta3: 1, eta4: 1 },
  { bhNo: 'BH-04 Km 35 + 020', depthFromM: 4.5, depthToM: 4.95, blowsText: 'R,R,R', measuredN: 60, soilConsistency: 'Very Dense', cn: 1, eta1: 0.91, eta2: 0.75, eta3: 1, eta4: 1 }
]

/** Benchmark dataset from Uganda Human Rights Commission (UHRC) */
const UHRC_SAMPLE_ROWS: SptExcelRowInput[] = [
  { bhNo: 'BH-02', depthFromM: 1.5, depthToM: 1.95, blowsText: '2,2,2', measuredN: 4, soilConsistency: 'Very Dense', cn: 1, eta1: 0.91, eta2: 0.75, eta3: 1, eta4: 1 },
  { bhNo: 'BH-02', depthFromM: 3.0, depthToM: 3.45, blowsText: '2,2,2', measuredN: 4, soilConsistency: 'Very Dense', cn: 1, eta1: 0.91, eta2: 0.75, eta3: 1, eta4: 1 },
  { bhNo: 'BH-02', depthFromM: 4.5, depthToM: 4.95, blowsText: '3,3,4', measuredN: 7, soilConsistency: 'Very Dense', cn: 1, eta1: 0.91, eta2: 0.75, eta3: 1, eta4: 1 },
  { bhNo: 'BH-02', depthFromM: 6.0, depthToM: 6.45, blowsText: '2,4,6', measuredN: 10, soilConsistency: 'Very Dense', cn: 1, eta1: 0.91, eta2: 0.75, eta3: 1, eta4: 1 },
  { bhNo: 'BH-02', depthFromM: 7.5, depthToM: 7.95, blowsText: '4,4,6', measuredN: 10, soilConsistency: 'Very Dense', cn: 1, eta1: 0.91, eta2: 0.75, eta3: 1, eta4: 1 },
  { bhNo: 'BH-02', depthFromM: 9.0, depthToM: 9.45, blowsText: '3,7,7', measuredN: 14, soilConsistency: 'Very Dense', cn: 1, eta1: 0.91, eta2: 0.75, eta3: 1, eta4: 1 },
  { bhNo: 'BH-02', depthFromM: 10.5, depthToM: 10.95, blowsText: '4,7,8', measuredN: 15, soilConsistency: 'Very Dense', cn: 1, eta1: 0.91, eta2: 0.75, eta3: 1, eta4: 1 },
  { bhNo: 'BH-02', depthFromM: 12.0, depthToM: 12.45, blowsText: '7,8,9', measuredN: 17, soilConsistency: 'Very Dense', cn: 1, eta1: 0.91, eta2: 0.75, eta3: 1, eta4: 1 },
  { bhNo: 'BH-02', depthFromM: 13.5, depthToM: 13.95, blowsText: '7,8,10', measuredN: 18, soilConsistency: 'Very Dense', cn: 1, eta1: 0.91, eta2: 0.75, eta3: 1, eta4: 1 },
  { bhNo: 'BH-02', depthFromM: 15.0, depthToM: 15.45, blowsText: '7,10,12', measuredN: 22, soilConsistency: 'Very Dense', cn: 1, eta1: 0.91, eta2: 0.75, eta3: 1, eta4: 1 }
]

export const DEFAULT_SPT_INPUT: SptRawInput = {
  depthFromM: 1.5,
  seatingBlows: 3,
  seatingPenetrationMm: 150,
  increment1Blows: 5,
  increment1PenetrationMm: 150,
  increment2Blows: 6,
  increment2PenetrationMm: 150,
  groundwaterDepthM: null,
  soilDescription: '',
  hammerType: 'Automatic trip hammer',
  energyRatioPct: null,
  cbFactor: null,
  csFactor: null,
  crFactor: null,
  entryMode: 'HEARTLAND_EXCEL',
  bhNo: 'BH-01',
  projectTitle: '',
  clientName: '',
  clientContact: '',
  clientAddress: '',
  location: '',
  testingDate: '',
  technicianName: 'Danson Muhereza',
  qualityManagerName: 'Brendah Iribagiza. O',
  excelRows: [
    { bhNo: 'BH-01', depthFromM: 1.5, depthToM: 1.95, blowsText: '4,5,7', measuredN: 12, soilConsistency: 'Very Dense', cn: 1, eta1: 0.91, eta2: 0.75, eta3: 1, eta4: 1 }
  ]
}

export function SptTestPanel({
  testId,
  projectId,
  projectName,
  locationName,
  testReference,
  testDate,
  technicianName: parentTechName,
  initialInput,
  result: _savedResult,
  canEdit,
  busy,
  onSave
}: {
  testId?: number
  projectId?: number
  projectName?: string
  locationName?: string
  testReference?: string
  testDate?: string | null
  technicianName?: string | null
  initialInput: SptRawInput | null
  result: SptResult | null
  canEdit: boolean
  busy: boolean
  onSave: (input: SptRawInput) => Promise<void>
}) {
  const toast = useToast()
  const init = initialInput ?? DEFAULT_SPT_INPUT

  // Active Tab state
  const [activeTab, setActiveTab] = useState<'main' | 'kd' | 'charts'>('main')

  // Header metadata state
  const [bhNo, setBhNo] = useState(init.bhNo || locationName || 'BH-01')
  const [projectTitle, setProjectTitle] = useState(init.projectTitle || projectName || '')
  const [clientName, setClientName] = useState(init.clientName || '')
  const [location, setLocation] = useState(init.location || locationName || '')
  const [testingDate, setTestingDate] = useState(init.testingDate || testDate || '')
  const [technicianName, setTechnicianName] = useState(init.technicianName || parentTechName || 'Danson Muhereza')
  const [qualityManagerName, setQualityManagerName] = useState(init.qualityManagerName || 'Brendah Iribagiza. O')

  // Excel rows state
  const [excelRows, setExcelRows] = useState<SptExcelRowInput[]>(() => {
    return hydrateSptExcelRows(init)
  })

  // Selected row for editing
  const [selectedRowIndex, setSelectedRowIndex] = useState<number | null>(null)
  const [exportBusy, setExportBusy] = useState<string | null>(null)

  // Live calculation of current workbook
  const liveWorkbook = useMemo(() => {
    const raw: SptRawInput = {
      depthFromM: excelRows[0]?.depthFromM ?? 1.5,
      seatingBlows: 3,
      seatingPenetrationMm: 150,
      increment1Blows: 5,
      increment1PenetrationMm: 150,
      increment2Blows: 6,
      increment2PenetrationMm: 150,
      groundwaterDepthM: null,
      soilDescription: excelRows[0]?.soilConsistency ?? 'Very Dense',
      hammerType: 'Automatic trip hammer',
      energyRatioPct: null,
      cbFactor: null,
      csFactor: null,
      crFactor: null,
      entryMode: 'HEARTLAND_EXCEL',
      bhNo,
      projectTitle,
      clientName,
      location,
      testingDate,
      technicianName,
      qualityManagerName,
      excelRows
    }
    return computeSptWorkbook(raw)
  }, [bhNo, projectTitle, clientName, location, testingDate, technicianName, qualityManagerName, excelRows])

  const computedRows = liveWorkbook.result.excelRows ?? []

  // Row update handlers
  const updateRowField = <K extends keyof SptExcelRowInput>(
    index: number,
    field: K,
    val: SptExcelRowInput[K]
  ) => {
    setExcelRows((prev) => {
      const next = [...prev]
      const target = { ...next[index], [field]: val }
      next[index] = target
      return next
    })
  }

  const addRow = () => {
    const last = excelRows[excelRows.length - 1]
    const nextStart = last ? roundSpt(last.depthToM, 2) : 1.5
    const nextEnd = roundSpt(nextStart + 0.45, 2)
    const newRow: SptExcelRowInput = {
      bhNo: last?.bhNo || bhNo || 'BH-01',
      depthFromM: nextStart,
      depthToM: nextEnd,
      blowsText: '4,5,7',
      measuredN: 12,
      soilConsistency: last?.soilConsistency || 'Very Dense',
      cn: 1,
      eta1: 0.91,
      eta2: 0.75,
      eta3: 1,
      eta4: 1
    }
    setExcelRows((prev) => [...prev, newRow])
    setSelectedRowIndex(excelRows.length)
  }

  const removeRow = (index: number) => {
    if (excelRows.length <= 1) {
      toast('error', 'A test must have at least one test depth row.')
      return
    }
    setExcelRows((prev) => prev.filter((_, i) => i !== index))
    if (selectedRowIndex === index) setSelectedRowIndex(null)
  }

  const loadKatineSample = () => {
    setBhNo('BH-01 Km 34 + 080')
    setProjectTitle('GEOTECHNICAL INVESTIGATIONS FOR KATINE OCHERO ROAD IN KABERAMAIDO DISTRICT')
    setClientName('SARI/ADMAS')
    setLocation('KABERAMAIDO DISTRICT')
    setTestingDate('2026-09-28')
    setExcelRows(KATINE_OCHERO_SAMPLE_ROWS)
    toast('success', 'Loaded Katine Ochero road investigation sample (12 intervals across BH-01..BH-04).')
  }

  const loadUhrcSample = () => {
    setBhNo('BH-02')
    setProjectTitle('GEOTECHNICAL INVESTIGATIONS FOR THE FEASIBILITY STUDY OF UHRC')
    setClientName('UGANDA HUMAN RIGHTS COMMISSION')
    setLocation('ALONG BUGANDA ROAD – KAMPALA CAPITAL CITY')
    setTestingDate('2026-07-16')
    setExcelRows(UHRC_SAMPLE_ROWS)
    toast('success', 'Loaded UHRC Buganda Road investigation sample (10 depths from 1.5m to 15.0m).')
  }

  // Handle TSV paste from Excel
  const handlePasteSpreadsheet = (e: ClipboardEvent<HTMLDivElement>) => {
    const text = e.clipboardData.getData('text/plain')
    if (!text || !text.includes('\t')) return

    const lines = text.trim().split(/\r?\n/)
    const parsedRows: SptExcelRowInput[] = []

    for (const line of lines) {
      const cols = line.split('\t').map((c) => c.trim())
      if (cols.length < 3) continue
      // Possible layouts:
      // Layout A: [BH, DepthFrom, DepthTo, Blows, MeasuredN, ...]
      // Layout B: [DepthFrom, DepthTo, Blows, MeasuredN, ...]
      let rowBh = bhNo
      let dFrom = 0
      let dTo = 0
      let blows = ''
      let nVal: number | null = null

      if (isNaN(Number(cols[0])) && cols.length >= 4) {
        rowBh = cols[0] || bhNo
        dFrom = Number(cols[1])
        dTo = Number(cols[2])
        blows = cols[3]
        nVal = cols[4] ? Number(cols[4]) : null
      } else {
        dFrom = Number(cols[0])
        dTo = Number(cols[1])
        blows = cols[2]
        nVal = cols[3] ? Number(cols[3]) : null
      }

      if (isNaN(dFrom) || isNaN(dTo)) continue

      parsedRows.push({
        bhNo: rowBh,
        depthFromM: dFrom,
        depthToM: dTo,
        blowsText: blows,
        measuredN: nVal && !isNaN(nVal) ? nVal : null,
        soilConsistency: 'Very Dense',
        cn: 1,
        eta1: 0.91,
        eta2: 0.75,
        eta3: 1,
        eta4: 1
      })
    }

    if (parsedRows.length > 0) {
      e.preventDefault()
      setExcelRows(parsedRows)
      toast('success', `Pasted and hydrated ${parsedRows.length} SPT rows from clipboard.`)
    }
  }

  // Export native .xlsx
  const handleExportXlsx = async (scope: 'test' | 'project') => {
    if (!testId && !projectId) return
    setExportBusy(scope)
    try {
      const payload = scope === 'test' && testId ? { id: testId } : { projectId }
      const res = await call<{ saved: boolean; filename?: string; sheetCount?: number }>(
        'field:exportSptXlsx',
        payload
      )
      if (res.saved) {
        toast('success', `Exported HLE/TF/FD/06 Excel workbook (${res.sheetCount ?? 2} sheets) successfully!`)
      }
    } catch (e) {
      toast('error', (e as Error).message)
    } finally {
      setExportBusy(null)
    }
  }

  // Save handler
  const handleSaveAll = async () => {
    const rawToSave: SptRawInput = {
      depthFromM: excelRows[0]?.depthFromM ?? 1.5,
      seatingBlows: computedRows[0]?.seatingBlows ?? 3,
      seatingPenetrationMm: 150,
      increment1Blows: computedRows[0]?.driveBlows1 ?? 5,
      increment1PenetrationMm: 150,
      increment2Blows: computedRows[0]?.driveBlows2 ?? 6,
      increment2PenetrationMm: 150,
      groundwaterDepthM: null,
      soilDescription: excelRows[0]?.soilConsistency ?? 'Very Dense',
      hammerType: 'Automatic trip hammer',
      energyRatioPct: null,
      cbFactor: null,
      csFactor: null,
      crFactor: null,
      entryMode: 'HEARTLAND_EXCEL',
      bhNo,
      projectTitle,
      clientName,
      location,
      testingDate,
      technicianName,
      qualityManagerName,
      excelRows
    }
    await onSave(rawToSave)
    toast('success', `Saved ${excelRows.length} SPT test interval(s) to test form HLE/TF/FD/06.`)
  }

  // Summary statistics
  const distinctBoreholes = useMemo(() => {
    return new Set(computedRows.map((r) => r.bhNo || bhNo)).size
  }, [computedRows, bhNo])

  const refusalCount = useMemo(() => {
    return computedRows.filter((r) => r.isRefusal).length
  }, [computedRows])

  // Chart series: Depth vs Qall for B=1, 2, 3, 5, 7m
  const chartData = useMemo(() => {
    return computedRows.map((r) => ({
      depth: r.depthFromM,
      label: `${r.depthFromM}m`,
      n55: r.n55,
      qall_1m: r.qall[1] ?? 0,
      qall_2m: r.qall[2] ?? 0,
      qall_3m: r.qall[3] ?? 0,
      qall_5m: r.qall[5] ?? 0,
      qall_7m: r.qall[7] ?? 0
    }))
  }, [computedRows])

  return (
    <div className="space-y-4" onPaste={handlePasteSpreadsheet}>
      {/* 1. Official Document Control Header Banner */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        <div className="bg-gradient-to-r from-slate-900 via-sky-950 to-slate-900 px-5 py-3 text-white">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <FileSpreadsheet className="h-5 w-5 text-sky-400" />
                <span className="font-bold tracking-tight text-white">HEARTLAND ENGINEERING SERVICES LABORATORY</span>
                <span className="rounded bg-sky-500/20 px-2 py-0.5 text-xs font-semibold text-sky-300">
                  {SPT_DOC_META.docNo}
                </span>
              </div>
              <p className="mt-0.5 text-xs text-slate-300">
                {SPT_DOC_META.title} — Issue {SPT_DOC_META.issueNo}, Rev. {SPT_DOC_META.revNo} (Effective: {SPT_DOC_META.effectiveDate})
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={loadKatineSample}
                className="btn-ghost btn-xs text-xs text-sky-200 hover:bg-white/10"
                title="Load Katine Ochero road investigation benchmark"
              >
                <Sparkles className="mr-1 h-3.5 w-3.5 text-amber-300" />
                Katine Sample
              </button>
              <button
                type="button"
                onClick={loadUhrcSample}
                className="btn-ghost btn-xs text-xs text-sky-200 hover:bg-white/10"
                title="Load UHRC feasibility study benchmark"
              >
                <Sparkles className="mr-1 h-3.5 w-3.5 text-amber-300" />
                UHRC Sample
              </button>
              <button
                type="button"
                onClick={() => handleExportXlsx('test')}
                disabled={Boolean(exportBusy)}
                className="btn-secondary btn-xs bg-white/10 text-xs text-white hover:bg-white/20"
              >
                <FileSpreadsheet className="mr-1 h-3.5 w-3.5 text-emerald-400" />
                {exportBusy === 'test' ? 'Exporting...' : 'Export .xlsx'}
              </button>
              {canEdit && (
                <button
                  type="button"
                  onClick={handleSaveAll}
                  disabled={busy}
                  className="btn-primary btn-xs bg-sky-600 text-xs hover:bg-sky-500"
                >
                  <Save className="mr-1 h-3.5 w-3.5" />
                  Save
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Project & Borehole Metadata Strip */}
        <div className="grid grid-cols-2 gap-3 border-b border-slate-200 bg-slate-50/70 p-3 text-xs md:grid-cols-7">
          <div>
            <label className="font-semibold text-slate-600">Test Reference</label>
            <div className="mt-1 font-mono text-xs font-semibold text-slate-800">
              {testReference || 'FT-SPT'}
            </div>
          </div>
          <div>
            <label className="font-semibold text-slate-600">Borehole / Location</label>
            <input
              type="text"
              disabled={!canEdit}
              className="mt-1 w-full rounded border border-slate-300 bg-white px-2 py-1 font-mono text-xs text-slate-900 focus:border-sky-500 focus:outline-none"
              value={bhNo}
              onChange={(e) => setBhNo(e.target.value)}
              placeholder="e.g. BH-01 Km 34 + 080"
            />
          </div>
          <div>
            <label className="font-semibold text-slate-600">Project Title</label>
            <input
              type="text"
              disabled={!canEdit}
              className="mt-1 w-full rounded border border-slate-300 bg-white px-2 py-1 text-xs text-slate-900 focus:border-sky-500 focus:outline-none"
              value={projectTitle}
              onChange={(e) => setProjectTitle(e.target.value)}
              placeholder="Geotechnical Investigations"
            />
          </div>
          <div>
            <label className="font-semibold text-slate-600">Client</label>
            <input
              type="text"
              disabled={!canEdit}
              className="mt-1 w-full rounded border border-slate-300 bg-white px-2 py-1 text-xs text-slate-900 focus:border-sky-500 focus:outline-none"
              value={clientName}
              onChange={(e) => setClientName(e.target.value)}
              placeholder="Client / Authority"
            />
          </div>
          <div>
            <label className="font-semibold text-slate-600">Testing Date</label>
            <input
              type="date"
              disabled={!canEdit}
              className="mt-1 w-full rounded border border-slate-300 bg-white px-2 py-1 font-mono text-xs text-slate-900 focus:border-sky-500 focus:outline-none"
              value={testingDate}
              onChange={(e) => setTestingDate(e.target.value)}
            />
          </div>
          <div>
            <label className="font-semibold text-slate-600">Technician</label>
            <input
              type="text"
              disabled={!canEdit}
              className="mt-1 w-full rounded border border-slate-300 bg-white px-2 py-1 text-xs text-slate-900 focus:border-sky-500 focus:outline-none"
              value={technicianName}
              onChange={(e) => setTechnicianName(e.target.value)}
              placeholder="Technician"
            />
          </div>
          <div>
            <label className="font-semibold text-slate-600">Quality Manager</label>
            <input
              type="text"
              disabled={!canEdit}
              className="mt-1 w-full rounded border border-slate-300 bg-white px-2 py-1 text-xs text-slate-900 focus:border-sky-500 focus:outline-none"
              value={qualityManagerName}
              onChange={(e) => setQualityManagerName(e.target.value)}
              placeholder="Quality Manager"
            />
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="flex border-b border-slate-200 bg-white px-4">
          <button
            type="button"
            onClick={() => setActiveTab('main')}
            className={`flex items-center gap-2 border-b-2 px-4 py-2.5 text-xs font-semibold transition-colors ${
              activeTab === 'main'
                ? 'border-sky-600 text-sky-700'
                : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
          >
            <FileSpreadsheet className="h-4 w-4" />
            1. SPT Data & Bearing Capacity (HLE/TF/FD/06)
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('kd')}
            className={`flex items-center gap-2 border-b-2 px-4 py-2.5 text-xs font-semibold transition-colors ${
              activeTab === 'kd'
                ? 'border-sky-600 text-sky-700'
                : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
          >
            <Layers className="h-4 w-4" />
            2. Depth-Adjusted Kd & Qn Analysis
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('charts')}
            className={`flex items-center gap-2 border-b-2 px-4 py-2.5 text-xs font-semibold transition-colors ${
              activeTab === 'charts'
                ? 'border-sky-600 text-sky-700'
                : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
          >
            <TrendingDown className="h-4 w-4" />
            3. Bearing Capacity Curves & Charts
          </button>
        </div>
      </div>

      {/* TAB 1: Main SPT Data & Qall Spreadsheet */}
      {activeTab === 'main' && (
        <div className="space-y-3">
          {/* Action Toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs text-slate-600">
              <span className="font-semibold text-slate-800">{excelRows.length} interval(s)</span>
              <span>across</span>
              <span className="font-semibold text-slate-800">{distinctBoreholes} borehole(s)</span>
              {refusalCount > 0 && (
                <span className="rounded bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-800">
                  {refusalCount} refusal interval(s)
                </span>
              )}
            </div>
            {canEdit && (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={addRow}
                  className="btn-secondary btn-xs flex items-center gap-1 text-xs"
                >
                  <Plus className="h-3.5 w-3.5 text-emerald-600" />
                  Add Row
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (confirm('Reset spreadsheet rows to default?')) {
                      setExcelRows(DEFAULT_SPT_INPUT.excelRows ?? [])
                    }
                  }}
                  className="btn-ghost btn-xs flex items-center gap-1 text-xs text-slate-600 hover:text-slate-900"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Reset
                </button>
              </div>
            )}
          </div>

          {/* Excel Spreadsheet Grid */}
          <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="bg-slate-900 text-white">
                  <th rowSpan={2} className="border border-slate-700 px-2.5 py-1.5 font-semibold">BH No.</th>
                  <th colSpan={2} className="border border-slate-700 px-2 py-1 text-center font-semibold">SPT Depth (m)</th>
                  <th rowSpan={2} className="border border-slate-700 px-2 py-1.5 font-semibold">Blows Count</th>
                  <th rowSpan={2} className="border border-slate-700 px-2 py-1.5 text-right font-semibold">N</th>
                  <th rowSpan={2} className="border border-slate-700 px-2 py-1.5 font-semibold">Soil Consistency</th>
                  <th colSpan={5} className="border border-slate-700 px-2 py-1 text-center font-semibold">Correction Factors</th>
                  <th rowSpan={2} className="border border-slate-700 px-2 py-1.5 text-right font-semibold">CER</th>
                  <th rowSpan={2} className="border border-slate-700 px-2 py-1.5 text-right font-semibold">N55</th>
                  <th colSpan={7} className="border border-slate-700 px-2 py-1 text-center font-semibold">
                    Allowable Bearing Capacity, Qall (kPa) for Foundation Width B (m)
                  </th>
                  {canEdit && <th rowSpan={2} className="border border-slate-700 px-2 py-1.5 text-center">Actions</th>}
                </tr>
                <tr className="bg-slate-800 text-[11px] text-slate-300">
                  <th className="border border-slate-700 px-2 py-1 text-center">From</th>
                  <th className="border border-slate-700 px-2 py-1 text-center">To</th>
                  <th className="border border-slate-700 px-1.5 py-1 text-center" title="Overburden factor (Burt 2007)">CN</th>
                  <th className="border border-slate-700 px-1.5 py-1 text-center" title="Hammer factor">ƞ1</th>
                  <th className="border border-slate-700 px-1.5 py-1 text-center" title="Rod length factor">ƞ2</th>
                  <th className="border border-slate-700 px-1.5 py-1 text-center" title="Sampler factor">ƞ3</th>
                  <th className="border border-slate-700 px-1.5 py-1 text-center" title="Borehole dia factor">ƞ4</th>
                  {SPT_FOUNDATION_WIDTHS.map((b) => (
                    <th key={b} className="border border-slate-700 px-2 py-1 text-right font-mono font-medium">
                      {b}m
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {computedRows.map((r, idx) => {
                  const isSelected = selectedRowIndex === idx
                  return (
                    <tr
                      key={idx}
                      onClick={() => setSelectedRowIndex(idx)}
                      className={`cursor-pointer transition-colors ${
                        isSelected
                          ? 'bg-sky-50/80 font-medium'
                          : idx % 2 === 0
                            ? 'bg-white hover:bg-slate-50'
                            : 'bg-slate-50/40 hover:bg-slate-100/60'
                      }`}
                    >
                      {/* Col A: BH No */}
                      <td className="border border-slate-200 px-2 py-1">
                        <input
                          type="text"
                          disabled={!canEdit}
                          className="w-24 rounded border border-transparent bg-transparent px-1 py-0.5 font-mono text-xs focus:border-sky-500 focus:bg-white focus:outline-none"
                          value={excelRows[idx]?.bhNo || ''}
                          onChange={(e) => updateRowField(idx, 'bhNo', e.target.value)}
                          placeholder="BH-01"
                        />
                      </td>

                      {/* Col B: Depth From */}
                      <td className="border border-slate-200 px-1.5 py-1">
                        <input
                          type="number"
                          step="0.1"
                          disabled={!canEdit}
                          className="w-14 rounded border border-transparent bg-transparent px-1 py-0.5 text-center font-mono text-xs focus:border-sky-500 focus:bg-white focus:outline-none"
                          value={excelRows[idx]?.depthFromM ?? ''}
                          onChange={(e) => updateRowField(idx, 'depthFromM', Number(e.target.value))}
                        />
                      </td>

                      {/* Col C: Depth To */}
                      <td className="border border-slate-200 px-1.5 py-1">
                        <input
                          type="number"
                          step="0.05"
                          disabled={!canEdit}
                          className="w-14 rounded border border-transparent bg-transparent px-1 py-0.5 text-center font-mono text-xs focus:border-sky-500 focus:bg-white focus:outline-none"
                          value={excelRows[idx]?.depthToM ?? ''}
                          onChange={(e) => updateRowField(idx, 'depthToM', Number(e.target.value))}
                        />
                      </td>

                      {/* Col D: Blows count text */}
                      <td className="border border-slate-200 px-2 py-1">
                        <input
                          type="text"
                          disabled={!canEdit}
                          className="w-24 rounded border border-transparent bg-transparent px-1 py-0.5 font-mono text-xs focus:border-sky-500 focus:bg-white focus:outline-none"
                          value={excelRows[idx]?.blowsText || ''}
                          onChange={(e) => updateRowField(idx, 'blowsText', e.target.value)}
                          placeholder="4,5,7"
                        />
                      </td>

                      {/* Col E: Measured N */}
                      <td className="border border-slate-200 px-2 py-1 text-right font-mono font-semibold">
                        {r.isRefusal ? (
                          <span className="text-amber-700">{r.measuredN} (R)</span>
                        ) : (
                          <span>{r.measuredN}</span>
                        )}
                      </td>

                      {/* Col F: Soil Consistency */}
                      <td className="border border-slate-200 px-2 py-1">
                        <input
                          type="text"
                          disabled={!canEdit}
                          className="w-24 rounded border border-transparent bg-transparent px-1 py-0.5 text-xs focus:border-sky-500 focus:bg-white focus:outline-none"
                          value={excelRows[idx]?.soilConsistency || r.soilConsistency}
                          onChange={(e) => updateRowField(idx, 'soilConsistency', e.target.value)}
                        />
                      </td>

                      {/* Correction factors CN, ƞ1..ƞ4 */}
                      <td className="border border-slate-200 px-1 py-1 text-center font-mono text-[11px]">
                        <input
                          type="number"
                          step="0.05"
                          disabled={!canEdit}
                          className="w-10 rounded border border-transparent bg-transparent text-center focus:border-sky-500 focus:bg-white"
                          value={excelRows[idx]?.cn ?? 1}
                          onChange={(e) => updateRowField(idx, 'cn', Number(e.target.value))}
                        />
                      </td>
                      <td className="border border-slate-200 px-1 py-1 text-center font-mono text-[11px]">
                        <input
                          type="number"
                          step="0.01"
                          disabled={!canEdit}
                          className="w-11 rounded border border-transparent bg-transparent text-center focus:border-sky-500 focus:bg-white"
                          value={excelRows[idx]?.eta1 ?? 0.91}
                          onChange={(e) => updateRowField(idx, 'eta1', Number(e.target.value))}
                        />
                      </td>
                      <td className="border border-slate-200 px-1 py-1 text-center font-mono text-[11px]">
                        <input
                          type="number"
                          step="0.01"
                          disabled={!canEdit}
                          className="w-11 rounded border border-transparent bg-transparent text-center focus:border-sky-500 focus:bg-white"
                          value={excelRows[idx]?.eta2 ?? 0.75}
                          onChange={(e) => updateRowField(idx, 'eta2', Number(e.target.value))}
                        />
                      </td>
                      <td className="border border-slate-200 px-1 py-1 text-center font-mono text-[11px]">
                        <input
                          type="number"
                          step="0.05"
                          disabled={!canEdit}
                          className="w-10 rounded border border-transparent bg-transparent text-center focus:border-sky-500 focus:bg-white"
                          value={excelRows[idx]?.eta3 ?? 1}
                          onChange={(e) => updateRowField(idx, 'eta3', Number(e.target.value))}
                        />
                      </td>
                      <td className="border border-slate-200 px-1 py-1 text-center font-mono text-[11px]">
                        <input
                          type="number"
                          step="0.05"
                          disabled={!canEdit}
                          className="w-10 rounded border border-transparent bg-transparent text-center focus:border-sky-500 focus:bg-white"
                          value={excelRows[idx]?.eta4 ?? 1}
                          onChange={(e) => updateRowField(idx, 'eta4', Number(e.target.value))}
                        />
                      </td>

                      {/* Overall CER */}
                      <td className="border border-slate-200 bg-slate-50/50 px-2 py-1 text-right font-mono text-slate-700">
                        {r.cer.toFixed(4)}
                      </td>

                      {/* N55 */}
                      <td className="border border-slate-200 bg-sky-50/50 px-2 py-1 text-right font-mono font-semibold text-sky-900">
                        {r.n55.toFixed(2)}
                      </td>

                      {/* Qall B=1..7 m */}
                      {SPT_FOUNDATION_WIDTHS.map((b) => (
                        <td
                          key={b}
                          className="border border-slate-200 px-2 py-1 text-right font-mono text-slate-900"
                        >
                          {(r.qall[b] ?? 0).toFixed(1)}
                        </td>
                      ))}

                      {/* Actions */}
                      {canEdit && (
                        <td className="border border-slate-200 px-2 py-1 text-center">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation()
                              removeRow(idx)
                            }}
                            className="text-slate-400 hover:text-rose-600"
                            title="Delete row"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </td>
                      )}
                    </tr>
                  )
                })}
              </tbody>

              {/* Statistical Summary Footer */}
              {computedRows.length > 0 && (
                <tfoot>
                  <tr className="border-t-2 border-slate-300 bg-slate-100 font-semibold text-slate-800">
                    <td colSpan={4} className="border border-slate-200 px-3 py-1.5">
                      MINIMUM (kPa)
                    </td>
                    <td className="border border-slate-200 px-2 py-1.5 text-right font-mono">
                      {Math.min(...computedRows.map((r) => r.measuredN))}
                    </td>
                    <td colSpan={6} className="border border-slate-200"></td>
                    <td className="border border-slate-200 px-2 py-1.5 text-right font-mono">
                      {Math.min(...computedRows.map((r) => r.n55)).toFixed(2)}
                    </td>
                    {SPT_FOUNDATION_WIDTHS.map((b) => {
                      const vals = computedRows.map((r) => r.qall[b] ?? 0)
                      return (
                        <td key={b} className="border border-slate-200 px-2 py-1.5 text-right font-mono text-emerald-800">
                          {Math.min(...vals).toFixed(1)}
                        </td>
                      )
                    })}
                    {canEdit && <td className="border border-slate-200"></td>}
                  </tr>
                  <tr className="bg-slate-100 font-semibold text-slate-800">
                    <td colSpan={4} className="border border-slate-200 px-3 py-1.5">
                      MAXIMUM (kPa)
                    </td>
                    <td className="border border-slate-200 px-2 py-1.5 text-right font-mono">
                      {Math.max(...computedRows.map((r) => r.measuredN))}
                    </td>
                    <td colSpan={6} className="border border-slate-200"></td>
                    <td className="border border-slate-200 px-2 py-1.5 text-right font-mono">
                      {Math.max(...computedRows.map((r) => r.n55)).toFixed(2)}
                    </td>
                    {SPT_FOUNDATION_WIDTHS.map((b) => {
                      const vals = computedRows.map((r) => r.qall[b] ?? 0)
                      return (
                        <td key={b} className="border border-slate-200 px-2 py-1.5 text-right font-mono text-sky-800">
                          {Math.max(...vals).toFixed(1)}
                        </td>
                      )
                    })}
                    {canEdit && <td className="border border-slate-200"></td>}
                  </tr>
                </tfoot>
              )}
            </table>
          </div>

          {/* Quick Help & Engineering Formula Citation */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs text-slate-600">
            <div className="space-y-0.5">
              <span className="font-semibold text-slate-800">Calculation Standard & Formula Reference:</span>
              <p>
                Bowles (1996) / Meyerhof (1965) Allowable Bearing Capacity ($Q_{'{all}'}$, kPa) for 25mm settlement:
                {' '}
                <span className="font-mono font-medium text-slate-800">B=1m: 20·N55·1.33 = 26.6·N55</span>;
                {' '}
                <span className="font-mono font-medium text-slate-800">B&gt;1m: 12.5·N55·1.33·((B+0.3)/B)²</span>.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <ClipboardPaste className="h-4 w-4 text-sky-600" />
              <span>You can copy cells directly from Excel and paste anywhere on this page!</span>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: Detailed Depth-Adjusted Kd & Qn Analysis */}
      {activeTab === 'kd' && (
        <div className="space-y-3">
          <div className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
            <div className="flex items-center justify-between">
              <div>
                <h4 className="text-sm font-semibold text-slate-900">
                  Depth-Adjusted Bearing Capacity Analysis (Kd & Qn)
                </h4>
                <p className="mt-0.5 text-xs text-slate-500">
                  Calculates shallow footing depth factors $K_d = 1 + 0.33(D/B)$ with cap $\min(1.33, K_d)$ and resulting $Q_n$ for each foundation width.
                </p>
              </div>
            </div>

            <div className="mt-4 overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="bg-slate-900 text-white">
                    <th rowSpan={2} className="border border-slate-700 px-3 py-1.5 font-semibold">Depth (m)</th>
                    <th rowSpan={2} className="border border-slate-700 px-3 py-1.5 text-right font-semibold">SPT N55</th>
                    {SPT_FOUNDATION_WIDTHS.map((b) => (
                      <th key={b} colSpan={3} className="border border-slate-700 px-2 py-1 text-center font-semibold">
                        Width B = {b}m
                      </th>
                    ))}
                  </tr>
                  <tr className="bg-slate-800 text-[11px] text-slate-300">
                    {SPT_FOUNDATION_WIDTHS.map((b) => (
                      <th key={b} colSpan={3} className="border border-slate-700 p-0 text-center">
                        <div className="grid grid-cols-3 text-center">
                          <span className="border-r border-slate-700 py-1" title="Kd = 1 + 0.33*(D/B)">kd</span>
                          <span className="border-r border-slate-700 py-1" title="Actual Kd = min(1.33, kd)">Act.Kd</span>
                          <span className="py-1" title="Qn (kPa)">Qn</span>
                        </div>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {computedRows.map((r, idx) => (
                    <tr
                      key={idx}
                      className={idx % 2 === 0 ? 'bg-white' : 'bg-slate-50/60'}
                    >
                      <td className="border border-slate-200 px-3 py-1 font-mono font-medium text-slate-800">
                        {r.depthFromM.toFixed(1)}m
                      </td>
                      <td className="border border-slate-200 px-3 py-1 text-right font-mono font-semibold text-sky-900">
                        {r.n55.toFixed(2)}
                      </td>
                      {SPT_FOUNDATION_WIDTHS.map((b) => {
                        const item = r.kdAnalysis[b]
                        return (
                          <td key={b} colSpan={3} className="border border-slate-200 p-0">
                            <div className="grid grid-cols-3 font-mono text-[11px]">
                              <span className="border-r border-slate-100 px-1 py-1 text-right text-slate-600">
                                {item?.kd.toFixed(3) ?? '—'}
                              </span>
                              <span className="border-r border-slate-100 px-1 py-1 text-right text-slate-700 font-medium">
                                {item?.actualKd.toFixed(3) ?? '—'}
                              </span>
                              <span className="px-1 py-1 text-right font-semibold text-slate-900">
                                {(item?.qn ?? 0).toFixed(1)}
                              </span>
                            </div>
                          </td>
                        )
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: Visual Charts & Depth Profiles */}
      {activeTab === 'charts' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {/* Chart 1: Allowable Bearing Capacity vs Depth */}
            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
              <h4 className="text-sm font-semibold text-slate-900">
                Allowable Bearing Capacity Profile (Qall vs Depth)
              </h4>
              <p className="mt-0.5 text-xs text-slate-500">
                Bowles allowable bearing pressure (kPa) across foundation widths B = 1m, 2m, 3m, 5m, 7m.
              </p>
              <div className="mt-4 h-72 w-full">
                {chartData.length > 0 ? (
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={chartData} margin={{ top: 10, right: 20, left: 0, bottom: 20 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                      <XAxis dataKey="depth" unit="m" label={{ value: 'Depth (m)', position: 'insideBottom', offset: -10 }} />
                      <YAxis unit=" kPa" />
                      <Tooltip formatter={(val: unknown) => [`${Number(val ?? 0).toFixed(1)} kPa`]} />
                      <Legend verticalAlign="top" height={36} />
                      <Line type="monotone" dataKey="qall_1m" name="B = 1.0 m" stroke="#0284c7" strokeWidth={2} dot={{ r: 3 }} />
                      <Line type="monotone" dataKey="qall_2m" name="B = 2.0 m" stroke="#16a34a" strokeWidth={2} dot={{ r: 3 }} />
                      <Line type="monotone" dataKey="qall_3m" name="B = 3.0 m" stroke="#ea580c" strokeWidth={2} dot={{ r: 3 }} />
                      <Line type="monotone" dataKey="qall_5m" name="B = 5.0 m" stroke="#7c3aed" strokeWidth={2} dot={{ r: 3 }} />
                      <Line type="monotone" dataKey="qall_7m" name="B = 7.0 m" stroke="#475569" strokeWidth={2} dot={{ r: 3 }} />
                    </LineChart>
                  </ResponsiveContainer>
                ) : (
                  <EmptyState title="No chart data" hint="Add test rows to generate depth profiles." />
                )}
              </div>
            </div>

            {/* Chart 2: Corrected SPT N55 vs Depth */}
            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
              <h4 className="text-sm font-semibold text-slate-900">
                Corrected Penetration Resistance (N55 vs Depth)
              </h4>
              <p className="mt-0.5 text-xs text-slate-500">
                Energy and overburden-corrected blow count N55 distribution throughout the borehole profile.
              </p>
              <div className="mt-4 h-72 w-full">
                {chartData.length > 0 ? (
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={chartData} margin={{ top: 10, right: 20, left: 0, bottom: 20 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                      <XAxis dataKey="depth" unit="m" label={{ value: 'Depth (m)', position: 'insideBottom', offset: -10 }} />
                      <YAxis unit=" blows" />
                      <Tooltip formatter={(val: unknown) => [`${Number(val ?? 0).toFixed(2)} blows`, 'N55']} />
                      <Legend verticalAlign="top" height={36} />
                      <Line type="monotone" dataKey="n55" name="N55 Blow Count" stroke="#0f172a" strokeWidth={2.5} dot={{ r: 4, fill: '#0284c7' }} />
                    </LineChart>
                  </ResponsiveContainer>
                ) : (
                  <EmptyState title="No chart data" hint="Add test rows to generate depth profiles." />
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
