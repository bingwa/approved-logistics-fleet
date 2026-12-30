import { NextResponse } from 'next/server'
import { getAppSession } from '@/lib/session'
import prisma from '@/lib/prisma'
import { fleetCoverage } from '@/lib/compliance'
import { serviceSchedule } from '@/lib/fleet-metrics'
import { HEALTH_DAYS, vehicleHealth } from '@/lib/vehicle-health'

export const dynamic = 'force-dynamic'

// The verdict on every vehicle with its main reason, for the fleet list. The vehicle page has the rest.
export async function GET() {
  try {
    const session = await getAppSession()
    if (!session) return NextResponse.json({ error: 'Your session has ended. Sign in again to continue.' }, { status: 401 })
    const inFleet = { truck: { status: { not: 'DECOMMISSIONED' as const } }, voidedAt: null }
    const [trucks, documents, fills, services] = await Promise.all([
      prisma.truck.findMany({
        where: { status: { not: 'DECOMMISSIONED' } },
        select: { id: true, registration: true, make: true, model: true, vehicleType: true, currentMileage: true, serviceIntervalKm: true },
      }),
      prisma.complianceDocument.findMany({
        where: inFleet, select: { id: true, truckId: true, documentType: true, issueDate: true, expiryDate: true, createdAt: true },
      }),
      prisma.fuelRecord.findMany({
        where: { ...inFleet, date: { gte: new Date(Date.now() - HEALTH_DAYS * 86400000) } },
        select: { truckId: true, date: true, liters: true, costPerLiter: true, totalCost: true, distanceCovered: true, efficiencyDistance: true, efficiencyLiters: true },
      }),
      // All of them: the next service can come from one logged long ago.
      prisma.maintenanceRecord.findMany({
        where: inFleet,
        select: {
          id: true, truckId: true, serviceDate: true, createdAt: true, serviceType: true, maintenanceCategory: true, status: true, workAreas: true,
          vendorName: true, laborCost: true, mileageAtService: true, nextServiceDue: true, nextServiceMileage: true, spareParts: { select: { totalPrice: true } },
        },
      }),
    ])
    const now = new Date()
    const group = <T extends { truckId: string }>(rows: T[]) => {
      const by = new Map<string, T[]>()
      for (const r of rows) by.set(r.truckId, [...(by.get(r.truckId) ?? []), r])
      return by
    }
    const fillsOf = group(fills), servicesOf = group(services)
    const cover = new Map(fleetCoverage(trucks, documents, now).vehicles.map((v) => [v.truckId, v.cells]))
    return NextResponse.json({
      vehicles: trucks.map((t) => {
        const own = servicesOf.get(t.id) ?? []
        const { verdict, findings } = vehicleHealth(
          { cells: cover.get(t.id)!, service: serviceSchedule([t], own, now).vehicles[0], fills: fillsOf.get(t.id) ?? [], services: own }, now)
        return { truckId: t.id, verdict, reason: verdict === 'GOOD' ? 'Nothing needs attention' : findings[0].title }
      }),
    })
  } catch (error) {
    console.error('Failed to work out vehicle health', error)
    return NextResponse.json({ error: 'Vehicle health could not be worked out. Please try again.' }, { status: 503 })
  }
}
