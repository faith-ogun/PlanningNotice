import { useMemo, useState } from 'react'
import { ArrowLeft, CalendarClock, ExternalLink, Loader2, MapPin, Ruler } from 'lucide-react'
import {
  BIG,
  CATEGORY,
  councilShort,
  daysBetween,
  distanceKm,
  formatDate,
  formatKm,
  formatShort,
  statusPlain,
  submissionDeadline,
  type Application,
} from '../data/applications'
import { shortTitle } from '../data/live'
import { useDetails } from '../lib/useDetails'
import { CategoryChip, CategoryDot } from './CategoryChip'
import { StatusBadge } from './StatusBadge'

type Props = {
  apps: Application[]
  selected: Application | null
  onSelect: (id: number | null) => void
  home: [number, number]
  everythingKm: number
  bigKm: number
  today: Date
}

export function SidePanel(props: Props) {
  return (
    <aside className="pointer-events-auto flex max-h-full w-[370px] flex-col overflow-hidden rounded-2xl border border-hair bg-panel/95 shadow-[var(--shadow-panel)] backdrop-blur">
      {props.selected ? <Detail {...props} app={props.selected} /> : <Nearby {...props} />}
    </aside>
  )
}

function Nearby({ apps, onSelect, home, everythingKm, bigKm }: Props) {
  const near = useMemo(
    () =>
      apps
        .map((a) => ({ a, km: distanceKm(home, [a.lon, a.lat]) }))
        .filter(({ a, km }) => km <= everythingKm || (km <= bigKm && BIG.includes(a.cat)))
        .sort((x, y) => y.a.receivedKey - x.a.receivedKey),
    [apps, home, everythingKm, bigKm],
  )
  const all5 = useMemo(() => apps.filter((a) => distanceKm(home, [a.lon, a.lat]) <= bigKm).length, [apps, home, bigKm])
  const { details, loading } = useDetails(near.slice(0, 40).map((n) => n.a.id))

  return (
    <>
      <div className="border-b border-hair px-4 pb-3 pt-4">
        <div className="kicker">Near this home, past year</div>
        <p className="mt-1 text-lg font-bold leading-snug">
          {near.length} {near.length === 1 ? 'application' : 'applications'} she would hear about
        </p>
        <p className="text-sm text-muted">
          Everything within {formatKm(everythingKm)}, and anything big within {bigKm} km. {all5} applications of every kind lie within {bigKm} km.
        </p>
      </div>
      <ul className="scroll-thin min-h-0 flex-1 divide-y divide-hair overflow-y-auto">
        {near.map(({ a, km }) => {
          const d = details.get(a.id)
          return (
            <li key={a.id}>
              <button onClick={() => onSelect(a.id)} className="flex w-full gap-3 px-4 py-3 text-left hover:bg-paper">
                <span className="mt-1.5">
                  <CategoryDot cat={a.cat} size={12} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-baseline justify-between gap-2">
                    <b className="text-[0.95rem]">{CATEGORY[a.cat].label}</b>
                    <span className="shrink-0 font-mono text-sm text-muted tabular">{formatKm(km)}</span>
                  </span>
                  <span className="mt-0.5 block text-sm leading-snug text-slate">
                    {d ? shortTitle(d.description, 90) : loading ? 'Reading the register…' : `${councilShort(a.authority)} ${a.ref}`}
                  </span>
                  <span className="mt-0.5 block text-sm text-muted">
                    {formatShort(a.received)} · {councilShort(a.authority)} {a.ref}
                  </span>
                </span>
              </button>
            </li>
          )
        })}
      </ul>
    </>
  )
}

function Detail({ app, onSelect, home, today }: Props & { app: Application }) {
  const { details, loading, error } = useDetails([app.id])
  const d = details.get(app.id)
  const [more, setMore] = useState(false)
  const km = distanceKm(home, [app.lon, app.lat])
  const status = statusPlain(d?.status || app.status)
  const deadline = submissionDeadline(app.received)
  const left = daysBetween(today, deadline)

  return (
    <>
      <div className="border-b border-hair px-4 pb-3 pt-3">
        <button onClick={() => onSelect(null)} className="mb-2 inline-flex items-center gap-1 text-sm font-semibold text-forest hover:underline">
          <ArrowLeft className="size-4" /> Back to the list
        </button>
        <div className="flex flex-wrap items-center gap-2">
          <CategoryChip cat={app.cat} />
          <StatusBadge raw={d?.status || app.status} />
        </div>
        <h2 className="mt-2 text-lg font-extrabold leading-snug">
          {d ? shortTitle(d.description, 95) : `${CATEGORY[app.cat].label}, ${councilShort(app.authority)}`}
        </h2>
        <p className="mt-1 text-sm text-muted">
          {app.authority} · {app.ref}
        </p>
      </div>

      <div className="scroll-thin min-h-0 flex-1 space-y-3 overflow-y-auto px-4 py-3">
        <dl className="grid grid-cols-2 gap-2">
          <Fact icon={MapPin} label="From her home" value={formatKm(km)} />
          <Fact icon={CalendarClock} label="Received" value={formatDate(app.received)} />
          {d?.type ? <Fact icon={Ruler} label="Application" value={d.type.charAt(0) + d.type.slice(1).toLowerCase()} /> : null}
          {d?.decisionDue ? <Fact icon={CalendarClock} label="Decision due" value={formatDate(d.decisionDue)} /> : null}
        </dl>

        <div className={`rounded-xl px-3 py-2.5 ${status.tone === 'check' ? 'bg-amber-soft text-amber-ink' : left >= 0 ? 'bg-forest-soft text-forest-deep' : 'bg-paper text-slate'}`}>
          <div className="text-sm font-semibold uppercase tracking-wide">Submissions</div>
          {status.tone === 'check' ? (
            <p className="leading-snug">The council is still checking the application is complete. PlanningNotice rings when the record shows a closing date.</p>
          ) : left >= 0 ? (
            <p className="leading-snug">
              Open until about <b>{formatDate(deadline)}</b>, {left} {left === 1 ? 'day' : 'days'} left. Estimated from the five-week rule; the council's own date wins.
            </p>
          ) : (
            <p className="leading-snug">The five-week window for submissions closed around {formatDate(deadline)}.</p>
          )}
        </div>

        <div>
          <div className="kicker mb-1">What the council record says</div>
          {loading && !d ? (
            <p className="flex items-center gap-2 text-muted">
              <Loader2 className="size-4 animate-spin" /> Reading the national register…
            </p>
          ) : error ? (
            <p className="text-alert">{error}</p>
          ) : d ? (
            <>
              <p className={`whitespace-pre-line leading-relaxed text-ink ${more ? '' : 'line-clamp-6'}`}>{d.description}</p>
              {d.description.length > 320 && (
                <button onClick={() => setMore((m) => !m)} className="mt-1 text-sm font-semibold text-forest hover:underline">
                  {more ? 'Show less' : 'Read all of it'}
                </button>
              )}
              {d.address && <p className="mt-2 text-sm text-muted">Site: {d.address}</p>}
            </>
          ) : null}
        </div>
      </div>

      <div className="flex items-center justify-between gap-2 border-t border-hair px-4 py-3">
        <span className="text-sm text-muted">Live from the national register</span>
        {d?.link && (
          <a href={d.link} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 text-sm font-semibold text-forest hover:underline">
            Council's page <ExternalLink className="size-3.5" />
          </a>
        )}
      </div>
    </>
  )
}

function Fact({ icon: Icon, label, value }: { icon: typeof MapPin; label: string; value: string }) {
  return (
    <div className="rounded-xl border border-hair px-3 py-2">
      <dt className="flex items-center gap-1.5 text-sm text-muted">
        <Icon className="size-3.5" aria-hidden /> {label}
      </dt>
      <dd className="font-semibold">{value}</dd>
    </div>
  )
}
