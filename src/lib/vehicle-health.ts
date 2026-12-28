import { DOCUMENT_LABELS, type CoverageCell, type RequiredDocument } from '@/lib/compliance'
import { serviceDue, type VehicleService } from '@/lib/fleet-metrics'
import { WORK_AREAS, type WorkArea } from '@/lib/work-areas'

// How one vehicle is doing, judged against its own past rather than against other vehicles.
// Every verdict names its reason and what to do, and nothing is called good without the records
// to show it. Pure, so the vehicle page and the fleet list always agree.

export type Level = 'ACT' | 'WATCH' | 'GOOD' | 'UNKNOWN'
export type Verdict = Level
export type Finding = {
  area: 'PAPERS' | 'SERVICE' | 'FUEL' | 'REPAIRS' | 'COST'
  level: Level
  title: string
  detail: string
  // What to do about it.
  step?: string
  // The form that puts it right.
  record?: { kind: 'fuel' | 'maintenance' | 'compliance'; type?: RequiredDocument }
  // Tells one occurrence from the next, so its alert is raised again only when something happened.
  mark?: string
}
export type VehicleHealth = {
  verdict: Verdict
  findings: Finding[]
  economy: { now: number | null; usual: number | null; change: number | null }
  // Fuel and all workshop bills over the distance driven in the last 90 days.
  cost: { perKm: number; fuel: number; repairs: number; usual: number | null } | null
  repairs: { count: number; spend: number }
}

type Fill = {
  date: string | Date
  liters: number
  costPerLiter: number
  totalCost?: number | null
  distanceCovered?: number | null
  efficiencyDistance?: number | null
  efficiencyLiters?: number | null
}
type Service = {
  serviceDate: string | Date
  maintenanceCategory: string
  status?: string
  workAreas: string[]
  vendorName: string
  laborCost: number
  spareParts: { totalPrice: number }[]
}

const DAY = 86400000
// Nothing older than this is looked at, so a caller may load only this much history.
export const HEALTH_DAYS = 365
const RECENT = 90
const n = (v: number, digits = 0) => v.toLocaleString('en-KE', { maximumFractionDigits: digits })
const ksh = (v: number) => 'KSh ' + n(v)
const plural = (count: number, one: string, many = one + 's') => `${count} ${count === 1 ? one : many}`
const day = (v: string | Date) =>
  new Date(v).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Africa/Nairobi' })
const sum = <T>(rows: T[], of: (r: T) => number) => rows.reduce((t, r) => t + of(r), 0)
const spent = (f: Fill) => Number(f.totalCost ?? f.liters * f.costPerLiter)
const billed = (s: Service) => s.laborCost + sum(s.spareParts, (p) => p.totalPrice)

function papers(cells: CoverageCell[]): Finding {
  const name = (c: CoverageCell) => DOCUMENT_LABELS[c.documentType]
  const list = (of: CoverageCell[], say: (c: CoverageCell) => string) => of.map((c) => `${name(c)} (${say(c)})`).join(', ')
  const stop = cells.filter((c) => c.state === 'MISSING' || c.state === 'EXPIRED')
  if (stop.length)
    return {
      area: 'PAPERS', level: 'ACT',
      title: stop.length > 1 ? `${stop.length} documents missing or expired` : `${name(stop[0])} ${stop[0].state === 'MISSING' ? 'is not on file' : 'has expired'}`,
      detail: `Not covered to work today: ${list(stop, (c) => c.state === 'MISSING' ? 'not on file' : plural(-c.daysToExpiry!, 'day') + ' overdue')}.`,
      step: stop.every((c) => c.state === 'MISSING') ? 'If you have the document, add it. If not, keep the vehicle off the road until you do.' : 'Renew before the next trip.',
      record: { kind: 'compliance', type: stop[0].documentType },
    }
  const soon = cells.filter((c) => c.state === 'EXPIRING' || c.state === 'NO_EXPIRY')
  if (soon.length)
    return {
      area: 'PAPERS', level: 'WATCH',
      title: soon.length > 1 ? `${soon.length} documents need attention soon` : `${name(soon[0])} ${soon[0].state === 'NO_EXPIRY' ? 'has no expiry date' : 'is due for renewal'}`,
      detail: list(soon, (c) => c.state === 'NO_EXPIRY' ? 'expiry not recorded' : c.daysToExpiry === 0 ? 'expires today' : 'expires in ' + plural(c.daysToExpiry!, 'day')) + '.',
      step: 'Start the renewal now, so the vehicle does not have to stop.',
      record: { kind: 'compliance', type: soon[0].documentType },
    }
  return { area: 'PAPERS', level: 'GOOD', title: 'Documents in order', detail: 'Every required document is on file and in date.' }
}

function servicing(s: VehicleService): Finding {
  const due = serviceDue(s)
  const record = { kind: 'maintenance' as const }
  if (s.state === 'OVERDUE')
    return { area: 'SERVICE', level: 'ACT', title: 'Service overdue', detail: due[0].toUpperCase() + due.slice(1) + '.', step: 'Book it in now. If it has been done, log it.', record }
  if (s.state === 'DUE_SOON')
    return { area: 'SERVICE', level: 'WATCH', title: 'Service due soon', detail: `Due ${due}.`, step: 'Book the garage around the next free day.', record }
  if (s.state === 'NO_SCHEDULE')
    return {
      area: 'SERVICE', level: 'UNKNOWN', title: 'No service planned', detail: 'Without a last service and an interval, m-fleet cannot warn you before one is due.',
      step: 'Log the last service with its odometer, and set how often this vehicle is serviced under Edit.', record,
    }
  return { area: 'SERVICE', level: 'GOOD', title: 'Service on schedule', detail: `Next one ${due}.` }
}

// The last few full tanks against the ones before them. Totals, not averages of averages, so one
// tank filled short and made up on the next does not look like a change.
function fuel(fills: Fill[], now: number): { finding: Finding; economy: VehicleHealth['economy'] } {
  const windows = fills.filter((f) => f.efficiencyDistance && f.efficiencyLiters)
  const rate = (rows: Fill[]) => sum(rows, (f) => f.efficiencyDistance!) / sum(rows, (f) => f.efficiencyLiters!)
  const latest = windows.slice(windows.length >= 6 ? -3 : -2)
  const before = windows.slice(0, windows.length - latest.length).slice(-12)
  const none = { now: null, usual: null, change: null }
  if (!windows.length)
    return {
      economy: none,
      finding: { area: 'FUEL', level: 'UNKNOWN', title: 'Fuel economy not measured yet', detail: 'It is measured between two full tanks.', step: 'Fill to a full tank and tick "Filled to a full tank" each time.', record: { kind: 'fuel' } },
    }
  const last = windows.at(-1)!
  if (now - new Date(last.date).getTime() > RECENT * DAY)
    return {
      economy: { ...none, usual: rate(windows) },
      finding: { area: 'FUEL', level: 'UNKNOWN', title: 'No recent full-tank fill-ups', detail: `Fuel economy was last measured on ${day(last.date)}.`, step: 'Record fill-ups to a full tank to see how it is doing now.', record: { kind: 'fuel' } },
    }
  if (before.length < 3) {
    const more = 5 - windows.length
    return {
      economy: { ...none, now: rate(windows) },
      finding: { area: 'FUEL', level: 'UNKNOWN', title: `${n(rate(windows), 1)} km/L so far`, detail: `${plural(more, 'more full-tank fill-up')} needed before it can be compared with its own normal.` },
    }
  }
  const current = rate(latest), usual = rate(before)
  const change = current / usual - 1
  const economy = { now: current, usual, change }
  const both = `${n(current, 1)} km/L over the last ${latest.length} full tanks`
  if (change > -0.1)
    return { economy, finding: { area: 'FUEL', level: 'GOOD', title: change >= 0.1 ? 'Fuel economy is better than usual' : 'Fuel economy is normal', detail: `${both}. Its usual is ${n(usual, 1)}.` } }
  const litres = sum(latest, (f) => f.efficiencyLiters!), km = sum(latest, (f) => f.efficiencyDistance!)
  const extra = (litres - km / usual) * (sum(latest, spent) / sum(latest, (f) => f.liters))
  return {
    economy,
    finding: {
      area: 'FUEL', level: change <= -0.2 ? 'ACT' : 'WATCH',
      title: `Using ${n((usual / current - 1) * 100)}% more fuel than usual`,
      detail: `${both}, down from its usual ${n(usual, 1)}. That is about ${ksh(extra)} extra over ${n(km)} km.`,
      step: 'Check tyre pressure, air filter and brakes, then that all the fuel went into this vehicle. Heavier loads or hills can also cause it.',
    },
  }
}

// Repairs only: planned work on the same part is not a fault. Punctures are common, so tyres need more.
function repeats(services: Service[], now: number): Finding[] {
  const since = (days: number) => services.filter((s) => s.maintenanceCategory !== 'PREVENTIVE' && now - new Date(s.serviceDate).getTime() <= days * DAY)
  const found: Finding[] = []
  const latest = (jobs: Service[]) => new Date(Math.max(...jobs.map((s) => new Date(s.serviceDate).getTime()))).toISOString()
  for (const area of Object.keys(WORK_AREAS) as WorkArea[]) {
    if (area === 'OIL_FILTERS' || area === 'OTHER') continue
    const on = (days: number) => since(days).filter((s) => s.workAreas.includes(area))
    const spare = area === 'TYRES' ? 2 : 0
    const long = on(180), short = on(RECENT)
    const act = long.length >= 3 + spare
    if (!act && short.length < 2 + spare / 2) continue
    const jobs = act ? long : short
    const garages = [...new Set(jobs.map((s) => s.vendorName.trim()))]
    found.push({
      area: 'REPAIRS', level: act ? 'ACT' : 'WATCH',
      title: `${WORK_AREAS[area]} repaired ${jobs.length === 2 ? 'twice' : jobs.length + ' times'} in ${act ? 6 : 3} months`,
      detail: `${ksh(sum(jobs, billed))} on these jobs, ${garages.length === 1 ? `all at ${garages[0]}` : `at ${garages.length} garages`}.`,
      step: garages.length === 1
        ? 'Ask the garage what keeps causing it before paying again, or get a second opinion.'
        : 'Have the cause found before paying for the same repair again.',
      mark: area + ':' + latest(jobs),
    })
  }
  const urgent = since(RECENT).filter((s) => s.maintenanceCategory === 'EMERGENCY')
  if (!found.length && urgent.length >= 2)
    found.push({
      area: 'REPAIRS', level: 'WATCH', title: `${urgent.length} emergency repairs in 3 months`, detail: `${ksh(sum(urgent, billed))} on breakdowns.`,
      step: 'Have it fully inspected before the next long trip.', mark: 'EMERGENCY:' + latest(urgent),
    })
  if (!found.length && services.length) found.push({ area: 'REPAIRS', level: 'GOOD', title: 'No repeat repairs', detail: 'Nothing has been repaired again and again in the last 6 months.' })
  return found
}

function running(fills: Fill[], services: Service[], now: number): { finding: Finding | null; cost: VehicleHealth['cost'] } {
  const age = (v: string | Date) => (now - new Date(v).getTime()) / DAY
  const over = (from: number, to: number) => {
    const f = fills.filter((x) => age(x.date) > from && age(x.date) <= to)
    const km = sum(f, (x) => Number(x.distanceCovered ?? 0))
    const s = services.filter((x) => age(x.serviceDate) > from && age(x.serviceDate) <= to)
    return { km, fuel: sum(f, spent) / km, repairs: sum(s, billed) / km }
  }
  const latest = over(-1, RECENT), before = over(RECENT, HEALTH_DAYS)
  // Too short a distance makes one bill look like a trend.
  if (latest.km < 500) return { finding: null, cost: null }
  const perKm = latest.fuel + latest.repairs
  const usual = before.km >= 3000 ? before.fuel + before.repairs : null
  const cost = { perKm, fuel: latest.fuel, repairs: latest.repairs, usual }
  if (!usual || latest.km < 1500 || perKm < usual * 1.25) return { finding: null, cost }
  const repairs = latest.repairs - before.repairs > latest.fuel - before.fuel
  return {
    cost,
    finding: {
      area: 'COST', level: 'WATCH', title: `Costs ${n((perKm / usual - 1) * 100)}% more per km than usual`,
      detail: `KSh ${n(perKm, 1)} per km in the last 3 months, up from ${n(usual, 1)}. Most of the rise is ${repairs ? 'services and repairs' : 'fuel'}.`,
      step: repairs ? 'Look at the largest bills, and weigh the next big repair against what the vehicle earns.' : 'Compare pump prices, and check the fuel economy.',
    },
  }
}

const rank: Record<Level, number> = { ACT: 0, WATCH: 1, UNKNOWN: 2, GOOD: 3 }

export function vehicleHealth(input: { cells: CoverageCell[]; service: VehicleService; fills: Fill[]; services: Service[] }, today = new Date()): VehicleHealth {
  const now = today.getTime()
  const recent = (v: string | Date) => now - new Date(v).getTime() <= HEALTH_DAYS * DAY
  const fills = input.fills.filter((f) => recent(f.date)).sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime())
  const services = input.services.filter((s) => recent(s.serviceDate) && s.status !== 'CANCELLED')
  const { finding: economyFinding, economy } = fuel(fills, now)
  const { finding: costFinding, cost } = running(fills, services, now)
  // Listed by urgency, and within that with legal standing first (sort keeps this order).
  const findings = [papers(input.cells), servicing(input.service), economyFinding, ...repeats(services, now), ...(costFinding ? [costFinding] : [])]
    .sort((a, b) => rank[a.level] - rank[b.level])
  const half = services.filter((s) => now - new Date(s.serviceDate).getTime() <= 180 * DAY && s.maintenanceCategory !== 'PREVENTIVE')
  return { verdict: findings[0].level, findings, economy, cost, repairs: { count: half.length, spend: sum(half, billed) } }
}

export const verdictNames: Record<Verdict, string> = { ACT: 'Act', WATCH: 'Watch', GOOD: 'Working well', UNKNOWN: 'Too early to say' }
