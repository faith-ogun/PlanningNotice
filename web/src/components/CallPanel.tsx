import { useEffect, useRef } from 'react'
import {
  BellRing,
  CheckCircle2,
  Database,
  Hand,
  KeyRound,
  MessageSquareText,
  Pause,
  Phone,
  PhoneOff,
  Play,
  RotateCcw,
  SkipForward,
  Wrench,
} from 'lucide-react'
import { DRAFT_SMS, RESIDENT, SMS_SENDER, type CallEvent } from '../data/demo'
import type { useCallReplay } from '../lib/useCallReplay'

type Replay = ReturnType<typeof useCallReplay>

const STATUS = {
  idle: { label: 'Ready to call', tone: 'bg-hair text-slate', dot: 'bg-slate' },
  ringing: { label: 'Ringing', tone: 'bg-amber-soft text-amber-ink', dot: 'bg-amber' },
  connected: { label: 'On the call', tone: 'bg-forest-soft text-forest-deep', dot: 'bg-forest' },
  ended: { label: 'Call ended', tone: 'bg-hair text-slate', dot: 'bg-slate' },
} as const

function clockText(s: number) {
  const m = Math.floor(s / 60)
  const r = Math.floor(s % 60)
  return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`
}

function Line({ e, partial }: { e: Extract<CallEvent, { kind: 'say' }>; partial?: string }) {
  const agent = e.who === 'agent'
  return (
    <div className={`pn-rise flex ${agent ? 'justify-start' : 'justify-end'}`}>
      <div className={`max-w-[88%] ${agent ? '' : 'text-right'}`}>
        <div className={`kicker mb-1 ${agent ? 'text-forest' : ''}`}>{agent ? 'PlanningNotice' : 'Resident'}</div>
        <p
          className={`rounded-2xl px-3.5 py-2.5 text-left leading-snug ${
            agent ? 'rounded-tl-md bg-forest-soft text-ink' : 'rounded-tr-md bg-panel text-ink ring-1 ring-hair'
          } ${partial != null ? 'pn-caret' : ''}`}
        >
          {partial ?? e.text}
        </p>
      </div>
    </div>
  )
}

function Row({ e }: { e: CallEvent }) {
  if (e.kind === 'say') return <Line e={e} />
  if (e.kind === 'tool')
    return (
      <div className="pn-rise flex gap-2.5 rounded-xl border border-dashed border-hair-strong bg-paper px-3 py-2 text-sm text-slate">
        <Wrench className="mt-0.5 size-4 shrink-0 text-muted" aria-hidden />
        <p>
          <span className="font-mono font-semibold text-ink">{e.name}</span> · {e.summary}
        </p>
      </div>
    )
  if (e.kind === 'interrupt')
    return (
      <div className="pn-rise flex items-center gap-2.5 text-sm text-amber-ink">
        <Hand className="size-4 shrink-0" aria-hidden />
        <p>{e.text}</p>
      </div>
    )
  if (e.kind === 'status')
    return (
      <div className="pn-rise flex items-center gap-3 text-sm text-muted">
        <span className="h-px flex-1 bg-hair" />
        {e.status === 'ringing' ? 'Ringing' : e.status === 'connected' ? 'She answers' : 'Call ended'}
        {e.note ? ` · ${e.note}` : ''}
        <span className="h-px flex-1 bg-hair" />
      </div>
    )
  if (e.kind === 'sms')
    return (
      <div className="pn-rise flex items-center gap-2.5 text-sm font-semibold text-forest">
        <MessageSquareText className="size-4" aria-hidden /> Draft texted to her phone. No links.
      </div>
    )
  if (e.kind === 'schedule')
    return (
      <div className="pn-rise flex gap-2.5 rounded-xl bg-amber-soft px-3 py-2 text-sm text-amber-ink">
        <BellRing className="mt-0.5 size-4 shrink-0" aria-hidden />
        <p>{e.text}</p>
      </div>
    )
  return null
}

export function CallPanel({ call }: { call: Replay }) {
  const feed = useRef<HTMLDivElement>(null)
  const st = STATUS[call.status]
  const facts = call.visible.filter((e): e is Extract<CallEvent, { kind: 'fact' }> => e.kind === 'fact')

  useEffect(() => {
    feed.current?.scrollTo({ top: feed.current.scrollHeight, behavior: 'smooth' })
  }, [call.visible.length, call.speaking?.text])

  return (
    <section aria-label="Live call" className="flex h-full min-h-0 flex-col border-t border-hair bg-panel lg:border-l lg:border-t-0">
      {/* Call header */}
      <header className="border-b border-hair px-5 pb-4 pt-4">
        <div className="flex items-center justify-between">
          <span className="kicker">Sample call</span>
          <span className={`inline-flex items-center gap-2 rounded-full px-2.5 py-1 text-sm font-semibold ${st.tone}`}>
            <span className={`size-2 rounded-full ${st.dot} ${call.status === 'connected' || call.status === 'ringing' ? 'pn-pulse' : ''}`} />
            {st.label}
          </span>
        </div>
        <div className="mt-3 flex items-center gap-3.5">
          <div
            className={`grid size-12 place-items-center rounded-2xl ${
              call.status === 'ended' ? 'bg-hair text-slate' : 'bg-forest text-white'
            }`}
          >
            {call.status === 'ended' ? <PhoneOff className="size-6" /> : <Phone className={`size-6 ${call.status === 'ringing' ? 'pn-ring' : ''}`} />}
          </div>
          <div className="min-w-0 flex-1">
            <div className="text-lg font-bold leading-tight">{RESIDENT.label}</div>
            <div className="text-sm text-muted">{RESIDENT.phoneMasked}</div>
            <div className="text-sm text-muted">{RESIDENT.area}</div>
          </div>
          <div className="font-mono text-xl font-semibold tabular text-ink">{clockText(call.clock)}</div>
        </div>
        <div
          className={`mt-3 flex items-center gap-2 rounded-xl px-3 py-2 text-sm ${
            call.codeWordHeard ? 'bg-forest-soft text-forest-deep' : 'bg-paper text-muted'
          }`}
        >
          {call.codeWordHeard ? <CheckCircle2 className="size-4 shrink-0" /> : <KeyRound className="size-4 shrink-0" />}
          {call.codeWordHeard ? (
            <span>
              Code word <b>“{RESIDENT.codeWord}”</b> said in the first sentence
            </span>
          ) : (
            <span>Every call opens with her code word</span>
          )}
        </div>
      </header>

      {/* Transcript */}
      <div ref={feed} className="scroll-thin min-h-0 flex-1 space-y-3 overflow-y-auto px-5 py-4" aria-live="polite">
        {!call.started && (
          <div className="grid h-full place-items-center text-center">
            <div className="max-w-xs">
              <div className="mx-auto mb-3 grid size-14 place-items-center rounded-2xl bg-amber-soft text-amber-ink">
                <BellRing className="size-7" />
              </div>
              <p className="text-lg font-bold">A wind turbine has been applied for near her home</p>
              <p className="mt-1 text-muted">Press play to hear the call PlanningNotice makes, line by line, with the map following it.</p>
            </div>
          </div>
        )}
        {call.visible.map((e, i) => (e.kind === 'fact' ? null : <Row key={i} e={e} />))}
        {call.speaking && call.speaking.event.kind === 'say' && <Line e={call.speaking.event} partial={call.speaking.text} />}

        {call.smsSent && (
          <div className="pn-rise mx-auto mt-2 w-full max-w-[340px] rounded-[26px] bg-ink p-2.5 shadow-lg">
            <div className="rounded-[20px] bg-white px-3.5 pb-3.5 pt-2.5">
              <div className="mb-2 text-center text-sm text-muted">
                Text message from <b className="text-ink">{SMS_SENDER}</b>, her saved contact
              </div>
              <p className="whitespace-pre-line rounded-2xl rounded-tl-md bg-paper px-3 py-2.5 text-[0.92rem] leading-snug">{DRAFT_SMS}</p>
            </div>
          </div>
        )}
      </div>

      {/* Facts from the record */}
      <div className="border-t border-hair bg-paper/60 px-5 py-3">
        <div className="mb-2 flex items-center gap-2">
          <Database className="size-4 text-muted" aria-hidden />
          <span className="kicker">Said on this call, from the council record</span>
        </div>
        {facts.length === 0 ? (
          <p className="text-sm text-muted">Each fact the line says appears here with the field it came from.</p>
        ) : (
          <ul className="scroll-thin flex max-h-[7.5rem] flex-wrap gap-1.5 overflow-y-auto">
            {facts.map((f, i) => (
              <li key={i} className="pn-rise rounded-lg border border-hair bg-panel px-2.5 py-1 text-sm leading-snug" title={`From the field ${f.source}`}>
                <span className="text-muted">{f.label}</span> <b className="text-ink">{f.value}</b>
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* Controls */}
      <footer className="flex items-center gap-2 border-t border-hair px-5 py-3">
        {call.playing ? (
          <button onClick={call.pause} className="inline-flex items-center gap-2 rounded-xl bg-ink px-4 py-2.5 font-semibold text-white">
            <Pause className="size-4" /> Pause
          </button>
        ) : (
          <button
            onClick={call.play}
            className="inline-flex items-center gap-2 whitespace-nowrap rounded-xl bg-forest px-4 py-2.5 font-semibold text-white shadow-[var(--shadow-press)] transition active:translate-y-px active:shadow-none"
          >
            <Play className="size-4" /> {call.done ? 'Play again' : call.started ? 'Resume' : 'Play the call'}
          </button>
        )}
        <button onClick={call.step} className="inline-flex items-center gap-1.5 rounded-xl border border-hair-strong px-3 py-2.5 font-semibold text-slate hover:bg-paper">
          <SkipForward className="size-4" /> Step
        </button>
        <button onClick={call.restart} aria-label="Restart the call" className="rounded-xl border border-hair-strong p-2.5 text-slate hover:bg-paper">
          <RotateCcw className="size-4" />
        </button>
        <a href="#/judge" className="ml-auto text-right font-semibold leading-tight text-forest hover:underline">
          Take the real call
        </a>
      </footer>
    </section>
  )
}
