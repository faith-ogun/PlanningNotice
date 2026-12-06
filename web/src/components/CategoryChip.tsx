import { CATEGORY, type Category } from '../data/applications'

export function CategoryDot({ cat, size = 10 }: { cat: Category; size?: number }) {
  return (
    <span
      aria-hidden
      className="inline-block shrink-0 rounded-full ring-2 ring-white"
      style={{ width: size, height: size, background: CATEGORY[cat].color }}
    />
  )
}

/** Category label with its icon and colour; the text stays in ink, the colour sits on the icon tile. */
export function CategoryChip({ cat, compact = false }: { cat: Category; compact?: boolean }) {
  const meta = CATEGORY[cat]
  const Icon = meta.icon
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-hair bg-panel py-0.5 pl-0.5 pr-2.5 text-sm font-semibold text-ink">
      <span className="grid size-6 place-items-center rounded-full text-white" style={{ background: meta.color }}>
        <Icon className="size-3.5" strokeWidth={2.4} aria-hidden />
      </span>
      {compact ? meta.short : meta.label}
    </span>
  )
}
