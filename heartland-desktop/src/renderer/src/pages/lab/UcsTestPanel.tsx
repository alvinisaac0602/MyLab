import { useState } from 'react'
import { Plus, Trash2 } from 'lucide-react'
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import type { UcsRawInput, UcsReadingInput, UcsResult } from '@shared/lab'
import { numOrNull, toStr } from '../../hooks'
import { EmptyState, Field } from '../../components/ui'

export const DEFAULT_UCS_INPUT: UcsRawInput = {
  specimenId: 'UCS-1',
  diameterMm: 38,
  heightMm: 76,
  loadUnit: 'N',
  bulkDensityMgM3: 1.95,
  moistureContentPct: 18,
  readings: [
    { deformationMm: 0, load: 0 },
    { deformationMm: 1.5, load: 110 },
    { deformationMm: 3.0, load: 205 },
    { deformationMm: 4.5, load: 245 },
    { deformationMm: 6.0, load: 220 }
  ]
}

export function UcsTestPanel({
  initialInput,
  result,
  canEdit,
  busy,
  onSave
}: {
  initialInput: UcsRawInput | null
  result: UcsResult | null
  canEdit: boolean
  busy: boolean
  onSave: (input: UcsRawInput) => Promise<void>
}) {
  const init = initialInput ?? DEFAULT_UCS_INPUT
  const [specimenId, setSpecimenId] = useState(init.specimenId)
  const [diameterMm, setDiameterMm] = useState(init.diameterMm)
  const [heightMm, setHeightMm] = useState(init.heightMm)
  const [loadUnit, setLoadUnit] = useState<'kN' | 'N'>(init.loadUnit)
  const [bulkDensityMgM3, setBulkDensityMgM3] = useState(toStr(init.bulkDensityMgM3))
  const [moistureContentPct, setMoistureContentPct] = useState(toStr(init.moistureContentPct))
  const [readings, setReadings] = useState<UcsReadingInput[]>(init.readings)

  const updateRow = (idx: number, patch: Partial<UcsReadingInput>) =>
    setReadings((p) => p.map((r, i) => (i === idx ? { ...r, ...patch } : r)))

  return (
    <div className="space-y-5">
      <div className="card space-y-4 p-4">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold text-slate-900">UCS specimen & axial load readings</h3>
          {canEdit && (
            <div className="flex gap-2">
              <button className="btn-secondary btn-sm" onClick={() => setReadings((p) => [...p, { deformationMm: 0, load: 0 }])}>
                <Plus className="h-3.5 w-3.5" /> Add reading
              </button>
              <button
                className="btn-primary btn-sm"
                disabled={busy}
                onClick={() =>
                  void onSave({
                    specimenId,
                    diameterMm,
                    heightMm,
                    loadUnit,
                    bulkDensityMgM3: numOrNull(bulkDensityMgM3),
                    moistureContentPct: numOrNull(moistureContentPct),
                    readings
                  })
                }
              >
                Save raw measurements
              </button>
            </div>
          )}
        </div>

        <div className="grid grid-cols-6 gap-3">
          <Field label="Specimen ID">
            <input className="input" disabled={!canEdit} value={specimenId} onChange={(e) => setSpecimenId(e.target.value)} />
          </Field>
          <Field label="Diameter (mm)">
            <input className="input" type="number" step="any" min="0" disabled={!canEdit} value={diameterMm} onChange={(e) => setDiameterMm(Number(e.target.value))} />
          </Field>
          <Field label="Height (mm)">
            <input className="input" type="number" step="any" min="0" disabled={!canEdit} value={heightMm} onChange={(e) => setHeightMm(Number(e.target.value))} />
          </Field>
          <Field label="Load unit">
            <select className="input" disabled={!canEdit} value={loadUnit} onChange={(e) => setLoadUnit(e.target.value as 'kN' | 'N')}>
              <option value="N">N</option>
              <option value="kN">kN</option>
            </select>
          </Field>
          <Field label="Bulk density (Mg/m³)">
            <input className="input" type="number" step="any" min="0" disabled={!canEdit} value={bulkDensityMgM3} onChange={(e) => setBulkDensityMgM3(e.target.value)} />
          </Field>
          <Field label="Moisture (%)">
            <input className="input" type="number" step="any" min="0" disabled={!canEdit} value={moistureContentPct} onChange={(e) => setMoistureContentPct(e.target.value)} />
          </Field>
        </div>

        <table className="w-full text-left text-sm">
          <thead className="bg-slate-50 text-xs uppercase text-slate-500">
            <tr>
              <th className="px-3 py-2">Axial deformation (mm)</th>
              <th className="px-3 py-2">Axial load ({loadUnit})</th>
              <th className="px-3 py-2" />
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {readings.map((r, idx) => (
              <tr key={idx}>
                <td className="px-3 py-1.5">
                  <input className="input w-40" type="number" step="any" min="0" disabled={!canEdit} value={r.deformationMm} onChange={(e) => updateRow(idx, { deformationMm: Number(e.target.value) })} />
                </td>
                <td className="px-3 py-1.5">
                  <input className="input w-40" type="number" step="any" min="0" disabled={!canEdit} value={r.load} onChange={(e) => updateRow(idx, { load: Number(e.target.value) })} />
                </td>
                <td className="px-3 py-1.5 text-right">
                  {canEdit && readings.length > 2 && (
                    <button className="btn-secondary btn-sm" onClick={() => setReadings((p) => p.filter((_, i) => i !== idx))}>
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
        <h3 className="mb-3 text-sm font-semibold text-slate-900">UCS results & stress-strain curve</h3>
        {!result ? (
          <EmptyState title="No calculated results yet" hint="Save raw measurements and click Calculate." />
        ) : (
          <div className="space-y-4">
            <div className="grid grid-cols-5 gap-3">
              <div className="rounded bg-brand-50 p-3">
                <div className="text-xs text-brand-700">Peak strength (qu)</div>
                <div className="font-mono text-lg font-semibold">
                  {result.peakStrengthKpa != null ? `${result.peakStrengthKpa.toFixed(1)} kPa` : '—'}
                </div>
              </div>
              <div className="rounded bg-brand-50 p-3">
                <div className="text-xs text-brand-700">Undrained shear (cu)</div>
                <div className="font-mono text-lg font-semibold">
                  {result.undrainedShearStrengthKpa != null ? `${result.undrainedShearStrengthKpa.toFixed(1)} kPa` : '—'}
                </div>
              </div>
              <div className="rounded bg-slate-50 p-3">
                <div className="text-xs text-slate-500">Strain at failure</div>
                <div className="font-mono text-base font-semibold">
                  {result.strainAtFailurePct != null ? `${result.strainAtFailurePct.toFixed(2)}%` : '—'}
                </div>
              </div>
              <div className="rounded bg-slate-50 p-3">
                <div className="text-xs text-slate-500">Initial area</div>
                <div className="font-mono text-base font-semibold">{result.initialAreaMm2} mm²</div>
              </div>
              <div className="rounded bg-slate-50 p-3">
                <div className="text-xs text-slate-500">H / D ratio</div>
                <div className="font-mono text-base font-semibold">{result.hToDRatio}</div>
              </div>
            </div>

            {result.curve.length >= 2 && (
              <div className="h-64 rounded border border-slate-200 p-3">
                <ResponsiveContainer>
                  <LineChart data={result.curve} margin={{ top: 10, right: 20, bottom: 20, left: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis dataKey="axialStrainPct" type="number" tick={{ fontSize: 11 }} label={{ value: 'Axial strain (%)', position: 'insideBottom', offset: -10, fontSize: 11 }} />
                    <YAxis tick={{ fontSize: 11 }} label={{ value: 'Stress (kPa)', angle: -90, position: 'insideLeft', fontSize: 11 }} />
                    <Tooltip />
                    <Line type="monotone" dataKey="stressKpa" name="Axial stress (kPa)" stroke="#2f6fd6" strokeWidth={2} dot={{ r: 3 }} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
