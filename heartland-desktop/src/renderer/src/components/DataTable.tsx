import { useMemo, useState, type ReactNode } from 'react'
import { ChevronDown, ChevronUp, Search } from 'lucide-react'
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
    if (q && searchText) r = r.filter((x) => searchText(x).toLowerCase().includes(q.toLowerCase()))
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
    <div className="card overflow-hidden">
      {(searchText || toolbar) && (
        <div className="flex items-center justify-between gap-3 border-b border-slate-200 px-4 py-3">
          {searchText ? (
            <div className="relative w-72">
              <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-slate-400" />
              <input className="input pl-8" placeholder="Search…" value={q} onChange={(e) => (setQ(e.target.value), setPage(0))} />
            </div>
          ) : (
            <span />
          )}
          {toolbar}
        </div>
      )}
      <table className="w-full text-left text-sm">
        <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
          <tr>
            {columns.map((c) => (
              <th key={c.key} className={`px-4 py-2.5 font-semibold ${c.className ?? ''}`}>
                {c.sortValue ? (
                  <button className="inline-flex items-center gap-1 uppercase" onClick={() => setSort((s) => (s?.key === c.key ? { key: c.key, dir: (s.dir * -1) as 1 | -1 } : { key: c.key, dir: 1 }))}>
                    {c.header}
                    {sort?.key === c.key && (sort.dir === 1 ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />)}
                  </button>
                ) : (
                  c.header
                )}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {visible.map((r) => (
            <tr key={rowKey(r)} className="hover:bg-slate-50/70">
              {columns.map((c) => (
                <td key={c.key} className={`px-4 py-2.5 align-middle ${c.className ?? ''}`}>
                  {c.render(r)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {visible.length === 0 && <EmptyState title={q ? 'No matching records' : emptyTitle} hint={q ? 'Try a different search term.' : emptyHint} />}
      {filtered.length > pageSize && (
        <div className="flex items-center justify-between border-t border-slate-200 px-4 py-2 text-xs text-slate-500">
          <span>
            {filtered.length} records · page {cur + 1} of {pages}
          </span>
          <div className="flex gap-2">
            <button className="btn-secondary btn-sm" disabled={cur === 0} onClick={() => setPage(cur - 1)}>
              Previous
            </button>
            <button className="btn-secondary btn-sm" disabled={cur >= pages - 1} onClick={() => setPage(cur + 1)}>
              Next
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
