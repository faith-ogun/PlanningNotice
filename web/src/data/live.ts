/**
 * Live reads from the national register (ArcGIS FeatureServer, CC BY 4.0).
 * Applicant names and addresses are never requested.
 */
const SERVICE =
  'https://services.arcgis.com/NzlPQPKn5QF9v2US/arcgis/rest/services/IrishPlanningApplications/FeatureServer/0/query'

const FIELDS = [
  'PlanningAuthority',
  'ApplicationNumber',
  'DevelopmentDescription',
  'DevelopmentAddress',
  'ApplicationType',
  'ApplicationStatus',
  'Decision',
  'ReceivedDate',
  'DecisionDueDate',
  'DecisionDate',
  'AreaofSite',
  'NumResidentialUnits',
  'LinkAppDetails',
]

export type Detail = {
  authority: string
  ref: string
  description: string
  address: string
  type: string
  status: string
  decision: string
  received: Date | null
  decisionDue: Date | null
  decided: Date | null
  siteArea: number | null
  link: string | null
}

/**
 * An application is named by its council and its application number together:
 * the same number is used by many councils (2660613 by 17 of them), and the
 * register's OBJECTIDs all change whenever it is reloaded. `id` is only the
 * row's key in this page's snapshot; it is never sent to the register.
 */
export type RecordRef = { id: number; authority: string; ref: string }

const recordKey = (authority: string, ref: string) => `${authority}\u0000${ref}`
const quote = (s: string) => `'${s.replace(/'/g, "''")}'`
const cache = new Map<string, Detail>()

const toDate = (v: unknown) => (typeof v === 'number' ? new Date(v) : null)
const clean = (v: unknown) => (typeof v === 'string' ? v.replace(/\s+$/g, '').trim() : '')

function toDetail(a: Record<string, unknown>): Detail {
  return {
    authority: clean(a.PlanningAuthority),
    ref: clean(a.ApplicationNumber),
    description: clean(a.DevelopmentDescription),
    address: clean(a.DevelopmentAddress),
    type: clean(a.ApplicationType),
    status: clean(a.ApplicationStatus),
    decision: clean(a.Decision),
    received: toDate(a.ReceivedDate),
    decisionDue: toDate(a.DecisionDueDate),
    decided: toDate(a.DecisionDate),
    siteArea: typeof a.AreaofSite === 'number' && a.AreaofSite > 0 ? a.AreaofSite : null,
    link: clean(a.LinkAppDetails) || null,
  }
}

/** Live details for snapshot rows, keyed by the row's `id`. */
export async function fetchDetails(records: RecordRef[]): Promise<Map<number, Detail>> {
  const wanted = new Map(records.map((r) => [recordKey(r.authority, r.ref), r]))
  const missing = [...wanted.entries()].filter(([k]) => !cache.has(k)).map(([, r]) => r)
  for (let i = 0; i < missing.length; i += 40) {
    const batch = missing.slice(i, i + 40)
    const where = batch.map((r) => `(PlanningAuthority = ${quote(r.authority)} AND ApplicationNumber = ${quote(r.ref)})`).join(' OR ')
    const params = new URLSearchParams({ where, outFields: FIELDS.join(','), returnGeometry: 'false', f: 'json' })
    const res = await fetch(SERVICE, { method: 'POST', body: params })
    if (!res.ok) throw new Error(`The planning register did not answer (${res.status})`)
    const body = await res.json()
    if (body.error) throw new Error(body.error.message ?? 'The planning register returned an error')
    for (const f of body.features ?? []) {
      const d = toDetail(f.attributes)
      const k = recordKey(d.authority, d.ref)
      // The server pads some numbers and matches loosely; keep exact matches only.
      if (!wanted.has(k)) continue
      // If a council has used a number twice, the most recently received record wins.
      const prev = cache.get(k)
      if (!prev || (d.received?.getTime() ?? 0) > (prev.received?.getTime() ?? 0)) cache.set(k, d)
    }
  }
  const out = new Map<number, Detail>()
  for (const r of records) {
    const d = cache.get(recordKey(r.authority, r.ref))
    if (d) out.set(r.id, d)
  }
  return out
}

/** A short title from a long council description: what will be built, trimmed. */
export function shortTitle(description: string, max = 120): string {
  let s = description
    .replace(/\s+/g, ' ')
    .replace(/^the planning application is subject to section 34d.*?completeness check\.\s*/i, '')
    .trim()
  const consist = s.slice(0, 500).match(/\b(?:will consist of|consists of|consisting of|comprising of|comprises|comprising)[;:,]?\s*(?:•\s*)?/i)
  if (consist && consist.index !== undefined) s = s.slice(consist.index + consist[0].length)
  s = s
    .replace(/^(?:planning )?permission (?:is sought )?(?:for|to)\s+/i, '')
    .replace(/^(?:a )?\d+[- ]year (?:planning )?permission for\s+/i, '')
    .replace(/^the construction of\s+/i, 'construction of ')
    .replace(/[;:,]\s*$/, '')
  // Some councils write descriptions in capitals; read them as sentences.
  const letters = s.replace(/[^A-Za-z]/g, '')
  if (letters.length > 20 && letters.replace(/[^A-Z]/g, '').length / letters.length > 0.7) s = s.toLowerCase()
  s = s.charAt(0).toUpperCase() + s.slice(1)
  if (s.length <= max) return s
  const cut = s.slice(0, max)
  return cut.slice(0, Math.max(cut.lastIndexOf(' '), 60)).replace(/[;:,.]$/, '') + '…'
}
