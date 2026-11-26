import { useEffect, useRef, useState } from 'react'
import { Download, ExternalLink, Printer } from 'lucide-react'
import type { ReportRevisionRecord } from '@shared/reports'
import { call } from '../api'
import { Alert, Modal, Spinner, StatusBadge, fmtDate, useToast } from './ui'

export function ReportStatusBadge({ status }: { status: ReportRevisionRecord['status'] }) {
  const tone = status === 'ISSUED' ? 'green' : status === 'DRAFT' ? 'amber' : 'slate'
  return <StatusBadge tone={tone}>{status}</StatusBadge>
}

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

  useEffect(() => {
    let active = true
    let createdUrl: string | null = null
    setError(null)
    setBlobUrl(null)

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

  return (
    <Modal
      wide
      title={`${reportReference} — Rev ${revision.revisionNo}: ${reportTitle}`}
      onClose={onClose}
      footer={
        <>
          <div className="mr-auto flex items-center gap-2 text-xs text-slate-500">
            <ReportStatusBadge status={revision.status} />
            <span>Generated {fmtDate(revision.generatedAt)}</span>
            <span className="font-mono">SHA-256: {revision.sha256.slice(0, 12)}</span>
          </div>
          <button className="btn-secondary" disabled={!blobUrl || busy} onClick={printPdf}>
            <Printer className="h-4 w-4" /> Print
          </button>
          <button className="btn-secondary" disabled={busy} onClick={openExternally}>
            <ExternalLink className="h-4 w-4" /> Open Externally
          </button>
          <button className="btn-primary" disabled={busy} onClick={saveCopy}>
            <Download className="h-4 w-4" /> Save Copy
          </button>
        </>
      }
    >
      <div className="space-y-3">
        {error && <Alert>{error}</Alert>}
        {!error && !blobUrl && <Spinner label="Rendering PDF preview…" />}
        {blobUrl && (
          <iframe
            ref={iframeRef}
            src={blobUrl}
            title={`${reportReference} Revision ${revision.revisionNo}`}
            className="h-[68vh] w-full rounded border border-slate-200 bg-slate-100"
          />
        )}
      </div>
    </Modal>
  )
}
