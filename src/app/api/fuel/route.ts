import { NextRequest, NextResponse } from 'next/server'
import { getAppSession } from '@/lib/session'
import prisma from '@/lib/prisma'
import { withSerializableRetry } from '@/lib/serializable'
import { Prisma } from '@prisma/client'
import { fuelSchema } from '@/lib/fuel'

class FuelConflict extends Error {}

export async function GET() {
  try {
    if (!await getAppSession()) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    const fuelRecords = await prisma.fuelRecord.findMany({
      where: { voidedAt: null },
      include: { truck: { select: { registration: true, make: true, model: true } } },
      orderBy: { date: 'desc' },
    })
    return NextResponse.json({ fuelRecords: fuelRecords.map(record => ({
      ...record,
      // Legacy ratios have no verified full-to-full coverage.
      efficiencyKmpl: record.efficiencyDistance && record.efficiencyLiters
        ? record.efficiencyDistance / record.efficiencyLiters : null,
    })) })
  } catch (error) {
    console.error('Failed to fetch fuel records', error)
    return NextResponse.json({ error: 'Failed to fetch fuel records' }, { status: 500 })
  }
}

export async function POST(request: NextRequest) {
  try {
    const session = await getAppSession()
    if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    if (session.user.role === 'VIEWER') return NextResponse.json({ error: 'Your account has view-only access' }, { status: 403 })
    const parsed = fuelSchema.safeParse(await request.json().catch(() => null))
    if (!parsed.success) return NextResponse.json({ error: 'Invalid fuel record' }, { status: 400 })
    const input = parsed.data
    if (input.date > new Date() || input.odometerReading < input.previousOdometer) {
      return NextResponse.json({ error: 'Invalid date or odometer sequence' }, { status: 400 })
    }
    const fuelRecord = await withSerializableRetry(() => prisma.$transaction(async tx => {
      const truck = await tx.truck.findUnique({ where: { id: input.truckId } })
      if (!truck || truck.status !== 'ACTIVE') throw new FuelConflict('Select an active vehicle')
      if (input.previousOdometer !== truck.currentMileage) throw new FuelConflict('Mileage changed. Refresh the vehicle and try again.')
      const latest = await tx.fuelRecord.findFirst({ where: { truckId: truck.id, voidedAt: null }, orderBy: { date: 'desc' } })
      if (latest && input.date <= latest.date) throw new FuelConflict('Fuel entries must follow the latest recorded date')
      let efficiencyDistance: number | null = null
      let efficiencyLiters: number | null = null
      if (input.fullTank) {
        const baseline = await tx.fuelRecord.findFirst({
          where: { truckId: truck.id, fullTank: true, voidedAt: null }, orderBy: { date: 'desc' },
        })
        if (baseline) {
          const partial = await tx.fuelRecord.aggregate({
            where: { truckId: truck.id, voidedAt: null, date: { gt: baseline.date } }, _sum: { liters: true },
          })
          const distance = input.odometerReading - baseline.odometerReading
          if (distance > 0) {
            efficiencyDistance = distance
            efficiencyLiters = (partial._sum.liters ?? 0) + input.liters
          }
        }
      }
      const updated = await tx.truck.updateMany({
        where: { id: truck.id, currentMileage: input.previousOdometer },
        data: { currentMileage: input.odometerReading },
      })
      if (updated.count !== 1) throw new FuelConflict('Mileage changed. Refresh and try again.')
      return tx.fuelRecord.create({
        data: {
          ...input,
          previousOdometer: truck.currentMileage,
          totalCost: Math.round(input.liters * input.costPerLiter * 100) / 100,
          distanceCovered: input.odometerReading - truck.currentMileage,
          efficiencyDistance, efficiencyLiters,
          efficiencyKmpl: efficiencyDistance && efficiencyLiters ? efficiencyDistance / efficiencyLiters : null,
        },
      })
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable }))
    return NextResponse.json({ success: true, fuelRecordId: fuelRecord.id }, { status: 201 })
  } catch (error) {
    if (error instanceof FuelConflict) return NextResponse.json({ error: error.message }, { status: 409 })
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2034') {
      return NextResponse.json({ error: 'Another entry changed this vehicle. Refresh and retry.' }, { status: 409 })
    }
    console.error('Failed to create fuel record', error)
    return NextResponse.json({ error: 'Failed to create fuel record' }, { status: 500 })
  }
}
