import { useEffect, useState } from 'react'
import { fetchDetails, type Detail } from '../data/live'

/** Live details from the national register for a set of applications. */
export function useDetails(ids: number[]) {
  const key = ids.join(',')
  const [state, setState] = useState<{ key: string; details: Map<number, Detail>; error: string | null; loading: boolean }>({
    key: '',
    details: new Map(),
    error: null,
    loading: false,
  })

  useEffect(() => {
    if (!key) return
    let live = true
    setState((s) => ({ ...s, loading: true, error: null }))
    fetchDetails(key.split(',').map(Number))
      .then((details) => live && setState({ key, details, error: null, loading: false }))
      .catch((e: Error) => live && setState((s) => ({ ...s, error: e.message, loading: false })))
    return () => {
      live = false
    }
  }, [key])

  return state
}
