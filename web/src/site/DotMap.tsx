import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowRight, Hand, MapPin } from 'lucide-react'
import { BIG, CATEGORY, CATEGORY_ORDER, IRELAND_BOUNDS, councilShort, type Category, type Dataset } from '../data/applications'
import { RESIDENT } from '../data/demo'
import { CountUp, Reveal, useInView, useReducedMotion } from '../lib/motion'

/* A flat projection in kilometres, good enough at Ireland's size. */
const [[WEST, SOUTH], [EAST, NORTH]] = IRELAND_BOUNDS
const KM_LAT = 111.32
const KM_LON = KM_LAT * Math.cos((53.4 * Math.PI) / 180)
const WIDTH_KM = (EAST - WEST) * KM_LON
const HEIGHT_KM = (NORTH - SOUTH) * KM_LAT
const CELL_KM = 2

const toKm = (lon: number, lat: number): [number, number] => [(lon - WEST) * KM_LON, (NORTH - lat) * KM_LAT]

/** Where the circle wanders while nobody is moving it. */
const TOUR: [number, number][] = [
  RESIDENT.home,
  [-6.26, 53.35], // Dublin
  [-8.47, 51.9], // Cork
  [-9.05, 53.27], // Galway
  [-6.68, 53.65], // Navan
  [-8.63, 52.66], // Limerick
  [-7.73, 54.95], // Letterkenny
  [-7.11, 52.26], // Waterford
  [-8.47, 54.27], // Sligo
]
const HOLD_MS = 3200
const MOVE_MS = 1500
const IDLE_MS = 4000

type Readout = { council: string | null; near: number; big: Partial<Record<Category, number>> }

export function DotMap({ data }: { data: Dataset | null }) {
  const reduced = useReducedMotion()
  const [enabled, setEnabled] = useState<Set<Category>>(() => new Set(CATEGORY_ORDER))
  const [readout, setReadout] = useState<Readout>({ council: null, near: 0, big: {} })
  const [touched, setTouched] = useState(false)
  const [wrapRef, inView] = useInView<HTMLDivElement>({ margin: '0px' })
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [size, setSize] = useState({ w: 0, h: 0 })

  // Points in kilometres, and a grid of 2 km cells to find neighbours fast.
  const index = useMemo(() => {
    if (!data) return null
    const n = data.apps.length
    const x = new Float32Array(n)
    const y = new Float32Array(n)
    const grid = new Map<number, number[]>()
    data.apps.forEach((a, i) => {
      const [px, py] = toKm(a.lon, a.lat)
      x[i] = px
      y[i] = py
      const key = Math.floor(px / CELL_KM) * 10000 + Math.floor(py / CELL_KM)
      const cell = grid.get(key)
      if (cell) cell.push(i)
      else grid.set(key, [i])
    })
    // The newest week on the register: these pulse.
    const newest = data.apps[0]?.received.getTime() ?? 0
    const recent = data.apps.flatMap((a, i) => (newest - a.received.getTime() <= 6 * 86_400_000 ? [i] : []))
    return { x, y, grid, recent }
  }, [data])

  const near = (cx: number, cy: number, r: number, fn: (i: number, d2: number) => void) => {
    if (!index) return
    const r2 = r * r
    for (let gx = Math.floor((cx - r) / CELL_KM); gx <= Math.floor((cx + r) / CELL_KM); gx++)
      for (let gy = Math.floor((cy - r) / CELL_KM); gy <= Math.floor((cy + r) / CELL_KM); gy++) {
        const cell = index.grid.get(gx * 10000 + gy)
        if (!cell) continue
        for (const i of cell) {
          const dx = index.x[i] - cx
          const dy = index.y[i] - cy
          const d2 = dx * dx + dy * dy
          if (d2 <= r2) fn(i, d2)
        }
      }
  }

  // Size the canvas to its box.
  useEffect(() => {
    const el = wrapRef.current
    if (!el) return
    const ro = new ResizeObserver(([entry]) => {
      const w = entry.contentRect.width
      setSize({ w, h: Math.min(w * (HEIGHT_KM / WIDTH_KM), 640) })
    })
    ro.observe(el)
    return () => ro.disconnect()
  }, [wrapRef])

  // Animation state lives in refs, so moving the circle does not re-render the page.
  const loupe = useRef({ x: toKm(...RESIDENT.home)[0], y: toKm(...RESIDENT.home)[1], tx: 0, ty: 0, lastUser: -Infinity, tourAt: 0, tourStart: 0, fromX: 0, fromY: 0 })
  const enabledRef = useRef(enabled)
  enabledRef.current = enabled

  // The register as dots, drawn once per size and filter.
  const base = useMemo(() => {
    if (!data || !index || !size.w) return null
    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    const c = document.createElement('canvas')
    c.width = Math.round(size.w * dpr)
    c.height = Math.round(size.h * dpr)
    const ctx = c.getContext('2d')!
    ctx.scale(dpr, dpr)
    const s = Math.min(size.w / WIDTH_KM, size.h / HEIGHT_KM)
    const ox = (size.w - WIDTH_KM * s) / 2
    if (enabled.has('other')) {
      ctx.fillStyle = 'rgba(214, 232, 220, 0.30)'
      data.apps.forEach((a, i) => {
        if (a.cat === 'other') ctx.fillRect(ox + index.x[i] * s - 0.6, index.y[i] * s - 0.6, 1.2, 1.2)
      })
    }
    for (const cat of BIG) {
      if (!enabled.has(cat)) continue
      ctx.fillStyle = CATEGORY[cat].color
      data.apps.forEach((a, i) => {
        if (a.cat !== cat) return
        ctx.beginPath()
        ctx.arc(ox + index.x[i] * s, index.y[i] * s, 1.9, 0, Math.PI * 2)
        ctx.fill()
      })
    }
    return { canvas: c, s, ox }
  }, [data, index, size, enabled])

  // Count what sits under the circle: everything within 500 m, anything big within 5 km.
  const measure = () => {
    if (!data || !index) return
    const { x, y } = loupe.current
    const en = enabledRef.current
    let nearN = 0
    let best = Infinity
    let council: string | null = null
    const big: Partial<Record<Category, number>> = {}
    near(x, y, 5, (i, d2) => {
      const a = data.apps[i]
      if (d2 < best) {
        best = d2
        council = a.authority
      }
      if (!en.has(a.cat)) return
      if (d2 <= 0.25) nearN++
      if (a.cat !== 'other') big[a.cat] = (big[a.cat] ?? 0) + 1
    })
    if (!council) near(x, y, 25, (i, d2) => d2 < best && ((best = d2), (council = data.apps[i].authority)))
    setReadout({ council, near: nearN, big })
  }

  // The frame loop: dots, pulses on the newest week, and the circle.
  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas || !base || !index || !data || !inView) return
    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    canvas.width = Math.round(size.w * dpr)
    canvas.height = Math.round(size.h * dpr)
    const ctx = canvas.getContext('2d')!
    const R = size.w < 420 ? 74 : 104 // circle radius, px
    const zoom = R / 6.4 // px per km inside the circle
    const pulses: { i: number; t0: number }[] = []
    let lastPulse = 0
    let lastMeasure = 0
    let raf = 0
    const L = loupe.current
    if (!L.tourStart) {
      L.tourStart = performance.now()
      L.fromX = L.x
      L.fromY = L.y
    }

    const frame = (t: number) => {
      // Move the circle: towards the pointer, or along the tour.
      const idle = t - L.lastUser > IDLE_MS
      if (idle && !reduced) {
        const leg = t - L.tourStart
        if (leg > HOLD_MS + MOVE_MS) {
          L.tourAt = (L.tourAt + 1) % TOUR.length
          L.tourStart = t
          L.fromX = L.x
          L.fromY = L.y
        }
        const [gx, gy] = toKm(...TOUR[(L.tourAt + 1) % TOUR.length])
        const p = Math.max(0, Math.min(1, (t - L.tourStart - HOLD_MS) / MOVE_MS))
        const e = p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2
        L.x = L.fromX + (gx - L.fromX) * e
        L.y = L.fromY + (gy - L.fromY) * e
      } else if (!idle) {
        L.x += (L.tx - L.x) * 0.22
        L.y += (L.ty - L.y) * 0.22
        L.tourStart = t - HOLD_MS - MOVE_MS - 1 // pick up the tour from here when idle again
        L.fromX = L.x
        L.fromY = L.y
      }

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.clearRect(0, 0, size.w, size.h)
      ctx.drawImage(base.canvas, 0, 0, size.w, size.h)

      // Pulses: the newest week of applications, a few at a time.
      if (!reduced && index.recent.length) {
        if (t - lastPulse > 160) {
          pulses.push({ i: index.recent[Math.floor(Math.random() * index.recent.length)], t0: t })
          lastPulse = t
        }
        while (pulses.length && t - pulses[0].t0 > 1800) pulses.shift()
        for (const p of pulses) {
          const k = (t - p.t0) / 1800
          const a = data.apps[p.i]
          if (!enabledRef.current.has(a.cat)) continue
          ctx.strokeStyle = `rgba(242, 167, 34, ${0.75 * (1 - k)})`
          ctx.lineWidth = 1.5
          ctx.beginPath()
          ctx.arc(base.ox + index.x[p.i] * base.s, index.y[p.i] * base.s, 2 + k * 13, 0, Math.PI * 2)
          ctx.stroke()
        }
      }

      // The circle: a magnified view, with the 500 m and 5 km rings.
      const cx = base.ox + L.x * base.s
      const cy = L.y * base.s
      ctx.save()
      ctx.beginPath()
      ctx.arc(cx, cy, R, 0, Math.PI * 2)
      ctx.fillStyle = 'rgba(9, 22, 28, 0.94)'
      ctx.fill()
      ctx.clip()
      near(L.x, L.y, 6.6, (i) => {
        const a = data.apps[i]
        if (!enabledRef.current.has(a.cat)) return
        const px = cx + (index.x[i] - L.x) * zoom
        const py = cy + (index.y[i] - L.y) * zoom
        ctx.beginPath()
        if (a.cat === 'other') {
          ctx.fillStyle = 'rgba(214, 232, 220, 0.55)'
          ctx.arc(px, py, 2.2, 0, Math.PI * 2)
        } else {
          ctx.fillStyle = CATEGORY[a.cat].color
          ctx.arc(px, py, 4.6, 0, Math.PI * 2)
        }
        ctx.fill()
      })
      ctx.setLineDash([5, 5])
      ctx.strokeStyle = 'rgba(125, 178, 111, 0.95)'
      ctx.lineWidth = 1.6
      ctx.beginPath()
      ctx.arc(cx, cy, 5 * zoom, 0, Math.PI * 2)
      ctx.stroke()
      ctx.setLineDash([])
      ctx.strokeStyle = '#f2a722'
      ctx.lineWidth = 2
      ctx.beginPath()
      ctx.arc(cx, cy, Math.max(0.5 * zoom, 5), 0, Math.PI * 2)
      ctx.stroke()
      ctx.font = '600 11px "JetBrains Mono", monospace'
      ctx.fillStyle = 'rgba(125, 178, 111, 0.95)'
      ctx.textAlign = 'center'
      ctx.fillText('5 km', cx, cy - 5 * zoom - 5)
      ctx.restore()
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)'
      ctx.lineWidth = 2
      ctx.beginPath()
      ctx.arc(cx, cy, R, 0, Math.PI * 2)
      ctx.stroke()

      if (t - lastMeasure > 140) {
        lastMeasure = t
        measure()
      }
      raf = requestAnimationFrame(frame)
    }
    frame(performance.now()) // draw at once, then on every frame
    return () => cancelAnimationFrame(raf)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [base, inView, reduced])

  const moveTo = (clientX: number, clientY: number) => {
    const canvas = canvasRef.current
    if (!canvas || !base) return
    const r = canvas.getBoundingClientRect()
    const L = loupe.current
    L.tx = Math.max(0, Math.min(WIDTH_KM, (clientX - r.left - base.ox) / base.s))
    L.ty = Math.max(0, Math.min(HEIGHT_KM, (clientY - r.top) / base.s))
    L.lastUser = performance.now()
    if (!touched) setTouched(true)
  }

  const onKey = (e: React.KeyboardEvent) => {
    const step = { ArrowLeft: [-8, 0], ArrowRight: [8, 0], ArrowUp: [0, -8], ArrowDown: [0, 8] }[e.key]
    if (!step) return
    e.preventDefault()
    const L = loupe.current
    if (performance.now() - L.lastUser > IDLE_MS) {
      L.tx = L.x
      L.ty = L.y
    }
    L.tx = Math.max(0, Math.min(WIDTH_KM, L.tx + step[0]))
    L.ty = Math.max(0, Math.min(HEIGHT_KM, L.ty + step[1]))
    L.lastUser = performance.now()
  }

  const toggle = (c: Category) =>
    setEnabled((prev) => {
      const next = new Set(prev)
      if (next.has(c) && next.size > 1) next.delete(c)
      else next.add(c)
      return next
    })

  const bigFound = BIG.filter((c) => readout.big[c])

  return (
    <section className="relative overflow-hidden bg-[#0d1a20] text-white">
      <div aria-hidden className="pointer-events-none absolute inset-0" style={{ background: 'radial-gradient(50rem 30rem at 75% 40%, rgb(16 104 51 / .28), transparent 70%)' }} />
      <div className="grid-cols-1 relative mx-auto grid max-w-[1320px] gap-6 px-5 py-16 sm:px-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)] lg:grid-rows-[auto_auto_auto_auto_1fr] lg:gap-x-14 lg:gap-y-4">
        <Reveal className="lg:col-start-1 lg:row-start-1">
          <div className="kicker text-white/60">On real data</div>
          <h2 className="mt-2 text-[2.1rem] font-black leading-tight tracking-tight sm:text-[2.4rem]">Every dot is a planning application</h2>
          <p className="mt-4 text-lg leading-relaxed text-white/75">
            This is the past year of Ireland's national planning register,{' '}
            <b className="text-white">{(data?.meta.count ?? 36571).toLocaleString('en-IE')} applications</b>, drawn where they were lodged. Move over the map.
            The circle shows what PlanningNotice would have rung about there: everything within 500 metres, and anything big within 5 kilometres.
          </p>
        </Reveal>

        <div ref={wrapRef} className="relative min-h-[300px] lg:col-start-2 lg:row-span-5 lg:row-start-1">
          <canvas
            ref={canvasRef}
            tabIndex={0}
            role="img"
            aria-label="Map of Ireland drawn from every planning application in the past year. Use the arrow keys to move the circle."
            onPointerMove={(e) => e.pointerType === 'mouse' && moveTo(e.clientX, e.clientY)}
            onPointerDown={(e) => moveTo(e.clientX, e.clientY)}
            onKeyDown={onKey}
            className="mx-auto block cursor-crosshair rounded-2xl outline-none focus-visible:ring-2 focus-visible:ring-leaf"
            style={{ width: size.w, height: size.h }}
          />
          {!data && <div className="absolute inset-0 grid place-items-center text-white/50">Loading the register…</div>}
          <div className="pointer-events-none absolute bottom-2 right-2 flex items-center gap-2 font-mono text-[0.78rem] text-white/50">
            <span className="size-2.5 rounded-full border-[1.5px] border-amber" /> received in the newest week
          </div>
        </div>

        <Reveal delay={160} className="rounded-2xl border border-white/12 bg-white/[0.05] p-5 lg:col-start-1 lg:row-start-3">
          <div className="flex items-center gap-2 text-white/60">
            <MapPin className="size-4" />
            <span className="kicker text-white/60">Under the circle, past year</span>
          </div>
          <div className="mt-1.5 text-lg font-bold" aria-live="polite">
            {readout.council ? `${councilShort(readout.council)} area` : 'Somewhere in Ireland'}
          </div>
          <div className="grid-cols-1 mt-3 grid gap-2 sm:grid-cols-[auto_minmax(0,1fr)] sm:items-start sm:gap-x-5">
            <div className="flex items-baseline gap-2">
              <span className="text-[2rem] font-black leading-none tabular text-amber">{readout.near}</span>
              <span className="text-white/70">within 500 m</span>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {bigFound.length ? (
                bigFound.map((c) => (
                  <span key={c} className="inline-flex items-center gap-1.5 rounded-full bg-white/10 py-0.5 pl-1 pr-2.5 text-[0.92rem]">
                    <span className="size-3 rounded-full" style={{ background: CATEGORY[c].color }} />
                    <b className="tabular">{readout.big[c]}</b> {CATEGORY[c].short.toLowerCase()}
                  </span>
                ))
              ) : (
                <span className="text-white/60">Nothing big within 5 km</span>
              )}
            </div>
          </div>
          <p className="mt-4 flex items-center gap-2 text-[0.92rem] text-white/55">
            <Hand className="size-4 shrink-0" />
            {touched ? 'The circle follows you, and wanders off again when you stop.' : 'It wanders on its own until you move it. On a phone, tap the map.'}
          </p>
        </Reveal>

        <Reveal delay={80} className="grid grid-cols-2 gap-2 lg:col-start-1 lg:row-start-2">
          {CATEGORY_ORDER.map((c) => {
            const on = enabled.has(c)
            const Icon = CATEGORY[c].icon
            return (
              <button
                key={c}
                onClick={() => toggle(c)}
                aria-pressed={on}
                className={`flex items-center gap-3 rounded-xl border px-3 py-2.5 text-left transition ${
                  on ? 'border-white/15 bg-white/[0.06] hover:bg-white/10' : 'border-dashed border-white/15 bg-transparent text-white/45 hover:text-white/70'
                }`}
              >
                <span className="grid size-9 shrink-0 place-items-center rounded-lg text-white" style={{ background: on ? CATEGORY[c].color : 'rgb(255 255 255 / .12)' }}>
                  <Icon className="size-4" strokeWidth={2.3} />
                </span>
                <span className="min-w-0 leading-tight">
                  <span className="block text-[1.35rem] font-black tracking-tight">
                    <CountUp value={data?.meta.byCategory[c] ?? 0} />
                  </span>
                  <span className="block text-[0.92rem] text-white/70">{CATEGORY[c].label}</span>
                </span>
              </button>
            )
          })}
        </Reveal>

        <Reveal delay={220} className="lg:col-start-1 lg:row-start-4">
          <a href="/?play=1#/live" className="group inline-flex items-center gap-2 font-bold text-leaf hover:text-white">
            Hear the call about the wind turbine near Knockcroghery <ArrowRight className="size-4 transition group-hover:translate-x-1" />
          </a>
        </Reveal>
      </div>
    </section>
  )
}
