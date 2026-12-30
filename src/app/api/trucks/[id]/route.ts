// src/app/api/trucks/[id]/route.ts
import { NextRequest, NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import { getAppSession } from '@/lib/session'
import { Prisma } from '@prisma/client'
import { fuelEconomy, serviceSchedule } from '@/lib/fleet-metrics'
import { currentDocuments, vehicleCoverage } from '@/lib/compliance'
import { vehicleHealth } from '@/lib/vehicle-health'
import { measureChain, openChain, saveChain, startProblem } from '@/lib/fuel-chain'
import { duplicateVehicle, truckUpdateSchema, vehiclePhotoUrl, vehicleProblem } from '@/lib/truck-validation'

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
        photo: { select: { updatedAt: true } },
        fuelRecords: {
          where: { voidedAt: null },
          orderBy: { date: 'desc' }
        },
        maintenanceRecords: {
          where: { voidedAt: null },
          orderBy: { serviceDate: 'desc' },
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

    const { photo, ...details } = truck
    const now = new Date()
    const service = serviceSchedule([truck], truck.maintenanceRecords, now).vehicles[0]
    // Figures come from the whole history, the same way the fuel and service pages work them out;
    // the page itself lists only the latest few.
    return NextResponse.json({
      truck: {
        ...details,
        fuelRecords: truck.fuelRecords.slice(0, 5),
        maintenanceRecords: truck.maintenanceRecords.slice(0, 5),
        photoUrl: vehiclePhotoUrl(id, photo),
      },
      economy: fuelEconomy([truck], truck.fuelRecords).vehicles[0],
      service,
      health: vehicleHealth({
        cells: vehicleCoverage(truck, currentDocuments(truck.complianceDocuments), now).cells,
        service, fills: truck.fuelRecords, services: truck.maintenanceRecords,
      }, now),
    })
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
      return NextResponse.json({ error: vehicleProblem(parsed.error) }, { status: 400 })
    }

    const { photo, startingMileage, ...details } = parsed.data
    const data = { ...details, ...(photo ? { photo: { upsert: { create: { data: photo }, update: { data: photo } } } } : {}) }
    let truck
    if (startingMileage === undefined) truck = await prisma.truck.update({ where: { id }, data })
    else {
      const saved = await prisma.$transaction(async tx => {
        const stored = await openChain(tx, id)
        if (stored) {
          const start = { startingMileage, createdAt: stored.createdAt }
          const problem = startProblem(start, stored.fills)
          if (problem) return { problem }
          const { rows, currentMileage } = measureChain(start, stored.fills)
          await saveChain(tx, id, stored, rows, currentMileage)
        }
        return { truck: await tx.truck.update({ where: { id }, data: { ...data, startingMileage } }) }
      })
      if (saved.problem) return NextResponse.json({ error: saved.problem }, { status: 409 })
      truck = saved.truck
    }
    if (photo === null) await prisma.truckPhoto.deleteMany({ where: { truckId: id } })

    return NextResponse.json({ truck })
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002')
      return NextResponse.json({ error: duplicateVehicle(error) }, { status: 409 })
    console.error('Error updating truck:', error)
    return NextResponse.json(
      { error: 'Your changes to this vehicle were not saved. Please try again.' },
      { status: 500 }
    )
  }
}
