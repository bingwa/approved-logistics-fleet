// src/app/api/trucks/route.ts
import { NextRequest, NextResponse } from 'next/server'
import { getAppSession } from '@/lib/session'
import prisma from '@/lib/prisma'
import { truckCreateSchema } from '@/lib/truck-validation'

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
        year: true
      },
      orderBy: { registration: 'asc' }
    })

    console.log(`✅ Found ${trucks.length} active trucks`)

    // Return proper structure
    return NextResponse.json({
      trucks: trucks,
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
      return NextResponse.json({ error: 'Some vehicle details are missing or not valid. Check the form and try again.' }, { status: 400 })
    }

    const truck = await prisma.truck.create({
      data: {
        ...parsed.data,
        status: 'ACTIVE'
      },
    })

    return NextResponse.json({ truck }, { status: 201 })
  } catch (error) {
    console.error('Error creating truck:', error)
    return NextResponse.json(
      { error: 'The vehicle was not saved. Please try again.' },
      { status: 500 }
    )
  }
}
