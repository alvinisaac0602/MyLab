import { Link } from 'react-router-dom'
import { AlertTriangle, CheckCircle2, Clock, Package, Ruler, Scale, ShieldCheck, Wrench } from 'lucide-react'
import type { LabTestSummary } from '@shared/lab'
import { EQUIPMENT_CATEGORY_LABELS, type EquipmentComplianceFlag, type EquipmentRecord, type LabTestEquipmentRecord } from '@shared/qms'
import { call } from '../../api'
import { useAuth } from '../../auth'
import { useAsync } from '../../hooks'
import { Alert, EmptyState, Spinner, StatusBadge } from '../../components/ui'

const FLAG_META: Record<EquipmentComplianceFlag, { label: string; tone: 'green' | 'amber' | 'red' | 'slate' }> = {
  OK: { label: 'Ready / Calibrated', tone: 'green' },
  CALIBRATION_DUE_SOON: { label: 'Calibration Due Soon', tone: 'amber' },
  MISSING_CERTIFICATE: { label: 'Missing Certificate', tone: 'amber' },
  CALIBRATION_EXPIRED: { label: 'Calibration Expired', tone: 'red' },
  VERIFICATION_EXPIRED: { label: 'Verification Expired', tone: 'red' },
  OUT_OF_SERVICE: { label: 'Out of Service', tone: 'red' },
  RETIRED: { label: 'Retired', tone: 'slate' }
}

interface ProjectLinkedEquipmentItem {
  equipmentId: number
  equipmentCode: string
  name: string
  nextCalibrationDate: string | null
  complianceFlag: EquipmentComplianceFlag
  testRefs: string[]
}

export function ProjectEquipmentTab({ labTests }: { labTests: LabTestSummary[] }) {
  const { can } = useAuth()
  const canViewQms = can('qms.view')
  const canViewInventory = can('inventory.view')
  const canViewBalance = can('balance.view')
  const canViewVerif = can('equipverif.view')

  const testIdsKey = labTests.map((t) => t.id).join(',')

  const { data, error, loading } = useAsync(async () => {
    const linkedPerTest = await Promise.all(
      labTests.slice(0, 40).map(async (t) => {
        try {
          const items = await call<LabTestEquipmentRecord[]>('qms:equipment:labTestList', { id: t.id })
          return { testRef: t.testReference, items }
        } catch {
          return { testRef: t.testReference, items: [] as LabTestEquipmentRecord[] }
        }
      })
    )

    const map = new Map<number, ProjectLinkedEquipmentItem>()
    for (const entry of linkedPerTest) {
      for (const eq of entry.items) {
        const existing = map.get(eq.equipmentId)
        if (existing) {
          if (!existing.testRefs.includes(entry.testRef)) existing.testRefs.push(entry.testRef)
        } else {
          map.set(eq.equipmentId, {
            equipmentId: eq.equipmentId,
            equipmentCode: eq.equipmentCode,
            name: eq.name,
            nextCalibrationDate: eq.nextCalibrationDate,
            complianceFlag: eq.complianceFlag,
            testRefs: [entry.testRef]
          })
        }
      }
    }

    const allEquipment = canViewQms ? await call<EquipmentRecord[]>('qms:equipment:list', {}) : []
    return {
      linked: Array.from(map.values()),
      allEquipment: allEquipment.filter((e) => e.status !== 'RETIRED')
    }
  }, [testIdsKey, canViewQms])

  if (error) return <Alert>{error}</Alert>
  if (loading || !data) return <Spinner label="Loading equipment calibration & suitability status…" />

  const readyCount = data.allEquipment.filter((e) => e.complianceFlag === 'OK').length
  const dueCount = data.allEquipment.filter(
    (e) => e.complianceFlag === 'CALIBRATION_DUE_SOON' || e.complianceFlag === 'MISSING_CERTIFICATE'
  ).length
  const blockedCount = data.allEquipment.filter(
    (e) =>
      e.complianceFlag === 'CALIBRATION_EXPIRED' ||
      e.complianceFlag === 'VERIFICATION_EXPIRED' ||
      e.complianceFlag === 'OUT_OF_SERVICE'
  ).length

  return (
    <div className="space-y-5">
      {/* Linked Project Equipment */}
      <section className="card space-y-3 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">Equipment Linked to Project Tests</h2>
            <p className="text-xs text-slate-500">
              Open any laboratory test sheet to link balances, ovens, sieves, or compression machines used during testing.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {canViewQms && (
              <Link to="/quality" className="btn-secondary btn-sm">
                <ShieldCheck className="h-3.5 w-3.5" /> Full Calibration Register
              </Link>
            )}
            {canViewBalance && (
              <Link to="/balance-verification" className="btn-secondary btn-sm">
                <Scale className="h-3.5 w-3.5" /> Balance Checks
              </Link>
            )}
            {canViewVerif && (
              <Link to="/equipment-verification" className="btn-secondary btn-sm">
                <Ruler className="h-3.5 w-3.5" /> Dimensional Checks
              </Link>
            )}
            {canViewInventory && (
              <Link to="/inventory" className="btn-secondary btn-sm">
                <Package className="h-3.5 w-3.5" /> Inventory
              </Link>
            )}
          </div>
        </div>

        {data.linked.length === 0 ? (
          <EmptyState
            title="No equipment linked to this project's tests yet"
            hint="Inside any laboratory test sheet, expand Equipment Used to attach the apparatus used for that test."
          />
        ) : (
          <div className="divide-y divide-slate-100 rounded-lg border border-slate-200">
            {data.linked.map((eq) => {
              const meta = FLAG_META[eq.complianceFlag]
              return (
                <div key={eq.equipmentId} className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 text-sm">
                  <div>
                    <div className="font-medium text-slate-900">
                      <span className="font-mono text-xs font-semibold text-brand-700">{eq.equipmentCode}</span> · {eq.name}
                    </div>
                    <div className="text-xs text-slate-500">
                      Used on: <span className="font-mono">{eq.testRefs.join(', ')}</span>
                      {eq.nextCalibrationDate ? ` · Cal Due: ${eq.nextCalibrationDate}` : ''}
                    </div>
                  </div>
                  <StatusBadge tone={meta.tone}>{meta.label}</StatusBadge>
                </div>
              )
            })}
          </div>
        )}
      </section>

      {/* Lab Apparatus Readiness Summary */}
      {canViewQms && (
        <section className="space-y-3">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="card flex items-center justify-between p-3.5">
              <div>
                <div className="text-xs font-medium text-slate-500">Calibrated &amp; Ready</div>
                <div className="text-xl font-bold text-emerald-700">{readyCount}</div>
              </div>
              <CheckCircle2 className="h-6 w-6 text-emerald-500" />
            </div>
            <div className="card flex items-center justify-between p-3.5">
              <div>
                <div className="text-xs font-medium text-slate-500">Due Soon / Certificate Pending</div>
                <div className="text-xl font-bold text-amber-700">{dueCount}</div>
              </div>
              <Clock className="h-6 w-6 text-amber-500" />
            </div>
            <div className="card flex items-center justify-between p-3.5">
              <div>
                <div className="text-xs font-medium text-slate-500">Calibration Expired / Out of Service</div>
                <div className="text-xl font-bold text-rose-700">{blockedCount}</div>
              </div>
              <AlertTriangle className="h-6 w-6 text-rose-500" />
            </div>
          </div>

          {data.allEquipment.length > 0 && (
            <div className="card overflow-hidden">
              <div className="flex items-center gap-2 border-b border-slate-200 bg-slate-50/70 px-4 py-2.5 text-xs font-semibold uppercase tracking-wide text-slate-600">
                <Wrench className="h-3.5 w-3.5" /> Laboratory Equipment Readiness
              </div>
              <div className="max-h-80 overflow-y-auto">
                <table className="w-full text-left text-xs">
                  <thead className="sticky top-0 border-b border-slate-200 bg-white text-slate-500">
                    <tr>
                      <th className="px-4 py-2 font-semibold">Code</th>
                      <th className="px-4 py-2 font-semibold">Equipment</th>
                      <th className="px-4 py-2 font-semibold">Category</th>
                      <th className="px-4 py-2 font-semibold">Next Calibration</th>
                      <th className="px-4 py-2 font-semibold">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {data.allEquipment.map((eq) => {
                      const meta = FLAG_META[eq.complianceFlag]
                      return (
                        <tr key={eq.id} className="hover:bg-slate-50/70">
                          <td className="px-4 py-2 font-mono font-semibold text-brand-700">{eq.equipmentCode}</td>
                          <td className="px-4 py-2 font-medium text-slate-800">{eq.name}</td>
                          <td className="px-4 py-2 text-slate-500">{EQUIPMENT_CATEGORY_LABELS[eq.category]}</td>
                          <td className="px-4 py-2 font-mono text-slate-600">{eq.nextCalibrationDate ?? '—'}</td>
                          <td className="px-4 py-2">
                            <StatusBadge tone={meta.tone}>{meta.label}</StatusBadge>
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </section>
      )}
    </div>
  )
}
