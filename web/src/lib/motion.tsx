import { useEffect, useRef, useState, type CSSProperties, type ElementType, type ReactNode } from 'react'

/** True when the visitor has asked their device for less motion. */
export function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches)
  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)')
    const on = () => setReduced(mq.matches)
    mq.addEventListener('change', on)
    return () => mq.removeEventListener('change', on)
  }, [])
  return reduced
}

/**
 * Whether an element is on screen. With `once`, it stays true after the first time,
 * for entrances; without it, it follows the element, for pausing work off screen.
 */
export function useInView<T extends Element>({ once = false, margin = '0px 0px -12% 0px' }: { once?: boolean; margin?: string } = {}) {
  const ref = useRef<T>(null)
  const [inView, setInView] = useState(false)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const io = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setInView(true)
          if (once) io.disconnect()
        } else if (!once) setInView(false)
      },
      { rootMargin: margin },
    )
    io.observe(el)
    return () => io.disconnect()
  }, [once, margin])
  return [ref, inView] as const
}

/** Rises into place the first time it scrolls into view. `delay` staggers siblings. */
export function Reveal({
  as: Tag = 'div',
  delay = 0,
  className = '',
  style,
  children,
}: {
  as?: ElementType
  delay?: number
  className?: string
  style?: CSSProperties
  children: ReactNode
}) {
  const [ref, inView] = useInView<HTMLElement>({ once: true })
  return (
    <Tag ref={ref} className={`pn-reveal ${inView ? 'is-in' : ''} ${className}`} style={{ ...style, transitionDelay: `${delay}ms` }}>
      {children}
    </Tag>
  )
}

/** Counts up to `value` once, when it first comes into view. */
export function CountUp({ value, format = (n) => Math.round(n).toLocaleString('en-IE'), duration = 1400 }: { value: number; format?: (n: number) => string; duration?: number }) {
  const [ref, inView] = useInView<HTMLSpanElement>({ once: true })
  const reduced = useReducedMotion()
  const [shown, setShown] = useState(0)
  useEffect(() => {
    if (!inView) return
    if (reduced) {
      setShown(value)
      return
    }
    let raf = 0
    const start = performance.now()
    const tick = (t: number) => {
      const p = Math.min(1, (t - start) / duration)
      setShown(value * (1 - Math.pow(1 - p, 4)))
      if (p < 1) raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [inView, value, duration, reduced])
  return (
    <span ref={ref} className="tabular">
      {format(shown)}
    </span>
  )
}
