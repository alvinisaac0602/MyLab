import { useMemo, useRef, useState, type KeyboardEvent } from 'react'
import {
  FileSpreadsheet,
  Plus,
  Save,
  Trash2,
  CheckCircle2,
  AlertTriangle
} from 'lucide-react'
import type {
  AggregateSgResult,
  CoarseAggSgRawInput,
  CoarseAggSgTrialInput,
  FineAggSgRawInput,
  FineAggSgTrialInput
} from '@shared/lab'
import { AGG_FA_SG_DOC_META, AGG_SG_DOC_META } from '@shared/aggregates'
import { toStr } from '../../hooks'
import { StatusBadge, useToast } from '../../components/ui'
import { call } from '../../api'

export const DEFAULT_FINE_AGG_SG: FineAggSgRawInput = {
  sampleDescription: 'Quarry Dust',
  source: 'JESANI QUARRY',
  materialDescription: 'Quarry Dust (0–5 mm)',
  projectName: '',
  clientName: '',
  sampleNo: '',
  samplingDate: '',
  testingDate: '',
  technicianName: '',
  preparedBy: '',
  checkedBy: '',
  approvedBy: AGG_FA_SG_DOC_META.approvedBy,
  trials: [
    {
      trialId: 'Test 1',
      pycnometerNo: 'P-01',
      ssdMassBG: 500.0,
      pycnometerSampleWaterMassDG: 952.1,
      pycnometerWaterMassCG: 650.0,
      ovenDryMassAG: 496.5,
      waterTempC: 23
    },
    {
      trialId: 'Test 2',
      pycnometerNo: 'P-02',
      ssdMassBG: 500.0,
      pycnometerSampleWaterMassDG: 951.9,
      pycnometerWaterMassCG: 650.0,
      ovenDryMassAG: 496.4,
      waterTempC: 23
    }
  ]
}

export interface FineSgPreset {
  name: string
  sampleDescription: string
  materialDescription: string
  source: string
  trials: FineAggSgTrialInput[]
}

export const FA_SG_PRESETS: readonly FineSgPreset[] = [
  {
    name: 'JESANI QUARRY — Quarry Dust',
    sampleDescription: 'Quarry Dust',
    materialDescription: 'Quarry Dust (0–5 mm)',
    source: 'JESANI QUARRY',
    trials: DEFAULT_FINE_AGG_SG.trials
  },
  {
    name: 'GLA QUARRY — Quarry Dust',
    sampleDescription: 'Quarry Dust',
    materialDescription: 'Crushed Granite Quarry Dust',
    source: 'GLA QUARRY',
    trials: [
      {
        trialId: 'Test 1',
        pycnometerNo: 'P-01',
        ssdMassBG: 500.0,
        pycnometerSampleWaterMassDG: 952.6,
        pycnometerWaterMassCG: 650.0,
        ovenDryMassAG: 496.8,
        waterTempC: 23
      },
      {
        trialId: 'Test 2',
        pycnometerNo: 'P-02',
        ssdMassBG: 500.0,
        pycnometerSampleWaterMassDG: 952.8,
        pycnometerWaterMassCG: 650.0,
        ovenDryMassAG: 496.9,
        waterTempC: 23
      }
    ]
  },
  {
    name: 'Natural River Sand (Standard)',
    sampleDescription: 'Natural River Sand',
    materialDescription: 'Washed Natural River Sand',
    source: 'River Source',
    trials: [
      {
        trialId: 'Test 1',
        pycnometerNo: 'P-01',
        ssdMassBG: 500.0,
        pycnometerSampleWaterMassDG: 960.0,
        pycnometerWaterMassCG: 650.0,
        ovenDryMassAG: 492.0,
        waterTempC: 23
      },
      {
        trialId: 'Test 2',
        pycnometerNo: 'P-02',
        ssdMassBG: 500.0,
        pycnometerSampleWaterMassDG: 959.6,
        pycnometerWaterMassCG: 650.0,
        ovenDryMassAG: 491.8,
        waterTempC: 23
      }
    ]
  },
  {
    name: 'Blank HEL/TF/3-B Template',
    sampleDescription: '',
    materialDescription: '',
    source: '',
    trials: [
      {
        trialId: 'Test 1',
        pycnometerNo: 'P-01',
        ssdMassBG: 0,
        pycnometerSampleWaterMassDG: 0,
        pycnometerWaterMassCG: 0,
        ovenDryMassAG: 0,
        waterTempC: null
      },
      {
        trialId: 'Test 2',
        pycnometerNo: 'P-02',
        ssdMassBG: 0,
        pycnometerSampleWaterMassDG: 0,
        pycnometerWaterMassCG: 0,
        ovenDryMassAG: 0,
        waterTempC: null
      }
    ]
  }
]

export const DEFAULT_COARSE_AGG_SG: CoarseAggSgRawInput = {
  sampleDescription: 'C/Agg 5-10mm',
  method: 'VESSEL',
  source: 'GLA QUARRY',
  materialDescription: 'Coarse Aggregate (5-10mm)',
  projectName: '',
  clientName: '',
  sampleNo: '',
  technicianName: '',
  testedBy: '',
  checkedBy: '',
  approvedBy: AGG_SG_DOC_META.approvedBy,
  trials: [
    {
      trialId: 'Test 1',
      vesselNo: 'V-01',
      ssdMassInAirBG: 1802.4,
      basketSampleInWaterBG: 3512.6,
      emptyBasketInWaterCG: 2399.8,
      ovenDryMassInAirAG: 1797.4,
      apparentMassInWaterCG: 1112.8,
      waterTempC: 23
    },
    {
      trialId: 'Test 2',
      vesselNo: 'V-02',
      ssdMassInAirBG: 1803.1,
      basketSampleInWaterBG: 3513.0,
      emptyBasketInWaterCG: 2399.8,
      ovenDryMassInAirAG: 1798.1,
      apparentMassInWaterCG: 1113.2,
      waterTempC: 23
    }
  ]
}

export interface GlaQuarryPreset {
  name: string
  sampleDescription: string
  materialDescription: string
  source: string
  method: 'VESSEL'
  trials: CoarseAggSgTrialInput[]
}

export const GLA_QUARRY_PRESETS: readonly GlaQuarryPreset[] = [
  {
    name: 'GLA QUARRY — C/Agg 5-10mm',
    sampleDescription: 'C/Agg 5-10mm',
    materialDescription: 'Crushed Granite 5-10mm',
    source: 'GLA QUARRY',
    method: 'VESSEL',
    trials: [
      {
        trialId: 'Test 1',
        vesselNo: 'V-01',
        ssdMassInAirBG: 1802.4,
        basketSampleInWaterBG: 3512.6,
        emptyBasketInWaterCG: 2399.8,
        ovenDryMassInAirAG: 1797.4,
        apparentMassInWaterCG: 1112.8,
        waterTempC: 23
      },
      {
        trialId: 'Test 2',
        vesselNo: 'V-02',
        ssdMassInAirBG: 1803.1,
        basketSampleInWaterBG: 3513.0,
        emptyBasketInWaterCG: 2399.8,
        ovenDryMassInAirAG: 1798.1,
        apparentMassInWaterCG: 1113.2,
        waterTempC: 23
      }
    ]
  },
  {
    name: 'GLA QUARRY — C/Agg 5-14mm',
    sampleDescription: 'C/Agg 5-14mm',
    materialDescription: 'Crushed Granite 5-14mm',
    source: 'GLA QUARRY',
    method: 'VESSEL',
    trials: [
      {
        trialId: 'Test 1',
        vesselNo: 'V-01',
        ssdMassInAirBG: 1810.5,
        basketSampleInWaterBG: 3518.2,
        emptyBasketInWaterCG: 2401.1,
        ovenDryMassInAirAG: 1801.1,
        apparentMassInWaterCG: 1117.1,
        waterTempC: 23
      },
      {
        trialId: 'Test 2',
        vesselNo: 'V-02',
        ssdMassInAirBG: 1811.2,
        basketSampleInWaterBG: 3518.9,
        emptyBasketInWaterCG: 2401.1,
        ovenDryMassInAirAG: 1801.8,
        apparentMassInWaterCG: 1117.8,
        waterTempC: 23
      }
    ]
  },
  {
    name: 'GLA QUARRY — C/Agg 12-20mm',
    sampleDescription: 'C/Agg 12-20mm',
    materialDescription: 'Crushed Granite 12-20mm',
    source: 'GLA QUARRY',
    method: 'VESSEL',
    trials: [
      {
        trialId: 'Test 1',
        vesselNo: 'V-01',
        ssdMassInAirBG: 1812.8,
        basketSampleInWaterBG: 3520.4,
        emptyBasketInWaterCG: 2402.0,
        ovenDryMassInAirAG: 1803.4,
        apparentMassInWaterCG: 1118.4,
        waterTempC: 23
      },
      {
        trialId: 'Test 2',
        vesselNo: 'V-02',
        ssdMassInAirBG: 1813.5,
        basketSampleInWaterBG: 3521.1,
        emptyBasketInWaterCG: 2402.0,
        ovenDryMassInAirAG: 1804.1,
        apparentMassInWaterCG: 1119.1,
        waterTempC: 23
      }
    ]
  }
]

export function AggregateSgAbsorptionPanel({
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
  kind: 'FINE' | 'COARSE'
  initialInput: FineAggSgRawInput | CoarseAggSgRawInput | null
  result: AggregateSgResult | null
  canEdit: boolean
  busy: boolean
  onSave: (input: FineAggSgRawInput | CoarseAggSgRawInput) => Promise<void>
}) {
  const toast = useToast()
  const gridRef = useRef<HTMLDivElement>(null)
  const [exporting, setExporting] = useState(false)

  const initCoarse = kind === 'COARSE' ? (initialInput as CoarseAggSgRawInput | null) : null
  const initFine = kind === 'FINE' ? (initialInput as FineAggSgRawInput | null) : null
  const [sampleDescription, setSampleDescription] = useState(
    initialInput?.sampleDescription ??
      (kind === 'COARSE' ? DEFAULT_COARSE_AGG_SG.sampleDescription : DEFAULT_FINE_AGG_SG.sampleDescription)
  )
  const [coarseMethod, setCoarseMethod] = useState<'WIRE_BASKET' | 'VESSEL'>(
    initCoarse?.method ?? 'VESSEL'
  )
  const [source, setSource] = useState(
    initCoarse?.source ?? initFine?.source ?? (kind === 'COARSE' ? DEFAULT_COARSE_AGG_SG.source ?? '' : DEFAULT_FINE_AGG_SG.source ?? '')
  )
  const [materialDescription, setMaterialDescription] = useState(
    initCoarse?.materialDescription ??
      initFine?.materialDescription ??
      (kind === 'COARSE' ? DEFAULT_COARSE_AGG_SG.materialDescription ?? '' : DEFAULT_FINE_AGG_SG.materialDescription ?? '')
  )
  const [projectName, setProjectName] = useState(initCoarse?.projectName ?? initFine?.projectName ?? '')
  const [clientName, setClientName] = useState(initCoarse?.clientName ?? initFine?.clientName ?? '')
  const [sampleNo, setSampleNo] = useState(initCoarse?.sampleNo ?? initFine?.sampleNo ?? '')
  const [samplingDate, setSamplingDate] = useState(initFine?.samplingDate ?? '')
  const [testingDate, setTestingDate] = useState(initFine?.testingDate ?? '')
  const [technicianName, setTechnicianName] = useState(initCoarse?.technicianName ?? initFine?.technicianName ?? '')
  const [testedBy, setTestedBy] = useState(initCoarse?.testedBy ?? '')
  const [preparedBy, setPreparedBy] = useState(initFine?.preparedBy ?? '')
  const [checkedBy, setCheckedBy] = useState(initCoarse?.checkedBy ?? initFine?.checkedBy ?? '')
  const [approvedBy, setApprovedBy] = useState(
    initCoarse?.approvedBy ?? initFine?.approvedBy ?? (kind === 'FINE' ? AGG_FA_SG_DOC_META.approvedBy : AGG_SG_DOC_META.approvedBy)
  )

  const [fineTrials, setFineTrials] = useState<FineAggSgTrialInput[]>(() => {
    const base =
      kind === 'FINE' && initialInput && (initialInput as FineAggSgRawInput).trials?.length
        ? (initialInput as FineAggSgRawInput).trials
        : DEFAULT_FINE_AGG_SG.trials
    return base.map((t, idx) => ({
      ...t,
      pycnometerNo: t.pycnometerNo || `P-0${idx + 1}`
    }))
  })

  const [coarseTrials, setCoarseTrials] = useState<CoarseAggSgTrialInput[]>(() => {
    const base =
      kind === 'COARSE' && initialInput && (initialInput as CoarseAggSgRawInput).trials?.length
        ? (initialInput as CoarseAggSgRawInput).trials
        : DEFAULT_COARSE_AGG_SG.trials
    return base.map((t, idx) => ({
      ...t,
      vesselNo: t.vesselNo || `V-0${idx + 1}`,
      basketSampleInWaterBG: t.basketSampleInWaterBG ?? t.apparentMassInWaterCG,
      emptyBasketInWaterCG: t.emptyBasketInWaterCG ?? 0
    }))
  })

  // Live calculations
  const live = useMemo(() => {
    if (kind === 'FINE') {
      const rows = fineTrials.map((t) => {
        const db = t.ssdMassBG + t.pycnometerWaterMassCG - t.pycnometerSampleWaterMassDG
        const da = t.ovenDryMassAG + t.pycnometerWaterMassCG - t.pycnometerSampleWaterMassDG
        const ok = t.ovenDryMassAG > 0 && t.ssdMassBG >= t.ovenDryMassAG && db > 0 && da > 0
        return {
          displacedWater: ok ? db : (null as number | null),
          od: ok ? t.ovenDryMassAG / db : null,
          ssd: ok ? t.ssdMassBG / db : null,
          app: ok ? t.ovenDryMassAG / da : null,
          abs: ok ? ((t.ssdMassBG - t.ovenDryMassAG) / t.ovenDryMassAG) * 100 : null
        }
      })
      const avg = (arr: (number | null)[]) => {
        const v = arr.filter((x): x is number => x != null)
        return v.length > 0 ? v.reduce((a, b) => a + b, 0) / v.length : null
      }
      return {
        rows,
        avgA: avg(fineTrials.map((t) => t.ssdMassBG)),
        avgB: avg(fineTrials.map((t) => t.pycnometerSampleWaterMassDG)),
        avgC: avg(fineTrials.map((t) => t.pycnometerWaterMassCG)),
        avgD: avg(fineTrials.map((t) => t.ovenDryMassAG)),
        avgDisplaced: avg(rows.map((r) => r.displacedWater)),
        avgOd: avg(rows.map((r) => r.od)),
        avgSsd: avg(rows.map((r) => r.ssd)),
        avgApp: avg(rows.map((r) => r.app)),
        avgAbs: avg(rows.map((r) => r.abs))
      }
    }

    const rows = coarseTrials.map((t) => {
      const bVal = t.basketSampleInWaterBG ?? t.apparentMassInWaterCG
      const cVal = t.emptyBasketInWaterCG ?? 0
      const submerged = bVal - cVal
      const a = t.ssdMassInAirBG
      const d = t.ovenDryMassInAirAG
      const db = a - submerged
      const da = d - submerged
      const ok = d > 0 && a >= d && db > 0 && da > 0
      return {
        displacedWater: ok ? db : null,
        od: ok ? d / db : null,
        ssd: ok ? a / db : null,
        app: ok ? d / da : null,
        abs: ok ? ((a - d) / d) * 100 : null
      }
    })

    const avg = (arr: (number | null)[]) => {
      const v = arr.filter((x): x is number => x != null)
      return v.length > 0 ? v.reduce((a, b) => a + b, 0) / v.length : null
    }

    return {
      rows,
      avgA: avg(coarseTrials.map((t) => t.ssdMassInAirBG)),
      avgB: avg(coarseTrials.map((t) => t.basketSampleInWaterBG ?? t.apparentMassInWaterCG)),
      avgC: avg(coarseTrials.map((t) => t.emptyBasketInWaterCG ?? 0)),
      avgD: avg(coarseTrials.map((t) => t.ovenDryMassInAirAG)),
      avgDisplaced: avg(rows.map((r) => r.displacedWater)),
      avgOd: avg(rows.map((r) => r.od)),
      avgSsd: avg(rows.map((r) => r.ssd)),
      avgApp: avg(rows.map((r) => r.app)),
      avgAbs: avg(rows.map((r) => r.abs))
    }
  }, [kind, fineTrials, coarseTrials])

  const handleKey = (e: KeyboardEvent<HTMLInputElement>, col: number, row: number) => {
    if (e.key !== 'Enter' && e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return
    e.preventDefault()
    const next = e.key === 'ArrowUp' ? row - 1 : row + 1
    const el = gridRef.current?.querySelector<HTMLInputElement>(`input[data-col="${col}"][data-row="${next}"]`)
    if (el) {
      el.focus()
      el.select()
    }
  }

  const handleExportXlsx = async () => {
    if (!testId && !projectId) {
      toast('error', 'Please save the test before exporting Excel')
      return
    }
    setExporting(true)
    try {
      const res = await call<{ saved: boolean; filePath?: string; sheetsCount?: number }>(
        'lab:exportAggSgXlsx',
        { id: testId, projectId }
      )
      if (res.saved) {
        const code = kind === 'FINE' ? AGG_FA_SG_DOC_META.formCode : AGG_SG_DOC_META.formCode
        toast('success', `Exported ${code} workbook (${res.sheetsCount ?? 2} sheets) successfully!`)
      }
    } catch (err) {
      toast('error', `Failed to export Excel: ${(err as Error).message}`)
    } finally {
      setExporting(false)
    }
  }

  const applyGlaPreset = (preset: GlaQuarryPreset) => {
    setSampleDescription(preset.sampleDescription)
    setMaterialDescription(preset.materialDescription)
    setSource(preset.source)
    setCoarseMethod(preset.method)
    setCoarseTrials(preset.trials)
    toast('success', `Loaded ${preset.name} benchmark preset`)
  }

  const numCls =
    'w-full h-7 bg-transparent px-2 text-right font-mono text-xs text-slate-900 outline-none focus:bg-white focus:ring-2 focus:ring-inset focus:ring-brand-600'
  const txtCls =
    'w-full h-7 bg-transparent px-2 text-center font-mono text-xs text-slate-900 outline-none focus:bg-white focus:ring-2 focus:ring-inset focus:ring-brand-600'

  if (kind === 'COARSE') {
    const isVessel = coarseMethod === 'VESSEL'
    const updateCoarse = (idx: number, patch: Partial<CoarseAggSgTrialInput>) =>
      setCoarseTrials((p) =>
        p.map((x, i) => {
          if (i !== idx) return x
          const merged = { ...x, ...patch }
          const bVal = merged.basketSampleInWaterBG ?? merged.apparentMassInWaterCG
          const cVal = merged.emptyBasketInWaterCG ?? 0
          return { ...merged, apparentMassInWaterCG: Math.max(0, bVal - cVal) }
        })
      )

    const handleCoarseSave = () => {
      void onSave({
        sampleDescription,
        method: coarseMethod,
        source,
        materialDescription,
        projectName,
        clientName,
        sampleNo,
        technicianName,
        testedBy,
        checkedBy,
        approvedBy,
        trials: coarseTrials.map((t) => {
          const bVal = t.basketSampleInWaterBG ?? t.apparentMassInWaterCG
          const cVal = t.emptyBasketInWaterCG ?? 0
          return { ...t, apparentMassInWaterCG: Math.max(0, bVal - cVal) }
        })
      })
    }

    return (
      <div ref={gridRef} className="space-y-4">
        {/* Controlled Document Header Banner */}
        <div className="card overflow-hidden border border-slate-300 p-0 shadow-sm">
          <div className="border-b border-slate-200 bg-gradient-to-r from-slate-900 via-slate-800 to-brand-900 px-4 py-3 text-white">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded bg-brand-500/30 px-2 py-0.5 font-mono text-xs font-bold text-brand-200 border border-brand-400/40">
                    {AGG_SG_DOC_META.formCode}
                  </span>
                  <span className="rounded bg-slate-700/60 px-2 py-0.5 text-[11px] text-slate-300">
                    Rev. {AGG_SG_DOC_META.revNo} | Issue {AGG_SG_DOC_META.issueNo}
                  </span>
                  <span className="rounded bg-slate-700/60 px-2 py-0.5 text-[11px] text-slate-300">
                    Effective: {AGG_SG_DOC_META.effectiveDate}
                  </span>
                  <StatusBadge tone={result ? 'green' : 'blue'}>
                    {result ? 'Calculated & Verified' : 'Live Worksheet'}
                  </StatusBadge>
                </div>
                <h2 className="text-base font-bold tracking-tight text-white">
                  {AGG_SG_DOC_META.title} — {AGG_SG_DOC_META.standard}
                </h2>
                <p className="text-xs text-slate-300">
                  Relative densities (Bulk OD, Bulk SSD, Apparent) and 24-hr Water Absorption for Coarse Aggregates via Pycnometer Vessel / Wire Basket.
                </p>
              </div>

              {/* Action Toolbar */}
              <div className="flex flex-wrap items-center gap-2">
                {/* Method selector */}
                <select
                  aria-label="Testing method"
                  className="rounded border border-slate-600 bg-slate-800 px-2.5 py-1 text-xs font-medium text-white outline-none focus:border-brand-400"
                  disabled={!canEdit}
                  value={coarseMethod}
                  onChange={(e) => setCoarseMethod(e.target.value as 'WIRE_BASKET' | 'VESSEL')}
                >
                  <option value="VESSEL">Vessel (BS EN 1097-6:2013)</option>
                  <option value="WIRE_BASKET">Wire Basket (BS 812 / ASTM C127)</option>
                </select>

                {/* Preset Loader */}
                {canEdit && (
                  <div className="relative inline-block">
                    <select
                      aria-label="Load preset benchmark"
                      className="rounded border border-amber-500/60 bg-amber-950/80 px-2.5 py-1 text-xs font-semibold text-amber-200 outline-none hover:bg-amber-900/90 focus:border-amber-400"
                      onChange={(e) => {
                        const sel = GLA_QUARRY_PRESETS.find((p) => p.name === e.target.value)
                        if (sel) applyGlaPreset(sel)
                        e.target.value = ''
                      }}
                      defaultValue=""
                    >
                      <option value="" disabled>
                        ⚡ Load Gla Quarry Preset...
                      </option>
                      {GLA_QUARRY_PRESETS.map((p) => (
                        <option key={p.name} value={p.name}>
                          {p.name}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                {/* Excel Export Button */}
                <button
                  type="button"
                  className="btn-secondary btn-sm flex items-center gap-1.5 border-slate-600 bg-slate-800 text-xs text-white hover:bg-slate-700"
                  disabled={exporting}
                  onClick={handleExportXlsx}
                >
                  <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-400" />
                  <span>{exporting ? 'Exporting...' : 'Export Excel (.xlsx)'}</span>
                </button>

                {/* Save Button */}
                {canEdit && (
                  <button
                    type="button"
                    className="btn-primary btn-sm flex items-center gap-1.5 text-xs shadow-md"
                    disabled={busy}
                    onClick={handleCoarseSave}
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
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 md:grid-cols-4 text-xs">
              <div>
                <label className="font-semibold text-slate-600">Project</label>
                <input
                  className="mt-0.5 input h-7 py-1 text-xs w-full bg-white font-medium"
                  disabled={!canEdit}
                  value={projectName}
                  placeholder="Project name"
                  onChange={(e) => setProjectName(e.target.value)}
                />
              </div>
              <div>
                <label className="font-semibold text-slate-600">Client</label>
                <input
                  className="mt-0.5 input h-7 py-1 text-xs w-full bg-white font-medium"
                  disabled={!canEdit}
                  value={clientName}
                  placeholder="Client name"
                  onChange={(e) => setClientName(e.target.value)}
                />
              </div>
              <div>
                <label className="font-semibold text-slate-600">Sample No.</label>
                <input
                  className="mt-0.5 input h-7 py-1 text-xs w-full bg-white font-medium font-mono"
                  disabled={!canEdit}
                  value={sampleNo}
                  placeholder="e.g. CA-001"
                  onChange={(e) => setSampleNo(e.target.value)}
                />
              </div>
              <div>
                <label className="font-semibold text-slate-600">Sample Description</label>
                <input
                  className="mt-0.5 input h-7 py-1 text-xs w-full bg-white font-medium"
                  disabled={!canEdit}
                  value={sampleDescription}
                  placeholder="e.g. C/Agg 5-10mm"
                  onChange={(e) => setSampleDescription(e.target.value)}
                />
              </div>
              <div>
                <label className="font-semibold text-slate-600">Material Description</label>
                <input
                  className="mt-0.5 input h-7 py-1 text-xs w-full bg-white font-medium"
                  disabled={!canEdit}
                  value={materialDescription}
                  placeholder="e.g. Crushed Granite 5-10mm"
                  onChange={(e) => setMaterialDescription(e.target.value)}
                />
              </div>
              <div>
                <label className="font-semibold text-slate-600">Source / Quarry</label>
                <input
                  className="mt-0.5 input h-7 py-1 text-xs w-full bg-white font-medium"
                  disabled={!canEdit}
                  value={source}
                  placeholder="e.g. GLA QUARRY"
                  onChange={(e) => setSource(e.target.value)}
                />
              </div>
              <div>
                <label className="font-semibold text-slate-600">Technician</label>
                <input
                  className="mt-0.5 input h-7 py-1 text-xs w-full bg-white font-medium"
                  disabled={!canEdit}
                  value={technicianName}
                  placeholder="Laboratory Technician"
                  onChange={(e) => setTechnicianName(e.target.value)}
                />
              </div>
            </div>
          </div>
        </div>

        {/* Live Calculation Table */}
        <div className="card space-y-3 p-4 border border-slate-300 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2">
            <div className="flex items-center gap-2">
              <h3 className="text-sm font-bold tracking-wide text-slate-900">
                LABORATORY MEASUREMENTS &amp; DERIVED DENSITIES
              </h3>
              <span className="rounded bg-sky-50 px-2 py-0.5 text-[11px] font-semibold text-sky-700 border border-sky-200">
                {isVessel ? 'BS EN 1097-6:2013 (Pycnometer Vessel)' : 'BS 812 / ASTM C127 (Wire Basket)'}
              </span>
            </div>

            {canEdit && (
              <button
                type="button"
                className="btn-secondary btn-sm text-xs flex items-center gap-1"
                onClick={() =>
                  setCoarseTrials((p) => [
                    ...p,
                    {
                      trialId: `Test ${p.length + 1}`,
                      vesselNo: `V-0${p.length + 1}`,
                      ssdMassInAirBG: 0,
                      basketSampleInWaterBG: 0,
                      emptyBasketInWaterCG: p[0]?.emptyBasketInWaterCG ?? 0,
                      ovenDryMassInAirAG: 0,
                      apparentMassInWaterCG: 0,
                      waterTempC: 23
                    }
                  ])
                }
              >
                <Plus className="h-3 w-3" /> Add Test Column
              </button>
            )}
          </div>

          <div className="overflow-x-auto rounded border border-slate-300">
            <table className="w-full min-w-[760px] border-collapse text-xs">
              <thead>
                <tr className="bg-slate-100 text-center font-bold text-slate-800">
                  <th className="w-80 border-b border-r border-slate-300 px-3 py-2 text-left">
                    Measurement / Parameter
                  </th>
                  <th className="w-32 border-b border-r border-slate-300 px-2 py-2">
                    Symbol / Formula
                  </th>
                  {coarseTrials.map((t, idx) => (
                    <th key={idx} className="min-w-[120px] border-b border-r border-slate-300 p-0">
                      <div className="flex items-center justify-between px-2 py-1 bg-slate-100">
                        <input
                          className={`${txtCls} font-bold text-brand-900`}
                          disabled={!canEdit}
                          value={t.trialId}
                          onChange={(e) => updateCoarse(idx, { trialId: e.target.value })}
                        />
                        {canEdit && coarseTrials.length > 1 && (
                          <button
                            type="button"
                            className="p-1 text-slate-400 hover:text-red-600 transition-colors"
                            onClick={() => setCoarseTrials((p) => p.filter((_, i) => i !== idx))}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </th>
                  ))}
                  <th className="w-28 border-b border-slate-300 bg-slate-200 px-2 py-2 text-slate-900">
                    Mean
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {/* Vessel No Row */}
                <tr className="bg-slate-50/70">
                  <td className="border-r border-slate-300 px-3 py-1.5 font-medium text-slate-700">
                    {isVessel ? 'Vessel No.' : 'Basket No.'}
                  </td>
                  <td className="border-r border-slate-300 text-center font-mono text-slate-400">—</td>
                  {coarseTrials.map((t, idx) => (
                    <td key={idx} className={`border-r border-slate-300 p-0 ${canEdit ? 'bg-sky-50/40' : 'bg-white'}`}>
                      <input
                        className={txtCls}
                        disabled={!canEdit}
                        placeholder="e.g. V-01"
                        value={t.vesselNo || ''}
                        onChange={(e) => updateCoarse(idx, { vesselNo: e.target.value })}
                      />
                    </td>
                  ))}
                  <td className="bg-slate-100 px-2 py-1 text-center font-mono text-slate-400">—</td>
                </tr>

                {/* Mass of saturated surface-dry aggregate in air (A) */}
                <tr>
                  <td className="border-r border-slate-300 px-3 py-1.5 font-medium text-slate-800">
                    Mass of saturated surface-dry aggregate in air, g
                  </td>
                  <td className="border-r border-slate-300 text-center font-mono font-bold text-brand-700">A</td>
                  {coarseTrials.map((t, idx) => (
                    <td key={idx} className={`border-r border-slate-300 p-0 ${canEdit ? 'bg-sky-50/40' : 'bg-white'}`}>
                      <input
                        className={txtCls}
                        type="number"
                        step="0.1"
                        min="0"
                        disabled={!canEdit}
                        data-col={idx}
                        data-row={0}
                        onKeyDown={(e) => handleKey(e, idx, 0)}
                        value={t.ssdMassInAirBG}
                        onChange={(e) => updateCoarse(idx, { ssdMassInAirBG: Number(e.target.value) })}
                      />
                    </td>
                  ))}
                  <td className="bg-slate-50 px-2 py-1.5 text-center font-mono font-semibold text-slate-900">
                    {live.avgA != null ? live.avgA.toFixed(1) : '—'}
                  </td>
                </tr>

                {/* Mass of Vessel + sample filled with water (B) */}
                <tr>
                  <td className="border-r border-slate-300 px-3 py-1.5 font-medium text-slate-800">
                    {isVessel ? 'Mass of Vessel + sample filled with water, g' : 'Mass of basket + sample in water, g'}
                  </td>
                  <td className="border-r border-slate-300 text-center font-mono font-bold text-brand-700">B</td>
                  {coarseTrials.map((t, idx) => (
                    <td key={idx} className={`border-r border-slate-300 p-0 ${canEdit ? 'bg-sky-50/40' : 'bg-white'}`}>
                      <input
                        className={txtCls}
                        type="number"
                        step="0.1"
                        min="0"
                        disabled={!canEdit}
                        data-col={idx}
                        data-row={1}
                        onKeyDown={(e) => handleKey(e, idx, 1)}
                        value={t.basketSampleInWaterBG ?? t.apparentMassInWaterCG}
                        onChange={(e) => updateCoarse(idx, { basketSampleInWaterBG: Number(e.target.value) })}
                      />
                    </td>
                  ))}
                  <td className="bg-slate-50 px-2 py-1.5 text-center font-mono font-semibold text-slate-900">
                    {live.avgB != null ? live.avgB.toFixed(1) : '—'}
                  </td>
                </tr>

                {/* Mass of Vessel filled with water only (C) */}
                <tr>
                  <td className="border-r border-slate-300 px-3 py-1.5 font-medium text-slate-800">
                    {isVessel ? 'Mass of Vessel filled with water only, g' : 'Mass of empty basket in water, g'}
                  </td>
                  <td className="border-r border-slate-300 text-center font-mono font-bold text-brand-700">C</td>
                  {coarseTrials.map((t, idx) => (
                    <td key={idx} className={`border-r border-slate-300 p-0 ${canEdit ? 'bg-sky-50/40' : 'bg-white'}`}>
                      <input
                        className={txtCls}
                        type="number"
                        step="0.1"
                        min="0"
                        disabled={!canEdit}
                        data-col={idx}
                        data-row={2}
                        onKeyDown={(e) => handleKey(e, idx, 2)}
                        value={t.emptyBasketInWaterCG ?? 0}
                        onChange={(e) => updateCoarse(idx, { emptyBasketInWaterCG: Number(e.target.value) })}
                      />
                    </td>
                  ))}
                  <td className="bg-slate-50 px-2 py-1.5 text-center font-mono font-semibold text-slate-900">
                    {live.avgC != null ? live.avgC.toFixed(1) : '—'}
                  </td>
                </tr>

                {/* Mass of oven-dry aggregate in air (D) */}
                <tr>
                  <td className="border-r border-slate-300 px-3 py-1.5 font-medium text-slate-800">
                    Mass of oven-dry aggregate in air, g
                  </td>
                  <td className="border-r border-slate-300 text-center font-mono font-bold text-brand-700">D</td>
                  {coarseTrials.map((t, idx) => (
                    <td key={idx} className={`border-r border-slate-300 p-0 ${canEdit ? 'bg-sky-50/40' : 'bg-white'}`}>
                      <input
                        className={txtCls}
                        type="number"
                        step="0.1"
                        min="0"
                        disabled={!canEdit}
                        data-col={idx}
                        data-row={3}
                        onKeyDown={(e) => handleKey(e, idx, 3)}
                        value={t.ovenDryMassInAirAG}
                        onChange={(e) => updateCoarse(idx, { ovenDryMassInAirAG: Number(e.target.value) })}
                      />
                    </td>
                  ))}
                  <td className="bg-slate-50 px-2 py-1.5 text-center font-mono font-semibold text-slate-900">
                    {live.avgD != null ? live.avgD.toFixed(1) : '—'}
                  </td>
                </tr>

                {/* Displaced Water Term */}
                <tr className="bg-slate-50/50">
                  <td className="border-r border-slate-300 px-3 py-1 font-semibold text-slate-600">
                    Mass of water displaced, g
                  </td>
                  <td className="border-r border-slate-300 text-center font-mono text-[11px] text-slate-600">
                    A − (B − C)
                  </td>
                  {live.rows.map((r, idx) => (
                    <td key={idx} className="border-r border-slate-300 px-2 py-1 text-center font-mono text-slate-700">
                      {r.displacedWater != null ? r.displacedWater.toFixed(1) : '—'}
                    </td>
                  ))}
                  <td className="bg-slate-100 px-2 py-1 text-center font-mono font-semibold text-slate-700">
                    {live.avgDisplaced != null ? live.avgDisplaced.toFixed(1) : '—'}
                  </td>
                </tr>

                {/* Bulk Specific Gravity (OD Basis) */}
                <tr className="bg-sky-50/30">
                  <td className="border-r border-slate-300 px-3 py-1.5 font-semibold text-slate-900">
                    Relative density on an oven-dry basis (Bulk SG OD)
                  </td>
                  <td className="border-r border-slate-300 text-center font-mono text-[11px] font-semibold text-slate-700">
                    D / [A − (B − C)]
                  </td>
                  {live.rows.map((r, idx) => (
                    <td key={idx} className="border-r border-slate-300 px-2 py-1.5 text-center font-mono font-semibold text-slate-800">
                      {r.od != null ? r.od.toFixed(3) : '—'}
                    </td>
                  ))}
                  <td className="bg-sky-100/60 px-2 py-1.5 text-center font-mono font-bold text-brand-900">
                    {live.avgOd != null ? live.avgOd.toFixed(3) : '—'}
                  </td>
                </tr>

                {/* Bulk Specific Gravity (SSD Basis) */}
                <tr className="bg-sky-50/30">
                  <td className="border-r border-slate-300 px-3 py-1.5 font-semibold text-slate-900">
                    Relative density on an SSD basis (Bulk SG SSD)
                  </td>
                  <td className="border-r border-slate-300 text-center font-mono text-[11px] font-semibold text-slate-700">
                    A / [A − (B − C)]
                  </td>
                  {live.rows.map((r, idx) => (
                    <td key={idx} className="border-r border-slate-300 px-2 py-1.5 text-center font-mono font-semibold text-slate-800">
                      {r.ssd != null ? r.ssd.toFixed(3) : '—'}
                    </td>
                  ))}
                  <td className="bg-sky-100/60 px-2 py-1.5 text-center font-mono font-bold text-brand-900">
                    {live.avgSsd != null ? live.avgSsd.toFixed(3) : '—'}
                  </td>
                </tr>

                {/* Apparent Specific Gravity */}
                <tr className="bg-sky-50/30">
                  <td className="border-r border-slate-300 px-3 py-1.5 font-semibold text-slate-900">
                    Apparent Relative Density (Apparent SG)
                  </td>
                  <td className="border-r border-slate-300 text-center font-mono text-[11px] font-semibold text-slate-700">
                    D / [D − (B − C)]
                  </td>
                  {live.rows.map((r, idx) => (
                    <td key={idx} className="border-r border-slate-300 px-2 py-1.5 text-center font-mono font-semibold text-slate-800">
                      {r.app != null ? r.app.toFixed(3) : '—'}
                    </td>
                  ))}
                  <td className="bg-sky-100/60 px-2 py-1.5 text-center font-mono font-bold text-brand-900">
                    {live.avgApp != null ? live.avgApp.toFixed(3) : '—'}
                  </td>
                </tr>

                {/* Water Absorption (%) */}
                <tr className="bg-amber-100/40 font-bold">
                  <td className="border-r border-slate-300 px-3 py-2 text-slate-900">
                    Water Absorption, %
                  </td>
                  <td className="border-r border-slate-300 text-center font-mono text-[11px] text-amber-900">
                    ((A − D) × 100) / D
                  </td>
                  {live.rows.map((r, idx) => (
                    <td key={idx} className="border-r border-slate-300 px-2 py-2 text-center font-mono text-amber-950">
                      {r.abs != null ? `${r.abs.toFixed(3)}%` : '—'}
                    </td>
                  ))}
                  <td className="bg-amber-200/80 px-2 py-2 text-center font-mono text-sm font-extrabold text-amber-950">
                    {live.avgAbs != null ? `${live.avgAbs.toFixed(3)}%` : '—'}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          {/* Elevated KPI Cards */}
          <div className="grid grid-cols-2 gap-3 pt-2 md:grid-cols-4">
            <div className="rounded-lg border border-slate-200 bg-white p-3 shadow-xs">
              <span className="text-[11px] font-medium text-slate-500 uppercase tracking-wider">Bulk SG (Oven Dry)</span>
              <p className="mt-1 font-mono text-xl font-bold text-slate-900">
                {live.avgOd != null ? live.avgOd.toFixed(3) : '—'}
              </p>
              <span className="text-[10px] text-slate-400">Target: 2.50 – 2.80</span>
            </div>

            <div className="rounded-lg border border-slate-200 bg-white p-3 shadow-xs">
              <span className="text-[11px] font-medium text-slate-500 uppercase tracking-wider">Bulk SG (SSD)</span>
              <p className="mt-1 font-mono text-xl font-bold text-brand-700">
                {live.avgSsd != null ? live.avgSsd.toFixed(3) : '—'}
              </p>
              <span className="text-[10px] text-slate-400">Target: 2.55 – 2.85</span>
            </div>

            <div className="rounded-lg border border-slate-200 bg-white p-3 shadow-xs">
              <span className="text-[11px] font-medium text-slate-500 uppercase tracking-wider">Apparent SG</span>
              <p className="mt-1 font-mono text-xl font-bold text-slate-900">
                {live.avgApp != null ? live.avgApp.toFixed(3) : '—'}
              </p>
              <span className="text-[10px] text-slate-400">Target: 2.60 – 2.90</span>
            </div>

            <div className="rounded-lg border border-amber-200 bg-amber-50/50 p-3 shadow-xs">
              <span className="text-[11px] font-medium text-amber-800 uppercase tracking-wider">Water Absorption (%)</span>
              <p className="mt-1 font-mono text-xl font-bold text-amber-950">
                {live.avgAbs != null ? `${live.avgAbs.toFixed(3)}%` : '—'}
              </p>
              <div className="flex items-center gap-1 mt-0.5">
                {live.avgAbs != null && live.avgAbs <= 2.5 ? (
                  <span className="flex items-center gap-0.5 text-[10px] font-semibold text-emerald-700">
                    <CheckCircle2 className="h-3 w-3" /> Standard Compliant (&le; 2.5%)
                  </span>
                ) : (
                  <span className="flex items-center gap-0.5 text-[10px] font-semibold text-amber-700">
                    <AlertTriangle className="h-3 w-3" /> Specification check
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Signatures & Quality Approvals */}
          <div className="rounded-md border border-slate-200 bg-slate-50/80 p-3">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 text-xs">
              <div>
                <label className="font-semibold text-slate-600">Tested By</label>
                <input
                  className="mt-1 input h-7 py-1 text-xs w-full bg-white"
                  disabled={!canEdit}
                  placeholder="Technician signature / name"
                  value={testedBy}
                  onChange={(e) => setTestedBy(e.target.value)}
                />
              </div>
              <div>
                <label className="font-semibold text-slate-600">Checked By</label>
                <input
                  className="mt-1 input h-7 py-1 text-xs w-full bg-white"
                  disabled={!canEdit}
                  placeholder="Senior Laboratory Technician"
                  value={checkedBy}
                  onChange={(e) => setCheckedBy(e.target.value)}
                />
              </div>
              <div>
                <label className="font-semibold text-slate-600">Approved By (Quality Manager)</label>
                <input
                  className="mt-1 input h-7 py-1 text-xs w-full bg-white font-semibold text-brand-900"
                  disabled={!canEdit}
                  value={approvedBy}
                  onChange={(e) => setApprovedBy(e.target.value)}
                />
              </div>
            </div>
          </div>
        </div>
      </div>
    )
  }

  // FINE AGGREGATE PYCNOMETER VIEW (HEL/TF/3-B — AASHTO T 84)
  const colCount = fineTrials.length
  const applyFinePreset = (preset: FineSgPreset) => {
    setSampleDescription(preset.sampleDescription)
    setMaterialDescription(preset.materialDescription)
    setSource(preset.source)
    setFineTrials(preset.trials)
    toast('success', `Loaded ${preset.name} preset`)
  }

  const handleFineSave = () => {
    void onSave({
      sampleDescription,
      projectName,
      clientName,
      sampleNo,
      source,
      materialDescription,
      samplingDate,
      testingDate,
      technicianName,
      preparedBy,
      checkedBy,
      approvedBy,
      trials: fineTrials
    })
  }

  return (
    <div ref={gridRef} className="space-y-4">
      {/* Controlled Header Banner (HEL/TF/3-B) */}
      <div className="card overflow-hidden border border-slate-300 p-0 shadow-sm">
        <div className="border-b border-slate-200 bg-gradient-to-r from-slate-900 via-slate-800 to-brand-900 px-4 py-3 text-white">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded bg-brand-500/30 px-2 py-0.5 font-mono text-xs font-bold text-brand-200 border border-brand-400/40">
                  {AGG_FA_SG_DOC_META.formCode}
                </span>
                <span className="rounded bg-slate-700/60 px-2 py-0.5 text-[11px] text-slate-300">
                  Rev. {AGG_FA_SG_DOC_META.revNo} | Issue {AGG_FA_SG_DOC_META.issueNo} | Effective{' '}
                  {AGG_FA_SG_DOC_META.effectiveDate}
                </span>
                <StatusBadge tone={result ? 'green' : 'blue'}>
                  {result ? 'Calculated Result Stored' : 'Live Worksheet'}
                </StatusBadge>
              </div>
              <h2 className="text-base font-bold tracking-tight text-white">
                FINE AGGREGATE {AGG_FA_SG_DOC_META.title} — {AGG_FA_SG_DOC_META.standard} ({AGG_FA_SG_DOC_META.formStandardLabel})
              </h2>
              <p className="text-xs text-slate-300">
                Pycnometer determination ({AGG_FA_SG_DOC_META.astmStandard} / {AGG_FA_SG_DOC_META.bsStandard}) · Review Date{' '}
                {AGG_FA_SG_DOC_META.revisionDate}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                className="btn-secondary btn-sm flex items-center gap-1.5 border-slate-600 bg-slate-800 text-xs text-white hover:bg-slate-700"
                disabled={exporting}
                onClick={handleExportXlsx}
              >
                <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-400" />
                <span>{exporting ? 'Exporting...' : 'Export HEL/TF/3-B (.xlsx)'}</span>
              </button>

              {canEdit && (
                <>
                  <button
                    type="button"
                    className="btn-secondary btn-sm flex items-center gap-1 text-xs"
                    onClick={() =>
                      setFineTrials((p) => [
                        ...p,
                        {
                          trialId: `Test ${p.length + 1}`,
                          pycnometerNo: `P-0${p.length + 1}`,
                          ssdMassBG: 0,
                          pycnometerSampleWaterMassDG: 0,
                          pycnometerWaterMassCG: 0,
                          ovenDryMassAG: 0,
                          waterTempC: null
                        }
                      ])
                    }
                  >
                    <Plus className="h-3.5 w-3.5" /> Add Trial Column
                  </button>
                  <button
                    type="button"
                    className="btn-primary btn-sm flex items-center gap-1 text-xs shadow-md"
                    disabled={busy}
                    onClick={handleFineSave}
                  >
                    <Save className="h-3.5 w-3.5" /> Save Measurements
                  </button>
                </>
              )}
            </div>
          </div>
        </div>

        {/* Presets Bar */}
        {canEdit && (
          <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 bg-slate-100/70 px-4 py-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-600">HEL/TF/3-B Presets:</span>
            {FA_SG_PRESETS.map((p) => (
              <button
                key={p.name}
                type="button"
                className="rounded border border-slate-300 bg-white px-2 py-0.5 text-[11px] font-medium text-slate-700 transition hover:border-brand-400 hover:bg-brand-50 hover:text-brand-800"
                onClick={() => applyFinePreset(p)}
              >
                {p.name}
              </button>
            ))}
          </div>
        )}

        {/* Specimen & Project Metadata */}
        <div className="grid grid-cols-1 gap-3 border-b border-slate-200 bg-slate-50 p-3 sm:grid-cols-3 lg:grid-cols-5">
          <div>
            <label className="text-[11px] font-semibold text-slate-600">Project</label>
            <input
              className="mt-0.5 input h-7 py-1 text-xs w-full bg-white"
              disabled={!canEdit}
              value={projectName}
              placeholder="Project name"
              onChange={(e) => setProjectName(e.target.value)}
            />
          </div>
          <div>
            <label className="text-[11px] font-semibold text-slate-600">Client</label>
            <input
              className="mt-0.5 input h-7 py-1 text-xs w-full bg-white"
              disabled={!canEdit}
              value={clientName}
              placeholder="Client name"
              onChange={(e) => setClientName(e.target.value)}
            />
          </div>
          <div>
            <label className="text-[11px] font-semibold text-slate-600">Sample No.</label>
            <input
              className="mt-0.5 input h-7 py-1 text-xs w-full bg-white"
              disabled={!canEdit}
              value={sampleNo}
              placeholder="e.g. HLE/LAB/..."
              onChange={(e) => setSampleNo(e.target.value)}
            />
          </div>
          <div>
            <label className="text-[11px] font-semibold text-slate-600">Source</label>
            <input
              className="mt-0.5 input h-7 py-1 text-xs w-full bg-white"
              disabled={!canEdit}
              value={source}
              placeholder="e.g. JESANI QUARRY"
              onChange={(e) => setSource(e.target.value)}
            />
          </div>
          <div>
            <label className="text-[11px] font-semibold text-slate-600">Sample Description</label>
            <input
              className="mt-0.5 input h-7 py-1 text-xs w-full bg-white"
              disabled={!canEdit}
              value={sampleDescription}
              placeholder="e.g. Quarry Dust"
              onChange={(e) => setSampleDescription(e.target.value)}
            />
          </div>
          <div>
            <label className="text-[11px] font-semibold text-slate-600">Material Description</label>
            <input
              className="mt-0.5 input h-7 py-1 text-xs w-full bg-white"
              disabled={!canEdit}
              value={materialDescription}
              placeholder="e.g. Quarry Dust (0–5 mm)"
              onChange={(e) => setMaterialDescription(e.target.value)}
            />
          </div>
          <div>
            <label className="text-[11px] font-semibold text-slate-600">Sampling Date</label>
            <input
              className="mt-0.5 input h-7 py-1 text-xs w-full bg-white"
              type="date"
              disabled={!canEdit}
              value={samplingDate}
              onChange={(e) => setSamplingDate(e.target.value)}
            />
          </div>
          <div>
            <label className="text-[11px] font-semibold text-slate-600">Testing Date</label>
            <input
              className="mt-0.5 input h-7 py-1 text-xs w-full bg-white"
              type="date"
              disabled={!canEdit}
              value={testingDate}
              onChange={(e) => setTestingDate(e.target.value)}
            />
          </div>
          <div>
            <label className="text-[11px] font-semibold text-slate-600">Technician</label>
            <input
              className="mt-0.5 input h-7 py-1 text-xs w-full bg-white"
              disabled={!canEdit}
              value={technicianName}
              placeholder="Technician name"
              onChange={(e) => setTechnicianName(e.target.value)}
            />
          </div>
        </div>
      </div>

      {/* HEL/TF/3-B Transposed Pycnometer Table */}
      <div className="card space-y-4 p-4 border border-slate-300 shadow-sm">
        <div className="overflow-x-auto rounded border border-slate-300">
          <table className="w-full border-collapse text-xs">
            <thead>
              <tr className="bg-slate-800 text-center font-bold text-white">
                <th className="w-80 border-b border-r border-slate-600 px-3 py-2 text-left">
                  Measurement / Determination
                </th>
                <th className="w-32 border-b border-r border-slate-600 px-2 py-2">Symbol / Formula</th>
                {fineTrials.map((t, idx) => (
                  <th key={idx} className="border-b border-r border-slate-600 p-0">
                    <div className="flex items-center justify-between bg-slate-800 px-2 py-1">
                      <input
                        className="h-7 w-full bg-transparent px-2 text-center font-mono text-xs font-bold text-white outline-none focus:bg-slate-700"
                        disabled={!canEdit}
                        value={t.trialId}
                        onChange={(e) =>
                          setFineTrials((p) => p.map((x, i) => (i === idx ? { ...x, trialId: e.target.value } : x)))
                        }
                      />
                      {canEdit && colCount > 1 && (
                        <button
                          type="button"
                          className="p-1 text-slate-300 hover:text-red-300 transition-colors"
                          onClick={() => setFineTrials((p) => p.filter((_, i) => i !== idx))}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </th>
                ))}
                <th className="w-28 border-b border-slate-600 bg-slate-900 px-2 py-2">Mean</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              <tr>
                <td className="border-r border-slate-300 px-3 py-1.5 font-medium text-slate-800">Pycnometer No.</td>
                <td className="border-r border-slate-300 text-center font-mono text-slate-500">—</td>
                {fineTrials.map((t, idx) => (
                  <td key={idx} className={`border-r border-slate-300 p-0 ${canEdit ? 'bg-sky-50/40' : 'bg-white'}`}>
                    <input
                      className={txtCls}
                      disabled={!canEdit}
                      value={t.pycnometerNo ?? ''}
                      onChange={(e) =>
                        setFineTrials((p) => p.map((x, i) => (i === idx ? { ...x, pycnometerNo: e.target.value } : x)))
                      }
                    />
                  </td>
                ))}
                <td className="bg-slate-50 text-center text-slate-400">—</td>
              </tr>
              {(
                [
                  ['Mass of saturated surface-dry aggregate in air, g', 'A', 'ssdMassBG', live.avgA, 0],
                  ['Mass of Pycnometer + sample filled with water, g', 'B', 'pycnometerSampleWaterMassDG', live.avgB, 1],
                  ['Mass of Pycnometer filled with water only, g', 'C', 'pycnometerWaterMassCG', live.avgC, 2],
                  ['Mass of oven-dry aggregate in air, g', 'D', 'ovenDryMassAG', live.avgD, 3]
                ] as const
              ).map(([label, symbol, field, meanVal, rowIdx]) => (
                <tr key={field}>
                  <td className="border-r border-slate-300 px-3 py-1.5 font-medium text-slate-800">{label}</td>
                  <td className="border-r border-slate-300 text-center font-mono font-bold text-brand-800">{symbol}</td>
                  {fineTrials.map((t, idx) => (
                    <td key={idx} className={`border-r border-slate-300 p-0 ${canEdit ? 'bg-sky-50/40' : 'bg-white'}`}>
                      <input
                        className={numCls}
                        type="number"
                        step="any"
                        min="0"
                        disabled={!canEdit}
                        data-col={idx}
                        data-row={rowIdx}
                        onKeyDown={(e) => handleKey(e, idx, rowIdx)}
                        value={t[field]}
                        onChange={(e) =>
                          setFineTrials((p) => p.map((x, i) => (i === idx ? { ...x, [field]: Number(e.target.value) } : x)))
                        }
                      />
                    </td>
                  ))}
                  <td className="bg-slate-50 px-2 py-1.5 text-right font-mono font-semibold text-slate-700">
                    {meanVal != null ? meanVal.toFixed(1) : '—'}
                  </td>
                </tr>
              ))}
              <tr>
                <td className="border-r border-slate-300 px-3 py-1.5 font-medium text-slate-800">
                  Water temperature (optional, °C)
                </td>
                <td className="border-r border-slate-300 text-center font-semibold text-slate-500">°C</td>
                {fineTrials.map((t, idx) => (
                  <td key={idx} className={`border-r border-slate-300 p-0 ${canEdit ? 'bg-sky-50/40' : 'bg-white'}`}>
                    <input
                      className={numCls}
                      type="number"
                      step="any"
                      disabled={!canEdit}
                      data-col={idx}
                      data-row={4}
                      onKeyDown={(e) => handleKey(e, idx, 4)}
                      value={toStr(t.waterTempC)}
                      onChange={(e) =>
                        setFineTrials((p) =>
                          p.map((x, i) => (i === idx ? { ...x, waterTempC: e.target.value === '' ? null : Number(e.target.value) } : x))
                        )
                      }
                    />
                  </td>
                ))}
                <td className="bg-slate-50 text-center text-slate-400">—</td>
              </tr>

              {/* Calculated Outputs */}
              <tr className="bg-slate-50">
                <td className="border-r border-slate-300 px-3 py-1.5 font-medium text-slate-700">
                  Mass of water displaced (SSD volume), g
                </td>
                <td className="border-r border-slate-300 text-center font-mono text-[11px] text-slate-600">A + C − B</td>
                {live.rows.map((r, idx) => (
                  <td key={idx} className="border-r border-slate-300 px-2 py-1.5 text-right font-mono text-slate-700">
                    {r.displacedWater != null ? r.displacedWater.toFixed(2) : '—'}
                  </td>
                ))}
                <td className="bg-slate-100 px-2 py-1.5 text-right font-mono font-semibold text-slate-800">
                  {live.avgDisplaced != null ? live.avgDisplaced.toFixed(2) : '—'}
                </td>
              </tr>
              <tr className="bg-sky-50/40">
                <td className="border-r border-slate-300 px-3 py-1.5 font-semibold text-slate-900">
                  Bulk Specific Gravity (Oven-Dry)
                </td>
                <td className="border-r border-slate-300 text-center font-mono text-[11px] text-slate-600">D / (A + C − B)</td>
                {live.rows.map((r, idx) => (
                  <td key={idx} className="border-r border-slate-300 px-2 py-1.5 text-right font-mono font-semibold text-slate-800">
                    {r.od != null ? r.od.toFixed(3) : '—'}
                  </td>
                ))}
                <td className="bg-sky-100/60 px-2 py-1.5 text-right font-mono font-bold text-slate-900">
                  {live.avgOd != null ? live.avgOd.toFixed(3) : '—'}
                </td>
              </tr>
              <tr className="bg-sky-50/40">
                <td className="border-r border-slate-300 px-3 py-1.5 font-semibold text-slate-900">
                  Bulk Specific Gravity (SSD)
                </td>
                <td className="border-r border-slate-300 text-center font-mono text-[11px] text-slate-600">A / (A + C − B)</td>
                {live.rows.map((r, idx) => (
                  <td key={idx} className="border-r border-slate-300 px-2 py-1.5 text-right font-mono font-semibold text-slate-800">
                    {r.ssd != null ? r.ssd.toFixed(3) : '—'}
                  </td>
                ))}
                <td className="bg-sky-100/60 px-2 py-1.5 text-right font-mono font-bold text-slate-900">
                  {live.avgSsd != null ? live.avgSsd.toFixed(3) : '—'}
                </td>
              </tr>
              <tr className="bg-sky-50/40">
                <td className="border-r border-slate-300 px-3 py-1.5 font-semibold text-slate-900">
                  Apparent Specific Gravity
                </td>
                <td className="border-r border-slate-300 text-center font-mono text-[11px] text-slate-600">D / (D + C − B)</td>
                {live.rows.map((r, idx) => (
                  <td key={idx} className="border-r border-slate-300 px-2 py-1.5 text-right font-mono font-semibold text-slate-800">
                    {r.app != null ? r.app.toFixed(3) : '—'}
                  </td>
                ))}
                <td className="bg-sky-100/60 px-2 py-1.5 text-right font-mono font-bold text-slate-900">
                  {live.avgApp != null ? live.avgApp.toFixed(3) : '—'}
                </td>
              </tr>
              <tr className="bg-amber-100/40 font-bold">
                <td className="border-r border-slate-300 px-3 py-2 text-slate-900">Water Absorption (%)</td>
                <td className="border-r border-slate-300 text-center font-mono text-[11px] text-amber-900">((A − D) / D) × 100</td>
                {live.rows.map((r, idx) => (
                  <td key={idx} className="border-r border-slate-300 px-2 py-2 text-right font-mono text-amber-950">
                    {r.abs != null ? `${r.abs.toFixed(2)}%` : '—'}
                  </td>
                ))}
                <td className="bg-amber-200/50 px-2 py-2 text-right font-mono font-bold text-amber-950">
                  {live.avgAbs != null ? `${live.avgAbs.toFixed(2)}%` : '—'}
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        {/* Elevated KPI Summary */}
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <div className="rounded-lg border border-slate-200 bg-white p-3 shadow-xs">
            <span className="text-[11px] font-medium text-slate-500 uppercase tracking-wider">Avg Bulk SG (OD)</span>
            <p className="mt-1 font-mono text-xl font-bold text-slate-900">
              {live.avgOd != null ? live.avgOd.toFixed(3) : '—'}
            </p>
          </div>
          <div className="rounded-lg border border-slate-200 bg-white p-3 shadow-xs">
            <span className="text-[11px] font-medium text-slate-500 uppercase tracking-wider">Avg Bulk SG (SSD)</span>
            <p className="mt-1 font-mono text-xl font-bold text-brand-700">
              {live.avgSsd != null ? live.avgSsd.toFixed(3) : '—'}
            </p>
          </div>
          <div className="rounded-lg border border-slate-200 bg-white p-3 shadow-xs">
            <span className="text-[11px] font-medium text-slate-500 uppercase tracking-wider">Avg Apparent SG</span>
            <p className="mt-1 font-mono text-xl font-bold text-slate-900">
              {live.avgApp != null ? live.avgApp.toFixed(3) : '—'}
            </p>
          </div>
          <div className="rounded-lg border border-amber-200 bg-amber-50/50 p-3 shadow-xs">
            <span className="text-[11px] font-medium text-amber-800 uppercase tracking-wider">Avg Water Absorption</span>
            <p className="mt-1 font-mono text-xl font-bold text-amber-950">
              {live.avgAbs != null ? `${live.avgAbs.toFixed(2)}%` : '—'}
            </p>
          </div>
        </div>

        {/* Sign-Off Bar */}
        <div className="grid grid-cols-1 gap-3 border-t border-slate-200 pt-3 sm:grid-cols-3 text-xs">
          <div>
            <label className="font-semibold text-slate-600">Prepared by</label>
            <input
              className="mt-1 input h-7 py-1 text-xs w-full bg-white"
              disabled={!canEdit}
              placeholder="Technician / Engineer"
              value={preparedBy}
              onChange={(e) => setPreparedBy(e.target.value)}
            />
          </div>
          <div>
            <label className="font-semibold text-slate-600">Checked by</label>
            <input
              className="mt-1 input h-7 py-1 text-xs w-full bg-white"
              disabled={!canEdit}
              placeholder="Senior Technician / QC"
              value={checkedBy}
              onChange={(e) => setCheckedBy(e.target.value)}
            />
          </div>
          <div>
            <label className="font-semibold text-slate-600">Approved by</label>
            <input
              className="mt-1 input h-7 py-1 text-xs w-full bg-white font-semibold text-brand-900"
              disabled={!canEdit}
              value={approvedBy}
              onChange={(e) => setApprovedBy(e.target.value)}
            />
          </div>
        </div>
      </div>
    </div>
  )
}
