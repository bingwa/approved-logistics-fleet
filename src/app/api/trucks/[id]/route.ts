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
    if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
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
        { error: 'Truck not found' },
        { status: 404 }
      )
    }

    return NextResponse.json({ truck })
  } catch (error) {
    console.error('Error fetching truck:', error)
    return NextResponse.json(
      { error: 'Failed to fetch truck' },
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
    if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    if (!['ADMIN', 'MANAGER'].includes(session.user.role)) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
    }
    const { id } = await params
    const parsed = truckUpdateSchema.safeParse(await request.json().catch(() => null))
    if (!parsed.success) {
      return NextResponse.json({ error: 'Invalid vehicle data' }, { status: 400 })
    }

    const truck = await prisma.truck.update({
      where: { id },
      data: parsed.data,
    })

    return NextResponse.json({ truck })
  } catch (error) {
    console.error('Error updating truck:', error)
    return NextResponse.json(
      { error: 'Failed to update truck' },
      { status: 500 }
    )
  }
}
