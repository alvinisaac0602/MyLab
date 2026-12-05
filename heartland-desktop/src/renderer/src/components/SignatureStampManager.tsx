import { useEffect, useRef, useState, type ChangeEvent, type PointerEvent } from 'react'
import { Eraser, PenTool, Save, ShieldCheck, Stamp, Trash2, Upload } from 'lucide-react'
import type { UserSignatureProfile } from '@shared/types'
import { call } from '../api'
import { Spinner, useToast } from './ui'

function fileToPngDataUrl(file: File, maxW: number, maxH: number): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onerror = () => reject(new Error('Failed to read image file'))
    reader.onload = () => {
      const img = new Image()
      img.onerror = () => reject(new Error('Unsupported or corrupted image file'))
      img.onload = () => {
        const scale = Math.min(1, maxW / img.width, maxH / img.height)
        const w = Math.max(1, Math.round(img.width * scale))
        const h = Math.max(1, Math.round(img.height * scale))
        const canvas = document.createElement('canvas')
        canvas.width = w
        canvas.height = h
        const ctx = canvas.getContext('2d')
        if (!ctx) return reject(new Error('Canvas context unavailable'))
        ctx.clearRect(0, 0, w, h)
        ctx.drawImage(img, 0, 0, w, h)
        resolve(canvas.toDataURL('image/png'))
      }
      img.src = String(reader.result ?? '')
    }
    reader.readAsDataURL(file)
  })
}

function generateCircularStampPng(labName: string, subtitle = 'TECHNICAL APPROVAL'): string {
  const size = 280
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')
  if (!ctx) return ''

  const cx = size / 2
  const cy = size / 2
  const ink = '#1e3a8a'

  ctx.clearRect(0, 0, size, size)
  ctx.strokeStyle = ink
  ctx.fillStyle = ink

  // Outer & inner concentric rings
  ctx.lineWidth = 4
  ctx.beginPath()
  ctx.arc(cx, cy, 126, 0, Math.PI * 2)
  ctx.stroke()

  ctx.lineWidth = 1.75
  ctx.beginPath()
  ctx.arc(cx, cy, 118, 0, Math.PI * 2)
  ctx.stroke()

  ctx.lineWidth = 1.5
  ctx.beginPath()
  ctx.arc(cx, cy, 82, 0, Math.PI * 2)
  ctx.stroke()

  // Draw curved arc text along upper & lower perimeter
  const drawArcText = (text: string, radius: number, startAngle: number, inward: boolean) => {
    const chars = text.split('')
    const step = (Math.PI * 1.15) / Math.max(chars.length, 1)
    const offset = startAngle - ((chars.length - 1) * step) / 2
    ctx.save()
    ctx.font = 'bold 13px sans-serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    chars.forEach((ch, idx) => {
      const a = offset + idx * step
      ctx.save()
      ctx.translate(cx + Math.cos(a) * radius, cy + Math.sin(a) * radius)
      ctx.rotate(a + (inward ? Math.PI / 2 : -Math.PI / 2))
      ctx.fillText(ch, 0, 0)
      ctx.restore()
    })
    ctx.restore()
  }

  const cleanName = (labName || 'LABORATORY').trim().toUpperCase().slice(0, 28)
  drawArcText(cleanName, 100, -Math.PI / 2, true)

  ctx.save()
  ctx.font = 'bold 11px sans-serif'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText('★  OFFICIAL LAB STAMP  ★', cx, cy - 14)
  ctx.font = 'bold 12px sans-serif'
  ctx.fillText(subtitle.toUpperCase().slice(0, 22), cx, cy + 4)
  ctx.font = '10px monospace'
  ctx.fillText('ISO/IEC 17025 · QUALITY', cx, cy + 22)
  ctx.restore()

  // Horizontal stamp bar lines inside center circle
  ctx.lineWidth = 1.2
  ctx.beginPath()
  ctx.moveTo(cx - 64, cy - 28)
  ctx.lineTo(cx + 64, cy - 28)
  ctx.moveTo(cx - 64, cy + 34)
  ctx.lineTo(cx + 64, cy + 34)
  ctx.stroke()

  return canvas.toDataURL('image/png')
}

export function SignatureStampManager({
  laboratoryName,
  laboratoryStampDataUrl,
  canManageSettings,
  onSaveLaboratoryStamp
}: {
  laboratoryName: string
  laboratoryStampDataUrl: string
  canManageSettings: boolean
  onSaveLaboratoryStamp: (dataUrl: string) => Promise<void>
}) {
  const toast = useToast()
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const drawingRef = useRef(false)
  const sigInputRef = useRef<HTMLInputElement>(null)
  const personalStampInputRef = useRef<HTMLInputElement>(null)
  const labStampInputRef = useRef<HTMLInputElement>(null)

  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [hasDrawnInk, setHasDrawnInk] = useState(false)
  const [signatureDataUrl, setSignatureDataUrl] = useState<string | null>(null)
  const [personalStampDataUrl, setPersonalStampDataUrl] = useState<string | null>(null)

  useEffect(() => {
    let active = true
    setLoading(true)
    call<UserSignatureProfile>('users:getMySignature')
      .then((profile) => {
        if (!active) return
        setSignatureDataUrl(profile.signatureDataUrl)
        setPersonalStampDataUrl(profile.stampDataUrl)
      })
      .catch((e) => {
        if (active) toast('error', e instanceof Error ? e.message : String(e))
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [toast])

  const getPoint = (e: PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current!
    const rect = canvas.getBoundingClientRect()
    return {
      x: ((e.clientX - rect.left) * canvas.width) / rect.width,
      y: ((e.clientY - rect.top) * canvas.height) / rect.height
    }
  }

  const handlePointerDown = (e: PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    canvas.setPointerCapture(e.pointerId)
    const pt = getPoint(e)
    drawingRef.current = true
    setHasDrawnInk(true)
    ctx.strokeStyle = '#0f172a'
    ctx.lineWidth = 2.4
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
    ctx.beginPath()
    ctx.moveTo(pt.x, pt.y)
  }

  const handlePointerMove = (e: PointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current) return
    const canvas = canvasRef.current
    const ctx = canvas?.getContext('2d')
    if (!canvas || !ctx) return
    const pt = getPoint(e)
    ctx.lineTo(pt.x, pt.y)
    ctx.stroke()
  }

  const handlePointerUp = (e: PointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current) return
    drawingRef.current = false
    canvasRef.current?.releasePointerCapture(e.pointerId)
  }

  const clearPad = () => {
    const canvas = canvasRef.current
    const ctx = canvas?.getContext('2d')
    if (!canvas || !ctx) return
    ctx.clearRect(0, 0, canvas.width, canvas.height)
    setHasDrawnInk(false)
  }

  const saveMyProfile = async (nextSig?: string | null, nextStamp?: string | null) => {
    setBusy(true)
    try {
      const resolvedSig =
        nextSig !== undefined ? nextSig : hasDrawnInk && canvasRef.current ? canvasRef.current.toDataURL('image/png') : signatureDataUrl
      const resolvedStamp = nextStamp !== undefined ? nextStamp : personalStampDataUrl
      const updated = await call<UserSignatureProfile>('users:updateMySignature', {
        signatureDataUrl: resolvedSig,
        stampDataUrl: resolvedStamp
      })
      setSignatureDataUrl(updated.signatureDataUrl)
      setPersonalStampDataUrl(updated.stampDataUrl)
      if (hasDrawnInk) clearPad()
      toast('success', 'Saved digital signature & personal stamp')
    } catch (e) {
      toast('error', e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }

  const handleUploadFile = async (
    e: ChangeEvent<HTMLInputElement>,
    kind: 'sig' | 'personalStamp' | 'labStamp'
  ) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    setBusy(true)
    try {
      const dataUrl =
        kind === 'sig' ? await fileToPngDataUrl(file, 440, 150) : await fileToPngDataUrl(file, 280, 280)
      if (kind === 'sig') {
        await saveMyProfile(dataUrl, undefined)
      } else if (kind === 'personalStamp') {
        await saveMyProfile(undefined, dataUrl)
      } else {
        await onSaveLaboratoryStamp(dataUrl)
      }
    } catch (err) {
      toast('error', err instanceof Error ? err.message : String(err))
      setBusy(false)
    }
  }

  const handleGenerateLabStamp = async () => {
    setBusy(true)
    try {
      const dataUrl = generateCircularStampPng(laboratoryName)
      await onSaveLaboratoryStamp(dataUrl)
    } catch (e) {
      toast('error', e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="card space-y-5 p-5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="flex items-center gap-2 font-semibold text-slate-900">
            <PenTool className="h-4 w-4 text-brand-700" /> Digital Signatures &amp; Official Stamps
          </h2>
          <p className="text-xs text-slate-500">
            Personal signatures and stamps appear automatically on approved reports, certificates, and HEL/F/15d equipment verification sheets.
          </p>
        </div>
      </div>

      {loading ? (
        <Spinner label="Loading signature profile…" />
      ) : (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
          {/* Personal Signature & Stamp */}
          <div className="space-y-3 rounded-lg border border-slate-200 bg-slate-50/70 p-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-800">My Checker / Approver Signature</h3>
              {signatureDataUrl && (
                <button
                  type="button"
                  className="text-xs font-medium text-red-600 hover:underline"
                  disabled={busy}
                  onClick={() => void saveMyProfile(null, undefined)}
                >
                  Remove saved signature
                </button>
              )}
            </div>

            <div className="space-y-2">
              <div className="text-[11px] font-medium text-slate-500">Draw signature below with mouse or touch:</div>
              <canvas
                ref={canvasRef}
                width={440}
                height={130}
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                className="h-28 w-full touch-none rounded border border-dashed border-slate-300 bg-white cursor-crosshair"
              />
              <div className="flex flex-wrap items-center gap-2">
                <button type="button" className="btn-secondary btn-sm" onClick={clearPad} disabled={busy}>
                  <Eraser className="h-3.5 w-3.5" /> Clear Pad
                </button>
                <button
                  type="button"
                  className="btn-secondary btn-sm"
                  disabled={busy}
                  onClick={() => sigInputRef.current?.click()}
                >
                  <Upload className="h-3.5 w-3.5" /> Upload Signature PNG/JPG
                </button>
                <input
                  ref={sigInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  className="hidden"
                  onChange={(e) => void handleUploadFile(e, 'sig')}
                />
                <button
                  type="button"
                  className="btn-primary btn-sm"
                  disabled={busy || (!hasDrawnInk && !signatureDataUrl)}
                  onClick={() => void saveMyProfile()}
                >
                  <Save className="h-3.5 w-3.5" /> Save My Signature
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 pt-2 sm:grid-cols-2">
              <div className="rounded border border-slate-200 bg-white p-2.5">
                <div className="mb-1 text-[11px] font-semibold text-slate-500">Saved Signature</div>
                {signatureDataUrl ? (
                  <img src={signatureDataUrl} alt="Saved user signature" className="h-14 w-full object-contain" />
                ) : (
                  <div className="flex h-14 items-center justify-center text-xs text-slate-400">No signature saved</div>
                )}
              </div>

              <div className="rounded border border-slate-200 bg-white p-2.5">
                <div className="mb-1 flex items-center justify-between text-[11px] font-semibold text-slate-500">
                  <span>Personal Checker Stamp</span>
                  {personalStampDataUrl && (
                    <button
                      type="button"
                      className="text-red-600 hover:underline"
                      disabled={busy}
                      onClick={() => void saveMyProfile(undefined, null)}
                    >
                      Clear
                    </button>
                  )}
                </div>
                {personalStampDataUrl ? (
                  <img src={personalStampDataUrl} alt="Personal stamp" className="mx-auto h-14 w-14 object-contain" />
                ) : (
                  <div className="flex h-14 flex-col items-center justify-center gap-1">
                    <button
                      type="button"
                      className="btn-secondary btn-sm py-1 text-[11px]"
                      disabled={busy}
                      onClick={() => personalStampInputRef.current?.click()}
                    >
                      <Upload className="h-3 w-3" /> Upload Stamp
                    </button>
                  </div>
                )}
                <input
                  ref={personalStampInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  className="hidden"
                  onChange={(e) => void handleUploadFile(e, 'personalStamp')}
                />
              </div>
            </div>
          </div>

          {/* Official Laboratory Stamp */}
          <div className="space-y-3 rounded-lg border border-slate-200 bg-slate-50/70 p-4">
            <div className="flex items-center justify-between">
              <h3 className="flex items-center gap-1.5 text-sm font-semibold text-slate-800">
                <Stamp className="h-4 w-4 text-brand-700" /> Official Laboratory Stamp
              </h3>
              <span className="inline-flex items-center gap-1 rounded bg-slate-200 px-2 py-0.5 text-[10px] font-semibold text-slate-700">
                <ShieldCheck className="h-3 w-3" /> {canManageSettings ? 'Editable by Director' : 'View Only'}
              </span>
            </div>
            <p className="text-xs text-slate-500">
              Embedded on issued certificates, test reports, and Technical Manager equipment verification PDFs.
            </p>

            <div className="flex items-center justify-center rounded border border-slate-200 bg-white p-4">
              {laboratoryStampDataUrl ? (
                <img src={laboratoryStampDataUrl} alt="Official laboratory stamp" className="h-32 w-32 object-contain" />
              ) : (
                <div className="flex h-32 items-center text-xs text-slate-400">No official laboratory stamp configured yet</div>
              )}
            </div>

            {canManageSettings && (
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  className="btn-primary btn-sm"
                  disabled={busy}
                  onClick={() => void handleGenerateLabStamp()}
                >
                  <Stamp className="h-3.5 w-3.5" /> Generate Circular Lab Stamp
                </button>
                <button
                  type="button"
                  className="btn-secondary btn-sm"
                  disabled={busy}
                  onClick={() => labStampInputRef.current?.click()}
                >
                  <Upload className="h-3.5 w-3.5" /> Upload Stamp PNG/JPG
                </button>
                <input
                  ref={labStampInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  className="hidden"
                  onChange={(e) => void handleUploadFile(e, 'labStamp')}
                />
                {laboratoryStampDataUrl && (
                  <button
                    type="button"
                    className="btn-secondary btn-sm text-red-600"
                    disabled={busy}
                    onClick={() => void onSaveLaboratoryStamp('')}
                  >
                    <Trash2 className="h-3.5 w-3.5" /> Remove
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  )
}
