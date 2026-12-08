import { useEffect, useMemo, useState } from 'react'
import { Home, Map as MapIcon } from 'lucide-react'
import { CATEGORY, CATEGORY_ORDER, type Category, type Dataset } from '../data/applications'
import { CALL, DEMO_AUTHORITY, DEMO_REF, RESIDENT } from '../data/demo'
import { useCallReplay } from '../lib/useCallReplay'
import { CallPanel } from '../components/CallPanel'
import { MapView, type Camera } from '../components/MapView'
import { SidePanel } from '../components/SidePanel'
import { Timeline } from '../components/Timeline'

const RINGS = [
  { km: RESIDENT.everythingWithinKm, label: '500 m · everything' },
  { km: RESIDENT.bigWithinKm, label: '5 km · anything big' },
]

export function LiveView({ data, initialSelected }: { data: Dataset; initialSelected: number | null }) {
  const [enabled, setEnabled] = useState<Set<Category>>(() => new Set(CATEGORY_ORDER))
  const [selectedId, setSelectedId] = useState<number | null>(initialSelected)
  const [camera, setCamera] = useState<Camera>(() => ({ kind: initialSelected ? 'app' : 'ireland', key: 0 }))
  const [scope, setScope] = useState<'ireland' | 'home'>(initialSelected ? 'home' : 'ireland')
  const call = useCallReplay(CALL)
  const demoId = useMemo(() => data.apps.find((a) => a.authority === DEMO_AUTHORITY && a.ref === DEMO_REF)!.id, [data.apps])
  const [legendOpen, setLegendOpen] = useState(true)
  // The key folds away near the home, where the map needs the room.
  useEffect(() => setLegendOpen(scope === 'ireland' && window.innerWidth >= 1024), [scope])
  const today = useMemo(() => new Date(data.meta.fetched), [data.meta.fetched])

  const move = (kind: Camera['kind']) => setCamera((c) => ({ kind, key: c.key + 1 }))
  // Below 1024 px the side panel is hidden and the call sits under the map, so the camera needs no room beside it.
  const phone = useMemo(() => window.innerWidth < 1024, [])

  // The map follows the call.
  useEffect(() => {
    if (call.focus === 'route') {
      setSelectedId(demoId)
      setScope('home')
      move('route')
    } else if (call.focus === 'app') {
      setSelectedId(demoId)
      setScope('home')
      move('app')
    }
  }, [call.focus, demoId])

  const selected = selectedId != null ? (data.byId.get(selectedId) ?? null) : null
  const timelineApp = selected ?? data.byId.get(demoId)!

  const toggle = (c: Category) =>
    setEnabled((prev) => {
      const next = new Set(prev)
      if (next.has(c) && next.size > 1) next.delete(c)
      else next.add(c)
      return next
    })

  return (
    <div className="flex flex-col lg:grid lg:h-full lg:min-h-0 lg:grid-cols-[minmax(0,1fr)_420px]">
      <div className="flex min-h-0 flex-col">
        {/* Toolbar: one row of filters above the map */}
        <div className="flex flex-wrap items-center gap-2 border-b border-hair bg-panel px-4 py-2.5">
          <div className="inline-flex rounded-xl border border-hair-strong p-0.5" role="tablist" aria-label="Map extent">
            {(
              [
                ['ireland', 'Ireland', MapIcon],
                ['home', 'Her home', Home],
              ] as const
            ).map(([k, label, Icon]) => (
              <button
                key={k}
                role="tab"
                aria-selected={scope === k}
                onClick={() => {
                  setScope(k)
                  move(k)
                }}
                className={`inline-flex items-center gap-1.5 rounded-[10px] px-3 py-1.5 text-sm font-semibold ${
                  scope === k ? 'bg-forest text-white' : 'text-slate hover:bg-paper'
                }`}
              >
                <Icon className="size-4" /> {label}
              </button>
            ))}
          </div>
          <span className="mx-1 h-6 w-px bg-hair" aria-hidden />
          {CATEGORY_ORDER.map((c) => {
            const meta = CATEGORY[c]
            const Icon = meta.icon
            const on = enabled.has(c)
            return (
              <button
                key={c}
                onClick={() => toggle(c)}
                aria-pressed={on}
                className={`inline-flex items-center gap-1.5 rounded-full border py-0.5 pl-0.5 pr-2.5 text-sm font-semibold transition ${
                  on ? 'border-hair-strong bg-panel text-ink' : 'border-dashed border-hair-strong bg-paper text-muted'
                }`}
              >
                <span className="grid size-6 place-items-center rounded-full text-white" style={{ background: on ? meta.color : '#c9d4c5' }}>
                  <Icon className="size-3.5" strokeWidth={2.4} aria-hidden />
                </span>
                {meta.short}
              </button>
            )
          })}
        </div>

        {/* Map with floating panels */}
        <div className="relative h-[52vh] min-h-[320px] lg:h-auto lg:min-h-0 lg:flex-1">
          <MapView
            apps={data.apps}
            byId={data.byId}
            enabled={enabled}
            selectedId={selectedId}
            onSelect={(id) => {
              setSelectedId(id)
              if (id != null) setScope('home')
            }}
            home={RESIDENT.home}
            rings={RINGS}
            showRoute={selectedId === demoId && call.started}
            camera={camera}
            {...(phone && { fitPadding: { top: 20, bottom: 20, left: 20, right: 20 }, routePadding: { top: 60, bottom: 60, left: 40, right: 40 } })}
          />
          {scope === 'ireland' && !selected ? (
            <button
              onClick={() => {
                setScope('home')
                move('home')
              }}
              className="pn-rise absolute left-3 top-3 flex items-center gap-3 rounded-2xl border border-hair bg-panel/95 px-4 py-3 text-left shadow-[var(--shadow-panel)] backdrop-blur hover:bg-panel"
            >
              <span className="grid size-10 place-items-center rounded-xl bg-forest text-white">
                <Home className="size-5" />
              </span>
              <span>
                <span className="kicker block">Sample resident</span>
                <b className="block leading-tight">Zoom to her home in Roscommon</b>
              </span>
            </button>
          ) : (
          <div className="pointer-events-none absolute inset-y-3 left-3 hidden lg:flex">
            <SidePanel
              apps={data.apps.filter((a) => enabled.has(a.cat))}
              selected={selected}
              onSelect={setSelectedId}
              home={RESIDENT.home}
              everythingKm={RESIDENT.everythingWithinKm}
              bigKm={RESIDENT.bigWithinKm}
              today={today}
            />
          </div>
          )}
          <Legend meta={data.meta} open={legendOpen} onToggle={() => setLegendOpen((o) => !o)} />
        </div>

        <Timeline
          app={timelineApp}
          meta={data.meta}
          called={timelineApp.id === demoId && (call.status === 'connected' || call.status === 'ended')}
          calledNow={timelineApp.id === demoId && call.status === 'ringing'}
          texted={timelineApp.id === demoId && call.smsSent}
        />
      </div>

      <div className="h-[78vh] min-h-[520px] lg:h-auto lg:min-h-0">
        <CallPanel call={call} />
      </div>
    </div>
  )
}

function Legend({ meta, open, onToggle }: { meta: Dataset['meta']; open: boolean; onToggle: () => void }) {
  const dublin = meta.newestByAuthority['Dublin City Council']
  const fmt = (iso: string) => new Date(iso).toLocaleDateString('en-IE', { day: 'numeric', month: 'short', year: 'numeric' })
  if (!open)
    return (
      <button
        onClick={onToggle}
        className="pointer-events-auto absolute bottom-9 right-3 inline-flex items-center gap-2 rounded-full border border-hair bg-panel/95 px-3 py-1.5 text-sm font-semibold text-slate shadow-[var(--shadow-panel)] hover:bg-panel"
      >
        <span className="h-2.5 w-8 rounded-full" style={{ background: 'linear-gradient(90deg,#e4f1e0,#7db26f,#0b4a25)' }} />
        Map key
      </button>
    )
  return (
    <div className="pointer-events-auto absolute bottom-9 right-3 w-[290px] rounded-2xl border border-hair bg-panel/95 px-3.5 py-3 shadow-[var(--shadow-panel)] backdrop-blur">
      <div className="mb-1.5 flex items-center justify-between">
        <span className="kicker">Past year, all of Ireland</span>
        <button onClick={onToggle} className="text-sm font-semibold text-forest hover:underline">
          Hide
        </button>
      </div>
      <div className="h-2.5 rounded-full" style={{ background: 'linear-gradient(90deg,#e4f1e0,#a9d29b,#7db26f,#3f8f4f,#106833,#0b4a25)' }} />
      <div className="mt-1 flex justify-between text-sm text-muted">
        <span>fewer applications</span>
        <span>more</span>
      </div>
      <ul className="mt-2 space-y-1">
        {CATEGORY_ORDER.map((c) => (
          <li key={c} className="flex items-center gap-2 text-sm">
            <span className="size-2.5 rounded-full ring-2 ring-white" style={{ background: CATEGORY[c].color }} />
            <span className="flex-1 text-ink">{CATEGORY[c].label}</span>
            <span className="font-mono tabular text-slate">{meta.byCategory[c].toLocaleString('en-IE')}</span>
          </li>
        ))}
      </ul>
      <p className="mt-2 text-sm leading-snug text-muted">
        National Planning Applications, data.gov.ie, CC BY 4.0. {meta.count.toLocaleString('en-IE')} received from {fmt(meta.since)}, read {fmt(meta.fetched)}.
        {dublin ? ` Dublin City's newest is ${String(dublin).slice(6, 8)}/${String(dublin).slice(4, 6)}/${String(dublin).slice(0, 4)}.` : ''}
      </p>
    </div>
  )
}
