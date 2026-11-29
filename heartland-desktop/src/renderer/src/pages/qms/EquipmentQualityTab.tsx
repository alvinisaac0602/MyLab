import { useState } from 'react'
import { AlertTriangle, CheckCircle2, ExternalLink, Plus, Wrench } from 'lucide-react'
import {
  EQUIPMENT_CATEGORIES,
  EQUIPMENT_CATEGORY_LABELS,
  EQUIPMENT_CONDITIONS,
  EQUIPMENT_RESTRICTION_MODES,
  EQUIPMENT_STATUSES,
  EQUIPMENT_STATUS_LABELS,
  type EquipmentCategory,
  type EquipmentComplianceFlag,
  type EquipmentCondition,
  type EquipmentDetail,
  type EquipmentRecord,
  type EquipmentRestrictionMode,
  type EquipmentStatus,
  type QmsDocumentSummary
} from '@shared/qms'
import { LAB_TEST_LABELS, LAB_TEST_TYPES } from '@shared/lab'
import { call } from '../../api'
import { useAuth } from '../../auth'
import { useAsync } from '../../hooks'
import { DataTable } from '../../components/DataTable'
import { Alert, Field, Modal, Spinner, StatusBadge, fmtDate, useToast } from '../../components/ui'

const FLAG_TONE: Record<EquipmentComplianceFlag, 'green' | 'amber' | 'red' | 'slate'> = {
  OK: 'green',
  CALIBRATION_DUE_SOON: 'amber',
  CALIBRATION_EXPIRED: 'red',
  VERIFICATION_EXPIRED: 'red',
  MISSING_CERTIFICATE: 'amber',
  OUT_OF_SERVICE: 'red',
  RETIRED: 'slate'
}

export function EquipmentQualityTab() {
  const { can } = useAuth()
  const canManage = can('qms.equipment.manage')

  const [category, setCategory] = useState('')
  const [status, setStatus] = useState('')
  const [showCreate, setShowCreate] = useState(false)
  const [selectedId, setSelectedId] = useState<number | null>(null)

  const {
    data: items,
    loading,
    error,
    reload
  } = useAsync(
    () =>
      call<EquipmentRecord[]>('qms:equipment:list', {
        category: (category as EquipmentCategory) || undefined,
        status: (status as EquipmentStatus) || undefined
      }),
    [category, status]
  )

  return (
    <div className="space-y-4">
      <div className="card flex flex-wrap items-end justify-between gap-3 p-3.5">
        <div className="flex flex-wrap gap-3">
          <div>
            <label className="label">Equipment Category</label>
            <select className="input w-64" value={category} onChange={(e) => setCategory(e.target.value)}>
              <option value="">All categories</option>
              {EQUIPMENT_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {EQUIPMENT_CATEGORY_LABELS[c]}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="label">Status</label>
            <select className="input w-48" value={status} onChange={(e) => setStatus(e.target.value)}>
              <option value="">All statuses</option>
              {EQUIPMENT_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {EQUIPMENT_STATUS_LABELS[s]}
                </option>
              ))}
            </select>
          </div>
        </div>
        {canManage && (
          <button className="btn-primary btn-sm" onClick={() => setShowCreate(true)}>
            <Plus className="h-3.5 w-3.5" /> Register equipment
          </button>
        )}
      </div>

      {error && <Alert>{error}</Alert>}
      {loading && !items ? (
        <Spinner />
      ) : (
        <DataTable
          rows={items ?? []}
          rowKey={(e) => e.id}
          searchText={(e) => `${e.equipmentCode} ${e.name} ${e.serialNumber} ${e.manufacturer} ${e.location}`}
          emptyTitle="No equipment registered"
          emptyHint="Register balances, compression machines, sieves, ovens, CBR frames, Proctor moulds and environmental loggers."
          columns={[
            {
              key: 'code',
              header: 'Equipment ID',
              sortValue: (e) => e.equipmentCode,
              render: (e) => <span className="font-mono text-xs font-semibold text-brand-700">{e.equipmentCode}</span>
            },
            {
              key: 'name',
              header: 'Equipment',
              sortValue: (e) => e.name,
              render: (e) => (
                <div>
                  <div className="font-medium text-slate-900">{e.name}</div>
                  <div className="text-xs text-slate-500">
                    {EQUIPMENT_CATEGORY_LABELS[e.category]} {e.location ? `· ${e.location}` : ''}
                  </div>
                </div>
              )
            },
            {
              key: 'cal',
              header: 'Calibration Due',
              sortValue: (e) => e.nextCalibrationDate ?? '9999',
              render: (e) => (
                <div className="text-xs">
                  <div className="font-mono text-slate-800">{e.nextCalibrationDate ?? 'Not set'}</div>
                  <div className="text-slate-400">
                    {e.hasCalibrationCertificate ? 'Cert on file' : 'No cert'} · Rule: {e.restrictionMode}
                  </div>
                </div>
              )
            },
            {
              key: 'status',
              header: 'Suitability',
              sortValue: (e) => e.complianceFlag,
              render: (e) => (
                <div className="space-y-1">
                  <StatusBadge tone={FLAG_TONE[e.complianceFlag]}>{e.complianceFlag.replace(/_/g, ' ')}</StatusBadge>
                  {e.openIncidentCount > 0 && (
                    <div className="text-[11px] font-semibold text-red-700">
                      {e.openIncidentCount} incident review(s) pending
                    </div>
                  )}
                </div>
              )
            },
            {
              key: 'actions',
              header: '',
              render: (e) => (
                <button className="btn-secondary btn-sm" onClick={() => setSelectedId(e.id)}>
                  <Wrench className="h-3.5 w-3.5" /> Manage
                </button>
              )
            }
          ]}
        />
      )}

      {showCreate && (
        <EquipmentFormModal
          onClose={() => setShowCreate(false)}
          onSaved={(id) => {
            setShowCreate(false)
            setSelectedId(id)
            reload()
          }}
        />
      )}

      {selectedId != null && (
        <EquipmentDetailModal
          equipmentId={selectedId}
          canManage={canManage}
          onClose={() => {
            setSelectedId(null)
            reload()
          }}
        />
      )}
    </div>
  )
}

function EquipmentFormModal({
  initial,
  onClose,
  onSaved
}: {
  initial?: EquipmentDetail
  onClose: () => void
  onSaved: (id: number) => void
}) {
  const toast = useToast()
  const { data: docs } = useAsync(() => call<QmsDocumentSummary[]>('qms:documents:list', {}), [])
  const [equipmentCode, setEquipmentCode] = useState(initial?.equipmentCode ?? '')
  const [name, setName] = useState(initial?.name ?? '')
  const [category, setCategory] = useState<EquipmentCategory>(initial?.category ?? 'WEIGHING_BALANCE')
  const [manufacturer, setManufacturer] = useState(initial?.manufacturer ?? '')
  const [model, setModel] = useState(initial?.model ?? '')
  const [serialNumber, setSerialNumber] = useState(initial?.serialNumber ?? '')
  const [location, setLocation] = useState(initial?.location ?? '')
  const [dateAcquired, setDateAcquired] = useState(initial?.dateAcquired ?? '')
  const [commissioningDate, setCommissioningDate] = useState(initial?.commissioningDate ?? '')
  const [measurementRange, setMeasurementRange] = useState(initial?.measurementRange ?? '')
  const [accuracySpec, setAccuracySpec] = useState(initial?.accuracySpec ?? '')
  const [calInterval, setCalInterval] = useState(initial?.calibrationIntervalDays != null ? String(initial.calibrationIntervalDays) : '365')
  const [nextCal, setNextCal] = useState(initial?.nextCalibrationDate ?? '')
  const [verInterval, setVerInterval] = useState(initial?.verificationIntervalDays != null ? String(initial.verificationIntervalDays) : '90')
  const [nextVer, setNextVer] = useState(initial?.nextVerificationDate ?? '')
  const [condition, setCondition] = useState<EquipmentCondition>(initial?.condition ?? 'GOOD')
  const [status, setStatus] = useState<EquipmentStatus>(initial?.status ?? 'IN_SERVICE')
  const [restrictionMode, setRestrictionMode] = useState<EquipmentRestrictionMode>(initial?.restrictionMode ?? 'WARN')
  const [opDocId, setOpDocId] = useState(initial?.operatingInstructionsDocId ? String(initial.operatingInstructionsDocId) : '')
  const [applicableTestTypes, setApplicableTestTypes] = useState<string[]>(initial?.applicableTestTypes ?? [])
  const [notes, setNotes] = useState(initial?.notes ?? '')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)

  const toggleTestType = (code: string) =>
    setApplicableTestTypes((prev) => (prev.includes(code) ? prev.filter((x) => x !== code) : [...prev, code]))

  const submit = async () => {
    setBusy(true)
    setErr(null)
    try {
      const payload = {
        ...(initial ? { id: initial.id } : {}),
        equipmentCode,
        name,
        category,
        manufacturer,
        model,
        serialNumber,
        location,
        dateAcquired: dateAcquired || null,
        commissioningDate: commissioningDate || null,
        measurementRange,
        accuracySpec,
        calibrationIntervalDays: calInterval ? Number(calInterval) : null,
        nextCalibrationDate: nextCal || null,
        verificationIntervalDays: verInterval ? Number(verInterval) : null,
        nextVerificationDate: nextVer || null,
        condition,
        status,
        restrictionMode,
        operatingInstructionsDocId: opDocId ? Number(opDocId) : null,
        applicableTestTypes,
        notes
      }
      const saved = await call<EquipmentDetail>(initial ? 'qms:equipment:update' : 'qms:equipment:create', payload)
      toast('success', initial ? 'Equipment updated' : `Registered ${saved.equipmentCode}`)
      onSaved(saved.id)
    } catch (e) {
      setErr((e as Error).message)
      setBusy(false)
    }
  }

  return (
    <Modal
      title={initial ? `Edit Equipment — ${initial.equipmentCode}` : 'Register Laboratory Equipment'}
      wide
      onClose={onClose}
      footer={
        <>
          <button className="btn-secondary" onClick={onClose}>
            Cancel
          </button>
          <button className="btn-primary" disabled={busy || !equipmentCode.trim() || !name.trim()} onClick={submit}>
            {initial ? 'Save changes' : 'Register equipment'}
          </button>
        </>
      }
    >
      <div className="space-y-3 text-xs">
        <div className="grid grid-cols-3 gap-3">
          <Field label="Equipment ID">
            <input className="input" placeholder="e.g. EQ-BAL-01" value={equipmentCode} onChange={(e) => setEquipmentCode(e.target.value)} />
          </Field>
          <Field label="Equipment Name" >
            <input className="input" placeholder="e.g. Digital Balance 30 kg" value={name} onChange={(e) => setName(e.target.value)} />
          </Field>
          <Field label="Category">
            <select className="input" value={category} onChange={(e) => setCategory(e.target.value as EquipmentCategory)}>
              {EQUIPMENT_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {EQUIPMENT_CATEGORY_LABELS[c]}
                </option>
              ))}
            </select>
          </Field>
        </div>
        <div className="grid grid-cols-4 gap-3">
          <Field label="Manufacturer">
            <input className="input" value={manufacturer} onChange={(e) => setManufacturer(e.target.value)} />
          </Field>
          <Field label="Model">
            <input className="input" value={model} onChange={(e) => setModel(e.target.value)} />
          </Field>
          <Field label="Serial Number">
            <input className="input" value={serialNumber} onChange={(e) => setSerialNumber(e.target.value)} />
          </Field>
          <Field label="Location / Bench">
            <input className="input" value={location} onChange={(e) => setLocation(e.target.value)} />
          </Field>
        </div>
        <div className="grid grid-cols-4 gap-3">
          <Field label="Date Acquired">
            <input className="input" type="date" value={dateAcquired} onChange={(e) => setDateAcquired(e.target.value)} />
          </Field>
          <Field label="Commissioning Date">
            <input className="input" type="date" value={commissioningDate} onChange={(e) => setCommissioningDate(e.target.value)} />
          </Field>
          <Field label="Measurement Range">
            <input className="input" placeholder="e.g. 0–2000 kN" value={measurementRange} onChange={(e) => setMeasurementRange(e.target.value)} />
          </Field>
          <Field label="Accuracy / Resolution">
            <input className="input" placeholder="e.g. ±0.1 g / Class 1" value={accuracySpec} onChange={(e) => setAccuracySpec(e.target.value)} />
          </Field>
        </div>
        <div className="grid grid-cols-4 gap-3">
          <Field label="Cal. Interval (days)">
            <input className="input" type="number" min="1" value={calInterval} onChange={(e) => setCalInterval(e.target.value)} />
          </Field>
          <Field label="Next Calibration Due">
            <input className="input" type="date" value={nextCal} onChange={(e) => setNextCal(e.target.value)} />
          </Field>
          <Field label="Verif. Interval (days)">
            <input className="input" type="number" min="1" value={verInterval} onChange={(e) => setVerInterval(e.target.value)} />
          </Field>
          <Field label="Next Verification Due">
            <input className="input" type="date" value={nextVer} onChange={(e) => setNextVer(e.target.value)} />
          </Field>
        </div>
        <div className="grid grid-cols-4 gap-3">
          <Field label="Condition">
            <select className="input" value={condition} onChange={(e) => setCondition(e.target.value as EquipmentCondition)}>
              {EQUIPMENT_CONDITIONS.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Status">
            <select className="input" value={status} onChange={(e) => setStatus(e.target.value as EquipmentStatus)}>
              {EQUIPMENT_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {EQUIPMENT_STATUS_LABELS[s]}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Test Restriction Rule">
            <select className="input" value={restrictionMode} onChange={(e) => setRestrictionMode(e.target.value as EquipmentRestrictionMode)}>
              {EQUIPMENT_RESTRICTION_MODES.map((m) => (
                <option key={m} value={m}>
                  {m === 'BLOCK' ? 'BLOCK expired use' : 'WARN on expired use'}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Operating Instruction Doc">
            <select className="input" value={opDocId} onChange={(e) => setOpDocId(e.target.value)}>
              <option value="">None linked</option>
              {(docs ?? []).map((d) => (
                <option key={d.id} value={d.id}>
                  {d.documentNumber} — {d.title}
                </option>
              ))}
            </select>
          </Field>
        </div>
        <div>
          <span className="label">Applicable Lab Tests (optional filter)</span>
          <div className="flex max-h-24 flex-wrap gap-1.5 overflow-y-auto rounded border border-slate-200 p-2">
            {LAB_TEST_TYPES.map((t) => (
              <label key={t} className="inline-flex cursor-pointer items-center gap-1 rounded bg-slate-100 px-2 py-0.5 text-[11px]">
                <input
                  type="checkbox"
                  checked={applicableTestTypes.includes(t)}
                  onChange={() => toggleTestType(t)}
                />
                {LAB_TEST_LABELS[t]}
              </label>
            ))}
          </div>
        </div>
        <Field label="Notes">
          <textarea className="input" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} />
        </Field>
        {err && <Alert>{err}</Alert>}
      </div>
    </Modal>
  )
}

function EquipmentDetailModal({
  equipmentId,
  canManage,
  onClose
}: {
  equipmentId: number
  canManage: boolean
  onClose: () => void
}) {
  const toast = useToast()
  const { data: eq, loading, error, reload } = useAsync(
    () => call<EquipmentDetail>('qms:equipment:get', { id: equipmentId }),
    [equipmentId]
  )
  const [subTab, setSubTab] = useState<'cal' | 'ver' | 'maint' | 'inc'>('cal')
  const [editing, setEditing] = useState(false)
  const [busy, setBusy] = useState(false)

  // Calibration form
  const [calDate, setCalDate] = useState(new Date().toISOString().slice(0, 10))
  const [calDue, setCalDue] = useState('')
  const [calProvider, setCalProvider] = useState('')
  const [calCertNo, setCalCertNo] = useState('')
  const [calResult, setCalResult] = useState<'PASS' | 'PASS_WITH_ADJUSTMENT' | 'FAIL'>('PASS')
  const [calTrace, setCalTrace] = useState('')

  // Verification form
  const [verDate, setVerDate] = useState(new Date().toISOString().slice(0, 10))
  const [verMethod, setVerMethod] = useState('')
  const [verStd, setVerStd] = useState('')
  const [verResult, setVerResult] = useState<'PASS' | 'FAIL'>('PASS')
  const [verNotes, setVerNotes] = useState('')

  // Maintenance form
  const [mType, setMType] = useState<'PREVENTIVE' | 'CORRECTIVE' | 'SERVICING'>('PREVENTIVE')
  const [mDate, setMDate] = useState(new Date().toISOString().slice(0, 10))
  const [mBy, setMBy] = useState('')
  const [mDesc, setMDesc] = useState('')

  // Incident form & impact review
  const [incDate, setIncDate] = useState(new Date().toISOString().slice(0, 10))
  const [incDesc, setIncDesc] = useState('')
  const [incOos, setIncOos] = useState(true)
  const [incFrom, setIncFrom] = useState('')
  const [incTo, setIncTo] = useState('')
  const [reviewNotes, setReviewNotes] = useState<Record<number, string>>({})
  const [reviewStatus, setReviewStatus] = useState<Record<number, 'NO_IMPACT' | 'RETEST_REQUIRED' | 'CLOSED'>>({})

  const addCal = async (attachFile: boolean) => {
    setBusy(true)
    try {
      await call('qms:equipment:addCalibration', {
        equipmentId,
        calibrationDate: calDate,
        dueDate: calDue || null,
        provider: calProvider,
        certificateNumber: calCertNo,
        result: calResult,
        traceabilityNotes: calTrace,
        attachFile
      })
      toast('success', 'Calibration record saved')
      setCalProvider('')
      setCalCertNo('')
      reload()
    } catch (e) {
      toast('error', (e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const addVer = async () => {
    setBusy(true)
    try {
      await call('qms:equipment:addVerification', {
        equipmentId,
        verificationDate: verDate,
        methodReference: verMethod,
        referenceStandard: verStd,
        result: verResult,
        notes: verNotes
      })
      toast('success', 'Verification check recorded')
      setVerMethod('')
      setVerNotes('')
      reload()
    } catch (e) {
      toast('error', (e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const addMaint = async () => {
    setBusy(true)
    try {
      await call('qms:equipment:addMaintenance', {
        equipmentId,
        maintenanceType: mType,
        maintenanceDate: mDate,
        performedBy: mBy,
        description: mDesc
      })
      toast('success', 'Maintenance record logged')
      setMDesc('')
      reload()
    } catch (e) {
      toast('error', (e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const reportIncident = async () => {
    setBusy(true)
    try {
      await call('qms:equipment:reportIncident', {
        equipmentId,
        reportedDate: incDate,
        description: incDesc,
        takenOutOfService: incOos,
        affectedFromDate: incFrom || null,
        affectedToDate: incTo || null
      })
      toast('success', 'Equipment incident logged (historical tests preserved for impact review)')
      setIncDesc('')
      reload()
    } catch (e) {
      toast('error', (e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const saveIncidentReview = async (incidentId: number) => {
    setBusy(true)
    try {
      await call('qms:equipment:reviewIncident', {
        incidentId,
        impactReviewStatus: reviewStatus[incidentId] ?? 'NO_IMPACT',
        impactAssessmentNotes: reviewNotes[incidentId] ?? ''
      })
      toast('success', 'Impact assessment saved')
      reload()
    } catch (e) {
      toast('error', (e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal title={eq ? `${eq.equipmentCode} — ${eq.name}` : 'Equipment Record'} wide onClose={onClose}>
      {loading && !eq && <Spinner />}
      {error && <Alert>{error}</Alert>}
      {eq && (
        <div className="space-y-4 text-xs">
          {eq.warnings.length > 0 && (
            <Alert kind={eq.complianceFlag === 'CALIBRATION_DUE_SOON' ? 'warning' : 'error'}>
              {eq.warnings.join(' · ')}
            </Alert>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 rounded border border-slate-200 bg-slate-50 p-3">
            <div className="grid flex-1 grid-cols-3 gap-2">
              <div>
                <span className="text-slate-500">Serial / Model:</span>{' '}
                <span className="font-medium text-slate-900">{eq.serialNumber || '—'} / {eq.model || '—'}</span>
              </div>
              <div>
                <span className="text-slate-500">Status:</span>{' '}
                <StatusBadge tone={FLAG_TONE[eq.complianceFlag]}>{EQUIPMENT_STATUS_LABELS[eq.status]}</StatusBadge>
              </div>
              <div>
                <span className="text-slate-500">Range / Accuracy:</span>{' '}
                <span className="font-medium text-slate-900">{eq.measurementRange || '—'} ({eq.accuracySpec || '—'})</span>
              </div>
            </div>
            {canManage && (
              <button className="btn-secondary btn-sm" onClick={() => setEditing(true)}>
                Edit equipment
              </button>
            )}
          </div>

          <div className="flex gap-1 border-b border-slate-200">
            {(
              [
                ['cal', `Calibrations (${eq.calibrations.length})`],
                ['ver', `Verifications (${eq.verifications.length})`],
                ['maint', `Maintenance (${eq.maintenance.length})`],
                ['inc', `Incidents & Impact (${eq.incidents.length})`]
              ] as const
            ).map(([k, lbl]) => (
              <button
                key={k}
                onClick={() => setSubTab(k)}
                className={`border-b-2 px-3 py-2 text-xs font-medium ${
                  subTab === k ? 'border-brand-600 text-brand-700' : 'border-transparent text-slate-500 hover:text-slate-800'
                }`}
              >
                {lbl}
              </button>
            ))}
          </div>

          {subTab === 'cal' && (
            <div className="space-y-3">
              {canManage && (
                <div className="space-y-2 rounded border border-slate-200 bg-slate-50 p-3">
                  <div className="font-semibold text-slate-800">Record Calibration Certificate</div>
                  <div className="grid grid-cols-4 gap-2">
                    <Field label="Calibration Date">
                      <input className="input" type="date" value={calDate} onChange={(e) => setCalDate(e.target.value)} />
                    </Field>
                    <Field label="Next Due (blank = auto)">
                      <input className="input" type="date" value={calDue} onChange={(e) => setCalDue(e.target.value)} />
                    </Field>
                    <Field label="Provider (e.g. UNBS)">
                      <input className="input" value={calProvider} onChange={(e) => setCalProvider(e.target.value)} />
                    </Field>
                    <Field label="Certificate No.">
                      <input className="input" value={calCertNo} onChange={(e) => setCalCertNo(e.target.value)} />
                    </Field>
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    <Field label="Result">
                      <select className="input" value={calResult} onChange={(e) => setCalResult(e.target.value as 'PASS' | 'PASS_WITH_ADJUSTMENT' | 'FAIL')}>
                        <option value="PASS">PASS</option>
                        <option value="PASS_WITH_ADJUSTMENT">PASS WITH ADJUSTMENT</option>
                        <option value="FAIL">FAIL (takes out of service)</option>
                      </select>
                    </Field>
                    <Field label="Traceability / Uncertainty Notes">
                      <input className="input" value={calTrace} onChange={(e) => setCalTrace(e.target.value)} />
                    </Field>
                    <div className="flex items-end gap-1.5">
                      <button
                        className="btn-secondary btn-sm"
                        disabled={busy || !calProvider.trim() || !calCertNo.trim()}
                        onClick={() => void addCal(false)}
                      >
                        Save (no file)
                      </button>
                      <button
                        className="btn-primary btn-sm"
                        disabled={busy || !calProvider.trim() || !calCertNo.trim()}
                        onClick={() => void addCal(true)}
                      >
                        Save &amp; attach cert
                      </button>
                    </div>
                  </div>
                </div>
              )}
              {eq.calibrations.length === 0 ? (
                <div className="py-4 text-center text-slate-400">No calibration certificates recorded yet.</div>
              ) : (
                <ul className="divide-y divide-slate-200 rounded border border-slate-200">
                  {eq.calibrations.map((c) => (
                    <li key={c.id} className="flex items-center justify-between px-3 py-2">
                      <div>
                        <span className="font-mono font-semibold text-slate-900">{c.certificateNumber}</span> · {c.provider} · {c.calibrationDate}
                        {c.dueDate && <span className="text-slate-500"> (Due {c.dueDate})</span>}
                        {c.traceabilityNotes && <div className="text-slate-500">{c.traceabilityNotes}</div>}
                      </div>
                      <div className="flex items-center gap-2">
                        <StatusBadge tone={c.result === 'FAIL' ? 'red' : 'green'}>{c.result}</StatusBadge>
                        {c.fileName && (
                          <button
                            className="btn-secondary btn-sm"
                            onClick={() => void call('qms:equipment:openCalibrationCert', { id: c.id })}
                          >
                            <ExternalLink className="h-3 w-3" /> Cert
                          </button>
                        )}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}

          {subTab === 'ver' && (
            <div className="space-y-3">
              {canManage && (
                <div className="space-y-2 rounded border border-slate-200 bg-slate-50 p-3">
                  <div className="font-semibold text-slate-800">Record Intermediate Verification Check</div>
                  <div className="grid grid-cols-4 gap-2">
                    <Field label="Verification Date">
                      <input className="input" type="date" value={verDate} onChange={(e) => setVerDate(e.target.value)} />
                    </Field>
                    <Field label="Method / SOP Ref">
                      <input className="input" placeholder="e.g. Check-weight 500g" value={verMethod} onChange={(e) => setVerMethod(e.target.value)} />
                    </Field>
                    <Field label="Reference Weight / Standard">
                      <input className="input" value={verStd} onChange={(e) => setVerStd(e.target.value)} />
                    </Field>
                    <Field label="Result">
                      <select className="input" value={verResult} onChange={(e) => setVerResult(e.target.value as 'PASS' | 'FAIL')}>
                        <option value="PASS">PASS</option>
                        <option value="FAIL">FAIL</option>
                      </select>
                    </Field>
                  </div>
                  <div className="flex items-end gap-2">
                    <div className="flex-1">
                      <Field label="Verification Observations">
                        <input className="input" value={verNotes} onChange={(e) => setVerNotes(e.target.value)} />
                      </Field>
                    </div>
                    <button className="btn-primary btn-sm" disabled={busy || !verMethod.trim()} onClick={() => void addVer()}>
                      Save verification
                    </button>
                  </div>
                </div>
              )}
              <ul className="divide-y divide-slate-200 rounded border border-slate-200">
                {eq.verifications.map((v) => (
                  <li key={v.id} className="flex items-center justify-between px-3 py-2">
                    <div>
                      <span className="font-medium text-slate-900">{v.verificationDate}</span> · {v.methodReference} ({v.referenceStandard || '—'})
                      <div className="text-slate-500">{v.notes || '—'}</div>
                    </div>
                    <StatusBadge tone={v.result === 'PASS' ? 'green' : 'red'}>{v.result}</StatusBadge>
                  </li>
                ))}
                {eq.verifications.length === 0 && (
                  <li className="py-4 text-center text-slate-400">No verification checks recorded yet.</li>
                )}
              </ul>
            </div>
          )}

          {subTab === 'maint' && (
            <div className="space-y-3">
              {canManage && (
                <div className="space-y-2 rounded border border-slate-200 bg-slate-50 p-3">
                  <div className="font-semibold text-slate-800">Log Maintenance / Servicing</div>
                  <div className="grid grid-cols-3 gap-2">
                    <Field label="Type">
                      <select className="input" value={mType} onChange={(e) => setMType(e.target.value as 'PREVENTIVE' | 'CORRECTIVE' | 'SERVICING')}>
                        <option value="PREVENTIVE">PREVENTIVE</option>
                        <option value="CORRECTIVE">CORRECTIVE</option>
                        <option value="SERVICING">SERVICING</option>
                      </select>
                    </Field>
                    <Field label="Date">
                      <input className="input" type="date" value={mDate} onChange={(e) => setMDate(e.target.value)} />
                    </Field>
                    <Field label="Performed By">
                      <input className="input" value={mBy} onChange={(e) => setMBy(e.target.value)} />
                    </Field>
                  </div>
                  <div className="flex items-end gap-2">
                    <div className="flex-1">
                      <Field label="Description">
                        <input className="input" value={mDesc} onChange={(e) => setMDesc(e.target.value)} />
                      </Field>
                    </div>
                    <button className="btn-primary btn-sm" disabled={busy || !mBy.trim() || mDesc.trim().length < 3} onClick={() => void addMaint()}>
                      Log maintenance
                    </button>
                  </div>
                </div>
              )}
              <ul className="divide-y divide-slate-200 rounded border border-slate-200">
                {eq.maintenance.map((m) => (
                  <li key={m.id} className="flex items-center justify-between px-3 py-2">
                    <div>
                      <span className="font-semibold text-slate-900">{m.maintenanceType}</span> · {m.maintenanceDate} · {m.performedBy}
                      <div className="text-slate-600">{m.description}</div>
                    </div>
                    <StatusBadge tone={m.status === 'COMPLETED' ? 'green' : 'amber'}>{m.status}</StatusBadge>
                  </li>
                ))}
                {eq.maintenance.length === 0 && (
                  <li className="py-4 text-center text-slate-400">No maintenance logs recorded.</li>
                )}
              </ul>
            </div>
          )}

          {subTab === 'inc' && (
            <div className="space-y-3">
              <div className="space-y-2 rounded border border-amber-200 bg-amber-50/50 p-3">
                <div className="flex items-center gap-1.5 font-semibold text-amber-900">
                  <AlertTriangle className="h-4 w-4" /> Report Equipment Failure / Out-of-Tolerance Event
                </div>
                <p className="text-[11px] text-amber-800">
                  Reporting a failure never automatically invalidates historical test results; it identifies potentially affected tests for documented engineering impact review.
                </p>
                <div className="grid grid-cols-3 gap-2">
                  <Field label="Reported Date">
                    <input className="input" type="date" value={incDate} onChange={(e) => setIncDate(e.target.value)} />
                  </Field>
                  <Field label="Suspected Window From">
                    <input className="input" type="date" value={incFrom} onChange={(e) => setIncFrom(e.target.value)} />
                  </Field>
                  <Field label="Suspected Window To">
                    <input className="input" type="date" value={incTo} onChange={(e) => setIncTo(e.target.value)} />
                  </Field>
                </div>
                <div className="flex items-end gap-3">
                  <div className="flex-1">
                    <Field label="Failure / Malfunction Description">
                      <input className="input" value={incDesc} onChange={(e) => setIncDesc(e.target.value)} />
                    </Field>
                  </div>
                  <label className="mb-2 flex items-center gap-1.5 text-xs font-medium text-slate-800">
                    <input type="checkbox" checked={incOos} onChange={(e) => setIncOos(e.target.checked)} />
                    Take Out of Service
                  </label>
                  <button
                    className="btn-primary btn-sm"
                    disabled={busy || incDesc.trim().length < 5}
                    onClick={() => void reportIncident()}
                  >
                    Report failure
                  </button>
                </div>
              </div>

              {eq.incidents.map((inc) => (
                <div key={inc.id} className="space-y-2 rounded border border-slate-200 bg-white p-3">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-slate-900">
                      Reported {inc.reportedDate} by {inc.reportedByName ?? 'Unknown'}
                    </span>
                    <StatusBadge tone={inc.impactReviewStatus === 'PENDING_REVIEW' ? 'red' : 'green'}>
                      {inc.impactReviewStatus.replace(/_/g, ' ')}
                    </StatusBadge>
                  </div>
                  <p className="text-slate-700">{inc.description}</p>
                  <div className="text-[11px] text-slate-500">
                    Affected tests linked to this equipment ({inc.affectedTests.length}):{' '}
                    {inc.affectedTests.length > 0
                      ? inc.affectedTests.map((t) => `${t.testReference} (${t.status})`).join(', ')
                      : 'None recorded in date window'}
                  </div>
                  {canManage && inc.impactReviewStatus === 'PENDING_REVIEW' && (
                    <div className="grid grid-cols-12 items-end gap-2 rounded bg-slate-50 p-2">
                      <div className="col-span-3">
                        <Field label="Impact Decision">
                          <select
                            className="input"
                            value={reviewStatus[inc.id] ?? 'NO_IMPACT'}
                            onChange={(e) =>
                              setReviewStatus((p) => ({
                                ...p,
                                [inc.id]: e.target.value as 'NO_IMPACT' | 'RETEST_REQUIRED' | 'CLOSED'
                              }))
                            }
                          >
                            <option value="NO_IMPACT">NO IMPACT ON RESULTS</option>
                            <option value="RETEST_REQUIRED">RETEST REQUIRED</option>
                            <option value="CLOSED">CLOSED</option>
                          </select>
                        </Field>
                      </div>
                      <div className="col-span-7">
                        <Field label="Engineering Impact Review Notes">
                          <input
                            className="input"
                            value={reviewNotes[inc.id] ?? ''}
                            onChange={(e) => setReviewNotes((p) => ({ ...p, [inc.id]: e.target.value }))}
                          />
                        </Field>
                      </div>
                      <div className="col-span-2">
                        <button
                          className="btn-primary btn-sm w-full"
                          disabled={busy || (reviewNotes[inc.id] ?? '').trim().length < 3}
                          onClick={() => void saveIncidentReview(inc.id)}
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" /> Record
                        </button>
                      </div>
                    </div>
                  )}
                  {inc.impactAssessmentNotes && (
                    <div className="text-[11px] text-emerald-800">
                      Impact review ({inc.reviewedByName ?? 'Unknown'} · {fmtDate(inc.reviewedAt)}): {inc.impactAssessmentNotes}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}

          {editing && (
            <EquipmentFormModal
              initial={eq}
              onClose={() => setEditing(false)}
              onSaved={() => {
                setEditing(false)
                reload()
              }}
            />
          )}
        </div>
      )}
    </Modal>
  )
}
