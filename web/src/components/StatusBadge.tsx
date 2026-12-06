import { CheckCircle2, CircleDashed, CircleDot, HelpCircle, XCircle } from 'lucide-react'
import { statusPlain } from '../data/applications'

const TONE = {
  open: { cls: 'bg-forest-soft text-forest-deep', icon: CircleDot },
  check: { cls: 'bg-amber-soft text-amber-ink', icon: CircleDashed },
  info: { cls: 'bg-amber-soft text-amber-ink', icon: HelpCircle },
  decided: { cls: 'bg-hair text-slate', icon: CheckCircle2 },
  closed: { cls: 'bg-hair text-slate', icon: XCircle },
} as const

export function StatusBadge({ raw }: { raw: string }) {
  const s = statusPlain(raw)
  const t = TONE[s.tone]
  const Icon = t.icon
  return (
    <span className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-0.5 text-sm font-semibold ${t.cls}`} title={`Council status: ${raw}`}>
      <Icon className="size-3.5" aria-hidden />
      {s.label}
    </span>
  )
}
