import { useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { ChevronDown, ChevronRight, Download, FileCheck2, Plus, Trash2 } from 'lucide-react'
import {
  normalizeFdtTrayKey,
  type FdtCalibrationInput,
  type FdtMoistureContainerInput,
  type FdtPointInput,
  type FdtRawInput,
  type FdtResult,
  type FdtTrayCalibrationInput
} from '@shared/field'
import { numOrNull, toStr } from '../../hooks'
import { NumInput, EmptyState, StatusBadge } from '../../components/ui'
import { useDraftAutosave } from '../../utils/testDrafts'

const DEFAULT_CALIBRATION: FdtCalibrationInput = {
  conePours: [
    { trayNo: '', beforeG: 0, afterG: 0 },
    { trayNo: '', beforeG: 0, afterG: 0 },
    { trayNo: '', beforeG: 0, afterG: 0 }
  ],
  sandPours: [
    { cylinderNo: '', beforeG: 0, afterG: 0 },
    { cylinderNo: '', beforeG: 0, afterG: 0 },
    { cylinderNo: '', beforeG: 0, afterG: 0 }
  ],
  canVolumeCm3: 0
}

const makeBlankPoint = (idx: number, defaults: { f: number; d: number; mdd: number | null; omc: number | null }): FdtPointInput => ({
  pointId: `TP${idx + 1}`,
  offsetFromClM: null,
  testDepthMm: null,
  trayNumber: '',
  massOfSandG: 0,
  massOfResidueG: 0,
  coneCorrectionMassG: defaults.d,
  sandBulkDensityMgM3: defaults.f,
  wetExcavatedSoilMassG: 0,
  omcPct: defaults.omc,
  mddMgM3: defaults.mdd,
  containers: [
    { containerNo: 'A', wetPlusContainerG: null, dryPlusContainerG: null, containerMassG: null },
    { containerNo: 'B', wetPlusContainerG: null, dryPlusContainerG: null, containerMassG: null }
  ]
})

export const DEFAULT_FDT_INPUT: FdtRawInput = {
  labRefNo: '',
  materialDescription: '',
  structureLayer: '',
  testPosition: '',
  minCompactionSpecPct: 95,
  remark: '',
  sandBulkDensityMgM3: 0,
  coneCorrectionMassG: 0,
  initialSandPlusCylinderMassG: 0,
  finalSandPlusCylinderMassG: 0,
  wetExcavatedSoilMassG: 0,
  moistureMode: 'OVEN_DRY',
  directMoisturePct: null,
  containerMassG: 0,
  wetSoilPlusContainerG: 0,
  drySoilPlusContainerG: 0,
  mddMgM3: null,
  calibration: DEFAULT_CALIBRATION,
  points: [
    makeBlankPoint(0, { f: 0, d: 0, mdd: null, omc: null }),
    makeBlankPoint(1, { f: 0, d: 0, mdd: null, omc: null }),
    makeBlankPoint(2, { f: 0, d: 0, mdd: null, omc: null })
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

function initTrayCalibrations(init: FdtRawInput, pts: FdtPointInput[]): FdtTrayCalibrationInput[] {
  const map = new Map<string, FdtTrayCalibrationInput>([
    ['TRAY 1', { trayNumber: 'TRAY 1', sandBulkDensityMgM3: null, coneCorrectionMassG: null }],
    ['TRAY 2', { trayNumber: 'TRAY 2', sandBulkDensityMgM3: null, coneCorrectionMassG: null }]
  ])
  for (const tc of init.trayCalibrations ?? []) {
    const key = normalizeFdtTrayKey(tc.trayNumber)
    if (!key) continue
    map.set(key, {
      trayNumber: key,
      sandBulkDensityMgM3: tc.sandBulkDensityMgM3 != null && tc.sandBulkDensityMgM3 > 0 ? tc.sandBulkDensityMgM3 : null,
      coneCorrectionMassG: tc.coneCorrectionMassG != null && tc.coneCorrectionMassG >= 0 ? tc.coneCorrectionMassG : null
    })
  }
  for (const pt of pts) {
    const key = normalizeFdtTrayKey(pt.trayNumber)
    if (!key) continue
    const existing = map.get(key)
    if (!existing) {
      map.set(key, {
        trayNumber: key,
        sandBulkDensityMgM3: pt.sandBulkDensityMgM3 > 0 ? pt.sandBulkDensityMgM3 : null,
        coneCorrectionMassG: pt.coneCorrectionMassG > 0 ? pt.coneCorrectionMassG : null
      })
    } else if ((existing.sandBulkDensityMgM3 == null || existing.sandBulkDensityMgM3 <= 0) && pt.sandBulkDensityMgM3 > 0) {
      map.set(key, {
        ...existing,
        sandBulkDensityMgM3: pt.sandBulkDensityMgM3,
        coneCorrectionMassG: existing.coneCorrectionMassG ?? (pt.coneCorrectionMassG > 0 ? pt.coneCorrectionMassG : null)
      })
    }
  }
  return Array.from(map.values())
}

export function FdtTestPanel({
  initialInput,
  result,
  canEdit,
  busy,
  onSave,
  onSaveCalculateAndCertificate,
  onPreviewCertificate,
  onExportCertificatePdf
}: {
  initialInput: FdtRawInput | null
  result: FdtResult | null
  canEdit: boolean
  busy: boolean
  onSave: (input: FdtRawInput) => Promise<void>
  onSaveCalculateAndCertificate?: (input: FdtRawInput) => Promise<void>
  onPreviewCertificate?: () => Promise<void>
  onExportCertificatePdf?: () => Promise<void>
}) {
  const gridRef = useRef<HTMLDivElement>(null)
  const init = initialInput ?? DEFAULT_FDT_INPUT
  const [initialPts] = useState<FdtPointInput[]>(() => legacyToPoints(init))

  const [certificateNo, setCertificateNo] = useState(init.certificateNo ?? '')
  const [reportIssueDate, setReportIssueDate] = useState(init.reportIssueDate ?? '')
  const [preparedBy, setPreparedBy] = useState(init.preparedBy ?? '')
  const [reviewedBy, setReviewedBy] = useState(init.reviewedBy ?? '')
  const [approvedBy, setApprovedBy] = useState(init.approvedBy ?? '')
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
  const [trayCalibrations, setTrayCalibrations] = useState<FdtTrayCalibrationInput[]>(() =>
    initTrayCalibrations(init, initialPts)
  )
  const [points, setPoints] = useState<FdtPointInput[]>(initialPts)
  const [showCal, setShowCal] = useState(false)
  const [calTarget, setCalTarget] = useState<string>('ALL')
  const [calibration, setCalibration] = useState<FdtCalibrationInput>(init.calibration ?? DEFAULT_CALIBRATION)

  const trayMap = useMemo(() => {
    const m = new Map<string, FdtTrayCalibrationInput>()
    for (const tc of trayCalibrations) {
      const k = normalizeFdtTrayKey(tc.trayNumber)
      if (k) m.set(k, tc)
    }
    return m
  }, [trayCalibrations])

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
      const trayKey = normalizeFdtTrayKey(pt.trayNumber)
      const trayCal = trayKey ? trayMap.get(trayKey) : undefined
      const effectiveD =
        pt.coneCorrectionMassG > 0 ? pt.coneCorrectionMassG : (trayCal?.coneCorrectionMassG ?? pt.coneCorrectionMassG)
      const effectiveF =
        pt.sandBulkDensityMgM3 > 0
          ? pt.sandBulkDensityMgM3
          : (trayCal?.sandBulkDensityMgM3 ?? (globalF > 0 ? globalF : 0))
      const cMass = pt.massOfSandG - pt.massOfResidueG
      const eMass = cMass - effectiveD
      const holeVol = eMass > 0 && effectiveF > 0 ? eMass / effectiveF : null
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
      return { cMass, eMass, effectiveD, effectiveF, holeVol, wetDensity, tins, avgMc, dd, rc }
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
  }, [points, minSpecPct, trayMap, globalF])

  const updatePoint = (idx: number, patch: Partial<FdtPointInput>) =>
    setPoints((prev) => prev.map((p, i) => (i === idx ? { ...p, ...patch } : p)))

  const updateTrayCalibration = (trayIdx: number, patch: Partial<FdtTrayCalibrationInput>) => {
    const targetTray = trayCalibrations[trayIdx]
    if (!targetTray) return
    const key = normalizeFdtTrayKey(targetTray.trayNumber)
    setTrayCalibrations((prev) => prev.map((tc, i) => (i === trayIdx ? { ...tc, ...patch } : tc)))
    if (key) {
      setPoints((prev) =>
        prev.map((pt) => {
          if (normalizeFdtTrayKey(pt.trayNumber) !== key) return pt
          return {
            ...pt,
            ...(patch.sandBulkDensityMgM3 !== undefined && patch.sandBulkDensityMgM3 != null && patch.sandBulkDensityMgM3 > 0
              ? { sandBulkDensityMgM3: patch.sandBulkDensityMgM3 }
              : {}),
            ...(patch.coneCorrectionMassG !== undefined && patch.coneCorrectionMassG != null && patch.coneCorrectionMassG >= 0
              ? { coneCorrectionMassG: patch.coneCorrectionMassG }
              : {})
          }
        })
      )
    }
  }

  const handlePointTrayChange = (idx: number, nextTray: string) => {
    const key = normalizeFdtTrayKey(nextTray)
    const tc = key ? trayMap.get(key) : undefined
    updatePoint(idx, {
      trayNumber: key || nextTray,
      ...(tc?.sandBulkDensityMgM3 != null && tc.sandBulkDensityMgM3 > 0
        ? { sandBulkDensityMgM3: tc.sandBulkDensityMgM3 }
        : globalF > 0 && (points[idx]?.sandBulkDensityMgM3 ?? 0) <= 0
          ? { sandBulkDensityMgM3: globalF }
          : {}),
      ...(tc?.coneCorrectionMassG != null && tc.coneCorrectionMassG > 0
        ? { coneCorrectionMassG: tc.coneCorrectionMassG }
        : {})
    })
  }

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

  const buildPayload = (): FdtRawInput => {
    const p0 = points[0]
    const c0 = p0?.containers[0]
    const cleanedTrays: FdtTrayCalibrationInput[] = trayCalibrations
      .map((tc) => ({
        trayNumber: normalizeFdtTrayKey(tc.trayNumber) || tc.trayNumber.trim(),
        sandBulkDensityMgM3: tc.sandBulkDensityMgM3 != null && tc.sandBulkDensityMgM3 > 0 ? tc.sandBulkDensityMgM3 : null,
        coneCorrectionMassG: tc.coneCorrectionMassG != null && tc.coneCorrectionMassG >= 0 ? tc.coneCorrectionMassG : null
      }))
      .filter((tc) => tc.trayNumber.length > 0)

    const fallbackF =
      globalF > 0
        ? globalF
        : (points.find((p) => p.sandBulkDensityMgM3 > 0)?.sandBulkDensityMgM3 ??
            cleanedTrays.find((tc) => (tc.sandBulkDensityMgM3 ?? 0) > 0)?.sandBulkDensityMgM3 ??
            0)

    return {
      certificateNo,
      reportIssueDate,
      preparedBy,
      reviewedBy,
      approvedBy,
      labRefNo,
      materialDescription,
      structureLayer,
      testPosition,
      minCompactionSpecPct: numOrNull(minSpecPct),
      remark,
      sandBulkDensityMgM3: fallbackF,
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
      trayCalibrations: cleanedTrays,
      points,
      calibration
    }
  }

  useDraftAutosave(buildPayload, canEdit)

  const handleSave = () => {
    void onSave(buildPayload())
  }

  const handleSaveAndCert = () => {
    if (onSaveCalculateAndCertificate) {
      void onSaveCalculateAndCertificate(buildPayload())
    }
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
              <button type="button" className="btn-secondary btn-sm" disabled={busy} onClick={handleSave}>
                Save raw measurements
              </button>
              {onSaveCalculateAndCertificate && (
                <button type="button" className="btn-primary btn-sm" disabled={busy} onClick={handleSaveAndCert}>
                  <FileCheck2 className="h-3.5 w-3.5" /> Save &amp; Issue FDT Certificate
                </button>
              )}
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
                <NumInput className={numCls} disabled={!canEdit} value={minSpecPct} onChangeText={(v) => setMinSpecPct(v)} />
              </td>
            </tr>
            <tr>
              <td className="border border-slate-300 bg-slate-100 px-2 py-1 font-semibold">Default Density of Sand F (Mg/m³)</td>
              <td className={`border border-slate-300 p-0 ${canEdit ? 'bg-sky-50/40' : 'bg-white'}`}>
                <NumInput
                  className={numCls}
                  disabled={!canEdit}
                  value={globalF}
                  onChangeNumber={(v) => {
                    setGlobalF(v)
                    setPoints((p) =>
                      p.map((pt) => {
                        const tc = pt.trayNumber ? trayMap.get(normalizeFdtTrayKey(pt.trayNumber)) : undefined
                        if (tc?.sandBulkDensityMgM3 != null && tc.sandBulkDensityMgM3 > 0) return pt
                        return { ...pt, sandBulkDensityMgM3: v }
                      })
                    )
                  }}
                />
              </td>
              <td className="border border-slate-300 bg-slate-100 px-2 py-1 font-semibold">Sand in Cone + Ring D (g)</td>
              <td className={`border border-slate-300 p-0 ${canEdit ? 'bg-sky-50/40' : 'bg-white'}`}>
                <NumInput
                  className={numCls}
                  disabled={!canEdit}
                  value={globalD}
                  onChangeNumber={(v) => {
                    setGlobalD(v)
                    setPoints((p) =>
                      p.map((pt) => {
                        const tc = pt.trayNumber ? trayMap.get(normalizeFdtTrayKey(pt.trayNumber)) : undefined
                        if (tc?.coneCorrectionMassG != null && tc.coneCorrectionMassG > 0) return pt
                        return { ...pt, coneCorrectionMassG: v }
                      })
                    )
                  }}
                />
              </td>
              <td className="border border-slate-300 bg-slate-100 px-2 py-1 font-semibold">MDD (Mg/m³) / OMC (%)</td>
              <td className={`border border-slate-300 p-0 ${canEdit ? 'bg-sky-50/40' : 'bg-white'}`}>
                <div className="flex">
                  <NumInput
                    className={`${numCls} border-r border-slate-300`}
                    placeholder="MDD"
                    disabled={!canEdit}
                    value={globalMdd}
                    onChangeText={(v) => {
                      setGlobalMdd(v)
                      const n = numOrNull(v)
                      setPoints((p) => p.map((pt) => ({ ...pt, mddMgM3: n })))
                    }}
                  />
                  <NumInput
                    className={numCls}
                    placeholder="OMC"
                    disabled={!canEdit}
                    value={globalOmc}
                    onChangeText={(v) => {
                      setGlobalOmc(v)
                      const n = numOrNull(v)
                      setPoints((p) => p.map((pt) => ({ ...pt, omcPct: n })))
                    }}
                  />
                </div>
              </td>
            </tr>
            <tr>
              <td className="border border-slate-300 bg-slate-100 px-2 py-1 font-semibold">Certificate No / Issue Date</td>
              <td className={`border border-slate-300 p-0 ${canEdit ? 'bg-sky-50/40' : 'bg-white'}`}>
                <div className="flex">
                  <input
                    className="h-7 w-1/2 border-r border-slate-300 bg-transparent px-2 text-xs outline-none"
                    placeholder="e.g. HEL/CERT/..."
                    disabled={!canEdit}
                    value={certificateNo}
                    onChange={(e) => setCertificateNo(e.target.value)}
                  />
                  <input
                    className="h-7 w-1/2 bg-transparent px-1.5 text-xs outline-none"
                    type="date"
                    disabled={!canEdit}
                    value={reportIssueDate}
                    onChange={(e) => setReportIssueDate(e.target.value)}
                  />
                </div>
              </td>
              <td className="border border-slate-300 bg-slate-100 px-2 py-1 font-semibold">Prepared / Reviewed By</td>
              <td className={`border border-slate-300 p-0 ${canEdit ? 'bg-sky-50/40' : 'bg-white'}`}>
                <div className="flex">
                  <input
                    className="h-7 w-1/2 border-r border-slate-300 bg-transparent px-2 text-xs outline-none"
                    placeholder="Prepared by"
                    disabled={!canEdit}
                    value={preparedBy}
                    onChange={(e) => setPreparedBy(e.target.value)}
                  />
                  <input
                    className="h-7 w-1/2 bg-transparent px-2 text-xs outline-none"
                    placeholder="Reviewed by"
                    disabled={!canEdit}
                    value={reviewedBy}
                    onChange={(e) => setReviewedBy(e.target.value)}
                  />
                </div>
              </td>
              <td className="border border-slate-300 bg-slate-100 px-2 py-1 font-semibold">Approved By</td>
              <td className={`border border-slate-300 p-0 ${canEdit ? 'bg-sky-50/40' : 'bg-white'}`}>
                <input
                  className="h-7 w-full bg-transparent px-2 text-xs outline-none"
                  placeholder="Approving engineer"
                  disabled={!canEdit}
                  value={approvedBy}
                  onChange={(e) => setApprovedBy(e.target.value)}
                />
              </td>
            </tr>
          </tbody>
        </table>

        {/* Per-Tray Sand Bulk Densities (Tray 1, Tray 2, ...) */}
        <div className="rounded border border-slate-300 bg-slate-50/60 p-3">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h4 className="text-xs font-bold uppercase tracking-wide text-slate-700">
                Tray Sand Densities (F) &amp; Cone Corrections (D)
              </h4>
              <p className="text-[11px] text-slate-500">
                Enter separate sand densities for Tray 1, Tray 2, or additional trays. Selecting a tray on any test point automatically applies its density.
              </p>
            </div>
            {canEdit && (
              <button
                type="button"
                className="btn-secondary btn-sm"
                onClick={() =>
                  setTrayCalibrations((prev) => [
                    ...prev,
                    { trayNumber: `TRAY ${prev.length + 1}`, sandBulkDensityMgM3: null, coneCorrectionMassG: null }
                  ])
                }
              >
                <Plus className="h-3.5 w-3.5" /> Add tray
              </button>
            )}
          </div>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {trayCalibrations.map((tc, idx) => (
              <div key={idx} className="flex flex-col gap-1.5 rounded border border-slate-300 bg-white p-2.5 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <input
                    className="h-6 w-28 rounded border border-slate-200 bg-slate-50 px-2 font-mono text-xs font-bold text-slate-800 outline-none focus:border-brand-500"
                    disabled={!canEdit || idx < 2}
                    value={tc.trayNumber}
                    onChange={(e) => updateTrayCalibration(idx, { trayNumber: e.target.value })}
                  />
                  {canEdit && idx >= 2 && (
                    <button
                      type="button"
                      title="Remove tray"
                      className="text-slate-400 hover:text-red-600"
                      onClick={() => setTrayCalibrations((prev) => prev.filter((_, i) => i !== idx))}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <label className="text-[11px] text-slate-600">
                    Sand Density F (Mg/m³)
                    <NumInput
                      className="input mt-0.5 h-7 px-2 font-mono text-xs"
                      disabled={!canEdit}
                      value={toStr(tc.sandBulkDensityMgM3)}
                      onChangeNullable={(n) => updateTrayCalibration(idx, { sandBulkDensityMgM3: n })}
                    />
                  </label>
                  <label className="text-[11px] text-slate-600">
                    Cone + Ring D (g)
                    <NumInput
                      className="input mt-0.5 h-7 px-2 font-mono text-xs"
                      placeholder={globalD > 0 ? String(globalD) : 'Optional'}
                      disabled={!canEdit}
                      value={toStr(tc.coneCorrectionMassG)}
                      onChangeNullable={(n) => updateTrayCalibration(idx, { coneCorrectionMassG: n })}
                    />
                  </label>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Collapsible Calibration Section (HLE/FTF/3-B & 3-C) */}
        <div className="rounded border border-slate-300 bg-slate-50/60">
          <button
            type="button"
            className="flex w-full flex-wrap items-center justify-between gap-2 px-3 py-2 text-left text-xs font-semibold text-slate-700 hover:bg-slate-100"
            onClick={() => setShowCal((v) => !v)}
          >
            <span className="flex items-center gap-1.5">
              {showCal ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
              Sand &amp; Cone Calibration Helper (HLE/FTF/3-B &amp; HLE/FTF/3-C) — D: {calLive.avgCone?.toFixed(1) ?? '—'} g · F:{' '}
              {calLive.avgSand?.toFixed(4) ?? '—'} g/cm³
            </span>
            {canEdit && (
              <span className="flex items-center gap-1.5" onClick={(e) => e.stopPropagation()}>
                <select
                  className="rounded border border-slate-300 bg-white px-2 py-0.5 text-[11px] font-medium text-slate-700"
                  value={calTarget}
                  onChange={(e) => setCalTarget(e.target.value)}
                >
                  <option value="ALL">Default / All Points</option>
                  {trayCalibrations.map((tc, i) => (
                    <option key={i} value={normalizeFdtTrayKey(tc.trayNumber) || tc.trayNumber}>
                      {normalizeFdtTrayKey(tc.trayNumber) || tc.trayNumber}
                    </option>
                  ))}
                </select>
                <span
                  className="rounded bg-brand-600 px-2 py-0.5 text-[11px] text-white hover:bg-brand-700"
                  onClick={(e) => {
                    e.stopPropagation()
                    const nextD = calLive.avgCone != null ? Number(calLive.avgCone.toFixed(1)) : globalD
                    const nextF = calLive.avgSand != null ? Number(calLive.avgSand.toFixed(4)) : globalF
                    if (calTarget === 'ALL') {
                      setGlobalD(nextD)
                      setGlobalF(nextF)
                      setPoints((p) =>
                        p.map((pt) => {
                          const tc = pt.trayNumber ? trayMap.get(normalizeFdtTrayKey(pt.trayNumber)) : undefined
                          return {
                            ...pt,
                            coneCorrectionMassG:
                              tc?.coneCorrectionMassG != null && tc.coneCorrectionMassG > 0 ? tc.coneCorrectionMassG : nextD,
                            sandBulkDensityMgM3:
                              tc?.sandBulkDensityMgM3 != null && tc.sandBulkDensityMgM3 > 0 ? tc.sandBulkDensityMgM3 : nextF
                          }
                        })
                      )
                    } else {
                      const tIdx = trayCalibrations.findIndex((tc) => normalizeFdtTrayKey(tc.trayNumber) === calTarget)
                      if (tIdx >= 0) {
                        updateTrayCalibration(tIdx, {
                          sandBulkDensityMgM3: nextF > 0 ? nextF : trayCalibrations[tIdx].sandBulkDensityMgM3,
                          coneCorrectionMassG: nextD > 0 ? nextD : trayCalibrations[tIdx].coneCorrectionMassG
                        })
                      }
                    }
                  }}
                >
                  Apply D &amp; F{calTarget !== 'ALL' ? ` to ${calTarget}` : ' to sheet'}
                </span>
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
                          <NumInput
                            className={numCls}
                            disabled={!canEdit}
                            value={p.beforeG}
                            onChangeNumber={(n) => setCalibration((c) => ({
                                ...c,
                                conePours: c.conePours.map((x, i) => (i === idx ? { ...x, beforeG: n } : x))
                              }))}
                          />
                        </td>
                        <td className="border border-slate-300 p-0">
                          <NumInput
                            className={numCls}
                            disabled={!canEdit}
                            value={p.afterG}
                            onChangeNumber={(n) => setCalibration((c) => ({
                                ...c,
                                conePours: c.conePours.map((x, i) => (i === idx ? { ...x, afterG: n } : x))
                              }))}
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
                    <NumInput
                      className="input h-6 w-24 px-1.5 text-xs font-mono"
                      disabled={!canEdit}
                      value={calibration.canVolumeCm3}
                      onChangeNumber={(n) => setCalibration((c) => ({ ...c, canVolumeCm3: n }))}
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
                          <NumInput
                            className={numCls}
                            disabled={!canEdit}
                            value={p.beforeG}
                            onChangeNumber={(n) => setCalibration((c) => ({
                                ...c,
                                sandPours: c.sandPours.map((x, i) => (i === idx ? { ...x, beforeG: n } : x))
                              }))}
                          />
                        </td>
                        <td className="border border-slate-300 p-0">
                          <NumInput
                            className={numCls}
                            disabled={!canEdit}
                            value={p.afterG}
                            onChangeNumber={(n) => setCalibration((c) => ({
                                ...c,
                                sandPours: c.sandPours.map((x, i) => (i === idx ? { ...x, afterG: n } : x))
                              }))}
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
                    <NumInput
                      data-sheet="fdt"
                      data-col={idx * 2}
                      data-row={0}
                      className={numCls}
                      disabled={!canEdit}
                      value={toStr(pt.offsetFromClM)}
                      onKeyDown={(e) => handleCellKey(e, idx * 2, 0)}
                      onChangeNullable={(n) => updatePoint(idx, { offsetFromClM: n })}
                    />
                  </td>
                ))}
              </tr>
              <tr>
                <td className="border border-slate-300 bg-slate-50 px-2.5 py-1 font-medium">Test Depth, (mm)</td>
                <td className="border border-slate-300 text-center font-mono text-slate-400">—</td>
                {points.map((pt, idx) => (
                  <td key={idx} colSpan={2} className={`border border-slate-300 p-0 ${canEdit ? 'bg-sky-50/40' : 'bg-white'}`}>
                    <NumInput
                      data-sheet="fdt"
                      data-col={idx * 2}
                      data-row={1}
                      className={numCls}
                      disabled={!canEdit}
                      value={toStr(pt.testDepthMm)}
                      onKeyDown={(e) => handleCellKey(e, idx * 2, 1)}
                      onChangeNullable={(n) => updatePoint(idx, { testDepthMm: n })}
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
                {points.map((pt, idx) => {
                  const selectedKey = normalizeFdtTrayKey(pt.trayNumber)
                  const hasCustomOpt =
                    selectedKey && !trayCalibrations.some((tc) => normalizeFdtTrayKey(tc.trayNumber) === selectedKey)
                  return (
                    <td key={idx} colSpan={2} className={`border border-slate-300 p-0 ${canEdit ? 'bg-sky-50/40' : 'bg-white'}`}>
                      <select
                        className={`${txtCls} cursor-pointer`}
                        disabled={!canEdit}
                        value={selectedKey || ''}
                        onChange={(e) => handlePointTrayChange(idx, e.target.value)}
                      >
                        <option value="">— Select tray —</option>
                        {trayCalibrations.map((tc, tIdx) => {
                          const key = normalizeFdtTrayKey(tc.trayNumber) || tc.trayNumber
                          return (
                            <option key={tIdx} value={key}>
                              {key}
                              {tc.sandBulkDensityMgM3 != null && tc.sandBulkDensityMgM3 > 0
                                ? ` (${tc.sandBulkDensityMgM3.toFixed(4)})`
                                : ''}
                            </option>
                          )
                        })}
                        {hasCustomOpt && <option value={selectedKey}>{selectedKey}</option>}
                      </select>
                    </td>
                  )
                })}
              </tr>
              <tr>
                <td className="border border-slate-300 bg-slate-50 px-2.5 py-1 font-medium">Mass of Sand, (g)</td>
                <td className="border border-slate-300 text-center font-mono font-semibold">A</td>
                {points.map((pt, idx) => (
                  <td key={idx} colSpan={2} className={`border border-slate-300 p-0 ${canEdit ? 'bg-sky-50/40' : 'bg-white'}`}>
                    <NumInput
                      data-sheet="fdt"
                      data-col={idx * 2}
                      data-row={2}
                      className={numCls}
                      disabled={!canEdit}
                      value={pt.massOfSandG}
                      onKeyDown={(e) => handleCellKey(e, idx * 2, 2)}
                      onChangeNumber={(n) => updatePoint(idx, { massOfSandG: n })}
                    />
                  </td>
                ))}
              </tr>
              <tr>
                <td className="border border-slate-300 bg-slate-50 px-2.5 py-1 font-medium">Mass of Residue, (g)</td>
                <td className="border border-slate-300 text-center font-mono font-semibold">B</td>
                {points.map((pt, idx) => (
                  <td key={idx} colSpan={2} className={`border border-slate-300 p-0 ${canEdit ? 'bg-sky-50/40' : 'bg-white'}`}>
                    <NumInput
                      data-sheet="fdt"
                      data-col={idx * 2}
                      data-row={3}
                      className={numCls}
                      disabled={!canEdit}
                      value={pt.massOfResidueG}
                      onKeyDown={(e) => handleCellKey(e, idx * 2, 3)}
                      onChangeNumber={(n) => updatePoint(idx, { massOfResidueG: n })}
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
                    <NumInput
                      data-sheet="fdt"
                      data-col={idx * 2}
                      data-row={4}
                      className={numCls}
                      disabled={!canEdit}
                      value={pt.coneCorrectionMassG}
                      onKeyDown={(e) => handleCellKey(e, idx * 2, 4)}
                      onChangeNumber={(n) => updatePoint(idx, { coneCorrectionMassG: n })}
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
                {points.map((pt, idx) => {
                  const ev = live.ptEvals[idx]
                  const inheritedF = pt.sandBulkDensityMgM3 <= 0 && ev?.effectiveF > 0 ? ev.effectiveF : null
                  return (
                    <td key={idx} colSpan={2} className={`border border-slate-300 p-0 ${canEdit ? 'bg-sky-50/40' : 'bg-white'}`}>
                      <NumInput
                        data-sheet="fdt"
                        data-col={idx * 2}
                        data-row={5}
                        className={numCls}
                        placeholder={inheritedF != null ? inheritedF.toFixed(4) : ''}
                        disabled={!canEdit}
                        value={pt.sandBulkDensityMgM3}
                        onKeyDown={(e) => handleCellKey(e, idx * 2, 5)}
                        onChangeNumber={(n) => updatePoint(idx, { sandBulkDensityMgM3: n })}
                      />
                    </td>
                  )
                })}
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
                    <NumInput
                      data-sheet="fdt"
                      data-col={idx * 2}
                      data-row={6}
                      className={numCls}
                      disabled={!canEdit}
                      value={pt.wetExcavatedSoilMassG}
                      onKeyDown={(e) => handleCellKey(e, idx * 2, 6)}
                      onChangeNumber={(n) => updatePoint(idx, { wetExcavatedSoilMassG: n })}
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
                      <NumInput
                        data-sheet="fdt"
                        data-col={ptIdx * 2 + cIdx}
                        data-row={7}
                        className={numCls}
                        disabled={!canEdit}
                        value={toStr(c.wetPlusContainerG)}
                        onKeyDown={(e) => handleCellKey(e, ptIdx * 2 + cIdx, 7)}
                        onChangeNullable={(n) => updateContainer(ptIdx, cIdx, { wetPlusContainerG: n })}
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
                      <NumInput
                        data-sheet="fdt"
                        data-col={ptIdx * 2 + cIdx}
                        data-row={8}
                        className={numCls}
                        disabled={!canEdit}
                        value={toStr(c.dryPlusContainerG)}
                        onKeyDown={(e) => handleCellKey(e, ptIdx * 2 + cIdx, 8)}
                        onChangeNullable={(n) => updateContainer(ptIdx, cIdx, { dryPlusContainerG: n })}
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
                      <NumInput
                        data-sheet="fdt"
                        data-col={ptIdx * 2 + cIdx}
                        data-row={9}
                        className={numCls}
                        disabled={!canEdit}
                        value={toStr(c.containerMassG)}
                        onKeyDown={(e) => handleCellKey(e, ptIdx * 2 + cIdx, 9)}
                        onChangeNullable={(n) => updateContainer(ptIdx, cIdx, { containerMassG: n })}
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
                    <NumInput
                      className={numCls}
                      disabled={!canEdit}
                      value={toStr(pt.omcPct)}
                      onChangeNullable={(n) => updatePoint(idx, { omcPct: n })}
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
                    <NumInput
                      className={numCls}
                      disabled={!canEdit}
                      value={toStr(pt.mddMgM3)}
                      onChangeNullable={(n) => updatePoint(idx, { mddMgM3: n })}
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
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-slate-900">Stored calculation results</h3>
          {result && (onPreviewCertificate || onExportCertificatePdf) && (
            <div className="flex flex-wrap gap-2">
              {onPreviewCertificate && (
                <button type="button" className="btn-secondary btn-sm" disabled={busy} onClick={() => void onPreviewCertificate()}>
                  <FileCheck2 className="h-3.5 w-3.5" /> Preview FDT Certificate PDF
                </button>
              )}
              {onExportCertificatePdf && (
                <button type="button" className="btn-primary btn-sm" disabled={busy} onClick={() => void onExportCertificatePdf()}>
                  <Download className="h-3.5 w-3.5" /> Save FDT Certificate PDF
                </button>
              )}
            </div>
          )}
        </div>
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
