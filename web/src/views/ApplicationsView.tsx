import { useMemo, useState } from 'react'
import { ChevronLeft, ChevronRight, Search } from 'lucide-react'
import { CATEGORY, CATEGORY_ORDER, councilShort, distanceKm, formatDate, formatKm, type Category, type Dataset } from '../data/applications'
import { RESIDENT } from '../data/demo'
import { shortTitle } from '../data/live'
import { useDetails } from '../lib/useDetails'
import { CategoryChip } from '../components/CategoryChip'
import { StatusBadge } from '../components/StatusBadge'

const PAGE = 20

export function ApplicationsView({ data, onOpen }: { data: Dataset; onOpen: (id: number) => void }) {
  const [cat, setCat] = useState<Category | 'big' | 'all'>('big')
  const [council, setCouncil] = useState('all')
  const [q, setQ] = useState('')
  const [page, setPage] = useState(0)

  const councils = useMemo(() => [...new Set(data.apps.map((a) => a.authority))].sort(), [data.apps])
  const rows = useMemo(() => {
    const needle = q.trim().toLowerCase()
    return data.apps.filter(
      (a) =>
        (cat === 'all' || (cat === 'big' ? a.cat !== 'other' : a.cat === cat)) &&
        (council === 'all' || a.authority === council) &&
        (!needle || a.ref.toLowerCase().includes(needle)),
    )
  }, [data.apps, cat, council, q])
  const pages = Math.max(1, Math.ceil(rows.length / PAGE))
  const shown = rows.slice(page * PAGE, page * PAGE + PAGE)
  const { details, loading } = useDetails(shown)

  const reset = () => setPage(0)

  return (
    <div className="scroll-thin h-full overflow-y-auto">
      <div className="mx-auto max-w-[1280px] px-4 py-6 sm:px-8 sm:py-7">
        <div className="kicker">The national register, past year</div>
        <h1 className="mt-1 text-[2.1rem] font-black leading-tight tracking-tight">Every application PlanningNotice reads</h1>
        <p className="mt-1 max-w-5xl text-lg text-slate">
          {data.meta.count.toLocaleString('en-IE')} applications received since {formatDate(new Date(data.meta.since))}, from every council that publishes to the
          register. Types are found by reading each description. Open one to see it on the map.
        </p>

        <div className="mt-5 flex flex-wrap items-center gap-2">
          {(['big', 'all', ...CATEGORY_ORDER] as const).map((c) => (
            <button
              key={c}
              onClick={() => {
                setCat(c)
                reset()
              }}
              aria-pressed={cat === c}
              className={`rounded-full border px-3 py-1 text-sm font-semibold ${
                cat === c ? 'border-forest bg-forest text-white' : 'border-hair-strong bg-panel text-slate hover:bg-paper'
              }`}
            >
              {c === 'big' ? 'The big ones' : c === 'all' ? 'Everything' : CATEGORY[c].short}
            </button>
          ))}
          <select
            value={council}
            onChange={(e) => {
              setCouncil(e.target.value)
              reset()
            }}
            className="ml-auto rounded-xl border border-hair-strong bg-panel px-3 py-1.5 text-sm font-semibold text-slate"
            aria-label="Council"
          >
            <option value="all">All councils</option>
            {councils.map((c) => (
              <option key={c} value={c}>
                {councilShort(c)}
              </option>
            ))}
          </select>
          <label className="flex items-center gap-2 rounded-xl border border-hair-strong bg-panel px-3 py-1.5">
            <Search className="size-4 text-muted" />
            <input
              value={q}
              onChange={(e) => {
                setQ(e.target.value)
                reset()
              }}
              placeholder="Reference, e.g. 2660613"
              className="w-48 bg-transparent text-sm outline-none placeholder:text-muted"
            />
          </label>
        </div>

        <div className="scroll-thin mt-4 overflow-x-auto rounded-2xl border border-hair bg-panel shadow-[var(--shadow-panel)]">
          <table className="w-full min-w-[760px] text-left">
            <thead className="border-b border-hair bg-paper/70">
              <tr className="text-sm text-muted">
                <th className="px-4 py-2.5 font-semibold">Received</th>
                <th className="px-4 py-2.5 font-semibold">Type</th>
                <th className="px-4 py-2.5 font-semibold">What is planned</th>
                <th className="px-4 py-2.5 font-semibold">Status</th>
                <th className="px-4 py-2.5 text-right font-semibold">From the sample home</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-hair">
              {shown.map((a) => {
                const d = details.get(a.id)
                return (
                  <tr key={a.id} onClick={() => onOpen(a.id)} className="cursor-pointer align-top hover:bg-paper">
                    <td className="whitespace-nowrap px-4 py-3 text-sm tabular text-slate">{formatDate(a.received)}</td>
                    <td className="px-4 py-3">
                      <CategoryChip cat={a.cat} compact />
                    </td>
                    <td className="px-4 py-3">
                      <div className="leading-snug">{d ? shortTitle(d.description, 140) : loading ? 'Reading the register…' : ''}</div>
                      <div className="mt-0.5 text-sm text-muted">
                        {a.authority} · {a.ref}
                        {a.units >= 5 ? ` · ${a.units} homes` : ''}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge raw={d?.status || a.status} />
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-right font-mono text-sm tabular text-slate">
                      {formatKm(distanceKm(RESIDENT.home, [a.lon, a.lat]))}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
          <div className="flex items-center justify-between border-t border-hair px-4 py-2.5 text-sm text-muted">
            <span>
              {rows.length.toLocaleString('en-IE')} applications · page {page + 1} of {pages.toLocaleString('en-IE')}
            </span>
            <span className="flex gap-1">
              <button disabled={page === 0} onClick={() => setPage((p) => p - 1)} className="rounded-lg border border-hair-strong p-1.5 disabled:opacity-40" aria-label="Previous page">
                <ChevronLeft className="size-4" />
              </button>
              <button disabled={page >= pages - 1} onClick={() => setPage((p) => p + 1)} className="rounded-lg border border-hair-strong p-1.5 disabled:opacity-40" aria-label="Next page">
                <ChevronRight className="size-4" />
              </button>
            </span>
          </div>
        </div>
      </div>
    </div>
  )
}
