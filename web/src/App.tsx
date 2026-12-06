import { useEffect, useState } from 'react'
import { List, Loader2, Radio, ShieldCheck, UserPlus, type LucideIcon } from 'lucide-react'
import { loadDataset, type Dataset } from './data/applications'
import { RESIDENT } from './data/demo'
import { LiveView } from './views/LiveView'
import { ApplicationsView } from './views/ApplicationsView'
import { SignUpView } from './views/SignUpView'
import { TrustView } from './views/TrustView'

type Route = 'live' | 'applications' | 'signup' | 'trust'
const NAV: [Route, string, LucideIcon][] = [
  ['live', 'Live', Radio],
  ['applications', 'Register', List],
  ['signup', 'Sign up', UserPlus],
  ['trust', 'Is it real?', ShieldCheck],
]

function readRoute(): { route: Route; id: number | null } {
  const [, r, id] = window.location.hash.split('/')
  const route = (NAV.map((n) => n[0]) as string[]).includes(r) ? (r as Route) : 'live'
  return { route, id: id ? Number(id) : null }
}

export default function App() {
  const [data, setData] = useState<Dataset | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [{ route, id }, setNav] = useState(readRoute)

  useEffect(() => {
    loadDataset().then(setData, (e: Error) => setError(e.message))
    const onHash = () => setNav(readRoute())
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])

  const go = (r: Route, appId?: number) => {
    window.location.hash = appId ? `/${r}/${appId}` : `/${r}`
  }

  return (
    <div className="grid h-screen grid-cols-[88px_minmax(0,1fr)] grid-rows-[60px_minmax(0,1fr)] overflow-hidden">
      {/* Rail */}
      <nav aria-label="Main" className="row-span-2 flex flex-col items-center gap-1 bg-forest-deep py-3 text-white">
        <a href="#/live" className="mb-3 grid size-14 place-items-center rounded-2xl bg-white p-1.5" aria-label="PlanningNotice home">
          <img src="/brand/mark.png" alt="" className="w-full" />
        </a>
        {NAV.map(([r, label, Icon]) => (
          <a
            key={r}
            href={`#/${r}`}
            aria-current={route === r ? 'page' : undefined}
            className={`flex w-[76px] flex-col items-center gap-1 rounded-xl py-2.5 text-[0.8rem] font-semibold transition ${
              route === r ? 'bg-white/15 text-white' : 'text-white/70 hover:bg-white/10 hover:text-white'
            }`}
          >
            <Icon className="size-5" />
            {label}
          </a>
        ))}
        <div className="mt-auto px-2 text-center font-mono text-[0.72rem] leading-snug text-white/55">
          Drafts only.
          <br />
          Residents send.
        </div>
      </nav>

      {/* Top bar */}
      <header className="flex items-center gap-4 border-b border-hair bg-panel px-5">
        <div className="text-[1.6rem] font-extrabold tracking-tight">
          <span className="text-forest">Planning</span>
          <span className="text-slate">Notice</span>
        </div>
        <span className="hidden text-muted 2xl:inline">rings you when something is planned near your home</span>
        <div className="ml-auto flex items-center gap-2">
          <span className="inline-flex items-center gap-2 rounded-full border border-hair bg-paper px-3 py-1 text-sm">
            <span className="size-2 rounded-full bg-forest" />
            <b>{RESIDENT.label}</b>
            <span className="text-muted">{RESIDENT.area}</span>
          </span>
          {data && (
            <span className="rounded-full border border-hair bg-paper px-3 py-1 text-sm text-slate">
              Register read <b className="text-ink">{new Date(data.meta.fetched).toLocaleDateString('en-IE', { day: 'numeric', month: 'short' })}</b> ·{' '}
              {data.meta.count.toLocaleString('en-IE')} applications
            </span>
          )}
          <span className="rounded-full bg-amber-soft px-3 py-1 text-sm font-semibold text-amber-ink">In build</span>
        </div>
      </header>

      <main className="min-h-0 overflow-hidden">
        {error ? (
          <div className="grid h-full place-items-center text-alert">{error}</div>
        ) : !data ? (
          <div className="grid h-full place-items-center text-muted">
            <span className="flex items-center gap-2">
              <Loader2 className="size-5 animate-spin" /> Loading the national planning register…
            </span>
          </div>
        ) : route === 'live' ? (
          <LiveView key={id ?? 'live'} data={data} initialSelected={id} />
        ) : route === 'applications' ? (
          <ApplicationsView data={data} onOpen={(appId) => go('live', appId)} />
        ) : route === 'signup' ? (
          <SignUpView />
        ) : (
          <TrustView />
        )}
      </main>
    </div>
  )
}
