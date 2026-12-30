import { randomUUID } from 'node:crypto'
import { NextRequest, NextResponse } from 'next/server'
import { Prisma } from '@prisma/client'
import prisma from '@/lib/prisma'
import { getAppSession } from '@/lib/session'
import { firstProblem, fromDay, nairobiDay, takingSchema, takingState } from '@/lib/income'
import { Conflict, SIGNED_OUT, isManager } from '@/lib/trips'
import { vehiclePhotoUrl } from '@/lib/truck-validation'

export const dynamic = 'force-dynamic'
const MANAGERS_ONLY = () => NextResponse.json({ error: 'Only fleet managers can see and record daily takings.' }, { status: 403 })

// One day: every matatu that could have worked, with what it handed over or nothing yet.
export async function GET(request: NextRequest) {
  try {
    const session = await getAppSession()
    if (!session) return SIGNED_OUT()
    if (!isManager(session.user.role)) return MANAGERS_ONLY()
    const asked = request.nextUrl.searchParams.get('day') || nairobiDay()
    if (!/^\d{4}-\d{2}-\d{2}$/.test(asked) || Number.isNaN(fromDay(asked).getTime()) || asked > nairobiDay())
      return NextResponse.json({ error: 'Choose a day up to today.' }, { status: 400 })
    const day = fromDay(asked)
    const from = new Date(asked + 'T00:00:00+03:00'), to = new Date(from.getTime() + 86400000)
    const [vehicles, drivers, crews] = await Promise.all([
      prisma.truck.findMany({
        where: {
          vehicleType: 'MATATU',
          OR: [{ status: { in: ['ACTIVE', 'MAINTENANCE'] } }, { takings: { some: { day, voidedAt: null } } }],
        },
        select: {
          id: true, registration: true, make: true, model: true, status: true,
          photo: { select: { updatedAt: true } },
          takingsTerms: { select: { basis: true, dailyTarget: true, crewBuysFuel: true } },
          takings: { where: { day, voidedAt: null }, include: { driver: { select: { fullName: true } }, enteredBy: { select: { name: true, email: true } } } },
          // Who had it that day, to suggest as the driver.
          assignments: { where: { startedAt: { lt: to }, OR: [{ endedAt: null }, { endedAt: { gte: from } }] }, select: { driverId: true } },
        },
        orderBy: { registration: 'asc' },
      }),
      prisma.driverProfile.findMany({ select: { id: true, fullName: true }, orderBy: { fullName: 'asc' } }),
      // The latest conductor on each matatu.
      prisma.dailyTaking.findMany({
        where: { voidedAt: null, conductor: { not: null } }, distinct: ['truckId'], orderBy: [{ truckId: 'asc' }, { day: 'desc' }],
        select: { truckId: true, conductor: true },
      }),
    ])
    const conductorOf = new Map(crews.map((c) => [c.truckId, c.conductor]))
    return NextResponse.json({
      day: asked,
      drivers,
      vehicles: vehicles.map(({ takingsTerms: terms, takings: [taking], assignments, photo, ...vehicle }) => ({
        ...vehicle,
        photoUrl: vehiclePhotoUrl(vehicle.id, photo) ?? null,
        terms: terms && { ...terms, dailyTarget: terms.dailyTarget === null ? null : Number(terms.dailyTarget) },
        suggestedDriverId: assignments.length === 1 ? assignments[0].driverId : null,
        lastConductor: conductorOf.get(vehicle.id) ?? null,
        taking: taking ? showTaking(taking) : null,
      })),
    })
  } catch (error) {
    console.error('Failed to load takings', error)
    return NextResponse.json({ error: 'Daily takings could not be loaded. Please try again.' }, { status: 503 })
  }
}

type Row = Prisma.DailyTakingGetPayload<{ include: { driver: { select: { fullName: true } }; enteredBy: { select: { name: true; email: true } } } }>
function showTaking(t: Row) {
  const money = { target: t.target === null ? null : Number(t.target), amount: Number(t.amount), crewPay: Number(t.crewPay), fees: Number(t.fees) }
  return {
    id: t.id, worked: t.worked, basis: t.basis, crewBuysFuel: t.crewBuysFuel, ...money,
    state: takingState({ ...t, ...money }),
    driverName: t.driver?.fullName ?? null, conductor: t.conductor, reason: t.reason, note: t.note,
    enteredByName: t.enteredBy?.name || t.enteredBy?.email || null,
  }
}

export async function POST(request: NextRequest) {
  let id = '', userId = ''
  try {
    const session = await getAppSession()
    if (!session) return SIGNED_OUT()
    if (!isManager(session.user.role)) return MANAGERS_ONLY()
    const body = await request.json().catch(() => null)
    const truck = typeof body?.truckId === 'string'
      ? await prisma.truck.findUnique({ where: { id: body.truckId }, select: { vehicleType: true, status: true, takingsTerms: true } }) : null
    if (!truck || truck.status === 'DECOMMISSIONED') throw new Conflict('This matatu is no longer in the fleet. Refresh the list.')
    if (truck.vehicleType !== 'MATATU') throw new Conflict('Daily takings are for matatus. Record a truck under Trips.')
    const terms = truck.takingsTerms
    if (!terms) throw new Conflict('First set how this matatu hands over its money.')
    const parsed = takingSchema(terms.basis).safeParse(body)
    if (!parsed.success) return NextResponse.json(firstProblem(parsed.error), { status: 400 })
    id = parsed.data.id ?? randomUUID()
    userId = session.user.id
    await prisma.dailyTaking.create({
      data: {
        ...parsed.data, id, day: fromDay(parsed.data.day), enteredById: userId,
        // Copied, so changing the terms later never rewrites this day.
        basis: terms.basis, crewBuysFuel: terms.crewBuysFuel,
      },
    })
    return NextResponse.json({ success: true }, { status: 201 })
  } catch (error) {
    if (error instanceof Conflict) return NextResponse.json({ error: error.message }, { status: 409 })
    if (error instanceof Prisma.PrismaClientKnownRequestError) {
      if (error.code === 'P2002')
        return await prisma.dailyTaking.count({ where: { id, enteredById: userId } }).catch(() => 0)
          ? NextResponse.json({ success: true }, { status: 201 })
          : NextResponse.json({ error: 'This matatu already has takings for that day. Refresh to see them. To correct them, void them first.' }, { status: 409 })
      if (error.code === 'P2003')
        return NextResponse.json({ error: 'That driver is no longer on the list. Refresh and choose again.' }, { status: 409 })
    }
    console.error('Failed to save takings', error)
    return NextResponse.json({ error: 'The takings were not saved. Please try again.' }, { status: 503 })
  }
}
