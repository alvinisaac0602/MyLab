import { useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { ChevronDown, ChevronRight, Plus, Trash2 } from 'lucide-react'
import type {
  FdtCalibrationInput,
  FdtMoistureContainerInput,
  FdtPointInput,
  FdtRawInput,
  FdtResult
} from '@shared/field'
import { numOrNull, toStr } from '../../hooks'
import { EmptyState, StatusBadge } from '../../components/ui'

const DEFAULT_CALIBRATION: FdtCalibrationInput = {
  conePours: [
    { trayNo: 'C2', beforeG: 7500, afterG: 6673.8 },
    { trayNo: 'C2', beforeG: 7500, afterG: 6673.8 },
    { trayNo: 'C2', beforeG: 7500, afterG: 6673.8 }
  ],
  sandPours: [
    { cylinderNo: '001', beforeG: 7500.1, afterG: 3057.0 },
    { cylinderNo: '001', beforeG: 7500.7, afterG: 3057.6 },
    { cylinderNo: '001', beforeG: 7500.8, afterG: 3057.7 }
  ],
  canVolumeCm3: 2679.133
}

const makeBlankPoint = (idx: number, defaults: { f: number; d: number; mdd: number | null; omc: number | null }): FdtPointInput => ({
  pointId: `TP${idx + 1}`,
  offsetFromClM: 2,
  testDepthMm: 150,
  trayNumber: 'TRAY 1',
  massOfSandG: 7500,
  massOfResidueG: 3500,
  coneCorrectionMassG: defaults.d,
  sandBulkDensityMgM3: defaults.f,
  wetExcavatedSoilMassG: 4800,
  omcPct: defaults.omc,
  mddMgM3: defaults.mdd,
  containers: [
    { containerNo: 'A', wetPlusContainerG: 260, dryPlusContainerG: 238, containerMassG: 13.5 },
    { containerNo: 'B', wetPlusContainerG: 265, dryPlusContainerG: 242, containerMassG: 13.5 }
  ]
})

export const DEFAULT_FDT_INPUT: FdtRawInput = {
  labRefNo: '',
  materialDescription: '',
  structureLayer: 'Subgrade',
  testPosition: '',
  minCompactionSpecPct: 95,
  remark: '',
  sandBulkDensityMgM3: 1.3501,
  coneCorrectionMassG: 826.2,
  initialSandPlusCylinderMassG: 7500,
  finalSandPlusCylinderMassG: 3585,
  wetExcavatedSoilMassG: 4830,
  moistureMode: 'OVEN_DRY',
  directMoisturePct: null,
  containerMassG: 13.5,
  wetSoilPlusContainerG: 266.5,
  drySoilPlusContainerG: 240.7,
  mddMgM3: 1.8568,
  calibration: DEFAULT_CALIBRATION,
  points: [
    makeBlankPoint(0, { f: 1.3501, d: 826.2, mdd: 1.8568, omc: 14.4 }),
    makeBlankPoint(1, { f: 1.3501, d: 826.2, mdd: 1.8568, omc: 14.4 }),
    makeBlankPoint(2, { f: 1.3501, d: 826.2, mdd: 1.8568, omc: 14.4 })
  ]
}

const STUDENT_T_TABLE: Record<number, number> = {
  3: 1.89,
  4: 1.64,
  5: 1.53,
  6: 1.48,
  7: 1.44,
  8: 1.42,
  9: 1.4,
  10: 1.38
}

function legacyToPoints(init: FdtRawInput): FdtPointInput[] {
  if (init.points && init.points.length > 0) {
    return init.points.map((p) => ({
      ...p,
      containers:
        p.containers.length >= 2
          ? p.containers.slice(0, 2)
          : [
              p.containers[0] ?? { containerNo: 'A', wetPlusContainerG: null, dryPlusContainerG: null, containerMassG: null },
              { containerNo: 'B', wetPlusContainerG: null, dryPlusContainerG: null, containerMassG: null }
            ]
    }))
  }
  return [
    {
      pointId: 'TP1',
      offsetFromClM: null,
      testDepthMm: null,
      trayNumber: 'TRAY 1',
      massOfSandG: init.initialSandPlusCylinderMassG,
      massOfResidueG: init.finalSandPlusCylinderMassG,
      coneCorrectionMassG: init.coneCorrectionMassG,
      sandBulkDensityMgM3: init.sandBulkDensityMgM3,
      wetExcavatedSoilMassG: init.wetExcavatedSoilMassG,
      omcPct: null,
      mddMgM3: init.mddMgM3,
      containers: [
        {
          containerNo: 'Tin 1',
          wetPlusContainerG: init.wetSoilPlusContainerG,
          dryPlusContainerG: init.drySoilPlusContainerG,
          containerMassG: init.containerMassG
        },
        { containerNo: 'Tin 2', wetPlusContainerG: null, dryPlusContainerG: null, containerMassG: null }
      ]
    }
  ]
}

export function FdtTestPanel({
  initialInput,
  result,
  canEdit,
  busy,
  onSave
}: {
  initialInput: FdtRawInput | null
  result: FdtResult | null
  canEdit: boolean
  busy: boolean
  onSave: (input: FdtRawInput) => Promise<void>
}) {
  const gridRef = useRef<HTMLDivElement>(null)
  const init = initialInput ?? DEFAULT_FDT_INPUT

  const [labRefNo, setLabRefNo] = useState(init.labRefNo ?? '')
  const [materialDescription, setMaterialDescription] = useState(init.materialDescription ?? '')
  const [structureLayer, setStructureLayer] = useState(init.structureLayer ?? 'Subgrade')
  const [testPosition, setTestPosition] = useState(init.testPosition ?? '')
  const [globalF, setGlobalF] = useState(init.sandBulkDensityMgM3)
  const [globalD, setGlobalD] = useState(init.coneCorrectionMassG)
  const [globalMdd, setGlobalMdd] = useState<string>(toStr(init.mddMgM3))
  const [globalOmc, setGlobalOmc] = useState<string>(toStr(init.points?.[0]?.omcPct ?? null))
  const [minSpecPct, setMinSpecPct] = useState<string>(toStr(init.minCompactionSpecPct ?? 95))
  const [remark, setRemark] = useState(init.remark ?? '')
  const [points, setPoints] = useState<FdtPointInput[]>(() => legacyToPoints(init))
  const [showCal, setShowCal] = useState(false)
  const [calibration, setCalibration] = useState<FdtCalibrationInput>(init.calibration ?? DEFAULT_CALIBRATION)

  const calLive = useMemo(() => {
    const coneVals = calibration.conePours.map((p) => p.beforeG - p.afterG).filter((v) => v > 0)
    const avgCone = coneVals.length > 0 ? coneVals.reduce((a, b) => a + b, 0) / coneVals.length : null
    const sandRows = calibration.sandPours.map((p) => {
      const total = p.beforeG - p.afterG
      const inCan = avgCone != null ? total - avgCone : null
      const rho = inCan != null && inCan > 0 && calibration.canVolumeCm3 > 0 ? inCan / calibration.canVolumeCm3 : null
      return { total, inCan, rho }
    })
    const validRhos = sandRows.map((r) => r.rho).filter((v): v is number => v != null)
    const avgSand = validRhos.length > 0 ? validRhos.reduce((a, b) => a + b, 0) / validRhos.length : null
    return { coneVals, avgCone, sandRows, avgSand }
  }, [calibration])

  const live = useMemo(() => {
    const ptEvals = points.map((pt) => {
      const cMass = pt.massOfSandG - pt.massOfResidueG
      const eMass = cMass - pt.coneCorrectionMassG
      const holeVol = eMass > 0 && pt.sandBulkDensityMgM3 > 0 ? eMass / pt.sandBulkDensityMgM3 : null
      const wetDensity = holeVol && holeVol > 0 ? pt.wetExcavatedSoilMassG / holeVol : null
      const tins = pt.containers.map((cn) => {
        if (cn.wetPlusContainerG == null || cn.dryPlusContainerG == null || cn.containerMassG == null) {
          return { d: null, e: null, f: null }
        }
        const d = cn.wetPlusContainerG - cn.dryPlusContainerG
        const e = cn.dryPlusContainerG - cn.containerMassG
        const f = e > 0 && d >= 0 ? (d / e) * 100 : null
        return { d, e, f }
      })
      const validMcs = tins.map((t) => t.f).filter((v): v is number => v != null)
      const avgMc = validMcs.length > 0 ? validMcs.reduce((a, b) => a + b, 0) / validMcs.length : null
      const dd = wetDensity != null && avgMc != null ? (100 * wetDensity) / (100 + avgMc) : null
      const rc = dd != null && pt.mddMgM3 != null && pt.mddMgM3 > 0 ? (dd / pt.mddMgM3) * 100 : null
      return { cMass, eMass, holeVol, wetDensity, tins, avgMc, dd, rc }
    })

    const rcs = ptEvals.map((p) => p.rc).filter((v): v is number => v != null)
    const n = rcs.length
    const mean = n > 0 ? rcs.reduce((a, b) => a + b, 0) / n : null
    const stdDev =
      n >= 2 && mean != null ? Math.sqrt(rcs.reduce((acc, x) => acc + (x - mean) ** 2, 0) / (n - 1)) : null
    const studentT = n >= 3 ? (STUDENT_T_TABLE[n] ?? 1.38) : null
    const kFactor = studentT != null && n > 0 ? studentT / Math.sqrt(n) : 0
    const minSpec = numOrNull(minSpecPct)
    const passingCriteria = minSpec != null ? minSpec + kFactor * (stdDev ?? 0) : null
    const status: 'PASSED' | 'FAILED' | null =
      mean != null && passingCriteria != null ? (mean >= passingCriteria ? 'PASSED' : 'FAILED') : null

    return { ptEvals, n, mean, stdDev, studentT, kFactor, minSpec, passingCriteria, status }
  }, [points, minSpecPct])

  const updatePoint = (idx: number, patch: Partial<FdtPointInput>) =>
    setPoints((prev) => prev.map((p, i) => (i === idx ? { ...p, ...patch } : p)))

  const updateContainer = (ptIdx: number, cIdx: number, patch: Partial<FdtMoistureContainerInput>) =>
    setPoints((prev) =>
      prev.map((p, i) =>
        i === ptIdx ? { ...p, containers: p.containers.map((c, j) => (j === cIdx ? { ...c, ...patch } : c)) } : p
      )
    )

  const handleCellKey = (e: KeyboardEvent<HTMLInputElement>, col: number, row: number) => {
    if (e.key !== 'Enter' && e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return
    e.preventDefault()
    const nextRow = e.key === 'ArrowUp' ? row - 1 : row + 1
    const el = gridRef.current?.querySelector<HTMLInputElement>(
      `input[data-sheet="fdt"][data-col="${col}"][data-row="${nextRow}"]`
    )
    if (el) {
      el.focus()
      el.select()
    }
  }

  const handleSave = () => {
    const p0 = points[0]
    const c0 = p0?.containers[0]
    void onSave({
      labRefNo,
      materialDescription,
      structureLayer,
      testPosition,
      minCompactionSpecPct: numOrNull(minSpecPct),
      remark,
      sandBulkDensityMgM3: globalF,
      coneCorrectionMassG: globalD,
      initialSandPlusCylinderMassG: p0?.massOfSandG ?? 7500,
      finalSandPlusCylinderMassG: p0?.massOfResidueG ?? 3500,
      wetExcavatedSoilMassG: p0?.wetExcavatedSoilMassG ?? 4800,
      moistureMode: 'OVEN_DRY',
      directMoisturePct: null,
      containerMassG: c0?.containerMassG ?? null,
      wetSoilPlusContainerG: c0?.wetPlusContainerG ?? null,
      drySoilPlusContainerG: c0?.dryPlusContainerG ?? null,
      mddMgM3: numOrNull(globalMdd) ?? p0?.mddMgM3 ?? null,
      points,
      calibration
    })
  }

  const txtCls =
    'w-full h-7 bg-transparent px-2 text-center font-mono text-xs text-slate-900 outline-none focus:bg-white focus:ring-2 focus:ring-inset focus:ring-brand-600'
  const numCls =
    'w-full h-7 bg-transparent px-1.5 text-center font-mono text-xs text-slate-900 outline-none focus:bg-white focus:ring-2 focus:ring-inset focus:ring-brand-600'

  return (
    <div ref={gridRef} className="space-y-4">
      <div className="card space-y-4 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="flex items-center gap-2">
              <h3 className="text-sm font-bold tracking-wide text-slate-900">
                DENSITY OF SOIL IN PLACE BY THE SAND-CONE METHOD — BS 1377:9 (HLE/FTF/3-A)
              </h3>
              <StatusBadge tone={result ? 'green' : 'blue'}>{result ? 'Calculated result stored' : 'Live worksheet'}</StatusBadge>
            </div>
            <p className="text-xs text-slate-500">
              Multi-point Excel worksheet with dual moisture tins, Student&apos;s-t statistical acceptance, and optional sand/cone calibration.
            </p>
          </div>
          {canEdit && (
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                className="btn-secondary btn-sm"
                onClick={() =>
                  setPoints((p) => [
                    ...p,
                    makeBlankPoint(p.length, { f: globalF, d: globalD, mdd: numOrNull(globalMdd), omc: numOrNull(globalOmc) })
                  ])
                }
              >
                <Plus className="h-3.5 w-3.5" /> Add test point
              </button>
              <button type="button" className="btn-primary btn-sm" disabled={busy} onClick={handleSave}>
                Save raw measurements
              </button>
            </div>
          )}
        </div>

        {/* Metadata block matching HLE/FTF/3-A */}
        <table className="w-full border-collapse border border-slate-400 text-xs">
          <tbody>
            <tr>
              <td className="w-40 border border-slate-300 bg-slate-100 px-2 py-1 font-semibold">Lab. Ref. No</td>
              <td className={`border border-slate-300 p-0 ${canEdit ? 'bg-sky-50/40' : 'bg-white'}`}>
                <input className="h-7 w-full bg-transparent px-2 text-xs outline-none" disabled={!canEdit} value={labRefNo} onChange={(e) => setLabRefNo(e.target.value)} />
              </td>
              <td className="w-44 border border-slate-300 bg-slate-100 px-2 py-1 font-semibold">Material description (source)</td>
              <td className={`border border-slate-300 p-0 ${canEdit ? 'bg-sky-50/40' : 'bg-white'}`}>
                <input className="h-7 w-full bg-transparent px-2 text-xs outline-none" disabled={!canEdit} value={materialDescription} onChange={(e) => setMaterialDescription(e.target.value)} />
              </td>
              <td className="w-36 border border-slate-300 bg-slate-100 px-2 py-1 font-semibold">Structure (Layer)</td>
              <td className={`border border-slate-300 p-0 ${canEdit ? 'bg-sky-50/40' : 'bg-white'}`}>
                <input className="h-7 w-full bg-transparent px-2 text-xs outline-none" disabled={!canEdit} value={structureLayer} onChange={(e) => setStructureLayer(e.target.value)} />
              </td>
            </tr>
            <tr>
              <td className="border border-slate-300 bg-slate-100 px-2 py-1 font-semibold">Test Position</td>
              <td colSpan={3} className={`border border-slate-300 p-0 ${canEdit ? 'bg-sky-50/40' : 'bg-white'}`}>
                <input className="h-7 w-full bg-transparent px-2 text-xs outline-none" disabled={!canEdit} placeholder="e.g. MAIN ENTRANCE ROUTE" value={testPosition} onChange={(e) => setTestPosition(e.target.value)} />
              </td>
              <td className="border border-slate-300 bg-slate-100 px-2 py-1 font-semibold">Min % Specified</td>
              <td className={`border border-slate-300 p-0 ${canEdit ? 'bg-sky-50/40' : 'bg-white'}`}>
                <input className={numCls} type="number" step="any" disabled={!canEdit} value={minSpecPct} onChange={(e) => setMinSpecPct(e.target.value)} />
              </td>
            </tr>
            <tr>
              <td className="border border-slate-300 bg-slate-100 px-2 py-1 font-semibold">Density of Sand F (Mg/m³)</td>
              <td className={`border border-slate-300 p-0 ${canEdit ? 'bg-sky-50/40' : 'bg-white'}`}>
                <input
                  className={numCls}
                  type="number"
                  step="any"
                  disabled={!canEdit}
                  value={globalF}
                  onChange={(e) => {
                    const v = Number(e.target.value)
                    setGlobalF(v)
                    setPoints((p) => p.map((pt) => ({ ...pt, sandBulkDensityMgM3: v })))
                  }}
                />
              </td>
              <td className="border border-slate-300 bg-slate-100 px-2 py-1 font-semibold">Sand in Cone + Ring D (g)</td>
              <td className={`border border-slate-300 p-0 ${canEdit ? 'bg-sky-50/40' : 'bg-white'}`}>
                <input
                  className={numCls}
                  type="number"
                  step="any"
                  disabled={!canEdit}
                  value={globalD}
                  onChange={(e) => {
                    const v = Number(e.target.value)
                    setGlobalD(v)
                    setPoints((p) => p.map((pt) => ({ ...pt, coneCorrectionMassG: v })))
                  }}
                />
              </td>
              <td className="border border-slate-300 bg-slate-100 px-2 py-1 font-semibold">MDD (Mg/m³) / OMC (%)</td>
              <td className={`border border-slate-300 p-0 ${canEdit ? 'bg-sky-50/40' : 'bg-white'}`}>
                <div className="flex">
                  <input
                    className={`${numCls} border-r border-slate-300`}
                    type="number"
                    step="any"
                    placeholder="MDD"
                    disabled={!canEdit}
                    value={globalMdd}
                    onChange={(e) => {
                      setGlobalMdd(e.target.value)
                      const n = numOrNull(e.target.value)
                      setPoints((p) => p.map((pt) => ({ ...pt, mddMgM3: n })))
                    }}
                  />
                  <input
                    className={numCls}
                    type="number"
                    step="any"
                    placeholder="OMC"
                    disabled={!canEdit}
                    value={globalOmc}
                    onChange={(e) => {
                      setGlobalOmc(e.target.value)
                      const n = numOrNull(e.target.value)
                      setPoints((p) => p.map((pt) => ({ ...pt, omcPct: n })))
                    }}
                  />
                </div>
              </td>
            </tr>
          </tbody>
        </table>

        {/* Collapsible Calibration Section (HLE/FTF/3-B & 3-C) */}
        <div className="rounded border border-slate-300 bg-slate-50/60">
          <button
            type="button"
            className="flex w-full items-center justify-between px-3 py-2 text-left text-xs font-semibold text-slate-700 hover:bg-slate-100"
            onClick={() => setShowCal((v) => !v)}
          >
            <span className="flex items-center gap-1.5">
              {showCal ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
              Sand &amp; Cone Calibration Helper (HLE/FTF/3-B &amp; HLE/FTF/3-C) — D: {calLive.avgCone?.toFixed(1) ?? '—'} g · F:{' '}
              {calLive.avgSand?.toFixed(4) ?? '—'} g/cm³
            </span>
            {canEdit && (
              <span
                className="rounded bg-brand-600 px-2 py-0.5 text-[11px] text-white hover:bg-brand-700"
                onClick={(e) => {
                  e.stopPropagation()
                  const nextD = calLive.avgCone != null ? Number(calLive.avgCone.toFixed(1)) : globalD
                  const nextF = calLive.avgSand != null ? Number(calLive.avgSand.toFixed(4)) : globalF
                  setGlobalD(nextD)
                  setGlobalF(nextF)
                  setPoints((p) => p.map((pt) => ({ ...pt, coneCorrectionMassG: nextD, sandBulkDensityMgM3: nextF })))
                }}
              >
                Apply D &amp; F to sheet
              </span>
            )}
          </button>
          {showCal && (
            <div className="grid gap-3 border-t border-slate-300 p-3 lg:grid-cols-2">
              <div className="space-y-1">
                <div className="text-[11px] font-bold uppercase text-slate-600">Calibration of Cone + Plate (HLE/FTF/3-C)</div>
                <table className="w-full border-collapse border border-slate-300 bg-white text-xs">
                  <thead>
                    <tr className="bg-slate-100">
                      <th className="border border-slate-300 px-2 py-1 text-left">Run</th>
                      <th className="border border-slate-300 px-2 py-1">Before (g)</th>
                      <th className="border border-slate-300 px-2 py-1">After (g)</th>
                      <th className="border border-slate-300 px-2 py-1">Cone+Plate (g)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {calibration.conePours.map((p, idx) => (
                      <tr key={idx}>
                        <td className="border border-slate-300 px-2 py-1 font-mono">Pour {idx + 1}</td>
                        <td className="border border-slate-300 p-0">
                          <input
                            className={numCls}
                            type="number"
                            step="any"
                            disabled={!canEdit}
                            value={p.beforeG}
                            onChange={(e) =>
                              setCalibration((c) => ({
                                ...c,
                                conePours: c.conePours.map((x, i) => (i === idx ? { ...x, beforeG: Number(e.target.value) } : x))
                              }))
                            }
                          />
                        </td>
                        <td className="border border-slate-300 p-0">
                          <input
                            className={numCls}
                            type="number"
                            step="any"
                            disabled={!canEdit}
                            value={p.afterG}
                            onChange={(e) =>
                              setCalibration((c) => ({
                                ...c,
                                conePours: c.conePours.map((x, i) => (i === idx ? { ...x, afterG: Number(e.target.value) } : x))
                              }))
                            }
                          />
                        </td>
                        <td className="border border-slate-300 px-2 py-1 text-center font-mono">
                          {(p.beforeG - p.afterG).toFixed(1)}
                        </td>
                      </tr>
                    ))}
                    <tr className="bg-amber-50 font-semibold">
                      <td colSpan={3} className="border border-slate-300 px-2 py-1">Average Sand in Cone + Plate (D)</td>
                      <td className="border border-slate-300 px-2 py-1 text-center font-mono">{calLive.avgCone?.toFixed(2) ?? '—'}</td>
                    </tr>
                  </tbody>
                </table>
              </div>

              <div className="space-y-1">
                <div className="flex items-center justify-between text-[11px] font-bold uppercase text-slate-600">
                  <span>Density of Sand (HLE/FTF/3-B)</span>
                  <span className="flex items-center gap-1 font-normal normal-case">
                    Can vol (cm³):
                    <input
                      className="input h-6 w-24 px-1.5 text-xs font-mono"
                      type="number"
                      step="any"
                      disabled={!canEdit}
                      value={calibration.canVolumeCm3}
                      onChange={(e) => setCalibration((c) => ({ ...c, canVolumeCm3: Number(e.target.value) }))}
                    />
                  </span>
                </div>
                <table className="w-full border-collapse border border-slate-300 bg-white text-xs">
                  <thead>
                    <tr className="bg-slate-100">
                      <th className="border border-slate-300 px-2 py-1 text-left">Run</th>
                      <th className="border border-slate-300 px-2 py-1">Before (g)</th>
                      <th className="border border-slate-300 px-2 py-1">After (g)</th>
                      <th className="border border-slate-300 px-2 py-1">Density (g/cm³)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {calibration.sandPours.map((p, idx) => (
                      <tr key={idx}>
                        <td className="border border-slate-300 px-2 py-1 font-mono">Run {idx + 1}</td>
                        <td className="border border-slate-300 p-0">
                          <input
                            className={numCls}
                            type="number"
                            step="any"
                            disabled={!canEdit}
                            value={p.beforeG}
                            onChange={(e) =>
                              setCalibration((c) => ({
                                ...c,
                                sandPours: c.sandPours.map((x, i) => (i === idx ? { ...x, beforeG: Number(e.target.value) } : x))
                              }))
                            }
                          />
                        </td>
                        <td className="border border-slate-300 p-0">
                          <input
                            className={numCls}
                            type="number"
                            step="any"
                            disabled={!canEdit}
                            value={p.afterG}
                            onChange={(e) =>
                              setCalibration((c) => ({
                                ...c,
                                sandPours: c.sandPours.map((x, i) => (i === idx ? { ...x, afterG: Number(e.target.value) } : x))
                              }))
                            }
                          />
                        </td>
                        <td className="border border-slate-300 px-2 py-1 text-center font-mono">
                          {calLive.sandRows[idx]?.rho?.toFixed(4) ?? '—'}
                        </td>
                      </tr>
                    ))}
                    <tr className="bg-amber-50 font-semibold">
                      <td colSpan={3} className="border border-slate-300 px-2 py-1">Average Density of Sand (F)</td>
                      <td className="border border-slate-300 px-2 py-1 text-center font-mono">{calLive.avgSand?.toFixed(4) ?? '—'}</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>

        {/* Main HLE/FTF/3-A Transposed Multi-Point Sheet */}
        <div className="overflow-x-auto">
          <table className="w-full min-w-[820px] border-collapse border border-slate-400 text-xs">
            <thead>
              <tr className="bg-slate-100 font-bold text-slate-800">
                <th className="w-60 border border-slate-400 px-2.5 py-1.5 text-left">Parameter</th>
                <th className="w-16 border border-slate-400 px-1.5 py-1.5 text-center">Sym</th>
                {points.map((pt, idx) => (
                  <th key={idx} colSpan={2} className="min-w-[170px] border border-slate-400 p-0">
                    <div className="flex items-center">
                      <input
                        className={`${txtCls} font-bold`}
                        disabled={!canEdit}
                        value={pt.pointId}
                        onChange={(e) => updatePoint(idx, { pointId: e.target.value })}
                      />
                      {canEdit && points.length > 1 && (
                        <button
                          type="button"
                          className="px-1.5 text-slate-400 hover:text-red-600"
                          onClick={() => setPoints((p) => p.filter((_, i) => i !== idx))}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              <tr>
                <td className="border border-slate-300 bg-slate-50 px-2.5 py-1 font-medium">Offset from CL, (m)</td>
                <td className="border border-slate-300 text-center font-mono text-slate-400">—</td>
                {points.map((pt, idx) => (
                  <td key={idx} colSpan={2} className={`border border-slate-300 p-0 ${canEdit ? 'bg-sky-50/40' : 'bg-white'}`}>
                    <input
                      data-sheet="fdt"
                      data-col={idx * 2}
                      data-row={0}
                      className={numCls}
                      type="number"
                      step="any"
                      disabled={!canEdit}
                      value={toStr(pt.offsetFromClM)}
                      onKeyDown={(e) => handleCellKey(e, idx * 2, 0)}
                      onChange={(e) => updatePoint(idx, { offsetFromClM: numOrNull(e.target.value) })}
                    />
                  </td>
                ))}
              </tr>
              <tr>
                <td className="border border-slate-300 bg-slate-50 px-2.5 py-1 font-medium">Test Depth, (mm)</td>
                <td className="border border-slate-300 text-center font-mono text-slate-400">—</td>
                {points.map((pt, idx) => (
                  <td key={idx} colSpan={2} className={`border border-slate-300 p-0 ${canEdit ? 'bg-sky-50/40' : 'bg-white'}`}>
                    <input
                      data-sheet="fdt"
                      data-col={idx * 2}
                      data-row={1}
                      className={numCls}
                      type="number"
                      step="any"
                      disabled={!canEdit}
                      value={toStr(pt.testDepthMm)}
                      onKeyDown={(e) => handleCellKey(e, idx * 2, 1)}
                      onChange={(e) => updatePoint(idx, { testDepthMm: numOrNull(e.target.value) })}
                    />
                  </td>
                ))}
              </tr>

              <tr className="bg-slate-200/70 text-[11px] font-bold uppercase text-slate-700">
                <td colSpan={2 + points.length * 2} className="border border-slate-300 px-2.5 py-1">
                  Density Determination
                </td>
              </tr>
              <tr>
                <td className="border border-slate-300 bg-slate-50 px-2.5 py-1 font-medium">Tray Number</td>
                <td className="border border-slate-300 text-center font-mono text-slate-400">—</td>
                {points.map((pt, idx) => (
                  <td key={idx} colSpan={2} className={`border border-slate-300 p-0 ${canEdit ? 'bg-sky-50/40' : 'bg-white'}`}>
                    <input
                      className={txtCls}
                      disabled={!canEdit}
                      value={pt.trayNumber ?? ''}
                      onChange={(e) => updatePoint(idx, { trayNumber: e.target.value })}
                    />
                  </td>
                ))}
              </tr>
              <tr>
                <td className="border border-slate-300 bg-slate-50 px-2.5 py-1 font-medium">Mass of Sand, (g)</td>
                <td className="border border-slate-300 text-center font-mono font-semibold">A</td>
                {points.map((pt, idx) => (
                  <td key={idx} colSpan={2} className={`border border-slate-300 p-0 ${canEdit ? 'bg-sky-50/40' : 'bg-white'}`}>
                    <input
                      data-sheet="fdt"
                      data-col={idx * 2}
                      data-row={2}
                      className={numCls}
                      type="number"
                      step="any"
                      disabled={!canEdit}
                      value={pt.massOfSandG}
                      onKeyDown={(e) => handleCellKey(e, idx * 2, 2)}
                      onChange={(e) => updatePoint(idx, { massOfSandG: Number(e.target.value) })}
                    />
                  </td>
                ))}
              </tr>
              <tr>
                <td className="border border-slate-300 bg-slate-50 px-2.5 py-1 font-medium">Mass of Residue, (g)</td>
                <td className="border border-slate-300 text-center font-mono font-semibold">B</td>
                {points.map((pt, idx) => (
                  <td key={idx} colSpan={2} className={`border border-slate-300 p-0 ${canEdit ? 'bg-sky-50/40' : 'bg-white'}`}>
                    <input
                      data-sheet="fdt"
                      data-col={idx * 2}
                      data-row={3}
                      className={numCls}
                      type="number"
                      step="any"
                      disabled={!canEdit}
                      value={pt.massOfResidueG}
                      onKeyDown={(e) => handleCellKey(e, idx * 2, 3)}
                      onChange={(e) => updatePoint(idx, { massOfResidueG: Number(e.target.value) })}
                    />
                  </td>
                ))}
              </tr>
              <tr className="bg-amber-50/40">
                <td className="border border-slate-300 px-2.5 py-1 font-medium">Sand in Cone + Ring &amp; in Hole, (g)</td>
                <td className="border border-slate-300 text-center font-mono text-[11px]">C=A−B</td>
                {live.ptEvals.map((ev, idx) => (
                  <td key={idx} colSpan={2} className="border border-slate-300 px-2 py-1 text-center font-mono">
                    {ev.cMass.toFixed(1)}
                  </td>
                ))}
              </tr>
              <tr>
                <td className="border border-slate-300 bg-slate-50 px-2.5 py-1 font-medium">Sand in Cone + Ring, (g)</td>
                <td className="border border-slate-300 text-center font-mono font-semibold">D</td>
                {points.map((pt, idx) => (
                  <td key={idx} colSpan={2} className={`border border-slate-300 p-0 ${canEdit ? 'bg-sky-50/40' : 'bg-white'}`}>
                    <input
                      data-sheet="fdt"
                      data-col={idx * 2}
                      data-row={4}
                      className={numCls}
                      type="number"
                      step="any"
                      disabled={!canEdit}
                      value={pt.coneCorrectionMassG}
                      onKeyDown={(e) => handleCellKey(e, idx * 2, 4)}
                      onChange={(e) => updatePoint(idx, { coneCorrectionMassG: Number(e.target.value) })}
                    />
                  </td>
                ))}
              </tr>
              <tr className="bg-amber-50/40">
                <td className="border border-slate-300 px-2.5 py-1 font-medium">Mass of Sand in Hole, (g)</td>
                <td className="border border-slate-300 text-center font-mono text-[11px]">E=C−D</td>
                {live.ptEvals.map((ev, idx) => (
                  <td key={idx} colSpan={2} className="border border-slate-300 px-2 py-1 text-center font-mono">
                    {ev.eMass > 0 ? ev.eMass.toFixed(1) : '—'}
                  </td>
                ))}
              </tr>
              <tr>
                <td className="border border-slate-300 bg-slate-50 px-2.5 py-1 font-medium">Density of Sand, (Mg/m³)</td>
                <td className="border border-slate-300 text-center font-mono font-semibold">F</td>
                {points.map((pt, idx) => (
                  <td key={idx} colSpan={2} className={`border border-slate-300 p-0 ${canEdit ? 'bg-sky-50/40' : 'bg-white'}`}>
                    <input
                      data-sheet="fdt"
                      data-col={idx * 2}
                      data-row={5}
                      className={numCls}
                      type="number"
                      step="any"
                      disabled={!canEdit}
                      value={pt.sandBulkDensityMgM3}
                      onKeyDown={(e) => handleCellKey(e, idx * 2, 5)}
                      onChange={(e) => updatePoint(idx, { sandBulkDensityMgM3: Number(e.target.value) })}
                    />
                  </td>
                ))}
              </tr>
              <tr className="bg-amber-50/40">
                <td className="border border-slate-300 px-2.5 py-1 font-medium">Hole Volume, (cm³)</td>
                <td className="border border-slate-300 text-center font-mono font-semibold">G</td>
                {live.ptEvals.map((ev, idx) => (
                  <td key={idx} colSpan={2} className="border border-slate-300 px-2 py-1 text-center font-mono">
                    {ev.holeVol != null ? ev.holeVol.toFixed(2) : '—'}
                  </td>
                ))}
              </tr>
              <tr>
                <td className="border border-slate-300 bg-slate-50 px-2.5 py-1 font-medium">Mass of Wet Soil, (g)</td>
                <td className="border border-slate-300 text-center font-mono font-semibold">M</td>
                {points.map((pt, idx) => (
                  <td key={idx} colSpan={2} className={`border border-slate-300 p-0 ${canEdit ? 'bg-sky-50/40' : 'bg-white'}`}>
                    <input
                      data-sheet="fdt"
                      data-col={idx * 2}
                      data-row={6}
                      className={numCls}
                      type="number"
                      step="any"
                      disabled={!canEdit}
                      value={pt.wetExcavatedSoilMassG}
                      onKeyDown={(e) => handleCellKey(e, idx * 2, 6)}
                      onChange={(e) => updatePoint(idx, { wetExcavatedSoilMassG: Number(e.target.value) })}
                    />
                  </td>
                ))}
              </tr>
              <tr className="bg-amber-50/60 font-semibold">
                <td className="border border-slate-300 px-2.5 py-1">Wet Density of Soil, (Mg/m³)</td>
                <td className="border border-slate-300 text-center font-mono">W</td>
                {live.ptEvals.map((ev, idx) => (
                  <td key={idx} colSpan={2} className="border border-slate-300 px-2 py-1 text-center font-mono">
                    {ev.wetDensity != null ? ev.wetDensity.toFixed(3) : '—'}
                  </td>
                ))}
              </tr>

              <tr className="bg-slate-200/70 text-[11px] font-bold uppercase text-slate-700">
                <td colSpan={2 + points.length * 2} className="border border-slate-300 px-2.5 py-1">
                  Moisture Content Determination (Dual Containers per Point)
                </td>
              </tr>
              <tr>
                <td className="border border-slate-300 bg-slate-50 px-2.5 py-1 font-medium">Container no</td>
                <td className="border border-slate-300 text-center font-mono text-slate-400">—</td>
                {points.flatMap((pt, ptIdx) =>
                  pt.containers.map((c, cIdx) => (
                    <td key={`${ptIdx}-${cIdx}`} className={`border border-slate-300 p-0 ${canEdit ? 'bg-sky-50/40' : 'bg-white'}`}>
                      <input
                        className={txtCls}
                        disabled={!canEdit}
                        value={c.containerNo}
                        onChange={(e) => updateContainer(ptIdx, cIdx, { containerNo: e.target.value })}
                      />
                    </td>
                  ))
                )}
              </tr>
              <tr>
                <td className="border border-slate-300 bg-slate-50 px-2.5 py-1 font-medium">Weight container + wet sample, (g)</td>
                <td className="border border-slate-300 text-center font-mono font-semibold">a</td>
                {points.flatMap((pt, ptIdx) =>
                  pt.containers.map((c, cIdx) => (
                    <td key={`${ptIdx}-${cIdx}`} className={`border border-slate-300 p-0 ${canEdit ? 'bg-sky-50/40' : 'bg-white'}`}>
                      <input
                        data-sheet="fdt"
                        data-col={ptIdx * 2 + cIdx}
                        data-row={7}
                        className={numCls}
                        type="number"
                        step="any"
                        disabled={!canEdit}
                        value={toStr(c.wetPlusContainerG)}
                        onKeyDown={(e) => handleCellKey(e, ptIdx * 2 + cIdx, 7)}
                        onChange={(e) => updateContainer(ptIdx, cIdx, { wetPlusContainerG: numOrNull(e.target.value) })}
                      />
                    </td>
                  ))
                )}
              </tr>
              <tr>
                <td className="border border-slate-300 bg-slate-50 px-2.5 py-1 font-medium">Weight container + dry sample, (g)</td>
                <td className="border border-slate-300 text-center font-mono font-semibold">b</td>
                {points.flatMap((pt, ptIdx) =>
                  pt.containers.map((c, cIdx) => (
                    <td key={`${ptIdx}-${cIdx}`} className={`border border-slate-300 p-0 ${canEdit ? 'bg-sky-50/40' : 'bg-white'}`}>
                      <input
                        data-sheet="fdt"
                        data-col={ptIdx * 2 + cIdx}
                        data-row={8}
                        className={numCls}
                        type="number"
                        step="any"
                        disabled={!canEdit}
                        value={toStr(c.dryPlusContainerG)}
                        onKeyDown={(e) => handleCellKey(e, ptIdx * 2 + cIdx, 8)}
                        onChange={(e) => updateContainer(ptIdx, cIdx, { dryPlusContainerG: numOrNull(e.target.value) })}
                      />
                    </td>
                  ))
                )}
              </tr>
              <tr>
                <td className="border border-slate-300 bg-slate-50 px-2.5 py-1 font-medium">Weight of Container, (g)</td>
                <td className="border border-slate-300 text-center font-mono font-semibold">c</td>
                {points.flatMap((pt, ptIdx) =>
                  pt.containers.map((c, cIdx) => (
                    <td key={`${ptIdx}-${cIdx}`} className={`border border-slate-300 p-0 ${canEdit ? 'bg-sky-50/40' : 'bg-white'}`}>
                      <input
                        data-sheet="fdt"
                        data-col={ptIdx * 2 + cIdx}
                        data-row={9}
                        className={numCls}
                        type="number"
                        step="any"
                        disabled={!canEdit}
                        value={toStr(c.containerMassG)}
                        onKeyDown={(e) => handleCellKey(e, ptIdx * 2 + cIdx, 9)}
                        onChange={(e) => updateContainer(ptIdx, cIdx, { containerMassG: numOrNull(e.target.value) })}
                      />
                    </td>
                  ))
                )}
              </tr>
              <tr className="bg-amber-50/30">
                <td className="border border-slate-300 px-2.5 py-1 font-medium">Weight of Water, (g)</td>
                <td className="border border-slate-300 text-center font-mono text-[11px]">d=a−b</td>
                {live.ptEvals.flatMap((ev, ptIdx) =>
                  ev.tins.map((tin, cIdx) => (
                    <td key={`${ptIdx}-${cIdx}`} className="border border-slate-300 px-1.5 py-1 text-center font-mono">
                      {tin.d != null ? tin.d.toFixed(1) : '—'}
                    </td>
                  ))
                )}
              </tr>
              <tr className="bg-amber-50/30">
                <td className="border border-slate-300 px-2.5 py-1 font-medium">Weight of dry sample, (g)</td>
                <td className="border border-slate-300 text-center font-mono text-[11px]">e=b−c</td>
                {live.ptEvals.flatMap((ev, ptIdx) =>
                  ev.tins.map((tin, cIdx) => (
                    <td key={`${ptIdx}-${cIdx}`} className="border border-slate-300 px-1.5 py-1 text-center font-mono">
                      {tin.e != null ? tin.e.toFixed(1) : '—'}
                    </td>
                  ))
                )}
              </tr>
              <tr className="bg-amber-50/50">
                <td className="border border-slate-300 px-2.5 py-1 font-medium">Moisture content, (%)</td>
                <td className="border border-slate-300 text-center font-mono text-[11px]">f=d/e×100</td>
                {live.ptEvals.flatMap((ev, ptIdx) =>
                  ev.tins.map((tin, cIdx) => (
                    <td key={`${ptIdx}-${cIdx}`} className="border border-slate-300 px-1.5 py-1 text-center font-mono">
                      {tin.f != null ? tin.f.toFixed(2) : '—'}
                    </td>
                  ))
                )}
              </tr>
              <tr className="bg-amber-50/70 font-semibold">
                <td className="border border-slate-300 px-2.5 py-1">Average Moisture Content, (%)</td>
                <td className="border border-slate-300 text-center font-mono">g</td>
                {live.ptEvals.map((ev, idx) => (
                  <td key={idx} colSpan={2} className="border border-slate-300 px-2 py-1 text-center font-mono">
                    {ev.avgMc != null ? ev.avgMc.toFixed(2) : '—'}
                  </td>
                ))}
              </tr>
              <tr>
                <td className="border border-slate-300 bg-slate-50 px-2.5 py-1 font-medium">OMC, (%)</td>
                <td className="border border-slate-300 text-center font-mono text-slate-400">—</td>
                {points.map((pt, idx) => (
                  <td key={idx} colSpan={2} className={`border border-slate-300 p-0 ${canEdit ? 'bg-sky-50/40' : 'bg-white'}`}>
                    <input
                      className={numCls}
                      type="number"
                      step="any"
                      disabled={!canEdit}
                      value={toStr(pt.omcPct)}
                      onChange={(e) => updatePoint(idx, { omcPct: numOrNull(e.target.value) })}
                    />
                  </td>
                ))}
              </tr>

              <tr className="bg-slate-200/70 text-[11px] font-bold uppercase text-slate-700">
                <td colSpan={2 + points.length * 2} className="border border-slate-300 px-2.5 py-1">
                  Relative Compaction
                </td>
              </tr>
              <tr className="bg-amber-50/60 font-semibold">
                <td className="border border-slate-300 px-2.5 py-1">Dry Density, (Mg/m³)</td>
                <td className="border border-slate-300 text-center font-mono text-[10px]">100W/(100+g)</td>
                {live.ptEvals.map((ev, idx) => (
                  <td key={idx} colSpan={2} className="border border-slate-300 px-2 py-1 text-center font-mono">
                    {ev.dd != null ? ev.dd.toFixed(3) : '—'}
                  </td>
                ))}
              </tr>
              <tr>
                <td className="border border-slate-300 bg-slate-50 px-2.5 py-1 font-medium">Max Dry Density, (Mg/m³)</td>
                <td className="border border-slate-300 text-center font-mono text-[11px]">MDD</td>
                {points.map((pt, idx) => (
                  <td key={idx} colSpan={2} className={`border border-slate-300 p-0 ${canEdit ? 'bg-sky-50/40' : 'bg-white'}`}>
                    <input
                      className={numCls}
                      type="number"
                      step="any"
                      disabled={!canEdit}
                      value={toStr(pt.mddMgM3)}
                      onChange={(e) => updatePoint(idx, { mddMgM3: numOrNull(e.target.value) })}
                    />
                  </td>
                ))}
              </tr>
              <tr className="bg-slate-100 font-bold">
                <td className="border border-slate-400 px-2.5 py-1.5">Relative Compaction, (%)</td>
                <td className="border border-slate-400 text-center font-mono text-[10px]">DD/MDD×100</td>
                {live.ptEvals.map((ev, idx) => (
                  <td key={idx} colSpan={2} className="border border-slate-400 bg-brand-50 px-2 py-1.5 text-center font-mono text-brand-700">
                    {ev.rc != null ? `${ev.rc.toFixed(2)}%` : '—'}
                  </td>
                ))}
              </tr>
            </tbody>
          </table>
        </div>

        {/* Statistical Acceptance Criteria Strip */}
        <table className="w-full border-collapse border border-slate-400 text-xs">
          <thead>
            <tr className="bg-slate-100 text-center font-semibold text-slate-700">
              <th className="border border-slate-400 px-2 py-1">MEAN (%)</th>
              <th className="border border-slate-400 px-2 py-1">STD DEVIATION</th>
              <th className="border border-slate-400 px-2 py-1">NUMBER (N)</th>
              <th className="border border-slate-400 px-2 py-1">STUDENT&apos;S t</th>
              <th className="border border-slate-400 px-2 py-1">K (t/√N)</th>
              <th className="border border-slate-400 px-2 py-1">MIN % SPECIFIED</th>
              <th className="border border-slate-400 px-2 py-1">PASSING CRITERIA</th>
              <th className="border border-slate-400 px-2 py-1">PASS / FAIL</th>
            </tr>
          </thead>
          <tbody>
            <tr className="bg-white text-center font-mono text-xs font-bold">
              <td className="border border-slate-300 py-1.5">{live.mean != null ? live.mean.toFixed(2) : '—'}</td>
              <td className="border border-slate-300 py-1.5">{live.stdDev != null ? live.stdDev.toFixed(2) : '—'}</td>
              <td className="border border-slate-300 py-1.5">{live.n}</td>
              <td className="border border-slate-300 py-1.5">{live.studentT != null ? live.studentT.toFixed(2) : '—'}</td>
              <td className="border border-slate-300 py-1.5">{live.kFactor.toFixed(4)}</td>
              <td className="border border-slate-300 py-1.5">{live.minSpec != null ? live.minSpec.toFixed(1) : '—'}</td>
              <td className="border border-slate-300 py-1.5">{live.passingCriteria != null ? live.passingCriteria.toFixed(2) : '—'}</td>
              <td className="border border-slate-300 py-1.5">
                {live.status == null ? (
                  '—'
                ) : live.status === 'PASSED' ? (
                  <StatusBadge tone="green">PASSED</StatusBadge>
                ) : (
                  <StatusBadge tone="red">FAILED</StatusBadge>
                )}
              </td>
            </tr>
          </tbody>
        </table>

        <div>
          <label className="label">Remark</label>
          <textarea className="input" rows={2} disabled={!canEdit} value={remark} onChange={(e) => setRemark(e.target.value)} />
        </div>
      </div>

      <div className="card p-4">
        <h3 className="mb-3 text-sm font-semibold text-slate-900">Stored calculation results</h3>
        {!result ? (
          <EmptyState title="No calculated results yet" hint="Save raw measurements and click Calculate." />
        ) : (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded bg-brand-50 p-3">
              <div className="text-xs text-brand-700">Mean Dry Density</div>
              <div className="font-mono text-lg font-semibold">
                {result.dryDensityMgM3 != null ? `${result.dryDensityMgM3.toFixed(3)} Mg/m³` : '—'}
              </div>
            </div>
            <div className="rounded bg-brand-50 p-3">
              <div className="text-xs text-brand-700">Mean % Compaction</div>
              <div className="font-mono text-lg font-semibold">
                {result.statistics?.meanCompactionPct != null
                  ? `${result.statistics.meanCompactionPct.toFixed(2)}%`
                  : result.compactionPct != null
                    ? `${result.compactionPct.toFixed(1)}%`
                    : '—'}
              </div>
            </div>
            <div className="rounded bg-slate-50 p-3">
              <div className="text-xs text-slate-500">Passing Criteria</div>
              <div className="font-mono text-base font-semibold">
                {result.statistics?.passingCriteriaPct != null ? `${result.statistics.passingCriteriaPct.toFixed(2)}%` : '—'}
              </div>
            </div>
            <div className="rounded bg-slate-50 p-3">
              <div className="text-xs text-slate-500">Acceptance</div>
              <div className="mt-1">
                {result.statistics?.status == null ? (
                  '—'
                ) : result.statistics.status === 'PASSED' ? (
                  <StatusBadge tone="green">PASSED</StatusBadge>
                ) : (
                  <StatusBadge tone="red">FAILED</StatusBadge>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
