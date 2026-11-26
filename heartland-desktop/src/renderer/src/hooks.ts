import { useCallback, useEffect, useRef, useState } from 'react'

/** Loads data via an async function; exposes loading/error state and a reload trigger. */
export function useAsync<T>(loader: () => Promise<T>, deps: unknown[]) {
  const [data, setData] = useState<T | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const seq = useRef(0)
  const run = useCallback(() => {
    const id = ++seq.current
    setLoading(true)
    loader()
      .then((d) => id === seq.current && (setData(d), setError(null)))
      .catch((e: Error) => id === seq.current && setError(e.message))
      .finally(() => id === seq.current && setLoading(false))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps)
  useEffect(run, [run])
  return { data, error, loading, reload: run }
}

export const numOrNull = (s: string): number | null => (s.trim() === '' ? null : Number(s))
export const strOrNull = (s: string): string | null => (s.trim() === '' ? null : s.trim())
export const toStr = (n: number | string | null | undefined): string => (n == null ? '' : String(n))
