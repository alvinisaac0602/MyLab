import { useState } from 'react'
import type { SptRawInput, SptResult } from '@shared/field'
import { numOrNull, toStr } from '../../hooks'
import { EmptyState, Field, StatusBadge } from '../../components/ui'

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
  crFactor: null
}

export function SptTestPanel({
  initialInput,
  result,
  canEdit,
  busy,
  onSave
}: {
  initialInput: SptRawInput | null
  result: SptResult | null
  canEdit: boolean
  busy: boolean
  onSave: (input: SptRawInput) => Promise<void>
}) {
  const init = initialInput ?? DEFAULT_SPT_INPUT
  const [depthFromM, setDepthFromM] = useState(init.depthFromM)
  const [seatingBlows, setSeatingBlows] = useState(init.seatingBlows)
  const [seatingPenetrationMm, setSeatingPenetrationMm] = useState(init.seatingPenetrationMm)
  const [increment1Blows, setIncrement1Blows] = useState(init.increment1Blows)
  const [increment1PenetrationMm, setIncrement1PenetrationMm] = useState(init.increment1PenetrationMm)
  const [increment2Blows, setIncrement2Blows] = useState(init.increment2Blows)
  const [increment2PenetrationMm, setIncrement2PenetrationMm] = useState(init.increment2PenetrationMm)
  const [groundwaterDepthM, setGroundwaterDepthM] = useState(toStr(init.groundwaterDepthM))
  const [soilDescription, setSoilDescription] = useState(init.soilDescription)
  const [hammerType, setHammerType] = useState(init.hammerType)
  const [energyRatioPct, setEnergyRatioPct] = useState(toStr(init.energyRatioPct))
  const [cbFactor, setCbFactor] = useState(toStr(init.cbFactor))
  const [csFactor, setCsFactor] = useState(toStr(init.csFactor))
  const [crFactor, setCrFactor] = useState(toStr(init.crFactor))

  return (
    <div className="space-y-5">
      <div className="card space-y-4 p-4">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold text-slate-900">SPT drive increments & equipment</h3>
          {canEdit && (
            <button
              className="btn-primary btn-sm"
              disabled={busy}
              onClick={() =>
                void onSave({
                  depthFromM,
                  seatingBlows,
                  seatingPenetrationMm,
                  increment1Blows,
                  increment1PenetrationMm,
                  increment2Blows,
                  increment2PenetrationMm,
                  groundwaterDepthM: numOrNull(groundwaterDepthM),
                  soilDescription,
                  hammerType,
                  energyRatioPct: numOrNull(energyRatioPct),
                  cbFactor: numOrNull(cbFactor),
                  csFactor: numOrNull(csFactor),
                  crFactor: numOrNull(crFactor)
                })
              }
            >
              Save raw measurements
            </button>
          )}
        </div>

        <div className="grid grid-cols-3 gap-3">
          <Field label="Test start depth (m)">
            <input className="input" type="number" step="any" min="0" disabled={!canEdit} value={depthFromM} onChange={(e) => setDepthFromM(Number(e.target.value))} />
          </Field>
          <Field label="Groundwater depth (m, optional)">
            <input className="input" type="number" step="any" min="0" disabled={!canEdit} value={groundwaterDepthM} onChange={(e) => setGroundwaterDepthM(e.target.value)} />
          </Field>
          <Field label="Hammer type">
            <input className="input" disabled={!canEdit} value={hammerType} onChange={(e) => setHammerType(e.target.value)} />
          </Field>
        </div>

        <div className="grid grid-cols-3 gap-4 rounded-md border border-slate-200 bg-slate-50/70 p-3">
          <div className="space-y-2">
            <div className="text-xs font-semibold uppercase text-slate-500">Seating drive (0–150 mm)</div>
            <Field label="Blows">
              <input className="input" type="number" min="0" disabled={!canEdit} value={seatingBlows} onChange={(e) => setSeatingBlows(Number(e.target.value))} />
            </Field>
            <Field label="Penetration (mm)">
              <input className="input" type="number" step="any" min="0" disabled={!canEdit} value={seatingPenetrationMm} onChange={(e) => setSeatingPenetrationMm(Number(e.target.value))} />
            </Field>
          </div>
          <div className="space-y-2">
            <div className="text-xs font-semibold uppercase text-slate-500">Test drive 1 (150–300 mm)</div>
            <Field label="Blows">
              <input className="input" type="number" min="0" disabled={!canEdit} value={increment1Blows} onChange={(e) => setIncrement1Blows(Number(e.target.value))} />
            </Field>
            <Field label="Penetration (mm)">
              <input className="input" type="number" step="any" min="0" disabled={!canEdit} value={increment1PenetrationMm} onChange={(e) => setIncrement1PenetrationMm(Number(e.target.value))} />
            </Field>
          </div>
          <div className="space-y-2">
            <div className="text-xs font-semibold uppercase text-slate-500">Test drive 2 (300–450 mm)</div>
            <Field label="Blows">
              <input className="input" type="number" min="0" disabled={!canEdit} value={increment2Blows} onChange={(e) => setIncrement2Blows(Number(e.target.value))} />
            </Field>
            <Field label="Penetration (mm)">
              <input className="input" type="number" step="any" min="0" disabled={!canEdit} value={increment2PenetrationMm} onChange={(e) => setIncrement2PenetrationMm(Number(e.target.value))} />
            </Field>
          </div>
        </div>

        <div className="grid grid-cols-4 gap-3">
          <Field label="Measured ER (%)" hint="Leave blank to omit N60">
            <input className="input" type="number" step="any" min="10" max="120" disabled={!canEdit} value={energyRatioPct} onChange={(e) => setEnergyRatioPct(e.target.value)} />
          </Field>
          <Field label="Borehole factor Cb">
            <input className="input" type="number" step="any" min="0.5" max="1.5" disabled={!canEdit} value={cbFactor} onChange={(e) => setCbFactor(e.target.value)} placeholder="1.0" />
          </Field>
          <Field label="Sampler factor Cs">
            <input className="input" type="number" step="any" min="0.5" max="1.5" disabled={!canEdit} value={csFactor} onChange={(e) => setCsFactor(e.target.value)} placeholder="1.0" />
          </Field>
          <Field label="Rod length factor Cr">
            <input className="input" type="number" step="any" min="0.5" max="1.5" disabled={!canEdit} value={crFactor} onChange={(e) => setCrFactor(e.target.value)} placeholder="1.0" />
          </Field>
        </div>

        <Field label="Soil description">
          <textarea className="input" rows={2} disabled={!canEdit} value={soilDescription} onChange={(e) => setSoilDescription(e.target.value)} />
        </Field>
      </div>

      <div className="card p-4">
        <h3 className="mb-3 text-sm font-semibold text-slate-900">Calculated SPT N-value</h3>
        {!result ? (
          <EmptyState title="No calculated results yet" hint="Save raw measurements and click Calculate." />
        ) : (
          <div className="space-y-3">
            <div className="grid grid-cols-5 gap-3">
              <div className="rounded bg-brand-50 p-3">
                <div className="text-xs text-brand-700">Measured N</div>
                <div className="font-mono text-lg font-semibold">
                  {result.measuredN ?? '—'} {result.refusal && <StatusBadge tone="red">Refusal</StatusBadge>}
                </div>
              </div>
              <div className="rounded bg-slate-50 p-3">
                <div className="text-xs text-slate-500">Corrected N60</div>
                <div className="font-mono text-lg font-semibold">{result.n60 != null ? result.n60 : 'Not applied'}</div>
              </div>
              <div className="rounded bg-slate-50 p-3">
                <div className="text-xs text-slate-500">Depth interval</div>
                <div className="font-mono text-base font-semibold">
                  {result.depthFromM.toFixed(2)}–{result.depthToM.toFixed(2)} m
                </div>
              </div>
              <div className="rounded bg-slate-50 p-3">
                <div className="text-xs text-slate-500">Test drive</div>
                <div className="font-mono text-base font-semibold">{result.testDrivePenetrationMm} mm</div>
              </div>
              <div className="rounded bg-slate-50 p-3">
                <div className="text-xs text-slate-500">Seating drive</div>
                <div className="font-mono text-base font-semibold">
                  {result.seatingBlows} blows / {result.seatingPenetrationMm} mm
                </div>
              </div>
            </div>
            <p className="text-xs text-slate-600">{result.correctionNote}</p>
          </div>
        )}
      </div>
    </div>
  )
}
