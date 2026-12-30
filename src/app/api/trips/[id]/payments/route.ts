import { NextRequest, NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import { getAppSession } from '@/lib/session'
import { firstProblem, fromDay, ksh, tripPaymentSchema } from '@/lib/income'
import { Conflict, SIGNED_OUT, isManager, lockTrip } from '@/lib/trips'

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await getAppSession()
    if (!session) return SIGNED_OUT()
    if (!isManager(session.user.role))
      return NextResponse.json({ error: 'Only fleet managers can record payments.' }, { status: 403 })
    const parsed = tripPaymentSchema.safeParse(await request.json().catch(() => null))
    if (!parsed.success) return NextResponse.json(firstProblem(parsed.error), { status: 400 })
    const { paidOn, ...payment } = parsed.data
    const tripId = (await params).id
    await prisma.$transaction(async (tx) => {
      const { money } = await lockTrip(tx, tripId, session.user)
      // Sent again after a lost connection: it is already counted, so it must not be refused as too much.
      if (payment.id && await tx.tripPayment.count({ where: { id: payment.id, tripId, enteredById: session.user.id } })) return
      if (money!.left === null) throw new Conflict('Add the agreed price first, so the app can tell what is left to pay.')
      if (payment.amount > money!.left)
        throw new Conflict(money!.left > 0 ? `Only ${ksh(money!.left)} is left to pay on this trip. Check the amount, or correct the price.` : 'This trip is already paid in full.')
      await tx.tripPayment.create({ data: { ...payment, paidOn: fromDay(paidOn), tripId, enteredById: session.user.id } })
    })
    return NextResponse.json({ success: true }, { status: 201 })
  } catch (error) {
    if (error instanceof Conflict) return NextResponse.json({ error: error.message }, { status: 409 })
    console.error('Failed to save trip payment', error)
    return NextResponse.json({ error: 'The payment was not saved. Please try again.' }, { status: 503 })
  }
}
