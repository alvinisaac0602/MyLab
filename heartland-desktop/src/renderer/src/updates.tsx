import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type { UpdateStateSnapshot } from '@shared/updates'
import { call } from './api'
import { useAuth } from './auth'
import { useToast } from './components/ui'

interface UpdatesCtxValue {
  state: UpdateStateSnapshot | null
  busy: boolean
  hasUnsavedWork: boolean
  unsavedLabels: string[]
  setUnsavedWork: (key: string, dirty: boolean, label?: string) => void
  checkForUpdates: () => Promise<void>
  downloadUpdate: () => Promise<void>
  installAndRestart: () => Promise<void>
  refresh: () => Promise<void>
}

const UpdatesCtx = createContext<UpdatesCtxValue | null>(null)

export function UpdatesProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth()
  const toast = useToast()
  const [state, setState] = useState<UpdateStateSnapshot | null>(null)
  const [busy, setBusy] = useState(false)
  const [dirtyMap, setDirtyMap] = useState<Record<string, string>>({})
  const lastNotifiedRef = useRef<string | null>(null)

  const refresh = useCallback(async () => {
    if (!user) return
    try {
      const next = await call<UpdateStateSnapshot>('updates:getState')
      setState(next)
    } catch {
      /* ignore transient fetch errors while offline/unauthenticated */
    }
  }, [user])

  useEffect(() => {
    if (!user) {
      setState(null)
      return
    }
    void refresh()
    const bridge = window.mylab ?? window.heartland
    const unsub = bridge?.onUpdateState?.((raw) => {
      const next = raw as UpdateStateSnapshot
      setState(next)
      if (next.status === 'UPDATE_AVAILABLE' && next.latestVersion && lastNotifiedRef.current !== `avail:${next.latestVersion}`) {
        lastNotifiedRef.current = `avail:${next.latestVersion}`
        toast('success', `MyLab update v${next.latestVersion} is available.`)
      } else if (next.status === 'DOWNLOADED' && next.latestVersion && lastNotifiedRef.current !== `dl:${next.latestVersion}`) {
        lastNotifiedRef.current = `dl:${next.latestVersion}`
        toast('success', `Update v${next.latestVersion} downloaded and ready to install in Settings.`)
      }
    })
    const onOnline = () => {
      void call<UpdateStateSnapshot>('updates:notifyOnline').then(setState).catch(() => {})
    }
    window.addEventListener('online', onOnline)
    return () => {
      unsub?.()
      window.removeEventListener('online', onOnline)
    }
  }, [user, refresh, toast])

  const setUnsavedWork = useCallback((key: string, dirty: boolean, label?: string) => {
    setDirtyMap((prev) => {
      const exists = Object.prototype.hasOwnProperty.call(prev, key)
      if (dirty) {
        const lbl = label || key
        if (exists && prev[key] === lbl) return prev
        return { ...prev, [key]: lbl }
      }
      if (!exists) return prev
      const copy = { ...prev }
      delete copy[key]
      return copy
    })
  }, [])

  const checkForUpdates = useCallback(async () => {
    setBusy(true)
    try {
      const next = await call<UpdateStateSnapshot>('updates:check')
      setState(next)
      if (next.status === 'UP_TO_DATE') {
        toast('success', `MyLab v${next.currentVersion} is up to date.`)
      } else if (next.status === 'OFFLINE') {
        toast('error', 'Currently offline. Update check queued until internet returns.')
      } else if (next.status === 'DISABLED_IN_DEV') {
        toast('error', next.error ?? 'Updates are disabled in development mode.')
      } else if (next.status === 'ERROR' && next.error) {
        toast('error', next.error)
      }
    } catch (e) {
      toast('error', (e as Error).message)
    } finally {
      setBusy(false)
    }
  }, [toast])

  const downloadUpdate = useCallback(async () => {
    setBusy(true)
    try {
      const next = await call<UpdateStateSnapshot>('updates:download')
      setState(next)
    } catch (e) {
      toast('error', (e as Error).message)
    } finally {
      setBusy(false)
    }
  }, [toast])

  const unsavedLabels = useMemo(() => Object.values(dirtyMap), [dirtyMap])
  const hasUnsavedWork = unsavedLabels.length > 0

  const installAndRestart = useCallback(async () => {
    if (hasUnsavedWork) {
      toast('error', `Save or discard unsaved changes (${unsavedLabels.join(', ')}) before restarting.`)
      return
    }
    setBusy(true)
    try {
      await call<{ installing: boolean; backupFile: string }>('updates:installAndRestart')
    } catch (e) {
      toast('error', (e as Error).message)
      setBusy(false)
    }
  }, [hasUnsavedWork, unsavedLabels, toast])

  return (
    <UpdatesCtx.Provider
      value={{
        state,
        busy,
        hasUnsavedWork,
        unsavedLabels,
        setUnsavedWork,
        checkForUpdates,
        downloadUpdate,
        installAndRestart,
        refresh
      }}
    >
      {children}
    </UpdatesCtx.Provider>
  )
}

export function useUpdates(): UpdatesCtxValue {
  const v = useContext(UpdatesCtx)
  if (!v) throw new Error('useUpdates inside UpdatesProvider')
  return v
}
