import { contextBridge, ipcRenderer } from 'electron'
import { IPC_CHANNELS, type IpcChannel } from '@shared/channels'
import type { IpcResult } from '@shared/types'

const allowed = new Set<string>(IPC_CHANNELS)

const api = {
  invoke: <T>(channel: IpcChannel, payload?: unknown): Promise<IpcResult<T>> => {
    if (!allowed.has(channel)) return Promise.resolve({ ok: false, error: { code: 'FORBIDDEN', message: 'Unknown channel' } })
    return ipcRenderer.invoke(channel, payload)
  },
  platform: process.platform
}

contextBridge.exposeInMainWorld('heartland', api)

export type HeartlandApi = typeof api
