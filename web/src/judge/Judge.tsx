import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Check, Copy, Database, FileText, Hand, KeyRound, Loader2, MessageCircleQuestion, Mic, MicOff, Phone, PhoneCall, PhoneForwarded, PhoneOff, Printer, ShieldQuestion, type LucideIcon } from 'lucide-react'
import { BIG, type Category, type Dataset } from '../data/applications'
import { DEMO_AUTHORITY, DEMO_REF, RESIDENT } from '../data/demo'
import { MapView } from '../components/MapView'
import { SiteFooter, SiteNav } from '../site/SiteChrome'
import { useTop } from '../site/DocPage'
import { useJudgeCall, type FeedEvent, type JudgeCall, type Way } from './useJudgeCall'

const ON = new Set<Category>(BIG)
const RINGS = [{ km: RESIDENT.bigWithinKm, label: '5 km · anything big' }]
const MAIN = 'inline-flex items-center justify-center gap-2.5 rounded-xl bg-forest px-5 py-3.5 text-lg font-bold text-white shadow-[var(--shadow-press)] transition hover:bg-forest-deep active:translate-y-px active:shadow-none disabled:opacity-40 disabled:shadow-none'
const QUIET = 'inline-flex items-center gap-2 rounded-xl border border-hair-strong bg-panel px-3.5 py-2.5 font-semibold text-slate hover:bg-paper'

export function Judge({ data }: { data: Dataset | null }) {
  useTop('Try the call')
  const call = useJudgeCall()
  const busy = call.phase === 'starting' || call.phase === 'ringing' || call.phase === 'connected'
  const live = useRef<HTMLDivElement>(null)
  // On a phone the call is below the buttons, so bring it into view when it starts.
  useEffect(() => {
    if (busy && window.innerWidth < 1024) live.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }, [busy])

  return (
    <div className="min-h-screen overflow-x-clip bg-paper">
      <SiteNav page="judge" />
      <main className="mx-auto max-w-[1320px] px-5 pb-16 pt-9 sm:px-8 sm:pt-11">
        <div className="kicker">Try the call · about two minutes</div>
        <h1 className="mt-2 text-[2.3rem] font-black leading-[1.05] tracking-[-0.03em] sm:text-[3rem]">Take the call Mary gets.</h1>
        <p className="mt-4 max-w-[62rem] text-xl leading-relaxed text-slate">
          You live near Knockcroghery, in the west of Ireland. A <b className="text-ink">169 metre wind turbine</b> is planned about a kilometre from your house. The
          notices are easy to miss: a few lines in a newspaper, a sign at the site, and a page on the council's website. So PlanningNotice rings you, and helps you write to the council.
        </p>

        <div className="mt-8 grid grid-cols-1 gap-6 lg:grid-cols-[400px_minmax(0,1fr)]">
          <div className="grid content-start gap-6">
            <Start call={call} busy={busy} />
            <TryThese events={call.events} />
          </div>
          <div ref={live} className="scroll-mt-20">
            <Live call={call} data={data} />
          </div>
        </div>
      </main>
      <SiteFooter />
    </div>
  )
}

/* ---------------------------------------------------------------- starting a call */

function Start({ call, busy }: { call: JudgeCall; busy: boolean }) {
  const [way, setWay] = useState<Way>('browser')
  const [phone, setPhone] = useState('')
  const [mine, setMine] = useState(false)
  const closed = call.line != null && !call.line.open
  const northAmerica = /^\+\s*1/.test(phone.trim())
  const full = /^\+\d{8,15}$/.test(phone.replace(/[^\d+]/g, ''))

  return (
    <section aria-label="Start the call" className="rounded-2xl border border-hair bg-panel p-5 shadow-[var(--shadow-panel)] sm:p-6">
      <div role="tablist" aria-label="How to take the call" className="grid grid-cols-3 gap-1 rounded-xl bg-paper p-1">
        {(
          [
            ['browser', 'Browser', Mic],
            ['dial', 'I’ll ring it', PhoneForwarded],
            ['phone', 'Ring me', Phone],
          ] as const
        ).map(([k, label, Icon]) => (
          <button
            key={k}
            role="tab"
            aria-selected={way === k}
            disabled={busy}
            onClick={() => {
              setWay(k)
              if (k === 'dial' && call.phase !== 'waiting' && !closed && call.line?.dial_in) void call.readyToDial()
            }}
            className={`flex items-center justify-center gap-2 whitespace-nowrap rounded-lg px-2 py-2.5 font-bold transition ${way === k ? 'bg-panel text-forest-deep shadow-[var(--shadow-panel)]' : 'text-slate hover:text-ink disabled:opacity-50'}`}
          >
            <Icon className="size-[1.1rem] shrink-0 max-sm:hidden" /> {label}
          </button>
        ))}
      </div>

      {closed ? (
        <div className="mt-5 rounded-xl bg-amber-soft px-4 py-3.5 text-amber-ink">
          <p className="font-bold">{call.line!.why}</p>
          <p className="mt-1">
            Meanwhile, <a href="/?play=1#/live" className="font-bold underline">play the sample call</a>.
          </p>
        </div>
      ) : way === 'browser' ? (
        <div className="mt-5">
          <button onClick={call.talkHere} disabled={busy} className={`${MAIN} w-full`}>
            {call.phase === 'starting' && call.how === 'browser' ? <Loader2 className="size-5 animate-spin" /> : <PhoneCall className="size-5" />}
            Take the call here
          </button>
          <p className="mt-3 leading-snug text-slate">Works in any country. Your browser will ask to use the microphone, and earphones help.</p>
        </div>
      ) : way === 'dial' ? (
        <Dial call={call} busy={busy} />
      ) : (
        <form
          className="mt-5"
          onSubmit={(e) => {
            e.preventDefault()
            if (full && mine && !busy && !northAmerica) void call.ringMe(phone)
          }}
        >
          <label htmlFor="judge-phone" className="font-bold">
            Your number, with the country code
          </label>
          <input
            id="judge-phone"
            type="tel"
            autoComplete="tel"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="+353 87 123 4567"
            className="mt-1.5 w-full rounded-xl border border-hair-strong px-3.5 py-3 text-lg outline-none focus:border-forest"
          />
          <label className="mt-3 flex cursor-pointer items-start gap-2.5 leading-snug">
            <input type="checkbox" checked={mine} onChange={(e) => setMine(e.target.checked)} className="mt-0.5 size-5 shrink-0 accent-[#106833]" />
            <span>This is my own phone, and an automated call to it now is fine.</span>
          </label>
          {northAmerica && (
            <p className="pn-rise mt-3 rounded-xl bg-amber-soft px-4 py-3 text-amber-ink">
              It can't ring US or Canadian phones.{' '}
              <button type="button" onClick={() => (setWay('dial'), void call.readyToDial())} className="font-bold underline">
                Ring it instead
              </button>
              : it's a US number, and the call still shows here.
            </p>
          )}
          <button disabled={!full || !mine || busy || northAmerica} className={`${MAIN} mt-4 w-full`}>
            {call.phase === 'starting' && call.how === 'phone' ? <Loader2 className="size-5 animate-spin" /> : <Phone className="size-5" />}
            Ring me now
          </button>
          <p className="mt-3 leading-snug text-slate">Rings phones in Ireland, the UK, Australia, Germany, France, India, Brazil, Israel and Japan, up to 3 times a day. This page doesn't keep your number.</p>
        </form>
      )}

      {call.problem && (
        <p role="alert" className="pn-rise mt-4 rounded-xl bg-alert-soft px-4 py-3 font-semibold text-alert">
          {call.problem}
        </p>
      )}
    </section>
  )
}

function Dial({ call, busy }: { call: JudgeCall; busy: boolean }) {
  const number = call.line?.dial_in ?? ''
  if (!number) return <p className="mt-5 leading-snug text-slate">The number isn't switched on yet. Take the call in the browser: it's the same call.</p>
  return (
    <ol className="mt-5 grid gap-4">
      <li>
        <div className="font-bold">1. Ring this number from any phone</div>
        <a href={`tel:${number.replace(/[^\d+]/g, '')}`} className={`${MAIN} mt-2 w-full whitespace-nowrap font-mono text-[1.15rem] tabular`}>
          <Phone className="size-5 shrink-0" /> {number}
        </a>
        <p className="mt-2 leading-snug text-slate">It's a US number, so your own phone company's rate applies.</p>
      </li>
      <li>
        <div className="font-bold">2. When it answers, key in</div>
        {call.pin ? (
          <div aria-label={`Key in ${call.pin.split('').join(' ')}`} className="mt-2 grid grid-cols-4 gap-2">
            {call.pin.split('').map((d, i) => (
              <span key={i} className="rounded-xl border-2 border-forest bg-forest-soft py-2 text-center font-mono text-[1.9rem] font-semibold text-forest-deep">
                {d}
              </span>
            ))}
          </div>
        ) : (
          <button onClick={call.readyToDial} disabled={busy} className={`${QUIET} mt-2`}>
            {call.phase === 'starting' && <Loader2 className="size-4 animate-spin" />} Get four numbers
          </button>
        )}
        <p className="mt-2 leading-snug text-slate">Then the call and your letter show here as you talk.</p>
      </li>
    </ol>
  )
}

/* ---------------------------------------------------------------- what to try, ticked off as it happens */

const TRY: { icon: LucideIcon; title: string; say: string; done: (e: FeedEvent) => boolean }[] = [
  { icon: Hand, title: 'Talk over it', say: 'Hold on, is that our road they’re digging up?', done: (e) => e.kind === 'interrupt' },
  { icon: MessageCircleQuestion, title: 'Tell it a worry', say: 'I’m worried about the noise at night, and the lorries.', done: (e) => e.kind === 'say' && e.who === 'agent' && /letter to the council for you/i.test(e.text) },
  { icon: FileText, title: 'Say yes to the letter, then change it', say: 'Put in that there’s no footpath.', done: (e) => e.kind === 'letter' },
  { icon: ShieldQuestion, title: 'Ask what it can’t know', say: 'When would they start building?', done: (e) => e.kind === 'fact' && e.label === 'Not on the record' },
]

function TryThese({ events }: { events: FeedEvent[] }) {
  return (
    <section aria-label="Four things to try" className="rounded-2xl border border-hair bg-panel p-5 sm:p-6">
      <h2 className="text-[1.25rem] font-extrabold">Four things to try</h2>
      <ol className="mt-4 grid gap-4">
        {TRY.map((t) => {
          const done = events.some(t.done)
          return (
            <li key={t.title} className="flex gap-3.5">
              <span className={`grid size-10 shrink-0 place-items-center rounded-xl transition-colors duration-500 ${done ? 'bg-forest text-white' : 'bg-forest-soft text-forest'}`}>
                {done ? <Check className="size-5" strokeWidth={3} /> : <t.icon className="size-5" />}
              </span>
              <div>
                <div className="font-bold leading-tight">
                  {t.title}
                  {done && <span className="sr-only"> (done)</span>}
                </div>
                <p className="mt-0.5 leading-snug text-slate">“{t.say}”</p>
              </div>
            </li>
          )
        })}
      </ol>
    </section>
  )
}

/* ---------------------------------------------------------------- the call itself */

const STATE: Record<JudgeCall['phase'], { label: string; tone: string }> = {
  idle: { label: 'Waiting for you', tone: 'bg-hair text-slate' },
  waiting: { label: 'Waiting for your call', tone: 'bg-amber-soft text-amber-ink' },
  starting: { label: 'Setting up', tone: 'bg-amber-soft text-amber-ink' },
  ringing: { label: 'Ringing your phone', tone: 'bg-amber-soft text-amber-ink' },
  connected: { label: 'On the call', tone: 'bg-forest-soft text-forest-deep' },
  ended: { label: 'Call ended', tone: 'bg-hair text-slate' },
}

function Live({ call, data }: { call: JudgeCall; data: Dataset | null }) {
  const { phase } = call
  const state = STATE[phase]
  const demo = useMemo(() => data?.apps.find((a) => a.authority === DEMO_AUTHORITY && a.ref === DEMO_REF) ?? null, [data])
  const time = `${Math.floor(call.clock / 60)}:${String(Math.floor(call.clock % 60)).padStart(2, '0')}`

  return (
    <section aria-label="The call" className="overflow-hidden rounded-2xl border border-hair bg-panel shadow-[var(--shadow-panel)]">
      <header className="flex flex-wrap items-center gap-x-4 gap-y-3 border-b border-hair px-5 py-4">
        <span className={`grid size-11 shrink-0 place-items-center rounded-xl ${phase === 'ended' || phase === 'idle' || phase === 'waiting' ? 'bg-hair text-slate' : 'bg-forest text-white'}`}>
          {phase === 'ended' ? <PhoneOff className="size-5" /> : <Phone className={`size-5 ${phase === 'ringing' ? 'pn-ring' : ''}`} />}
        </span>
        <span className={`inline-flex items-center gap-2 rounded-full px-3 py-1 font-semibold ${state.tone}`}>
          <span className={`size-2 rounded-full bg-current ${phase === 'ringing' || phase === 'connected' ? 'pn-pulse' : ''}`} />
          {state.label}
        </span>
        {(phase === 'connected' || phase === 'ended') && <span className="font-mono text-lg font-semibold tabular">{time}</span>}
        {call.codeWord && phase !== 'idle' && (
          <span className="pn-rise inline-flex items-center gap-2 text-slate">
            <KeyRound className="size-4 text-forest" /> Code word: <b className="text-lg text-forest-deep">{call.codeWord}</b>
          </span>
        )}
        {phase === 'connected' && call.how === 'browser' && (
          <span className="ml-auto flex gap-2">
            <button onClick={call.mute} aria-pressed={call.muted} aria-label={call.muted ? 'Unmute' : 'Mute'} title={call.muted ? 'Unmute' : 'Mute'} className={`${QUIET} ${call.muted ? 'border-alert text-alert' : ''}`}>
              {call.muted ? <MicOff className="size-5" /> : <Mic className="size-5" />}
            </button>
            <button onClick={call.hangUp} className="inline-flex items-center gap-2 rounded-xl bg-alert px-3.5 py-2.5 font-semibold text-white hover:brightness-95">
              <PhoneOff className="size-4" /> Hang up
            </button>
          </span>
        )}
      </header>

      <div className="relative h-[210px] border-b border-hair bg-[#eef2ec] sm:h-[250px]">
        {data && demo && (
          <MapView
            apps={data.apps}
            byId={data.byId}
            enabled={ON}
            selectedId={demo.id}
            onSelect={() => {}}
            home={RESIDENT.home}
            rings={RINGS}
            showRoute
            camera={{ kind: 'route', key: 1 }}
            embedded
            fitPadding={{ top: 20, bottom: 20, left: 20, right: 20 }}
            routePadding={window.innerWidth < 640 ? { top: 52, bottom: 66, left: 30, right: 30 } : { top: 60, bottom: 50, left: 70, right: 70 }}
          />
        )}
        <p className="pointer-events-none absolute bottom-3 left-3 rounded-lg bg-white/95 px-3 py-1.5 font-semibold shadow-[var(--shadow-panel)]">
          <span className="text-forest">1.1 km</span> from your home
        </p>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-2">
        <Transcript call={call} />
        <Letter text={call.letter} over={phase === 'ended'} />
      </div>
    </section>
  )
}

function Bubble({ who, live, children }: { who: 'agent' | 'resident'; live?: boolean; children: ReactNode }) {
  const agent = who === 'agent'
  return (
    <div className={`pn-rise flex ${agent ? 'justify-start' : 'justify-end'}`}>
      <p className={`max-w-[88%] rounded-2xl px-3.5 py-2.5 leading-snug ${agent ? 'rounded-tl-md bg-forest-soft' : 'rounded-tr-md bg-panel ring-1 ring-hair-strong'} ${live ? 'pn-caret text-muted' : ''}`}>
        <span className="sr-only">{agent ? 'PlanningNotice: ' : 'You: '}</span>
        {children}
      </p>
    </div>
  )
}

/** Sentences spoken one after another by the same voice share a bubble. */
function joinTurns(events: FeedEvent[]): FeedEvent[] {
  const out: FeedEvent[] = []
  for (const e of events) {
    if (e.kind === 'hearing' || e.kind === 'letter' || e.kind === 'fact') continue
    const last = out.at(-1)
    if (e.kind === 'say' && last?.kind === 'say' && last.who === e.who) out[out.length - 1] = { ...last, text: `${last.text} ${e.text}` }
    else out.push(e)
  }
  return out
}

function Transcript({ call }: { call: JudgeCall }) {
  const box = useRef<HTMLDivElement>(null)
  const turns = useMemo(() => joinTurns(call.events), [call.events])
  const facts = call.events.filter((e): e is Extract<FeedEvent, { kind: 'fact' }> => e.kind === 'fact')
  useEffect(() => {
    box.current?.scrollTo({ top: box.current.scrollHeight, behavior: 'smooth' })
  }, [call.events.length])

  return (
    <div className="flex min-w-0 flex-col border-hair max-xl:border-b xl:border-r">
      <div ref={box} aria-live="polite" className="scroll-thin h-[380px] space-y-3 overflow-y-auto px-5 py-4">
        {turns.length === 0 && (
          <div className="grid h-full place-items-center text-center">
            <p className="max-w-[19rem] text-[1.05rem] leading-relaxed text-slate">
              {call.phase === 'ringing' ? 'Pick up when your phone rings. The number is +1 631 658 3702.' : call.phase === 'waiting' ? `Ring the number, then key in ${call.pin} when it answers.` : 'What you both say appears here, as you say it.'}
            </p>
          </div>
        )}
        {turns.map((e, i) =>
          e.kind === 'say' ? (
            <Bubble key={i} who={e.who}>
              {e.text}
            </Bubble>
          ) : e.kind === 'interrupt' ? (
            <p key={i} className="pn-rise flex items-start gap-2 text-amber-ink">
              <Hand className="mt-1 size-4 shrink-0" /> You cut in, and it stopped at “… {e.heard}”
            </p>
          ) : e.kind === 'status' ? (
            <p key={i} className="pn-rise flex items-center gap-3 text-muted">
              <span className="h-px flex-1 bg-hair" />
              {e.status === 'ringing' ? 'Ringing' : e.status === 'connected' ? 'You picked up' : e.note || 'Call ended'}
              <span className="h-px flex-1 bg-hair" />
            </p>
          ) : null,
        )}
        {call.hearing && (
          <Bubble who="resident" live>
            {call.hearing}
          </Bubble>
        )}
      </div>
      <div className="min-h-[7.4rem] border-t border-hair bg-paper/70 px-5 py-3.5">
        <div className="flex items-center gap-2 font-bold">
          <Database className="size-4 text-forest" /> Where each fact came from
        </div>
        {facts.length === 0 ? (
          <p className="mt-1.5 text-slate">Every fact it says is checked against the council's record first.</p>
        ) : (
          <ul className="mt-2 flex flex-wrap gap-1.5">
            {facts.map((f) => (
              <li key={f.label} title={`From: ${f.source}`} className="pn-rise rounded-lg border border-hair bg-panel px-2.5 py-1 text-[0.95rem] leading-snug">
                <span className="text-muted">{f.label}:</span> <b>{f.value}</b>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  )
}

function Letter({ text, over }: { text: string; over: boolean }) {
  const [copied, setCopied] = useState(false)
  const today = new Date().toLocaleDateString('en-IE', { day: 'numeric', month: 'long', year: 'numeric' })
  const whole = `To: Planning Section, ${DEMO_AUTHORITY}\nPlanning reference: ${DEMO_REF}\nDate: ${today}\n\n${text}\n\nName:\nAddress:\nSigned:`
  return (
    <div className="flex min-w-0 flex-col bg-[#e9eee6] p-5">
      <div className={`pn-letter flex flex-1 flex-col rounded-sm bg-white px-6 py-6 shadow-[var(--shadow-panel)] transition-opacity duration-700 ${text ? '' : 'opacity-60'}`}>
        <div className="flex items-start justify-between gap-3 border-b border-hair pb-3">
          <div className="leading-snug">
            <div className="font-bold">Planning Section, {DEMO_AUTHORITY}</div>
            <div className="text-slate">
              Planning reference {DEMO_REF}
              <br />
              {today}
            </div>
          </div>
          <FileText className="size-6 shrink-0 text-forest print:hidden" />
        </div>
        {text ? (
          <p key={text} className="pn-rise mt-4 text-[1.12rem] leading-relaxed">
            {text}
          </p>
        ) : (
          <p className="mt-4 text-[1.05rem] leading-relaxed text-slate">Your letter is written here while you talk, in your own words. Say yes when it offers.</p>
        )}
        <div className="mt-auto grid gap-3 pt-6 text-slate">
          {['Name', 'Address', 'Signed'].map((l) => (
            <div key={l} className="flex items-end gap-2">
              {l} <span className="flex-1 border-b border-dotted border-hair-strong" />
            </div>
          ))}
        </div>
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-2">
        {text && over && (
          <>
            <button
              onClick={() => void navigator.clipboard.writeText(whole).then(() => (setCopied(true), setTimeout(() => setCopied(false), 1800)))}
              className={QUIET}
            >
              {copied ? <Check className="size-4 text-forest" /> : <Copy className="size-4" />} {copied ? 'Copied' : 'Copy'}
            </button>
            <button onClick={() => window.print()} className={QUIET}>
              <Printer className="size-4" /> Print
            </button>
          </>
        )}
        <p className="leading-snug text-slate">This is a test, so nothing is sent. Mary signs and posts hers herself.</p>
      </div>
    </div>
  )
}
