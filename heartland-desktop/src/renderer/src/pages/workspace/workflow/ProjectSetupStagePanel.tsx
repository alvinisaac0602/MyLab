import { useState } from 'react'
import { Loader2, Plus, Save, Trash2 } from 'lucide-react'
import { FIELD_TEST_LABELS, FIELD_TEST_TYPES } from '@shared/field'
import { IMPLEMENTED_LAB_TESTS, LAB_TEST_LABELS } from '@shared/lab'
import type { ProjectDetail } from '@shared/types'
import type { ProjectTestingScheduleItem, ProjectWorkflowDashboard } from '@shared/workflow'
import { call } from '../../../api'
import { useAuth } from '../../../auth'
import { StatusBadge, useToast } from '../../../components/ui'

export function ProjectSetupStagePanel({
  project,
  readOnly,
  onSetupSaved
}: {
  project: ProjectDetail
  readOnly: boolean
  onSetupSaved: (wf: ProjectWorkflowDashboard) => void
}) {
  const { can } = useAuth()
  const toast = useToast()
  const canEdit = (can('workflow.manage') || can('projects.edit')) && !readOnly

  const [scopeOfWork, setScopeOfWork] = useState(project.scopeOfWork ?? '')
  const [clientRequirements, setClientRequirements] = useState(project.clientRequirements ?? '')
  const [projectSpecifications, setProjectSpecifications] = useState(project.projectSpecifications ?? '')
  const [standards, setStandards] = useState<string[]>(project.applicableStandards ?? [])
  const [newStd, setNewStd] = useState('')
  const [schedule, setSchedule] = useState<ProjectTestingScheduleItem[]>(project.testingSchedule ?? [])
  const [schedCat, setSchedCat] = useState<'FIELD' | 'LABORATORY'>('LABORATORY')
  const [schedType, setSchedType] = useState<string>(IMPLEMENTED_LAB_TESTS[0])
  const [schedQty, setSchedQty] = useState('1')
  const [schedNotes, setSchedNotes] = useState('')
  const [busy, setBusy] = useState(false)

  const addStandard = () => {
    const clean = newStd.trim()
    if (!clean || standards.includes(clean)) return
    setStandards((prev) => [...prev, clean])
    setNewStd('')
  }

  const addScheduleItem = () => {
    if (!schedType) return
    setSchedule((prev) => [
      ...prev,
      {
        testCategory: schedCat,
        testTypeCode: schedType,
        quantity: Math.max(1, Number(schedQty) || 1),
        notes: schedNotes.trim() || undefined
      }
    ])
    setSchedNotes('')
  }

  const saveSetup = async () => {
    setBusy(true)
    try {
      const wf = await call<ProjectWorkflowDashboard>('workflow:updateSetup', {
        projectId: project.id,
        scopeOfWork,
        clientRequirements,
        applicableStandards: standards,
        testingSchedule: schedule,
        projectSpecifications,
        syncScheduledActivities: true
      })
      toast('success', 'Project setup saved & workflow testing schedule synchronized')
      onSetupSaved(wf)
    } catch (e) {
      toast('error', (e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const testChoices =
    schedCat === 'FIELD'
      ? FIELD_TEST_TYPES.map((c) => ({ code: c, label: FIELD_TEST_LABELS[c] }))
      : IMPLEMENTED_LAB_TESTS.map((c) => ({ code: c, label: LAB_TEST_LABELS[c] }))

  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
      <div className="space-y-4 lg:col-span-2">
        <div className="card space-y-4 p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold uppercase tracking-wide text-slate-600">
                Scope, Requirements & Specifications
              </h3>
              <p className="text-xs text-slate-500">
                Feeds directly into Stage 4 test assignments, Stage 6 engineering analysis, and Stage 7 final report.
              </p>
            </div>
            {canEdit && (
              <button type="button" className="btn-primary btn-sm" disabled={busy} onClick={() => void saveSetup()}>
                {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
                Save & Sync Schedule
              </button>
            )}
          </div>

          <div>
            <label className="label">Scope of Work</label>
            <textarea
              className="input"
              rows={2}
              disabled={!canEdit}
              value={scopeOfWork}
              onChange={(e) => setScopeOfWork(e.target.value)}
              placeholder="e.g. Geotechnical drilling to 15 m, SPT profiling, index/strength lab tests and foundation recommendations."
            />
          </div>

          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <div>
              <label className="label">Client Requirements</label>
              <textarea
                className="input"
                rows={2}
                disabled={!canEdit}
                value={clientRequirements}
                onChange={(e) => setClientRequirements(e.target.value)}
                placeholder="Deliverables, turnaround SLA, reporting requirements…"
              />
            </div>
            <div>
              <label className="label">Project Specifications / Acceptance Criteria</label>
              <textarea
                className="input"
                rows={2}
                disabled={!canEdit}
                value={projectSpecifications}
                onChange={(e) => setProjectSpecifications(e.target.value)}
                placeholder="e.g. Subbase CBR >= 30%, Compaction >= 98% MDD, Concrete >= C30/37…"
              />
            </div>
          </div>

          <div>
            <label className="label">Applicable Standards</label>
            <div className="mb-2 flex flex-wrap gap-1.5">
              {standards.length === 0 ? (
                <span className="text-xs text-slate-400">No project standards tagged yet.</span>
              ) : (
                standards.map((s) => (
                  <span
                    key={s}
                    className="inline-flex items-center gap-1.5 rounded border border-slate-200 bg-slate-50 px-2 py-0.5 font-mono text-xs text-slate-700"
                  >
                    {s}
                    {canEdit && (
                      <button
                        type="button"
                        className="text-slate-400 hover:text-red-600"
                        onClick={() => setStandards((prev) => prev.filter((x) => x !== s))}
                      >
                        ×
                      </button>
                    )}
                  </span>
                ))
              )}
            </div>
            {canEdit && (
              <div className="flex gap-2">
                <input
                  className="input flex-1 text-xs"
                  value={newStd}
                  onChange={(e) => setNewStd(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault()
                      addStandard()
                    }
                  }}
                  placeholder="Add standard code (e.g. BS 1377-4, ASTM D1586, BS EN 12390-3)…"
                />
                <button type="button" className="btn-secondary btn-sm" onClick={addStandard}>
                  Add Standard
                </button>
              </div>
            )}
          </div>

          <div className="border-t border-slate-100 pt-3">
            <label className="label mb-1">Testing Schedule (Syncs into Stages 2 & 4)</label>
            {schedule.length === 0 ? (
              <p className="mb-2 text-xs text-slate-400">No custom schedule items added yet (project-type defaults are active).</p>
            ) : (
              <ul className="mb-3 divide-y divide-slate-100 rounded border border-slate-200 text-xs">
                {schedule.map((item, idx) => (
                  <li key={`${item.testCategory}-${item.testTypeCode}-${idx}`} className="flex items-center justify-between px-3 py-2">
                    <div>
                      <StatusBadge tone={item.testCategory === 'FIELD' ? 'amber' : 'blue'}>{item.testCategory}</StatusBadge>{' '}
                      <span className="font-medium text-slate-900">
                        {item.testCategory === 'FIELD'
                          ? (FIELD_TEST_LABELS as Record<string, string>)[item.testTypeCode] ?? item.testTypeCode
                          : (LAB_TEST_LABELS as Record<string, string>)[item.testTypeCode] ?? item.testTypeCode}
                      </span>{' '}
                      <span className="text-slate-500">× {item.quantity ?? 1}</span>
                      {item.notes && <span className="ml-2 text-slate-500">— {item.notes}</span>}
                    </div>
                    {canEdit && (
                      <button
                        type="button"
                        className="text-slate-400 hover:text-red-600"
                        onClick={() => setSchedule((prev) => prev.filter((_, i) => i !== idx))}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            )}

            {canEdit && (
              <div className="flex flex-wrap gap-2">
                <select
                  className="input w-32 text-xs"
                  value={schedCat}
                  onChange={(e) => {
                    const next = e.target.value as 'FIELD' | 'LABORATORY'
                    setSchedCat(next)
                    setSchedType(next === 'FIELD' ? FIELD_TEST_TYPES[0] : IMPLEMENTED_LAB_TESTS[0])
                  }}
                >
                  <option value="LABORATORY">Laboratory</option>
                  <option value="FIELD">Field</option>
                </select>
                <select className="input flex-1 text-xs" value={schedType} onChange={(e) => setSchedType(e.target.value)}>
                  {testChoices.map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.label}
                    </option>
                  ))}
                </select>
                <input
                  className="input w-20 text-xs"
                  type="number"
                  min={1}
                  value={schedQty}
                  onChange={(e) => setSchedQty(e.target.value)}
                  title="Quantity"
                />
                <input
                  className="input w-44 text-xs"
                  value={schedNotes}
                  onChange={(e) => setSchedNotes(e.target.value)}
                  placeholder="Schedule note…"
                />
                <button type="button" className="btn-secondary btn-sm" onClick={addScheduleItem}>
                  <Plus className="h-3.5 w-3.5" /> Add Test
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      <div className="space-y-4">
        <div className="card p-5">
          <h3 className="mb-3 text-xs font-semibold uppercase tracking-wide text-slate-500">Project Profile</h3>
          <dl className="space-y-2.5 text-sm">
            <div>
              <dt className="text-xs text-slate-400">Client</dt>
              <dd className="font-medium text-slate-900">{project.clientName}</dd>
            </div>
            <div>
              <dt className="text-xs text-slate-400">Project Type</dt>
              <dd className="font-medium text-slate-900">{project.projectType}</dd>
            </div>
            <div>
              <dt className="text-xs text-slate-400">Location</dt>
              <dd className="text-slate-800">{project.location}</dd>
            </div>
            <div>
              <dt className="text-xs text-slate-400">Timeline</dt>
              <dd className="text-slate-800">
                {project.startDate ?? '—'} → {project.completionDate ?? '—'}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-slate-400">Consulting Engineer</dt>
              <dd className="text-slate-800">{project.consultingEngineerName ?? '—'}</dd>
            </div>
            <div>
              <dt className="text-xs text-slate-400">Project Manager</dt>
              <dd className="text-slate-800">{project.projectManagerName ?? '—'}</dd>
            </div>
          </dl>
        </div>

        <div className="card p-5">
          <h3 className="mb-3 text-xs font-semibold uppercase tracking-wide text-slate-500">Assigned Team</h3>
          {project.assignments.length === 0 ? (
            <p className="text-xs text-slate-500">No team members explicitly assigned.</p>
          ) : (
            <ul className="divide-y divide-slate-100 text-xs">
              {project.assignments.map((a) => (
                <li key={a.userId} className="flex items-center justify-between py-1.5">
                  <span className="font-medium text-slate-900">{a.fullName}</span>
                  <StatusBadge tone={a.role === 'ENGINEER' ? 'blue' : 'slate'}>
                    {a.role === 'ENGINEER' ? 'Engineer' : 'Technician'}
                  </StatusBadge>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  )
}
