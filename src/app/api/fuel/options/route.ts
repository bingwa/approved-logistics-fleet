import { NextResponse } from 'next/server'
import { getAppSession } from '@/lib/session'
import { FLEET_ID } from '@/lib/fleet-profile'
import prisma from '@/lib/prisma'

export const dynamic = 'force-dynamic'
const YEAR = 365 * 86400000

// What the fill-up form offers: who could have been driving, stations used before, and whether
// this fleet has a tank of its own. Drivers log their own fill-ups, so they get no list of others.
export async function GET() {
  try {
    const session = await getAppSession()
    if (!session) return NextResponse.json({ error: 'Your session has ended. Sign in again to continue.' }, { status: 401 })
    if (session.user.role === 'VIEWER')
      return NextResponse.json({ error: 'Your account is view-only. Ask a fleet manager to record this.' }, { status: 403 })
    const [fleet, stations, drivers] = await Promise.all([
      prisma.fleetProfile.findUnique({ where: { id: FLEET_ID }, select: { ownFuelTank: true } }),
      prisma.fuelRecord.groupBy({
        by: ['stationName'], where: { voidedAt: null, stationName: { not: null } },
        _count: { stationName: true }, orderBy: { _count: { stationName: 'desc' } }, take: 30,
      }),
      session.user.role === 'DRIVER' ? [] : prisma.driverProfile.findMany({
        select: {
          id: true, fullName: true,
          assignments: {
            where: { OR: [{ endedAt: null }, { endedAt: { gte: new Date(Date.now() - YEAR) } }] },
            select: { truckId: true, startedAt: true, endedAt: true },
          },
        },
        orderBy: { fullName: 'asc' },
      }),
    ])
    return NextResponse.json({
      ownFuelTank: fleet?.ownFuelTank ?? false,
      stations: stations.map((s) => s.stationName),
      drivers,
    })
  } catch (error) {
    console.error('Failed to load fill-up choices', error)
    return NextResponse.json({ error: 'The fill-up form could not be loaded. Please try again.' }, { status: 503 })
  }
}
