import { NextResponse } from 'next/server'
import type { Prisma } from '@prisma/client'
import { customerKey, toDay, tripMoney } from '@/lib/income'

export type Person = { id: string; role: string }
export const isManager = (role: string) => ['ADMIN', 'MANAGER'].includes(role)
export const SIGNED_OUT = () => NextResponse.json({ error: 'Your session has ended. Sign in again to continue.' }, { status: 401 })
export const VIEW_ONLY = () => NextResponse.json({ error: 'Your account is view-only. Ask a fleet manager to record this.' }, { status: 403 })
// Said to the person as it is, with a 409.
export class Conflict extends Error {}

// Drivers see the trips they drove or entered; everyone else sees them all.
export const tripsFor = (user: Person): Prisma.TripWhereInput => ({
  voidedAt: null,
  ...(user.role === 'DRIVER' ? { OR: [{ driver: { userId: user.id } }, { enteredById: user.id }] } : {}),
})

export const tripInclude = {
  truck: { select: { id: true, registration: true, make: true, model: true } },
  driver: { select: { id: true, fullName: true } },
  customer: { select: { name: true } },
  enteredBy: { select: { name: true, email: true } },
  costs: { where: { voidedAt: null }, select: { id: true, kind: true, amount: true, note: true, createdAt: true }, orderBy: { createdAt: 'asc' } },
  payments: {
    where: { voidedAt: null }, orderBy: [{ paidOn: 'asc' }, { createdAt: 'asc' }],
    select: { id: true, amount: true, paidOn: true, method: true, reference: true },
  },
} satisfies Prisma.TripInclude

// One trip as the pages read it. What it earns goes to fleet managers only.
export function showTrip(trip: Prisma.TripGetPayload<{ include: typeof tripInclude }>, user: Person) {
  const costs = trip.costs.map((c) => ({ ...c, amount: Number(c.amount) }))
  const payments = trip.payments.map((p) => ({ ...p, amount: Number(p.amount), paidOn: toDay(p.paidOn) }))
  const price = trip.price === null ? null : Number(trip.price)
  const { spent, ...money } = tripMoney({ price, costs, payments })
  return {
    id: trip.id,
    truck: trip.truck,
    driverId: trip.driverId,
    driverName: trip.driver?.fullName ?? null,
    customer: trip.customer?.name ?? null,
    startedOn: toDay(trip.startedOn),
    deliveredOn: trip.deliveredOn && toDay(trip.deliveredOn),
    origin: trip.origin,
    destination: trip.destination,
    distanceKm: trip.distanceKm,
    cargo: trip.cargo,
    tonnes: trip.tonnes === null ? null : Number(trip.tonnes),
    deliveryNote: trip.deliveryNote,
    notes: trip.notes,
    enteredByName: trip.enteredBy?.name || trip.enteredBy?.email || null,
    costs,
    spent,
    money: isManager(user.role)
      ? { priceBasis: trip.priceBasis, rate: trip.rate === null ? null : Number(trip.rate), price, payments, ...money }
      : null,
  }
}
export type TripRow = ReturnType<typeof showTrip>

// Anything that depends on what a trip is owed locks it first, so two people cannot both
// record the last payment, or void a trip while it is being paid.
export async function lockTrip(tx: Prisma.TransactionClient, id: string, user: Person) {
  await tx.$queryRaw`SELECT "id" FROM "trips" WHERE "id" = ${id} FOR UPDATE`
  const trip = await tx.trip.findFirst({ where: { id, ...tripsFor(user) }, include: tripInclude })
  if (!trip) throw new Conflict('This trip was not found. It may have been voided. Refresh the list.')
  return showTrip(trip, { ...user, role: 'ADMIN' })
}

export async function checkTruck(tx: Prisma.TransactionClient, truckId: string) {
  const truck = await tx.truck.findUnique({ where: { id: truckId }, select: { vehicleType: true, status: true } })
  if (!truck || truck.status === 'DECOMMISSIONED') throw new Conflict('This truck is no longer in the fleet. Choose another.')
  if (truck.vehicleType !== 'TRUCK') throw new Conflict('Trips are for trucks. Record a matatu under Daily takings.')
}

export async function customerId(tx: Prisma.TransactionClient, name: string | null) {
  if (!name) return null
  const nameKey = customerKey(name)
  return (await tx.customer.upsert({ where: { nameKey }, create: { name: name.replace(/\s+/g, ' '), nameKey }, update: {}, select: { id: true } })).id
}
