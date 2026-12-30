import { useEffect, useState } from 'react'
import { List, Loader2, Radio, UserPlus, type LucideIcon } from 'lucide-react'
import { loadDataset, type Dataset } from './data/applications'
import { RESIDENT } from './data/demo'
import { LiveView } from './views/LiveView'
import { ApplicationsView } from './views/ApplicationsView'
import { SignUpView } from './views/SignUpView'
import { Landing } from './site/Landing'
import { Technology } from './site/Technology'
import { Security } from './site/Security'
import { Terms } from './site/Terms'
import { Privacy } from './site/Privacy'
import { Judge } from './judge/Judge'

type AppRoute = 'live' | 'applications' | 'signup'
type SiteRoute = 'judge' | 'technology' | 'security' | 'terms' | 'privacy'
type Route = 'home' | SiteRoute | AppRoute
const SITE: SiteRoute[] = ['judge', 'technology', 'security', 'terms', 'privacy']
const NAV: [AppRoute, string, LucideIcon][] = [
  ['live', 'Live', Radio],
  ['applications', 'Register', List],
  ['signup', 'Sign up', UserPlus],
]

/**
 * Hash routes: #/ is the landing page (#/?s=how scrolls to a section), the site pages
 * #/judge (take a test call), #/technology, #/security, #/terms and #/privacy, then the app views #/live[/id],
 * #/applications and #/signup. The old trust links (#/trust, #/?s=trust) open #/security.
 */
function readRoute(): { route: Route; id: number | null; section: string | null } {
  const hash = window.location.hash.replace(/^#/, '')
  const [path, query = ''] = hash.split('?')
  const [, r = '', id] = path.split('/')
  const section = new URLSearchParams(query).get('s')
  if (r === 'trust' || (r === '' && section === 'trust')) return { route: 'security', id: null, section: null }
  if ((SITE as string[]).includes(r)) return { route: r as SiteRoute, id: null, section: null }
  if ((NAV.map((n) => n[0]) as string[]).includes(r)) return { route: r as AppRoute, id: id ? Number(id) : null, section: null }
  return { route: 'home', id: null, section }
}

export default function App() {
  const [data, setData] = useState<Dataset | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [{ route, id, section }, setNav] = useState(readRoute)

  useEffect(() => {
    loadDataset().then(setData, (e: Error) => setError(e.message))
    const onHash = () => {
      // Old trust links open the Security page; show its own address.
      if (readRoute().route === 'security' && !window.location.hash.startsWith('#/security')) window.history.replaceState(null, '', '#/security')
      setNav(readRoute())
    }
    onHash()
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])

  const go = (r: AppRoute, appId?: number) => {
    window.location.hash = appId ? `/${r}/${appId}` : `/${r}`
  }

  useEffect(() => {
    document.title =
      route === 'home'
        ? 'PlanningNotice · rings you when something is planned near your home'
        : route === 'judge'
          ? 'Try the call · PlanningNotice'
        : (SITE as string[]).includes(route)
          ? `${route[0].toUpperCase()}${route.slice(1)} · PlanningNotice`
          : `${NAV.find((n) => n[0] === route)?.[1]} · PlanningNotice`
  }, [route])

  if (route === 'home') return <Landing data={data} scrollTo={section} />
  if (route === 'judge') return <Judge data={data} />
  if (route === 'technology') return <Technology data={data} />
  if (route === 'security') return <Security />
  if (route === 'terms') return <Terms />
  if (route === 'privacy') return <Privacy />

  return (
    <div className="flex h-[100dvh] flex-col overflow-hidden lg:grid lg:grid-cols-[88px_minmax(0,1fr)] lg:grid-rows-[60px_minmax(0,1fr)]">
      {/* Rail: a tab bar along the bottom on a phone */}
      <nav aria-label="Main" className="order-last flex shrink-0 items-center justify-around gap-1 bg-forest-deep px-2 py-1.5 text-white lg:order-none lg:row-span-2 lg:flex-col lg:justify-start lg:px-0 lg:py-3">
        <a href="#/" className="mb-3 hidden size-14 place-items-center rounded-2xl bg-white p-1.5 lg:grid" aria-label="PlanningNotice home">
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
        <div className="mt-auto hidden px-2 text-center font-mono text-[0.72rem] leading-snug text-white/55 lg:block">
          Drafts only.
          <br />
          Residents send.
        </div>
      </nav>

      {/* Top bar */}
      <header className="flex h-14 shrink-0 items-center gap-4 border-b border-hair bg-panel px-4 lg:h-auto lg:px-5">
        <a href="#/" className="lg:hidden" aria-label="PlanningNotice home">
          <img src="/brand/mark.png" alt="" className="h-8 w-auto" />
        </a>
        <div className="text-[1.3rem] font-extrabold tracking-tight lg:text-[1.6rem]">
          <span className="text-forest">Planning</span>
          <span className="text-slate">Notice</span>
        </div>
        <span className="hidden text-muted 2xl:inline">rings you when something is planned near your home</span>
        <div className="ml-auto flex items-center gap-2">
          <span className="hidden items-center gap-2 rounded-full border border-hair bg-paper px-3 py-1 text-sm xl:inline-flex">
            <span className="size-2 rounded-full bg-forest" />
            <b>{RESIDENT.label}</b>
            <span className="text-muted">{RESIDENT.area}</span>
          </span>
          {data && (
            <span className="hidden rounded-full border border-hair bg-paper px-3 py-1 text-sm text-slate md:inline">
              Register read <b className="text-ink">{new Date(data.meta.fetched).toLocaleDateString('en-IE', { day: 'numeric', month: 'short' })}</b> ·{' '}
              {data.meta.count.toLocaleString('en-IE')} applications
            </span>
          )}
          <span className="rounded-full bg-amber-soft px-3 py-1 text-sm font-semibold text-amber-ink">In build</span>
        </div>
      </header>

      <main className="min-h-0 flex-1 overflow-y-auto lg:overflow-hidden">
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
        ) : (
          <SignUpView />
        )}
      </main>
    </div>
  )
}
