import { useEffect, type ReactNode } from 'react'
import type { LucideIcon } from 'lucide-react'
import { Reveal } from '../lib/motion'
import { SiteFooter, SiteNav, type SitePage } from './SiteChrome'

/** A fact not settled yet. It shows on the page as a marked placeholder until Faith confirms it. */
export function Todo({ children }: { children: ReactNode }) {
  return <span className="rounded bg-amber-soft px-1.5 py-0.5 font-mono text-[0.88em] text-amber-ink">TODO: confirm {children}</span>
}

export type DocSection = { id: string; icon: LucideIcon; title: string; body: ReactNode }

/** Hero and page frame shared by Security, Terms and Privacy, in the Technology page's style. */
export function PageHero({ kicker, title, intro, meta }: { kicker: string; title: ReactNode; intro: ReactNode; meta?: ReactNode }) {
  return (
    <section className="relative overflow-hidden">
      <div aria-hidden className="pointer-events-none absolute inset-0" style={{ background: 'radial-gradient(56rem 26rem at 90% -20%, rgb(125 178 111 / .2), transparent 70%)' }} />
      <div className="pn-rise relative mx-auto max-w-[1320px] px-5 pb-10 pt-12 sm:px-8 sm:pt-14">
        <div className="kicker">{kicker}</div>
        <h1 className="mt-3 max-w-5xl text-[2.4rem] font-black leading-[1.05] tracking-[-0.03em] sm:text-[3.2rem]">{title}</h1>
        <div className="mt-5 max-w-5xl text-xl leading-relaxed text-slate">{intro}</div>
        {meta && <div className="mt-5 font-mono text-[0.85rem] text-muted">{meta}</div>}
      </div>
    </section>
  )
}

export function useTop(title: string) {
  useEffect(() => {
    window.scrollTo(0, 0)
    document.title = `${title} · PlanningNotice`
  }, [title])
}

/** A plain-language document: a contents list that stays in view, and numbered cards. */
export function DocPage({ page, kicker, title, intro, updated, sections, aside }: { page: SitePage; kicker: string; title: ReactNode; intro: ReactNode; updated: string; sections: DocSection[]; aside?: ReactNode }) {
  return (
    <div className="min-h-screen overflow-x-clip bg-paper">
      <SiteNav page={page} />
      <PageHero kicker={kicker} title={title} intro={intro} meta={`Last updated ${updated}`} />
      <div className="grid-cols-1 mx-auto grid max-w-[1320px] gap-8 px-5 pb-16 sm:px-8 lg:grid-cols-[17rem_minmax(0,1fr)] lg:gap-12">
        <nav aria-label="On this page" className="hidden lg:block">
          <div className="sticky top-24">
            <div className="kicker mb-3">On this page</div>
            <ol className="grid gap-1">
              {sections.map((s, i) => (
                <li key={s.id}>
                  <a href={`#/${page}`} onClick={(e) => (e.preventDefault(), document.getElementById(s.id)?.scrollIntoView({ behavior: 'smooth', block: 'start' }))} className="flex gap-2.5 rounded-lg px-2.5 py-1.5 text-slate hover:bg-forest-soft hover:text-forest-deep">
                    <span className="font-mono text-[0.85rem] text-muted tabular">{String(i + 1).padStart(2, '0')}</span>
                    <span className="font-semibold leading-snug">{s.title}</span>
                  </a>
                </li>
              ))}
            </ol>
            {aside}
          </div>
        </nav>
        <div className="grid gap-4">
          {sections.map((s, i) => (
            <Reveal key={s.id} as="section" className="scroll-mt-24 rounded-2xl border border-hair bg-panel p-6 shadow-[var(--shadow-panel)] sm:p-7" style={{}}>
              <div id={s.id} className="scroll-mt-24" />
              <div className="flex items-center gap-3">
                <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-forest-soft text-forest">
                  <s.icon className="size-5" />
                </span>
                <h2 className="text-[1.35rem] font-extrabold leading-tight">
                  <span className="mr-2 font-mono text-[1rem] font-semibold text-muted">{String(i + 1).padStart(2, '0')}</span>
                  {s.title}
                </h2>
              </div>
              <div className="doc-body mt-3 text-[1.05rem] leading-relaxed text-slate">{s.body}</div>
            </Reveal>
          ))}
        </div>
      </div>
      <SiteFooter />
    </div>
  )
}
