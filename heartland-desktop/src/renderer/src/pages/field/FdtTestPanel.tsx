import { useState } from 'react'
import type { FdtRawInput, FdtResult } from '@shared/field'
import { numOrNull, toStr } from '../../hooks'
import { EmptyState, Field } from '../../components/ui'

export const DEFAULT_FDT_INPUT: FdtRawInput = {
  sandBulkDensityMgM3: 1.4,
  coneCorrectionMassG: 500,
  initialSandPlusCylinderMassG: 6000,
  finalSandPlusCylinderMassG: 3400,
  wetExcavatedSoilMassG: 3150,
  moistureMode: 'OVEN_DRY',
  directMoisturePct: null,
  containerMassG: 20,
  wetSoilPlusContainerG: 132,
  drySoilPlusContainerG: 120,
  mddMgM3: 1.9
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
  const init = initialInput ?? DEFAULT_FDT_INPUT
  const [sandBulkDensityMgM3, setSandBulkDensityMgM3] = useState(init.sandBulkDensityMgM3)
  const [coneCorrectionMassG, setConeCorrectionMassG] = useState(init.coneCorrectionMassG)
  const [initialSandPlusCylinderMassG, setInitialSandPlusCylinderMassG] = useState(init.initialSandPlusCylinderMassG)
  const [finalSandPlusCylinderMassG, setFinalSandPlusCylinderMassG] = useState(init.finalSandPlusCylinderMassG)
  const [wetExcavatedSoilMassG, setWetExcavatedSoilMassG] = useState(init.wetExcavatedSoilMassG)
  const [moistureMode, setMoistureMode] = useState<'DIRECT' | 'OVEN_DRY'>(init.moistureMode)
  const [directMoisturePct, setDirectMoisturePct] = useState(toStr(init.directMoisturePct))
  const [containerMassG, setContainerMassG] = useState(toStr(init.containerMassG))
  const [wetSoilPlusContainerG, setWetSoilPlusContainerG] = useState(toStr(init.wetSoilPlusContainerG))
  const [drySoilPlusContainerG, setDrySoilPlusContainerG] = useState(toStr(init.drySoilPlusContainerG))
  const [mddMgM3, setMddMgM3] = useState(toStr(init.mddMgM3))

  return (
    <div className="space-y-5">
      <div className="card space-y-4 p-4">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold text-slate-900">Sand replacement measurements</h3>
          {canEdit && (
            <button
              className="btn-primary btn-sm"
              disabled={busy}
              onClick={() =>
                void onSave({
                  sandBulkDensityMgM3,
                  coneCorrectionMassG,
                  initialSandPlusCylinderMassG,
                  finalSandPlusCylinderMassG,
                  wetExcavatedSoilMassG,
                  moistureMode,
                  directMoisturePct: moistureMode === 'DIRECT' ? numOrNull(directMoisturePct) : null,
                  containerMassG: moistureMode === 'OVEN_DRY' ? numOrNull(containerMassG) : null,
                  wetSoilPlusContainerG: moistureMode === 'OVEN_DRY' ? numOrNull(wetSoilPlusContainerG) : null,
                  drySoilPlusContainerG: moistureMode === 'OVEN_DRY' ? numOrNull(drySoilPlusContainerG) : null,
                  mddMgM3: numOrNull(mddMgM3)
                })
              }
            >
              Save raw measurements
            </button>
          )}
        </div>

        <div className="grid grid-cols-3 gap-3">
          <Field label="Sand bulk density (Mg/m³)">
            <input className="input" type="number" step="any" min="0" disabled={!canEdit} value={sandBulkDensityMgM3} onChange={(e) => setSandBulkDensityMgM3(Number(e.target.value))} />
          </Field>
          <Field label="Cone correction mass (g)">
            <input className="input" type="number" step="any" min="0" disabled={!canEdit} value={coneCorrectionMassG} onChange={(e) => setConeCorrectionMassG(Number(e.target.value))} />
          </Field>
          <Field label="Reference MDD (Mg/m³, optional)">
            <input className="input" type="number" step="any" min="0" disabled={!canEdit} value={mddMgM3} onChange={(e) => setMddMgM3(e.target.value)} />
          </Field>
        </div>

        <div className="grid grid-cols-3 gap-3">
          <Field label="Initial sand + cylinder (g)">
            <input className="input" type="number" step="any" min="0" disabled={!canEdit} value={initialSandPlusCylinderMassG} onChange={(e) => setInitialSandPlusCylinderMassG(Number(e.target.value))} />
          </Field>
          <Field label="Final sand + cylinder (g)">
            <input className="input" type="number" step="any" min="0" disabled={!canEdit} value={finalSandPlusCylinderMassG} onChange={(e) => setFinalSandPlusCylinderMassG(Number(e.target.value))} />
          </Field>
          <Field label="Wet excavated soil mass (g)">
            <input className="input" type="number" step="any" min="0" disabled={!canEdit} value={wetExcavatedSoilMassG} onChange={(e) => setWetExcavatedSoilMassG(Number(e.target.value))} />
          </Field>
        </div>

        <div className="rounded-md border border-slate-200 bg-slate-50/70 p-3 space-y-3">
          <div className="flex items-center gap-4 text-sm">
            <span className="text-xs font-semibold uppercase text-slate-500">Moisture determination:</span>
            <label className="flex items-center gap-1.5">
              <input type="radio" disabled={!canEdit} checked={moistureMode === 'OVEN_DRY'} onChange={() => setMoistureMode('OVEN_DRY')} />
              Oven-dry tin masses
            </label>
            <label className="flex items-center gap-1.5">
              <input type="radio" disabled={!canEdit} checked={moistureMode === 'DIRECT'} onChange={() => setMoistureMode('DIRECT')} />
              Direct moisture (%)
            </label>
          </div>
          {moistureMode === 'DIRECT' ? (
            <Field label="Moisture content (%)">
              <input className="input w-48" type="number" step="any" min="0" disabled={!canEdit} value={directMoisturePct} onChange={(e) => setDirectMoisturePct(e.target.value)} />
            </Field>
          ) : (
            <div className="grid grid-cols-3 gap-3">
              <Field label="Container mass (g)">
                <input className="input" type="number" step="any" min="0" disabled={!canEdit} value={containerMassG} onChange={(e) => setContainerMassG(e.target.value)} />
              </Field>
              <Field label="Wet soil + container (g)">
                <input className="input" type="number" step="any" min="0" disabled={!canEdit} value={wetSoilPlusContainerG} onChange={(e) => setWetSoilPlusContainerG(e.target.value)} />
              </Field>
              <Field label="Dry soil + container (g)">
                <input className="input" type="number" step="any" min="0" disabled={!canEdit} value={drySoilPlusContainerG} onChange={(e) => setDrySoilPlusContainerG(e.target.value)} />
              </Field>
            </div>
          )}
        </div>
      </div>

      <div className="card p-4">
        <h3 className="mb-3 text-sm font-semibold text-slate-900">Calculated field density & compaction</h3>
        {!result ? (
          <EmptyState title="No calculated results yet" hint="Save raw measurements and click Calculate." />
        ) : (
          <div className="grid grid-cols-3 gap-3">
            <div className="rounded bg-brand-50 p-3">
              <div className="text-xs text-brand-700">Dry density</div>
              <div className="font-mono text-lg font-semibold">
                {result.dryDensityMgM3 != null ? `${result.dryDensityMgM3.toFixed(3)} Mg/m³` : '—'}
              </div>
            </div>
            <div className="rounded bg-brand-50 p-3">
              <div className="text-xs text-brand-700">% Compaction</div>
              <div className="font-mono text-lg font-semibold">
                {result.compactionPct != null ? `${result.compactionPct.toFixed(1)}%` : '—'}
              </div>
            </div>
            <div className="rounded bg-slate-50 p-3">
              <div className="text-xs text-slate-500">Wet density</div>
              <div className="font-mono text-base font-semibold">
                {result.wetDensityMgM3 != null ? `${result.wetDensityMgM3.toFixed(3)} Mg/m³` : '—'}
              </div>
            </div>
            <div className="rounded bg-slate-50 p-3">
              <div className="text-xs text-slate-500">Moisture content</div>
              <div className="font-mono text-base font-semibold">
                {result.moistureContentPct != null ? `${result.moistureContentPct.toFixed(1)}%` : '—'}
              </div>
            </div>
            <div className="rounded bg-slate-50 p-3">
              <div className="text-xs text-slate-500">Hole volume</div>
              <div className="font-mono text-base font-semibold">
                {result.holeVolumeCm3 != null ? `${result.holeVolumeCm3.toFixed(1)} cm³` : '—'}
              </div>
            </div>
            <div className="rounded bg-slate-50 p-3">
              <div className="text-xs text-slate-500">Sand in hole</div>
              <div className="font-mono text-base font-semibold">
                {result.sandInHoleMassG != null ? `${result.sandInHoleMassG.toFixed(1)} g` : '—'}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
