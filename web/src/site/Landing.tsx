import { useEffect } from 'react'
import {
  ArrowRight,
  BellRing,
  CalendarClock,
  CheckCircle2,
  Euro,
  FileSearch,
  Landmark,
  MapPin,
  MessageSquareText,
  Newspaper,
  Phone,
  PhoneCall,
  Play,
  Signpost,
  UserPlus,
} from 'lucide-react'
import { BIG, CATEGORY, type Dataset } from '../data/applications'
import { RESIDENT } from '../data/demo'
import { TRUST_RULES } from '../data/trust'
import { SiteFooter, SiteNav } from './SiteChrome'

export function Landing({ data, scrollTo }: { data: Dataset | null; scrollTo: string | null }) {
  useEffect(() => {
    if (scrollTo) setTimeout(() => document.getElementById(scrollTo)?.scrollIntoView({ behavior: 'smooth' }), 50)
    else window.scrollTo(0, 0)
  }, [scrollTo])

  const count = data?.meta.count ?? 36571
  const councils = data ? Object.keys(data.meta.newestByAuthority).length : 30

  return (
    <div className="min-h-screen bg-paper">
      <SiteNav page="home" />

      {/* Hero */}
      <section className="relative overflow-hidden">
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0"
          style={{ background: 'radial-gradient(60rem 30rem at 85% -10%, rgb(125 178 111 / .22), transparent 70%), radial-gradient(40rem 24rem at -10% 110%, rgb(242 167 34 / .12), transparent 70%)' }}
        />
        <div className="relative mx-auto grid max-w-[1320px] grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)] items-center gap-12 px-8 pb-16 pt-14">
          <div className="pn-rise">
            <span className="inline-flex items-center gap-2 rounded-full border border-hair-strong bg-panel px-3 py-1 font-mono text-[0.8rem] uppercase tracking-wider text-slate">
              <span className="size-2 rounded-full bg-amber" /> In build for the Twilio Voice AI Hackathon
            </span>
            <h1 className="mt-5 text-[3.6rem] font-black leading-[1.02] tracking-[-0.03em] text-ink">
              Hear about it{' '}
              <span className="relative whitespace-nowrap text-forest">
                while you can
                <svg aria-hidden viewBox="0 0 300 14" preserveAspectRatio="none" className="absolute -bottom-1.5 left-0 h-3 w-full text-amber">
                  <path d="M3 9c60-6 140-8 294-3" stroke="currentColor" strokeWidth="5" strokeLinecap="round" fill="none" />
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

          {/* Product, as it is */}
          <div className="pn-rise relative" style={{ animationDelay: '120ms' }}>
            <div className="overflow-hidden rounded-2xl border border-hair-strong bg-panel shadow-[0_30px_80px_-30px_rgb(11_74_37_/_.45)]">
              <div className="flex items-center gap-1.5 border-b border-hair bg-paper px-3 py-2">
                <span className="size-2.5 rounded-full bg-[#ec6a5e]" />
                <span className="size-2.5 rounded-full bg-[#f4bf4f]" />
                <span className="size-2.5 rounded-full bg-[#61c554]" />
                <span className="ml-3 rounded-md bg-panel px-2 py-0.5 font-mono text-[0.75rem] text-muted">planningnotice · live</span>
              </div>
              <img src="/landing/app-midcall.jpg" alt="The PlanningNotice live map mid-call: the sample home in Roscommon, a dotted line to the proposed wind turbine 1.1 km away, the council record beside it and the call transcript on the right." className="block w-full" />
            </div>
            <div className="absolute -bottom-10 -left-10 w-[300px] rounded-[28px] bg-ink p-2 shadow-2xl">
              <div className="rounded-[22px] bg-panel px-4 pb-4 pt-3">
                <div className="flex items-center gap-2.5">
                  <span className="grid size-9 place-items-center rounded-xl bg-forest text-white">
                    <PhoneCall className="size-4" />
                  </span>
                  <div className="leading-tight">
                    <div className="font-bold">PlanningNotice</div>
                    <div className="text-sm text-muted">calling · 18:10</div>
                  </div>
                </div>
                <p className="mt-3 rounded-2xl rounded-tl-md bg-forest-soft px-3 py-2 leading-snug">
                  “Hello, it's PlanningNotice, the planning line you signed up to. Your code word is <b>{RESIDENT.codeWord}</b>. Have you a minute?”
                </p>
                <div className="mt-2 flex items-center gap-1.5 text-sm font-semibold text-forest-deep">
                  <CheckCircle2 className="size-4" /> Code word said first
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Facts strip */}
        <div className="relative mx-auto grid max-w-[1320px] grid-cols-4 gap-4 px-8 pb-14 pt-4">
          {(
            [
              [FileSearch, count.toLocaleString('en-IE'), 'applications on the national register in the past year'],
              [Landmark, `${councils} of 31`, 'councils with applications on the register in the past year'],
              [CalendarClock, '5 weeks', 'from the day the council receives it, to make a submission'],
              [Euro, '€20', 'the council fee for a submission, paid to the council'],
            ] as const
          ).map(([Icon, big, small]) => (
            <div key={big} className="flex items-start gap-3.5 rounded-2xl border border-hair bg-panel p-5 shadow-[var(--shadow-panel)]">
              <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-forest-soft text-forest">
                <Icon className="size-5" />
              </span>
              <div>
                <div className="text-[1.9rem] font-black leading-none tracking-tight tabular">{big}</div>
                <div className="mt-1.5 leading-snug text-slate">{small}</div>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Why a phone call */}
      <section className="border-y border-hair bg-panel">
        <div className="mx-auto grid max-w-[1320px] grid-cols-2 gap-14 px-8 py-16">
          <div>
            <div className="kicker">Why a phone call</div>
            <h2 className="mt-2 text-[2.4rem] font-black leading-tight tracking-tight">Five weeks go quickly when nobody tells you</h2>
            <p className="mt-4 text-lg leading-relaxed text-slate">
              Before a planning application is lodged, the applicant puts a notice in a local newspaper and on the site. The council then lists it on its website.
              From the day the council receives it, anyone has five weeks to make a submission, and the council must consider it.
            </p>
            <p className="mt-3 text-lg leading-relaxed text-slate">
              PlanningNotice reads the national register for you and rings when something lands near your home. It works on a landline, so it reaches people who
              never read the planning lists.
            </p>
          </div>
          <div className="grid content-center gap-3">
            {(
              [
                [Signpost, 'A notice on a pole at the site', 'If you pass that way, and stop to read it.'],
                [Newspaper, 'A notice in a local newspaper', 'In one of several approved papers, in the two weeks before it is lodged.'],
                [Landmark, "The council's weekly list", 'Online, among every other application in the county.'],
                [Phone, 'A call from PlanningNotice', 'To your own phone, in plain words, with your code word first.'],
              ] as const
            ).map(([Icon, title, body], i) => (
              <div
                key={title}
                className={`flex items-center gap-4 rounded-2xl border px-5 py-4 ${i === 3 ? 'border-forest bg-forest-soft' : 'border-hair bg-paper'}`}
              >
                <span className={`grid size-11 shrink-0 place-items-center rounded-xl ${i === 3 ? 'bg-forest text-white' : 'bg-panel text-slate ring-1 ring-hair'}`}>
                  <Icon className="size-5" />
                </span>
                <div>
                  <div className="text-lg font-bold">{title}</div>
                  <div className="text-slate">{body}</div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* How it works */}
      <section id="how" className="scroll-mt-20">
        <div className="mx-auto max-w-[1320px] px-8 py-16">
          <div className="kicker">How it works</div>
          <h2 className="mt-2 text-[2.4rem] font-black leading-tight tracking-tight">Four steps, and you only do the first and the last</h2>
          <ol className="mt-8 grid grid-cols-4 gap-4">
            {(
              [
                [UserPlus, 'Sign up once', 'By phone or on the web: your number, a code word you choose, and a map point rounded to 100 metres. Then pick what to hear about.'],
                [FileSearch, 'It reads the register', 'Every council that publishes to the national register. Everything within 500 metres of you, and anything big within 5 kilometres.'],
                [BellRing, 'It rings and explains', 'Your code word first. What is planned, how far away, what happens next. Interrupt it with a question; it stops and answers.'],
                [MessageSquareText, 'It texts you a draft', 'Your view, in your words, as a draft submission. You send it to the council yourself. No links, ever.'],
              ] as const
            ).map(([Icon, title, body], i) => (
              <li key={title} className="relative rounded-2xl border border-hair bg-panel p-6 shadow-[var(--shadow-panel)]">
                <div className="flex items-center justify-between">
                  <span className="grid size-12 place-items-center rounded-xl bg-forest text-white">
                    <Icon className="size-6" />
                  </span>
                  <span className="font-mono text-3xl font-semibold text-hair-strong">0{i + 1}</span>
                </div>
                <h3 className="mt-4 text-xl font-extrabold">{title}</h3>
                <p className="mt-1.5 leading-relaxed text-slate">{body}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* On real data */}
      <section className="border-y border-hair bg-panel">
        <div className="mx-auto grid max-w-[1320px] grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)] gap-12 px-8 py-16">
          <div>
            <div className="kicker">On real data</div>
            <h2 className="mt-2 text-[2.4rem] font-black leading-tight tracking-tight">Not only houses</h2>
            <p className="mt-4 text-lg leading-relaxed text-slate">
              Wind turbines, solar farms, battery stores and data centres are planned near homes too. PlanningNotice sorts every application on the register by
              reading its description, so you choose what you hear about.
            </p>
            <div className="mt-6 rounded-2xl border border-forest/30 bg-forest-soft p-5">
              <div className="flex items-center gap-2 text-forest-deep">
                <MapPin className="size-5" />
                <span className="kicker text-forest-deep">The sample call</span>
              </div>
              <p className="mt-2 text-lg leading-snug">
                Roscommon County Council <b>2660613</b>: one wind turbine, <b>168.9 m</b> to the tip of the blade, lodged on 25 November 2026,{' '}
                <b>1.1 km</b> from the sample home.
              </p>
              <a href="/?play=1#/live" className="mt-3 inline-flex items-center gap-1.5 font-bold text-forest hover:underline">
                Hear the call about it <ArrowRight className="size-4" />
              </a>
            </div>
          </div>
          <div className="grid grid-cols-3 gap-3">
            {BIG.map((c) => {
              const meta = CATEGORY[c]
              const Icon = meta.icon
              return (
                <div key={c} className="rounded-2xl border border-hair bg-paper p-5">
                  <span className="grid size-11 place-items-center rounded-xl text-white" style={{ background: meta.color }}>
                    <Icon className="size-5" strokeWidth={2.3} />
                  </span>
                  <div className="mt-4 text-[2.2rem] font-black leading-none tracking-tight tabular">
                    {(data?.meta.byCategory[c] ?? 0).toLocaleString('en-IE')}
                  </div>
                  <div className="mt-1 font-semibold leading-snug text-slate">{meta.label}</div>
                </div>
              )
            })}
            <a href="#/live" className="group flex flex-col justify-between rounded-2xl bg-forest p-5 text-white">
              <span className="kicker text-white/70">Past year, all of Ireland</span>
              <span className="text-xl font-extrabold leading-snug">
                See all {count.toLocaleString('en-IE')} on the map <ArrowRight className="inline size-5 transition group-hover:translate-x-1" />
              </span>
            </a>
          </div>
        </div>
      </section>

      {/* Trust */}
      <section id="trust" className="scroll-mt-20">
        <div className="mx-auto max-w-[1320px] px-8 py-16">
          <div className="kicker">Is the call real?</div>
          <h2 className="mt-2 text-[2.4rem] font-black leading-tight tracking-tight">How you know it is PlanningNotice</h2>
          <p className="mt-3 max-w-5xl text-lg leading-relaxed text-slate">
            People hang up on unknown numbers, and scammers copy official-sounding calls. PlanningNotice keeps nine rules. Each one is held by the code that runs the call,
            outside the language model, so the line cannot be talked out of it.
          </p>
          <div className="mt-8 grid grid-cols-3 gap-4">
            {TRUST_RULES.map(([Icon, title, body]) => (
              <div key={title} className="rounded-2xl border border-hair bg-panel p-6 shadow-[var(--shadow-panel)]">
                <span className="grid size-11 place-items-center rounded-xl bg-forest-soft text-forest">
                  <Icon className="size-5" />
                </span>
                <h3 className="mt-3 text-lg font-bold leading-tight">{title}</h3>
                <p className="mt-1 leading-relaxed text-slate">{body}</p>
              </div>
            ))}
          </div>
          <div className="mt-5 rounded-2xl border border-amber/40 bg-amber-soft px-6 py-5 text-lg leading-relaxed text-amber-ink">
            <b>If a call feels wrong:</b> hang up and ring the number you saved at sign-up. PlanningNotice answers only there, and it can tell you whether it rang
            you and why. A call that does not open with your code word did not come from PlanningNotice.
          </div>
        </div>
      </section>

      {/* Status and call to action */}
      <section className="bg-forest-deep text-white">
        <div className="mx-auto grid max-w-[1320px] grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)] items-center gap-12 px-8 py-14">
          <div>
            <div className="kicker text-white/60">Where it stands</div>
            <h2 className="mt-2 text-[2.2rem] font-black leading-tight tracking-tight">The map and the register are live. The calls come next.</h2>
            <p className="mt-3 text-lg leading-relaxed text-white/80">
              The map, the register and the sign-up screens run on today's national data. The call you can hear is a sample, played back line by line, until the
              Twilio connection is built in January 2027.
            </p>
          </div>
          <div className="flex flex-col gap-3">
            <a href="/?play=1#/live" className="inline-flex items-center justify-center gap-2 rounded-xl bg-white px-5 py-3.5 text-lg font-bold text-forest-deep hover:bg-forest-soft">
              <Play className="size-5" /> Hear the sample call
            </a>
            <a href="#/signup" className="inline-flex items-center justify-center gap-2 rounded-xl border border-white/30 px-5 py-3.5 text-lg font-bold text-white hover:bg-white/10">
              See how sign-up works <ArrowRight className="size-5" />
            </a>
          </div>
        </div>
      </section>

      <SiteFooter />
    </div>
  )
}
