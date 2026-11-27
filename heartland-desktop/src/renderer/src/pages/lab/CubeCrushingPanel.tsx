import { useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { Plus, Trash2 } from 'lucide-react'
import type { CubeCrushingRawInput, CubeCrushingResult, CubeSpecimenInput } from '@shared/lab'
import { numOrNull, toStr } from '../../hooks'
import { EmptyState, Field, StatusBadge } from '../../components/ui'

const isoOffset = (daysDelta: number): string => {
  const d = new Date()
  d.setDate(d.getDate() + daysDelta)
  return d.toISOString().slice(0, 10)
}

export const DEFAULT_CUBE_INPUT: CubeCrushingRawInput = {
  certificateNo: '',
  sampleReceptionDate: isoOffset(-21),
  sampler: 'CLIENT',
  quantityReceived: '3 CUBES',
  concreteGrade: 'C25/30',
  targetStrengthMpa: 25,
  castingDate: isoOffset(-28),
  testingDate: isoOffset(0),
  curingCondition: 'Water tank 20±2 °C',
  specimens: [
    {
      cubeId: 'Cube 1',
      testItem: '',
      dateMade: isoOffset(-28),
      dateTested: isoOffset(0),
      lengthMm: 150,
      widthMm: 150,
      heightMm: 150,
      massG: 8100,
      failureLoadKn: 600,
      failureMode: 'Satisfactory'
    },
    {
      cubeId: 'Cube 2',
      testItem: '',
      dateMade: isoOffset(-28),
      dateTested: isoOffset(0),
      lengthMm: 150,
      widthMm: 150,
      heightMm: 150,
      massG: 8250,
      failureLoadKn: 595,
      failureMode: 'Satisfactory'
    },
    {
      cubeId: 'Cube 3',
      testItem: '',
      dateMade: isoOffset(-28),
      dateTested: isoOffset(0),
      lengthMm: 150,
      widthMm: 150,
      heightMm: 150,
      massG: 8220,
      failureLoadKn: 605,
      failureMode: 'Satisfactory'
    }
  ]
}

export function CubeCrushingPanel({
  initialInput,
  result,
  canEdit,
  busy,
  onSave
}: {
  initialInput: CubeCrushingRawInput | null
  result: CubeCrushingResult | null
  canEdit: boolean
  busy: boolean
  onSave: (input: CubeCrushingRawInput) => Promise<void>
}) {
  const gridRef = useRef<HTMLDivElement>(null)
  const init = initialInput ?? DEFAULT_CUBE_INPUT

  const [certificateNo, setCertificateNo] = useState(init.certificateNo ?? '')
  const [sampleReceptionDate, setSampleReceptionDate] = useState(init.sampleReceptionDate ?? '')
  const [sampler, setSampler] = useState(init.sampler ?? 'CLIENT')
  const [quantityReceived, setQuantityReceived] = useState(init.quantityReceived ?? `${init.specimens.length} CUBES`)
  const [concreteGrade, setConcreteGrade] = useState(init.concreteGrade)
  const [targetStrengthMpa, setTargetStrengthMpa] = useState(toStr(init.targetStrengthMpa))
  const [curingCondition, setCuringCondition] = useState(init.curingCondition)
  const [specimens, setSpecimens] = useState<CubeSpecimenInput[]>(() =>
    init.specimens.map((s) => ({
      ...s,
      testItem: s.testItem ?? '',
      dateMade: s.dateMade || init.castingDate,
      dateTested: s.dateTested || init.testingDate
    }))
  )

  const updateSpec = (idx: number, patch: Partial<CubeSpecimenInput>) =>
    setSpecimens((p) => p.map((s, i) => (i === idx ? { ...s, ...patch } : s)))

  const live = useMemo(() => {
    const rows = specimens.map((s) => {
      const dateMade = s.dateMade || init.castingDate
      const dateTested = s.dateTested || init.testingDate
      const ageMs = Date.parse(dateTested) - Date.parse(dateMade)
      const ageDays = Number.isFinite(ageMs) ? Math.round(ageMs / 86_400_000) : null
      const areaMm2 = s.widthMm > 0 && s.lengthMm > 0 ? s.widthMm * s.lengthMm : null
      const volM3 =
        s.widthMm > 0 && s.lengthMm > 0 && s.heightMm > 0
          ? (s.widthMm / 1000) * (s.lengthMm / 1000) * (s.heightMm / 1000)
          : null
      const densityKgM3 = s.massG != null && volM3 && volM3 > 0 ? Math.round(s.massG / 1000 / volM3) : null
      const strengthMpa = areaMm2 && areaMm2 > 0 ? (s.failureLoadKn * 1000) / areaMm2 : null
      return { ageDays, densityKgM3, strengthMpa }
    })

    const validStrengths = rows.map((r) => r.strengthMpa).filter((v): v is number => v != null && Number.isFinite(v))
    const validDensities = rows.map((r) => r.densityKgM3).filter((v): v is number => v != null && Number.isFinite(v))
    const avgStrength = validStrengths.length > 0 ? validStrengths.reduce((a, b) => a + b, 0) / validStrengths.length : null
    const avgDensity = validDensities.length > 0 ? Math.round(validDensities.reduce((a, b) => a + b, 0) / validDensities.length) : null
    const minStr = validStrengths.length > 0 ? Math.min(...validStrengths) : null
    const maxStr = validStrengths.length > 0 ? Math.max(...validStrengths) : null
    const spreadPct =
      validStrengths.length > 1 && avgStrength && avgStrength > 0
        ? ((maxStr! - minStr!) / avgStrength) * 100
        : null
    const targetVal = numOrNull(targetStrengthMpa)
    const meetsTarget = targetVal != null && avgStrength != null ? avgStrength >= targetVal : null
    return { rows, avgStrength, avgDensity, minStr, maxStr, spreadPct, meetsTarget }
  }, [specimens, targetStrengthMpa, init.castingDate, init.testingDate])

  const handleCellKey = (e: KeyboardEvent<HTMLInputElement>, col: number, row: number) => {
    if (e.key !== 'Enter' && e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return
    e.preventDefault()
    const nextRow = e.key === 'ArrowUp' ? row - 1 : row + 1
    const target = gridRef.current?.querySelector<HTMLInputElement>(
      `input[data-sheet="cube"][data-col="${col}"][data-row="${nextRow}"]`
    )
    if (target) {
      target.focus()
      target.select()
    }
  }

  const handleSaveClick = () => {
    const firstMade = specimens[0]?.dateMade || init.castingDate
    const firstTested = specimens[0]?.dateTested || init.testingDate
    void onSave({
      certificateNo,
      sampleReceptionDate,
      sampler,
      quantityReceived: quantityReceived.trim() || `${specimens.length} CUBES`,
      concreteGrade,
      targetStrengthMpa: numOrNull(targetStrengthMpa),
      castingDate: firstMade,
      testingDate: firstTested,
      curingCondition,
      specimens
    })
  }

  const txtCls =
    'w-full h-7 bg-transparent px-2 text-left font-mono text-xs text-slate-900 outline-none focus:bg-white focus:ring-2 focus:ring-inset focus:ring-brand-600 disabled:text-slate-600'
  const ctrCls =
    'w-full h-7 bg-transparent px-1.5 text-center font-mono text-xs text-slate-900 outline-none focus:bg-white focus:ring-2 focus:ring-inset focus:ring-brand-600 disabled:text-slate-600'
  const numCls =
    'w-full h-7 bg-transparent px-2 text-right font-mono text-xs text-slate-900 outline-none focus:bg-white focus:ring-2 focus:ring-inset focus:ring-brand-600 disabled:text-slate-600'
  const dimCls =
    'w-12 h-7 bg-transparent px-1 text-center font-mono text-xs text-slate-900 outline-none focus:bg-white focus:ring-2 focus:ring-inset focus:ring-brand-600 disabled:text-slate-600'

  const colLetters = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J', 'K']

  return (
    <div ref={gridRef} className="space-y-4">
      <div className="card space-y-4 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="flex items-center gap-2">
              <h3 className="text-sm font-bold tracking-wide text-slate-900">
                CONCRETE CUBE COMPRESSIVE STRENGTH TEST — BS EN 12390-3:2019
              </h3>
              <StatusBadge tone={result ? 'green' : 'blue'}>
                {result ? 'Calculated result stored' : 'Live worksheet'}
              </StatusBadge>
            </div>
            <p className="text-xs text-slate-500">
              Excel-style specimen register: use Tab / Enter / ↑ ↓ arrows between cells, then click Save raw measurements &amp; Calculate.
            </p>
          </div>
          {canEdit && (
            <div className="flex gap-2">
              <button
                type="button"
                className="btn-secondary btn-sm"
                onClick={() =>
                  setSpecimens((p) => {
                    const last = p[p.length - 1]
                    return [
                      ...p,
                      {
                        cubeId: `Cube ${p.length + 1}`,
                        testItem: last?.testItem ?? '',
                        dateMade: last?.dateMade || init.castingDate,
                        dateTested: last?.dateTested || init.testingDate,
                        lengthMm: last?.lengthMm ?? 150,
                        widthMm: last?.widthMm ?? 150,
                        heightMm: last?.heightMm ?? 150,
                        massG: null,
                        failureLoadKn: 0,
                        failureMode: 'Satisfactory'
                      }
                    ]
                  })
                }
              >
                <Plus className="h-3.5 w-3.5" /> Add cube row
              </button>
              <button type="button" className="btn-primary btn-sm" disabled={busy} onClick={handleSaveClick}>
                Save raw measurements
              </button>
            </div>
          )}
        </div>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-7">
          <Field label="Certificate No">
            <input
              className="input"
              placeholder="e.g. HEL/CERT/26/10-082"
              disabled={!canEdit}
              value={certificateNo}
              onChange={(e) => setCertificateNo(e.target.value)}
            />
          </Field>
          <Field label="Concrete grade">
            <input
              className="input"
              disabled={!canEdit}
              value={concreteGrade}
              onChange={(e) => setConcreteGrade(e.target.value)}
            />
          </Field>
          <Field label="Target strength (MPa)">
            <input
              className="input"
              type="number"
              step="any"
              min="0"
              disabled={!canEdit}
              value={targetStrengthMpa}
              onChange={(e) => setTargetStrengthMpa(e.target.value)}
            />
          </Field>
          <Field label="Sample reception date">
            <input
              className="input"
              type="date"
              disabled={!canEdit}
              value={sampleReceptionDate}
              onChange={(e) => setSampleReceptionDate(e.target.value)}
            />
          </Field>
          <Field label="Quantity received">
            <input
              className="input"
              disabled={!canEdit}
              value={quantityReceived}
              onChange={(e) => setQuantityReceived(e.target.value)}
            />
          </Field>
          <Field label="Sampler">
            <input className="input" disabled={!canEdit} value={sampler} onChange={(e) => setSampler(e.target.value)} />
          </Field>
          <Field label="Curing condition">
            <input
              className="input"
              disabled={!canEdit}
              value={curingCondition}
              onChange={(e) => setCuringCondition(e.target.value)}
            />
          </Field>
        </div>

        <div className="overflow-x-auto rounded border border-slate-300">
          <table className="w-full min-w-[1140px] border-collapse text-xs">
            <thead>
              <tr className="bg-slate-200 text-[10px] font-semibold text-slate-600">
                <th className="w-8 border border-slate-300 px-1 py-1 text-center">#</th>
                {colLetters.map((letter) => (
                  <th key={letter} className="border border-slate-300 px-2 py-1 text-center">
                    {letter}
                  </th>
                ))}
                <th className="w-9 border border-slate-300 px-1 py-1 text-center" />
              </tr>
              <tr className="bg-slate-100 text-[11px] font-bold uppercase tracking-tight text-slate-700">
                <th className="border border-slate-300 px-1 py-1.5 text-center" />
                <th className="min-w-[130px] border border-slate-300 px-2 py-1.5 text-left">Cube Label</th>
                <th className="min-w-[190px] border border-slate-300 px-2 py-1.5 text-left">Test Item</th>
                <th className="w-32 border border-slate-300 px-2 py-1.5 text-center">Date Made</th>
                <th className="w-32 border border-slate-300 px-2 py-1.5 text-center">Date Tested</th>
                <th className="w-20 border border-slate-300 bg-amber-50/80 px-2 py-1.5 text-center">Age (Days)</th>
                <th className="min-w-[158px] border border-slate-300 px-2 py-1.5 text-center">Cube Size W×D×H (mm)</th>
                <th className="w-24 border border-slate-300 px-2 py-1.5 text-right">Mass (g)</th>
                <th className="w-24 border border-slate-300 bg-amber-50/80 px-2 py-1.5 text-right">Density (kg/m³)</th>
                <th className="w-28 border border-slate-300 px-2 py-1.5 text-right">Crushing Load (kN)</th>
                <th className="w-28 border border-slate-300 bg-amber-50/80 px-2 py-1.5 text-right">Cube Strength (MPa)</th>
                <th className="w-28 border border-slate-300 px-2 py-1.5 text-left">Failure Mode</th>
                <th className="border border-slate-300 px-1 py-1.5 text-center">Del</th>
              </tr>
            </thead>
            <tbody>
              {specimens.map((s, rowIdx) => {
                const rowCalc = live.rows[rowIdx]
                return (
                  <tr key={rowIdx} className="hover:bg-slate-50/80">
                    <td className="border border-slate-300 bg-slate-100 px-1 text-center font-mono text-[11px] font-semibold text-slate-500">
                      {rowIdx + 1}
                    </td>
                    <td className="border border-slate-300 p-0">
                      <input
                        data-sheet="cube"
                        data-col={0}
                        data-row={rowIdx}
                        className={txtCls}
                        disabled={!canEdit}
                        value={s.cubeId}
                        onKeyDown={(e) => handleCellKey(e, 0, rowIdx)}
                        onChange={(e) => updateSpec(rowIdx, { cubeId: e.target.value })}
                      />
                    </td>
                    <td className="border border-slate-300 p-0">
                      <input
                        data-sheet="cube"
                        data-col={1}
                        data-row={rowIdx}
                        className={txtCls}
                        placeholder="Structural element / batch"
                        disabled={!canEdit}
                        value={s.testItem ?? ''}
                        onKeyDown={(e) => handleCellKey(e, 1, rowIdx)}
                        onChange={(e) => updateSpec(rowIdx, { testItem: e.target.value })}
                      />
                    </td>
                    <td className="border border-slate-300 p-0">
                      <input
                        data-sheet="cube"
                        data-col={2}
                        data-row={rowIdx}
                        type="date"
                        className={ctrCls}
                        disabled={!canEdit}
                        value={s.dateMade ?? init.castingDate}
                        onKeyDown={(e) => handleCellKey(e, 2, rowIdx)}
                        onChange={(e) => updateSpec(rowIdx, { dateMade: e.target.value })}
                      />
                    </td>
                    <td className="border border-slate-300 p-0">
                      <input
                        data-sheet="cube"
                        data-col={3}
                        data-row={rowIdx}
                        type="date"
                        className={ctrCls}
                        disabled={!canEdit}
                        value={s.dateTested ?? init.testingDate}
                        onKeyDown={(e) => handleCellKey(e, 3, rowIdx)}
                        onChange={(e) => updateSpec(rowIdx, { dateTested: e.target.value })}
                      />
                    </td>
                    <td className="border border-slate-300 bg-amber-50/50 px-2 text-center font-mono text-xs font-semibold text-slate-800">
                      {rowCalc.ageDays != null ? rowCalc.ageDays : '—'}
                    </td>
                    <td className="border border-slate-300 p-0">
                      <div className="flex items-center justify-center">
                        <input
                          data-sheet="cube"
                          data-col={4}
                          data-row={rowIdx}
                          type="number"
                          step="any"
                          title="Width W (mm)"
                          className={dimCls}
                          disabled={!canEdit}
                          value={s.widthMm}
                          onKeyDown={(e) => handleCellKey(e, 4, rowIdx)}
                          onChange={(e) => updateSpec(rowIdx, { widthMm: Number(e.target.value) })}
                        />
                        <span className="text-[10px] text-slate-400">×</span>
                        <input
                          data-sheet="cube"
                          data-col={5}
                          data-row={rowIdx}
                          type="number"
                          step="any"
                          title="Depth / Length D (mm)"
                          className={dimCls}
                          disabled={!canEdit}
                          value={s.lengthMm}
                          onKeyDown={(e) => handleCellKey(e, 5, rowIdx)}
                          onChange={(e) => updateSpec(rowIdx, { lengthMm: Number(e.target.value) })}
                        />
                        <span className="text-[10px] text-slate-400">×</span>
                        <input
                          data-sheet="cube"
                          data-col={6}
                          data-row={rowIdx}
                          type="number"
                          step="any"
                          title="Height H (mm)"
                          className={dimCls}
                          disabled={!canEdit}
                          value={s.heightMm}
                          onKeyDown={(e) => handleCellKey(e, 6, rowIdx)}
                          onChange={(e) => updateSpec(rowIdx, { heightMm: Number(e.target.value) })}
                        />
                      </div>
                    </td>
                    <td className="border border-slate-300 p-0">
                      <input
                        data-sheet="cube"
                        data-col={7}
                        data-row={rowIdx}
                        type="number"
                        step="any"
                        className={numCls}
                        disabled={!canEdit}
                        value={toStr(s.massG)}
                        onKeyDown={(e) => handleCellKey(e, 7, rowIdx)}
                        onChange={(e) => updateSpec(rowIdx, { massG: numOrNull(e.target.value) })}
                      />
                    </td>
                    <td className="border border-slate-300 bg-amber-50/50 px-2 text-right font-mono text-xs font-semibold text-slate-800">
                      {rowCalc.densityKgM3 != null ? rowCalc.densityKgM3 : '—'}
                    </td>
                    <td className="border border-slate-300 p-0">
                      <input
                        data-sheet="cube"
                        data-col={8}
                        data-row={rowIdx}
                        type="number"
                        step="0.01"
                        className={numCls}
                        disabled={!canEdit}
                        value={s.failureLoadKn}
                        onKeyDown={(e) => handleCellKey(e, 8, rowIdx)}
                        onChange={(e) => updateSpec(rowIdx, { failureLoadKn: Number(e.target.value) })}
                      />
                    </td>
                    <td className="border border-slate-300 bg-amber-50/70 px-2 text-right font-mono text-xs font-bold text-brand-700">
                      {rowCalc.strengthMpa != null ? rowCalc.strengthMpa.toFixed(1) : '—'}
                    </td>
                    <td className="border border-slate-300 p-0">
                      <input
                        data-sheet="cube"
                        data-col={9}
                        data-row={rowIdx}
                        className={txtCls}
                        disabled={!canEdit}
                        value={s.failureMode}
                        onKeyDown={(e) => handleCellKey(e, 9, rowIdx)}
                        onChange={(e) => updateSpec(rowIdx, { failureMode: e.target.value })}
                      />
                    </td>
                    <td className="border border-slate-300 p-0 text-center">
                      {canEdit && specimens.length > 1 && (
                        <button
                          type="button"
                          title="Remove row"
                          className="inline-flex h-7 w-7 items-center justify-center text-slate-400 hover:text-red-600"
                          onClick={() => setSpecimens((p) => p.filter((_, i) => i !== rowIdx))}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </td>
                  </tr>
                )
              })}
              <tr className="bg-slate-100 font-semibold text-slate-800">
                <td className="border border-slate-300 px-1 py-1.5 text-center" />
                <td colSpan={7} className="border border-slate-300 px-2 py-1.5 text-right text-[11px] uppercase tracking-wide text-slate-600">
                  Average Density &amp; Mean Compressive Strength ({specimens.length} cube{specimens.length === 1 ? '' : 's'})
                </td>
                <td className="border border-slate-300 bg-amber-50 px-2 py-1.5 text-right font-mono text-xs">
                  {live.avgDensity != null ? `${live.avgDensity} kg/m³` : '—'}
                </td>
                <td className="border border-slate-300 px-2 py-1.5 text-right font-mono text-[11px] text-slate-500">
                  Spread: {live.spreadPct != null ? `${live.spreadPct.toFixed(1)}%` : '—'}
                </td>
                <td className="border border-slate-300 bg-brand-50 px-2 py-1.5 text-right font-mono text-xs font-bold text-brand-700">
                  {live.avgStrength != null ? `${live.avgStrength.toFixed(1)} MPa` : '—'}
                </td>
                <td colSpan={2} className="border border-slate-300 px-2 py-1.5 text-center">
                  {live.meetsTarget === null ? (
                    <span className="text-[11px] text-slate-400">No target</span>
                  ) : live.meetsTarget ? (
                    <StatusBadge tone="green">Meets target</StatusBadge>
                  ) : (
                    <StatusBadge tone="red">Below target</StatusBadge>
                  )}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      <div className="card p-4">
        <h3 className="mb-3 text-sm font-semibold text-slate-900">Stored calculation results</h3>
        {!result ? (
          <EmptyState title="No calculated results yet" hint="Save raw measurements and click Calculate." />
        ) : (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
              <div className="rounded bg-brand-50 p-3">
                <div className="text-xs text-brand-700">Mean Cube Strength</div>
                <div className="font-mono text-lg font-semibold">
                  {result.averageStrengthMpa != null ? `${result.averageStrengthMpa.toFixed(1)} MPa` : '—'}
                </div>
              </div>
              <div className="rounded bg-slate-50 p-3">
                <div className="text-xs text-slate-500">Average Density</div>
                <div className="font-mono text-base font-semibold">
                  {result.averageDensityKgM3 != null ? `${result.averageDensityKgM3} kg/m³` : '—'}
                </div>
              </div>
              <div className="rounded bg-slate-50 p-3">
                <div className="text-xs text-slate-500">Age at Test</div>
                <div className="font-mono text-base font-semibold">{result.ageDays != null ? `${result.ageDays} days` : '—'}</div>
              </div>
              <div className="rounded bg-slate-50 p-3">
                <div className="text-xs text-slate-500">Min / Max (MPa)</div>
                <div className="font-mono text-base font-semibold">
                  {result.minStrengthMpa != null ? result.minStrengthMpa.toFixed(1) : '—'} /{' '}
                  {result.maxStrengthMpa != null ? result.maxStrengthMpa.toFixed(1) : '—'}
                </div>
              </div>
              <div className="rounded bg-slate-50 p-3">
                <div className="text-xs text-slate-500">Target Check</div>
                <div className="mt-1">
                  {result.meetsTarget === null ? (
                    '—'
                  ) : result.meetsTarget ? (
                    <StatusBadge tone="green">Meets target</StatusBadge>
                  ) : (
                    <StatusBadge tone="red">Below target</StatusBadge>
                  )}
                </div>
              </div>
            </div>

            <div className="overflow-x-auto rounded border border-slate-200">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-[11px] uppercase text-slate-600">
                  <tr>
                    <th className="px-3 py-2">Cube Label</th>
                    <th className="px-3 py-2">Test Item</th>
                    <th className="px-3 py-2">Date Made</th>
                    <th className="px-3 py-2">Date Tested</th>
                    <th className="px-3 py-2 text-center">Age (Days)</th>
                    <th className="px-3 py-2 text-center">Size W×D×H</th>
                    <th className="px-3 py-2 text-right">Mass (g)</th>
                    <th className="px-3 py-2 text-right">Density (kg/m³)</th>
                    <th className="px-3 py-2 text-right">Crushing Load (kN)</th>
                    <th className="px-3 py-2 text-right">Cube Strength (MPa)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {result.specimens.map((s, i) => (
                    <tr key={i}>
                      <td className="px-3 py-1.5 font-mono font-medium">{s.cubeId}</td>
                      <td className="px-3 py-1.5">{s.testItem || '—'}</td>
                      <td className="px-3 py-1.5 font-mono">{s.dateMade || '—'}</td>
                      <td className="px-3 py-1.5 font-mono">{s.dateTested || '—'}</td>
                      <td className="px-3 py-1.5 text-center font-mono">{s.ageDays ?? result.ageDays ?? '—'}</td>
                      <td className="px-3 py-1.5 text-center font-mono">{s.sizeLabel ?? '—'}</td>
                      <td className="px-3 py-1.5 text-right font-mono">{s.massG ?? '—'}</td>
                      <td className="px-3 py-1.5 text-right font-mono">{s.densityKgM3 ?? '—'}</td>
                      <td className="px-3 py-1.5 text-right font-mono">{s.failureLoadKn.toFixed(2)}</td>
                      <td className="px-3 py-1.5 text-right font-mono font-semibold text-brand-700">
                        {s.compressiveStrengthMpa.toFixed(1)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
