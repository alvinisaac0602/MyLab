import type { IpcChannel } from '@shared/channels'
import type { IpcResult } from '@shared/types'
import type { HeartlandApi } from '../../preload'

declare global {
  interface Window {
    heartland: HeartlandApi
  }
}

export class ApiError extends Error {
  constructor(
    public code: string,
    message: string
  ) {
    super(message)
  }
}

let onUnauthenticated: (() => void) | null = null
export const setUnauthenticatedHandler = (fn: (() => void) | null): void => {
  onUnauthenticated = fn
}

/** Typed call into the main process. Throws ApiError on failure. */
export async function call<T>(channel: IpcChannel, payload?: unknown): Promise<T> {
  const res: IpcResult<T> = await window.heartland.invoke<T>(channel, payload)
  if (res.ok) return res.data
  if (res.error.code === 'UNAUTHENTICATED' && channel !== 'auth:login' && channel !== 'auth:logout') onUnauthenticated?.()
  throw new ApiError(res.error.code, res.error.message)
}
