import { BellRing, Check, FileText, Gavel, Inbox, MessageSquareText, PhoneOutgoing } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { formatShort, statusPlain, submissionDeadline, type Application, type Meta } from '../data/applications'
import { useDetails } from '../lib/useDetails'

type Step = { icon: LucideIcon; label: string; when: string; state: 'done' | 'now' | 'next' }

export function Timeline({
  app,
  meta,
  called,
  texted,
  calledNow,
}: {
  app: Application
  meta: Meta
  called: boolean
  texted: boolean
  calledNow: boolean
}) {
  const { details } = useDetails([app])
  const d = details.get(app.id)
  const checking = statusPlain(d?.status || app.status).tone === 'check'

  const steps: Step[] = [
    { icon: Inbox, label: 'Lodged', when: formatShort(app.received), state: 'done' },
    { icon: FileText, label: 'On the register', when: `read ${formatShort(new Date(meta.fetched))}`, state: 'done' },
    { icon: PhoneOutgoing, label: 'PlanningNotice rings', when: called ? 'today, 18:10' : 'her evening hours', state: called ? 'done' : calledNow ? 'now' : 'next' },
    { icon: MessageSquareText, label: 'Draft texted', when: texted ? 'during the call' : 'after the call', state: texted ? 'done' : 'next' },
    {
      icon: BellRing,
      label: 'Submissions close',
      when: checking ? 'not on the record yet' : `about ${formatShort(submissionDeadline(app.received))}`,
      state: 'next',
    },
    { icon: Gavel, label: 'Council decides', when: d?.decisionDue ? `due ${formatShort(d.decisionDue)}` : 'date not set', state: 'next' },
  ]

  return (
    <section aria-label="Timeline" className="scroll-thin overflow-x-auto border-t border-hair bg-panel px-5 py-3">
      <div className="mb-2 flex flex-wrap items-baseline gap-x-3">
        <span className="kicker">Timeline · {app.ref}</span>
        <span className="text-sm text-muted">It rings again the day a closing date appears, and a week before it.</span>
      </div>
      <ol className="grid min-w-[640px] grid-cols-6">
        {steps.map((s, i) => {
          const Icon = s.icon
          return (
            <li key={i} className="min-w-0 pr-3">
              <div className="flex items-center">
                <span
                  className={`grid size-8 shrink-0 place-items-center rounded-full ${
                    s.state === 'done' ? 'bg-forest text-white' : s.state === 'now' ? 'pn-pulse bg-amber text-ink' : 'bg-paper text-muted ring-1 ring-hair'
                  }`}
                >
                  {s.state === 'done' ? <Check className="size-4" strokeWidth={3} /> : <Icon className="size-4" />}
                </span>
                {i < steps.length - 1 && <span className={`ml-2 h-0.5 flex-1 rounded ${s.state === 'done' ? 'bg-forest' : 'bg-hair'}`} aria-hidden />}
              </div>
              <div className="mt-1.5 text-sm font-semibold leading-tight text-ink">{s.label}</div>
              <div className="text-sm leading-tight text-muted">{s.when}</div>
            </li>
          )
        })}
      </ol>
    </section>
  )
}
