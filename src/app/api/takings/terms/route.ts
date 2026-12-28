import { NextRequest, NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import { getAppSession } from '@/lib/session'
import { firstProblem, termsSchema } from '@/lib/income'
import { Conflict, SIGNED_OUT, isManager } from '@/lib/trips'

// How a matatu hands over its money, from now on. Days already recorded keep the terms they had.
export async function PUT(request: NextRequest) {
  try {
    const session = await getAppSession()
    if (!session) return SIGNED_OUT()
    if (!isManager(session.user.role))
      return NextResponse.json({ error: 'Only fleet managers can change this.' }, { status: 403 })
    const parsed = termsSchema.safeParse(await request.json().catch(() => null))
    if (!parsed.success) return NextResponse.json(firstProblem(parsed.error), { status: 400 })
    const { truckId, forOthers, ...terms } = parsed.data
    const others = await prisma.$transaction(async (tx) => {
      const truck = await tx.truck.findUnique({ where: { id: truckId }, select: { vehicleType: true } })
      if (truck?.vehicleType !== 'MATATU') throw new Conflict('This matatu was not found. Refresh the list.')
      await tx.takingsTerms.upsert({ where: { truckId }, create: { truckId, ...terms }, update: terms })
      if (!forOthers) return 0
      return tx.$executeRaw`
        INSERT INTO "takings_terms" ("truckId", "basis", "dailyTarget", "crewBuysFuel", "updatedAt")
        SELECT "id", ${terms.basis}::"TakingsBasis", ${terms.dailyTarget}::decimal, ${terms.crewBuysFuel}, now() FROM "trucks"
        WHERE "vehicleType" = 'MATATU' AND "status" <> 'DECOMMISSIONED'
        ON CONFLICT ("truckId") DO NOTHING`
    })
    return NextResponse.json({ success: true, others })
  } catch (error) {
    if (error instanceof Conflict) return NextResponse.json({ error: error.message }, { status: 409 })
    console.error('Failed to save takings terms', error)
    return NextResponse.json({ error: 'This was not saved. Please try again.' }, { status: 503 })
  }
}
