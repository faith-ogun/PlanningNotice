import { useEffect, useState } from 'react'
import {
  ArrowRight,
  BellRing,
  CalendarClock,
  Euro,
  FileSearch,
  FileText,
  Landmark,
  MessageSquareText,
  Newspaper,
  PenLine,
  Phone,
  Play,
  RotateCcw,
  Send,
  Signpost,
  UserPlus,
} from 'lucide-react'
import type { Dataset } from '../data/applications'
import { CALL, DRAFT_SMS } from '../data/demo'
import { CountUp, Reveal, useInView, useReducedMotion } from '../lib/motion'
import { DotMap } from './DotMap'
import { HeroDemo } from './HeroDemo'
import { SiteFooter, SiteNav } from './SiteChrome'

export function Landing({ data, scrollTo }: { data: Dataset | null; scrollTo: string | null }) {
  useEffect(() => {
    if (scrollTo) setTimeout(() => document.getElementById(scrollTo)?.scrollIntoView({ behavior: 'smooth' }), 50)
    else window.scrollTo(0, 0)
  }, [scrollTo])

  const count = data?.meta.count ?? 36571
  const councils = data ? Object.keys(data.meta.newestByAuthority).length : 30

  return (
    <div className="min-h-screen overflow-x-clip bg-paper">
      <SiteNav page="home" />

      {/* Hero */}
      <section className="relative overflow-hidden">
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0"
          style={{ background: 'radial-gradient(60rem 30rem at 85% -10%, rgb(125 178 111 / .22), transparent 70%), radial-gradient(40rem 24rem at -10% 110%, rgb(242 167 34 / .12), transparent 70%)' }}
        />
        {/* Rings spreading out, as from a phone ringing */}
        <div aria-hidden className="pointer-events-none absolute left-[6%] top-[38%] text-forest/25">
          {[0, 2, 4].map((d) => (
            <span key={d} className="pn-ripple size-[46rem]" style={{ animationDelay: `${d}s` }} />
          ))}
        </div>
        <div className="grid-cols-1 relative mx-auto grid max-w-[1320px] items-center gap-12 px-5 pb-16 pt-10 sm:px-8 sm:pt-14 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)] xl:pb-20">
          <div className="pn-rise">
            <span className="inline-flex items-center gap-2 rounded-full border border-hair-strong bg-panel px-3 py-1 font-mono text-[0.78rem] uppercase tracking-wider text-slate">
              <span className="size-2 rounded-full bg-amber" /> In build for the Twilio Voice AI Hackathon
            </span>
            <h1 className="mt-5 text-[2.5rem] font-black leading-[1.04] tracking-[-0.03em] text-ink sm:text-[3.1rem] xl:text-[3.6rem]">
              Hear about it{' '}
              <span className="relative whitespace-nowrap text-forest">
                while you can
                <svg aria-hidden viewBox="0 0 300 14" preserveAspectRatio="none" className="absolute -bottom-1.5 left-0 h-3 w-full text-amber">
                  <path d="M3 9c60-6 140-8 294-3" stroke="currentColor" strokeWidth="5" strokeLinecap="round" fill="none" pathLength={1} strokeDasharray={1} strokeDashoffset={1} style={{ animation: 'pn-dash 1s 0.5s var(--ease-out-quint) forwards' }} />
                </svg>
              </span>{' '}
              <span className="text-forest">still have your say.</span>
            </h1>
            <p className="mt-6 text-xl leading-relaxed text-slate">
              When a planning application is lodged near your home, PlanningNotice <b className="text-ink">rings you</b>. It explains what is planned in plain
              words from Ireland's national planning register, listens to what you think, and <b className="text-ink">texts you a draft submission</b> that you
              send to the council yourself.
            </p>
            <div className="mt-7 flex flex-wrap items-center gap-3">
              <a
                href="/?play=1#/live"
                className="inline-flex items-center gap-2 rounded-xl bg-forest px-5 py-3.5 text-lg font-bold text-white shadow-[var(--shadow-press)] transition hover:bg-forest-deep active:translate-y-px active:shadow-none"
              >
                <Play className="size-5" /> Hear the sample call
              </a>
              <a href="#/live" className="inline-flex items-center gap-2 rounded-xl border border-hair-strong bg-panel px-5 py-3.5 text-lg font-bold text-ink hover:bg-forest-soft">
                Open the live map <ArrowRight className="size-5" />
              </a>
            </div>
            <p className="mt-5 font-mono text-[0.85rem] text-muted">Opt-in only · your code word opens every call · it never asks for money</p>
          </div>

          <div className="pn-rise relative" style={{ animationDelay: '120ms' }}>
            <HeroDemo data={data} />
          </div>
        </div>

        {/* Facts strip */}
        <div className="relative mx-auto grid max-w-[1320px] grid-cols-1 gap-4 px-5 pb-14 pt-4 sm:grid-cols-2 sm:px-8 lg:grid-cols-4">
          {(
            [
              [FileSearch, <CountUp key="n" value={count} />, 'applications on the national register in the past year'],
              [Landmark, <>{<CountUp key="c" value={councils} />} of 31</>, 'councils with applications on the register in the past year'],
              [CalendarClock, <><CountUp key="w" value={5} duration={900} /> weeks</>, 'from the day the council receives it, to make a submission'],
              [Euro, <>€<CountUp key="e" value={20} duration={900} /></>, 'the council fee for a submission, paid to the council'],
            ] as const
          ).map(([Icon, big, small], i) => (
            <Reveal key={small} delay={i * 70} className="flex items-start gap-3.5 rounded-2xl border border-hair bg-panel p-5 shadow-[var(--shadow-panel)]">
              <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-forest-soft text-forest">
                <Icon className="size-5" />
              </span>
              <div>
                <div className="text-[1.9rem] font-black leading-none tracking-tight tabular">{big}</div>
                <div className="mt-1.5 leading-snug text-slate">{small}</div>
              </div>
            </Reveal>
          ))}
        </div>
      </section>

      {/* Why a phone call */}
      <section className="border-y border-hair bg-panel">
        <div className="grid-cols-1 mx-auto grid max-w-[1320px] gap-10 px-5 py-16 sm:px-8 lg:grid-cols-2 lg:gap-14">
          <Reveal>
            <div className="kicker">Why a phone call</div>
            <h2 className="mt-2 text-[2.1rem] font-black leading-tight tracking-tight sm:text-[2.4rem]">Five weeks go quickly when nobody tells you</h2>
            <p className="mt-4 text-lg leading-relaxed text-slate">
              Before a planning application is lodged, the applicant puts a notice in a local newspaper and on the site. The council then lists it on its website.
              From the day the council receives it, anyone has five weeks to make a submission, and the council must consider it.
            </p>
            <p className="mt-3 text-lg leading-relaxed text-slate">
              PlanningNotice reads the national register for you and rings when something lands near your home. It works on a landline, so it reaches people who
              never read the planning lists.
            </p>
          </Reveal>
          <div className="grid content-center gap-3">
            {(
              [
                [Signpost, 'A notice on a pole at the site', 'If you pass that way, and stop to read it.'],
                [Newspaper, 'A notice in a local newspaper', 'In one of several approved papers, in the two weeks before it is lodged.'],
                [Landmark, "The council's weekly list", 'Online, among every other application in the county.'],
                [Phone, 'A call from PlanningNotice', 'To your own phone, in plain words, with your code word first.'],
              ] as const
            ).map(([Icon, title, body], i) => (
              <Reveal
                key={title}
                delay={i * 90}
                className={`flex items-center gap-4 rounded-2xl border px-5 py-4 ${i === 3 ? 'border-forest bg-forest-soft' : 'border-hair bg-paper'}`}
              >
                <span className={`grid size-11 shrink-0 place-items-center rounded-xl ${i === 3 ? 'pn-pulse bg-forest text-white' : 'bg-panel text-slate ring-1 ring-hair'}`}>
                  <Icon className={`size-5 ${i === 3 ? 'pn-ring' : ''}`} />
                </span>
                <div>
                  <div className="text-lg font-bold">{title}</div>
                  <div className="text-slate">{body}</div>
                </div>
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      {/* How it works */}
      <section id="how" className="scroll-mt-20">
        <div className="mx-auto max-w-[1320px] px-5 py-16 sm:px-8">
          <Reveal>
            <div className="kicker">How it works</div>
            <h2 className="mt-2 text-[2.1rem] font-black leading-tight tracking-tight sm:text-[2.4rem]">Four steps, and you only do the first and the last</h2>
          </Reveal>
          <ol className="grid-cols-1 mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {(
              [
                [UserPlus, 'Sign up once', 'By phone or on the web: your number, a code word you choose, and a map point rounded to 100 metres. Then pick what to hear about.'],
                [FileSearch, 'It reads the register', 'Every council that publishes to the national register. Everything within 500 metres of you, and anything big within 5 kilometres.'],
                [BellRing, 'It rings and explains', 'Your code word first. What is planned, how far away, what happens next. Interrupt it with a question; it stops and answers.'],
                [MessageSquareText, 'It texts you a draft', 'Your view, in your words, as a draft submission. You send it to the council yourself. No links, ever.'],
              ] as const
            ).map(([Icon, title, body], i) => (
              <Reveal as="li" key={title} delay={i * 90} className="group relative rounded-2xl border border-hair bg-panel p-6 shadow-[var(--shadow-panel)] transition hover:-translate-y-1 hover:border-forest/40">
                <div className="flex items-center justify-between">
                  <span className="grid size-12 place-items-center rounded-xl bg-forest text-white transition group-hover:rotate-[-6deg]">
                    <Icon className="size-6" />
                  </span>
                  <span className="font-mono text-3xl font-semibold text-hair-strong transition group-hover:text-leaf">0{i + 1}</span>
                </div>
                <h3 className="mt-4 text-xl font-extrabold">{title}</h3>
                <p className="mt-1.5 leading-relaxed text-slate">{body}</p>
              </Reveal>
            ))}
          </ol>
        </div>
      </section>

      {/* Every dot is an application */}
      <DotMap data={data} />

      {/* From what she said to her draft */}
      <DraftSection />

      {/* Status and call to action */}
      <section className="bg-forest-deep text-white">
        <div className="grid-cols-1 mx-auto grid max-w-[1320px] items-center gap-10 px-5 py-14 sm:px-8 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)] lg:gap-12">
          <Reveal>
            <div className="kicker text-white/60">Where it stands</div>
            <h2 className="mt-2 text-[2rem] font-black leading-tight tracking-tight sm:text-[2.2rem]">The map and the register are live. The calls come next.</h2>
            <p className="mt-3 text-lg leading-relaxed text-white/80">
              The map, the register and the sign-up screens run on today's national data. The call you can hear is a sample, played back line by line, until the
              Twilio connection is built in January 2027.
            </p>
          </Reveal>
          <Reveal delay={100} className="flex flex-col gap-3">
            <a href="/?play=1#/live" className="inline-flex items-center justify-center gap-2 rounded-xl bg-white px-5 py-3.5 text-lg font-bold text-forest-deep hover:bg-forest-soft">
              <Play className="size-5" /> Hear the sample call
            </a>
            <a href="#/signup" className="inline-flex items-center justify-center gap-2 rounded-xl border border-white/30 px-5 py-3.5 text-lg font-bold text-white hover:bg-white/10">
              See how sign-up works <ArrowRight className="size-5" />
            </a>
          </Reveal>
        </div>
      </section>

      <SiteFooter />
    </div>
  )
}

/** Her words on the call, then the draft writing itself out. */
const HER_WORDS = CALL.filter((e) => e.kind === 'say' && e.who === 'resident' && e.text.length > 20).map((e) => (e.kind === 'say' ? e.text : ''))
const DRAFT_BODY = DRAFT_SMS.split('\n\n').slice(1).join('\n\n')

function DraftSection() {
  const reduced = useReducedMotion()
  const [ref, inView] = useInView<HTMLDivElement>({ once: true })
  const [typed, setTyped] = useState(0)
  const [run, setRun] = useState(0)
  const done = typed >= DRAFT_BODY.length

  useEffect(() => {
    if (!inView) return
    if (reduced) {
      setTyped(DRAFT_BODY.length)
      return
    }
    setTyped(0)
    let n = 0
    const t = window.setInterval(() => {
      n += 3
      setTyped(Math.min(n, DRAFT_BODY.length))
      if (n >= DRAFT_BODY.length) window.clearInterval(t)
    }, 28)
    return () => window.clearInterval(t)
  }, [inView, reduced, run])

  return (
    <section className="border-b border-hair">
      <div className="grid-cols-1 mx-auto grid max-w-[1320px] items-center gap-10 px-5 py-16 sm:px-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] lg:gap-14">
        <div>
          <Reveal>
            <div className="kicker">After the call</div>
            <h2 className="mt-2 text-[2.1rem] font-black leading-tight tracking-tight sm:text-[2.4rem]">Your view, in your words</h2>
            <p className="mt-4 text-lg leading-relaxed text-slate">
              PlanningNotice listens to what you think and writes it up as a draft submission, with the council's name and the application number filled in. You
              read it, change anything you like, and send it to the council yourself.
            </p>
          </Reveal>
          <ul className="mt-6 grid gap-3">
            {(
              [
                [PenLine, 'Read it, and change anything', 'It is your submission. The draft only puts your view in order.'],
                [Send, 'Send it to the council yourself', 'PlanningNotice never sends anything to the council for you.'],
                [Euro, 'Pay the €20 fee to the council', 'On the council’s own site. PlanningNotice never takes a payment.'],
              ] as const
            ).map(([Icon, title, body], i) => (
              <Reveal as="li" key={title} delay={80 + i * 80} className="flex items-start gap-4 rounded-2xl border border-hair bg-panel px-5 py-4 shadow-[var(--shadow-panel)]">
                <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-forest-soft text-forest">
                  <Icon className="size-5" />
                </span>
                <div>
                  <div className="text-lg font-bold">{title}</div>
                  <div className="leading-snug text-slate">{body}</div>
                </div>
              </Reveal>
            ))}
          </ul>
        </div>

        <div ref={ref} className="relative">
          {/* What she said */}
          <div className="grid gap-2">
            <div className="kicker">What she said on the call</div>
            {HER_WORDS.map((w, i) => (
              <Reveal key={w} delay={i * 220} className="max-w-[85%] justify-self-end rounded-2xl rounded-br-md bg-forest px-4 py-2.5 text-lg leading-snug text-white shadow-[var(--shadow-panel)]">
                “{w}”
              </Reveal>
            ))}
          </div>

          {/* The line between */}
          <svg aria-hidden viewBox="0 0 40 56" className="mx-auto my-2 h-14 w-10 text-leaf">
            <path
              d="M20 2 V48 M12 40 L20 50 L28 40"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeLinejoin="round"
              pathLength={1}
              strokeDasharray={1}
              strokeDashoffset={inView ? 0 : 1}
              style={{ transition: 'stroke-dashoffset 0.9s 0.5s var(--ease-out-quint)' }}
            />
          </svg>

          {/* Her draft, writing itself */}
          <div className="overflow-hidden rounded-2xl border border-hair-strong bg-panel shadow-[0_30px_70px_-34px_rgb(11_74_37_/_.45)]">
            <div className="flex items-center gap-3 border-b border-hair bg-paper px-5 py-3">
              <span className="grid size-9 place-items-center rounded-lg bg-forest text-white">
                <FileText className="size-4" />
              </span>
              <div className="min-w-0 flex-1 leading-tight">
                <div className="font-bold">Draft submission</div>
                <div className="pn-wrap text-sm text-muted">Application 2660613 · Roscommon County Council</div>
              </div>
              <button
                onClick={() => setRun((r) => r + 1)}
                disabled={!done}
                aria-label="Write the draft again"
                className="grid size-9 place-items-center rounded-lg border border-hair-strong text-slate transition hover:bg-forest-soft disabled:opacity-40"
              >
                <RotateCcw className="size-4" />
              </button>
            </div>
            <p className={`min-h-[15rem] whitespace-pre-line px-5 py-4 text-[1.02rem] leading-relaxed ${done ? '' : 'pn-caret'}`}>{DRAFT_BODY.slice(0, typed)}</p>
          </div>
        </div>
      </div>
    </section>
  )
}
