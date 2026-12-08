import { useEffect, useMemo, useRef, useState } from 'react'
import { CheckCircle2, Database, Maximize2, MessageSquareText, Pause, Phone, PhoneCall, Play, Radar, Wrench } from 'lucide-react'
import { CATEGORY_ORDER, type Dataset } from '../data/applications'
import { CALL, DEMO_AUTHORITY, DEMO_REF, DRAFT_SMS, RESIDENT, type CallEvent } from '../data/demo'
import { useCallReplay } from '../lib/useCallReplay'
import { useInView, useReducedMotion } from '../lib/motion'
import { MapView, type Camera } from '../components/MapView'

const RINGS = [
  { km: RESIDENT.everythingWithinKm, label: '500 m · everything' },
  { km: RESIDENT.bigWithinKm, label: '5 km · anything big' },
]
const ALL = new Set(CATEGORY_ORDER)

type Say = Extract<CallEvent, { kind: 'say' }>
type Fact = Extract<CallEvent, { kind: 'fact' }>

/** The moments a visitor can jump to, found in the sample call rather than numbered by hand. */
const SCENES: [string, number][] = (
  [
    ['Rings', (e: CallEvent) => e.kind === 'status' && e.status === 'ringing'],
    ['Code word', (e: CallEvent) => e.kind === 'say' && Boolean(e.codeWord)],
    ['Explains', (e: CallEvent) => e.kind === 'tool' && e.name === 'read_application'],
    ['Answers', (e: CallEvent) => e.kind === 'say' && e.who === 'resident' && e.text.includes('road')],
    ['Listens', (e: CallEvent) => e.kind === 'interrupt'],
    ['Drafts', (e: CallEvent) => e.kind === 'sms'],
    ['Follows up', (e: CallEvent) => e.kind === 'schedule'],
  ] as const
).map(([label, test]) => [label, CALL.findIndex(test)])

const INTRO_MS = 2600
const LOOP_GAP_MS = 5000

function clockText(s: number) {
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(Math.floor(s % 60)).padStart(2, '0')}`
}

/**
 * The landing page's product shot, live: the real map and the sample call, replayed
 * event by event while it is on screen, and looped. A visitor can pause it, jump to
 * any moment, drag the map and hover the applications on it.
 */
export function HeroDemo({ data }: { data: Dataset | null }) {
  const reduced = useReducedMotion()
  const [frameRef, inView] = useInView<HTMLDivElement>({ margin: '0px' })
  const call = useCallReplay(CALL, { fromUrl: false })
  const callRef = useRef(call)
  callRef.current = call

  const [phase, setPhase] = useState<'intro' | 'call'>('intro')
  const [userPaused, setUserPaused] = useState(false)
  const [camera, setCamera] = useState<Camera>({ kind: 'ireland', key: 0 })
  const [selectedId, setSelectedId] = useState<number | null>(null)
  const [live, setLive] = useState(false) // the still has faded out
  const want = inView && !userPaused && !reduced

  const demoId = useMemo(() => data?.apps.find((a) => a.authority === DEMO_AUTHORITY && a.ref === DEMO_REF)?.id ?? null, [data])
  const narrow = useMemo(() => window.matchMedia('(max-width: 640px)').matches, [])
  // From 1280 px her phone floats over the map's top right, so the camera keeps the route clear of it.
  const wide = useMemo(() => window.matchMedia('(min-width: 1280px)').matches, [])

  // Fade the still out once the map has had a moment to draw.
  useEffect(() => {
    if (!data) return
    const t = window.setTimeout(() => setLive(true), 900)
    return () => window.clearTimeout(t)
  }, [data])

  // With reduced motion, open mid-call and wait for the visitor to press play.
  useEffect(() => {
    if (!reduced) return
    setPhase('call')
    callRef.current.seek(12)
    callRef.current.pause()
  }, [reduced])

  // Off screen or paused by the visitor: stop. Back on screen mid-call: carry on.
  useEffect(() => {
    if (!want) callRef.current.pause()
    else if (phase === 'call' && !callRef.current.done) callRef.current.play()
  }, [want, phase])

  // The intro: the whole register, then the call starts.
  useEffect(() => {
    if (!want || phase !== 'intro' || !data) return
    const t = window.setTimeout(() => {
      setPhase('call')
      callRef.current.seek(0, true)
    }, INTRO_MS)
    return () => window.clearTimeout(t)
  }, [want, phase, data])

  // Loop: a pause on the finished call, then back to the whole country.
  useEffect(() => {
    if (!call.done || !want) return
    const t = window.setTimeout(() => {
      callRef.current.seek(0)
      callRef.current.pause()
      setPhase('intro')
    }, LOOP_GAP_MS)
    return () => window.clearTimeout(t)
  }, [call.done, want])

  // The map follows the call, as on the live screen.
  useEffect(() => {
    if (demoId == null) return
    if (call.focus === null) {
      setSelectedId(null)
      setCamera((c) => (c.kind === 'ireland' ? c : { kind: 'ireland', key: c.key + 1 }))
    } else {
      setSelectedId(demoId)
      setCamera((c) => ({ kind: call.focus === 'app' ? 'app' : 'route', key: c.key + 1 }))
    }
  }, [call.focus, demoId])

  const jump = (n: number) => {
    setUserPaused(false)
    setPhase('call')
    call.seek(n, true)
  }
  const toggle = () => {
    if (userPaused || !call.playing) {
      setUserPaused(false)
      if (phase === 'call') call.play()
    } else setUserPaused(true)
  }

  const lastSay = [...call.visible].reverse().find((e): e is Say => e.kind === 'say')
  const latest = call.visible.at(-1)
  const facts = call.visible.filter((e): e is Fact => e.kind === 'fact').slice(-3)
  const sceneIdx = SCENES.reduce((acc, [, at], i) => (call.count >= at && (call.started || phase === 'call') ? i : acc), -1)
  const progress = phase === 'intro' ? 0 : Math.min(1, call.count / CALL.length)
  const running = want && (phase === 'intro' || call.playing)

  const statusPill =
    phase === 'intro'
      ? { label: 'Reading the register', tone: 'bg-panel text-slate ring-1 ring-hair', dot: 'bg-leaf' }
      : call.status === 'ringing'
        ? { label: 'Ringing', tone: 'bg-amber-soft text-amber-ink', dot: 'bg-amber' }
        : call.status === 'connected'
          ? { label: `On the call ${clockText(call.clock)}`, tone: 'bg-forest-soft text-forest-deep', dot: 'bg-forest' }
          : call.status === 'ended'
            ? { label: 'Call ended', tone: 'bg-hair text-slate', dot: 'bg-slate' }
            : { label: 'Ready', tone: 'bg-panel text-slate ring-1 ring-hair', dot: 'bg-slate' }

  return (
    <div ref={frameRef} className="relative">
      <div className="overflow-hidden rounded-2xl border border-hair-strong bg-panel shadow-[0_30px_80px_-30px_rgb(11_74_37_/_.45)]">
        {/* Window bar */}
        <div className="flex items-center gap-1.5 border-b border-hair bg-paper px-3 py-2">
          <span className="size-2.5 rounded-full bg-[#ec6a5e]" />
          <span className="size-2.5 rounded-full bg-[#f4bf4f]" />
          <span className="size-2.5 rounded-full bg-[#61c554]" />
          <span className="ml-3 hidden rounded-md bg-panel px-2 py-0.5 font-mono text-[0.75rem] text-muted sm:inline">planningnotice · live</span>
          <span className={`ml-auto inline-flex items-center gap-2 rounded-full px-2.5 py-0.5 font-mono text-[0.78rem] font-semibold tabular xl:hidden ${statusPill.tone}`}>
            <span className={`size-2 rounded-full ${statusPill.dot} ${running ? 'pn-pulse' : ''}`} />
            {statusPill.label}
          </span>
        </div>

        {/* Stage: the map, with the call over it */}
        <div className="relative h-[420px] bg-[#eef2ec] sm:h-[440px]">
          {data && (
            <MapView
              apps={data.apps}
              byId={data.byId}
              enabled={ALL}
              selectedId={selectedId}
              onSelect={() => {}}
              home={RESIDENT.home}
              rings={RINGS}
              showRoute={selectedId != null && call.started}
              camera={camera}
              embedded
              fitPadding={{ top: 16, bottom: narrow ? 120 : 24, left: 16, right: 16 }}
              routePadding={
                narrow ? { top: 50, bottom: 200, left: 40, right: 40 } : wide ? { top: 70, bottom: 150, left: 60, right: 290 } : { top: 80, bottom: 160, left: 70, right: 70 }
              }
            />
          )}
          <img
            src="/landing/app-midcall.jpg"
            alt=""
            aria-hidden
            className={`pn-fade pointer-events-none absolute inset-0 h-full w-full object-cover object-left-top ${live ? 'opacity-0' : 'opacity-100'}`}
          />

          {/* Facts as they are said, each with its field */}
          <div className="pointer-events-none absolute left-3 top-3 flex max-w-[70%] flex-col items-start gap-1.5">
            {facts.map((f) => (
              <div key={f.label} className="pn-rise rounded-xl border border-hair bg-panel/95 px-3 py-1.5 shadow-[var(--shadow-panel)] backdrop-blur">
                <div className="text-[0.92rem] leading-tight">
                  <span className="text-muted">{f.label}</span> <b>{f.value}</b>
                </div>
                <div className="flex items-center gap-1 font-mono text-[0.7rem] text-muted">
                  <Database className="size-3" aria-hidden /> {f.source}
                </div>
              </div>
            ))}
          </div>

          {/* The call, as captions */}
          <div className="pointer-events-none absolute inset-x-3 bottom-8 flex flex-col gap-2">
            {phase === 'intro' ? (
              <div key="intro" className="pn-rise flex items-center gap-3 rounded-2xl border border-hair bg-panel/95 px-4 py-3 shadow-[var(--shadow-panel)] backdrop-blur">
                <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-forest-soft text-forest">
                  <Radar className="size-5" />
                </span>
                <p className="leading-snug">
                  <b>Reading the national register.</b>{' '}
                  <span className="text-slate">
                    {(data?.meta.count ?? 36571).toLocaleString('en-IE')} applications in the past year, checked against her home.
                  </span>
                </p>
              </div>
            ) : (
              <>
                {latest?.kind === 'tool' && !call.speaking && (
                  <div key={`tool-${call.count}`} className="pn-rise flex items-start gap-2 self-start rounded-xl border border-dashed border-hair-strong bg-paper/95 px-3 py-1.5 text-[0.88rem] text-slate backdrop-blur">
                    <Wrench className="mt-0.5 size-3.5 shrink-0 text-muted" aria-hidden />
                    <span className="line-clamp-2">
                      <b className="font-mono font-semibold text-ink">{latest.name}</b> · {latest.summary}
                    </span>
                  </div>
                )}
                {latest?.kind === 'interrupt' && (
                  <div key={`int-${call.count}`} className="pn-rise self-end rounded-xl bg-amber-soft px-3 py-1.5 text-[0.88rem] font-semibold text-amber-ink">
                    She talks over it. The line stops and listens.
                  </div>
                )}
                {(call.speaking?.event.kind === 'say' ? call.speaking.event : lastSay) && (
                  <Caption
                    e={(call.speaking?.event as Say | undefined) ?? lastSay!}
                    text={call.speaking ? call.speaking.text : lastSay!.text}
                    live={Boolean(call.speaking)}
                  />
                )}
              </>
            )}
          </div>
        </div>

        {/* Controls: pause, jump to a moment, open it full screen */}
        <div className="flex items-center gap-2 border-t border-hair bg-panel px-3 py-2.5">
          <button
            onClick={toggle}
            aria-label={running ? 'Pause the sample call' : 'Play the sample call'}
            className="grid size-9 shrink-0 place-items-center rounded-xl bg-forest text-white shadow-[var(--shadow-press)] transition hover:bg-forest-deep active:translate-y-px active:shadow-none"
          >
            {running ? <Pause className="size-4" /> : <Play className="size-4" />}
          </button>
          <div className="scroll-thin flex min-w-0 flex-1 gap-1 overflow-x-auto">
            {SCENES.map(([label, at], i) => (
              <button
                key={label}
                onClick={() => jump(at)}
                className={`relative shrink-0 overflow-hidden rounded-lg px-2 py-1.5 text-[0.86rem] font-semibold transition ${
                  i === sceneIdx ? 'bg-forest-soft text-forest-deep' : 'text-slate hover:bg-paper'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          <a
            href="/?play=1#/live"
            aria-label="Open the sample call full screen"
            title="Open it full screen"
            className="grid size-9 shrink-0 place-items-center rounded-xl border border-hair-strong text-forest hover:bg-forest-soft"
          >
            <Maximize2 className="size-4" />
          </a>
        </div>
        <div className="h-1 bg-hair">
          <div className="h-full bg-forest transition-[width] duration-500" style={{ width: `${progress * 100}%` }} />
        </div>
      </div>

      {/* Her phone, in step with the call */}
      <div className="pn-float absolute -right-7 -top-9 z-10 hidden w-[264px] xl:block">
        <PhoneCard call={call} intro={phase === 'intro'} />
      </div>
    </div>
  )
}

function Caption({ e, text, live }: { e: Say; text: string; live: boolean }) {
  const agent = e.who === 'agent'
  return (
    <div className={`flex ${agent ? 'justify-start' : 'justify-end'}`}>
      <div
        className={`max-w-[92%] rounded-2xl px-4 py-2.5 shadow-[var(--shadow-panel)] backdrop-blur ${
          agent ? 'rounded-bl-md bg-panel/95 ring-1 ring-hair' : 'rounded-br-md bg-forest text-white'
        }`}
      >
        <div className={`kicker mb-0.5 ${agent ? 'text-forest' : 'text-white/70'}`}>{agent ? 'PlanningNotice' : 'Resident'}</div>
        <p className={`line-clamp-4 leading-snug ${live ? 'pn-caret' : ''}`}>{text}</p>
      </div>
    </div>
  )
}

function PhoneCard({ call, intro }: { call: ReturnType<typeof useCallReplay>; intro: boolean }) {
  const state = intro || call.status === 'idle' ? 'waiting' : call.smsSent ? 'draft' : call.status === 'ringing' ? 'ringing' : 'call'
  return (
    <div className="rounded-[28px] bg-ink p-2 shadow-2xl">
      <div key={state} className="pn-rise min-h-[132px] rounded-[22px] bg-panel px-4 pb-4 pt-3">
        {state === 'waiting' && (
          <>
            <div className="flex items-center gap-2.5">
              <span className="grid size-9 place-items-center rounded-xl bg-forest-soft text-forest">
                <Phone className="size-4" />
              </span>
              <div className="leading-tight">
                <div className="font-bold">Her phone</div>
                <div className="text-sm text-muted">{RESIDENT.area}</div>
              </div>
            </div>
            <p className="mt-3 leading-snug text-slate">Nothing to do. PlanningNotice rings when something is lodged near her home.</p>
          </>
        )}
        {state === 'ringing' && (
          <>
            <div className="flex items-center gap-2.5">
              <span className="grid size-9 place-items-center rounded-xl bg-forest text-white">
                <PhoneCall className="pn-ring size-4" />
              </span>
              <div className="leading-tight">
                <div className="font-bold">PlanningNotice</div>
                <div className="text-sm text-muted">incoming call · saved contact</div>
              </div>
            </div>
            <p className="mt-3 leading-snug text-slate">The one number she saved at sign-up. She can ring it back to check.</p>
          </>
        )}
        {state === 'call' && (
          <>
            <div className="flex items-center gap-2.5">
              <span className="grid size-9 place-items-center rounded-xl bg-forest text-white">
                <PhoneCall className="size-4" />
              </span>
              <div className="leading-tight">
                <div className="font-bold">PlanningNotice</div>
                <div className="font-mono text-sm tabular text-muted">on the call · {clockText(call.clock)}</div>
              </div>
            </div>
            <p className="mt-3 rounded-2xl rounded-tl-md bg-forest-soft px-3 py-2 leading-snug">
              “Your code word is <b>{RESIDENT.codeWord}</b>.”
            </p>
            <div className={`mt-2 flex items-center gap-1.5 text-sm font-semibold ${call.codeWordHeard ? 'text-forest-deep' : 'text-muted'}`}>
              <CheckCircle2 className="size-4" /> {call.codeWordHeard ? 'Code word said first' : 'Listening for the code word'}
            </div>
          </>
        )}
        {state === 'draft' && (
          <>
            <div className="flex items-center gap-2.5">
              <span className="grid size-9 place-items-center rounded-xl bg-forest text-white">
                <MessageSquareText className="size-4" />
              </span>
              <div className="leading-tight">
                <div className="font-bold">Her draft submission</div>
                <div className="text-sm text-muted">from PlanningNotice · no links</div>
              </div>
            </div>
            <p className="mt-3 line-clamp-4 rounded-2xl rounded-tl-md bg-paper px-3 py-2 text-[0.9rem] leading-snug">{DRAFT_SMS.split('\n\n').slice(1, 3).join(' ')}</p>
          </>
        )}
      </div>
    </div>
  )
}
