import { ArrowRight } from 'lucide-react'

/** GitHub's mark (lucide no longer ships brand icons). */
export function Github({ className = '' }: { className?: string }) {
  return (
    <svg viewBox="0 0 16 16" aria-hidden className={className} fill="currentColor">
      <path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0016 8c0-4.42-3.58-8-8-8z" />
    </svg>
  )
}

export const REPO = 'https://github.com/faith-ogun/PlanningNotice'

function scrollToId(id: string) {
  document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
}

export function SiteNav({ page }: { page: 'home' | 'technology' }) {
  const section = (id: string, label: string) =>
    page === 'home' ? (
      <button onClick={() => scrollToId(id)} className="rounded-lg px-3 py-2 font-semibold text-slate hover:bg-forest-soft hover:text-forest-deep">
        {label}
      </button>
    ) : (
      <a href={`#/?s=${id}`} className="rounded-lg px-3 py-2 font-semibold text-slate hover:bg-forest-soft hover:text-forest-deep">
        {label}
      </a>
    )
  return (
    <header className="sticky top-0 z-30 border-b border-hair/80 bg-paper/85 backdrop-blur">
      <div className="mx-auto flex h-[72px] max-w-[1320px] items-center gap-2 px-8">
        <a href="#/" className="mr-4 flex items-center gap-2.5" aria-label="PlanningNotice home">
          <img src="/brand/mark.png" alt="" className="h-9 w-auto" />
          <span className="text-[1.45rem] font-extrabold tracking-tight">
            <span className="text-forest">Planning</span>
            <span className="text-slate">Notice</span>
          </span>
        </a>
        {section('how', 'How it works')}
        {section('trust', 'Is the call real?')}
        <a
          href="#/technology"
          aria-current={page === 'technology' ? 'page' : undefined}
          className={`rounded-lg px-3 py-2 font-semibold hover:bg-forest-soft hover:text-forest-deep ${page === 'technology' ? 'text-forest-deep' : 'text-slate'}`}
        >
          Technology
        </a>
        <a href={REPO} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 rounded-lg px-3 py-2 font-semibold text-slate hover:bg-forest-soft hover:text-forest-deep">
          <Github className="size-4" /> Code
        </a>
        <a
          href="#/live"
          className="ml-auto inline-flex items-center gap-2 rounded-xl bg-forest px-4 py-2.5 font-bold text-white shadow-[var(--shadow-press)] transition hover:bg-forest-deep active:translate-y-px active:shadow-none"
        >
          Open the live map <ArrowRight className="size-4" />
        </a>
      </div>
    </header>
  )
}

export function SiteFooter() {
  return (
    <footer className="border-t border-hair bg-panel">
      <div className="mx-auto grid max-w-[1320px] grid-cols-[1.2fr_1fr_1fr] gap-10 px-8 py-10">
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
            <a href={REPO} className="inline-flex items-center gap-1.5 font-semibold text-forest hover:underline">
              <Github className="size-4" /> github.com/faith-ogun/PlanningNotice
            </a>
          </p>
        </div>
      </div>
    </footer>
  )
}
