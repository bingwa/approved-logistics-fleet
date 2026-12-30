import { NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import { getAppSession } from '@/lib/session'

export const dynamic = 'force-dynamic'
const ended = () => NextResponse.json({ error: 'Your session has ended. Sign in again to continue.' }, { status: 401 })

// The tour is offered once per person, on whichever device they first sign in with.
export async function GET() {
  try {
    const session = await getAppSession()
    if (!session) return ended()
    const user = await prisma.user.findUnique({ where: { id: session.user.id }, select: { tourSeenAt: true } })
    return NextResponse.json({ seen: !!user?.tourSeenAt })
  } catch {
    return NextResponse.json({ error: 'The tour could not be loaded.' }, { status: 503 })
  }
}

export async function POST() {
  try {
    const session = await getAppSession()
    if (!session) return ended()
    await prisma.user.update({ where: { id: session.user.id }, data: { tourSeenAt: new Date() } })
    return NextResponse.json({ success: true })
  } catch {
    return NextResponse.json({ error: 'The tour could not be saved.' }, { status: 503 })
  }
}
