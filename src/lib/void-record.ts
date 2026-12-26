import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import prisma from '@/lib/prisma'
import { getAppSession } from '@/lib/session'
import { lockVehicle } from '@/lib/vehicle-lock'

export type VoidKind = 'fuel' | 'maintenance' | 'compliance'

const reasonSchema = z.object({
  reason: z.string().trim().min(5, 'Give a reason of at least 5 characters').max(500, 'Keep the reason under 500 characters'),
}).strict()

class VoidConflict extends Error {}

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
    const stamp = { voidedAt: new Date(), voidReason: parsed.data.reason, voidedById: session.user.id }

    if (kind === 'fuel') {
      await prisma.$transaction(async (tx) => {
        const target = await tx.fuelRecord.findUnique({ where: { id }, select: { truckId: true } })
        if (target) await lockVehicle(tx, target.truckId)
        const record = await tx.fuelRecord.findUnique({ where: { id } })
        if (!record || record.voidedAt) throw new VoidConflict('This fill-up was not found or is already void')
        // Every fill's odometer anchors the next one, so only the latest fill can be undone.
        const latest = await tx.fuelRecord.findFirst({
          where: { truckId: record.truckId, voidedAt: null },
          orderBy: { date: 'desc' },
        })
        if (latest?.id !== record.id)
          throw new VoidConflict('Only the most recent fill-up for a vehicle can be voided, because later fills depend on its odometer reading')
        const rolled = await tx.truck.updateMany({
          where: { id: record.truckId, currentMileage: record.odometerReading },
          data: { currentMileage: record.previousOdometer },
        })
        if (rolled.count !== 1) throw new VoidConflict('The vehicle odometer changed since this fill-up. Refresh and try again')
        await tx.fuelRecord.update({ where: { id }, data: stamp })
      })
    } else if (kind === 'maintenance') {
      const res = await prisma.maintenanceRecord.updateMany({ where: { id, voidedAt: null }, data: stamp })
      if (!res.count) throw new VoidConflict('This service record was not found or is already void')
    } else {
      const res = await prisma.complianceDocument.updateMany({ where: { id, voidedAt: null }, data: stamp })
      if (!res.count) throw new VoidConflict('This document was not found or is already void')
    }
    return NextResponse.json({ success: true })
  } catch (error) {
    if (error instanceof VoidConflict) return NextResponse.json({ error: error.message }, { status: 409 })
    console.error('Failed to void record', error)
    return NextResponse.json({ error: 'Could not void this record. Please try again.' }, { status: 503 })
  }
}
