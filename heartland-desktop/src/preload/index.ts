import { contextBridge, ipcRenderer } from 'electron'
import { IPC_CHANNELS, UPDATE_STATE_EVENT, type IpcChannel } from '@shared/channels'
import type { IpcResult } from '@shared/types'

const allowed = new Set<string>(IPC_CHANNELS)

const api = {
  invoke: <T>(channel: IpcChannel, payload?: unknown): Promise<IpcResult<T>> => {
    if (!allowed.has(channel)) return Promise.resolve({ ok: false, error: { code: 'FORBIDDEN', message: 'Unknown channel' } })
    return ipcRenderer.invoke(channel, payload)
  },
  onUpdateState: (listener: (state: unknown) => void): (() => void) => {
    const wrapped = (_event: Electron.IpcRendererEvent, state: unknown) => listener(state)
    ipcRenderer.on(UPDATE_STATE_EVENT, wrapped)
    return () => ipcRenderer.removeListener(UPDATE_STATE_EVENT, wrapped)
  },
  platform: process.platform
}

contextBridge.exposeInMainWorld('mylab', api)
contextBridge.exposeInMainWorld('heartland', api)

export type MyLabApi = typeof api
export type HeartlandApi = MyLabApi
