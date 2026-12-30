import type { Prisma } from '@prisma/client'
import { lockVehicle } from '@/lib/vehicle-lock'

// A vehicle's fill-ups form a chain: each is measured from the one before it. Whenever one is
// added, voided or the starting odometer is corrected, the figures are worked out again from the
// whole chain, so a late receipt lands in its proper place and nothing after it goes stale.

export type ChainFill = { id: string; date: Date; liters: number; odometerReading: number; fullTank: boolean }
export type ChainStart = { startingMileage: number; createdAt: Date }
export type ChainRow = {
  id: string
  previousOdometer: number
  distanceCovered: number
  efficiencyDistance: number | null
  efficiencyLiters: number | null
  efficiencyKmpl: number | null
}

const inOrder = <T extends ChainFill>(fills: T[]) =>
  [...fills].sort((a, b) => a.date.getTime() - b.date.getTime() || a.odometerReading - b.odometerReading)
const km = (n: number) => n.toLocaleString('en-KE') + ' km'
const day = (d: Date) =>
  d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Africa/Nairobi' })

// Economy is measured only between two full tanks, counting every litre added along the way.
export function measureChain(start: ChainStart, fills: ChainFill[]) {
  const rows: ChainRow[] = []
  let previous: number | null = null
  let fullAt: number | null = null
  let litres = 0
  for (const f of inOrder(fills)) {
    // A first fill-up older than the vehicle's own entry has nothing before it to measure from.
    const from: number = previous ?? Math.min(start.startingMileage, f.odometerReading)
    litres += f.liters
    const distance = f.fullTank && fullAt !== null ? f.odometerReading - fullAt : 0
    rows.push({
      id: f.id,
      previousOdometer: from,
      distanceCovered: f.odometerReading - from,
      efficiencyDistance: distance > 0 ? distance : null,
      efficiencyLiters: distance > 0 ? litres : null,
      efficiencyKmpl: distance > 0 ? distance / litres : null,
    })
    if (f.fullTank) {
      fullAt = f.odometerReading
      litres = 0
    }
    previous = f.odometerReading
  }
  return { rows, currentMileage: Math.max(start.startingMileage, previous ?? 0) }
}

// Why a reading cannot be right at that moment, or null when it fits between its neighbours.
export function readingProblem(start: ChainStart, fills: ChainFill[], date: Date, odometer: number): string | null {
  const ordered = inOrder(fills)
  if (ordered.some((f) => f.date.getTime() === date.getTime()))
    return 'A fill-up for this vehicle at this date and time is already recorded.'
  const before = ordered.filter((f) => f.date < date).at(-1)
  const after = ordered.find((f) => f.date > date)
  if (before && odometer < before.odometerReading)
    return `The odometer already read ${km(before.odometerReading)} at the fill-up on ${day(before.date)}. Check the reading and the date.`
  if (after && odometer > after.odometerReading)
    return `The next fill-up, on ${day(after.date)}, reads ${km(after.odometerReading)}, so this one cannot be higher. Check the reading and the date.`
  if (date >= start.createdAt && odometer < start.startingMileage)
    return `This vehicle was added at ${km(start.startingMileage)}. If that starting odometer is wrong, a fleet manager can correct it under Edit vehicle.`
  return null
}

// The starting odometer can be corrected, but not past a fill-up recorded after it.
export function startProblem(start: ChainStart, fills: ChainFill[]): string | null {
  const first = inOrder(fills).find((f) => f.date >= start.createdAt)
  return first && start.startingMileage > first.odometerReading
    ? `The first fill-up after this vehicle was added, on ${day(first.date)}, reads ${km(first.odometerReading)}. The starting odometer cannot be higher.`
    : null
}

const stored = {
  id: true, date: true, liters: true, odometerReading: true, fullTank: true,
  costPerLiter: true, source: true,
  previousOdometer: true, distanceCovered: true, efficiencyDistance: true, efficiencyLiters: true, efficiencyKmpl: true,
} satisfies Prisma.FuelRecordSelect

// Locks the vehicle until the transaction ends, then reads its chain.
export async function openChain(tx: Prisma.TransactionClient, truckId: string) {
  await lockVehicle(tx, truckId)
  const truck = await tx.truck.findUnique({
    where: { id: truckId },
    select: {
      status: true, startingMileage: true, currentMileage: true, createdAt: true, vehicleType: true, tankCapacity: true,
      fuelRecords: { where: { voidedAt: null }, select: stored },
    },
  })
  return truck && { ...truck, fills: truck.fuelRecords }
}

// Writes back only the fill-ups whose figures changed, and the vehicle's odometer.
export async function saveChain(
  tx: Prisma.TransactionClient,
  truckId: string,
  truck: NonNullable<Awaited<ReturnType<typeof openChain>>>,
  rows: ChainRow[],
  currentMileage: number,
) {
  const now = new Map(truck.fills.map((f) => [f.id, f]))
  for (const { id, ...figures } of rows) {
    const old = now.get(id)
    if (old && (Object.keys(figures) as Array<keyof typeof figures>).some((k) => old[k] !== figures[k]))
      await tx.fuelRecord.update({ where: { id }, data: figures })
  }
  if (truck.currentMileage !== currentMileage)
    await tx.truck.update({ where: { id: truckId }, data: { currentMileage } })
}
