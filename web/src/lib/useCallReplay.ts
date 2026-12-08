import { useCallback, useEffect, useMemo, useState } from 'react'
import type { CallEvent } from '../data/demo'

/**
 * Plays a call as a stream of events. The same event shapes will come from the
 * ConversationRelay bridge when Twilio is wired; until then this replays the sample.
 */
export function useCallReplay(events: CallEvent[], { fromUrl = true }: { fromUrl?: boolean } = {}) {
  // ?step=N opens the call with N events already shown: for stills and the demo video.
  const [count, setCount] = useState(() => {
    if (!fromUrl) return 0
    const n = Number(new URLSearchParams(window.location.search).get('step'))
    return Number.isFinite(n) && n > 0 ? Math.min(n, events.length) : 0
  }) // events fully shown
  const [words, setWords] = useState(0) // words spoken of events[count], when it is speech
  // ?play=1 starts the call as soon as the page opens (the landing page's "Hear the sample call").
  const [playing, setPlaying] = useState(() => fromUrl && new URLSearchParams(window.location.search).get('play') === '1')

  const current = events[count]
  const done = count >= events.length

  useEffect(() => {
    if (!playing) return
    if (!current) {
      setPlaying(false)
      return
    }
    let delay: number
    let next: () => void
    if (current.kind === 'say') {
      const total = current.text.split(' ').length
      if (words === 0) {
        delay = 550
        next = () => setWords(1)
      } else if (words < total) {
        delay = current.who === 'agent' ? 140 : 170
        next = () => setWords((w) => w + 1)
      } else {
        delay = 500
        next = () => {
          setCount((c) => c + 1)
          setWords(0)
        }
      }
    } else {
      delay =
        current.kind === 'status' && current.status === 'connected'
          ? 2600
          : current.kind === 'fact'
            ? 420
            : current.kind === 'status'
              ? 400
              : 900
      next = () => setCount((c) => c + 1)
    }
    const t = window.setTimeout(next, delay)
    return () => window.clearTimeout(t)
  }, [playing, current, words])

  const visible = useMemo(() => events.slice(0, count), [events, count])
  const speaking = current?.kind === 'say' && words > 0 ? { event: current, text: current.text.split(' ').slice(0, words).join(' ') } : null

  const status = useMemo(() => {
    let s: 'idle' | 'ringing' | 'connected' | 'ended' = 'idle'
    for (const e of visible) if (e.kind === 'status') s = e.status
    return s
  }, [visible])

  const focus = useMemo(() => {
    let f: 'home' | 'route' | 'app' | null = null
    for (const e of visible) if (e.kind === 'tool' && e.focus) f = e.focus
    return f
  }, [visible])

  const clock = useMemo(() => {
    if (status === 'idle' || status === 'ringing') return 0
    const last = speaking ? speaking.event.at + words * 0.38 : (visible.at(-1)?.at ?? 0)
    const connectedAt = events.find((e) => e.kind === 'status' && e.status === 'connected')?.at ?? 0
    return Math.max(0, last - connectedAt)
  }, [status, speaking, words, visible, events])

  const codeWordHeard = visible.some((e) => e.kind === 'say' && e.codeWord) || (speaking?.event.kind === 'say' && speaking.event.codeWord && words > 8)
  const smsSent = visible.some((e) => e.kind === 'sms')

  const play = useCallback(() => {
    if (done) {
      setCount(0)
      setWords(0)
    }
    setPlaying(true)
  }, [done])
  const pause = useCallback(() => setPlaying(false), [])
  const restart = useCallback(() => {
    setCount(0)
    setWords(0)
    setPlaying(true)
  }, [])
  /** Jump to the moment just before event n; with `andPlay`, play on from there. */
  const seek = useCallback(
    (n: number, andPlay = false) => {
      setCount(Math.max(0, Math.min(events.length, n)))
      setWords(0)
      if (andPlay) setPlaying(true)
    },
    [events.length],
  )
  const step = useCallback(() => {
    setPlaying(false)
    setWords(0)
    setCount((c) => Math.min(events.length, c + 1))
  }, [events.length])

  return { visible, speaking, playing, done, status, focus, clock, codeWordHeard: Boolean(codeWordHeard), smsSent, play, pause, restart, step, seek, count, started: count > 0 || words > 0 }
}
