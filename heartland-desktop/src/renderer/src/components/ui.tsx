import {
  createContext,
  forwardRef,
  useCallback,
  useContext,
  useEffect,
  useState,
  type InputHTMLAttributes,
  type ReactNode
} from 'react'
import {
  AlertTriangle,
  CheckCircle2,
  Eye,
  EyeOff,
  Inbox,
  Info,
  Loader2,
  X,
  XCircle
} from 'lucide-react'
import clsx from 'clsx'
import { sanitizeNumericCellValue } from '../utils/excelGridNav'

export function Spinner({ label = 'Loading workstation data…' }: { label?: string }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2.5 py-16 text-slate-400" role="status">
      <div className="relative flex h-10 w-10 items-center justify-center rounded-xl bg-brand-50 text-brand-600 shadow-xs">
        <Loader2 className="h-5 w-5 animate-spin" />
      </div>
      <span className="text-xs font-medium text-slate-500">{label}</span>
    </div>
  )
}

export function Alert({
  kind = 'error',
  children,
  onDismiss
}: {
  kind?: 'error' | 'success' | 'warning' | 'info'
  children: ReactNode
  onDismiss?: () => void
}) {
  const styles = {
    error: 'border-rose-200 bg-rose-50/70 text-rose-900 border-l-4 border-l-rose-500',
    success: 'border-emerald-200 bg-emerald-50/70 text-emerald-900 border-l-4 border-l-emerald-500',
    warning: 'border-amber-200 bg-amber-50/70 text-amber-900 border-l-4 border-l-amber-500',
    info: 'border-sky-200 bg-sky-50/70 text-sky-900 border-l-4 border-l-sky-500'
  }[kind]

  const Icon = kind === 'success' ? CheckCircle2 : kind === 'error' ? XCircle : kind === 'info' ? Info : AlertTriangle
  const iconColor = kind === 'success' ? 'text-emerald-600' : kind === 'error' ? 'text-rose-600' : kind === 'info' ? 'text-sky-600' : 'text-amber-600'

  return (
    <div className={clsx('flex items-start justify-between gap-3 rounded-xl border p-3.5 text-xs shadow-xs transition-all', styles)} role="alert">
      <div className="flex items-start gap-2.5">
        <Icon className={clsx('mt-0.5 h-4 w-4 shrink-0', iconColor)} />
        <div className="leading-relaxed font-medium">{children}</div>
      </div>
      {onDismiss && (
        <button
          type="button"
          onClick={onDismiss}
          className="rounded-md p-1 text-slate-400 hover:text-slate-700"
          title="Dismiss alert"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      )}
    </div>
  )
}

export function EmptyState({
  title,
  hint,
  icon: CustomIcon,
  action
}: {
  title: string
  hint?: string
  icon?: React.ComponentType<{ className?: string }>
  action?: ReactNode
}) {
  const Icon = CustomIcon || Inbox
  return (
    <div className="flex flex-col items-center justify-center gap-2.5 py-14 px-4 text-center">
      <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-100 text-slate-400 shadow-inner">
        <Icon className="h-6 w-6" />
      </div>
      <div className="text-sm font-semibold text-slate-800">{title}</div>
      {hint && <div className="max-w-md text-xs text-slate-500 leading-normal">{hint}</div>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  )
}

type Tone = 'green' | 'red' | 'amber' | 'blue' | 'slate' | 'purple'
export function StatusBadge({ tone, children }: { tone: Tone; children: ReactNode }) {
  const styles = {
    green: 'bg-emerald-50 text-emerald-700 border-emerald-200/80',
    red: 'bg-rose-50 text-rose-700 border-rose-200/80',
    amber: 'bg-amber-50 text-amber-800 border-amber-200/80',
    blue: 'bg-sky-50 text-sky-700 border-sky-200/80',
    purple: 'bg-purple-50 text-purple-700 border-purple-200/80',
    slate: 'bg-slate-100 text-slate-600 border-slate-200/80'
  }[tone]

  const dotColor = {
    green: 'bg-emerald-500',
    red: 'bg-rose-500',
    amber: 'bg-amber-500',
    blue: 'bg-sky-500',
    purple: 'bg-purple-500',
    slate: 'bg-slate-400'
  }[tone]

  return (
    <span className={clsx('inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold tracking-tight shadow-sm', styles)}>
      <span className={clsx('h-1.5 w-1.5 rounded-full', dotColor)} />
      {children}
    </span>
  )
}

export function PageHeader({
  title,
  subtitle,
  actions,
  badge
}: {
  title: string
  subtitle?: string
  actions?: ReactNode
  badge?: ReactNode
}) {
  return (
    <div className="mb-6 flex flex-wrap items-center justify-between gap-4 border-b border-slate-200/70 pb-4">
      <div>
        <div className="flex items-center gap-2.5">
          <h1 className="text-xl font-bold tracking-tight text-slate-900">{title}</h1>
          {badge}
        </div>
        {subtitle && <p className="mt-1 text-xs text-slate-500 max-w-2xl">{subtitle}</p>}
      </div>
      {actions && <div className="flex items-center gap-2">{actions}</div>}
    </div>
  )
}

export function Field({
  label,
  error,
  children,
  hint
}: {
  label: string
  error?: string
  hint?: string
  children: ReactNode
}) {
  return (
    <label className="block space-y-1">
      <span className="label">{label}</span>
      {children}
      {hint && !error && <span className="block text-[11px] text-slate-400 leading-tight">{hint}</span>}
      {error && <span className="block text-[11px] font-medium text-rose-600">{error}</span>}
    </label>
  )
}

export function PasswordInput({ className, ...props }: Omit<InputHTMLAttributes<HTMLInputElement>, 'type'>) {
  const [show, setShow] = useState(false)
  return (
    <div className="relative">
      <input
        {...props}
        type={show ? 'text' : 'password'}
        className={clsx('input pr-9 font-mono text-xs', className)}
      />
      <button
        type="button"
        tabIndex={-1}
        onClick={() => setShow((v) => !v)}
        aria-label={show ? 'Hide password' : 'Show password'}
        title={show ? 'Hide password' : 'Show password'}
        className="absolute inset-y-0 right-0 flex items-center px-2.5 text-slate-400 hover:text-slate-600 transition-colors"
      >
        {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
      </button>
    </div>
  )
}

export function Modal({
  title,
  onClose,
  children,
  footer,
  wide
}: {
  title: string
  onClose: () => void
  children: ReactNode
  footer?: ReactNode
  wide?: boolean
}) {
  useEffect(() => {
    const h = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', h)
    return () => window.removeEventListener('keydown', h)
  }, [onClose])

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 backdrop-blur-sm bg-slate-950/40 animate-in fade-in duration-150"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={onClose}
    >
      <div
        className={clsx(
          'card flex max-h-[90vh] w-full flex-col overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-2xl animate-in zoom-in-95 duration-150',
          wide ? 'max-w-4xl' : 'max-w-lg'
        )}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-slate-100 bg-slate-50/50 px-5 py-3.5">
          <h2 className="text-sm font-bold tracking-tight text-slate-900">{title}</h2>
          <button
            type="button"
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 transition-colors"
            onClick={onClose}
            aria-label="Close"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto px-5 py-4">{children}</div>
        {footer && (
          <div className="flex items-center justify-end gap-2 border-t border-slate-100 bg-slate-50/60 px-5 py-3">
            {footer}
          </div>
        )}
      </div>
    </div>
  )
}

export function ConfirmDialog({
  title,
  message,
  confirmLabel = 'Confirm',
  danger,
  requireReason,
  onConfirm,
  onCancel
}: {
  title: string
  message: ReactNode
  confirmLabel?: string
  danger?: boolean
  requireReason?: boolean
  onConfirm: (reason: string) => Promise<void> | void
  onCancel: () => void
}) {
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const go = async () => {
    setBusy(true)
    setError(null)
    try {
      await onConfirm(reason)
    } catch (e) {
      setError((e as Error).message)
      setBusy(false)
    }
  }

  return (
    <Modal
      title={title}
      onClose={onCancel}
      footer={
        <>
          <button className="btn-secondary" onClick={onCancel} disabled={busy}>
            Cancel
          </button>
          <button
            className={danger ? 'btn-danger' : 'btn-primary'}
            onClick={go}
            disabled={busy || (requireReason && reason.trim().length < 3)}
          >
            {busy && <Loader2 className="h-3.5 w-3.5 animate-spin" />} {confirmLabel}
          </button>
        </>
      }
    >
      <div className="space-y-3.5 text-xs text-slate-700">
        <div>{message}</div>
        {requireReason && (
          <Field label="Reason (recorded in immutable audit log)">
            <textarea
              className="input font-sans text-xs"
              rows={2}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="State justification..."
            />
          </Field>
        )}
        {error && <Alert kind="error">{error}</Alert>}
      </div>
    </Modal>
  )
}

interface Toast {
  id: number
  kind: 'success' | 'error'
  text: string
}

const ToastCtx = createContext<(kind: Toast['kind'], text: string) => void>(() => undefined)
export const useToast = () => useContext(ToastCtx)

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([])

  const push = useCallback((kind: Toast['kind'], text: string) => {
    const id = Date.now() + Math.random()
    setToasts((t) => [...t, { id, kind, text }])
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 4500)
  }, [])

  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div className="fixed bottom-5 right-5 z-50 flex w-88 flex-col gap-2">
        {toasts.map((t) => (
          <div
            key={t.id}
            className={clsx(
              'flex items-start justify-between gap-3 rounded-xl border p-3.5 text-xs shadow-xl backdrop-blur-md animate-in slide-in-from-bottom-2 duration-150',
              t.kind === 'success'
                ? 'border-emerald-200/90 bg-white/95 text-emerald-950 border-l-4 border-l-emerald-500'
                : 'border-rose-200/90 bg-white/95 text-rose-950 border-l-4 border-l-rose-500'
            )}
          >
            <div className="flex items-start gap-2.5">
              {t.kind === 'success' ? (
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
              ) : (
                <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
              )}
              <span className="font-semibold leading-relaxed">{t.text}</span>
            </div>
            <button
              type="button"
              onClick={() => setToasts((prev) => prev.filter((x) => x.id !== t.id))}
              className="text-slate-400 hover:text-slate-600"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  )
}

export const fmtDate = (iso: string | null | undefined) => (iso ? new Date(iso).toLocaleDateString() : '—')
export const fmtDateTime = (iso: string | null | undefined) => (iso ? new Date(iso).toLocaleString() : '—')

export interface NumInputProps
  extends Omit<InputHTMLAttributes<HTMLInputElement>, 'type' | 'value' | 'onChange' | 'min' | 'max' | 'step'> {
  value: number | string | null | undefined
  onChangeNumber?: (val: number) => void
  onChangeNullable?: (val: number | null) => void
  onChangeText?: (val: string) => void
  allowNegative?: boolean
}

function toBlankableStr(v: number | string | null | undefined): string {
  if (v == null || v === '') return ''
  const n = typeof v === 'number' ? v : Number(v)
  if (!Number.isFinite(n) || n === 0) return ''
  return typeof v === 'string' ? v : String(v)
}

/**
 * Clean decimal numeric input without browser up/down arrows and without showing default zeros.
 */
export const NumInput = forwardRef<HTMLInputElement, NumInputProps>(function NumInput(
  { value, onChangeNumber, onChangeNullable, onChangeText, allowNegative = false, onBlur, ...rest },
  ref
) {
  const [draft, setDraft] = useState<string>(() => toBlankableStr(value))

  useEffect(() => {
    if (value == null || value === '') {
      setDraft((prev) => (prev === '' || prev === '-' || prev === '.' ? prev : ''))
      return
    }
    const n = typeof value === 'number' ? value : Number(value)
    if (!Number.isFinite(n)) {
      setDraft('')
      return
    }
    if (n === 0) {
      setDraft((prev) =>
        prev === '' || prev === '0' || prev === '0.' || prev === '0.0' || prev === '-0' || prev === '-' || prev === '.'
          ? prev
          : ''
      )
      return
    }
    setDraft((prev) => {
      const prevNum = prev === '' || prev === '-' || prev === '.' ? Number.NaN : Number(prev)
      if (Number.isFinite(prevNum) && prevNum === n) return prev
      return typeof value === 'string' ? value : String(value)
    })
  }, [value])

  const pattern = allowNegative ? /^-?\d*\.?\d*$/ : /^\d*\.?\d*$/

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const rawInput = e.target.value
    const raw = pattern.test(rawInput) ? rawInput : sanitizeNumericCellValue(rawInput, allowNegative)
    if (!pattern.test(raw)) return
    setDraft(raw)
    if (raw === '' || raw === '-' || raw === '.') {
      onChangeNumber?.(0)
      onChangeNullable?.(null)
      onChangeText?.(raw === '' ? '' : raw)
      return
    }
    const parsed = Number(raw)
    if (Number.isFinite(parsed)) {
      onChangeNumber?.(parsed)
      onChangeNullable?.(parsed)
      onChangeText?.(raw)
    }
  }

  return (
    <input
      {...rest}
      ref={ref}
      type="text"
      inputMode="decimal"
      autoComplete="off"
      value={draft}
      onChange={handleChange}
      onBlur={(e) => {
        if (draft === '-' || draft === '.' || draft === '-.') {
          setDraft('')
          onChangeNumber?.(0)
          onChangeNullable?.(null)
          onChangeText?.('')
        }
        onBlur?.(e)
      }}
    />
  )
})
