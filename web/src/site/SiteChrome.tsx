import { useState } from 'react'
import { ArrowRight, Menu, X } from 'lucide-react'

/** GitHub's mark (lucide no longer ships brand icons). */
export function Github({ className = '' }: { className?: string }) {
  return (
    <svg viewBox="0 0 16 16" aria-hidden className={className} fill="currentColor">
      <path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0016 8c0-4.42-3.58-8-8-8z" />
    </svg>
  )
}

export const REPO = 'https://github.com/faith-ogun/PlanningNotice'

export type SitePage = 'home' | 'judge' | 'technology' | 'security' | 'terms' | 'privacy'

function scrollToId(id: string) {
  document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
}

const LINK = 'rounded-lg px-3 py-2 font-semibold hover:bg-forest-soft hover:text-forest-deep'

export function SiteNav({ page }: { page: SitePage }) {
  const [open, setOpen] = useState(false)
  const pageLink = (to: SitePage, label: string) => (
    <a href={`#/${to}`} aria-current={page === to ? 'page' : undefined} className={`${LINK} ${page === to ? 'text-forest-deep' : 'text-slate'}`}>
      {label}
    </a>
  )
  const links = (
    <>
      {page === 'home' ? (
        <button onClick={() => (setOpen(false), scrollToId('how'))} className={`${LINK} text-left text-slate`}>
          How it works
        </button>
      ) : (
        <a href="#/?s=how" className={`${LINK} text-slate`}>
          How it works
        </a>
      )}
      {pageLink('judge', 'Try the call')}
      {pageLink('security', 'Security')}
      {pageLink('technology', 'Technology')}
      <a href={REPO} target="_blank" rel="noreferrer" className={`${LINK} inline-flex items-center gap-1.5 text-slate`}>
        <Github className="size-4" /> Code
      </a>
    </>
  )
  return (
    <header className="sticky top-0 z-30 border-b border-hair/80 bg-paper/85 backdrop-blur">
      <div className="mx-auto flex h-[64px] max-w-[1320px] items-center gap-2 px-5 sm:h-[72px] sm:px-8">
        <a href="#/" className="mr-4 flex shrink-0 items-center gap-2.5" aria-label="PlanningNotice home">
          <img src="/brand/mark.png" alt="" className="h-8 w-auto sm:h-9" />
          <span className="text-[1.3rem] font-extrabold tracking-tight sm:text-[1.45rem]">
            <span className="text-forest">Planning</span>
            <span className="text-slate">Notice</span>
          </span>
        </a>
        <nav aria-label="Site" className="hidden items-center gap-1 md:flex">
          {links}
        </nav>
        <a
          href="#/live"
          className="ml-auto hidden items-center gap-2 rounded-xl bg-forest px-4 py-2.5 font-bold text-white shadow-[var(--shadow-press)] transition hover:bg-forest-deep active:translate-y-px active:shadow-none sm:inline-flex"
        >
          Open the live map <ArrowRight className="size-4" />
        </a>
        <button
          onClick={() => setOpen((o) => !o)}
          aria-expanded={open}
          aria-label="Menu"
          className="ml-auto grid size-11 place-items-center rounded-xl border border-hair-strong bg-panel text-ink sm:ml-2 md:hidden"
        >
          {open ? <X className="size-5" /> : <Menu className="size-5" />}
        </button>
      </div>
      {open && (
        <nav aria-label="Site" className="pn-rise flex flex-col gap-1 border-t border-hair bg-paper px-5 pb-4 pt-2 md:hidden">
          {links}
          <a href="#/live" className="mt-2 inline-flex items-center justify-center gap-2 rounded-xl bg-forest px-4 py-3 font-bold text-white">
            Open the live map <ArrowRight className="size-4" />
          </a>
        </nav>
      )}
    </header>
  )
}

const FOOTER_PAGES: [string, string][] = [
  ['#/judge', 'Try the call'],
  ['#/security', 'Security'],
  ['#/technology', 'Technology'],
  ['#/privacy', 'Privacy'],
  ['#/terms', 'Terms'],
]

export function SiteFooter() {
  return (
    <footer className="border-t border-hair bg-panel">
      <div className="grid-cols-1 mx-auto grid max-w-[1320px] gap-10 px-5 py-10 sm:px-8 md:grid-cols-2 lg:grid-cols-[1.2fr_1fr_1fr_0.6fr]">
        <div>
          <div className="flex items-center gap-2.5">
            <img src="/brand/mark.png" alt="" className="h-8 w-auto" />
            <span className="text-xl font-extrabold tracking-tight">
              <span className="text-forest">Planning</span>
              <span className="text-slate">Notice</span>
            </span>
          </div>
          <p className="mt-3 leading-relaxed text-slate">
            An independent automated service that reads Ireland's public planning register. It is not a council, and it never asks for money or personal details.
          </p>
        </div>
        <div>
          <div className="kicker mb-2">Data</div>
          <p className="leading-relaxed text-slate">
            National Planning Applications, published on data.gov.ie by the Department of Housing, Local Government and Heritage under CC BY 4.0. Map tiles by
            OpenFreeMap, map data © OpenStreetMap contributors.
          </p>
        </div>
        <div>
          <div className="kicker mb-2">Project</div>
          <p className="leading-relaxed text-slate">
            Built by Faith Ogundimu for the Twilio Voice AI Hackathon, January 2027. Open source under{' '}
            <a href={`${REPO}/blob/main/LICENSE`} className="font-semibold text-forest hover:underline">
              Apache-2.0
            </a>
            .
          </p>
          <p className="mt-2">
            <a href={REPO} className="pn-wrap inline-flex items-center gap-1.5 font-semibold text-forest hover:underline">
              <Github className="size-4 shrink-0" /> github.com/faith-ogun/PlanningNotice
            </a>
          </p>
        </div>
        <div>
          <div className="kicker mb-2">Pages</div>
          <ul className="grid gap-1.5">
            {FOOTER_PAGES.map(([href, label]) => (
              <li key={href}>
                <a href={href} className="font-semibold text-slate hover:text-forest hover:underline">
                  {label}
                </a>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </footer>
  )
}
