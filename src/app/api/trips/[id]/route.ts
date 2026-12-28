import { NextRequest, NextResponse } from 'next/server'
import { Prisma } from '@prisma/client'
import prisma from '@/lib/prisma'
import { getAppSession } from '@/lib/session'
import { firstProblem, fromDay, ksh, tripPrice, tripUpdateSchema } from '@/lib/income'
import { Conflict, SIGNED_OUT, checkTruck, customerId, isManager, lockTrip } from '@/lib/trips'

// Corrects a trip, or adds what was not known when the truck left: the price, the delivery note.
export async function PUT(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await getAppSession()
    if (!session) return SIGNED_OUT()
    if (!isManager(session.user.role))
      return NextResponse.json({ error: 'Only fleet managers can change a trip.' }, { status: 403 })
    const parsed = tripUpdateSchema.safeParse(await request.json().catch(() => null))
    if (!parsed.success) return NextResponse.json(firstProblem(parsed.error), { status: 400 })
    const { customer, startedOn, deliveredOn, ...input } = parsed.data
    const price = tripPrice(input)
    const { id } = await params
    await prisma.$transaction(async (tx) => {
      const trip = await lockTrip(tx, id, session.user)
      const paid = trip.money!.paid
      if (paid > (price ?? 0))
        throw new Conflict(`${ksh(paid)} has already been paid for this trip, so the price cannot be ${price === null ? 'removed' : 'lower than that'}.`)
      if (input.truckId !== trip.truck.id) await checkTruck(tx, input.truckId)
      await tx.trip.update({
        where: { id },
        data: {
          ...input, price,
          customerId: await customerId(tx, customer),
          startedOn: fromDay(startedOn),
          deliveredOn: deliveredOn && fromDay(deliveredOn),
        },
      })
    })
    return NextResponse.json({ success: true })
  } catch (error) {
    if (error instanceof Conflict) return NextResponse.json({ error: error.message }, { status: 409 })
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2003')
      return NextResponse.json({ error: 'That driver is no longer on the list. Refresh and choose again.' }, { status: 409 })
    console.error('Failed to update trip', error)
    return NextResponse.json({ error: 'The trip was not changed. Please try again.' }, { status: 503 })
  }
}
