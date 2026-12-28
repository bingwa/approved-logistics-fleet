import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import prisma from '@/lib/prisma'
import { getAppSession } from '@/lib/session'
import { measureChain, openChain, saveChain } from '@/lib/fuel-chain'
import { ksh } from '@/lib/income'
import { Conflict, lockTrip } from '@/lib/trips'

export type VoidKind = 'fuel' | 'maintenance' | 'compliance' | 'trips' | 'trip-costs' | 'trip-payments' | 'takings'

const reasonSchema = z.object({
  reason: z.string().trim().min(5, 'Give a reason of at least 5 characters').max(500, 'Keep the reason under 500 characters'),
}).strict()

// Voiding keeps the record for audit (who, when, why) and removes it from every list,
// figure and alert. Only fleet managers and administrators may void.
export async function voidRecord(request: NextRequest, kind: VoidKind, id: string) {
  try {
    const session = await getAppSession()
    if (!session) return NextResponse.json({ error: 'Your session has ended. Sign in again to continue.' }, { status: 401 })
    if (!['ADMIN', 'MANAGER'].includes(session.user.role))
      return NextResponse.json({ error: 'Only fleet managers can void records' }, { status: 403 })
    const parsed = reasonSchema.safeParse(await request.json().catch(() => null))
    if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0].message }, { status: 400 })
    const now = new Date()
    const stamp = { voidedAt: now, voidReason: parsed.data.reason, voidedById: session.user.id }
    // Voiding settles any question about the entry, so it leaves the review list.
    const settled = { outcome: 'VOIDED' as const, reviewedAt: now, reviewedById: session.user.id }

    if (kind === 'fuel') {
      await prisma.$transaction(async (tx) => {
        const target = await tx.fuelRecord.findUnique({ where: { id }, select: { truckId: true } })
        const truck = target && await openChain(tx, target.truckId)
        if (!truck?.fills.some((f) => f.id === id)) throw new Conflict('This fill-up was not found or is already void')
        await tx.fuelRecord.update({ where: { id }, data: stamp })
        await tx.entryReview.updateMany({ where: { fuelRecordId: id }, data: settled })
        // The fill-ups after it are measured again from the one before it.
        const { rows, currentMileage } = measureChain(truck, truck.fills.filter((f) => f.id !== id))
        await saveChain(tx, target!.truckId, truck, rows, currentMileage)
      })
    } else if (kind === 'maintenance') {
      const [res] = await prisma.$transaction([
        prisma.maintenanceRecord.updateMany({ where: { id, voidedAt: null }, data: stamp }),
        prisma.entryReview.updateMany({
          where: { maintenanceRecordId: id, OR: [{ outcome: null }, { outcome: 'CONFIRMED' }] }, data: settled,
        }),
      ])
      if (!res.count) throw new Conflict('This service record was not found or is already void')
    } else if (kind === 'trips') {
      await prisma.$transaction(async (tx) => {
        const { money } = await lockTrip(tx, id, session.user)
        // Money that was really received must not disappear with the trip.
        if (money!.paid)
          throw new Conflict(`${ksh(money!.paid)} has been paid for this trip. Void those payments first.`)
        await tx.trip.update({ where: { id }, data: stamp })
      })
    } else if (kind === 'trip-costs' || kind === 'trip-payments') {
      const where = { id, voidedAt: null, trip: { voidedAt: null } }
      const res = kind === 'trip-costs'
        ? await prisma.tripCost.updateMany({ where, data: stamp })
        : await prisma.tripPayment.updateMany({ where, data: stamp })
      if (!res.count) throw new Conflict(`This ${kind === 'trip-costs' ? 'cost' : 'payment'} was not found or is already void`)
    } else if (kind === 'takings') {
      const res = await prisma.dailyTaking.updateMany({ where: { id, voidedAt: null }, data: stamp })
      if (!res.count) throw new Conflict('These takings were not found or are already void')
    } else {
      const res = await prisma.complianceDocument.updateMany({ where: { id, voidedAt: null }, data: stamp })
      if (!res.count) throw new Conflict('This document was not found or is already void')
    }
    return NextResponse.json({ success: true })
  } catch (error) {
    if (error instanceof Conflict) return NextResponse.json({ error: error.message }, { status: 409 })
    console.error('Failed to void record', error)
    return NextResponse.json({ error: 'Could not void this record. Please try again.' }, { status: 503 })
  }
}
