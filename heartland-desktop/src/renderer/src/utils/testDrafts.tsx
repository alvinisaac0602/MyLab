import { createContext, useContext, useEffect, useRef, type MutableRefObject, type ReactNode } from 'react'

export type DraftKind = 'lab' | 'field'

export interface DraftStorageLike {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
  removeItem(key: string): void
}

export interface StoredTestDraft<T = unknown> {
  version: 1
  savedAt: string
  baseMeasurementId: number | null
  rawInput: T
}

export function draftKey(kind: DraftKind, testId: number): string {
  return `heartland.draft.${kind}.${testId}`
}

function defaultStorage(): DraftStorageLike | null {
  try {
    return typeof globalThis !== 'undefined' && 'localStorage' in globalThis ? globalThis.localStorage : null
  } catch {
    return null
  }
}

export function loadTestDraft<T>(
  kind: DraftKind,
  testId: number,
  latestMeasurementId: number | null,
  storage: DraftStorageLike | null = defaultStorage()
): StoredTestDraft<T> | null {
  if (!storage || !Number.isFinite(testId) || testId <= 0) return null
  try {
    const raw = storage.getItem(draftKey(kind, testId))
    if (!raw) return null
    const parsed = JSON.parse(raw) as Partial<StoredTestDraft<T>> | null
    if (!parsed || parsed.version !== 1 || parsed.rawInput === undefined) return null
    if ((parsed.baseMeasurementId ?? null) !== (latestMeasurementId ?? null)) {
      return null
    }
    return parsed as StoredTestDraft<T>
  } catch {
    return null
  }
}

export function saveTestDraft<T>(
  kind: DraftKind,
  testId: number,
  baseMeasurementId: number | null,
  rawInput: T,
  storage: DraftStorageLike | null = defaultStorage()
): StoredTestDraft<T> | null {
  if (!storage || !Number.isFinite(testId) || testId <= 0) return null
  const record: StoredTestDraft<T> = {
    version: 1,
    savedAt: new Date().toISOString(),
    baseMeasurementId: baseMeasurementId ?? null,
    rawInput
  }
  try {
    storage.setItem(draftKey(kind, testId), JSON.stringify(record))
    return record
  } catch {
    return null
  }
}

export function hasTestDraft(
  kind: DraftKind,
  testId: number,
  storage: DraftStorageLike | null = defaultStorage()
): boolean {
  if (!storage || !Number.isFinite(testId) || testId <= 0) return false
  try {
    return storage.getItem(draftKey(kind, testId)) != null
  } catch {
    return false
  }
}

export function clearTestDraft(
  kind: DraftKind,
  testId: number,
  storage: DraftStorageLike | null = defaultStorage()
): void {
  if (!storage || !Number.isFinite(testId) || testId <= 0) return
  try {
    storage.removeItem(draftKey(kind, testId))
  } catch {
    /* ignore storage cleanup errors */
  }
}

interface TestDraftContextValue {
  kind: DraftKind
  testId: number
  baseMeasurementId: number | null
  enabled: boolean
  suppressRef: MutableRefObject<boolean>
  onDraftSaved?: (savedAt: string) => void
}

const TestDraftContext = createContext<TestDraftContextValue | null>(null)

export function TestDraftProvider({
  kind,
  testId,
  baseMeasurementId,
  enabled,
  suppressRef,
  onDraftSaved,
  children
}: TestDraftContextValue & { children: ReactNode }) {
  return (
    <TestDraftContext.Provider
      value={{ kind, testId, baseMeasurementId, enabled, suppressRef, onDraftSaved }}
    >
      {children}
    </TestDraftContext.Provider>
  )
}

/**
 * Automatically preserves unsaved worksheet edits in localStorage across navigation/back/reloads
 * and flushes pending edits synchronously on component unmount or window close unless suppressed
 * (after saving to SQLite or explicitly discarding the draft).
 */
export function useDraftAutosave<T>(getSnapshot: () => T, enabled = true): void {
  const ctx = useContext(TestDraftContext)
  const getSnapshotRef = useRef(getSnapshot)
  getSnapshotRef.current = getSnapshot

  const initialJsonRef = useRef<string | null>(null)
  const lastWrittenJsonRef = useRef<string | null>(null)
  const pendingRef = useRef<{ snapshot: T; json: string } | null>(null)
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const sessionKey = ctx ? `${ctx.kind}:${ctx.testId}:${ctx.baseMeasurementId ?? 0}` : ''

  useEffect(() => {
    initialJsonRef.current = null
    lastWrittenJsonRef.current = null
    pendingRef.current = null
  }, [sessionKey])

  useEffect(() => {
    if (!ctx || !ctx.enabled || !enabled || ctx.suppressRef.current) return

    let snapshot: T
    let json: string
    try {
      snapshot = getSnapshotRef.current()
      json = JSON.stringify(snapshot)
    } catch {
      return
    }

    if (initialJsonRef.current === null) {
      initialJsonRef.current = json
      lastWrittenJsonRef.current = json
      return
    }

    if (json === lastWrittenJsonRef.current) return

    pendingRef.current = { snapshot, json }
    if (timerRef.current) clearTimeout(timerRef.current)
    timerRef.current = setTimeout(() => {
      timerRef.current = null
      if (ctx.suppressRef.current || !pendingRef.current) return
      const saved = saveTestDraft(ctx.kind, ctx.testId, ctx.baseMeasurementId, pendingRef.current.snapshot)
      if (saved) {
        lastWrittenJsonRef.current = pendingRef.current.json
        pendingRef.current = null
        ctx.onDraftSaved?.(saved.savedAt)
      }
    }, 200)
  })

  useEffect(() => {
    if (!ctx || !ctx.enabled || !enabled) return

    const flushPending = () => {
      if (timerRef.current) {
        clearTimeout(timerRef.current)
        timerRef.current = null
      }
      if (ctx.suppressRef.current || !pendingRef.current) return
      const saved = saveTestDraft(ctx.kind, ctx.testId, ctx.baseMeasurementId, pendingRef.current.snapshot)
      if (saved) {
        lastWrittenJsonRef.current = pendingRef.current.json
        pendingRef.current = null
      }
    }

    window.addEventListener('beforeunload', flushPending)
    return () => {
      window.removeEventListener('beforeunload', flushPending)
      flushPending()
    }
  }, [ctx?.kind, ctx?.testId, ctx?.baseMeasurementId, ctx?.enabled, enabled])
}
