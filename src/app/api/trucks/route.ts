// src/app/api/trucks/route.ts
import { NextRequest, NextResponse } from 'next/server'
import { getAppSession } from '@/lib/session'
import prisma from '@/lib/prisma'
import { Prisma } from '@prisma/client'
import { duplicateVehicle, truckCreateSchema, vehiclePhotoUrl, vehicleProblem } from '@/lib/truck-validation'

export async function GET() {
  try {
    console.log('🚛 GET /api/trucks called')

    const session = await getAppSession()
    if (!session) {
      return NextResponse.json({ error: 'Your session has ended. Sign in again to continue.' }, { status: 401 })
    }

    console.log('📊 Fetching trucks from database...')

    const trucks = await prisma.truck.findMany({
      // Every vehicle still in the fleet; decommissioned ones leave the register.
      where: {
        status: { not: 'DECOMMISSIONED' }
      },
      select: {
        id: true,
        registration: true,
        make: true,
        model: true,
        currentMileage: true,
        status: true,
        vehicleType: true,
        year: true,
        chassisNumber: true,
        engineNumber: true,
        startingMileage: true,
        tankCapacity: true,
        serviceIntervalKm: true,
        createdAt: true,
        // The latest fill-up, so the form can tell a late receipt from the next one.
        fuelRecords: { where: { voidedAt: null }, orderBy: { date: 'desc' }, take: 1, select: { date: true } },
        photo: { select: { updatedAt: true } }
      },
      orderBy: { registration: 'asc' }
    })

    console.log(`✅ Found ${trucks.length} active trucks`)

    // Return proper structure
    return NextResponse.json({
      // The photo's own address, new whenever it changes; the picture is fetched separately.
      trucks: trucks.map(({ photo, fuelRecords, ...truck }) => ({ ...truck, lastFillAt: fuelRecords?.[0]?.date, photoUrl: vehiclePhotoUrl(truck.id, photo) })),
      count: trucks.length
    })

  } catch (error) {
    console.error('❌ Error in /api/trucks:', error)
    return NextResponse.json(
      {
        error: 'Vehicles could not be loaded. Please try again.'
      },
      { status: 500 }
    )
  }
}

export async function POST(request: NextRequest) {
  try {
    const session = await getAppSession()

    if (!session) {
      return NextResponse.json({ error: 'Your session has ended. Sign in again to continue.' }, { status: 401 })
    }
    if (!['ADMIN', 'MANAGER'].includes(session.user.role)) {
      return NextResponse.json({ error: 'Your account cannot make this change. Ask a fleet manager.' }, { status: 403 })
    }

    const parsed = truckCreateSchema.safeParse(await request.json().catch(() => null))
    if (!parsed.success) {
      return NextResponse.json({ error: vehicleProblem(parsed.error) }, { status: 400 })
    }

    const { photo, ...details } = parsed.data
    const truck = await prisma.truck.create({
      data: {
        ...details,
        startingMileage: details.currentMileage,
        ...(photo ? { photo: { create: { data: photo } } } : {}),
        status: 'ACTIVE'
      },
    })

    return NextResponse.json({ truck }, { status: 201 })
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      return NextResponse.json({ error: duplicateVehicle(error) }, { status: 409 })
    }
    console.error('Error creating truck:', error)
    return NextResponse.json(
      { error: 'The vehicle was not saved. Please try again.' },
      { status: 500 }
    )
  }
}
