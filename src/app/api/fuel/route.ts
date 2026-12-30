import { randomUUID } from 'node:crypto'
import { NextRequest, NextResponse } from 'next/server'
import { Prisma } from '@prisma/client'
import { getAppSession } from '@/lib/session'
import prisma from '@/lib/prisma'
import { fuelSchema } from '@/lib/fuel'
import { CONFIRM_FIRST, fuelChecks, unconfirmed, type EntryCheck } from '@/lib/entry-checks'
import { measureChain, openChain, readingProblem, saveChain } from '@/lib/fuel-chain'

class FuelConflict extends Error {}
const isManager = (role: string) => ['ADMIN', 'MANAGER'].includes(role)

export async function GET() {
  try {
    const session = await getAppSession()
    if (!session) return NextResponse.json({ error: 'Your session has ended. Sign in again to continue.' }, { status: 401 })
    const fuelRecords = await prisma.fuelRecord.findMany({
      where: { voidedAt: null },
      include: {
        truck: { select: { registration: true, make: true, model: true } },
        driver: { select: { id: true, fullName: true, userId: true } },
        enteredBy: { select: { name: true, email: true } },
        // What was questioned when it was saved is for managers.
        review: isManager(session.user.role) ? { select: { outcome: true, checks: true } } : false,
      },
      orderBy: { date: 'desc' },
    })
    // Drivers see their own name on a fill-up, not who else was driving or entering records.
    const own = session.user.role === 'DRIVER'
    return NextResponse.json({ fuelRecords: fuelRecords.map(({ driver, driverId, enteredBy, enteredById, ...record }) => {
      const shown = !own || driver?.userId === session.user.id
      return {
        ...record,
        driverId: shown ? driverId : null,
        driverName: shown ? driver?.fullName ?? null : null,
        enteredByName: !own || enteredById === session.user.id ? enteredBy?.name || enteredBy?.email || null : null,
        // Legacy ratios have no verified full-to-full coverage.
        efficiencyKmpl: record.efficiencyDistance && record.efficiencyLiters
          ? record.efficiencyDistance / record.efficiencyLiters : null,
      }
    }) })
  } catch (error) {
    console.error('Failed to fetch fuel records', error)
    return NextResponse.json({ error: 'Fuel records could not be loaded. Please try again.' }, { status: 500 })
  }
}

// With ?check=1 nothing is saved: the form asks what looks unlikely before the last step.
export async function POST(request: NextRequest) {
  try {
    const session = await getAppSession()
    if (!session) return NextResponse.json({ error: 'Your session has ended. Sign in again to continue.' }, { status: 401 })
    if (session.user.role === 'VIEWER') return NextResponse.json({ error: 'Your account is view-only. Ask a fleet manager to record this.' }, { status: 403 })
    const parsed = fuelSchema.safeParse(await request.json().catch(() => null))
    if (!parsed.success) {
      const tooBig = parsed.error.issues.find(i => i.code === 'too_big' && ['liters', 'costPerLiter'].includes(String(i.path[0])))
      return NextResponse.json({ error: tooBig?.message ?? 'Some fill-up details are missing or not valid. Check the form and try again.' }, { status: 400 })
    }
    const { confirmed, note, ...input } = parsed.data
    const checkOnly = request.nextUrl.searchParams.get('check') === '1'
    if (input.date > new Date())
      return NextResponse.json({ error: 'The fill-up date cannot be in the future.' }, { status: 400 })
    // A driver's own account can only ever log that driver.
    const [driverId, sameReceipt] = await Promise.all([
      session.user.role === 'DRIVER'
        ? prisma.driverProfile.findUnique({ where: { userId: session.user.id }, select: { id: true } }).then(d => d?.id ?? null)
        : input.driverId ?? null,
      input.receiptNumber
        ? prisma.fuelRecord.findMany({
            where: { voidedAt: null, source: input.source, receiptNumber: { equals: input.receiptNumber, mode: 'insensitive' } },
            select: { date: true, liters: true, stationName: true, truck: { select: { registration: true } } },
            orderBy: { date: 'desc' }, take: 20,
          })
        : [],
    ])
    const id = randomUUID()
    const checks = await prisma.$transaction(async tx => {
      const truck = await openChain(tx, input.truckId)
      if (!truck || truck.status !== 'ACTIVE') throw new FuelConflict('Choose a vehicle that is on the road. This one is in maintenance or retired.')
      const problem = readingProblem(truck, truck.fills, input.date, input.odometerReading)
      if (problem) throw new FuelConflict(problem)
      const { rows, currentMileage } = measureChain(truck, [...truck.fills, { ...input, id }])
      const measured = rows.find(r => r.id === id)!
      const checks: EntryCheck[] = fuelChecks({
        vehicle: truck, fills: truck.fills, entry: input, kmpl: measured.efficiencyKmpl,
        sameReceipt: sameReceipt.map(({ truck: t, ...r }) => ({ ...r, registration: t.registration })),
      })
      if (checkOnly || unconfirmed(checks, confirmed)) return checks
      await tx.fuelRecord.create({
        data: {
          ...input,
          ...measured,
          // Each source keeps only the detail that belongs to it.
          stationName: input.source === 'STATION' ? input.stationName || null : null,
          attendantName: input.source === 'OWN_TANK' ? input.attendantName || null : null,
          driverId,
          enteredById: session.user.id,
          totalCost: Math.round(input.liters * input.costPerLiter * 100) / 100,
          review: checks.length ? { create: { checks, note: note || null } } : undefined,
        },
      })
      await saveChain(tx, input.truckId, truck, rows, currentMileage)
      return null
    })
    if (checks) return checkOnly ? NextResponse.json({ checks }) : NextResponse.json({ error: CONFIRM_FIRST, checks }, { status: 422 })
    return NextResponse.json({ success: true, fuelRecordId: id }, { status: 201 })
  } catch (error) {
    if (error instanceof FuelConflict) return NextResponse.json({ error: error.message }, { status: 409 })
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2003')
      return NextResponse.json({ error: 'That driver is no longer on the list. Refresh and choose again.' }, { status: 400 })
    console.error('Failed to create fuel record', error)
    return NextResponse.json({ error: 'The fill-up was not saved. Please try again.' }, { status: 500 })
  }
}
