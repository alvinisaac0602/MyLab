import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowRight, FlaskConical, MapPin, Plus, Search, Trash2 } from 'lucide-react'
import type { FieldTestSummary, FieldTestTypeCode } from '@shared/field'
import type { ImplementedLabTestCode, LabTestSummary, TestWorkflowStatus } from '@shared/lab'
import { TEST_WORKFLOW_LABELS } from '@shared/lab'
import { call } from '../../api'
import { useAuth } from '../../auth'
import { ConfirmDialog, EmptyState, StatusBadge, useToast } from '../../components/ui'
import { clearTestDraft, hasTestDraft } from '../../utils/testDrafts'
import { TestWorkflowBadge } from '../LabTestDetailPage'
import type { SelectedTestChoice } from './AddProjectTestModal'

type TestGroupFilter = 'ALL' | 'FIELD' | 'LAB'

interface UnifiedTestRow {
  uid: string
  id: number
  kind: 'FIELD' | 'LAB'
  testTypeCode: FieldTestTypeCode | ImplementedLabTestCode
  route: string
  reference: string
  name: string
  positionLabel: string
  subLabel: string
  standard: string
  testDate: string | null
  calculated: boolean
  status: TestWorkflowStatus
}

function formatLabPosition(l: LabTestSummary): { positionLabel: string; subLabel: string } {
  const depth =
    l.depthFromM != null || l.depthToM != null ? ` (${l.depthFromM ?? 0}–${l.depthToM ?? '?'} m)` : ''
  if (l.locationName) {
    return {
      positionLabel: `${l.locationName}${depth}`,
      subLabel: l.boreholeReference ? `${l.sampleReference} · ${l.boreholeReference}` : l.sampleReference
    }
  }
  return {
    positionLabel: l.sampleReference + depth,
    subLabel: l.sampleDescription || ''
  }
}

export function ProjectTestsTab({
  fieldTests,
  labTests,
  readOnly,
  onAddTest,
  onDeleted
}: {
  fieldTests: FieldTestSummary[]
  labTests: LabTestSummary[]
  readOnly: boolean
  onAddTest: (preselect?: SelectedTestChoice) => void
  onDeleted: () => void
}) {
  const { can } = useAuth()
  const toast = useToast()
  const canEnter = can('measurements.enter') && !readOnly
  const canReview = (can('results.review') || can('results.approve') || can('projects.edit')) && !readOnly

  const [group, setGroup] = useState<TestGroupFilter>('ALL')
  const [statusFilter, setStatusFilter] = useState<string>('')
  const [search, setSearch] = useState('')
  const [deleteTarget, setDeleteTarget] = useState<UnifiedTestRow | null>(null)

  const rows = useMemo<UnifiedTestRow[]>(() => {
    const fieldRows: UnifiedTestRow[] = fieldTests.map((f) => ({
      uid: `F-${f.id}`,
      id: f.id,
      kind: 'FIELD',
      testTypeCode: f.testTypeCode,
      route: `/field/${f.id}`,
      reference: f.testReference,
      name: f.testTypeName,
      positionLabel: f.boreholeReference ? `${f.locationName} (${f.boreholeReference})` : f.locationName,
      subLabel: 'In-situ test point',
      standard: `${f.standardCode}:${f.editionYear}`,
      testDate: f.testDate,
      calculated: f.hasCurrentResult,
      status: f.status
    }))
    const labRows: UnifiedTestRow[] = labTests.map((l) => {
      const pos = formatLabPosition(l)
      return {
        uid: `L-${l.id}`,
        id: l.id,
        kind: 'LAB',
        testTypeCode: l.testTypeCode as ImplementedLabTestCode,
        route: `/laboratory/${l.id}`,
        reference: l.testReference,
        name: l.testTypeName,
        positionLabel: pos.positionLabel,
        subLabel: pos.subLabel,
        standard: `${l.standardCode}:${l.editionYear}`,
        testDate: l.testDate,
        calculated: l.hasCurrentResult,
        status: l.status
      }
    })
    return [...fieldRows, ...labRows].sort((a, b) => {
      const priority = (s: TestWorkflowStatus) =>
        s === 'CORRECTION_REQUESTED' ? 0 : s === 'DRAFT' ? 1 : s === 'SUBMITTED' || s === 'UNDER_REVIEW' ? 2 : 3
      const diff = priority(a.status) - priority(b.status)
      if (diff !== 0) return diff
      return b.id - a.id
    })
  }, [fieldTests, labTests])

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    return rows.filter((r) => {
      if (group !== 'ALL' && r.kind !== group) return false
      if (statusFilter && r.status !== statusFilter) return false
      if (!q) return true
      return (
        r.reference.toLowerCase().includes(q) ||
        r.name.toLowerCase().includes(q) ||
        r.positionLabel.toLowerCase().includes(q) ||
        r.subLabel.toLowerCase().includes(q) ||
        r.standard.toLowerCase().includes(q)
      )
    })
  }, [rows, group, statusFilter, search])

  const canDeleteRow = (row: UnifiedTestRow): boolean => {
    if (readOnly || row.status === 'APPROVED' || row.status === 'RELEASED') return false
    if (row.status === 'DRAFT' || row.status === 'CORRECTION_REQUESTED') return canEnter || canReview
    return canReview
  }

  const actionLabel = (row: UnifiedTestRow) => {
    if (row.status === 'CORRECTION_REQUESTED' && canEnter) return 'Fix & Resubmit'
    if (row.status === 'DRAFT' && canEnter) return row.calculated ? 'Review & Submit' : 'Enter Results'
    if ((row.status === 'SUBMITTED' || row.status === 'UNDER_REVIEW') && canReview) return 'Review'
    return 'Open'
  }

  return (
    <div className="space-y-4">
      <div className="card flex flex-wrap items-center justify-between gap-3 p-3">
        <div className="flex flex-wrap items-center gap-2">
          {(
            [
              { id: 'ALL', label: `All Tests (${rows.length})` },
              { id: 'FIELD', label: `Field Tests (${fieldTests.length})` },
              { id: 'LAB', label: `Laboratory Tests (${labTests.length})` }
            ] as const
          ).map((pill) => (
            <button
              key={pill.id}
              type="button"
              onClick={() => setGroup(pill.id)}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                group === pill.id
                  ? 'bg-slate-900 text-white'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200 hover:text-slate-900'
              }`}
            >
              {pill.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-400" />
            <input
              className="input h-8 w-56 pl-8 text-xs"
              placeholder="Search tests, trial pits, samples…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>

          <select
            className="input h-8 w-40 py-1 text-xs"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
          >
            <option value="">All statuses</option>
            {(['DRAFT', 'CORRECTION_REQUESTED', 'SUBMITTED', 'UNDER_REVIEW', 'APPROVED', 'RELEASED'] as TestWorkflowStatus[]).map(
              (s) => (
                <option key={s} value={s}>
                  {TEST_WORKFLOW_LABELS[s]}
                </option>
              )
            )}
          </select>
        </div>
      </div>

      {rows.length === 0 ? (
        <div className="card p-8">
          <EmptyState
            title="No tests in this project yet"
            hint={
              canEnter
                ? 'Add a Field Test (DCP, SPT, FDT, Rebound Hammer) or Laboratory Test (Particle Size Distribution, Atterberg, CBR, Cubes, Aggregates) with one or multiple trial pits.'
                : 'No field or laboratory tests have been recorded for this project yet.'
            }
            action={
              canEnter ? (
                <button type="button" className="btn-primary" onClick={() => onAddTest()}>
                  <Plus className="h-4 w-4" /> Add First Test
                </button>
              ) : undefined
            }
          />
        </div>
      ) : filtered.length === 0 ? (
        <div className="card p-6">
          <EmptyState title="No matching tests" hint="Clear your search or status filter to view all project tests." />
        </div>
      ) : (
        <div className="card overflow-hidden">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50/70 text-xs font-semibold uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-4 py-2.5">Test</th>
                <th className="px-4 py-2.5">Category</th>
                <th className="px-4 py-2.5">Trial Pit / Position &amp; Sample</th>
                <th className="px-4 py-2.5">Status</th>
                <th className="px-4 py-2.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.map((row) => (
                <tr key={row.uid} className="hover:bg-slate-50/70">
                  <td className="px-4 py-3">
                    <Link to={row.route} className="group block">
                      <div className="font-medium text-slate-900 group-hover:text-brand-700">{row.name}</div>
                      <div className="font-mono text-xs text-slate-500">
                        {row.reference} · {row.standard}
                      </div>
                    </Link>
                  </td>
                  <td className="px-4 py-3">
                    {row.kind === 'FIELD' ? (
                      <StatusBadge tone="blue">
                        <span className="inline-flex items-center gap-1">
                          <MapPin className="h-3 w-3" /> Field
                        </span>
                      </StatusBadge>
                    ) : (
                      <StatusBadge tone="slate">
                        <span className="inline-flex items-center gap-1">
                          <FlaskConical className="h-3 w-3" /> Lab
                        </span>
                      </StatusBadge>
                    )}
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-700">
                    <div className="font-medium text-slate-900">{row.positionLabel}</div>
                    <div className="font-mono text-[11px] text-slate-500">
                      {row.subLabel}
                      {row.subLabel && row.testDate ? ' · ' : ''}
                      {row.testDate ?? ''}
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <TestWorkflowBadge status={row.status} />
                      {(row.status === 'DRAFT' || row.status === 'CORRECTION_REQUESTED') &&
                        hasTestDraft(row.kind === 'FIELD' ? 'field' : 'lab', row.id) && (
                          <StatusBadge tone="amber">Unsaved draft</StatusBadge>
                        )}
                    </div>
                  </td>
                  <td className="px-4 py-3 text-right">
                    <div className="inline-flex items-center justify-end gap-1.5">
                      {canEnter && (
                        <button
                          type="button"
                          title={`Add another trial pit / test position for ${row.name}`}
                          className="btn-ghost btn-sm text-xs text-brand-700 hover:bg-brand-50"
                          onClick={() =>
                            onAddTest(
                              row.kind === 'FIELD'
                                ? { kind: 'FIELD', code: row.testTypeCode as FieldTestTypeCode }
                                : { kind: 'LAB', code: row.testTypeCode as ImplementedLabTestCode }
                            )
                          }
                        >
                          <Plus className="h-3.5 w-3.5" /> Point
                        </button>
                      )}
                      {canDeleteRow(row) && (
                        <button
                          type="button"
                          title="Delete this test"
                          className="btn-ghost btn-sm px-2 text-slate-400 hover:bg-red-50 hover:text-red-600"
                          onClick={() => setDeleteTarget(row)}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                      <Link
                        to={row.route}
                        className={
                          row.status === 'DRAFT' ||
                          row.status === 'CORRECTION_REQUESTED' ||
                          ((row.status === 'SUBMITTED' || row.status === 'UNDER_REVIEW') && canReview)
                            ? 'btn-primary btn-sm inline-flex'
                            : 'btn-secondary btn-sm inline-flex'
                        }
                      >
                        {actionLabel(row)} <ArrowRight className="h-3.5 w-3.5" />
                      </Link>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {deleteTarget && (
        <ConfirmDialog
          title="Delete test"
          danger
          confirmLabel="Delete test"
          message={
            <div className="space-y-1.5">
              <p>
                Remove <strong>{deleteTarget.name}</strong> (<span className="font-mono">{deleteTarget.reference}</span> —{' '}
                {deleteTarget.positionLabel})?
              </p>
              <p className="text-slate-500">
                Any unsaved or draft measurements entered for this test point will be removed and recorded in the audit log.
              </p>
            </div>
          }
          onCancel={() => setDeleteTarget(null)}
          onConfirm={async (reason) => {
            await call(deleteTarget.kind === 'FIELD' ? 'field:delete' : 'lab:delete', {
              id: deleteTarget.id,
              reason
            })
            clearTestDraft(deleteTarget.kind === 'FIELD' ? 'field' : 'lab', deleteTarget.id)
            toast('success', `Deleted ${deleteTarget.reference} (${deleteTarget.name})`)
            setDeleteTarget(null)
            onDeleted()
          }}
        />
      )}
    </div>
  )
}
