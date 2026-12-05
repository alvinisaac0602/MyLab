import { useEffect, useMemo, useState } from 'react'
import { ArrowLeft, ChevronDown, ChevronRight, FlaskConical, Loader2, MapPin, Plus, Search } from 'lucide-react'
import type { FieldTestDetail, FieldTestTypeCode } from '@shared/field'
import { FIELD_TEST_LABELS, FIELD_TEST_TYPES } from '@shared/field'
import type { ImplementedLabTestCode, LabTestDetail, LabTestSubCategory, StandardEditionRecord } from '@shared/lab'
import { IMPLEMENTED_LAB_TESTS, LAB_SUBCATEGORY_LABELS, LAB_TEST_LABELS, LAB_TEST_SUBCATEGORIES } from '@shared/lab'
import { SAMPLE_TYPES, SAMPLE_TYPE_LABELS, type SampleType } from '@shared/projects'
import type { BoreholeRecord, LocationRecord, SampleRecord } from '@shared/types'
import { call } from '../../api'
import { useAuth } from '../../auth'
import { numOrNull, strOrNull, useAsync } from '../../hooks'
import { Alert, Field, Modal, Spinner, useToast } from '../../components/ui'

type SelectedTestChoice =
  | { kind: 'FIELD'; code: FieldTestTypeCode }
  | { kind: 'LAB'; code: ImplementedLabTestCode }

const FIELD_DESCRIPTIONS: Record<FieldTestTypeCode, string> = {
  SPT: 'Borehole split-spoon blow counts and N-value bearing analysis',
  DCP: 'Dynamic cone penetration profile, CBR & allowable bearing capacity',
  FDT: 'Sand-replacement in-situ density & compaction verification',
  REBOUND_HAMMER: 'Non-destructive concrete surface rebound hardness'
}

const LAB_CATEGORY_ORDER: LabTestSubCategory[] = ['SOIL', 'CONCRETE', 'FINE_AGGREGATE', 'COARSE_AGGREGATE']

export function AddProjectTestModal({
  projectId,
  projectLocation,
  onClose,
  onCreatedField,
  onCreatedLab
}: {
  projectId: number
  projectLocation: string
  onClose: () => void
  onCreatedField: (detail: FieldTestDetail) => void
  onCreatedLab: (detail: LabTestDetail) => void
}) {
  const { can } = useAuth()
  const toast = useToast()
  const canRegisterLoc = can('locations.register')
  const canRegisterSample = can('samples.register')

  const [choice, setChoice] = useState<SelectedTestChoice | null>(null)
  const [search, setSearch] = useState('')
  const [showAdvanced, setShowAdvanced] = useState(false)

  // Field details state
  const [locationId, setLocationId] = useState('')
  const [quickAddLoc, setQuickAddLoc] = useState(false)
  const [newLocationName, setNewLocationName] = useState(projectLocation || 'Site Location 1')
  const [boreholeId, setBoreholeId] = useState('')

  // Lab details state
  const [sampleId, setSampleId] = useState('')
  const [quickAddSample, setQuickAddSample] = useState(false)
  const [newSampleType, setNewSampleType] = useState<SampleType>('DISTURBED')
  const [newSampleRef, setNewSampleRef] = useState('')
  const [newSampleDesc, setNewSampleDesc] = useState('')

  // Common details
  const [standardEditionId, setStandardEditionId] = useState('')
  const [testDate, setTestDate] = useState(new Date().toISOString().slice(0, 10))
  const [testReference, setTestReference] = useState('')
  const [notes, setNotes] = useState('')
  const [err, setErr] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const { data: refs, error: loadErr } = useAsync(async () => {
    const [fieldStandards, labStandards, locations, boreholes, samples] = await Promise.all([
      call<StandardEditionRecord[]>('field:standards', {}),
      call<StandardEditionRecord[]>('lab:standards', {}),
      call<LocationRecord[]>('locations:list', { projectId }),
      call<BoreholeRecord[]>('boreholes:list', { projectId }),
      call<SampleRecord[]>('samples:list', { projectId })
    ])
    return {
      fieldStandards,
      labStandards,
      locations,
      boreholes,
      samples: samples.filter((s) => s.status !== 'DISPOSED')
    }
  }, [projectId])

  // Auto-select existing location / sample or default into quick-create when empty
  useEffect(() => {
    if (!refs) return
    if (refs.locations.length > 0) {
      if (!locationId && !quickAddLoc) setLocationId(String(refs.locations[0].id))
    } else if (canRegisterLoc) {
      setQuickAddLoc(true)
    }
    if (refs.samples.length > 0) {
      if (!sampleId && !quickAddSample) setSampleId(String(refs.samples[0].id))
    } else if (canRegisterSample) {
      setQuickAddSample(true)
    }
  }, [refs, locationId, quickAddLoc, sampleId, quickAddSample, canRegisterLoc, canRegisterSample])

  // Default sample type appropriately when choosing concrete vs aggregate vs soil
  useEffect(() => {
    if (!choice || choice.kind !== 'LAB') return
    const sub = LAB_TEST_SUBCATEGORIES[choice.code]
    if (sub === 'CONCRETE') setNewSampleType('CONCRETE_CUBE')
    else if (sub === 'FINE_AGGREGATE' || sub === 'COARSE_AGGREGATE') setNewSampleType('BULK')
    else setNewSampleType('DISTURBED')
  }, [choice])

  const matchingStandards = useMemo(() => {
    if (!choice || !refs) return []
    const pool = choice.kind === 'FIELD' ? refs.fieldStandards : refs.labStandards
    return pool.filter((s) => s.testTypeCode === choice.code && s.verificationStatus === 'VERIFIED')
  }, [choice, refs])

  useEffect(() => {
    if (!choice) {
      setStandardEditionId('')
      return
    }
    if (matchingStandards.length > 0 && !matchingStandards.some((s) => String(s.id) === standardEditionId)) {
      const preferred =
        choice.kind === 'LAB' && choice.code === 'CA_SPECIFIC_GRAVITY'
          ? (matchingStandards.find(
              (s) => (s.standardCode === 'BS EN 1097-6' && s.editionYear === '2013') || s.testMethod.includes('HEL/TF/2-B')
            ) ?? matchingStandards[0])
          : matchingStandards[0]
      setStandardEditionId(String(preferred.id))
    } else if (matchingStandards.length === 0) {
      setStandardEditionId('')
    }
  }, [choice, matchingStandards, standardEditionId])

  const filteredFieldTypes = useMemo(() => {
    const q = search.trim().toLowerCase()
    if (!q) return FIELD_TEST_TYPES
    return FIELD_TEST_TYPES.filter(
      (t) =>
        FIELD_TEST_LABELS[t].toLowerCase().includes(q) ||
        FIELD_DESCRIPTIONS[t].toLowerCase().includes(q) ||
        t.toLowerCase().includes(q)
    )
  }, [search])

  const filteredLabGroups = useMemo(() => {
    const q = search.trim().toLowerCase()
    return LAB_CATEGORY_ORDER.map((cat) => {
      const items = IMPLEMENTED_LAB_TESTS.filter((t) => {
        if (LAB_TEST_SUBCATEGORIES[t] !== cat) return false
        if (!q) return true
        return (
          LAB_TEST_LABELS[t].toLowerCase().includes(q) ||
          LAB_SUBCATEGORY_LABELS[cat].toLowerCase().includes(q) ||
          t.toLowerCase().includes(q)
        )
      })
      return { cat, label: LAB_SUBCATEGORY_LABELS[cat], items }
    }).filter((g) => g.items.length > 0)
  }, [search])

  const boreholesAtLoc = (refs?.boreholes ?? []).filter((b) => !locationId || String(b.locationId) === locationId)

  const handleSubmit = async () => {
    if (!choice) return
    if (!standardEditionId) {
      setErr('No verified testing standard found for this test.')
      return
    }
    setBusy(true)
    setErr(null)
    try {
      if (choice.kind === 'FIELD') {
        let targetLocationId = locationId ? Number(locationId) : null
        if (quickAddLoc || !targetLocationId) {
          if (!canRegisterLoc) {
            throw new Error('Ask an Engineer or Director to add a site location for this project first.')
          }
          const createdLoc = await call<LocationRecord>('locations:create', {
            projectId,
            name: newLocationName.trim() || projectLocation || 'Site Location 1',
            description: ''
          })
          targetLocationId = createdLoc.id
        }
        const created = await call<FieldTestDetail>('field:create', {
          projectId,
          locationId: targetLocationId,
          boreholeId: quickAddLoc ? null : numOrNull(boreholeId),
          testTypeCode: choice.code,
          standardEditionId: Number(standardEditionId),
          testReference: testReference.trim(),
          testDate: strOrNull(testDate),
          notes: notes.trim()
        })
        toast('success', `${FIELD_TEST_LABELS[choice.code]} created (${created.testReference})`)
        onCreatedField(created)
        return
      }

      // LAB TEST
      let targetSampleId = sampleId ? Number(sampleId) : null
      if (quickAddSample || !targetSampleId) {
        if (!canRegisterSample) {
          throw new Error('Ask a Technician or Director to register a sample in this project first.')
        }
        const createdSample = await call<SampleRecord>('samples:create', {
          projectId,
          reference: newSampleRef.trim(),
          sampleType: newSampleType,
          description: newSampleDesc.trim()
        })
        targetSampleId = createdSample.id
      }
      const created = await call<LabTestDetail>('lab:create', {
        projectId,
        sampleId: targetSampleId,
        testTypeCode: choice.code,
        standardEditionId: Number(standardEditionId),
        testReference: testReference.trim(),
        testDate: strOrNull(testDate),
        notes: notes.trim()
      })
      toast('success', `${LAB_TEST_LABELS[choice.code]} created (${created.testReference})`)
      onCreatedLab(created)
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e))
      setBusy(false)
    }
  }

  return (
    <Modal
      wide
      title={choice ? 'Set up new test' : 'Add Test to Project'}
      onClose={onClose}
      footer={
        choice ? (
          <>
            <button type="button" className="btn-secondary" onClick={() => { setChoice(null); setErr(null) }} disabled={busy}>
              <ArrowLeft className="h-4 w-4" /> Choose another test
            </button>
            <button type="button" className="btn-primary" onClick={() => void handleSubmit()} disabled={busy}>
              {busy && <Loader2 className="h-4 w-4 animate-spin" />} Create &amp; Enter Results
            </button>
          </>
        ) : (
          <button type="button" className="btn-secondary" onClick={onClose}>
            Cancel
          </button>
        )
      }
    >
      {loadErr ? (
        <Alert>{loadErr}</Alert>
      ) : !refs ? (
        <Spinner label="Loading available tests…" />
      ) : !choice ? (
        <div className="space-y-4">
          <div className="relative">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <input
              className="input pl-9"
              autoFocus
              placeholder="Search test name (e.g. DCP, Cube Crushing, CBR, FDT, Sieve, Atterberg)…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>

          <div className="max-h-[60vh] space-y-5 overflow-y-auto pr-1">
            {filteredFieldTypes.length > 0 && (
              <section className="space-y-2">
                <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-sky-700">
                  <MapPin className="h-3.5 w-3.5" /> Field Tests
                </div>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {filteredFieldTypes.map((code) => (
                    <button
                      key={code}
                      type="button"
                      onClick={() => {
                        setChoice({ kind: 'FIELD', code })
                        setErr(null)
                      }}
                      className="rounded-lg border border-slate-200 bg-white p-3 text-left transition-all hover:border-brand-400 hover:bg-brand-50/40 hover:shadow-xs"
                    >
                      <div className="text-sm font-semibold text-slate-900">{FIELD_TEST_LABELS[code]}</div>
                      <div className="mt-0.5 text-xs text-slate-500">{FIELD_DESCRIPTIONS[code]}</div>
                    </button>
                  ))}
                </div>
              </section>
            )}

            {filteredLabGroups.length > 0 && (
              <section className="space-y-3">
                <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-brand-700">
                  <FlaskConical className="h-3.5 w-3.5" /> Laboratory Tests
                </div>
                {filteredLabGroups.map((group) => (
                  <div key={group.cat} className="space-y-1.5">
                    <div className="text-xs font-semibold text-slate-600">{group.label}</div>
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      {group.items.map((code) => (
                        <button
                          key={code}
                          type="button"
                          onClick={() => {
                            setChoice({ kind: 'LAB', code })
                            setErr(null)
                          }}
                          className="rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-left text-sm font-medium text-slate-800 transition-all hover:border-brand-400 hover:bg-brand-50/40 hover:shadow-xs"
                        >
                          {LAB_TEST_LABELS[code]}
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
              </section>
            )}

            {filteredFieldTypes.length === 0 && filteredLabGroups.length === 0 && (
              <div className="py-8 text-center text-sm text-slate-500">
                No supported tests match &ldquo;{search}&rdquo;.
              </div>
            )}
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="flex items-center justify-between rounded-lg border border-brand-200 bg-brand-50/50 px-3.5 py-2.5">
            <div className="flex items-center gap-2.5">
              {choice.kind === 'FIELD' ? (
                <MapPin className="h-4 w-4 text-sky-700" />
              ) : (
                <FlaskConical className="h-4 w-4 text-brand-700" />
              )}
              <div>
                <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                  {choice.kind === 'FIELD' ? 'Field Test' : 'Laboratory Test'}
                </div>
                <div className="text-sm font-semibold text-slate-900">
                  {choice.kind === 'FIELD' ? FIELD_TEST_LABELS[choice.code] : LAB_TEST_LABELS[choice.code]}
                </div>
              </div>
            </div>
            <button
              type="button"
              className="text-xs font-medium text-brand-700 hover:underline"
              onClick={() => {
                setChoice(null)
                setErr(null)
              }}
            >
              Change
            </button>
          </div>

          {choice.kind === 'FIELD' ? (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <label className="label mb-0">Site Location *</label>
                {refs.locations.length > 0 && canRegisterLoc && (
                  <button
                    type="button"
                    className="inline-flex items-center gap-1 text-xs font-medium text-brand-700 hover:underline"
                    onClick={() => setQuickAddLoc((v) => !v)}
                  >
                    <Plus className="h-3 w-3" /> {quickAddLoc ? 'Use existing location' : 'Quick add location'}
                  </button>
                )}
              </div>

              {quickAddLoc || refs.locations.length === 0 ? (
                <div className="rounded-lg border border-slate-200 bg-slate-50/80 p-3">
                  <Field label="New site location name *" hint="Saved automatically with your test">
                    <input
                      className="input bg-white"
                      value={newLocationName}
                      onChange={(e) => setNewLocationName(e.target.value)}
                      placeholder="e.g. Abutment RHS or TP-01"
                    />
                  </Field>
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <select
                    className="input"
                    value={locationId}
                    onChange={(e) => {
                      setLocationId(e.target.value)
                      setBoreholeId('')
                    }}
                  >
                    {refs.locations.map((l) => (
                      <option key={l.id} value={l.id}>
                        {l.name}
                      </option>
                    ))}
                  </select>
                  {boreholesAtLoc.length > 0 && (
                    <select className="input" value={boreholeId} onChange={(e) => setBoreholeId(e.target.value)}>
                      <option value="">Surface / No borehole</option>
                      {boreholesAtLoc.map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.reference} ({b.depthM} m)
                        </option>
                      ))}
                    </select>
                  )}
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <label className="label mb-0">Material / Sample *</label>
                {refs.samples.length > 0 && canRegisterSample && (
                  <button
                    type="button"
                    className="inline-flex items-center gap-1 text-xs font-medium text-brand-700 hover:underline"
                    onClick={() => setQuickAddSample((v) => !v)}
                  >
                    <Plus className="h-3 w-3" /> {quickAddSample ? 'Select existing sample' : 'Quick register new sample'}
                  </button>
                )}
              </div>

              {quickAddSample || refs.samples.length === 0 ? (
                <div className="grid grid-cols-1 gap-3 rounded-lg border border-slate-200 bg-slate-50/80 p-3 sm:grid-cols-2">
                  <Field label="Sample type *">
                    <select
                      className="input bg-white"
                      value={newSampleType}
                      onChange={(e) => setNewSampleType(e.target.value as SampleType)}
                    >
                      {SAMPLE_TYPES.map((t) => (
                        <option key={t} value={t}>
                          {SAMPLE_TYPE_LABELS[t]}
                        </option>
                      ))}
                    </select>
                  </Field>
                  <Field label="Sample reference" hint="Leave blank to auto-number">
                    <input
                      className="input bg-white font-mono"
                      value={newSampleRef}
                      onChange={(e) => setNewSampleRef(e.target.value)}
                      placeholder="SMP-001"
                    />
                  </Field>
                  <div className="sm:col-span-2">
                    <Field label="Sample description (optional)">
                      <input
                        className="input bg-white"
                        value={newSampleDesc}
                        onChange={(e) => setNewSampleDesc(e.target.value)}
                        placeholder="e.g. Reddish brown silty gravel or Grade 25 cubes"
                      />
                    </Field>
                  </div>
                </div>
              ) : (
                <select className="input" value={sampleId} onChange={(e) => setSampleId(e.target.value)}>
                  {refs.samples.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.reference} — {SAMPLE_TYPE_LABELS[s.sampleType]}
                      {s.description ? ` (${s.description})` : ''}
                    </option>
                  ))}
                </select>
              )}
            </div>
          )}

          <Field label="Test date">
            <input className="input w-48" type="date" value={testDate} onChange={(e) => setTestDate(e.target.value)} />
          </Field>

          <div className="rounded-lg border border-slate-200 bg-slate-50/70">
            <button
              type="button"
              className="flex w-full items-center justify-between px-3.5 py-2 text-left text-xs font-semibold uppercase tracking-wide text-slate-600 hover:text-slate-900"
              onClick={() => setShowAdvanced((v) => !v)}
            >
              <span className="flex items-center gap-1.5">
                {showAdvanced ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
                Standard &amp; Reference Options
              </span>
              <span className="font-mono text-[11px] font-normal text-slate-500">
                {matchingStandards.find((s) => String(s.id) === standardEditionId)?.standardCode ?? 'Auto'}
              </span>
            </button>
            {showAdvanced && (
              <div className="space-y-3 border-t border-slate-200 p-3.5">
                <Field label="Standard & edition">
                  <select className="input bg-white" value={standardEditionId} onChange={(e) => setStandardEditionId(e.target.value)}>
                    {matchingStandards.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.standardCode}:{s.editionYear} — {s.testMethod}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label="Custom test reference" hint="Leave blank to auto-number">
                  <input
                    className="input bg-white font-mono"
                    value={testReference}
                    onChange={(e) => setTestReference(e.target.value)}
                    placeholder={choice.kind === 'FIELD' ? 'FT-0001' : 'LT-0001'}
                  />
                </Field>
                <Field label="Notes (optional)">
                  <textarea className="input bg-white" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} />
                </Field>
              </div>
            )}
          </div>

          {err && <Alert>{err}</Alert>}
        </div>
      )}
    </Modal>
  )
}
