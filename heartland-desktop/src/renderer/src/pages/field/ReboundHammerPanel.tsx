import { useState } from 'react'
import { Plus, Trash2 } from 'lucide-react'
import type { ReboundHammerRawInput, ReboundHammerResult, ReboundOrientation } from '@shared/field'
import { REBOUND_ORIENTATIONS, REBOUND_ORIENTATION_LABELS } from '@shared/field'
import { strOrNull } from '../../hooks'
import { NumInput, Alert, EmptyState, Field } from '../../components/ui'
import { useDraftAutosave } from '../../utils/testDrafts'

export const DEFAULT_REBOUND_INPUT: ReboundHammerRawInput = {
  concreteElementId: '',
  testLocationNote: '',
  hammerSerialNo: '',
  calibrationDate: null,
  orientation: 'HORIZONTAL',
  orientationCorrection: 0,
  readings: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0]
}

export function ReboundHammerPanel({
  initialInput,
  result,
  canEdit,
  busy,
  onSave
}: {
  initialInput: ReboundHammerRawInput | null
  result: ReboundHammerResult | null
  canEdit: boolean
  busy: boolean
  onSave: (input: ReboundHammerRawInput) => Promise<void>
}) {
  const init = initialInput ?? DEFAULT_REBOUND_INPUT
  const [concreteElementId, setConcreteElementId] = useState(init.concreteElementId)
  const [testLocationNote, setTestLocationNote] = useState(init.testLocationNote)
  const [hammerSerialNo, setHammerSerialNo] = useState(init.hammerSerialNo)
  const [calibrationDate, setCalibrationDate] = useState(init.calibrationDate ?? '')
  const [orientation, setOrientation] = useState<ReboundOrientation>(init.orientation)
  const [orientationCorrection, setOrientationCorrection] = useState(init.orientationCorrection)
  const [readings, setReadings] = useState<number[]>(init.readings)

  useDraftAutosave(
    () => ({
      concreteElementId,
      testLocationNote,
      hammerSerialNo,
      calibrationDate: strOrNull(calibrationDate),
      orientation,
      orientationCorrection,
      readings
    }),
    canEdit
  )

  return (
    <div className="space-y-5">
      <Alert kind="info">
        Rebound hammer readings measure concrete surface hardness (rebound number) only and are not equivalent to direct compressive-strength testing.
      </Alert>

      <div className="card space-y-4 p-4">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold text-slate-900">Element, equipment & rebound readings</h3>
          {canEdit && (
            <div className="flex gap-2">
              <button className="btn-secondary btn-sm" onClick={() => setReadings((p) => [...p, 40])}>
                <Plus className="h-3.5 w-3.5" /> Add reading
              </button>
              <button
                className="btn-primary btn-sm"
                disabled={busy}
                onClick={() =>
                  void onSave({
                    concreteElementId,
                    testLocationNote,
                    hammerSerialNo,
                    calibrationDate: strOrNull(calibrationDate),
                    orientation,
                    orientationCorrection,
                    readings
                  })
                }
              >
                Save raw measurements
              </button>
            </div>
          )}
        </div>

        <div className="grid grid-cols-3 gap-3">
          <Field label="Concrete element ID">
            <input className="input" disabled={!canEdit} value={concreteElementId} onChange={(e) => setConcreteElementId(e.target.value)} />
          </Field>
          <Field label="Location on element">
            <input className="input" disabled={!canEdit} value={testLocationNote} onChange={(e) => setTestLocationNote(e.target.value)} />
          </Field>
          <Field label="Hammer serial no.">
            <input className="input" disabled={!canEdit} value={hammerSerialNo} onChange={(e) => setHammerSerialNo(e.target.value)} />
          </Field>
        </div>

        <div className="grid grid-cols-3 gap-3">
          <Field label="Last anvil calibration date">
            <input className="input" type="date" disabled={!canEdit} value={calibrationDate} onChange={(e) => setCalibrationDate(e.target.value)} />
          </Field>
          <Field label="Impact orientation">
            <select className="input" disabled={!canEdit} value={orientation} onChange={(e) => setOrientation(e.target.value as ReboundOrientation)}>
              {REBOUND_ORIENTATIONS.map((o) => (
                <option key={o} value={o}>
                  {REBOUND_ORIENTATION_LABELS[o]}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Orientation correction (from manual)" hint="0 if horizontal or uncorrected">
            <NumInput allowNegative className="input" disabled={!canEdit} value={orientationCorrection} onChangeNumber={(n) => setOrientationCorrection(n)} />
          </Field>
        </div>

        <div>
          <div className="label mb-2">Individual rebound readings ({readings.length})</div>
          <div className="grid grid-cols-5 gap-2">
            {readings.map((r, idx) => (
              <div key={idx} className="flex items-center gap-1">
                <NumInput
                  className="input"
                  disabled={!canEdit}
                  value={r}
                  onChangeNumber={(n) => setReadings((p) => p.map((x, i) => (i === idx ? n : x)))}
                />
                {canEdit && readings.length > 1 && (
                  <button
                    className="btn-secondary btn-sm"
                    onClick={() => setReadings((p) => p.filter((_, i) => i !== idx))}
                    title="Remove"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="card p-4">
        <h3 className="mb-3 text-sm font-semibold text-slate-900">Calculated rebound summary</h3>
        {!result ? (
          <EmptyState title="No calculated results yet" hint="Save raw measurements and click Calculate." />
        ) : (
          <div className="space-y-3">
            <div className="grid grid-cols-6 gap-3">
              <div className="rounded bg-brand-50 p-3">
                <div className="text-xs text-brand-700">Corrected rebound</div>
                <div className="font-mono text-lg font-semibold">{result.correctedReboundNumber ?? '—'}</div>
              </div>
              <div className="rounded bg-slate-50 p-3">
                <div className="text-xs text-slate-500">Governing index</div>
                <div className="font-mono text-base font-semibold">{result.governingReboundIndex ?? '—'}</div>
              </div>
              <div className="rounded bg-slate-50 p-3">
                <div className="text-xs text-slate-500">Mean / Median</div>
                <div className="font-mono text-base font-semibold">
                  {result.rawMean ?? '—'} / {result.rawMedian ?? '—'}
                </div>
              </div>
              <div className="rounded bg-slate-50 p-3">
                <div className="text-xs text-slate-500">Min / Max</div>
                <div className="font-mono text-base font-semibold">
                  {result.minReading ?? '—'} / {result.maxReading ?? '—'}
                </div>
              </div>
              <div className="rounded bg-slate-50 p-3">
                <div className="text-xs text-slate-500">Std. dev.</div>
                <div className="font-mono text-base font-semibold">{result.stdDev ?? '—'}</div>
              </div>
              <div className="rounded bg-slate-50 p-3">
                <div className="text-xs text-slate-500">Outliers (&gt; ±6)</div>
                <div className="font-mono text-base font-semibold">{result.outlierCount}</div>
              </div>
            </div>
            <p className="text-xs text-slate-600">{result.disclaimer}</p>
          </div>
        )}
      </div>
    </div>
  )
}
