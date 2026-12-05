import { useEffect, useRef, useState } from 'react'
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  ExternalLink,
  FileText,
  Info,
  Maximize2,
  Minimize2,
  Printer,
  X,
  ZoomIn,
  ZoomOut
} from 'lucide-react'
import type { ReportRevisionRecord } from '@shared/reports'
import { call } from '../api'
import { Alert, Spinner, StatusBadge, fmtDate, useToast } from './ui'

function formatFileSize(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 B'
  const kb = bytes / 1024
  return kb >= 1024 ? `${(kb / 1024).toFixed(2)} MB` : `${Math.round(kb)} KB`
}

export function ReportStatusBadge({ status }: { status: ReportRevisionRecord['status'] }) {
  const tone = status === 'ISSUED' ? 'green' : status === 'DRAFT' ? 'amber' : 'slate'
  return <StatusBadge tone={tone}>{status}</StatusBadge>
}

type ZoomOption = 'page-width' | 'page-fit' | '50' | '75' | '100' | '125' | '150' | '200'
const ZOOM_STEPS: ZoomOption[] = ['50', '75', '100', '125', '150', '200']

export function ReportPreviewModal({
  revision,
  reportReference,
  reportTitle,
  onClose
}: {
  revision: ReportRevisionRecord
  reportReference: string
  reportTitle: string
  onClose: () => void
}) {
  const toast = useToast()
  const iframeRef = useRef<HTMLIFrameElement>(null)
  const [blobUrl, setBlobUrl] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [page, setPage] = useState(1)
  const [zoom, setZoom] = useState<ZoomOption>('page-width')
  const [viewerNonce, setViewerNonce] = useState(0)
  const [fullscreen, setFullscreen] = useState(false)
  const [showInspector, setShowInspector] = useState(true)
  const [copiedHash, setCopiedHash] = useState(false)

  useEffect(() => {
    let active = true
    let createdUrl: string | null = null
    setError(null)
    setBlobUrl(null)
    setPage(1)

    call<{ fileName: string; base64: string }>('reports:preview', { revisionId: revision.id })
      .then((res) => {
        if (!active) return
        const bin = atob(res.base64)
        const bytes = new Uint8Array(bin.length)
        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
        const blob = new Blob([bytes], { type: 'application/pdf' })
        createdUrl = URL.createObjectURL(blob)
        setBlobUrl(createdUrl)
      })
      .catch((e) => {
        if (!active) return
        setError(e instanceof Error ? e.message : String(e))
      })

    return () => {
      active = false
      if (createdUrl) URL.revokeObjectURL(createdUrl)
    }
  }, [revision.id])

  const saveCopy = async () => {
    setBusy(true)
    try {
      const res = await call<{ saved: boolean; path?: string }>('reports:saveAs', { revisionId: revision.id })
      if (res.saved) toast('success', `Saved PDF to ${res.path ?? 'selected path'}`)
    } catch (e) {
      toast('error', e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }

  const openExternally = async () => {
    setBusy(true)
    try {
      await call('reports:open', { revisionId: revision.id })
    } catch (e) {
      toast('error', e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }

  const printPdf = () => {
    try {
      iframeRef.current?.contentWindow?.focus()
      iframeRef.current?.contentWindow?.print()
    } catch {
      toast('error', 'Inline print unavailable; use Open Externally or Save Copy.')
    }
  }

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        onClose()
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'p') {
        e.preventDefault()
        if (blobUrl) printPdf()
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault()
        void saveCopy()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [blobUrl, revision.id])

  const stepZoom = (dir: -1 | 1) => {
    const curIdx = ZOOM_STEPS.indexOf(zoom)
    const baseIdx = curIdx === -1 ? 2 : curIdx
    const nextIdx = Math.max(0, Math.min(ZOOM_STEPS.length - 1, baseIdx + dir))
    setZoom(ZOOM_STEPS[nextIdx])
    setViewerNonce((n) => n + 1)
  }

  const changePage = (next: number) => {
    setPage(Math.max(1, next))
    setViewerNonce((n) => n + 1)
  }

  const copySha256 = async () => {
    try {
      await navigator.clipboard.writeText(revision.sha256)
      setCopiedHash(true)
      setTimeout(() => setCopiedHash(false), 1800)
    } catch {
      toast('error', 'Could not copy SHA-256 to clipboard')
    }
  }

  const viewerSrc = blobUrl ? `${blobUrl}#page=${page}&zoom=${zoom}&toolbar=0&navpanes=0` : null

  return (
    <div
      className={`fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 backdrop-blur-sm ${
        fullscreen ? 'p-0' : 'p-3 sm:p-6'
      }`}
    >
      <div
        className={`flex flex-col overflow-hidden border border-slate-700/80 bg-slate-900 shadow-2xl ${
          fullscreen ? 'h-full w-full rounded-none' : 'h-[92vh] w-full max-w-[1440px] rounded-xl'
        }`}
      >
        {/* Top Dark Viewer Toolbar */}
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 bg-slate-900 px-4 py-2.5 text-slate-100">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-brand-600/20 text-brand-400">
              <FileText className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="truncate font-mono text-sm font-semibold text-white">
                  {reportReference} — Rev {revision.revisionNo}
                </span>
                <ReportStatusBadge status={revision.status} />
              </div>
              <div className="truncate text-xs text-slate-400">{reportTitle}</div>
            </div>
          </div>

          {/* Center Viewer Controls */}
          <div className="flex flex-wrap items-center gap-1.5">
            <div className="flex items-center rounded-lg border border-slate-700 bg-slate-800/90 px-1 py-0.5 text-xs">
              <button
                type="button"
                title="Previous Page"
                disabled={page <= 1}
                onClick={() => changePage(page - 1)}
                className="rounded p-1 text-slate-300 hover:bg-slate-700 disabled:opacity-40"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
              </button>
              <span className="px-1.5 text-slate-400">Page</span>
              <input
                type="number"
                min={1}
                value={page}
                onChange={(e) => changePage(Math.max(1, Number(e.target.value) || 1))}
                className="w-10 rounded bg-slate-900 px-1 py-0.5 text-center font-mono text-xs text-white outline-none focus:ring-1 focus:ring-brand-500"
              />
              <button
                type="button"
                title="Next Page"
                onClick={() => changePage(page + 1)}
                className="rounded p-1 text-slate-300 hover:bg-slate-700"
              >
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>

            <div className="flex items-center rounded-lg border border-slate-700 bg-slate-800/90 px-1 py-0.5 text-xs">
              <button
                type="button"
                title="Zoom Out"
                onClick={() => stepZoom(-1)}
                className="rounded p-1 text-slate-300 hover:bg-slate-700"
              >
                <ZoomOut className="h-3.5 w-3.5" />
              </button>
              <select
                aria-label="PDF zoom level"
                value={zoom}
                onChange={(e) => {
                  setZoom(e.target.value as ZoomOption)
                  setViewerNonce((n) => n + 1)
                }}
                className="bg-transparent px-1.5 py-0.5 text-xs font-medium text-slate-100 outline-none"
              >
                <option className="bg-slate-900" value="page-width">Fit Width</option>
                <option className="bg-slate-900" value="page-fit">Fit Page</option>
                <option className="bg-slate-900" value="50">50%</option>
                <option className="bg-slate-900" value="75">75%</option>
                <option className="bg-slate-900" value="100">100%</option>
                <option className="bg-slate-900" value="125">125%</option>
                <option className="bg-slate-900" value="150">150%</option>
                <option className="bg-slate-900" value="200">200%</option>
              </select>
              <button
                type="button"
                title="Zoom In"
                onClick={() => stepZoom(1)}
                className="rounded p-1 text-slate-300 hover:bg-slate-700"
              >
                <ZoomIn className="h-3.5 w-3.5" />
              </button>
            </div>

            <button
              type="button"
              title="Toggle Document Inspector"
              onClick={() => setShowInspector((v) => !v)}
              className={`rounded-lg border px-2.5 py-1.5 text-xs font-medium transition ${
                showInspector
                  ? 'border-brand-500/60 bg-brand-600/20 text-brand-300'
                  : 'border-slate-700 bg-slate-800 text-slate-300 hover:bg-slate-700'
              }`}
            >
              <Info className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              title={fullscreen ? 'Exit Fullscreen' : 'Fullscreen'}
              onClick={() => setFullscreen((v) => !v)}
              className="rounded-lg border border-slate-700 bg-slate-800 p-1.5 text-slate-300 hover:bg-slate-700"
            >
              {fullscreen ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
            </button>
          </div>

          {/* Right Action Controls */}
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={!blobUrl || busy}
              onClick={printPdf}
              title="Print (Ctrl+P)"
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-100 hover:bg-slate-700 disabled:opacity-50"
            >
              <Printer className="h-3.5 w-3.5" /> Print
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void openExternally()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-100 hover:bg-slate-700 disabled:opacity-50"
            >
              <ExternalLink className="h-3.5 w-3.5" /> Open Externally
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void saveCopy()}
              title="Save Copy (Ctrl+S)"
              className="inline-flex items-center gap-1.5 rounded-lg bg-brand-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-brand-500 disabled:opacity-50"
            >
              <Download className="h-3.5 w-3.5" /> Save Copy
            </button>
            <button
              type="button"
              title="Close (Esc)"
              onClick={onClose}
              className="rounded-lg border border-slate-700 bg-slate-800 p-1.5 text-slate-300 hover:bg-red-600/20 hover:text-red-300"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </header>

        {/* Main Workspace */}
        <div className="flex min-h-0 flex-1 overflow-hidden">
          <div className="relative flex-1 overflow-hidden bg-slate-800/70">
            {error && (
              <div className="p-6">
                <Alert>{error}</Alert>
              </div>
            )}
            {!error && !viewerSrc && (
              <div className="flex h-full items-center justify-center text-slate-300">
                <Spinner label="Rendering high-resolution PDF preview…" />
              </div>
            )}
            {viewerSrc && (
              <iframe
                key={viewerNonce}
                ref={iframeRef}
                src={viewerSrc}
                title={`${reportReference} Revision ${revision.revisionNo}`}
                className="h-full w-full border-0 bg-slate-700"
              />
            )}
          </div>

          {showInspector && (
            <aside className="hidden w-72 shrink-0 flex-col justify-between overflow-y-auto border-l border-slate-800 bg-slate-900/95 p-4 text-xs text-slate-300 md:flex">
              <div className="space-y-4">
                <div>
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    Document Details
                  </div>
                  <dl className="mt-2 space-y-2.5">
                    <div>
                      <dt className="text-slate-500">Reference</dt>
                      <dd className="font-mono font-semibold text-white">{reportReference}</dd>
                    </div>
                    <div>
                      <dt className="text-slate-500">Revision &amp; Status</dt>
                      <dd className="mt-0.5 flex items-center gap-2">
                        <span className="font-mono text-white">Rev {revision.revisionNo}</span>
                        <ReportStatusBadge status={revision.status} />
                      </dd>
                    </div>
                    <div>
                      <dt className="text-slate-500">File Size</dt>
                      <dd className="font-mono text-slate-200">{formatFileSize(revision.sizeBytes)}</dd>
                    </div>
                    <div>
                      <dt className="text-slate-500">Generated</dt>
                      <dd className="text-slate-200">{fmtDate(revision.generatedAt)}</dd>
                    </div>
                    {revision.issuedAt && (
                      <div>
                        <dt className="text-slate-500">Issued</dt>
                        <dd className="text-slate-200">{fmtDate(revision.issuedAt)}</dd>
                      </div>
                    )}
                    {revision.notes && (
                      <div>
                        <dt className="text-slate-500">Revision Notes</dt>
                        <dd className="text-slate-200">{revision.notes}</dd>
                      </div>
                    )}
                  </dl>
                </div>

                <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-3">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                      SHA-256 Digest
                    </span>
                    <button
                      type="button"
                      onClick={() => void copySha256()}
                      className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] text-brand-400 hover:bg-slate-800"
                    >
                      {copiedHash ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                      {copiedHash ? 'Copied' : 'Copy'}
                    </button>
                  </div>
                  <div className="mt-1.5 break-all font-mono text-[11px] leading-relaxed text-slate-300">
                    {revision.sha256}
                  </div>
                </div>
              </div>

              <div className="border-t border-slate-800 pt-3 text-[11px] text-slate-500">
                Shortcuts: <span className="font-mono text-slate-400">Ctrl+P</span> Print ·{' '}
                <span className="font-mono text-slate-400">Ctrl+S</span> Save ·{' '}
                <span className="font-mono text-slate-400">Esc</span> Close
              </div>
            </aside>
          )}
        </div>
      </div>
    </div>
  )
}
