import { useEffect, useRef, useState } from 'react'
import * as maplibregl from 'maplibre-gl'
import { Check, Clock, KeyRound, MapPin, Phone, ShieldCheck, Smartphone } from 'lucide-react'
import { BIG, CATEGORY, type Category } from '../data/applications'
import { RESIDENT } from '../data/demo'

/** Round a map point to about 100 metres, the most PlanningNotice ever keeps. */
function snap([lon, lat]: [number, number]): [number, number] {
  return [Math.round(lon / 0.0015) * 0.0015, Math.round(lat * 1000) / 1000]
}

export function SignUpView() {
  const [phone, setPhone] = useState('')
  const [sent, setSent] = useState(false)
  const [code, setCode] = useState('')
  const [word, setWord] = useState('')
  const [home, setHome] = useState<[number, number] | null>(null)
  const [near, setNear] = useState(true)
  const [big, setBig] = useState<Set<Category>>(new Set(BIG))
  const [km, setKm] = useState(5)
  const [hours, setHours] = useState('evening')
  const [done, setDone] = useState(false)

  const verified = sent && /^\d{6}$/.test(code)
  const steps = [verified, word.trim().length >= 3, home != null, near || big.size > 0]
  const ready = steps.every(Boolean)

  return (
    <div className="scroll-thin h-full overflow-y-auto">
      <div className="mx-auto grid max-w-[1280px] grid-cols-1 gap-8 px-4 py-6 sm:px-8 sm:py-7 lg:grid-cols-[minmax(0,1fr)_400px]">
        <div>
          <div className="kicker">Sign up · about two minutes</div>
          <h1 className="mt-1 text-[2.1rem] font-black leading-tight tracking-tight">Hear about planning near your home</h1>
          <p className="mt-1 text-lg text-slate">
            No app and no account. A landline works too: you can do all of this by ringing the number instead. PlanningNotice keeps your number, your code word
            and a map point rounded to 100 metres, and nothing else.
          </p>

          <ol className="mt-6 space-y-4">
            <Step n={1} done={steps[0]} icon={Phone} title="Your phone number" hint="Twilio Verify texts you a six-digit code to prove the phone is yours.">
              <div className="flex flex-wrap items-center gap-2">
                <input
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="087 123 4567"
                  inputMode="tel"
                  className="w-56 rounded-xl border border-hair-strong px-3 py-2 outline-none focus:border-forest"
                  aria-label="Phone number"
                />
                <button
                  onClick={() => setSent(true)}
                  disabled={phone.replace(/\D/g, '').length < 9}
                  className="rounded-xl bg-forest px-4 py-2 font-semibold text-white disabled:opacity-40"
                >
                  Text me a code
                </button>
                {sent && (
                  <input
                    value={code}
                    onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    placeholder="6-digit code"
                    inputMode="numeric"
                    className="w-36 rounded-xl border border-hair-strong px-3 py-2 font-mono tracking-widest outline-none focus:border-forest"
                    aria-label="Verification code"
                  />
                )}
              </div>
            </Step>

            <Step n={2} done={steps[1]} icon={KeyRound} title="Your code word" hint="Every call opens with it. If a call does not say it in the first sentence, hang up.">
              <div className="flex flex-wrap items-center gap-2">
                <input
                  value={word}
                  onChange={(e) => setWord(e.target.value)}
                  placeholder="a word you will recognise"
                  className="w-64 rounded-xl border border-hair-strong px-3 py-2 outline-none focus:border-forest"
                  aria-label="Code word"
                />
                {['heron', 'curlew', 'bog cotton'].map((w) => (
                  <button key={w} onClick={() => setWord(w)} className="rounded-full border border-hair-strong px-3 py-1 text-sm font-semibold text-slate hover:bg-paper">
                    {w}
                  </button>
                ))}
              </div>
              <p className="mt-2 text-sm text-muted">Never a password you use anywhere else.</p>
            </Step>

            <Step n={3} done={steps[2]} icon={MapPin} title="Your home, roughly" hint="Click the map. The point is rounded to 100 metres before it is kept.">
              <PinMap value={home} onChange={(p) => setHome(snap(p))} />
              {home && (
                <p className="mt-2 text-sm text-slate">
                  Kept as <span className="font-mono">{home[1].toFixed(3)}, {home[0].toFixed(4)}</span>, within about 100 metres of the point you chose.
                </p>
              )}
            </Step>

            <Step n={4} done={steps[3]} icon={ShieldCheck} title="What to hear about" hint="Two rings around your home.">
              <label className="flex items-center gap-2.5">
                <input type="checkbox" checked={near} onChange={(e) => setNear(e.target.checked)} className="size-4 accent-[#106833]" />
                <span>
                  <b>Everything within 500 metres:</b> extensions, new houses, change of use, a shop front.
                </span>
              </label>
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <span className="font-semibold">Anything big within</span>
                {[2, 5, 10].map((k) => (
                  <button
                    key={k}
                    onClick={() => setKm(k)}
                    aria-pressed={km === k}
                    className={`rounded-full border px-3 py-1 text-sm font-semibold ${km === k ? 'border-forest bg-forest text-white' : 'border-hair-strong text-slate'}`}
                  >
                    {k} km
                  </button>
                ))}
              </div>
              <div className="mt-2 flex flex-wrap gap-2">
                {BIG.map((c) => {
                  const on = big.has(c)
                  const Icon = CATEGORY[c].icon
                  return (
                    <button
                      key={c}
                      aria-pressed={on}
                      onClick={() =>
                        setBig((prev) => {
                          const n = new Set(prev)
                          if (n.has(c)) n.delete(c)
                          else n.add(c)
                          return n
                        })
                      }
                      className={`inline-flex items-center gap-1.5 rounded-full border py-0.5 pl-0.5 pr-2.5 text-sm font-semibold ${
                        on ? 'border-hair-strong bg-panel text-ink' : 'border-dashed border-hair-strong bg-paper text-muted'
                      }`}
                    >
                      <span className="grid size-6 place-items-center rounded-full text-white" style={{ background: on ? CATEGORY[c].color : '#c9d4c5' }}>
                        <Icon className="size-3.5" strokeWidth={2.4} />
                      </span>
                      {CATEGORY[c].label}
                    </button>
                  )
                })}
              </div>
            </Step>

            <Step n={5} done icon={Clock} title="When it may ring" hint="It rings only in the hours you choose, and texts nothing but your drafts.">
              <div className="flex flex-wrap gap-2">
                {[
                  ['evening', 'Weekday evenings, 18:00 to 20:00'],
                  ['day', 'Weekdays, 10:00 to 16:00'],
                  ['weekend', 'Saturday mornings'],
                ].map(([k, label]) => (
                  <button
                    key={k}
                    onClick={() => setHours(k)}
                    aria-pressed={hours === k}
                    className={`rounded-full border px-3 py-1 text-sm font-semibold ${hours === k ? 'border-forest bg-forest text-white' : 'border-hair-strong text-slate'}`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </Step>
          </ol>

          <div className="mt-5 flex items-center gap-3">
            <button
              disabled={!ready}
              onClick={() => setDone(true)}
              className="rounded-xl bg-forest px-5 py-3 text-lg font-bold text-white shadow-[var(--shadow-press)] disabled:opacity-40 disabled:shadow-none"
            >
              Finish sign-up
            </button>
            {done ? (
              <span className="pn-rise rounded-xl bg-amber-soft px-3 py-2 text-amber-ink">
                This is the sign-up screen as designed. It is not connected yet, so nothing was sent or kept.
              </span>
            ) : (
              <span className="text-sm text-muted">{steps.filter(Boolean).length} of 4 steps done</span>
            )}
          </div>
        </div>

        <aside className="space-y-4">
          <div className="rounded-2xl border border-hair bg-panel p-5 shadow-[var(--shadow-panel)]">
            <div className="flex items-center gap-2">
              <Smartphone className="size-5 text-forest" />
              <span className="kicker">Save this number</span>
            </div>
            <p className="mt-2 font-mono text-2xl font-semibold tracking-wide">+353 1 ••• ••••</p>
            <p className="mt-1 text-slate">
              PlanningNotice only ever rings from this one number. Save it as a contact, and ring it back any time to check a call was real.
            </p>
          </div>
          <div className="rounded-2xl border border-hair bg-panel p-5 shadow-[var(--shadow-panel)]">
            <span className="kicker">The first sentence of every call</span>
            <p className="mt-2 rounded-2xl rounded-tl-md bg-forest-soft px-4 py-3 text-lg leading-snug">
              “Hello, it's PlanningNotice, the planning line you signed up to. Your code word is <b>{word.trim() || RESIDENT.codeWord}</b>.”
            </p>
          </div>
          <div className="rounded-2xl border border-hair bg-panel p-5 shadow-[var(--shadow-panel)]">
            <span className="kicker">What it keeps, and until when</span>
            <ul className="mt-2 divide-y divide-hair">
              {[
                ['Your phone number', 'To ring you'],
                ['Your code word', 'To prove the call is real'],
                ['A map point, rounded to 100 m', 'To find applications near you'],
                ['Your views, as you said them', 'To draft your submission'],
              ].map(([what, why]) => (
                <li key={what} className="flex justify-between gap-3 py-2">
                  <span className="font-semibold">{what}</span>
                  <span className="text-right text-sm text-muted">{why}</span>
                </li>
              ))}
            </ul>
            <p className="mt-2 text-sm text-muted">All of it is deleted when you say “stop” on a call or text STOP.</p>
          </div>
        </aside>
      </div>
    </div>
  )
}

function Step({
  n,
  done,
  icon: Icon,
  title,
  hint,
  children,
}: {
  n: number
  done: boolean
  icon: typeof Phone
  title: string
  hint: string
  children: React.ReactNode
}) {
  return (
    <li className="rounded-2xl border border-hair bg-panel p-5 shadow-[var(--shadow-panel)]">
      <div className="mb-3 flex items-start gap-3">
        <span className={`grid size-10 shrink-0 place-items-center rounded-xl ${done ? 'bg-forest text-white' : 'bg-forest-soft text-forest'}`}>
          {done ? <Check className="size-5" strokeWidth={3} /> : <Icon className="size-5" />}
        </span>
        <div>
          <div className="text-lg font-bold leading-tight">
            <span className="mr-2 font-mono text-muted">{n}</span>
            {title}
          </div>
          <p className="text-slate">{hint}</p>
        </div>
      </div>
      {children}
    </li>
  )
}

function PinMap({ value, onChange }: { value: [number, number] | null; onChange: (p: [number, number]) => void }) {
  const ref = useRef<HTMLDivElement>(null)
  const map = useRef<maplibregl.Map | null>(null)
  const marker = useRef<maplibregl.Marker | null>(null)
  const cb = useRef(onChange)
  cb.current = onChange

  useEffect(() => {
    const m = new maplibregl.Map({
      container: ref.current!,
      style: 'https://tiles.openfreemap.org/styles/positron',
      center: RESIDENT.home,
      zoom: 12,
      attributionControl: { compact: true },
    })
    m.on('click', (e: maplibregl.MapMouseEvent) => cb.current([e.lngLat.lng, e.lngLat.lat]))
    m.getCanvas().style.cursor = 'crosshair'
    map.current = m
    return () => m.remove()
  }, [])

  useEffect(() => {
    if (!map.current || !value) return
    if (!marker.current) marker.current = new maplibregl.Marker({ color: '#106833' }).setLngLat(value).addTo(map.current)
    else marker.current.setLngLat(value)
  }, [value])

  return <div ref={ref} className="h-64 overflow-hidden rounded-xl border border-hair" />
}
