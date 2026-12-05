import { useEffect, useMemo, useState } from 'react'
import { ArrowLeft, ChevronDown, ChevronRight, FlaskConical, Loader2, MapPin, Plus, Search, Trash2 } from 'lucide-react'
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

export type SelectedTestChoice =
  | { kind: 'FIELD'; code: FieldTestTypeCode }
  | { kind: 'LAB'; code: ImplementedLabTestCode }

interface PositionDraft {
  key: string
  mode: 'new' | 'existing'
  locationName: string
  existingLocationId: string
  boreholeId: string
  existingSampleId: string
  depthFrom: string
  depthTo: string
  sampleRef: string
  sampleDesc: string
  testReference: string
}

const FIELD_DESCRIPTIONS: Record<FieldTestTypeCode, string> = {
  SPT: 'Borehole split-spoon blow counts and N-value bearing analysis',
  DCP: 'Dynamic cone penetration profile, CBR & allowable bearing capacity',
  FDT: 'Sand-replacement in-situ density & compaction verification',
  REBOUND_HAMMER: 'Non-destructive concrete surface rebound hardness'
}

const LAB_CATEGORY_ORDER: LabTestSubCategory[] = ['SOIL', 'CONCRETE', 'FINE_AGGREGATE', 'COARSE_AGGREGATE']

const LAB_SEARCH_SYNONYMS: Partial<Record<ImplementedLabTestCode, string>> = {
  SIEVE_ANALYSIS: 'particle size distribution psd gradation sieve soil',
  FA_SIEVE_ANALYSIS: 'particle size distribution psd gradation fine aggregate sand',
  CA_SIEVE_ANALYSIS: 'particle size distribution psd gradation coarse aggregate gravel stone'
}

function labDisplayLabel(code: ImplementedLabTestCode): string {
  if (code === 'SIEVE_ANALYSIS') return 'Sieve Analysis (Particle Size Distribution)'
  return LAB_TEST_LABELS[code]
}

function suggestNextPositionName(prevName: string, count: number): string {
  const trimmed = prevName.trim()
  const match = /^(.*?)(\d+)$/.exec(trimmed)
  if (match) {
    const prefix = match[1]
    const numStr = match[2]
    const nextNum = Number(numStr) + 1
    return `${prefix}${String(nextNum).padStart(numStr.length, '0')}`
  }
  return `TP-${String(count + 1).padStart(2, '0')}`
}

function makeDraft(index: number, overrides: Partial<PositionDraft> = {}): PositionDraft {
  return {
    key: `pos-${Date.now()}-${index}-${Math.random().toString(36).slice(2, 6)}`,
    mode: 'new',
    locationName: '',
    existingLocationId: '',
    boreholeId: '',
    existingSampleId: '',
    depthFrom: '',
    depthTo: '',
    sampleRef: '',
    sampleDesc: '',
    testReference: '',
    ...overrides
  }
}

export function AddProjectTestModal({
  projectId,
  projectLocation,
  initialChoice = null,
  onClose,
  onCreatedField,
  onCreatedLab,
  onCreatedMany
}: {
  projectId: number
  projectLocation: string
  initialChoice?: SelectedTestChoice | null
  onClose: () => void
  onCreatedField: (detail: FieldTestDetail) => void
  onCreatedLab: (detail: LabTestDetail) => void
  onCreatedMany?: (result: { kind: 'FIELD' | 'LAB'; firstId: number; count: number }) => void
}) {
  const { can } = useAuth()
  const toast = useToast()
  const canRegisterLoc = can('locations.register')
  const canRegisterSample = can('samples.register')

  const [choice, setChoice] = useState<SelectedTestChoice | null>(initialChoice)
  const [search, setSearch] = useState('')
  const [showAdvanced, setShowAdvanced] = useState(false)

  const [newSampleType, setNewSampleType] = useState<SampleType>('DISTURBED')
  const [standardEditionId, setStandardEditionId] = useState('')
  const [testDate, setTestDate] = useState(new Date().toISOString().slice(0, 10))
  const [notes, setNotes] = useState('')
  const [rows, setRows] = useState<PositionDraft[]>(() => [
    makeDraft(0, { locationName: initialChoice ? 'TP-01' : projectLocation || 'TP-01' })
  ])
  const [initializedDefaults, setInitializedDefaults] = useState(false)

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

  useEffect(() => {
    if (!refs || initializedDefaults) return
    const nextSuggestedLoc =
      refs.locations.length > 0
        ? suggestNextPositionName(refs.locations[refs.locations.length - 1].name, refs.locations.length)
        : projectLocation || 'TP-01'

    setRows([
      makeDraft(0, {
        mode:
          choice?.kind === 'FIELD'
            ? refs.locations.length > 0 && !initialChoice
              ? 'existing'
              : 'new'
            : refs.samples.length > 0 && !initialChoice
              ? 'existing'
              : 'new',
        locationName: initialChoice ? nextSuggestedLoc : projectLocation || 'TP-01',
        existingLocationId: refs.locations[0] ? String(refs.locations[0].id) : '',
        existingSampleId: refs.samples[0] ? String(refs.samples[0].id) : ''
      })
    ])
    setInitializedDefaults(true)
  }, [refs, initializedDefaults, initialChoice, projectLocation, choice?.kind])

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
        const syn = LAB_SEARCH_SYNONYMS[t] ?? ''
        return (
          labDisplayLabel(t).toLowerCase().includes(q) ||
          LAB_TEST_SUBCATEGORIES[t].toLowerCase().includes(q) ||
          LAB_SUBCATEGORY_LABELS[cat].toLowerCase().includes(q) ||
          syn.includes(q) ||
          t.toLowerCase().includes(q)
        )
      })
      return { cat, label: LAB_SUBCATEGORY_LABELS[cat], items }
    }).filter((g) => g.items.length > 0)
  }, [search])

  const updateRow = (key: string, patch: Partial<PositionDraft>) => {
    setRows((prev) => prev.map((r) => (r.key === key ? { ...r, ...patch } : r)))
  }

  const addRow = () => {
    setRows((prev) => {
      const last = prev[prev.length - 1]
      const suggestedName = suggestNextPositionName(last?.locationName || '', prev.length)
      return [
        ...prev,
        makeDraft(prev.length, {
          mode: 'new',
          locationName: suggestedName,
          existingLocationId: refs?.locations[0] ? String(refs.locations[0].id) : '',
          existingSampleId: refs?.samples[0] ? String(refs.samples[0].id) : ''
        })
      ]
    })
  }

  const addThreeTrialPits = () => {
    setRows((prev) => {
      const baseIndex = prev.length === 1 && !prev[0].locationName.trim() ? 0 : prev.length
      if (baseIndex === 0) {
        return [
          makeDraft(0, { mode: 'new', locationName: 'TP-01' }),
          makeDraft(1, { mode: 'new', locationName: 'TP-02' }),
          makeDraft(2, { mode: 'new', locationName: 'TP-03' })
        ]
      }
      let lastLabel = prev[prev.length - 1]?.locationName || `TP-${String(prev.length).padStart(2, '0')}`
      const additions: PositionDraft[] = []
      for (let i = 0; i < 3; i++) {
        const next = suggestNextPositionName(lastLabel, prev.length + i)
        lastLabel = next
        additions.push(makeDraft(prev.length + i, { mode: 'new', locationName: next }))
      }
      return [...prev, ...additions]
    })
  }

  const removeRow = (key: string) => {
    setRows((prev) => (prev.length > 1 ? prev.filter((r) => r.key !== key) : prev))
  }

  const handleSubmit = async () => {
    if (!choice || !refs) return
    if (!standardEditionId) {
      setErr('No verified testing standard found for this test.')
      return
    }
    setBusy(true)
    setErr(null)
    try {
      // Cache existing + newly registered location IDs by lowercase name so duplicate TP names reuse cleanly
      const locByName = new Map<string, number>()
      for (const l of refs.locations) {
        locByName.set(l.name.trim().toLowerCase(), l.id)
      }

      const resolveLocationId = async (rawName: string): Promise<number | null> => {
        const clean = rawName.trim()
        if (!clean) return null
        const existing = locByName.get(clean.toLowerCase())
        if (existing) return existing
        if (!canRegisterLoc) {
          throw new Error('Ask an Engineer or Director to register new site locations / trial pits first.')
        }
        const createdLoc = await call<LocationRecord>('locations:create', {
          projectId,
          name: clean,
          description: ''
        })
        locByName.set(clean.toLowerCase(), createdLoc.id)
        return createdLoc.id
      }

      if (choice.kind === 'FIELD') {
        const created: FieldTestDetail[] = []
        for (let idx = 0; idx < rows.length; idx++) {
          const row = rows[idx]
          let targetLocationId: number | null = null
          if (row.mode === 'existing' && row.existingLocationId) {
            targetLocationId = Number(row.existingLocationId)
          } else {
            targetLocationId = await resolveLocationId(row.locationName || projectLocation || `Point ${idx + 1}`)
          }
          if (!targetLocationId) {
            throw new Error(`Row ${idx + 1}: Please select or name a test point / location.`)
          }
          const detail = await call<FieldTestDetail>('field:create', {
            projectId,
            locationId: targetLocationId,
            boreholeId: row.mode === 'existing' ? numOrNull(row.boreholeId) : null,
            testTypeCode: choice.code,
            standardEditionId: Number(standardEditionId),
            testReference: row.testReference.trim(),
            testDate: strOrNull(testDate),
            notes: notes.trim()
          })
          created.push(detail)
        }

        if (created.length === 1) {
          toast('success', `${FIELD_TEST_LABELS[choice.code]} created (${created[0].testReference})`)
          onCreatedField(created[0])
        } else {
          toast('success', `Created ${created.length} ${FIELD_TEST_LABELS[choice.code]} test points`)
          if (onCreatedMany) onCreatedMany({ kind: 'FIELD', firstId: created[0].id, count: created.length })
          else onCreatedField(created[0])
        }
        return
      }

      // LAB TESTS (1 or N trial pits / test positions)
      const created: LabTestDetail[] = []
      for (let idx = 0; idx < rows.length; idx++) {
        const row = rows[idx]
        let targetSampleId: number | null = null
        if (row.mode === 'existing' && row.existingSampleId) {
          targetSampleId = Number(row.existingSampleId)
        } else {
          if (!canRegisterSample) {
            throw new Error('Ask a Technician or Director to register a sample in this project first.')
          }
          const resolvedLocId = row.locationName.trim() ? await resolveLocationId(row.locationName) : null
          const df = row.depthFrom.trim() ? Number(row.depthFrom) : null
          const dt = row.depthTo.trim() ? Number(row.depthTo) : null
          if (df != null && (!Number.isFinite(df) || df < 0)) {
            throw new Error(`Position ${idx + 1}: Depth From must be zero or positive.`)
          }
          if (dt != null && (!Number.isFinite(dt) || dt < 0 || (df != null && dt < df))) {
            throw new Error(`Position ${idx + 1}: Depth To cannot be less than Depth From.`)
          }
          const createdSample = await call<SampleRecord>('samples:create', {
            projectId,
            locationId: resolvedLocId,
            depthFromM: df,
            depthToM: dt,
            reference: row.sampleRef.trim(),
            sampleType: newSampleType,
            description: row.sampleDesc.trim()
          })
          targetSampleId = createdSample.id
        }

        const detail = await call<LabTestDetail>('lab:create', {
          projectId,
          sampleId: targetSampleId,
          testTypeCode: choice.code,
          standardEditionId: Number(standardEditionId),
          testReference: row.testReference.trim(),
          testDate: strOrNull(testDate),
          notes: notes.trim()
        })
        created.push(detail)
      }

      if (created.length === 1) {
        toast('success', `${LAB_TEST_LABELS[choice.code]} created (${created[0].testReference})`)
        onCreatedLab(created[0])
      } else {
        toast('success', `Created ${created.length} ${LAB_TEST_LABELS[choice.code]} test positions`)
        if (onCreatedMany) onCreatedMany({ kind: 'LAB', firstId: created[0].id, count: created.length })
        else onCreatedLab(created[0])
      }
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e))
      setBusy(false)
    }
  }

  return (
    <Modal
      wide
      title={choice ? (initialChoice ? 'Add Test Positions / Trial Pits' : 'Set up test & positions') : 'Add Test to Project'}
      onClose={onClose}
      footer={
        choice ? (
          <>
            {!initialChoice && (
              <button
                type="button"
                className="btn-secondary"
                onClick={() => {
                  setChoice(null)
                  setErr(null)
                }}
                disabled={busy}
              >
                <ArrowLeft className="h-4 w-4" /> Choose another test
              </button>
            )}
            {initialChoice && (
              <button type="button" className="btn-secondary" onClick={onClose} disabled={busy}>
                Cancel
              </button>
            )}
            <button type="button" className="btn-primary" onClick={() => void handleSubmit()} disabled={busy}>
              {busy && <Loader2 className="h-4 w-4 animate-spin" />}
              {rows.length > 1 ? `Create ${rows.length} Test Points` : 'Create & Enter Results'}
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
              placeholder="Search test name (e.g. Particle Size Distribution, Sieve, CBR, Atterberg, DCP, FDT)…"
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
                          {labDisplayLabel(code)}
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
                  {choice.kind === 'FIELD' ? FIELD_TEST_LABELS[choice.code] : labDisplayLabel(choice.code)}
                </div>
              </div>
            </div>
            {!initialChoice && (
              <button
                type="button"
                className="text-xs font-medium text-brand-700 hover:underline"
                onClick={() => {
                  setChoice(null)
                  setErr(null)
                }}
              >
                Change test
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="text-xs font-semibold uppercase tracking-wide text-slate-700">
                Test Positions / Trial Pits ({rows.length})
              </div>
              <p className="text-xs text-slate-500">
                Add one or more trial pits, chainages, boreholes, or sampling depths for this test.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button type="button" className="btn-secondary btn-sm" onClick={addThreeTrialPits}>
                <Plus className="h-3.5 w-3.5" /> Add 3 Trial Pits
              </button>
              <button type="button" className="btn-primary btn-sm" onClick={addRow}>
                <Plus className="h-3.5 w-3.5" /> Add Test Point
              </button>
            </div>
          </div>

          <datalist id="project-location-suggestions">
            {refs.locations.map((l) => (
              <option key={l.id} value={l.name} />
            ))}
          </datalist>

          <div className="max-h-[42vh] space-y-2.5 overflow-y-auto pr-1">
            {rows.map((row, idx) => {
              const boreholesAtLoc = refs.boreholes.filter(
                (b) => !row.existingLocationId || String(b.locationId) === row.existingLocationId
              )
              return (
                <div key={row.key} className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-700">Test Point #{idx + 1}</span>
                    <div className="flex items-center gap-2">
                      {((choice.kind === 'FIELD' && refs.locations.length > 0) ||
                        (choice.kind === 'LAB' && refs.samples.length > 0)) && (
                        <button
                          type="button"
                          className="text-xs font-medium text-brand-700 hover:underline"
                          onClick={() =>
                            updateRow(row.key, {
                              mode: row.mode === 'existing' ? 'new' : 'existing',
                              existingLocationId: refs.locations[0] ? String(refs.locations[0].id) : '',
                              existingSampleId: refs.samples[0] ? String(refs.samples[0].id) : ''
                            })
                          }
                        >
                          {row.mode === 'existing'
                            ? choice.kind === 'FIELD'
                              ? 'Enter new test point'
                              : 'Enter new trial pit / position'
                            : choice.kind === 'FIELD'
                              ? 'Pick existing location'
                              : 'Pick existing sample'}
                        </button>
                      )}
                      {rows.length > 1 && (
                        <button
                          type="button"
                          title="Remove this test point"
                          className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600"
                          onClick={() => removeRow(row.key)}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>

                  {choice.kind === 'FIELD' ? (
                    row.mode === 'existing' && refs.locations.length > 0 ? (
                      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                        <Field label="Site location *">
                          <select
                            className="input bg-white"
                            value={row.existingLocationId}
                            onChange={(e) => updateRow(row.key, { existingLocationId: e.target.value, boreholeId: '' })}
                          >
                            {refs.locations.map((l) => (
                              <option key={l.id} value={l.id}>
                                {l.name}
                              </option>
                            ))}
                          </select>
                        </Field>
                        {boreholesAtLoc.length > 0 && (
                          <Field label="Borehole (optional)">
                            <select
                              className="input bg-white"
                              value={row.boreholeId}
                              onChange={(e) => updateRow(row.key, { boreholeId: e.target.value })}
                            >
                              <option value="">Surface / No borehole</option>
                              {boreholesAtLoc.map((b) => (
                                <option key={b.id} value={b.id}>
                                  {b.reference} ({b.depthM} m)
                                </option>
                              ))}
                            </select>
                          </Field>
                        )}
                      </div>
                    ) : (
                      <Field label="Trial Pit / Chainage / Test Position *">
                        <input
                          className="input bg-white"
                          list="project-location-suggestions"
                          value={row.locationName}
                          onChange={(e) => updateRow(row.key, { locationName: e.target.value })}
                          placeholder="e.g. TP-01, CH 0+500, Abutment LHS"
                        />
                      </Field>
                    )
                  ) : row.mode === 'existing' && refs.samples.length > 0 ? (
                    <Field label="Existing project sample *">
                      <select
                        className="input bg-white"
                        value={row.existingSampleId}
                        onChange={(e) => updateRow(row.key, { existingSampleId: e.target.value })}
                      >
                        {refs.samples.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.reference}
                            {s.locationName ? ` — ${s.locationName}` : ''}
                            {s.depthFromM != null || s.depthToM != null
                              ? ` (${s.depthFromM ?? 0}–${s.depthToM ?? '?'} m)`
                              : ''}
                            {' — '}
                            {SAMPLE_TYPE_LABELS[s.sampleType]}
                          </option>
                        ))}
                      </select>
                    </Field>
                  ) : (
                    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-12">
                      <div className="sm:col-span-5">
                        <Field label="Trial Pit / Test Position *">
                          <input
                            className="input bg-white"
                            list="project-location-suggestions"
                            value={row.locationName}
                            onChange={(e) => updateRow(row.key, { locationName: e.target.value })}
                            placeholder="e.g. TP-01, BH-02, KM 1+200"
                          />
                        </Field>
                      </div>
                      <div className="sm:col-span-2">
                        <Field label="Depth From (m)">
                          <input
                            className="input bg-white font-mono"
                            type="number"
                            step="0.1"
                            min="0"
                            value={row.depthFrom}
                            onChange={(e) => updateRow(row.key, { depthFrom: e.target.value })}
                            placeholder="0.5"
                          />
                        </Field>
                      </div>
                      <div className="sm:col-span-2">
                        <Field label="Depth To (m)">
                          <input
                            className="input bg-white font-mono"
                            type="number"
                            step="0.1"
                            min="0"
                            value={row.depthTo}
                            onChange={(e) => updateRow(row.key, { depthTo: e.target.value })}
                            placeholder="1.5"
                          />
                        </Field>
                      </div>
                      <div className="sm:col-span-3">
                        <Field label="Material / Desc">
                          <input
                            className="input bg-white"
                            value={row.sampleDesc}
                            onChange={(e) => updateRow(row.key, { sampleDesc: e.target.value })}
                            placeholder="e.g. Silty gravel"
                          />
                        </Field>
                      </div>
                    </div>
                  )}
                </div>
              )
            })}
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label="Test date">
              <input className="input" type="date" value={testDate} onChange={(e) => setTestDate(e.target.value)} />
            </Field>
            {choice.kind === 'LAB' && rows.some((r) => r.mode === 'new') && (
              <Field label="Default sample type">
                <select
                  className="input"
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
            )}
          </div>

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
