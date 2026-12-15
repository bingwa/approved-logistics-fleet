// src/app/api/trucks/[id]/route.ts
import { NextRequest, NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import { getAppSession } from '@/lib/session'
import { truckUpdateSchema } from '@/lib/truck-validation'

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getAppSession()
    if (!session) return NextResponse.json({ error: 'Your session has ended. Sign in again to continue.' }, { status: 401 })
    const { id } = await params
    const truck = await prisma.truck.findUnique({
      where: { id },
      include: {
        fuelRecords: {
          where: { voidedAt: null },
          orderBy: { date: 'desc' },
          take: 5
        },
        maintenanceRecords: {
          where: { voidedAt: null },
          orderBy: { serviceDate: 'desc' },
          take: 5,
          include: {
            spareParts: true
          }
        },
        complianceDocuments: {
          where: { voidedAt: null },
          orderBy: { expiryDate: 'asc' }
        }
      }
    })

    if (!truck) {
      return NextResponse.json(
        { error: 'This vehicle no longer exists. Refresh the list.' },
        { status: 404 }
      )
    }

    return NextResponse.json({ truck })
  } catch (error) {
    console.error('Error fetching truck:', error)
    return NextResponse.json(
      { error: 'This vehicle could not be loaded. Please try again.' },
      { status: 500 }
    )
  }
}

export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getAppSession()
    if (!session) return NextResponse.json({ error: 'Your session has ended. Sign in again to continue.' }, { status: 401 })
    if (!['ADMIN', 'MANAGER'].includes(session.user.role)) {
      return NextResponse.json({ error: 'Your account cannot make this change. Ask a fleet manager.' }, { status: 403 })
    }
    const { id } = await params
    const parsed = truckUpdateSchema.safeParse(await request.json().catch(() => null))
    if (!parsed.success) {
      return NextResponse.json({ error: 'Some vehicle details are missing or not valid. Check the form and try again.' }, { status: 400 })
    }

    const truck = await prisma.truck.update({
      where: { id },
      data: parsed.data,
    })

    return NextResponse.json({ truck })
  } catch (error) {
    console.error('Error updating truck:', error)
    return NextResponse.json(
      { error: 'Your changes to this vehicle were not saved. Please try again.' },
      { status: 500 }
    )
  }
}
