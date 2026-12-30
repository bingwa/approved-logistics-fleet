import { NextRequest, NextResponse } from 'next/server'
import { Prisma } from '@prisma/client'
import prisma from '@/lib/prisma'
import { getAppSession } from '@/lib/session'
import { firstProblem, tripCostSchema } from '@/lib/income'
import { Conflict, SIGNED_OUT, VIEW_ONLY, lockTrip } from '@/lib/trips'

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  let own = { id: '', enteredById: '' }
  try {
    const session = await getAppSession()
    if (!session) return SIGNED_OUT()
    if (session.user.role === 'VIEWER') return VIEW_ONLY()
    const parsed = tripCostSchema.safeParse(await request.json().catch(() => null))
    if (!parsed.success) return NextResponse.json(firstProblem(parsed.error), { status: 400 })
    const tripId = (await params).id
    own = { id: parsed.data.id ?? '', enteredById: session.user.id }
    await prisma.$transaction(async (tx) => {
      await lockTrip(tx, tripId, session.user)
      await tx.tripCost.create({ data: { ...parsed.data, tripId, enteredById: session.user.id } })
    })
    return NextResponse.json({ success: true }, { status: 201 })
  } catch (error) {
    if (error instanceof Conflict) return NextResponse.json({ error: error.message }, { status: 409 })
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002'
      && await prisma.tripCost.count({ where: own }).catch(() => 0)) return NextResponse.json({ success: true }, { status: 201 })
    console.error('Failed to save trip cost', error)
    return NextResponse.json({ error: 'The cost was not saved. Please try again.' }, { status: 503 })
  }
}
