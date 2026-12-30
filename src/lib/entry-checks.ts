import { z } from 'zod'

// Figures that are possible but unlikely. The person entering them is asked to look again; if they
// say the figures are right, the entry is saved and a fleet manager sees it on the review list.
// Impossible figures never get this far: the forms and routes refuse them.

export const checkCodes = [
  'TANK', 'PRICE', 'DISTANCE', 'ECONOMY', 'REPEAT_FILL', 'RECEIPT', 'COST', 'REPEAT_SERVICE', 'NEXT_SERVICE',
] as const
export type CheckCode = (typeof checkCodes)[number]
export type EntryCheck = { code: CheckCode; message: string }

// Sent with an entry: the checks the person has already seen and confirmed, and why.
export const confirmation = {
  confirmed: z.array(z.enum(checkCodes)).max(checkCodes.length).default([]),
  note: z.string().trim().max(500).nullish(),
}
export const unconfirmed = (checks: EntryCheck[], confirmed: CheckCode[]) =>
  checks.some((c) => !confirmed.includes(c.code))
export const CONFIRM_FIRST = 'Look at the points below. If the figures are right, confirm them and save again.'

const DAY = 86400000
const HOUR = 3600000
const n = (v: number, digits = 0) => v.toLocaleString('en-KE', { maximumFractionDigits: digits })
const km = (v: number) => n(v) + ' km'
const ksh = (v: number) => 'KSh ' + n(v)
const day = (d: Date) =>
  d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Africa/Nairobi' })
const moment = (d: Date) =>
  day(d) + ' at ' + d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Nairobi' })
const same = (a?: string | null, b?: string | null) => (a ?? '').trim().toLowerCase() === (b ?? '').trim().toLowerCase()
function median(values: number[]) {
  const s = [...values].sort((a, b) => a - b)
  const mid = s.length >> 1
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2
}

type Vehicle = {
  vehicleType: 'TRUCK' | 'MATATU'
  tankCapacity: number | null
  startingMileage: number
  createdAt: Date
}
type Fill = {
  date: Date
  liters: number
  odometerReading: number
  costPerLiter: number
  source: 'STATION' | 'OWN_TANK'
  efficiencyKmpl?: number | null
}
// What a tank usually holds and what economy is believable, until the vehicle's own figures are known.
const usual = {
  TRUCK: { name: 'truck', tank: 400, kmpl: [1, 15] },
  MATATU: { name: 'matatu', tank: 100, kmpl: [3, 20] },
} as const

export function fuelChecks({ vehicle, fills, entry, kmpl, sameReceipt }: {
  vehicle: Vehicle
  // The vehicle's other fill-ups.
  fills: Fill[]
  entry: Fill & { stationName?: string | null; receiptNumber?: string | null }
  // Measured since the last full tank, when this one is full too.
  kmpl: number | null
  // Fill-ups anywhere in the fleet carrying the same receipt number.
  sameReceipt: { date: Date; liters: number; stationName: string | null; registration: string }[]
}): EntryCheck[] {
  const found: EntryCheck[] = []
  const flag = (code: CheckCode, message: string) => found.push({ code, message })
  const type = usual[vehicle.vehicleType]

  // Tanks hold slightly more than their stated size.
  if (vehicle.tankCapacity ? entry.liters > vehicle.tankCapacity * 1.05 : entry.liters > type.tank)
    flag('TANK', vehicle.tankCapacity
      ? `${n(entry.liters, 2)} L is more than this vehicle's ${n(vehicle.tankCapacity)} L tank holds.`
      : `${n(entry.liters, 2)} L is more than a ${type.name} tank usually holds (about ${type.tank} L).`)

  // Compared with what this vehicle has been paying, so petrol and diesel are never mixed.
  const paid = fills
    .filter((f) => f.source === entry.source && Math.abs(f.date.getTime() - entry.date.getTime()) <= 60 * DAY)
    .sort((a, b) => Math.abs(a.date.getTime() - entry.date.getTime()) - Math.abs(b.date.getTime() - entry.date.getTime()))
    .slice(0, 5)
    .map((f) => f.costPerLiter)
  const normal = paid.length >= 3 ? median(paid) : null
  if (entry.costPerLiter > 350 || (entry.source === 'STATION' && entry.costPerLiter < 100))
    flag('PRICE', `KSh ${n(entry.costPerLiter, 2)} per litre is outside the usual range. Check the pump price.`)
  else if (normal && Math.abs(entry.costPerLiter - normal) > normal * 0.15)
    flag('PRICE', `KSh ${n(entry.costPerLiter, 2)} per litre is far from the KSh ${n(normal, 2)} this vehicle has been paying. Check the pump price.`)

  const before = fills.filter((f) => f.date < entry.date).reduce<Fill | null>((a, f) => (!a || f.date > a.date ? f : a), null)
  const from = before
    ? { at: before.date, reading: before.odometerReading }
    : entry.date >= vehicle.createdAt ? { at: vehicle.createdAt, reading: vehicle.startingMileage } : null
  if (from) {
    const driven = entry.odometerReading - from.reading
    const days = Math.max(1, (entry.date.getTime() - from.at.getTime()) / DAY)
    if (driven > Math.min(1500, 1000 * days))
      flag('DISTANCE', before
        ? `That is ${km(driven)} since the fill-up on ${day(from.at)}. Check the odometer, and whether a fill-up in between is missing.`
        : `That is ${km(driven)} since this vehicle was added on ${day(from.at)}. Check the odometer.`)
  }

  if (kmpl) {
    const own = fills.flatMap((f) => (f.efficiencyKmpl ? [f.efficiencyKmpl] : []))
    const typical = own.length >= 3 ? median(own) : null
    const [low, high] = typical ? [typical * 0.75, typical * 1.4] : type.kmpl
    if (kmpl < low || kmpl > high)
      flag('ECONOMY', `This works out at ${n(kmpl, 1)} km/L since the last full tank. ${
        typical ? `This vehicle usually does about ${n(typical, 1)}.` : `That is unusual for a ${type.name}.`
      } ${kmpl < low ? 'Check the litres and the odometer.' : 'Check the odometer, and whether a fill-up is missing.'}`)
  }

  const twin = fills.find((f) => {
    const gap = Math.abs(f.date.getTime() - entry.date.getTime())
    return gap < 3 * HOUR || (gap < 2 * DAY && f.liters === entry.liters)
  })
  if (twin) flag('REPEAT_FILL', `A fill-up of ${n(twin.liters, 2)} L is already recorded for this vehicle on ${moment(twin.date)}. Check this is not the same one.`)

  // Two stations can print the same number; the same station should not.
  const used = entry.receiptNumber?.trim() && sameReceipt.find((r) => !r.stationName || !entry.stationName || same(r.stationName, entry.stationName))
  if (used) flag('RECEIPT', `${entry.source === 'OWN_TANK' ? 'Voucher' : 'Receipt'} ${entry.receiptNumber!.trim()} is already used for ${used.registration} on ${day(used.date)} (${n(used.liters, 2)} L).`)
  return found
}

export function serviceChecks({ entry, last, previous, usualCosts }: {
  entry: {
    serviceDate: Date
    total: number
    vendorName: string
    mileageAtService?: number | null
    nextServiceDue?: Date | null
    nextServiceMileage?: number | null
  }
  // The latest odometer reading known before this service.
  last: { at: Date; reading: number } | null
  // This vehicle's other services.
  previous: { serviceDate: Date; vendorName: string; total: number }[]
  // Recent totals across the fleet for the same type of service.
  usualCosts: number[]
}): EntryCheck[] {
  const found: EntryCheck[] = []
  const flag = (code: CheckCode, message: string) => found.push({ code, message })

  if (last && entry.mileageAtService) {
    const driven = entry.mileageAtService - last.reading
    const days = Math.max(1, (entry.serviceDate.getTime() - last.at.getTime()) / DAY)
    if (driven > Math.max(1500, 500 * days))
      flag('DISTANCE', `The odometer at service is ${km(driven)} past the last reading, on ${day(last.at)}. Check it.`)
  }

  const normal = usualCosts.length >= 5 ? median(usualCosts) : null
  if (entry.total > 500000 || (normal && entry.total > 50000 && entry.total >= normal * 10))
    flag('COST', `${ksh(entry.total)} is ${normal && entry.total >= normal * 10 ? `far above the ${ksh(normal)} you usually pay` : 'a lot for one service'}. Check for an extra zero.`)

  const twin = previous.find((p) => day(p.serviceDate) === day(entry.serviceDate) && (same(p.vendorName, entry.vendorName) || p.total === entry.total))
  if (twin) flag('REPEAT_SERVICE', `A service at ${twin.vendorName} on ${day(twin.serviceDate)} (${ksh(twin.total)}) is already recorded for this vehicle. Check this is not the same one.`)

  const reading = entry.mileageAtService ?? last?.reading
  if (entry.nextServiceMileage && reading != null && entry.nextServiceMileage - reading > 30000)
    flag('NEXT_SERVICE', `The next service is set ${km(entry.nextServiceMileage - reading)} away. Check the odometer entered for it.`)
  else if (entry.nextServiceDue && entry.nextServiceDue.getTime() - entry.serviceDate.getTime() > 548 * DAY)
    flag('NEXT_SERVICE', `The next service is set for ${day(entry.nextServiceDue)}, more than 18 months away. Check the year.`)
  return found
}
