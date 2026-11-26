import { useState } from 'react'
import { Plus, Trash2 } from 'lucide-react'
import type { CubeCrushingRawInput, CubeCrushingResult, CubeSpecimenInput } from '@shared/lab'
import { numOrNull, toStr } from '../../hooks'
import { EmptyState, Field, StatusBadge } from '../../components/ui'

const today = () => new Date().toISOString().slice(0, 10)

export const DEFAULT_CUBE_INPUT: CubeCrushingRawInput = {
  concreteGrade: 'C30/37',
  targetStrengthMpa: 30,
  castingDate: today(),
  testingDate: today(),
  curingCondition: 'Water tank 20±2 °C',
  specimens: [
    { cubeId: 'Cube 1', lengthMm: 150, widthMm: 150, heightMm: 150, massG: 8100, failureLoadKn: 675, failureMode: 'Satisfactory' },
    { cubeId: 'Cube 2', lengthMm: 150, widthMm: 150, heightMm: 150, massG: 8120, failureLoadKn: 690, failureMode: 'Satisfactory' },
    { cubeId: 'Cube 3', lengthMm: 150, widthMm: 150, heightMm: 150, massG: 8090, failureLoadKn: 685, failureMode: 'Satisfactory' }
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
  const init = initialInput ?? DEFAULT_CUBE_INPUT
  const [concreteGrade, setConcreteGrade] = useState(init.concreteGrade)
  const [targetStrengthMpa, setTargetStrengthMpa] = useState(toStr(init.targetStrengthMpa))
  const [castingDate, setCastingDate] = useState(init.castingDate)
  const [testingDate, setTestingDate] = useState(init.testingDate)
  const [curingCondition, setCuringCondition] = useState(init.curingCondition)
  const [specimens, setSpecimens] = useState<CubeSpecimenInput[]>(init.specimens)

  const updateSpec = (idx: number, patch: Partial<CubeSpecimenInput>) =>
    setSpecimens((p) => p.map((s, i) => (i === idx ? { ...s, ...patch } : s)))

  return (
    <div className="space-y-5">
      <div className="card space-y-4 p-4">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold text-slate-900">Concrete cube details & crushing loads</h3>
          {canEdit && (
            <div className="flex gap-2">
              <button
                className="btn-secondary btn-sm"
                onClick={() =>
                  setSpecimens((p) => [
                    ...p,
                    { cubeId: `Cube ${p.length + 1}`, lengthMm: 150, widthMm: 150, heightMm: 150, massG: null, failureLoadKn: 0, failureMode: 'Satisfactory' }
                  ])
                }
              >
                <Plus className="h-3.5 w-3.5" /> Add cube
              </button>
              <button
                className="btn-primary btn-sm"
                disabled={busy}
                onClick={() =>
                  void onSave({
                    concreteGrade,
                    targetStrengthMpa: numOrNull(targetStrengthMpa),
                    castingDate,
                    testingDate,
                    curingCondition,
                    specimens
                  })
                }
              >
                Save raw measurements
              </button>
            </div>
          )}
        </div>

        <div className="grid grid-cols-5 gap-3">
          <Field label="Concrete grade">
            <input className="input" disabled={!canEdit} value={concreteGrade} onChange={(e) => setConcreteGrade(e.target.value)} />
          </Field>
          <Field label="Target strength (MPa)">
            <input className="input" type="number" step="any" min="0" disabled={!canEdit} value={targetStrengthMpa} onChange={(e) => setTargetStrengthMpa(e.target.value)} />
          </Field>
          <Field label="Casting date">
            <input className="input" type="date" disabled={!canEdit} value={castingDate} onChange={(e) => setCastingDate(e.target.value)} />
          </Field>
          <Field label="Testing date">
            <input className="input" type="date" disabled={!canEdit} value={testingDate} onChange={(e) => setTestingDate(e.target.value)} />
          </Field>
          <Field label="Curing condition">
            <input className="input" disabled={!canEdit} value={curingCondition} onChange={(e) => setCuringCondition(e.target.value)} />
          </Field>
        </div>

        <table className="w-full text-left text-sm">
          <thead className="bg-slate-50 text-xs uppercase text-slate-500">
            <tr>
              <th className="px-2 py-2">Cube ID</th>
              <th className="px-2 py-2">L (mm)</th>
              <th className="px-2 py-2">W (mm)</th>
              <th className="px-2 py-2">H (mm)</th>
              <th className="px-2 py-2">Mass (g)</th>
              <th className="px-2 py-2">Failure load (kN)</th>
              <th className="px-2 py-2">Failure mode</th>
              <th className="px-2 py-2" />
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {specimens.map((s, idx) => (
              <tr key={idx}>
                <td className="px-2 py-1.5">
                  <input className="input" disabled={!canEdit} value={s.cubeId} onChange={(e) => updateSpec(idx, { cubeId: e.target.value })} />
                </td>
                <td className="px-2 py-1.5">
                  <input className="input w-20" type="number" step="any" disabled={!canEdit} value={s.lengthMm} onChange={(e) => updateSpec(idx, { lengthMm: Number(e.target.value) })} />
                </td>
                <td className="px-2 py-1.5">
                  <input className="input w-20" type="number" step="any" disabled={!canEdit} value={s.widthMm} onChange={(e) => updateSpec(idx, { widthMm: Number(e.target.value) })} />
                </td>
                <td className="px-2 py-1.5">
                  <input className="input w-20" type="number" step="any" disabled={!canEdit} value={s.heightMm} onChange={(e) => updateSpec(idx, { heightMm: Number(e.target.value) })} />
                </td>
                <td className="px-2 py-1.5">
                  <input
                    className="input w-24"
                    type="number"
                    step="any"
                    disabled={!canEdit}
                    value={toStr(s.massG)}
                    onChange={(e) => updateSpec(idx, { massG: numOrNull(e.target.value) })}
                  />
                </td>
                <td className="px-2 py-1.5">
                  <input className="input w-24" type="number" step="any" disabled={!canEdit} value={s.failureLoadKn} onChange={(e) => updateSpec(idx, { failureLoadKn: Number(e.target.value) })} />
                </td>
                <td className="px-2 py-1.5">
                  <input className="input" disabled={!canEdit} value={s.failureMode} onChange={(e) => updateSpec(idx, { failureMode: e.target.value })} />
                </td>
                <td className="px-2 py-1.5 text-right">
                  {canEdit && specimens.length > 1 && (
                    <button className="btn-secondary btn-sm" onClick={() => setSpecimens((p) => p.filter((_, i) => i !== idx))}>
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="card p-4">
        <h3 className="mb-3 text-sm font-semibold text-slate-900">Calculated compressive strength</h3>
        {!result ? (
          <EmptyState title="No calculated results yet" hint="Save raw measurements and click Calculate." />
        ) : (
          <div className="space-y-4">
            <div className="grid grid-cols-5 gap-3">
              <div className="rounded bg-brand-50 p-3">
                <div className="text-xs text-brand-700">Average strength</div>
                <div className="font-mono text-lg font-semibold">
                  {result.averageStrengthMpa != null ? `${result.averageStrengthMpa.toFixed(2)} MPa` : '—'}
                </div>
              </div>
              <div className="rounded bg-slate-50 p-3">
                <div className="text-xs text-slate-500">Age at test</div>
                <div className="font-mono text-base font-semibold">{result.ageDays != null ? `${result.ageDays} days` : '—'}</div>
              </div>
              <div className="rounded bg-slate-50 p-3">
                <div className="text-xs text-slate-500">Min / Max</div>
                <div className="font-mono text-base font-semibold">
                  {result.minStrengthMpa ?? '—'} / {result.maxStrengthMpa ?? '—'} MPa
                </div>
              </div>
              <div className="rounded bg-slate-50 p-3">
                <div className="text-xs text-slate-500">Spread</div>
                <div className="font-mono text-base font-semibold">{result.spreadPct != null ? `${result.spreadPct}%` : '—'}</div>
              </div>
              <div className="rounded bg-slate-50 p-3">
                <div className="text-xs text-slate-500">Target check</div>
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

            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                <tr>
                  <th className="px-3 py-2">Cube ID</th>
                  <th className="px-3 py-2">Loaded area (mm²)</th>
                  <th className="px-3 py-2">Failure load (kN)</th>
                  <th className="px-3 py-2">Density (kg/m³)</th>
                  <th className="px-3 py-2">Strength (MPa)</th>
                  <th className="px-3 py-2">Failure mode</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {result.specimens.map((s, i) => (
                  <tr key={i}>
                    <td className="px-3 py-1.5 font-medium">{s.cubeId}</td>
                    <td className="px-3 py-1.5 font-mono">{s.loadedAreaMm2.toFixed(0)}</td>
                    <td className="px-3 py-1.5 font-mono">{s.failureLoadKn.toFixed(2)}</td>
                    <td className="px-3 py-1.5 font-mono">{s.densityKgM3 ?? '—'}</td>
                    <td className="px-3 py-1.5 font-mono font-semibold">{s.compressiveStrengthMpa.toFixed(2)}</td>
                    <td className="px-3 py-1.5">{s.failureMode}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  )
}
