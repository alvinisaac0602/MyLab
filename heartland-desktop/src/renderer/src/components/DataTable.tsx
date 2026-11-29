import { useMemo, useState, type ReactNode } from 'react'
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Search,
  X
} from 'lucide-react'
import { EmptyState } from './ui'

export interface Column<T> {
  key: string
  header: string
  render: (row: T) => ReactNode
  /** Value used for sorting; omit to disable sorting on the column. */
  sortValue?: (row: T) => string | number
  className?: string
}

export function DataTable<T>({
  rows,
  columns,
  rowKey,
  searchText,
  emptyTitle = 'Nothing to show',
  emptyHint,
  toolbar,
  pageSize = 15
}: {
  rows: T[]
  columns: Column<T>[]
  rowKey: (r: T) => string | number
  /** Enables the search box; returns the text a row is matched against. */
  searchText?: (r: T) => string
  emptyTitle?: string
  emptyHint?: string
  toolbar?: ReactNode
  pageSize?: number
}) {
  const [q, setQ] = useState('')
  const [sort, setSort] = useState<{ key: string; dir: 1 | -1 } | null>(null)
  const [page, setPage] = useState(0)

  const filtered = useMemo(() => {
    let r = rows
    if (q && searchText) {
      const term = q.toLowerCase()
      r = r.filter((x) => searchText(x).toLowerCase().includes(term))
    }
    const col = columns.find((c) => c.key === sort?.key)
    if (sort && col?.sortValue) {
      const sv = col.sortValue
      r = [...r].sort((a, b) => (sv(a) > sv(b) ? 1 : sv(a) < sv(b) ? -1 : 0) * sort.dir)
    }
    return r
  }, [rows, q, sort, columns, searchText])

  const pages = Math.max(1, Math.ceil(filtered.length / pageSize))
  const cur = Math.min(page, pages - 1)
  const visible = filtered.slice(cur * pageSize, (cur + 1) * pageSize)

  return (
    <div className="card overflow-hidden rounded-xl border border-slate-200/80 bg-white shadow-xs">
      {(searchText || toolbar) && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 bg-slate-50/50 px-4 py-3">
          {searchText ? (
            <div className="relative w-72">
              <Search className="absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-400" />
              <input
                className="input pl-8.5 pr-8 py-1.5 text-xs rounded-lg"
                placeholder="Search table records..."
                value={q}
                onChange={(e) => {
                  setQ(e.target.value)
                  setPage(0)
                }}
              />
              {q && (
                <button
                  type="button"
                  onClick={() => {
                    setQ('')
                    setPage(0)
                  }}
                  className="absolute right-2.5 top-2.5 rounded text-slate-400 hover:text-slate-600"
                  title="Clear search"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          ) : (
            <span />
          )}

          <div className="flex items-center gap-2">
            {searchText && q && (
              <span className="rounded-full bg-brand-50 px-2.5 py-0.5 text-[11px] font-semibold text-brand-700">
                {filtered.length} found
              </span>
            )}
            {toolbar}
          </div>
        </div>
      )}

      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-left text-xs">
          <thead className="border-b border-slate-100 bg-slate-50/80 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
            <tr>
              {columns.map((c) => (
                <th key={c.key} className={`px-4 py-3 font-semibold ${c.className ?? ''}`}>
                  {c.sortValue ? (
                    <button
                      type="button"
                      className="inline-flex items-center gap-1.5 uppercase transition-colors hover:text-slate-900 focus:outline-none"
                      onClick={() =>
                        setSort((s) =>
                          s?.key === c.key
                            ? { key: c.key, dir: (s.dir * -1) as 1 | -1 }
                            : { key: c.key, dir: 1 }
                        )
                      }
                    >
                      <span>{c.header}</span>
                      {sort?.key === c.key ? (
                        sort.dir === 1 ? (
                          <ChevronUp className="h-3 w-3 text-brand-600" />
                        ) : (
                          <ChevronDown className="h-3 w-3 text-brand-600" />
                        )
                      ) : (
                        <span className="opacity-0 group-hover:opacity-100 text-slate-300">↕</span>
                      )}
                    </button>
                  ) : (
                    c.header
                  )}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 text-slate-700">
            {visible.map((r) => (
              <tr
                key={rowKey(r)}
                className="transition-colors hover:bg-slate-50/80"
              >
                {columns.map((c) => (
                  <td key={c.key} className={`px-4 py-2.5 align-middle ${c.className ?? ''}`}>
                    {c.render(r)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {visible.length === 0 && (
        <EmptyState
          title={q ? 'No matching records found' : emptyTitle}
          hint={q ? 'Try clearing or modifying your search terms.' : emptyHint}
          action={
            q ? (
              <button
                type="button"
                onClick={() => setQ('')}
                className="btn-secondary btn-xs mt-2"
              >
                Clear Search
              </button>
            ) : undefined
          }
        />
      )}

      {filtered.length > pageSize && (
        <div className="flex flex-wrap items-center justify-between border-t border-slate-100 bg-slate-50/40 px-4 py-2.5 text-xs text-slate-500">
          <span className="font-medium text-slate-600">
            Showing <span className="font-semibold text-slate-900">{cur * pageSize + 1}</span>–
            <span className="font-semibold text-slate-900">
              {Math.min((cur + 1) * pageSize, filtered.length)}
            </span>{' '}
            of <span className="font-semibold text-slate-900">{filtered.length}</span> records
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              className="btn-secondary btn-xs flex items-center gap-1"
              disabled={cur === 0}
              onClick={() => setPage(cur - 1)}
            >
              <ChevronLeft className="h-3 w-3" />
              Previous
            </button>
            <span className="px-2 text-[11px] font-semibold text-slate-700">
              {cur + 1} / {pages}
            </span>
            <button
              type="button"
              className="btn-secondary btn-xs flex items-center gap-1"
              disabled={cur >= pages - 1}
              onClick={() => setPage(cur + 1)}
            >
              Next
              <ChevronRight className="h-3 w-3" />
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
