import { NextRequest, NextResponse } from 'next/server'
import { getAppSession } from '@/lib/session'
import { photoResponse } from '@/lib/photo-input'
import prisma from '@/lib/prisma'

// Anyone who can see the fleet can see what its vehicles look like.
export async function GET(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    if (!(await getAppSession()))
      return NextResponse.json({ error: 'Your session has ended. Sign in again to continue.' }, { status: 401 })
    const photo = await prisma.truckPhoto.findUnique({ where: { truckId: (await params).id }, select: { data: true } })
    if (!photo) return NextResponse.json({ error: 'This photo could not be found.' }, { status: 404 })
    return photoResponse(photo.data)
  } catch {
    return NextResponse.json({ error: 'This photo could not be loaded.' }, { status: 503 })
  }
}
