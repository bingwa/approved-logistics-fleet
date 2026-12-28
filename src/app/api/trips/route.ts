import { randomUUID } from 'node:crypto'
import { NextRequest, NextResponse } from 'next/server'
import { Prisma } from '@prisma/client'
import prisma from '@/lib/prisma'
import { getAppSession } from '@/lib/session'
import { firstProblem, fromDay, tripPrice, tripSchema } from '@/lib/income'
import { Conflict, SIGNED_OUT, VIEW_ONLY, checkTruck, customerId, isManager, showTrip, tripInclude, tripsFor } from '@/lib/trips'

export const dynamic = 'force-dynamic'

export async function GET() {
  try {
    const session = await getAppSession()
    if (!session) return SIGNED_OUT()
    const trips = await prisma.trip.findMany({
      where: tripsFor(session.user), include: tripInclude, orderBy: [{ startedOn: 'desc' }, { createdAt: 'desc' }],
    })
    return NextResponse.json({ trips: trips.map((t) => showTrip(t, session.user)) })
  } catch (error) {
    console.error('Failed to load trips', error)
    return NextResponse.json({ error: 'Trips could not be loaded. Please try again.' }, { status: 503 })
  }
}

export async function POST(request: NextRequest) {
  let id = '', userId = ''
  try {
    const session = await getAppSession()
    if (!session) return SIGNED_OUT()
    if (session.user.role === 'VIEWER') return VIEW_ONLY()
    const parsed = tripSchema.safeParse(await request.json().catch(() => null))
    if (!parsed.success) return NextResponse.json(firstProblem(parsed.error), { status: 400 })
    const { customer, costs, startedOn, deliveredOn, ...trip } = parsed.data
    const manager = isManager(session.user.role)
    if (!manager && trip.rate !== null)
      return NextResponse.json({ error: 'Only fleet managers can set the price of a trip.' }, { status: 403 })
    id = trip.id ?? randomUUID()
    userId = session.user.id
    // A driver's own account can only ever log that driver.
    const driverId = session.user.role === 'DRIVER'
      ? (await prisma.driverProfile.findUnique({ where: { userId }, select: { id: true } }))?.id ?? null
      : trip.driverId
    await prisma.$transaction(async (tx) => {
      await checkTruck(tx, trip.truckId)
      await tx.trip.create({
        data: {
          ...trip, id, driverId,
          customerId: await customerId(tx, customer),
          startedOn: fromDay(startedOn),
          deliveredOn: deliveredOn && fromDay(deliveredOn),
          price: tripPrice(trip),
          enteredById: userId,
          costs: { create: costs.map((c) => ({ ...c, enteredById: userId })) },
        },
      })
    })
    return NextResponse.json({ success: true, tripId: id }, { status: 201 })
  } catch (error) {
    if (error instanceof Conflict) return NextResponse.json({ error: error.message }, { status: 409 })
    if (error instanceof Prisma.PrismaClientKnownRequestError) {
      // The same form sent twice: the first one was saved, only its answer was lost.
      if (error.code === 'P2002' && await prisma.trip.count({ where: { id, enteredById: userId } }).catch(() => 0))
        return NextResponse.json({ success: true, tripId: id }, { status: 201 })
      if (error.code === 'P2003')
        return NextResponse.json({ error: 'That driver is no longer on the list. Refresh and choose again.' }, { status: 409 })
    }
    console.error('Failed to save trip', error)
    return NextResponse.json({ error: 'The trip was not saved. Please try again.' }, { status: 503 })
  }
}
