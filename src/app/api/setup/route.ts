import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import prisma from '@/lib/prisma'
import { getAppSession } from '@/lib/session'
import { fleetCoverage } from '@/lib/compliance'
import { FLEET_ID, SETUP_STEPS, fleetProfileSchema } from '@/lib/fleet-profile'

export const dynamic = 'force-dynamic'

async function requireManager() {
  const session = await getAppSession()
  if (!session)
    return NextResponse.json({ error: 'Your session has ended. Sign in again to continue.' }, { status: 401 })
  if (!['ADMIN', 'MANAGER'].includes(session.user.role))
    return NextResponse.json({ error: 'Only fleet managers can set up the fleet.' }, { status: 403 })
  return null
}

// Where setup stands. The counts come from the fleet's own records, so they stay true
// whether the work was done here or on the ordinary pages.
export async function GET() {
  try {
    const refused = await requireManager()
    if (refused) return refused
    const [fleet, vehicles, documents, drivers] = await Promise.all([
      prisma.fleetProfile.findUnique({ where: { id: FLEET_ID } }),
      prisma.truck.findMany({
        where: { status: { not: 'DECOMMISSIONED' } },
        select: { id: true, registration: true, make: true, model: true, vehicleType: true },
      }),
      prisma.complianceDocument.findMany({
        where: { voidedAt: null },
        select: { id: true, truckId: true, documentType: true, issueDate: true, expiryDate: true, createdAt: true },
      }),
      prisma.driverProfile.count(),
    ])
    const cells = fleetCoverage(vehicles, documents).vehicles.flatMap((v) => v.cells)
    return NextResponse.json({
      fleet,
      counts: {
        vehicles: vehicles.length,
        required: cells.length,
        onFile: cells.filter((c) => c.state !== 'MISSING').length,
        drivers,
      },
    })
  } catch (error) {
    console.error('Failed to load setup', error)
    return NextResponse.json({ error: 'Setup could not be loaded. Please try again.' }, { status: 503 })
  }
}

export async function PUT(request: NextRequest) {
  try {
    const refused = await requireManager()
    if (refused) return refused
    const parsed = fleetProfileSchema.safeParse(await request.json().catch(() => null))
    if (!parsed.success) {
      const issue = parsed.error.issues[0]
      return NextResponse.json({ error: issue.message, field: issue.path[0] ?? null }, { status: 400 })
    }
    const fleet = await prisma.fleetProfile.upsert({
      where: { id: FLEET_ID }, create: { id: FLEET_ID, ...parsed.data }, update: parsed.data,
    })
    return NextResponse.json({ fleet })
  } catch (error) {
    console.error('Failed to save fleet details', error)
    return NextResponse.json({ error: 'Your fleet details were not saved. Please try again.' }, { status: 503 })
  }
}

const actionSchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('progress'), step: z.number().int().min(0).max(SETUP_STEPS.length - 1) }).strict(),
  z.object({ action: z.literal('defer') }).strict(),
  z.object({ action: z.literal('complete') }).strict(),
])

export async function POST(request: NextRequest) {
  try {
    const refused = await requireManager()
    if (refused) return refused
    const parsed = actionSchema.safeParse(await request.json().catch(() => null))
    if (!parsed.success)
      return NextResponse.json({ error: 'This setup step could not be saved. Refresh and try again.' }, { status: 400 })
    if (parsed.data.action === 'complete') {
      const [fleet, vehicles] = await Promise.all([
        prisma.fleetProfile.findUnique({ where: { id: FLEET_ID } }),
        prisma.truck.count({ where: { status: { not: 'DECOMMISSIONED' } } }),
      ])
      if (!fleet?.name || !fleet.operation)
        return NextResponse.json({ error: 'Add your fleet name and type before finishing.' }, { status: 409 })
      if (!vehicles)
        return NextResponse.json({ error: 'Add at least one vehicle before finishing.' }, { status: 409 })
    }
    // Returning to a step un-defers setup; finishing it is final.
    const data = parsed.data.action === 'progress'
      ? { setupStep: parsed.data.step, setupDeferredAt: null }
      : parsed.data.action === 'defer' ? { setupDeferredAt: new Date() } : { setupCompletedAt: new Date() }
    await prisma.fleetProfile.upsert({ where: { id: FLEET_ID }, create: { id: FLEET_ID, ...data }, update: data })
    return NextResponse.json({ success: true })
  } catch (error) {
    console.error('Failed to update setup', error)
    return NextResponse.json({ error: 'This setup step could not be saved. Please try again.' }, { status: 503 })
  }
}
