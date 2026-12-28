import { NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import { getAppSession } from '@/lib/session'
import { SIGNED_OUT, VIEW_ONLY } from '@/lib/trips'

export const dynamic = 'force-dynamic'
const YEAR = 365 * 86400000

// What the trip form offers: trucks, drivers, and the customers, places and loads used before.
// Drivers log their own trips, so they get no list of other drivers or of customers.
export async function GET() {
  try {
    const session = await getAppSession()
    if (!session) return SIGNED_OUT()
    if (session.user.role === 'VIEWER') return VIEW_ONLY()
    const own = session.user.role === 'DRIVER'
    const since = new Date(Date.now() - YEAR)
    const [trucks, drivers, customers, trips] = await Promise.all([
      prisma.truck.findMany({
        where: { vehicleType: 'TRUCK', status: { not: 'DECOMMISSIONED' } },
        select: { id: true, registration: true, make: true, model: true }, orderBy: { registration: 'asc' },
      }),
      own ? [] : prisma.driverProfile.findMany({
        select: {
          id: true, fullName: true,
          assignments: { where: { OR: [{ endedAt: null }, { endedAt: { gte: since } }] }, select: { truckId: true, startedAt: true, endedAt: true } },
        },
        orderBy: { fullName: 'asc' },
      }),
      own ? [] : prisma.customer.findMany({ where: { trips: { some: { voidedAt: null } } }, select: { name: true }, orderBy: { name: 'asc' } }),
      prisma.trip.findMany({
        where: { voidedAt: null }, orderBy: { startedOn: 'desc' }, take: 500,
        select: { origin: true, destination: true, distanceKm: true, cargo: true },
      }),
    ])
    const routes: typeof trips = []
    for (const t of trips)
      if (t.distanceKm && !routes.some((r) => r.origin === t.origin && r.destination === t.destination)) routes.push(t)
    return NextResponse.json({
      trucks, drivers,
      customers: customers.map((c) => c.name),
      places: [...new Set(trips.flatMap((t) => [t.origin, t.destination]))].sort(),
      cargo: [...new Set(trips.flatMap((t) => t.cargo ?? []))].sort(),
      routes: routes.map(({ origin, destination, distanceKm }) => ({ origin, destination, distanceKm })),
    })
  } catch (error) {
    console.error('Failed to load trip choices', error)
    return NextResponse.json({ error: 'The trip form could not be loaded. Please try again.' }, { status: 503 })
  }
}
