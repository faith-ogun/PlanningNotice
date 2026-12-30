import { useCallback, useEffect, useRef, useState } from 'react'
import type { Call, Device } from '@twilio/voice-sdk'

/** What the call server sends while a call goes on (server/feed.py). */
export type FeedEvent =
  | { kind: 'status'; status: 'ringing' | 'connected' | 'ended'; note: string; at: number }
  | { kind: 'say'; who: 'agent' | 'resident'; text: string; at: number }
  | { kind: 'hearing'; who: 'resident'; text: string; at: number }
  | { kind: 'interrupt'; heard: string; at: number }
  | { kind: 'fact'; label: string; value: string; source: string; at: number }
  | { kind: 'letter'; text: string; at: number }

export type Way = 'browser' | 'dial' | 'phone'
export type LineStatus = { open: boolean; why: string; dial_in: string; minutes: number }
/** `waiting`: the page has shown the number and four digits, and the call has not come in yet. */
export type Phase = 'idle' | 'waiting' | 'starting' | 'ringing' | 'connected' | 'ended'

const NOT_LIVE: LineStatus = { open: false, why: 'The test line is not switched on yet.', dial_in: '', minutes: 4 }

async function ask<T>(path: string, body?: unknown): Promise<T> {
  const res = await fetch(`/api/judge/${path}`, body === undefined ? undefined : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
  if (!res.headers.get('content-type')?.includes('json')) throw new Error(NOT_LIVE.why)
  const data = await res.json()
  if (!res.ok) throw new Error(typeof data.detail === 'string' ? data.detail : 'That did not work. Try again.')
  return data as T
}

export function useJudgeCall() {
  const [line, setLine] = useState<LineStatus | null>(null)
  const [phase, setPhase] = useState<Phase>('idle')
  const [how, setHow] = useState<Way>('browser')
  const [codeWord, setCodeWord] = useState('')
  const [pin, setPin] = useState('')
  const [events, setEvents] = useState<FeedEvent[]>([])
  const [problem, setProblem] = useState('')
  const [clock, setClock] = useState(0)
  const [muted, setMuted] = useState(false)
  const call = useRef<Call | null>(null)
  const device = useRef<Device | null>(null)
  const run = useRef(0) // a new call makes the old one's updates stop

  const check = useCallback(() => ask<LineStatus>('status').then(setLine, () => setLine(NOT_LIVE)), [])
  useEffect(() => void check(), [check])

  useEffect(() => {
    if (phase !== 'connected') return
    const began = Date.now()
    const t = setInterval(() => setClock((Date.now() - began) / 1000), 250)
    return () => clearInterval(t)
  }, [phase])

  const watch = useCallback(async (id: string, mine: number, giveUpAfter = Infinity) => {
    let next = 0
    const began = Date.now()
    let misses = 0
    while (run.current === mine) {
      if (next === 0 && Date.now() - began > giveUpAfter) {
        setPin('')
        return setPhase('idle')
      }
      try {
        const got = await ask<{ events: FeedEvent[]; next: number; over: boolean }>(`watch/${id}?after=${next}`)
        if (run.current !== mine) return
        misses = 0
        next = got.next
        if (got.events.length) {
          setEvents((old) => [...old, ...got.events])
          for (const e of got.events) if (e.kind === 'status') setPhase(e.status)
        }
        if (got.over) return
      } catch {
        if (++misses > 4) return setPhase((p) => (p === 'idle' ? p : 'ended'))
        await new Promise((r) => setTimeout(r, 800))
      }
    }
  }, [])

  const begin = (via: Way) => {
    run.current += 1
    setHow(via)
    setEvents([])
    setProblem('')
    setClock(0)
    setMuted(false)
    setCodeWord('')
    setPin('')
    setPhase('starting')
    return run.current
  }
  const failed = (e: unknown) => {
    setProblem(e instanceof Error ? e.message : 'That did not work. Try again.')
    setPhase('idle')
    void check()
  }

  const ringMe = async (phone: string) => {
    const mine = begin('phone')
    try {
      const got = await ask<{ watch: string; code_word: string }>('ring', { phone, mine: true })
      setCodeWord(got.code_word)
      setPhase('ringing')
      void watch(got.watch, mine)
    } catch (e) {
      failed(e)
    }
  }

  /** Four digits to key in, so this page can follow a call made from any phone. */
  const readyToDial = async () => {
    const mine = begin('dial')
    try {
      const got = await ask<{ watch: string; pin: string }>('dial', {})
      setPin(got.pin)
      setPhase('waiting')
      void watch(got.watch, mine, 10 * 60_000)
    } catch (e) {
      failed(e)
    }
  }

  const talkHere = async () => {
    const mine = begin('browser')
    try {
      // Ask for the microphone first, so a "no" costs nothing and is explained.
      const mic = await navigator.mediaDevices.getUserMedia({ audio: true }).catch(() => {
        throw new Error('Your browser needs the microphone for this. Allow it in the address bar, then try again.')
      })
      mic.getTracks().forEach((t) => t.stop())
      const [{ Device }, got] = await Promise.all([import('@twilio/voice-sdk'), ask<{ watch: string; code_word: string; token: string }>('browser', {})])
      setCodeWord(got.code_word)
      device.current = new Device(got.token, { logLevel: 'error' })
      device.current.audio?.outgoing(false)
      device.current.audio?.disconnect(false)
      const live = await device.current.connect({ params: { watch: got.watch } })
      call.current = live
      live.on('error', () => setProblem('The browser lost the call. Try again, or have it ring your phone.'))
      live.on('disconnect', () => {
        device.current?.destroy()
        if (run.current === mine) setPhase('ended')
      })
      void watch(got.watch, mine)
    } catch (e) {
      failed(e)
    }
  }

  const hangUp = () => call.current?.disconnect()
  const mute = () => {
    call.current?.mute(!muted)
    setMuted(!muted)
  }
  useEffect(
    () => () => {
      run.current += 1
      call.current?.disconnect()
      device.current?.destroy()
    },
    [],
  )

  const last = events.at(-1)
  return {
    line,
    phase,
    how,
    codeWord,
    pin,
    problem,
    clock,
    muted,
    events,
    hearing: last?.kind === 'hearing' ? last.text : '',
    letter: events.filter((e) => e.kind === 'letter').at(-1)?.text ?? '',
    ringMe,
    readyToDial,
    talkHere,
    hangUp,
    mute,
  }
}

export type JudgeCall = ReturnType<typeof useJudgeCall>
