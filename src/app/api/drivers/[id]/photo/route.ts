import { NextRequest, NextResponse } from 'next/server'
import { getAppSession } from '@/lib/session'
import { photoResponse } from '@/lib/photo-input'
import prisma from '@/lib/prisma'

// A driver's photo is personal: only fleet managers and the driver themselves may open it.
export async function GET(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await getAppSession()
    if (!session)
      return NextResponse.json({ error: 'Your session has ended. Sign in again to continue.' }, { status: 401 })
    const { id } = await params
    const manage = ['ADMIN', 'MANAGER'].includes(session.user.role)
    const photo = await prisma.driverPhoto.findFirst({
      where: { driverId: id, ...(manage ? {} : { driver: { userId: session.user.id } }) },
      select: { data: true },
    })
    if (!photo) return NextResponse.json({ error: 'This photo could not be found.' }, { status: 404 })
    return photoResponse(photo.data)
  } catch {
    return NextResponse.json({ error: 'This photo could not be loaded.' }, { status: 503 })
  }
}
