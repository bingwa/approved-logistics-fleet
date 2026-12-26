import { NextResponse } from 'next/server'
import type { Prisma } from '@prisma/client'
import { getAppSession } from '@/lib/session'
import prisma from '@/lib/prisma'

export const dynamic = 'force-dynamic'

const person = { select: { name: true, email: true } } as const
const truck = { select: { registration: true, vehicleType: true } } as const
const shown = {
  id: true, checks: true, note: true, outcome: true, createdAt: true, reviewedAt: true, reviewedBy: person,
  fuelRecord: { select: {
    id: true, date: true, liters: true, totalCost: true, odometerReading: true, stationName: true, source: true,
    receiptNumber: true, receiptUrl: true, voidReason: true, truck, enteredBy: person, driver: { select: { fullName: true } },
  } },
  maintenanceRecord: { select: {
    id: true, serviceDate: true, laborCost: true, mileageAtService: true, vendorName: true, description: true,
    receiptUrl: true, voidReason: true, truck, user: person, spareParts: { select: { totalPrice: true } },
  } },
} satisfies Prisma.EntryReviewSelect
const nameOf = (p: { name: string | null; email: string } | null) => p?.name || p?.email || null

// Entries saved with a warning: those still to check, and the last ones checked.
export async function GET() {
  try {
    const session = await getAppSession()
    if (!session) return NextResponse.json({ error: 'Your session has ended. Sign in again to continue.' }, { status: 401 })
    if (!['ADMIN', 'MANAGER'].includes(session.user.role))
      return NextResponse.json({ error: 'Only fleet managers can see the review list.' }, { status: 403 })
    const [open, checked] = await Promise.all([
      prisma.entryReview.findMany({ where: { outcome: null }, select: shown, orderBy: { createdAt: 'desc' } }),
      prisma.entryReview.findMany({ where: { outcome: { not: null } }, select: shown, orderBy: { reviewedAt: 'desc' }, take: 50 }),
    ])
    const row = ({ fuelRecord: f, maintenanceRecord: m, reviewedBy, ...r }: (typeof open)[number]) => {
      const record = (f ?? m)!
      return {
        ...r,
        reviewedByName: nameOf(reviewedBy),
        kind: f ? 'fuel' : 'maintenance',
        recordId: record.id,
        registration: record.truck.registration,
        vehicleType: record.truck.vehicleType,
        date: f ? f.date : m!.serviceDate,
        enteredByName: nameOf(f ? f.enteredBy : m!.user),
        driverName: f?.driver?.fullName ?? null,
        liters: f?.liters ?? null,
        odometer: f ? f.odometerReading : m!.mileageAtService,
        total: f ? f.totalCost : m!.laborCost + m!.spareParts.reduce((n, p) => n + p.totalPrice, 0),
        place: f ? (f.source === 'OWN_TANK' ? 'Our own tank' : f.stationName) : m!.vendorName,
        receiptNumber: f?.receiptNumber ?? null,
        receiptUrl: record.receiptUrl || null,
        voidReason: record.voidReason,
      }
    }
    return NextResponse.json({ open: open.map(row), checked: checked.map(row) })
  } catch (error) {
    console.error('Failed to load the review list', error)
    return NextResponse.json({ error: 'The review list could not be loaded. Please try again.' }, { status: 503 })
  }
}
