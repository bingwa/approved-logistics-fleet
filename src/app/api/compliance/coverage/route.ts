import { NextResponse } from 'next/server'
import { getAppSession } from '@/lib/session'
import prisma from '@/lib/prisma'
import { fleetCoverage } from '@/lib/compliance'

export const dynamic = 'force-dynamic'
export const revalidate = 0

// Per-vehicle compliance coverage: one status per vehicle, one cell per required document.
export async function GET() {
  try {
    if (!await getAppSession()) return NextResponse.json({ error: 'Your session has ended. Sign in again to continue.' }, { status: 401 })
    const [vehicles, documents] = await Promise.all([
      prisma.truck.findMany({
        where: { status: { not: 'DECOMMISSIONED' } },
        select: { id: true, registration: true, make: true, model: true, vehicleType: true },
      }),
      prisma.complianceDocument.findMany({
        where: { voidedAt: null },
        select: { id: true, truckId: true, documentType: true, issueDate: true, expiryDate: true, createdAt: true },
      }),
    ])
    return NextResponse.json(fleetCoverage(vehicles, documents))
  } catch (error) {
    console.error('Failed to compute compliance coverage', error)
    return NextResponse.json({ error: 'Could not load compliance coverage. Please try again.' }, { status: 503 })
  }
}
