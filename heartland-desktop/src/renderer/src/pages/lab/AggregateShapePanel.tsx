import { useMemo, useRef, useState, type KeyboardEvent } from 'react'
import {
  AlertTriangle,
  CheckCircle2,
  FileSpreadsheet,
  Plus,
  Save,
  Trash2
} from 'lucide-react'
import type {
  ElongationRawInput,
  FlakinessRawInput,
  ShapeFractionRowInput,
  ShapeIndexResult
} from '@shared/aggregates'
import {
  AGG_SHAPE_DOC_META,
  BS812_ELONGATION_FRACTIONS,
  BS812_FLAKINESS_FRACTIONS
} from '@shared/aggregates'
import { call } from '../../api'
import { numOrNull, toStr } from '../../hooks'
import { Field, StatusBadge, useToast } from '../../components/ui'

export function buildDefaultFiFractions(): ShapeFractionRowInput[] {
  return BS812_FLAKINESS_FRACTIONS.map((f) => ({
    fractionLabel: `${f.passingMm}–${f.retainedMm} mm`,
    sieveRangeMm: `${f.passingMm} / ${f.retainedMm}`,
    passingMm: f.passingMm,
    retainedMm: f.retainedMm,
    gaugeDimensionMm: f.slotWidthMm,
    fractionMassG: 0,
    gaugeMassG: 0
  }))
}

export function buildDefaultEiFractions(): ShapeFractionRowInput[] {
  return BS812_ELONGATION_FRACTIONS.map((f) => ({
    fractionLabel: `${f.passingMm}–${f.retainedMm} mm`,
    sieveRangeMm: `${f.passingMm} / ${f.retainedMm}`,
    passingMm: f.passingMm,
    retainedMm: f.retainedMm,
    gaugeDimensionMm: f.pinGapMm,
    fractionMassG: 0,
    gaugeMassG: 0
  }))
}

export const DEFAULT_FLAKINESS_INPUT: FlakinessRawInput = {
  sampleDescription: 'C/Agg 12-20mm',
  materialSource: 'GLA QUARRY',
  approvedBy: AGG_SHAPE_DOC_META.approvedBy,
  observations: '',
  fractions: BS812_FLAKINESS_FRACTIONS.map((f) => {
    if (f.passingMm === 28 && f.retainedMm === 20) {
      return {
        fractionLabel: '28–20 mm',
        sieveRangeMm: '28 / 20',
        passingMm: 28,
        retainedMm: 20,
        gaugeDimensionMm: 14.4,
        fractionMassG: 140,
        gaugeMassG: 20
      }
    }
    if (f.passingMm === 20 && f.retainedMm === 14) {
      return {
        fractionLabel: '20–14 mm',
        sieveRangeMm: '20 / 14',
        passingMm: 20,
        retainedMm: 14,
        gaugeDimensionMm: 10.2,
        fractionMassG: 1850,
        gaugeMassG: 418
      }
    }
    if (f.passingMm === 14 && f.retainedMm === 10) {
      return {
        fractionLabel: '14–10 mm',
        sieveRangeMm: '14 / 10',
        passingMm: 14,
        retainedMm: 10,
        gaugeDimensionMm: 7.2,
        fractionMassG: 810,
        gaugeMassG: 227
      }
    }
    return {
      fractionLabel: `${f.passingMm}–${f.retainedMm} mm`,
      sieveRangeMm: `${f.passingMm} / ${f.retainedMm}`,
      passingMm: f.passingMm,
      retainedMm: f.retainedMm,
      gaugeDimensionMm: f.slotWidthMm,
      fractionMassG: 0,
      gaugeMassG: 0
    }
  }),
  companionFractions: buildDefaultEiFractions()
}

export const DEFAULT_ELONGATION_INPUT: ElongationRawInput = {
  sampleDescription: 'C/Agg 12-20mm',
  materialSource: 'GLA QUARRY',
  approvedBy: AGG_SHAPE_DOC_META.approvedBy,
  observations: '',
  fractions: BS812_ELONGATION_FRACTIONS.map((f) => {
    if (f.passingMm === 20 && f.retainedMm === 14) {
      return {
        fractionLabel: '20–14 mm',
        sieveRangeMm: '20 / 14',
        passingMm: 20,
        retainedMm: 14,
        gaugeDimensionMm: 30.6,
        fractionMassG: 1500,
        gaugeMassG: 315
      }
    }
    if (f.passingMm === 14 && f.retainedMm === 10) {
      return {
        fractionLabel: '14–10 mm',
        sieveRangeMm: '14 / 10',
        passingMm: 14,
        retainedMm: 10,
        gaugeDimensionMm: 21.6,
        fractionMassG: 700,
        gaugeMassG: 168
      }
    }
    return {
      fractionLabel: `${f.passingMm}–${f.retainedMm} mm`,
      sieveRangeMm: `${f.passingMm} / ${f.retainedMm}`,
      passingMm: f.passingMm,
      retainedMm: f.retainedMm,
      gaugeDimensionMm: f.pinGapMm,
      fractionMassG: 0,
      gaugeMassG: 0
    }
  }),
  companionFractions: buildDefaultFiFractions()
}

interface ShapePreset {
  name: string
  sampleDescription: string
  materialSource: string
  fiTotalSampleMassG: number | null
  eiTotalSampleMassG: number | null
  fiFractions: ShapeFractionRowInput[]
  eiFractions: ShapeFractionRowInput[]
}

export const GLA_SHAPE_PRESETS: readonly ShapePreset[] = [
  {
    name: 'GLA QUARRY — C/Agg 12-20mm (FI 24.3%)',
    sampleDescription: 'C/Agg 12-20 mm',
    materialSource: 'GLA QUARRY',
    fiTotalSampleMassG: 2800,
    eiTotalSampleMassG: 2200,
    fiFractions: DEFAULT_FLAKINESS_INPUT.fractions,
    eiFractions: DEFAULT_ELONGATION_INPUT.fractions
  },
  {
    name: 'GLA QUARRY — C/Agg 5-14mm (FI 51.0%)',
    sampleDescription: 'C/Agg 5-14mm',
    materialSource: 'GLA QUARRY',
    fiTotalSampleMassG: 1960,
    eiTotalSampleMassG: 1650,
    fiFractions: BS812_FLAKINESS_FRACTIONS.map((f) => {
      if (f.passingMm === 14 && f.retainedMm === 10) {
        return {
          fractionLabel: '14–10 mm',
          sieveRangeMm: '14 / 10',
          passingMm: 14,
          retainedMm: 10,
          gaugeDimensionMm: 7.2,
          fractionMassG: 1210,
          gaugeMassG: 595
        }
      }
      if (f.passingMm === 10 && f.retainedMm === 6.3) {
        return {
          fractionLabel: '10–6.3 mm',
          sieveRangeMm: '10 / 6.3',
          passingMm: 10,
          retainedMm: 6.3,
          gaugeDimensionMm: 4.9,
          fractionMassG: 750,
          gaugeMassG: 405
        }
      }
      return {
        fractionLabel: `${f.passingMm}–${f.retainedMm} mm`,
        sieveRangeMm: `${f.passingMm} / ${f.retainedMm}`,
        passingMm: f.passingMm,
        retainedMm: f.retainedMm,
        gaugeDimensionMm: f.slotWidthMm,
        fractionMassG: 0,
        gaugeMassG: 0
      }
    }),
    eiFractions: BS812_ELONGATION_FRACTIONS.map((f) => {
      if (f.passingMm === 14 && f.retainedMm === 10) {
        return {
          fractionLabel: '14–10 mm',
          sieveRangeMm: '14 / 10',
          passingMm: 14,
          retainedMm: 10,
          gaugeDimensionMm: 21.6,
          fractionMassG: 1050,
          gaugeMassG: 262
        }
      }
      if (f.passingMm === 10 && f.retainedMm === 6.3) {
        return {
          fractionLabel: '10–6.3 mm',
          sieveRangeMm: '10 / 6.3',
          passingMm: 10,
          retainedMm: 6.3,
          gaugeDimensionMm: 14.67,
          fractionMassG: 600,
          gaugeMassG: 162
        }
      }
      return {
        fractionLabel: `${f.passingMm}–${f.retainedMm} mm`,
        sieveRangeMm: `${f.passingMm} / ${f.retainedMm}`,
        passingMm: f.passingMm,
        retainedMm: f.retainedMm,
        gaugeDimensionMm: f.pinGapMm,
        fractionMassG: 0,
        gaugeMassG: 0
      }
    })
  },
  {
    name: 'Blank HEL/TF/2-E Template',
    sampleDescription: '',
    materialSource: '',
    fiTotalSampleMassG: null,
    eiTotalSampleMassG: null,
    fiFractions: buildDefaultFiFractions(),
    eiFractions: buildDefaultEiFractions()
  }
]

function parseSieveRange(sieveRangeMm: string): { passing: number | null; retained: number | null } {
  const parts = sieveRangeMm.split(/[/\-–—]/).map((s) => Number(s.replace(/[^\d.]/g, '')))
  if (parts.length >= 2 && Number.isFinite(parts[0]) && parts[0] > 0 && Number.isFinite(parts[1]) && parts[1] > 0) {
    return { passing: parts[0], retained: parts[1] }
  }
  return { passing: null, retained: null }
}

function hydrateFractionRows(rows: ShapeFractionRowInput[], kind: 'FLAKINESS' | 'ELONGATION'): ShapeFractionRowInput[] {
  return rows.map((f, idx) => {
    const parsed = parseSieveRange(f.sieveRangeMm || f.fractionLabel)
    const passingMm = f.passingMm ?? parsed.passing
    const retainedMm = f.retainedMm ?? parsed.retained
    const defaultDim =
      kind === 'FLAKINESS'
        ? (BS812_FLAKINESS_FRACTIONS[idx]?.slotWidthMm ?? null)
        : passingMm != null && retainedMm != null
          ? Number((1.8 * 0.5 * (passingMm + retainedMm)).toFixed(2))
          : (BS812_ELONGATION_FRACTIONS[idx]?.pinGapMm ?? null)
    return {
      ...f,
      passingMm,
      retainedMm,
      gaugeDimensionMm: f.gaugeDimensionMm ?? defaultDim
    }
  })
}

function computeLiveSection(rows: ShapeFractionRowInput[]) {
  const subTotalMass = rows.reduce((a, r) => a + Math.max(0, r.fractionMassG), 0)
  const subTotalGauge = rows.reduce((a, r) => a + Math.max(0, r.gaugeMassG), 0)
  const enriched = rows.map((r) => {
    const pctFraction = subTotalMass > 0 ? (Math.max(0, r.fractionMassG) / subTotalMass) * 100 : 0
    const excluded = r.fractionMassG <= 0 || pctFraction < 5
    const otherMass = Math.max(0, r.fractionMassG - r.gaugeMassG)
    const invalidGauge = r.gaugeMassG > r.fractionMassG
    return { pctFraction, excluded, otherMass, invalidGauge }
  })
  const includedRows = rows.filter((_, i) => !enriched[i].excluded && rows[i].fractionMassG > 0)
  const exclMass =
    includedRows.length > 0 ? includedRows.reduce((a, r) => a + r.fractionMassG, 0) : subTotalMass
  const exclGauge =
    includedRows.length > 0 ? includedRows.reduce((a, r) => a + r.gaugeMassG, 0) : subTotalGauge
  const excludedCount = rows.filter((r, i) => r.fractionMassG > 0 && enriched[i].excluded).length
  const excludedMass = rows.reduce((a, r, i) => (r.fractionMassG > 0 && enriched[i].excluded ? a + r.fractionMassG : a), 0)
  const indexPct = exclMass > 0 ? (exclGauge / exclMass) * 100 : null

  return { enriched, subTotalMass, subTotalGauge, exclMass, exclGauge, excludedCount, excludedMass, indexPct }
}

const numCls =
  'w-full h-7 bg-transparent px-2 text-right font-mono text-xs text-slate-900 outline-none focus:bg-white focus:ring-2 focus:ring-inset focus:ring-brand-600'
const txtCls =
  'w-full h-7 bg-transparent px-2 text-center font-mono text-xs text-slate-900 outline-none focus:bg-white focus:ring-2 focus:ring-inset focus:ring-brand-600'

export function ShapeIndexPanel({
  testId,
  projectId,
  kind,
  initialInput,
  result,
  canEdit,
  busy,
  onSave
}: {
  testId?: number
  projectId?: number
  kind: 'FLAKINESS' | 'ELONGATION'
  initialInput: FlakinessRawInput | ElongationRawInput | null
  result: ShapeIndexResult | null
  canEdit: boolean
  busy: boolean
  onSave: (input: FlakinessRawInput | ElongationRawInput) => Promise<void>
}) {
  const toast = useToast()
  const gridRef = useRef<HTMLDivElement>(null)
  const [exporting, setExporting] = useState(false)

  const init = initialInput ?? (kind === 'FLAKINESS' ? DEFAULT_FLAKINESS_INPUT : DEFAULT_ELONGATION_INPUT)
  const isElongPrimary = kind === 'ELONGATION'

  const [projectName, setProjectName] = useState(init.projectName ?? '')
  const [clientName, setClientName] = useState(init.clientName ?? '')
  const [sampleReference, setSampleReference] = useState(init.sampleReference ?? '')
  const [samplingDate, setSamplingDate] = useState(init.samplingDate ?? '')
  const [testingDate, setTestingDate] = useState(init.testingDate ?? '')
  const [technicianName, setTechnicianName] = useState(init.technicianName ?? '')
  const [sampleDescription, setSampleDescription] = useState(init.sampleDescription ?? 'C/Agg 12-20mm')
  const [materialSource, setMaterialSource] = useState(init.materialSource ?? 'GLA QUARRY')
  const [preparedBy, setPreparedBy] = useState(init.preparedBy ?? '')
  const [checkedBy, setCheckedBy] = useState(init.checkedBy ?? '')
  const [approvedBy, setApprovedBy] = useState(init.approvedBy ?? AGG_SHAPE_DOC_META.approvedBy)
  const [observations, setObservations] = useState(init.observations ?? '')

  const [fiTotalSampleMassG, setFiTotalSampleMassG] = useState<string>(
    toStr(isElongPrimary ? init.companionTotalSampleMassG : init.totalSampleMassG)
  )
  const [eiTotalSampleMassG, setEiTotalSampleMassG] = useState<string>(
    toStr(isElongPrimary ? init.totalSampleMassG : init.companionTotalSampleMassG)
  )

  const [fiFractions, setFiFractions] = useState<ShapeFractionRowInput[]>(() => {
    const rawFi = isElongPrimary
      ? (init.companionFractions && init.companionFractions.length > 0 ? init.companionFractions : buildDefaultFiFractions())
      : init.fractions
    return hydrateFractionRows(rawFi, 'FLAKINESS')
  })

  const [eiFractions, setEiFractions] = useState<ShapeFractionRowInput[]>(() => {
    const rawEi = isElongPrimary
      ? init.fractions
      : (init.companionFractions && init.companionFractions.length > 0 ? init.companionFractions : buildDefaultEiFractions())
    return hydrateFractionRows(rawEi, 'ELONGATION')
  })

  const fiLive = useMemo(() => computeLiveSection(fiFractions), [fiFractions])
  const eiLive = useMemo(() => computeLiveSection(eiFractions), [eiFractions])

  const primaryPct = isElongPrimary ? eiLive.indexPct : fiLive.indexPct
  const companionPct = isElongPrimary ? fiLive.indexPct : eiLive.indexPct
  const primaryExclMass = isElongPrimary ? eiLive.exclMass : fiLive.exclMass
  const primaryExcludedMass = isElongPrimary ? eiLive.excludedMass : fiLive.excludedMass

  const handleKey = (e: KeyboardEvent<HTMLInputElement>, section: 'fi' | 'ei', col: number, row: number) => {
    if (e.key !== 'Enter' && e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return
    e.preventDefault()
    const next = e.key === 'ArrowUp' ? row - 1 : row + 1
    const el = gridRef.current?.querySelector<HTMLInputElement>(
      `input[data-section="${section}"][data-col="${col}"][data-row="${next}"]`
    )
    if (el) {
      el.focus()
      el.select()
    }
  }

  const updateFiRow = (idx: number, patch: Partial<ShapeFractionRowInput>) => {
    setFiFractions((prev) =>
      prev.map((row, i) => {
        if (i !== idx) return row
        const merged = { ...row, ...patch }
        if (merged.passingMm != null && merged.retainedMm != null) {
          merged.fractionLabel = `${merged.passingMm}–${merged.retainedMm} mm`
          merged.sieveRangeMm = `${merged.passingMm} / ${merged.retainedMm}`
        }
        return merged
      })
    )
  }

  const updateEiRow = (idx: number, patch: Partial<ShapeFractionRowInput>) => {
    setEiFractions((prev) =>
      prev.map((row, i) => {
        if (i !== idx) return row
        const merged = { ...row, ...patch }
        if (merged.passingMm != null && merged.retainedMm != null) {
          merged.fractionLabel = `${merged.passingMm}–${merged.retainedMm} mm`
          merged.sieveRangeMm = `${merged.passingMm} / ${merged.retainedMm}`
          merged.gaugeDimensionMm = Number((1.8 * 0.5 * (merged.passingMm + merged.retainedMm)).toFixed(2))
        }
        return merged
      })
    )
  }

  const applyPreset = (preset: ShapePreset) => {
    setSampleDescription(preset.sampleDescription)
    setMaterialSource(preset.materialSource)
    setFiTotalSampleMassG(toStr(preset.fiTotalSampleMassG))
    setEiTotalSampleMassG(toStr(preset.eiTotalSampleMassG))
    setFiFractions(hydrateFractionRows(preset.fiFractions, 'FLAKINESS'))
    setEiFractions(hydrateFractionRows(preset.eiFractions, 'ELONGATION'))
    toast('success', `Loaded ${preset.name}`)
  }

  const handleSave = () => {
    const primaryRows = isElongPrimary ? eiFractions : fiFractions
    const companionRows = isElongPrimary ? fiFractions : eiFractions
    void onSave({
      projectName,
      clientName,
      sampleReference,
      samplingDate,
      testingDate,
      technicianName,
      sampleDescription,
      materialSource,
      totalSampleMassG: numOrNull(isElongPrimary ? eiTotalSampleMassG : fiTotalSampleMassG),
      companionTotalSampleMassG: numOrNull(isElongPrimary ? fiTotalSampleMassG : eiTotalSampleMassG),
      preparedBy,
      checkedBy,
      approvedBy,
      observations,
      fractions: primaryRows,
      companionFractions: companionRows
    })
  }

  const handleExportXlsx = async () => {
    if (!testId && !projectId) {
      toast('error', 'Please save the test before exporting Excel')
      return
    }
    setExporting(true)
    try {
      const res = await call<{ saved: boolean; filePath?: string; sheetsCount?: number }>(
        'lab:exportAggShapeXlsx',
        { id: testId, projectId }
      )
      if (res.saved) {
        toast('success', `Exported HEL/TF/2-E Excel workbook (${res.sheetsCount ?? 2} sheets) successfully!`)
      }
    } catch (err) {
      toast('error', `Failed to export Excel: ${(err as Error).message}`)
    } finally {
      setExporting(false)
    }
  }

  return (
    <div ref={gridRef} className="space-y-4">
      {/* Controlled Document Header Banner */}
      <div className="card overflow-hidden border border-slate-300 p-0 shadow-sm">
        <div className="border-b border-slate-200 bg-gradient-to-r from-slate-900 via-slate-800 to-brand-900 px-4 py-3 text-white">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded border border-brand-400/40 bg-brand-500/30 px-2 py-0.5 font-mono text-xs font-bold text-brand-200">
                  {AGG_SHAPE_DOC_META.formCode}
                </span>
                <span className="rounded bg-slate-700/60 px-2 py-0.5 text-[11px] text-slate-300">
                  Rev. {AGG_SHAPE_DOC_META.revNo} | Issue {AGG_SHAPE_DOC_META.issueNo}
                </span>
                <span className="rounded bg-slate-700/60 px-2 py-0.5 text-[11px] text-slate-300">
                  Effective: {AGG_SHAPE_DOC_META.effectiveDate}
                </span>
                <StatusBadge tone={result ? 'green' : 'blue'}>
                  {result ? 'Calculated Result Stored' : 'Live Worksheet'}
                </StatusBadge>
              </div>
              <h2 className="text-base font-bold tracking-tight text-white">
                {AGG_SHAPE_DOC_META.title} — {isElongPrimary ? AGG_SHAPE_DOC_META.standardEi : AGG_SHAPE_DOC_META.standardFi}
              </h2>
              <p className="text-xs text-slate-300">
                Combined BS 812 shape determination worksheet with automatic &lt; 5% fraction exclusion for Flakiness Index (FI) &amp; Elongation Index (EI).
              </p>
            </div>

            {/* Action Toolbar */}
            <div className="flex flex-wrap items-center gap-2">
              {canEdit && (
                <select
                  aria-label="Load shape preset"
                  className="rounded border border-amber-500/60 bg-amber-950/80 px-2.5 py-1 text-xs font-semibold text-amber-200 outline-none hover:bg-amber-900/90 focus:border-amber-400"
                  defaultValue=""
                  onChange={(e) => {
                    const sel = GLA_SHAPE_PRESETS.find((p) => p.name === e.target.value)
                    if (sel) applyPreset(sel)
                    e.target.value = ''
                  }}
                >
                  <option value="" disabled>
                    ⚡ Load Preset / Benchmark...
                  </option>
                  {GLA_SHAPE_PRESETS.map((p) => (
                    <option key={p.name} value={p.name}>
                      {p.name}
                    </option>
                  ))}
                </select>
              )}

              <button
                type="button"
                className="btn-secondary btn-sm flex items-center gap-1.5 border-slate-600 bg-slate-800 text-xs text-white hover:bg-slate-700"
                disabled={exporting}
                onClick={handleExportXlsx}
              >
                <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-400" />
                <span>{exporting ? 'Exporting...' : 'Export Excel (.xlsx)'}</span>
              </button>

              {canEdit && (
                <button
                  type="button"
                  className="btn-primary btn-sm flex items-center gap-1.5 text-xs shadow-md"
                  disabled={busy}
                  onClick={handleSave}
                >
                  <Save className="h-3.5 w-3.5" />
                  <span>Save Measurements</span>
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Metadata Grid */}
        <div className="bg-slate-50 p-3">
          <div className="grid grid-cols-1 gap-2.5 text-xs sm:grid-cols-2 md:grid-cols-4">
            <div>
              <label className="font-semibold text-slate-600">Project</label>
              <input
                className="input mt-0.5 h-7 w-full bg-white py-1 text-xs font-medium"
                disabled={!canEdit}
                value={projectName}
                placeholder="Project name"
                onChange={(e) => setProjectName(e.target.value)}
              />
            </div>
            <div>
              <label className="font-semibold text-slate-600">Client</label>
              <input
                className="input mt-0.5 h-7 w-full bg-white py-1 text-xs font-medium"
                disabled={!canEdit}
                value={clientName}
                placeholder="Client name"
                onChange={(e) => setClientName(e.target.value)}
              />
            </div>
            <div>
              <label className="font-semibold text-slate-600">Sample Reference</label>
              <input
                className="input mt-0.5 h-7 w-full bg-white py-1 font-mono text-xs font-medium"
                disabled={!canEdit}
                value={sampleReference}
                placeholder="e.g. CA-001"
                onChange={(e) => setSampleReference(e.target.value)}
              />
            </div>
            <div>
              <label className="font-semibold text-slate-600">Material Source</label>
              <input
                className="input mt-0.5 h-7 w-full bg-white py-1 text-xs font-medium"
                disabled={!canEdit}
                value={materialSource}
                placeholder="e.g. GLA QUARRY"
                onChange={(e) => setMaterialSource(e.target.value)}
              />
            </div>
            <div>
              <label className="font-semibold text-slate-600">Sample Description</label>
              <input
                className="input mt-0.5 h-7 w-full bg-white py-1 text-xs font-medium"
                disabled={!canEdit}
                value={sampleDescription}
                placeholder="e.g. C/Agg 12-20mm"
                onChange={(e) => setSampleDescription(e.target.value)}
              />
            </div>
            <div>
              <label className="font-semibold text-slate-600">Sampling Date</label>
              <input
                className="input mt-0.5 h-7 w-full bg-white py-1 text-xs"
                type="date"
                disabled={!canEdit}
                value={samplingDate}
                onChange={(e) => setSamplingDate(e.target.value)}
              />
            </div>
            <div>
              <label className="font-semibold text-slate-600">Testing Date</label>
              <input
                className="input mt-0.5 h-7 w-full bg-white py-1 text-xs"
                type="date"
                disabled={!canEdit}
                value={testingDate}
                onChange={(e) => setTestingDate(e.target.value)}
              />
            </div>
            <div>
              <label className="font-semibold text-slate-600">Technician</label>
              <input
                className="input mt-0.5 h-7 w-full bg-white py-1 text-xs font-medium"
                disabled={!canEdit}
                value={technicianName}
                placeholder="Laboratory Technician"
                onChange={(e) => setTechnicianName(e.target.value)}
              />
            </div>
          </div>
        </div>
      </div>

      {/* SECTION I: FLAKINESS INDEX (FI) */}
      <div className="card space-y-3 border border-slate-300 p-4 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-sm font-bold tracking-wide text-slate-900">
              I. FLAKINESS INDEX (FI) — {AGG_SHAPE_DOC_META.standardFi}
            </h3>
            {kind === 'FLAKINESS' && (
              <span className="rounded bg-brand-100 px-2 py-0.5 text-[10px] font-bold text-brand-800">PRIMARY TEST</span>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-1.5 text-xs">
              <span className="font-semibold text-slate-600">Total mass of sample:</span>
              <input
                className="input h-7 w-24 py-1 text-right font-mono text-xs"
                type="number"
                step="0.1"
                min="0"
                disabled={!canEdit}
                placeholder={fiLive.subTotalMass > 0 ? fiLive.subTotalMass.toFixed(1) : '0.0'}
                value={fiTotalSampleMassG}
                onChange={(e) => setFiTotalSampleMassG(e.target.value)}
              />
              <span className="text-slate-500">grams</span>
            </div>
            {canEdit && (
              <button
                type="button"
                className="btn-secondary btn-sm flex items-center gap-1 text-xs"
                onClick={() =>
                  setFiFractions((p) => [
                    ...p,
                    {
                      fractionLabel: `Fraction ${p.length + 1}`,
                      sieveRangeMm: '',
                      passingMm: null,
                      retainedMm: null,
                      gaugeDimensionMm: 0,
                      fractionMassG: 0,
                      gaugeMassG: 0
                    }
                  ])
                }
              >
                <Plus className="h-3 w-3" /> Add Fraction
              </button>
            )}
          </div>
        </div>

        <div className="overflow-x-auto rounded border border-slate-300">
          <table className="w-full min-w-[780px] border-collapse text-xs">
            <thead>
              <tr className="bg-slate-100 text-center font-bold text-slate-800">
                <th colSpan={2} className="border-b border-r border-slate-300 px-2 py-1.5">Sieve size (mm)</th>
                <th rowSpan={2} className="w-28 border-b border-r border-slate-300 px-2 py-1.5">Total Mass (g)</th>
                <th rowSpan={2} className="w-32 border-b border-r border-slate-300 px-2 py-1.5">% age Fraction</th>
                <th rowSpan={2} className="w-28 border-b border-r border-slate-300 px-2 py-1.5">Mass retained (g)</th>
                <th colSpan={2} className="border-b border-r border-slate-300 px-2 py-1.5">Mass passing (grams)</th>
                {canEdit && <th rowSpan={2} className="w-9 border-b border-slate-300 bg-slate-100" />}
              </tr>
              <tr className="bg-slate-100 text-center font-semibold text-slate-700">
                <th className="w-20 border-b border-r border-slate-300 px-2 py-1">Passing</th>
                <th className="w-20 border-b border-r border-slate-300 px-2 py-1">Retained</th>
                <th className="w-28 border-b border-r border-slate-300 px-2 py-1">Slot width (mm)</th>
                <th className="w-28 border-b border-r border-slate-300 px-2 py-1">Passing (grams)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {fiFractions.map((f, idx) => {
                const info = fiLive.enriched[idx]
                return (
                  <tr key={idx} className={info.invalidGauge ? 'bg-rose-50/70' : info.excluded && f.fractionMassG > 0 ? 'bg-amber-50/40' : ''}>
                    <td className={`border-r border-slate-300 p-0 ${canEdit ? 'bg-sky-50/30' : 'bg-white'}`}>
                      <input
                        className={txtCls}
                        type="number"
                        step="any"
                        min="0"
                        disabled={!canEdit}
                        value={toStr(f.passingMm)}
                        placeholder={f.fractionLabel}
                        onChange={(e) => updateFiRow(idx, { passingMm: numOrNull(e.target.value) })}
                      />
                    </td>
                    <td className={`border-r border-slate-300 p-0 ${canEdit ? 'bg-sky-50/30' : 'bg-white'}`}>
                      <input
                        className={txtCls}
                        type="number"
                        step="any"
                        min="0"
                        disabled={!canEdit}
                        value={toStr(f.retainedMm)}
                        placeholder={f.sieveRangeMm}
                        onChange={(e) => updateFiRow(idx, { retainedMm: numOrNull(e.target.value) })}
                      />
                    </td>
                    <td className={`border-r border-slate-300 p-0 ${canEdit ? 'bg-sky-50/50' : 'bg-white'}`}>
                      <input
                        className={numCls}
                        type="number"
                        step="0.1"
                        min="0"
                        disabled={!canEdit}
                        data-section="fi"
                        data-col={0}
                        data-row={idx}
                        onKeyDown={(e) => handleKey(e, 'fi', 0, idx)}
                        value={f.fractionMassG}
                        onChange={(e) => updateFiRow(idx, { fractionMassG: Number(e.target.value) })}
                      />
                    </td>
                    <td className="border-r border-slate-300 px-2 py-1 text-right font-mono">
                      <div className="flex items-center justify-end gap-1.5">
                        {f.fractionMassG > 0 && info.excluded && (
                          <span className="rounded bg-amber-100 px-1 py-0.5 text-[9px] font-bold text-amber-800">
                            &lt;5% Excl.
                          </span>
                        )}
                        <span className={info.excluded ? 'text-slate-400' : 'font-semibold text-slate-800'}>
                          {fiLive.subTotalMass > 0 ? `${info.pctFraction.toFixed(1)}%` : '—'}
                        </span>
                      </div>
                    </td>
                    <td className="border-r border-slate-300 bg-slate-50/70 px-2 py-1 text-right font-mono text-slate-700">
                      {f.fractionMassG > 0 ? info.otherMass.toFixed(1) : '—'}
                    </td>
                    <td className={`border-r border-slate-300 p-0 ${canEdit ? 'bg-slate-50/40' : 'bg-white'}`}>
                      <input
                        className={numCls}
                        type="number"
                        step="0.01"
                        min="0"
                        disabled={!canEdit}
                        value={toStr(f.gaugeDimensionMm)}
                        onChange={(e) => updateFiRow(idx, { gaugeDimensionMm: numOrNull(e.target.value) })}
                      />
                    </td>
                    <td className={`border-r border-slate-300 p-0 ${canEdit ? 'bg-sky-50/50' : 'bg-white'}`}>
                      <input
                        className={`${numCls} ${info.invalidGauge ? 'text-rose-700 font-bold' : ''}`}
                        type="number"
                        step="0.1"
                        min="0"
                        disabled={!canEdit}
                        data-section="fi"
                        data-col={1}
                        data-row={idx}
                        onKeyDown={(e) => handleKey(e, 'fi', 1, idx)}
                        value={f.gaugeMassG}
                        onChange={(e) => updateFiRow(idx, { gaugeMassG: Number(e.target.value) })}
                      />
                    </td>
                    {canEdit && (
                      <td className="border-slate-300 text-center">
                        {fiFractions.length > 1 && (
                          <button
                            type="button"
                            className="p-1 text-slate-400 hover:text-rose-600"
                            onClick={() => setFiFractions((p) => p.filter((_, i) => i !== idx))}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </td>
                    )}
                  </tr>
                )
              })}
              <tr className="bg-slate-100 font-semibold text-slate-800">
                <td colSpan={2} className="border-r border-slate-300 px-3 py-1.5">Sub-total</td>
                <td className="border-r border-slate-300 px-2 py-1.5 text-right font-mono">{fiLive.subTotalMass.toFixed(1)} g</td>
                <td className="border-r border-slate-300 px-2 py-1.5 text-right font-mono">
                  {fiLive.subTotalMass > 0 ? '100.0%' : '—'}
                </td>
                <td colSpan={2} className="border-r border-slate-300 px-2 py-1.5" />
                <td className="border-r border-slate-300 px-2 py-1.5 text-right font-mono">{fiLive.subTotalGauge.toFixed(1)} g</td>
                {canEdit && <td />}
              </tr>
              <tr className="bg-amber-50/50 font-semibold text-slate-800">
                <td colSpan={2} className="border-r border-slate-300 px-3 py-1.5">Excluding % age Fraction &lt;5%</td>
                <td className="border-r border-slate-300 px-2 py-1.5 text-right font-mono">{fiLive.exclMass.toFixed(1)} g</td>
                <td colSpan={3} className="border-r border-slate-300 px-2 py-1.5 text-[11px] text-slate-500">
                  {fiLive.excludedCount > 0
                    ? `${fiLive.excludedCount} minor fraction(s) excluded (${fiLive.excludedMass.toFixed(1)} g)`
                    : 'All positive fractions ≥ 5%'}
                </td>
                <td className="border-r border-slate-300 px-2 py-1.5 text-right font-mono">{fiLive.exclGauge.toFixed(1)} g</td>
                {canEdit && <td />}
              </tr>
              <tr className="bg-brand-50 font-bold text-brand-950">
                <td colSpan={3} className="border-r border-slate-300 px-3 py-2">Flakiness Index (FI)</td>
                <td colSpan={4} className="border-r border-slate-300 px-3 py-2 text-right font-mono text-sm">
                  {fiLive.indexPct != null ? `${fiLive.indexPct.toFixed(1)}%` : '—'}
                </td>
                {canEdit && <td />}
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      {/* SECTION II: ELONGATION INDEX (EI) */}
      <div className="card space-y-3 border border-slate-300 p-4 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-sm font-bold tracking-wide text-slate-900">
              II. ELONGATION INDEX (EI) — {AGG_SHAPE_DOC_META.standardEi}
            </h3>
            {kind === 'ELONGATION' && (
              <span className="rounded bg-brand-100 px-2 py-0.5 text-[10px] font-bold text-brand-800">PRIMARY TEST</span>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-1.5 text-xs">
              <span className="font-semibold text-slate-600">Total mass of sample:</span>
              <input
                className="input h-7 w-24 py-1 text-right font-mono text-xs"
                type="number"
                step="0.1"
                min="0"
                disabled={!canEdit}
                placeholder={eiLive.subTotalMass > 0 ? eiLive.subTotalMass.toFixed(1) : '0.0'}
                value={eiTotalSampleMassG}
                onChange={(e) => setEiTotalSampleMassG(e.target.value)}
              />
              <span className="text-slate-500">grams</span>
            </div>
            {canEdit && (
              <button
                type="button"
                className="btn-secondary btn-sm flex items-center gap-1 text-xs"
                onClick={() =>
                  setEiFractions((p) => [
                    ...p,
                    {
                      fractionLabel: `Fraction ${p.length + 1}`,
                      sieveRangeMm: '',
                      passingMm: null,
                      retainedMm: null,
                      gaugeDimensionMm: 0,
                      fractionMassG: 0,
                      gaugeMassG: 0
                    }
                  ])
                }
              >
                <Plus className="h-3 w-3" /> Add Fraction
              </button>
            )}
          </div>
        </div>

        <div className="overflow-x-auto rounded border border-slate-300">
          <table className="w-full min-w-[780px] border-collapse text-xs">
            <thead>
              <tr className="bg-slate-100 text-center font-bold text-slate-800">
                <th colSpan={2} className="border-b border-r border-slate-300 px-2 py-1.5">Sieve size (mm)</th>
                <th rowSpan={2} className="w-28 border-b border-r border-slate-300 px-2 py-1.5">Total Mass (g)</th>
                <th rowSpan={2} className="w-32 border-b border-r border-slate-300 px-2 py-1.5">% age Fraction</th>
                <th rowSpan={2} className="w-28 border-b border-r border-slate-300 px-2 py-1.5">Mass retained (g)</th>
                <th colSpan={2} className="border-b border-r border-slate-300 px-2 py-1.5">Mass passing (grams)</th>
                {canEdit && <th rowSpan={2} className="w-9 border-b border-slate-300 bg-slate-100" />}
              </tr>
              <tr className="bg-slate-100 text-center font-semibold text-slate-700">
                <th className="w-20 border-b border-r border-slate-300 px-2 py-1">Passing</th>
                <th className="w-20 border-b border-r border-slate-300 px-2 py-1">Retained</th>
                <th className="w-36 border-b border-r border-slate-300 px-2 py-1">Gap between pins (mm)</th>
                <th className="w-28 border-b border-r border-slate-300 px-2 py-1">Passing (grams)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {eiFractions.map((f, idx) => {
                const info = eiLive.enriched[idx]
                return (
                  <tr key={idx} className={info.invalidGauge ? 'bg-rose-50/70' : info.excluded && f.fractionMassG > 0 ? 'bg-amber-50/40' : ''}>
                    <td className={`border-r border-slate-300 p-0 ${canEdit ? 'bg-sky-50/30' : 'bg-white'}`}>
                      <input
                        className={txtCls}
                        type="number"
                        step="any"
                        min="0"
                        disabled={!canEdit}
                        value={toStr(f.passingMm)}
                        placeholder={f.fractionLabel}
                        onChange={(e) => updateEiRow(idx, { passingMm: numOrNull(e.target.value) })}
                      />
                    </td>
                    <td className={`border-r border-slate-300 p-0 ${canEdit ? 'bg-sky-50/30' : 'bg-white'}`}>
                      <input
                        className={txtCls}
                        type="number"
                        step="any"
                        min="0"
                        disabled={!canEdit}
                        value={toStr(f.retainedMm)}
                        placeholder={f.sieveRangeMm}
                        onChange={(e) => updateEiRow(idx, { retainedMm: numOrNull(e.target.value) })}
                      />
                    </td>
                    <td className={`border-r border-slate-300 p-0 ${canEdit ? 'bg-sky-50/50' : 'bg-white'}`}>
                      <input
                        className={numCls}
                        type="number"
                        step="0.1"
                        min="0"
                        disabled={!canEdit}
                        data-section="ei"
                        data-col={0}
                        data-row={idx}
                        onKeyDown={(e) => handleKey(e, 'ei', 0, idx)}
                        value={f.fractionMassG}
                        onChange={(e) => updateEiRow(idx, { fractionMassG: Number(e.target.value) })}
                      />
                    </td>
                    <td className="border-r border-slate-300 px-2 py-1 text-right font-mono">
                      <div className="flex items-center justify-end gap-1.5">
                        {f.fractionMassG > 0 && info.excluded && (
                          <span className="rounded bg-amber-100 px-1 py-0.5 text-[9px] font-bold text-amber-800">
                            &lt;5% Excl.
                          </span>
                        )}
                        <span className={info.excluded ? 'text-slate-400' : 'font-semibold text-slate-800'}>
                          {eiLive.subTotalMass > 0 ? `${info.pctFraction.toFixed(1)}%` : '—'}
                        </span>
                      </div>
                    </td>
                    <td className={`border-r border-slate-300 p-0 ${canEdit ? 'bg-sky-50/50' : 'bg-white'}`}>
                      <input
                        className={`${numCls} ${info.invalidGauge ? 'text-rose-700 font-bold' : ''}`}
                        type="number"
                        step="0.1"
                        min="0"
                        disabled={!canEdit}
                        data-section="ei"
                        data-col={1}
                        data-row={idx}
                        onKeyDown={(e) => handleKey(e, 'ei', 1, idx)}
                        value={f.gaugeMassG}
                        onChange={(e) => updateEiRow(idx, { gaugeMassG: Number(e.target.value) })}
                      />
                    </td>
                    <td className="border-r border-slate-300 bg-slate-50/70 px-2 py-1 text-right font-mono text-slate-600">
                      {f.gaugeDimensionMm != null ? Number(f.gaugeDimensionMm).toFixed(2) : '—'}
                    </td>
                    <td className="border-r border-slate-300 bg-slate-50/70 px-2 py-1 text-right font-mono text-slate-700">
                      {f.fractionMassG > 0 ? info.otherMass.toFixed(1) : '—'}
                    </td>
                    {canEdit && (
                      <td className="border-slate-300 text-center">
                        {eiFractions.length > 1 && (
                          <button
                            type="button"
                            className="p-1 text-slate-400 hover:text-rose-600"
                            onClick={() => setEiFractions((p) => p.filter((_, i) => i !== idx))}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </td>
                    )}
                  </tr>
                )
              })}
              <tr className="bg-slate-100 font-semibold text-slate-800">
                <td colSpan={2} className="border-r border-slate-300 px-3 py-1.5">Sub-total</td>
                <td className="border-r border-slate-300 px-2 py-1.5 text-right font-mono">{eiLive.subTotalMass.toFixed(1)} g</td>
                <td className="border-r border-slate-300 px-2 py-1.5 text-right font-mono">
                  {eiLive.subTotalMass > 0 ? '100.0%' : '—'}
                </td>
                <td className="border-r border-slate-300 px-2 py-1.5 text-right font-mono">{eiLive.subTotalGauge.toFixed(1)} g</td>
                <td className="border-r border-slate-300 px-2 py-1.5" />
                <td className="border-r border-slate-300 px-2 py-1.5 text-right font-mono">
                  {(eiLive.subTotalMass - eiLive.subTotalGauge).toFixed(1)} g
                </td>
                {canEdit && <td />}
              </tr>
              <tr className="bg-amber-50/50 font-semibold text-slate-800">
                <td colSpan={2} className="border-r border-slate-300 px-3 py-1.5">Excluding % age Fraction &lt;5%</td>
                <td className="border-r border-slate-300 px-2 py-1.5 text-right font-mono">{eiLive.exclMass.toFixed(1)} g</td>
                <td className="border-r border-slate-300 px-2 py-1.5 text-[11px] text-slate-500">
                  {eiLive.excludedCount > 0
                    ? `${eiLive.excludedCount} minor (<5%)`
                    : 'All ≥ 5%'}
                </td>
                <td className="border-r border-slate-300 px-2 py-1.5 text-right font-mono">{eiLive.exclGauge.toFixed(1)} g</td>
                <td colSpan={2} className="border-r border-slate-300 px-2 py-1.5" />
                {canEdit && <td />}
              </tr>
              <tr className="bg-brand-50 font-bold text-brand-950">
                <td colSpan={3} className="border-r border-slate-300 px-3 py-2">Elongation Index (EI)</td>
                <td colSpan={4} className="border-r border-slate-300 px-3 py-2 text-right font-mono text-sm">
                  {eiLive.indexPct != null ? `${eiLive.indexPct.toFixed(1)}%` : '—'}
                </td>
                {canEdit && <td />}
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      {/* KPI Summary Cards */}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <div className="rounded-lg border border-brand-200 bg-brand-50/40 p-3 shadow-xs">
          <span className="text-[11px] font-medium uppercase tracking-wider text-brand-800">
            {isElongPrimary ? 'Elongation Index (EI)' : 'Flakiness Index (FI)'}
          </span>
          <p className="mt-1 font-mono text-xl font-bold text-brand-950">
            {primaryPct != null ? `${primaryPct.toFixed(1)}%` : '—'}
          </p>
          <div className="mt-0.5 flex items-center gap-1">
            {primaryPct != null && primaryPct <= 35 ? (
              <span className="flex items-center gap-0.5 text-[10px] font-semibold text-emerald-700">
                <CheckCircle2 className="h-3 w-3" /> Within typical spec (&le; 35%)
              </span>
            ) : (
              <span className="flex items-center gap-0.5 text-[10px] font-semibold text-amber-700">
                <AlertTriangle className="h-3 w-3" /> {primaryPct != null ? 'Exceeds 35%' : 'Awaiting input'}
              </span>
            )}
          </div>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-3 shadow-xs">
          <span className="text-[11px] font-medium uppercase tracking-wider text-slate-500">
            {isElongPrimary ? 'Companion FI' : 'Companion EI'}
          </span>
          <p className="mt-1 font-mono text-xl font-bold text-slate-900">
            {companionPct != null ? `${companionPct.toFixed(1)}%` : '—'}
          </p>
          <span className="text-[10px] text-slate-400">
            {isElongPrimary ? 'BS 812: 105.1' : 'BS 812: 105.2'}
          </span>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-3 shadow-xs">
          <span className="text-[11px] font-medium uppercase tracking-wider text-slate-500">Included Mass (&ge; 5%)</span>
          <p className="mt-1 font-mono text-xl font-bold text-slate-900">
            {primaryExclMass.toFixed(1)} g
          </p>
          <span className="text-[10px] text-slate-400">Primary denominator</span>
        </div>

        <div className="rounded-lg border border-amber-200 bg-amber-50/40 p-3 shadow-xs">
          <span className="text-[11px] font-medium uppercase tracking-wider text-amber-800">Excluded Mass (&lt; 5%)</span>
          <p className="mt-1 font-mono text-xl font-bold text-amber-950">
            {primaryExcludedMass.toFixed(1)} g
          </p>
          <span className="text-[10px] text-amber-700">BS 812 minor fraction exclusion</span>
        </div>
      </div>

      {/* Sign-off & Observations */}
      <div className="card space-y-3 border border-slate-300 p-4 shadow-sm">
        <div className="grid grid-cols-1 gap-3 text-xs sm:grid-cols-3">
          <div>
            <label className="font-semibold text-slate-600">Prepared by</label>
            <input
              className="input mt-1 h-7 w-full bg-white py-1 text-xs"
              disabled={!canEdit}
              placeholder="Technician name"
              value={preparedBy}
              onChange={(e) => setPreparedBy(e.target.value)}
            />
          </div>
          <div>
            <label className="font-semibold text-slate-600">Checked by</label>
            <input
              className="input mt-1 h-7 w-full bg-white py-1 text-xs"
              disabled={!canEdit}
              placeholder="Reviewer name"
              value={checkedBy}
              onChange={(e) => setCheckedBy(e.target.value)}
            />
          </div>
          <div>
            <label className="font-semibold text-slate-600">Approved by</label>
            <input
              className="input mt-1 h-7 w-full bg-white py-1 text-xs font-semibold text-brand-900"
              disabled={!canEdit}
              value={approvedBy}
              onChange={(e) => setApprovedBy(e.target.value)}
            />
          </div>
        </div>
        <Field label="Observations">
          <textarea
            className="input text-xs"
            rows={2}
            disabled={!canEdit}
            value={observations}
            onChange={(e) => setObservations(e.target.value)}
          />
        </Field>
      </div>
    </div>
  )
}
