import { useEffect, useState } from 'react'
import { Loader2 } from 'lucide-react'
import type { FieldTestDetail, FieldTestTypeCode } from '@shared/field'
import { FIELD_TEST_LABELS, FIELD_TEST_TYPES } from '@shared/field'
import type { StandardEditionRecord } from '@shared/lab'
import type { BoreholeRecord, LocationRecord, ProjectSummary } from '@shared/types'
import { call } from '../../api'
import { numOrNull, strOrNull, useAsync } from '../../hooks'
import { Alert, Field, Modal, Spinner, useToast } from '../../components/ui'

export function FieldTestCreateModal({
  fixedProjectId,
  initialTestTypeCode,
  onClose,
  onCreated
}: {
  fixedProjectId?: number
  initialTestTypeCode?: FieldTestTypeCode
  onClose: () => void
  onCreated: (detail: FieldTestDetail) => void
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
    () => call<StandardEditionRecord[]>('field:standards', {}),
    []
  )

  const [projectId, setProjectId] = useState<string>(fixedProjectId ? String(fixedProjectId) : '')
  const activePid = projectId ? Number(projectId) : null

  const { data: siteRefs } = useAsync(
    async () => {
      if (!activePid) return { locations: [] as LocationRecord[], boreholes: [] as BoreholeRecord[] }
      const [locations, boreholes] = await Promise.all([
        call<LocationRecord[]>('locations:list', { projectId: activePid }),
        call<BoreholeRecord[]>('boreholes:list', { projectId: activePid })
      ])
      return { locations, boreholes }
    },
    [activePid]
  )

  const [locationId, setLocationId] = useState('')
  const [boreholeId, setBoreholeId] = useState('')
  const [testTypeCode, setTestTypeCode] = useState<FieldTestTypeCode>(initialTestTypeCode ?? 'SPT')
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
    if (siteRefs?.locations.length && !siteRefs.locations.some((l) => String(l.id) === locationId)) {
      setLocationId(String(siteRefs.locations[0].id))
      setBoreholeId('')
    } else if (siteRefs && siteRefs.locations.length === 0) {
      setLocationId('')
      setBoreholeId('')
    }
  }, [siteRefs, locationId])

  useEffect(() => {
    if (matchingStandards.length > 0 && !matchingStandards.some((s) => String(s.id) === standardEditionId)) {
      setStandardEditionId(String(matchingStandards[0].id))
    } else if (matchingStandards.length === 0) {
      setStandardEditionId('')
    }
  }, [matchingStandards, standardEditionId])

  const boreholesAtLoc = (siteRefs?.boreholes ?? []).filter((b) => !locationId || String(b.locationId) === locationId)

  const submit = async () => {
    if (!activePid || !locationId || !standardEditionId) {
      setErr('Select project, location and standard')
      return
    }
    setBusy(true)
    setErr(null)
    try {
      const created = await call<FieldTestDetail>('field:create', {
        projectId: activePid,
        locationId: Number(locationId),
        boreholeId: numOrNull(boreholeId),
        testTypeCode,
        standardEditionId: Number(standardEditionId),
        testReference: testReference.trim(),
        testDate: strOrNull(testDate),
        notes
      })
      toast('success', `Created field investigation ${created.testReference}`)
      onCreated(created)
    } catch (e) {
      setErr((e as Error).message)
      setBusy(false)
    }
  }

  return (
    <Modal
      wide
      title="New field investigation"
      onClose={onClose}
      footer={
        <>
          <button className="btn-secondary" onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button
            className="btn-primary"
            onClick={submit}
            disabled={busy || !activePid || !locationId || !standardEditionId}
          >
            {busy && <Loader2 className="h-4 w-4 animate-spin" />} Create investigation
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
                  setLocationId('')
                  setBoreholeId('')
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
            <Field label="Site location">
              <select
                className="input"
                value={locationId}
                disabled={!activePid}
                onChange={(e) => {
                  setLocationId(e.target.value)
                  setBoreholeId('')
                }}
              >
                {(siteRefs?.locations ?? []).length === 0 ? (
                  <option value="">No locations registered in project</option>
                ) : (
                  (siteRefs?.locations ?? []).map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.name}
                    </option>
                  ))
                )}
              </select>
            </Field>

            <Field label="Borehole (optional)">
              <select
                className="input"
                value={boreholeId}
                disabled={!locationId}
                onChange={(e) => setBoreholeId(e.target.value)}
              >
                <option value="">— None / Surface —</option>
                {boreholesAtLoc.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.reference} ({b.depthM} m)
                  </option>
                ))}
              </select>
            </Field>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <Field label="Investigation type">
              <select
                className="input"
                value={testTypeCode}
                onChange={(e) => setTestTypeCode(e.target.value as FieldTestTypeCode)}
              >
                {FIELD_TEST_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {FIELD_TEST_LABELS[t]}
                  </option>
                ))}
              </select>
            </Field>

            <Field label="Test date">
              <input className="input" type="date" value={testDate} onChange={(e) => setTestDate(e.target.value)} />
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
          </Field>

          <Field label="Test reference" hint="Leave blank to auto-number (FT-0001)">
            <input
              className="input font-mono"
              value={testReference}
              onChange={(e) => setTestReference(e.target.value)}
              placeholder="FT-0001"
            />
          </Field>

          <Field label="Notes (optional)">
            <textarea className="input" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} />
          </Field>

          {activePid && siteRefs && siteRefs.locations.length === 0 && (
            <Alert kind="warning">
              Register at least one site location in the project&apos;s Site Information tab before creating a field investigation.
            </Alert>
          )}
          {err && <Alert>{err}</Alert>}
        </div>
      )}
    </Modal>
  )
}
