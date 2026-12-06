import type { LucideIcon } from 'lucide-react'
import { BatteryCharging, Building2, Circle, Server, Sun, Wind } from 'lucide-react'

/** Categories as written by data/fetch_applications.py (index order matters). */
export const FILE_CATEGORIES = ['homes', 'wind', 'solar', 'battery', 'datacentre', 'other'] as const
export type Category = (typeof FILE_CATEGORIES)[number]

/** Display order: categorical palette slots 1 to 5 in fixed order, then the neutral fold. */
export const CATEGORY_ORDER: Category[] = ['homes', 'datacentre', 'wind', 'solar', 'battery', 'other']

export const CATEGORY: Record<Category, { label: string; short: string; color: string; icon: LucideIcon }> = {
  homes: { label: '5 or more homes', short: 'Homes', color: '#257de0', icon: Building2 },
  datacentre: { label: 'Data centre', short: 'Data centre', color: '#f47230', icon: Server },
  wind: { label: 'Wind turbines', short: 'Wind', color: '#00b894', icon: Wind },
  solar: { label: 'Solar farm', short: 'Solar', color: '#f2a600', icon: Sun },
  battery: { label: 'Battery storage', short: 'Battery', color: '#ee7fac', icon: BatteryCharging },
  other: { label: 'Everything else', short: 'Other', color: '#9aa5ab', icon: Circle },
}

/** The categories a resident hears about within 5 km ("anything big"). */
export const BIG: Category[] = ['homes', 'datacentre', 'wind', 'solar', 'battery']

export type Application = {
  id: number
  lon: number
  lat: number
  cat: Category
  received: Date
  receivedKey: number
  authority: string
  status: string
  ref: string
  units: number
}

export type Meta = {
  source: string
  licence: string
  service: string
  fetched: string
  since: string
  count: number
  byCategory: Record<Category, number>
  newestByAuthority: Record<string, number>
}

export type Dataset = { meta: Meta; apps: Application[]; byId: Map<number, Application> }

type FilePayload = {
  meta: Meta
  categories: Category[]
  authorities: string[]
  statuses: string[]
  rows: [number, number, number, number, number, number, number, string, number][]
}

export function keyToDate(key: number): Date {
  const y = Math.floor(key / 10000)
  const m = Math.floor((key % 10000) / 100) - 1
  const d = key % 100
  return new Date(Date.UTC(y, m, d))
}

export async function loadDataset(): Promise<Dataset> {
  const res = await fetch('/data/applications.json')
  if (!res.ok) throw new Error(`Could not load the planning register snapshot (${res.status})`)
  const file = (await res.json()) as FilePayload
  const apps = file.rows.map(([id, lon, lat, cat, received, authority, status, ref, units]) => ({
    id,
    lon,
    lat,
    cat: file.categories[cat],
    received: keyToDate(received),
    receivedKey: received,
    authority: file.authorities[authority],
    status: file.statuses[status],
    ref,
    units,
  }))
  apps.sort((a, b) => b.receivedKey - a.receivedKey)
  return { meta: file.meta, apps, byId: new Map(apps.map((a) => [a.id, a])) }
}

/** Great-circle distance in kilometres. */
export function distanceKm(a: [number, number], b: [number, number]): number {
  const R = 6371
  const toRad = (x: number) => (x * Math.PI) / 180
  const dLat = toRad(b[1] - a[1])
  const dLon = toRad(b[0] - a[0])
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a[1])) * Math.cos(toRad(b[1])) * Math.sin(dLon / 2) ** 2
  return 2 * R * Math.asin(Math.sqrt(h))
}

export function formatKm(km: number): string {
  if (km < 1) return `${Math.round(km * 100) * 10} m`
  return `${km.toFixed(1)} km`
}

const DAY = 86_400_000

function isChristmasBreak(d: Date): boolean {
  const m = d.getUTCMonth()
  const day = d.getUTCDate()
  return (m === 11 && day >= 24) || (m === 0 && day === 1)
}

/**
 * Last day for a submission (an "observation"): five weeks beginning on the day the
 * council received the application, with 24 December to 1 January disregarded.
 * Checked against a worked case: received Fri 15 Jan 2027, closes Thu 18 Feb 2027.
 * Councils publish the real date; this is an estimate shown as one.
 */
export function submissionDeadline(received: Date): Date {
  let counted = 0
  let cur = new Date(received.getTime())
  for (;;) {
    if (!isChristmasBreak(cur)) counted++
    if (counted === 35) return cur
    cur = new Date(cur.getTime() + DAY)
  }
}

export function daysBetween(a: Date, b: Date): number {
  return Math.round((b.getTime() - a.getTime()) / DAY)
}

const DATE_FMT = new Intl.DateTimeFormat('en-IE', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })
const SHORT_FMT = new Intl.DateTimeFormat('en-IE', { day: 'numeric', month: 'short', timeZone: 'UTC' })

export const formatDate = (d: Date) => DATE_FMT.format(d)
export const formatShort = (d: Date) => SHORT_FMT.format(d)

export function councilShort(authority: string): string {
  return authority
    .replace(/ City and County Council$/, '')
    .replace(/ County Council$/, '')
    .replace(/ City Council$/, ' City')
    .replace(/^Dun Laoghaire Rathdown$/, 'Dún Laoghaire-Rathdown')
}

/** Council status codes in plain words. */
export function statusPlain(raw: string): { label: string; tone: 'open' | 'check' | 'info' | 'decided' | 'closed' } {
  const s = raw.toLowerCase()
  if (/withdrawn|invalid|incomplete/.test(s)) return { label: 'Withdrawn or invalid', tone: 'closed' }
  if (/appeal/.test(s)) return { label: 'Under appeal or appealed', tone: 'decided' }
  if (/grant|decision|decided|finalised|closed|notification/.test(s)) return { label: 'Decided', tone: 'decided' }
  if (/f\.i\.|further information|\bai\b|a\.i\.|additional information|clarification|cai|sai/.test(s))
    return { label: 'Council asked for more information', tone: 'info' }
  if (/pre[_ -]?validation|validation|pre-reg|unregistered|awaiting admin/.test(s))
    return { label: 'Council checking it is complete', tone: 'check' }
  return { label: 'Open, under assessment', tone: 'open' }
}

export const IRELAND_BOUNDS: [[number, number], [number, number]] = [
  [-10.7, 51.35],
  [-5.9, 55.45],
]
