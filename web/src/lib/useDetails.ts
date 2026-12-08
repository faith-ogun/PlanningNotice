import { useEffect, useRef, useState } from 'react'
import { fetchDetails, type Detail, type RecordRef } from '../data/live'

/** Live details from the national register for snapshot rows, keyed by row id. */
export function useDetails(records: RecordRef[]) {
  const key = records.map((r) => r.id).join(',')
  const latest = useRef(records)
  latest.current = records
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
    fetchDetails(latest.current)
      .then((details) => live && setState({ key, details, error: null, loading: false }))
      .catch((e: Error) => live && setState((s) => ({ ...s, error: e.message, loading: false })))
    return () => {
      live = false
    }
  }, [key])

  return state
}
