import { useEffect, type ReactNode } from 'react'
import {
  ArrowLeftRight,
  ArrowDown,
  CalendarClock,
  Cpu,
  Database,
  EyeOff,
  Map as MapIcon,
  MessageSquareText,
  Mic,
  Phone,
  Server,
  Tags,
  type LucideIcon,
} from 'lucide-react'
import { BIG, CATEGORY, councilShort, formatDate, keyToDate, submissionDeadline, type Dataset } from '../data/applications'
import { CALL } from '../data/demo'
import { Github, REPO, SiteFooter, SiteNav } from './SiteChrome'
import { Reveal } from '../lib/motion'

type Status = 'built' | 'build' | 'resident'

function Chip({ s }: { s: Status }) {
  if (s === 'resident') return <span className="whitespace-nowrap rounded-full bg-hair px-2.5 py-0.5 text-sm font-semibold text-slate">Resident</span>
  return s === 'built' ? (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-forest-soft px-2.5 py-0.5 text-sm font-semibold text-forest-deep">
      <span className="size-1.5 rounded-full bg-forest" /> Built
    </span>
  ) : (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-soft px-2.5 py-0.5 text-sm font-semibold text-amber-ink">
      <span className="size-1.5 rounded-full bg-amber" /> In build
    </span>
  )
}

function Part({ icon: Icon, title, status, tone = 'panel', children }: { icon: LucideIcon; title: string; status: Status; tone?: 'panel' | 'forest'; children: ReactNode }) {
  return (
    <div className={`flex h-full flex-col rounded-2xl border p-5 shadow-[var(--shadow-panel)] ${tone === 'forest' ? 'border-forest bg-forest-soft' : 'border-hair bg-panel'}`}>
      <div className="flex items-start justify-between gap-2">
        <span className={`grid size-11 shrink-0 place-items-center rounded-xl ${tone === 'forest' ? 'bg-forest text-white' : 'bg-forest-soft text-forest'}`}>
          <Icon className="size-5" />
        </span>
        <Chip s={status} />
      </div>
      <h3 className="mt-3 text-lg font-extrabold leading-tight">{title}</h3>
      <div className="mt-2 flex-1 leading-relaxed text-slate">{children}</div>
    </div>
  )
}

function Link({ label }: { label: string }) {
  return (
    <div className="flex flex-row items-center justify-center gap-2 px-1 py-1 text-center lg:flex-col lg:gap-1.5 lg:py-0">
      <ArrowLeftRight className="size-6 rotate-90 text-forest lg:rotate-0" />
      <span className="font-mono text-[0.74rem] leading-tight text-muted lg:max-w-[5rem]">{label}</span>
    </div>
  )
}

function Section({ id, kicker, title, intro, children, band = false }: { id?: string; kicker: string; title: string; intro?: ReactNode; children: ReactNode; band?: boolean }) {
  return (
    <section id={id} className={band ? 'border-y border-hair bg-panel' : ''}>
      <div className="mx-auto max-w-[1320px] px-5 py-16 sm:px-8">
        <Reveal>
          <div className="kicker">{kicker}</div>
          <h2 className="mt-2 text-[2rem] font-black leading-tight tracking-tight sm:text-[2.2rem]">{title}</h2>
          {intro && <p className="mt-3 max-w-5xl text-lg leading-relaxed text-slate">{intro}</p>}
        </Reveal>
        <Reveal delay={80} className="mt-8">
          {children}
        </Reveal>
      </div>
    </section>
  )
}

const EVENT_KINDS: [string, string][] = [
  ['status', 'Ringing, connected or ended.'],
  ['say', 'One line of speech, from the line or the resident, word by word as it is spoken.'],
  ['tool', 'The server ran a tool. The map follows it: to her home, along the route, onto the application.'],
  ['fact', 'A value the line is allowed to say, with the register field it came from.'],
  ['interrupt', 'The resident spoke over the line. Speech stops and the line listens.'],
  ['sms', 'The draft submission went out by text.'],
  ['schedule', 'What the line will do next about this application, and when.'],
]

const TOOLS: [string, string, string][] = [
  ['find_nearby', 'resident', 'Applications new on the register since the last call: everything within 500 m of her map point, and the categories she chose within 5 km.'],
  ['read_application', 'application id', 'The council description, status and dates, the distance from her home, and the facts the line may say, each tied to its field.'],
  ['draft_submission', "the resident's view", 'Her view in her own words, set out as a submission with the council, the reference and the fee. Sent to her by text, with no links.'],
  ['schedule_callback', 'application id, trigger', 'Rings again when the record shows a closing date, and a week before it closes.'],
]

const CODE_DECIDES = [
  'Who is rung, from which number, and at what hours',
  'That every call opens with the code word',
  'Which applications count as near, and the distance',
  'The facts the line may say, and where each came from',
  'The closing date, by the statutory rule',
  'What goes in the text, and that it carries no link',
  'The nine rules on the Security page',
]
const MODEL_SAYS = [
  'Turns the facts it is given into short spoken sentences',
  "Understands the resident's question when she interrupts",
  'Answers from the facts it holds, or says it does not know',
  'Puts her view into words she would use, for the draft',
]

const CLASS_RULES: Record<string, string> = {
  homes: 'Five or more homes, counted from the declared units or the description',
  datacentre: '"data centre", "data hall" or "data storage" in the description',
  wind: '"wind turbine", "wind farm" or "wind energy"',
  solar: '"solar farm", "solar PV farm" or "ground-mounted"',
  battery: '"battery energy storage", "battery storage" or "BESS"',
}

/** Freshness groups: label, from days, to days, tone. */
const BUCKETS: [string, number, number, 'ok' | 'slow'][] = [
  ['Within two weeks', 0, 14, 'ok'],
  ['Two to three weeks', 15, 21, 'slow'],
  ['Three weeks to two months', 22, 60, 'slow'],
  ['More than two months', 61, 100000, 'slow'],
]

const STACK: [string, string, Status][] = [
  ['Web screens', 'React 19, TypeScript, Vite 8, Tailwind CSS 4', 'built'],
  ['Map', 'MapLibre GL with OpenFreeMap tiles, no key, no tracking', 'built'],
  ['Register reader', 'Python standard library against the ArcGIS FeatureServer', 'built'],
  ['Call', 'Twilio Programmable Voice with ConversationRelay', 'build'],
  ['Text', 'Twilio Messaging, from the same number that rings', 'build'],
  ['Call server', 'WebSocket server holding the tools, the rules and the schedule', 'build'],
  ['Language model', 'Writes the sentences; chosen when the call server is built', 'build'],
]

export function Technology({ data }: { data: Dataset | null }) {
  useEffect(() => {
    window.scrollTo(0, 0)
  }, [])

  const fetched = data ? new Date(data.meta.fetched) : null
  const fresh = data && fetched
    ? Object.entries(data.meta.newestByAuthority)
        .map(([a, key]) => ({ a, key, days: Math.round((fetched.getTime() - keyToDate(key).getTime()) / 86400000) }))
        .sort((x, y) => x.days - y.days)
    : []

  const sample = [
    CALL.find((e) => e.kind === 'tool' && e.name === 'read_application'),
    CALL.find((e) => e.kind === 'fact'),
    CALL.find((e) => e.kind === 'interrupt'),
  ]
  const received = new Date(Date.UTC(2027, 0, 15))

  return (
    <div className="min-h-screen overflow-x-clip bg-paper">
      <SiteNav page="technology" />

      {/* Hero */}
      <section className="relative overflow-hidden">
        <div aria-hidden className="pointer-events-none absolute inset-0" style={{ background: 'radial-gradient(56rem 26rem at 90% -20%, rgb(125 178 111 / .2), transparent 70%)' }} />
        <div className="pn-rise relative mx-auto max-w-[1320px] px-5 pb-10 pt-12 sm:px-8 sm:pt-14">
          <div className="kicker">Technology</div>
          <h1 className="mt-3 max-w-5xl text-[2.4rem] font-black leading-[1.05] tracking-[-0.03em] sm:text-[3.2rem]">
            The code decides what is true. <span className="text-forest">The model only says it.</span>
          </h1>
          <p className="mt-5 max-w-5xl text-xl leading-relaxed text-slate">
            A planning call has to be right about distances, dates and what a council record says. So every fact comes from code reading the national register,
            and the language model is given those facts to speak. It never chooses who to ring, what is near, or when a submission closes.
          </p>
        </div>
      </section>

      {/* Architecture */}
      <Section
        kicker="How the parts fit"
        title="Four parts and a second screen"
        intro="Built means it runs today, on this site. In build means it is being written for January 2027."
      >
        <div className="grid-cols-1 grid items-stretch gap-2 lg:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)_auto_minmax(0,1.15fr)_auto_minmax(0,1fr)]">
          <Part icon={Phone} title="The resident's phone" status="resident">
            Any phone, landline included. She hears the call, can talk over it, and gets the draft by text.
          </Part>
          <Link label="voice and text" />
          <Part icon={Mic} title="Twilio" status="build">
            Programmable Voice places the call. ConversationRelay turns her speech into text and the line's text into speech, and says when she interrupts.
            Messaging sends the draft.
          </Part>
          <Link label="text over a WebSocket" />
          <Part icon={Server} title="PlanningNotice call server" status="build" tone="forest">
            Finds what is new near each resident, holds the call, runs the four tools and keeps the schedule. The language model sits inside it and only writes
            sentences.
          </Part>
          <Link label="HTTPS query" />
          <Part icon={Database} title="National planning register" status="built">
            National Planning Applications on data.gov.ie, published as an ArcGIS service under CC BY 4.0. Read by the project's register reader.
          </Part>
        </div>
        <div className="grid-cols-1 grid gap-2 lg:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)_auto_minmax(0,1.15fr)_auto_minmax(0,1fr)]">
          <div className="flex flex-col items-center py-2 lg:col-start-5">
            <ArrowDown className="size-6 text-forest" />
            <span className="font-mono text-[0.78rem] text-muted">call events</span>
          </div>
        </div>
        <div className="grid-cols-1 grid gap-4 lg:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)_auto_minmax(0,1.15fr)_auto_minmax(0,1fr)] lg:gap-2">
          <div className="order-2 self-center text-lg leading-relaxed text-slate lg:order-none lg:col-span-3 lg:pr-6 lg:text-right">
            The screens you can open today replay a sample call from the same events the call server will send, so the live call drops into a screen that already
            works.
          </div>
          <div className="lg:col-span-3 lg:col-start-5">
            <Part icon={MapIcon} title="The web screens" status="built">
              The live map, the register and sign-up. During a call the map follows the line: her home, the route to the site, the application.
            </Part>
          </div>
        </div>
      </Section>

      {/* The split */}
      <Section band kicker="The rule" title="What the code decides, and what the model does">
        <div className="grid-cols-1 grid gap-5 lg:grid-cols-2">
          <div className="rounded-2xl border border-forest bg-forest-soft p-6">
            <div className="flex items-center gap-3">
              <span className="grid size-11 place-items-center rounded-xl bg-forest text-white">
                <Cpu className="size-5" />
              </span>
              <h3 className="text-xl font-extrabold">The code decides</h3>
            </div>
            <ul className="mt-4 grid gap-2">
              {CODE_DECIDES.map((t) => (
                <li key={t} className="flex gap-2.5 text-lg leading-snug">
                  <span className="mt-2.5 size-1.5 shrink-0 rounded-full bg-forest" />
                  {t}
                </li>
              ))}
            </ul>
          </div>
          <div className="rounded-2xl border border-hair bg-paper p-6">
            <div className="flex items-center gap-3">
              <span className="grid size-11 place-items-center rounded-xl bg-panel text-slate ring-1 ring-hair">
                <MessageSquareText className="size-5" />
              </span>
              <h3 className="text-xl font-extrabold">The language model</h3>
            </div>
            <ul className="mt-4 grid gap-2">
              {MODEL_SAYS.map((t) => (
                <li key={t} className="flex gap-2.5 text-lg leading-snug">
                  <span className="mt-2.5 size-1.5 shrink-0 rounded-full bg-slate" />
                  {t}
                </li>
              ))}
            </ul>
            <p className="mt-4 leading-relaxed text-slate">If she asks something the record does not answer, the line says so and tells her where the council publishes it.</p>
          </div>
        </div>
      </Section>

      {/* Events and tools */}
      <Section
        kicker="One stream of events"
        title="A call is a list of events"
        intro="Everything that happens on a call is one event in order. The screens draw from the stream, the transcript is the stream, and a test can replay it."
      >
        <div className="grid-cols-1 grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
          <div className="grid content-start gap-2">
            {EVENT_KINDS.map(([k, d]) => (
              <div key={k} className="flex items-baseline gap-4 rounded-xl border border-hair bg-panel px-4 py-3">
                <code className="w-20 shrink-0 font-mono font-semibold text-forest-deep sm:w-24">{k}</code>
                <span className="leading-snug text-slate">{d}</span>
              </div>
            ))}
          </div>
          <div className="overflow-hidden rounded-2xl bg-ink text-[#d8e4dc] shadow-[var(--shadow-panel)]">
            <div className="flex items-center justify-between border-b border-white/10 px-5 py-3">
              <span className="font-mono text-sm text-white/60">three events from the sample call</span>
              <span className="font-mono text-sm text-leaf">web/src/data/demo.ts</span>
            </div>
            <pre className="scroll-thin overflow-x-auto whitespace-pre-wrap break-words px-5 py-4 font-mono text-[0.86rem] leading-relaxed">
              {JSON.stringify(sample, null, 2)}
            </pre>
          </div>
        </div>

        <h3 className="mt-12 text-xl font-extrabold">The four tools the call server runs</h3>
        <div className="grid-cols-1 mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {TOOLS.map(([name, input, body]) => (
            <div key={name} className="flex flex-col rounded-2xl border border-hair bg-panel p-5 shadow-[var(--shadow-panel)]">
              <code className="font-mono text-[1.02rem] font-semibold text-forest-deep">{name}</code>
              <span className="mt-1 font-mono text-sm text-muted">takes: {input}</span>
              <p className="mt-3 flex-1 leading-relaxed text-slate">{body}</p>
              <div className="mt-4">
                <Chip s="build" />
              </div>
            </div>
          ))}
        </div>
      </Section>

      {/* Data */}
      <Section
        band
        kicker="The data"
        title="Ireland's national planning register"
        intro={
          <>
            Councils publish their applications to one national register, maintained by the Department of Housing, Local Government and Heritage. PlanningNotice
            reads{' '}
            {data ? (
              <b className="text-ink">{data.meta.count.toLocaleString('en-IE')} applications</b>
            ) : (
              'every application'
            )}{' '}
            received in the past year{fetched ? `, as read on ${formatDate(fetched)}` : ''}.
          </>
        }
      >
        <div className="grid-cols-1 grid gap-5 lg:grid-cols-3">
          <div className="rounded-2xl border border-hair bg-paper p-6">
            <div className="flex items-center gap-3">
              <span className="grid size-11 place-items-center rounded-xl bg-forest-soft text-forest">
                <Tags className="size-5" />
              </span>
              <h3 className="text-lg font-extrabold">How applications are sorted</h3>
            </div>
            <p className="mt-3 leading-relaxed text-slate">The register has no category field, so the reader sorts each application by its description, in this order.</p>
            <ul className="mt-3 grid gap-2.5">
              {BIG.map((c) => {
                const Icon = CATEGORY[c].icon
                return (
                  <li key={c} className="flex gap-3">
                    <span className="mt-0.5 grid size-8 shrink-0 place-items-center rounded-lg text-white" style={{ background: CATEGORY[c].color }}>
                      <Icon className="size-4" strokeWidth={2.3} />
                    </span>
                    <div className="leading-snug">
                      <b>{CATEGORY[c].label}</b>
                      {data && <span className="text-muted tabular"> · {data.meta.byCategory[c].toLocaleString('en-IE')}</span>}
                      <div className="text-[0.92rem] text-slate">{CLASS_RULES[c]}</div>
                    </div>
                  </li>
                )
              })}
            </ul>
          </div>

          <div className="rounded-2xl border border-hair bg-paper p-6">
            <div className="flex items-center gap-3">
              <span className="grid size-11 place-items-center rounded-xl bg-forest-soft text-forest">
                <EyeOff className="size-5" />
              </span>
              <h3 className="text-lg font-extrabold">What it reads, and what it never asks for</h3>
            </div>
            <p className="mt-3 leading-relaxed text-slate">
              The reader asks the register for the council, reference, description, address, type, status, decision and dates, and the declared number of homes.
            </p>
            <p className="mt-3 leading-relaxed text-slate">
              It never requests the applicant's name or address. The register publishes them, and PlanningNotice has no use for them: the call is about what is
              planned, never who planned it.
            </p>
            <p className="mt-3 leading-relaxed text-slate">
              For residents it keeps a phone number, a code word, call hours, what to hear about, and a map point rounded to about 100 metres.
            </p>
          </div>

          <div className="rounded-2xl border border-hair bg-paper p-6">
            <div className="flex items-center gap-3">
              <span className="grid size-11 place-items-center rounded-xl bg-forest-soft text-forest">
                <CalendarClock className="size-5" />
              </span>
              <h3 className="text-lg font-extrabold">The closing date</h3>
            </div>
            <p className="mt-3 leading-relaxed text-slate">
              A submission is due within five weeks, counted from the day the council receives the application, with 24 December to 1 January not counted.
            </p>
            <div className="mt-4 grid grid-cols-2 gap-2">
              <div className="rounded-xl bg-panel p-3 ring-1 ring-hair">
                <div className="kicker">Received</div>
                <div className="mt-1 text-lg font-bold">{formatDate(received)}</div>
              </div>
              <div className="rounded-xl bg-forest-soft p-3 ring-1 ring-forest/30">
                <div className="kicker text-forest-deep">Last day</div>
                <div className="mt-1 text-lg font-bold">{formatDate(submissionDeadline(received))}</div>
              </div>
            </div>
            <p className="mt-3 leading-relaxed text-slate">
              The screens show this as an estimate. When the council's record carries its own date, that date is the one the line says.
            </p>
          </div>
        </div>

        {/* Freshness: how far behind each council's records are */}
        {fresh.length > 0 && fetched && (
          <div className="mt-6 rounded-2xl border border-hair bg-paper p-6">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <h3 className="text-lg font-extrabold">How up to date each council is</h3>
                <p className="mt-1 max-w-5xl leading-relaxed text-slate">
                  Days from each council's newest application on the register to the day the register was read. Where a council is far behind, the line says
                  so and points residents to the council's own weekly list.
                </p>
              </div>
              <span className="font-mono text-sm text-muted">read {formatDate(fetched)}</span>
            </div>
            <div className="mt-5 grid gap-2.5">
              {BUCKETS.map(([label, lo, hi, tone]) => {
                const rows = fresh.filter((f) => f.days >= lo && f.days <= hi)
                if (!rows.length) return null
                return (
                  <div key={label} className="grid-cols-1 grid items-start gap-2 rounded-xl bg-panel px-4 py-3 ring-1 ring-hair sm:grid-cols-[13rem_minmax(0,1fr)] sm:gap-4">
                    <div className="flex items-center gap-2.5 pt-1">
                      <span className={`size-2.5 rounded-full ${tone === 'ok' ? 'bg-forest' : 'bg-amber'}`} />
                      <span className="font-bold">{label}</span>
                      <span className="text-muted tabular">· {rows.length}</span>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {rows.map((f) => (
                        <span
                          key={f.a}
                          title={`${f.a}: newest application received ${formatDate(keyToDate(f.key))}`}
                          className={`inline-flex items-baseline gap-1.5 rounded-lg px-2.5 py-1 ${tone === 'ok' ? 'bg-forest-soft text-forest-deep' : 'bg-amber-soft text-amber-ink'}`}
                        >
                          {councilShort(f.a)}
                          <span className="font-mono text-[0.8rem] tabular opacity-80">{f.days}d</span>
                        </span>
                      ))}
                    </div>
                  </div>
                )
              })}
              {!('Cork City Council' in (data?.meta.newestByAuthority ?? {})) && (
                <div className="grid-cols-1 grid items-start gap-2 rounded-xl bg-panel px-4 py-3 ring-1 ring-hair sm:grid-cols-[13rem_minmax(0,1fr)] sm:gap-4">
                  <div className="flex items-center gap-2.5 pt-1">
                    <span className="size-2.5 rounded-full bg-alert" />
                    <span className="font-bold">None in the past year</span>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    <span className="rounded-lg bg-alert-soft px-2.5 py-1 text-alert">Cork City</span>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </Section>

      {/* Stack */}
      <Section kicker="Stack" title="What it runs on">
        <div className="overflow-hidden rounded-2xl border border-hair bg-panel shadow-[var(--shadow-panel)]">
          {STACK.map(([layer, tech, s], i) => (
            <div key={layer} className={`grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-6 gap-y-1 px-5 py-4 sm:px-6 md:grid-cols-[14rem_minmax(0,1fr)_auto] ${i ? 'border-t border-hair' : ''}`}>
              <b className="text-lg">{layer}</b>
              <span className="order-3 col-span-2 text-lg text-slate md:order-none md:col-span-1">{tech}</span>
              <Chip s={s} />
            </div>
          ))}
        </div>
        <a href={REPO} target="_blank" rel="noreferrer" className="mt-6 inline-flex items-center gap-2 rounded-xl bg-ink px-5 py-3.5 text-lg font-bold text-white hover:bg-forest-deep">
          <Github className="size-5" /> Read the code on GitHub
        </a>
      </Section>

      <SiteFooter />
    </div>
  )
}
