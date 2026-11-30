import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Plus, Search } from 'lucide-react'
import type { ImplementedLabTestCode, LabTestSubCategory, LabTestSummary, LabTestTypeCode, TestWorkflowStatus } from '@shared/lab'
import {
  IMPLEMENTED_LAB_TESTS,
  LAB_SUBCATEGORY_LABELS,
  LAB_TEST_LABELS,
  LAB_TEST_SUBCATEGORIES,
  TEST_WORKFLOW_LABELS,
  TEST_WORKFLOW_STATUSES
} from '@shared/lab'
import { call } from '../api'
import { useAuth } from '../auth'
import { useAsync } from '../hooks'
import { DataTable } from '../components/DataTable'
import { Alert, PageHeader, Spinner, StatusBadge } from '../components/ui'
import { TestWorkflowBadge } from './LabTestDetailPage'
import { LabTestCreateModal } from './lab/LabTestCreateModal'

export function LaboratoryTestsPage() {
  const { can } = useAuth()
  const navigate = useNavigate()
  const [search, setSearch] = useState('')
  const [subCategory, setSubCategory] = useState<'' | LabTestSubCategory>('')
  const [testTypeCode, setTestTypeCode] = useState('')
  const [status, setStatus] = useState('')
  const [workflowBucket, setWorkflowBucket] = useState<'ALL' | 'IN_PROGRESS' | 'AWAITING_APPROVAL' | 'APPROVED'>('ALL')
  const [createDefaults, setCreateDefaults] = useState<{
    subCategory?: LabTestSubCategory
    testTypeCode?: ImplementedLabTestCode
  } | null>(null)

  const visibleTestTypes = subCategory
    ? IMPLEMENTED_LAB_TESTS.filter((t) => LAB_TEST_SUBCATEGORIES[t] === subCategory)
    : IMPLEMENTED_LAB_TESTS

  const { data, error, loading, reload } = useAsync(
    async () => {
      const effectiveStatus =
        workflowBucket === 'APPROVED'
          ? ('APPROVED' as TestWorkflowStatus)
          : (status as TestWorkflowStatus) || undefined
      const rows = await call<LabTestSummary[]>('lab:list', {
        search: search.trim() || undefined,
        subCategory: subCategory || undefined,
        testTypeCode: (testTypeCode as LabTestTypeCode) || undefined,
        status: effectiveStatus
      })
      if (workflowBucket === 'IN_PROGRESS') {
        return rows.filter((r) => r.status === 'DRAFT' || r.status === 'CORRECTION_REQUESTED')
      }
      if (workflowBucket === 'AWAITING_APPROVAL') {
        return rows.filter((r) => r.status === 'SUBMITTED' || r.status === 'UNDER_REVIEW')
      }
      return rows
    },
    [search, subCategory, testTypeCode, status, workflowBucket]
  )

  return (
    <>
      <PageHeader
        title="Laboratory Tests"
        subtitle="Soil, concrete, fine and coarse aggregate testing across accessible projects"
        actions={
          can('measurements.enter') ? (
            <button
              className="btn-primary"
              onClick={() =>
                setCreateDefaults({
                  subCategory: subCategory || undefined,
                  testTypeCode: (testTypeCode as ImplementedLabTestCode) || undefined
                })
              }
            >
              <Plus className="h-4 w-4" /> New laboratory test
            </button>
          ) : undefined
        }
      />

      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-1.5">
          {([
            ['', 'All Categories'],
            ['SOIL', LAB_SUBCATEGORY_LABELS.SOIL],
            ['CONCRETE', LAB_SUBCATEGORY_LABELS.CONCRETE],
            ['FINE_AGGREGATE', LAB_SUBCATEGORY_LABELS.FINE_AGGREGATE],
            ['COARSE_AGGREGATE', LAB_SUBCATEGORY_LABELS.COARSE_AGGREGATE]
          ] as Array<['' | LabTestSubCategory, string]>).map(([cat, label]) => (
            <button
              key={cat || 'ALL'}
              type="button"
              onClick={() => {
                setSubCategory(cat)
                if (cat && testTypeCode && LAB_TEST_SUBCATEGORIES[testTypeCode as LabTestTypeCode] !== cat) {
                  setTestTypeCode('')
                }
              }}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition ${
                subCategory === cat
                  ? 'bg-brand-600 text-white shadow-sm'
                  : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap gap-1.5">
          {([
            ['ALL', 'All Statuses'],
            ['IN_PROGRESS', 'In Progress'],
            ['AWAITING_APPROVAL', 'Awaiting Approval'],
            ['APPROVED', 'Approved Results']
          ] as const).map(([bucket, label]) => (
            <button
              key={bucket}
              type="button"
              onClick={() => {
                setWorkflowBucket(bucket)
                if (bucket !== 'ALL') setStatus('')
              }}
              className={`rounded-md px-2.5 py-1 text-xs font-medium transition ${
                workflowBucket === bucket
                  ? 'bg-slate-800 text-white'
                  : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {subCategory && can('measurements.enter') && (
        <div className="card mb-4 border-brand-200/80 bg-brand-50/40 p-3.5">
          <div className="mb-2 flex items-center justify-between gap-2">
            <span className="text-xs font-bold uppercase tracking-wider text-brand-900">
              Available {LAB_SUBCATEGORY_LABELS[subCategory]} Test Forms (Quick Create)
            </span>
            <span className="text-[11px] text-slate-500">Click any form to start a new test</span>
          </div>
          <div className="flex flex-wrap gap-2">
            {visibleTestTypes.map((t) => {
              const shortLabel = LAB_TEST_LABELS[t]
                .replace(/^Coarse Aggregate — /, '')
                .replace(/^Fine Aggregate — /, '')
              return (
                <button
                  key={t}
                  type="button"
                  onClick={() => setCreateDefaults({ subCategory, testTypeCode: t })}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800 shadow-xs transition hover:border-brand-400 hover:bg-brand-50 hover:text-brand-800"
                >
                  <Plus className="h-3.5 w-3.5 text-brand-600" />
                  <span>{shortLabel}</span>
                  {t === 'FA_SIEVE_ANALYSIS' && (
                    <span className="rounded bg-brand-100 px-1.5 py-0.5 font-mono text-[10px] font-bold text-brand-800">
                      HEL/TF/3-A
                    </span>
                  )}
                  {t === 'FA_SPECIFIC_GRAVITY' && (
                    <span className="rounded bg-brand-100 px-1.5 py-0.5 font-mono text-[10px] font-bold text-brand-800">
                      HEL/TF/3-B
                    </span>
                  )}
                  {t === 'FA_PASSING_0063' && (
                    <span className="rounded bg-brand-100 px-1.5 py-0.5 font-mono text-[10px] font-bold text-brand-800">
                      HEL/TF/3-D
                    </span>
                  )}
                  {t === 'CA_SPECIFIC_GRAVITY' && (
                    <span className="rounded bg-brand-100 px-1.5 py-0.5 font-mono text-[10px] font-bold text-brand-800">
                      HEL/TF/2-B
                    </span>
                  )}
                  {(t === 'CA_FLAKINESS' || t === 'CA_ELONGATION') && (
                    <span className="rounded bg-brand-100 px-1.5 py-0.5 font-mono text-[10px] font-bold text-brand-800">
                      HEL/TF/2-E
                    </span>
                  )}
                  {(t === 'CA_ACV' || t === 'CA_AIV') && (
                    <span className="rounded bg-brand-100 px-1.5 py-0.5 font-mono text-[10px] font-bold text-brand-800">
                      HEL/TF/2-G
                    </span>
                  )}
                  {t === 'CA_TFV' && (
                    <span className="rounded bg-brand-100 px-1.5 py-0.5 font-mono text-[10px] font-bold text-brand-800">
                      HEL/TF/2-F
                    </span>
                  )}
                  {t === 'CUBE_CRUSHING' && (
                    <span className="rounded bg-brand-100 px-1.5 py-0.5 font-mono text-[10px] font-bold text-brand-800">
                      BS EN 12390-3
                    </span>
                  )}
                </button>
              )
            })}
          </div>
        </div>
      )}

      <div className="card mb-4 flex flex-wrap items-end gap-3 p-3.5">
        <div className="min-w-[220px] flex-1">
          <label className="label">Search</label>
          <div className="relative">
            <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-slate-400" />
            <input
              className="input pl-8"
              placeholder="Test reference, sample or project…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
        </div>
        <div>
          <label className="label">Test type</label>
          <select className="input w-64" value={testTypeCode} onChange={(e) => setTestTypeCode(e.target.value)}>
            <option value="">All test types</option>
            {visibleTestTypes.map((t) => (
              <option key={t} value={t}>
                {LAB_TEST_LABELS[t]}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="label">Status</label>
          <select className="input w-44" value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="">All statuses</option>
            {TEST_WORKFLOW_STATUSES.map((s) => (
              <option key={s} value={s}>
                {TEST_WORKFLOW_LABELS[s]}
              </option>
            ))}
          </select>
        </div>
      </div>

      {error && <Alert>{error}</Alert>}
      {loading && !data && <Spinner />}

      {data && (
        <DataTable
          rows={data}
          rowKey={(t) => t.id}
          emptyTitle="No laboratory tests yet"
          emptyHint={can('measurements.enter') ? 'Create a laboratory test linked to a project sample.' : undefined}
          columns={[
            {
              key: 'ref',
              header: 'Test',
              sortValue: (t) => t.testReference,
              render: (t) => (
                <Link to={`/laboratory/${t.id}`} className="group block">
                  <div className="font-mono text-xs font-semibold text-brand-700 group-hover:underline">{t.testReference}</div>
                  <div className="font-medium text-slate-900">{t.testTypeName}</div>
                </Link>
              )
            },
            {
              key: 'proj',
              header: 'Project',
              sortValue: (t) => t.projectReference,
              render: (t) => (
                <Link to={`/projects/${t.projectId}`} className="group block">
                  <div className="font-mono text-xs text-brand-700 group-hover:underline">{t.projectReference}</div>
                  <div className="max-w-[180px] truncate text-xs text-slate-600">{t.projectName}</div>
                </Link>
              )
            },
            {
              key: 'smp',
              header: 'Sample',
              sortValue: (t) => t.sampleReference,
              render: (t) => <span className="font-mono text-xs">{t.sampleReference}</span>
            },
            {
              key: 'std',
              header: 'Standard',
              render: (t) => (
                <span className="text-xs text-slate-700">
                  {t.standardCode}:{t.editionYear}
                </span>
              )
            },
            { key: 'date', header: 'Test date', render: (t) => t.testDate ?? '—' },
            {
              key: 'calc',
              header: 'Calculated',
              render: (t) =>
                t.hasCurrentResult ? <StatusBadge tone="green">Yes</StatusBadge> : <StatusBadge tone="slate">Pending</StatusBadge>
            },
            { key: 'status', header: 'Status', render: (t) => <TestWorkflowBadge status={t.status} /> }
          ]}
        />
      )}

      {createDefaults && (
        <LabTestCreateModal
          initialSubCategory={createDefaults.subCategory}
          initialTestTypeCode={createDefaults.testTypeCode}
          onClose={() => setCreateDefaults(null)}
          onCreated={(created) => {
            setCreateDefaults(null)
            reload()
            navigate(`/laboratory/${created.id}`)
          }}
        />
      )}
    </>
  )
}
