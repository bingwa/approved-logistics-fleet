import { complianceState, type VehicleKind } from '@/lib/compliance'
import type { Level } from '@/lib/vehicle-health'

// What the records say about one driver, as separate points and never one score: loads, routes and
// the vehicle itself all move fuel use, so a figure here is a question to ask, not a judgement.
// Pure, so the driver page and the list always agree.

export type DriverFinding = {
  area: 'LICENCE' | 'FUEL' | 'ENTRIES'
  level: Level
  title: string
  detail: string
  step?: string
  // Where it is put right.
  open?: 'profile' | 'review'
  // For the licence: whether it is about the class rather than the date.
  about?: 'CLASS'
}
export type DriverVehicle = {
  truckId: string
  registration: string
  vehicleType: VehicleKind
  assigned: boolean
  // The driver's own measured tanks on it, and everyone else's.
  tanks: number
  kmpl: number | null
  usual: number | null
}
export type DriverHealth = {
  findings: DriverFinding[]
  // Extra fuel used against what the same vehicles usually need: 0.1 is 10% more.
  fuel: { change: number; km: number } | null
  recent: { fills: number; litres: number; spend: number }
  entries: { open: number; wrong: number }
  vehicles: DriverVehicle[]
}

type Vehicle = { id: string; registration: string; vehicleType: VehicleKind }
export type DriverFill = {
  id: string
  truckId: string
  driverId: string | null
  date: string | Date
  odometerReading: number
  liters: number
  costPerLiter: number
  totalCost: number | null
  fullTank: boolean
  efficiencyDistance: number | null
  efficiencyLiters: number | null
  // Saved with a warning that no manager has settled yet.
  questioned: boolean
}
// One measured stretch, from a full tank to the next.
export type Tank = {
  truckId: string
  date: number
  km: number
  litres: number
  price: number
  // Everyone named on a fill-up in it, and the one driver who made them all.
  drivers: Set<string>
  by: string | null
}

const DAY = 86400000
export const DRIVER_DAYS = 365
// How far back a driver's own fuel use and entries are looked at.
const RECENT = 180
const ENOUGH = 3
const n = (v: number, digits = 0) => v.toLocaleString('en-KE', { maximumFractionDigits: digits })
const ksh = (v: number) => 'KSh ' + n(v)
const plural = (count: number, one: string) => `${count} ${one}${count === 1 ? '' : 's'}`
const sum = <T>(rows: T[], of: (r: T) => number) => rows.reduce((t, r) => t + of(r), 0)
const rate = (tanks: Tank[]) => (tanks.length ? sum(tanks, (t) => t.km) / sum(tanks, (t) => t.litres) : null)

// A tank belongs to a driver only when every fill-up from one full tank to the next was theirs.
// Shared tanks, and those with a figure still being questioned, count for nobody.
export function measuredTanks(fills: DriverFill[]): Tank[] {
  const byTruck = new Map<string, DriverFill[]>()
  for (const f of fills) byTruck.set(f.truckId, [...(byTruck.get(f.truckId) ?? []), f])
  const tanks: Tank[] = []
  for (const own of byTruck.values()) {
    own.sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime() || a.odometerReading - b.odometerReading)
    // Empty until a full tank opens the stretch: what came before the first one is not known.
    let stretch: DriverFill[] = []
    for (const f of own) {
      if (stretch.length && f.fullTank && f.efficiencyDistance && f.efficiencyLiters) {
        const all = [...stretch, f]
        if (!all.some((x) => x.questioned)) {
          const drivers = new Set(all.flatMap((x) => x.driverId ?? []))
          tanks.push({
            truckId: f.truckId, date: new Date(f.date).getTime(), km: f.efficiencyDistance, litres: f.efficiencyLiters,
            price: f.costPerLiter, drivers, by: drivers.size === 1 && all.every((x) => x.driverId) ? f.driverId : null,
          })
        }
      }
      if (f.fullTank) stretch = [f]
      else if (stretch.length) stretch.push(f)
    }
  }
  return tanks
}

function licence(driver: { licenseClass: string; licenseExpiry: string | Date; status: string }, assigned: Vehicle | null, now: Date): DriverFinding[] {
  const { status, daysToExpiry: days } = complianceState(new Date(driver.licenseExpiry), now)
  const found: DriverFinding[] = []
  if (status === 'EXPIRED')
    found.push({
      area: 'LICENCE', level: driver.status === 'INACTIVE' ? 'WATCH' : 'ACT', title: 'Driving licence has expired',
      detail: `It ran out ${plural(-days, 'day')} ago${assigned ? `, and ${assigned.registration} is assigned to this driver` : ''}.`,
      step: 'No driving until it is renewed. If it has been, update the expiry date.', open: 'profile',
    })
  else if (status === 'EXPIRING')
    found.push({
      area: 'LICENCE', level: 'WATCH', title: 'Driving licence is due for renewal', detail: days ? `It expires in ${plural(days, 'day')}.` : 'It expires today.',
      step: 'Renew it now, then update the expiry date.', open: 'profile',
    })
  // Only the current classes are judged; older licences carry letters that mean something else.
  const matatu = assigned?.vehicleType === 'MATATU'
  if (assigned && (matatu ? /^([AB][123]|C1|CE?)$/ : /^[AB][123]$/).test(driver.licenseClass))
    found.push({
      area: 'LICENCE', about: 'CLASS', level: 'WATCH', title: `Class ${driver.licenseClass} may not cover ${assigned.registration}`,
      detail: matatu ? 'A matatu normally needs a public service class: D1, D2 or D3.' : 'A truck over 3,500 kg normally needs class C1, C or CE.',
      step: 'Check the licence itself, and correct the class here if it was entered wrongly.', open: 'profile',
    })
  return found.length ? found : [{ area: 'LICENCE', level: 'GOOD', title: 'Licence in order', detail: `Class ${driver.licenseClass}, valid for another ${plural(days, 'day')}.` }]
}

function fuelUse(id: string, credited: number, tanks: Tank[], vehicles: Map<string, Vehicle>, now: number): { finding: DriverFinding; fuel: DriverHealth['fuel'] } {
  const own = tanks.filter((t) => t.by === id && now - t.date <= RECENT * DAY)
  const trucks = [...new Set(own.map((t) => t.truckId))]
  const compared = trucks.flatMap((truckId) => {
    const others = tanks.filter((t) => t.truckId === truckId && !t.drivers.has(id))
    return others.length >= ENOUGH ? [{ truckId, mine: own.filter((t) => t.truckId === truckId), others, usual: rate(others)! }] : []
  })
  const mine = compared.flatMap((c) => c.mine)
  if (mine.length < ENOUGH) {
    const unknown = (title: string, detail: string, step?: string) => ({ fuel: null, finding: { area: 'FUEL' as const, level: 'UNKNOWN' as const, title, detail, step } })
    if (!credited) return unknown('No fill-ups recorded for this driver', 'Fuel use can only be compared once fill-ups carry the driver’s name.', 'Choose the driver each time a fill-up is recorded.')
    if (own.length >= ENOUGH)
      return unknown('Nobody to compare with yet', `Too few full tanks by anyone else on ${trucks.length === 1 ? vehicles.get(trucks[0])!.registration : 'the same vehicles'}. The vehicle’s own page shows how its fuel use is changing.`)
    return unknown('Not enough full tanks to compare', `${own.length} of ${ENOUGH} measured so far. A tank counts when this driver makes every fill-up from one full tank to the next.`, 'Fill to a full tank, and choose the driver each time.')
  }
  const km = sum(mine, (t) => t.km), litres = sum(mine, (t) => t.litres)
  const change = litres / sum(compared, (c) => sum(c.mine, (t) => t.km) / c.usual) - 1
  const fuel = { change, km }
  const where = compared.length === 1 ? vehicles.get(compared[0].truckId)!.registration : `${compared.length} vehicles`
  const figures = compared.length === 1
    ? `${n(rate(mine)!, 1)} km/L on ${where}, which does ${n(compared[0].usual, 1)} with others.`
    : `Over ${n(km)} km on ${where}, each compared with its own usual.`
  if (change <= 0.1)
    return { fuel, finding: { area: 'FUEL', level: 'GOOD', title: change <= -0.05 ? `Uses ${n(-change * 100)}% less fuel than usual` : 'Fuel use is normal', detail: figures } }
  const extra = sum(compared, (c) => sum(c.mine, (t) => (t.litres - t.km / c.usual) * t.price))
  // With no one else on it since, a fault in the vehicle would look the same as a change of driver.
  const alone = compared.every((c) => Math.max(...c.others.map((t) => t.date)) < Math.min(...c.mine.map((t) => t.date)))
  return {
    fuel,
    finding: {
      area: 'FUEL', level: 'WATCH', title: `Uses ${n(change * 100)}% more fuel than usual`,
      detail: `${figures} About ${ksh(extra)} extra over ${n(km)} km.`,
      step: alone
        ? 'Nobody else has driven it since, so have the vehicle checked first. Then ask about loads, routes and idling.'
        : 'Ask about loads, routes and idling, and check that all the fuel went into the vehicle.',
    },
  }
}

const rank: Record<Level, number> = { ACT: 0, WATCH: 1, UNKNOWN: 2, GOOD: 3 }

export function driverHealth({ driver, vehicles, fills, tanks, reviews }: {
  driver: { id: string; licenseClass: string; licenseExpiry: string | Date; status: string; assignedTruckId: string | null; past: string[] }
  vehicles: Map<string, Vehicle>
  // This driver's own fill-ups.
  fills: DriverFill[]
  // Everyone's, from measuredTanks.
  tanks: Tank[]
  // Warnings on this driver's fill-ups: waiting (null), right, or wrong and removed.
  reviews: { outcome: 'CONFIRMED' | 'VOIDED' | null; date: string | Date }[]
}, today = new Date()): DriverHealth {
  const now = today.getTime()
  const within = (v: string | Date, days: number) => now - new Date(v).getTime() <= days * DAY
  const assigned = driver.assignedTruckId ? vehicles.get(driver.assignedTruckId) ?? null : null
  const open = reviews.filter((r) => r.outcome === null).length
  const wrong = reviews.filter((r) => r.outcome === 'VOIDED' && within(r.date, RECENT)).length
  const { finding: fuelFinding, fuel } = fuelUse(driver.id, fills.length, tanks, vehicles, now)
  const findings = [...licence(driver, assigned, today), fuelFinding]
  if (wrong >= 2)
    findings.push({
      area: 'ENTRIES', level: 'WATCH', title: `${wrong} fill-ups found wrong in 6 months`,
      detail: 'Each was saved with a warning, then removed by a manager. The person who typed it may not be the driver.',
      step: 'Look for a pattern in the receipts before raising it.', open: 'review',
    })
  if (open)
    findings.push({
      area: 'ENTRIES', level: 'WATCH', title: `${plural(open, 'fill-up')} waiting to be checked`,
      detail: 'Saved with figures that looked unlikely. Until checked, they are left out of the fuel comparison.',
      step: 'Compare with the receipt, then mark as correct or void.', open: 'review',
    })
  if (!open && wrong < 2 && fills.length)
    findings.push({ area: 'ENTRIES', level: 'GOOD', title: 'Nothing to check in their fill-ups', detail: wrong ? '1 was found wrong and removed in the last 6 months.' : 'None are waiting, and none were found wrong in the last 6 months.' })

  const recent = fills.filter((f) => within(f.date, 90))
  const known = [...new Set([...(assigned ? [assigned.id] : []), ...driver.past, ...fills.map((f) => f.truckId)])].filter((id) => vehicles.has(id))
  return {
    findings: findings.sort((a, b) => rank[a.level] - rank[b.level]),
    fuel,
    recent: { fills: recent.length, litres: sum(recent, (f) => f.liters), spend: sum(recent, (f) => f.totalCost ?? f.liters * f.costPerLiter) },
    entries: { open, wrong },
    vehicles: known.map((id) => {
      const { registration, vehicleType } = vehicles.get(id)!
      const own = tanks.filter((t) => t.truckId === id && t.by === driver.id && within(new Date(t.date), RECENT))
      const others = tanks.filter((t) => t.truckId === id && !t.drivers.has(driver.id))
      return { truckId: id, registration, vehicleType, assigned: id === assigned?.id, tanks: own.length, kmpl: rate(own), usual: others.length >= ENOUGH ? rate(others) : null }
    }),
  }
}
