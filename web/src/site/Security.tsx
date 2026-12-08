import { useEffect, useState } from 'react'
import {
  ArrowRight,
  Ban,
  CheckCircle2,
  CircleAlert,
  Code2,
  Cookie,
  KeyRound,
  Lock,
  MapPin,
  Phone,
  PhoneCall,
  PhoneOff,
  ShieldCheck,
  SlidersHorizontal,
  XCircle,
  type LucideIcon,
} from 'lucide-react'
import { RESIDENT } from '../data/demo'
import { TRUST_RULES } from '../data/trust'
import { Reveal, useInView, useReducedMotion } from '../lib/motion'
import { PageHero, useTop } from './DocPage'
import { Github, REPO, SiteFooter, SiteNav } from './SiteChrome'

type Check = { ok: boolean; text: string }
type Call = { caller: string; sub: string; says: string; checks: Check[]; verdict: string }

const REAL: Call = {
  caller: 'PlanningNotice',
  sub: 'saved contact',
  says: `Hello, it's PlanningNotice, the planning line you signed up to. Your code word is ${RESIDENT.codeWord}. Have you a minute?`,
  checks: [
    { ok: true, text: 'Rings from the one number you saved at sign-up' },
    { ok: true, text: 'Says your code word in the first sentence' },
    { ok: true, text: 'Says it is an automated service, not the council' },
    { ok: true, text: 'Never asks for money or personal details' },
  ],
  verdict: 'This is PlanningNotice. Listen, ask questions, or say you are busy.',
}

const FAKE: Call = {
  caller: '+353 1 ••• ••••',
  sub: 'unknown number',
  says: 'Hello, this is the planning office. To lodge your objection today I just need the €20 fee and a card number. And what was your code word?',
  checks: [
    { ok: false, text: 'Rings from a number you never saved' },
    { ok: false, text: 'No code word. It asks you for yours instead' },
    { ok: false, text: 'Says it is the council' },
    { ok: false, text: 'Asks for a payment and a card number' },
  ],
  verdict: 'This is not PlanningNotice. Hang up, and ring the number you saved.',
}

/** Two calls side by side: the visitor flips between them and watches the checks tick or fail. */
function TwoCalls() {
  const reduced = useReducedMotion()
  const [which, setWhich] = useState<'real' | 'fake'>('real')
  const [ref, inView] = useInView<HTMLDivElement>({ once: true })
  const [shown, setShown] = useState(0)
  const call = which === 'real' ? REAL : FAKE

  useEffect(() => {
    if (!inView) return
    if (reduced) {
      setShown(call.checks.length + 1)
      return
    }
    setShown(0)
    let n = 0
    const t = window.setInterval(() => {
      n++
      setShown(n)
      if (n > call.checks.length) window.clearInterval(t)
    }, 650)
    return () => window.clearInterval(t)
  }, [inView, which, reduced, call.checks.length])

  return (
    <div ref={ref} className="grid-cols-1 grid gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] lg:items-center">
      <Reveal>
        <div className="kicker">Try it</div>
        <h2 className="mt-2 text-[2rem] font-black leading-tight tracking-tight sm:text-[2.2rem]">The first ten seconds tell you</h2>
        <p className="mt-3 text-lg leading-relaxed text-slate">
          PlanningNotice says your code word before it says anything else. It never asks you for it. Flip between a real call and a fake one, and watch what
          gives the fake away.
        </p>
        <div className="mt-6 grid grid-cols-2 rounded-2xl border border-hair-strong bg-panel p-1 sm:inline-grid" role="tablist" aria-label="Which call">
          {(
            [
              ['real', 'A call from PlanningNotice', 'Real call', PhoneCall],
              ['fake', 'A call that is not', 'Fake call', PhoneOff],
            ] as const
          ).map(([k, label, short, Icon]) => (
            <button
              key={k}
              role="tab"
              aria-selected={which === k}
              onClick={() => setWhich(k)}
              className={`inline-flex items-center justify-center gap-2 rounded-xl px-3.5 py-2.5 font-semibold transition sm:px-4 ${
                which === k ? (k === 'real' ? 'bg-forest text-white' : 'bg-alert text-white') : 'text-slate hover:bg-paper'
              }`}
            >
              <Icon className="size-4 shrink-0" /> <span className="sm:hidden">{short}</span>
              <span className="hidden sm:inline">{label}</span>
            </button>
          ))}
        </div>
      </Reveal>

      <Reveal delay={100} className="mx-auto w-full max-w-[460px]">
        <div className="rounded-[34px] bg-ink p-2.5 shadow-2xl">
          <div key={which} className="pn-rise rounded-[26px] bg-panel px-5 pb-5 pt-4">
            <div className="flex items-center gap-3">
              <span className={`grid size-11 place-items-center rounded-2xl text-white ${which === 'real' ? 'bg-forest' : 'bg-slate'}`}>
                <Phone className="pn-ring size-5" />
              </span>
              <div className="leading-tight">
                <div className="text-lg font-bold">{call.caller}</div>
                <div className="text-sm text-muted">incoming call · {call.sub}</div>
              </div>
            </div>
            <p className={`mt-4 rounded-2xl rounded-tl-md px-3.5 py-2.5 leading-snug ${which === 'real' ? 'bg-forest-soft' : 'bg-alert-soft'}`}>“{call.says}”</p>
            <ul className="mt-4 grid gap-2">
              {call.checks.map((c, i) => (
                <li
                  key={c.text}
                  className={`flex items-start gap-2.5 transition duration-500 ${i < shown ? 'translate-x-0 opacity-100' : '-translate-x-2 opacity-0'}`}
                >
                  {c.ok ? <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-forest" /> : <XCircle className="mt-0.5 size-5 shrink-0 text-alert" />}
                  <span className="leading-snug">{c.text}</span>
                </li>
              ))}
            </ul>
            <div
              className={`mt-4 rounded-xl px-3.5 py-3 font-semibold leading-snug transition duration-500 ${shown > call.checks.length ? 'opacity-100' : 'opacity-0'} ${
                which === 'real' ? 'bg-forest text-white' : 'bg-alert text-white'
              }`}
            >
              {call.verdict}
            </div>
          </div>
        </div>
      </Reveal>
    </div>
  )
}

const KEEPS: [LucideIcon, string][] = [
  [Phone, 'Your phone number'],
  [KeyRound, 'Your code word'],
  [MapPin, 'A map point rounded to about 100 m'],
  [SlidersHorizontal, 'Your call hours and what to hear about'],
]
const NEVER = ['Payments, card or bank details', 'Your PPS number', 'Passwords', 'Your name or address', 'Applicants’ names and addresses']

const SITE: [LucideIcon, string, string][] = [
  [Lock, 'HTTPS only', 'Every page is served over an encrypted connection.'],
  [Cookie, 'No cookies, no tracking', 'No analytics, no advertising, no sign-in on this site.'],
  [Code2, 'Open source', 'All of the code is public on GitHub, under the Apache-2.0 licence.'],
]

export function Security() {
  useTop('Security')
  return (
    <div className="min-h-screen overflow-x-clip bg-paper">
      <SiteNav page="security" />
      <PageHero
        kicker="Security"
        title={
          <>
            You know it is PlanningNotice <span className="text-forest">before you say a word.</span>
          </>
        }
        intro="People hang up on unknown numbers, and scammers copy official-sounding calls. PlanningNotice keeps nine rules so that a real call is easy to tell from a fake one. Each rule is held by the code that runs the call, outside the language model, so the line cannot be talked out of it."
      />

      <section className="border-y border-hair bg-panel">
        <div className="mx-auto max-w-[1320px] px-5 py-16 sm:px-8">
          <TwoCalls />
        </div>
      </section>

      <section>
        <div className="mx-auto max-w-[1320px] px-5 py-16 sm:px-8">
          <Reveal>
            <div className="kicker">The rules</div>
            <h2 className="mt-2 text-[2rem] font-black leading-tight tracking-tight sm:text-[2.2rem]">Nine rules, held in code</h2>
            <p className="mt-3 max-w-5xl text-lg leading-relaxed text-slate">
              The rules live in the code that runs the call. The language model only turns facts into sentences; it cannot change who is rung, what is said
              first, or what is asked for. The <a href="#/technology" className="font-semibold text-forest hover:underline">Technology page</a> shows where
              each part sits.
            </p>
          </Reveal>
          <div className="grid-cols-1 mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {TRUST_RULES.map(([Icon, title, body], i) => (
              <Reveal key={title} delay={(i % 3) * 80} className="group rounded-2xl border border-hair bg-panel p-6 shadow-[var(--shadow-panel)] transition hover:-translate-y-1 hover:border-forest/40">
                <div className="flex items-center justify-between">
                  <span className="grid size-11 place-items-center rounded-xl bg-forest-soft text-forest transition group-hover:bg-forest group-hover:text-white">
                    <Icon className="size-5" />
                  </span>
                  <span className="font-mono text-xl font-semibold text-hair-strong">{String(i + 1).padStart(2, '0')}</span>
                </div>
                <h3 className="mt-3 text-lg font-bold leading-tight">{title}</h3>
                <p className="mt-1 leading-relaxed text-slate">{body}</p>
              </Reveal>
            ))}
          </div>
          <Reveal className="mt-5 flex items-start gap-3 rounded-2xl border border-amber/40 bg-amber-soft px-6 py-5 text-lg leading-relaxed text-amber-ink">
            <CircleAlert className="mt-1 size-5 shrink-0" />
            <p>
              <b>Not sure about a call?</b> Hang up and ring the number you saved at sign-up. PlanningNotice answers there, and it can tell you whether it rang you
              and why. A call that does not open with your code word did not come from PlanningNotice.
            </p>
          </Reveal>
        </div>
      </section>

      <section className="border-y border-hair bg-panel">
        <div className="grid-cols-1 mx-auto grid max-w-[1320px] gap-5 px-5 py-16 sm:px-8 lg:grid-cols-2">
          <Reveal className="rounded-2xl border border-forest bg-forest-soft p-6">
            <div className="flex items-center gap-3">
              <span className="grid size-11 place-items-center rounded-xl bg-forest text-white">
                <ShieldCheck className="size-5" />
              </span>
              <h2 className="text-xl font-extrabold">What it keeps about you</h2>
            </div>
            <ul className="mt-4 grid gap-2.5">
              {KEEPS.map(([Icon, t]) => (
                <li key={t} className="flex items-center gap-3 text-lg">
                  <Icon className="size-5 shrink-0 text-forest" /> {t}
                </li>
              ))}
            </ul>
            <a href="#/privacy" className="mt-5 inline-flex items-center gap-1.5 font-bold text-forest hover:underline">
              Read the privacy page <ArrowRight className="size-4" />
            </a>
          </Reveal>
          <Reveal delay={90} className="rounded-2xl border border-hair bg-paper p-6">
            <div className="flex items-center gap-3">
              <span className="grid size-11 place-items-center rounded-xl bg-panel text-slate ring-1 ring-hair">
                <Ban className="size-5" />
              </span>
              <h2 className="text-xl font-extrabold">What it never asks for or keeps</h2>
            </div>
            <ul className="mt-4 grid gap-2.5">
              {NEVER.map((t) => (
                <li key={t} className="flex items-center gap-3 text-lg">
                  <XCircle className="size-5 shrink-0 text-slate" /> {t}
                </li>
              ))}
            </ul>
            <a href="#/terms" className="mt-5 inline-flex items-center gap-1.5 font-bold text-forest hover:underline">
              Read the terms <ArrowRight className="size-4" />
            </a>
          </Reveal>
        </div>
      </section>

      <section>
        <div className="mx-auto max-w-[1320px] px-5 py-16 sm:px-8">
          <Reveal>
            <div className="kicker">This website</div>
            <h2 className="mt-2 text-[2rem] font-black leading-tight tracking-tight sm:text-[2.2rem]">Nothing to sign in to, nothing to track</h2>
          </Reveal>
          <div className="grid-cols-1 mt-8 grid gap-4 md:grid-cols-3">
            {SITE.map(([Icon, t, b], i) => (
              <Reveal key={t} delay={i * 80} className="rounded-2xl border border-hair bg-panel p-6 shadow-[var(--shadow-panel)]">
                <span className="grid size-11 place-items-center rounded-xl bg-forest-soft text-forest">
                  <Icon className="size-5" />
                </span>
                <h3 className="mt-3 text-lg font-bold">{t}</h3>
                <p className="mt-1 leading-relaxed text-slate">{b}</p>
              </Reveal>
            ))}
          </div>
          <a href={REPO} target="_blank" rel="noreferrer" className="mt-6 inline-flex items-center gap-2 rounded-xl bg-ink px-5 py-3.5 text-lg font-bold text-white hover:bg-forest-deep">
            <Github className="size-5" /> Read the code on GitHub
          </a>
        </div>
      </section>

      <SiteFooter />
    </div>
  )
}
