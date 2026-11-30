import { useEffect, useState } from 'react'
import { Loader2 } from 'lucide-react'
import type { ImplementedLabTestCode, LabTestDetail, LabTestSubCategory, StandardEditionRecord } from '@shared/lab'
import { IMPLEMENTED_LAB_TESTS, LAB_SUBCATEGORY_LABELS, LAB_TEST_LABELS, LAB_TEST_SUBCATEGORIES } from '@shared/lab'
import type { ProjectSummary, SampleRecord } from '@shared/types'
import { call } from '../../api'
import { strOrNull, useAsync } from '../../hooks'
import { Alert, Field, Modal, Spinner, useToast } from '../../components/ui'

export function LabTestCreateModal({
  fixedProjectId,
  initialSubCategory,
  initialTestTypeCode,
  initialSampleId,
  onClose,
  onCreated
}: {
  fixedProjectId?: number
  initialSubCategory?: LabTestSubCategory
  initialTestTypeCode?: ImplementedLabTestCode
  initialSampleId?: number
  onClose: () => void
  onCreated: (detail: LabTestDetail) => void
}) {
  const toast = useToast()

  const { data: projects } = useAsync(
    async () =>
      fixedProjectId
        ? []
        : (await call<ProjectSummary[]>('projects:list', { includeArchived: false })).filter((p) => p.status !== 'ARCHIVED'),
    [fixedProjectId]
  )
  const { data: standards, error: stdErr } = useAsync(
    () => call<StandardEditionRecord[]>('lab:standards', {}),
    []
  )

  const [projectId, setProjectId] = useState<string>(fixedProjectId ? String(fixedProjectId) : '')
  const activePid = projectId ? Number(projectId) : null

  const { data: samples } = useAsync(
    async () => {
      if (!activePid) return [] as SampleRecord[]
      const list = await call<SampleRecord[]>('samples:list', { projectId: activePid })
      return list.filter((s) => s.status !== 'DISPOSED')
    },
    [activePid]
  )

  const [sampleId, setSampleId] = useState(initialSampleId ? String(initialSampleId) : '')
  const [subCategory, setSubCategory] = useState<'ALL' | LabTestSubCategory>(
    () => initialSubCategory ?? (initialTestTypeCode ? LAB_TEST_SUBCATEGORIES[initialTestTypeCode] : 'ALL')
  )
  const [testTypeCode, setTestTypeCode] = useState<ImplementedLabTestCode>(
    () =>
      initialTestTypeCode ??
      (initialSubCategory
        ? (IMPLEMENTED_LAB_TESTS.find((t) => LAB_TEST_SUBCATEGORIES[t] === initialSubCategory) ?? 'SIEVE_ANALYSIS')
        : 'SIEVE_ANALYSIS')
  )

  const filteredTestTypes =
    subCategory === 'ALL'
      ? IMPLEMENTED_LAB_TESTS
      : IMPLEMENTED_LAB_TESTS.filter((t) => LAB_TEST_SUBCATEGORIES[t] === subCategory)

  const handleCategoryChange = (next: 'ALL' | LabTestSubCategory) => {
    setSubCategory(next)
    if (next !== 'ALL' && LAB_TEST_SUBCATEGORIES[testTypeCode] !== next) {
      const first = IMPLEMENTED_LAB_TESTS.find((t) => LAB_TEST_SUBCATEGORIES[t] === next)
      if (first) setTestTypeCode(first)
    }
  }
  const [standardEditionId, setStandardEditionId] = useState('')
  const [testReference, setTestReference] = useState('')
  const [testDate, setTestDate] = useState(new Date().toISOString().slice(0, 10))
  const [notes, setNotes] = useState('')
  const [err, setErr] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const matchingStandards = (standards ?? []).filter(
    (s) => s.testTypeCode === testTypeCode && s.verificationStatus === 'VERIFIED'
  )

  useEffect(() => {
    if (!fixedProjectId && projects && projects.length > 0 && !projectId) {
      setProjectId(String(projects[0].id))
    }
  }, [fixedProjectId, projects, projectId])

  useEffect(() => {
    if (samples && samples.length > 0 && !samples.some((s) => String(s.id) === sampleId)) {
      setSampleId(String(samples[0].id))
    } else if (samples && samples.length === 0) {
      setSampleId('')
    }
  }, [samples, sampleId])

  useEffect(() => {
    if (matchingStandards.length > 0 && !matchingStandards.some((s) => String(s.id) === standardEditionId)) {
      const preferred =
        testTypeCode === 'CA_SPECIFIC_GRAVITY'
          ? (matchingStandards.find(
              (s) => (s.standardCode === 'BS EN 1097-6' && s.editionYear === '2013') || s.testMethod.includes('HEL/TF/2-B')
            ) ?? matchingStandards[0])
          : matchingStandards[0]
      setStandardEditionId(String(preferred.id))
    } else if (matchingStandards.length === 0) {
      setStandardEditionId('')
    }
  }, [matchingStandards, standardEditionId, testTypeCode])

  const submit = async () => {
    if (!activePid || !sampleId || !standardEditionId) {
      setErr('Select project, sample and standard')
      return
    }
    setBusy(true)
    setErr(null)
    try {
      const created = await call<LabTestDetail>('lab:create', {
        projectId: activePid,
        sampleId: Number(sampleId),
        testTypeCode,
        standardEditionId: Number(standardEditionId),
        testReference: testReference.trim(),
        testDate: strOrNull(testDate),
        notes
      })
      toast('success', `Created test ${created.testReference}`)
      onCreated(created)
    } catch (e) {
      setErr((e as Error).message)
      setBusy(false)
    }
  }

  return (
    <Modal
      wide
      title="New laboratory test"
      onClose={onClose}
      footer={
        <>
          <button className="btn-secondary" onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button className="btn-primary" onClick={submit} disabled={busy || !activePid || !sampleId || !standardEditionId}>
            {busy && <Loader2 className="h-4 w-4 animate-spin" />} Create test
          </button>
        </>
      }
    >
      {stdErr ? (
        <Alert>{stdErr}</Alert>
      ) : !standards ? (
        <Spinner />
      ) : (
        <div className="space-y-3">
          {!fixedProjectId && (
            <Field label="Project">
              <select
                className="input"
                value={projectId}
                onChange={(e) => {
                  setProjectId(e.target.value)
                  setSampleId('')
                }}
              >
                <option value="">Select project…</option>
                {(projects ?? []).map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.reference} — {p.name}
                  </option>
                ))}
              </select>
            </Field>
          )}

          <div className="grid grid-cols-2 gap-3">
            <Field label="Sample">
              <select className="input" value={sampleId} disabled={!activePid} onChange={(e) => setSampleId(e.target.value)}>
                {(samples ?? []).length === 0 ? (
                  <option value="">No eligible samples in project</option>
                ) : (
                  (samples ?? []).map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.reference} ({s.sampleType.toLowerCase().replace('_', ' ')})
                    </option>
                  ))
                )}
              </select>
            </Field>

            <Field label="Category">
              <select
                className="input"
                value={subCategory}
                onChange={(e) => handleCategoryChange(e.target.value as 'ALL' | LabTestSubCategory)}
              >
                <option value="ALL">All Categories</option>
                <option value="SOIL">{LAB_SUBCATEGORY_LABELS.SOIL}</option>
                <option value="CONCRETE">{LAB_SUBCATEGORY_LABELS.CONCRETE}</option>
                <option value="FINE_AGGREGATE">{LAB_SUBCATEGORY_LABELS.FINE_AGGREGATE}</option>
                <option value="COARSE_AGGREGATE">{LAB_SUBCATEGORY_LABELS.COARSE_AGGREGATE}</option>
              </select>
            </Field>
            <Field label="Test type">
              <select
                className="input"
                value={testTypeCode}
                onChange={(e) => setTestTypeCode(e.target.value as ImplementedLabTestCode)}
              >
                {filteredTestTypes.map((t) => (
                  <option key={t} value={t}>
                    {LAB_TEST_LABELS[t]}
                  </option>
                ))}
              </select>
            </Field>
          </div>

          <Field label="Standard & edition">
            <select className="input" value={standardEditionId} onChange={(e) => setStandardEditionId(e.target.value)}>
              {matchingStandards.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.standardCode}:{s.editionYear} — {s.testMethod}
                </option>
              ))}
            </select>
            {(() => {
              const chosen = matchingStandards.find((s) => s.id === Number(standardEditionId))
              if (!chosen?.apparatusNotes && !chosen?.specimenPrepNotes) return null
              return (
                <div className="mt-2 rounded border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-600 space-y-1">
                  {chosen.apparatusNotes && (
                    <p>
                      <span className="font-semibold text-slate-700">Apparatus:</span> {chosen.apparatusNotes}
                    </p>
                  )}
                  {chosen.specimenPrepNotes && (
                    <p>
                      <span className="font-semibold text-slate-700">Specimen prep:</span> {chosen.specimenPrepNotes}
                    </p>
                  )}
                </div>
              )
            })()}
          </Field>

          <div className="grid grid-cols-2 gap-3">
            <Field label="Test reference" hint="Leave blank to auto-number (LT-0001)">
              <input
                className="input font-mono"
                value={testReference}
                onChange={(e) => setTestReference(e.target.value)}
                placeholder="LT-0001"
              />
            </Field>
            <Field label="Test date">
              <input className="input" type="date" value={testDate} onChange={(e) => setTestDate(e.target.value)} />
            </Field>
          </div>

          <Field label="Notes (optional)">
            <textarea className="input" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} />
          </Field>

          {activePid && samples && samples.length === 0 && (
            <Alert kind="warning">Register at least one non-disposed sample in this project before creating a laboratory test.</Alert>
          )}
          {err && <Alert>{err}</Alert>}
        </div>
      )}
    </Modal>
  )
}
