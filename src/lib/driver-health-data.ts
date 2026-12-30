import type { Prisma } from '@prisma/client'
import prisma from '@/lib/prisma'
import { DRIVER_DAYS, driverHealth, measuredTanks, type DriverHealth } from '@/lib/driver-health'

// The last year of fill-ups, with what both vehicle and driver health need from them.
export const loadFills = (truck?: Prisma.TruckWhereInput) =>
  prisma.fuelRecord.findMany({
    where: { voidedAt: null, date: { gte: new Date(Date.now() - DRIVER_DAYS * 86400000) }, truck },
    select: {
      id: true, truckId: true, driverId: true, date: true, odometerReading: true, liters: true, costPerLiter: true, totalCost: true, distanceCovered: true,
      fullTank: true, efficiencyDistance: true, efficiencyLiters: true, review: { select: { outcome: true } },
    },
  })

// Loads what is needed to say how these drivers are doing. Fill-ups by everyone on the same
// vehicles are read too, since they are what a driver is compared with; pass them if already loaded.
export async function loadDriverHealth(where: Prisma.DriverProfileWhereInput, loaded?: Promise<Awaited<ReturnType<typeof loadFills>>>): Promise<Map<string, DriverHealth>> {
  const since = new Date(Date.now() - DRIVER_DAYS * 86400000)
  const one = { fuelRecords: { some: { driver: where } } } satisfies Prisma.TruckWhereInput
  const [drivers, trucks, fills, reviews] = await Promise.all([
    prisma.driverProfile.findMany({
      where,
      select: {
        id: true, licenseClass: true, licenseExpiry: true, status: true, assignedTruckId: true,
        assignments: { select: { truckId: true }, orderBy: { startedAt: 'desc' } },
      },
    }),
    prisma.truck.findMany({
      where: { OR: [one, { drivers: { some: where } }, { assignments: { some: { driver: where } } }] },
      select: { id: true, registration: true, vehicleType: true },
    }),
    loaded ?? loadFills(one),
    prisma.entryReview.findMany({
      where: { fuelRecord: { driver: where }, OR: [{ outcome: null }, { createdAt: { gte: since } }] },
      select: { outcome: true, fuelRecord: { select: { driverId: true, date: true } } },
    }),
  ])
  const vehicles = new Map(trucks.map((t) => [t.id, t]))
  const all = fills.map(({ review, ...f }) => ({ ...f, questioned: !!review && review.outcome === null }))
  const tanks = measuredTanks(all)
  const today = new Date()
  return new Map(drivers.map(({ assignments, ...d }) => [d.id, driverHealth({
    driver: { ...d, past: assignments.map((a) => a.truckId) },
    vehicles,
    fills: all.filter((f) => f.driverId === d.id),
    tanks,
    reviews: reviews.filter((r) => r.fuelRecord!.driverId === d.id).map((r) => ({ outcome: r.outcome, date: r.fuelRecord!.date })),
  }, today)]))
}
