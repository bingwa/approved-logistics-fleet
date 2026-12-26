import { NextRequest, NextResponse } from 'next/server'
import { getAppSession } from '@/lib/session'
import prisma from '@/lib/prisma'
import { maintenanceInput } from '@/lib/maintenance-validation'

export async function GET(request: NextRequest) {
  console.log('🚀 Starting GET /api/maintenance request')

  try {
    const session = await getAppSession()
    if (!session) {
      return NextResponse.json({ error: 'Your session has ended. Sign in again to continue.' }, { status: 401 })
    }

    // Parse query parameters
    const { searchParams } = new URL(request.url)
    const truckId = searchParams.get('truckId')
    console.log('📊 Query params:', { truckId })

    // Build query conditions
    let whereConditions: any = { voidedAt: null }
    if (truckId && truckId !== 'all') {
      whereConditions.truckId = truckId
    }

    console.log('🔄 Executing maintenance records query...')
    const startTime = Date.now()
    const maintenanceRecords = await prisma.maintenanceRecord.findMany({
      where: whereConditions,
      include: {
        truck: {
          select: {
            registration: true,
            make: true,
            model: true,
          }
        },
        spareParts: {
          select: {
            id: true,
            name: true,
            quantity: true,
            unitPrice: true,
            totalPrice: true,
          }
        },
        user: {
          select: {
            name: true,
          }
        },
      },
      orderBy: { serviceDate: 'desc' },
    })

    const queryTime = Date.now() - startTime
    console.log(`✅ Query completed in ${queryTime}ms`)
    console.log(`📊 Found ${maintenanceRecords.length} maintenance records`)

    // Process records safely
    const processedRecords = maintenanceRecords.map((record, index) => {
      try {
        return {
          id: record.id || `missing-id-${index}`,
          truckId: record.truckId,
          serviceDate: record.serviceDate || new Date().toISOString(),
          serviceType: record.serviceType || 'UNKNOWN',
          maintenanceCategory: record.maintenanceCategory || 'UNKNOWN',
          description: record.description || 'No description',
          laborCost: Number(record.laborCost) || 0,
          partsCost: record.spareParts.reduce((sum, part) => sum + Number(part.totalPrice), 0),
          totalCost: Number(record.laborCost) + record.spareParts.reduce((sum, part) => sum + Number(part.totalPrice), 0),
          vendorName: record.vendorName || 'Unknown vendor',
          receiptUrl: record.receiptUrl,
          vendorLocation: record.vendorLocation || null,
          technicianName: record.technicianName || null,
          mileageAtService: record.mileageAtService || null,
          nextServiceDue: record.nextServiceDue || null,
          nextServiceMileage: record.nextServiceMileage,
          workAreas: record.workAreas,
          routeTaken: record.routeTaken || null,
          status: record.status || 'COMPLETED',
          createdAt: record.createdAt || new Date().toISOString(),
          updatedAt: record.updatedAt || new Date().toISOString(),
          truck: {
            registration: record.truck?.registration || 'Unknown',
            make: record.truck?.make || 'Unknown',
            model: record.truck?.model || 'Unknown'
          },
          user: {
            name: record.user?.name || 'Unknown user'
          },
          spareParts: (record.spareParts || []).map((part: any) => ({
            id: part.id || 'unknown',
            name: part.name || 'Unknown part',
            quantity: Number(part.quantity) || 0,
            unitPrice: Number(part.unitPrice) || 0,
            totalPrice: Number(part.totalPrice) || 0
          }))
        }
      } catch (processingError) {
        console.error(`⚠️ Error processing record ${index}:`, processingError)
        return null
      }
    }).filter(Boolean)

    console.log(`✅ Processed ${processedRecords.length} valid records`)

    return NextResponse.json({
      success: true,
      maintenanceRecords: processedRecords,
      count: processedRecords.length,
      queryTime: `${queryTime}ms`,
      timestamp: new Date().toISOString()
    })

  } catch (error: any) {
    console.error('❌ CRITICAL ERROR in GET /api/maintenance:', error)

    // Handle specific errors
    if (error?.message?.includes('timeout')) {
      return NextResponse.json({
        error: 'The server took too long to respond. Your record was not saved. Please try again.',
        success: false,
        code: 'TIMEOUT'
      }, { status: 504 })
    }

    if (error?.message?.includes('connection')) {
      return NextResponse.json({
        error: 'The server could not reach the database. Your record was not saved. Please try again shortly.',
        success: false,
        code: 'CONNECTION_ERROR'
      }, { status: 503 })
    }

    return NextResponse.json({
      error: 'The service record was not saved. Please try again.',
      success: false,
      code: 'INTERNAL_ERROR',
      debug: process.env.NODE_ENV === 'development' ? {
        message: error?.message,
        code: error?.code,
        type: error?.constructor?.name
      } : undefined
    }, { status: 500 })
  }
}

export async function POST(request: NextRequest) {
  console.log('🚀 Starting POST /api/maintenance request')

  try {
    // Authentication check
    const session = await getAppSession()
    if (!session?.user?.id) {
      console.log('❌ No session found')
      return NextResponse.json({ error: 'Your session has ended. Sign in again to continue.' }, { status: 401 })
    }

    if (session.user.role === 'VIEWER') return NextResponse.json({ error: 'Your account is view-only. Ask a fleet manager to record this.' }, { status: 403 })

    // Parse request body
    const parsed = maintenanceInput.safeParse(await request.json().catch(() => null))
    if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0].message }, { status: 400 })
    const body = parsed.data
    console.log('📝 Received maintenance data:', body)

    const {
      truckId,
      serviceDate,
      serviceType,
      maintenanceCategory,
      description,
      laborCost,
      vendorName,
      vendorLocation,
      technicianName,
      mileageAtService,
      nextServiceDue,
      nextServiceMileage,
      workAreas,
      routeTaken,
      receiptUrl,
      spareParts
    } = body

    // Validate required fields
    if (!truckId || !serviceDate || !serviceType) {
      return NextResponse.json({
        error: 'Choose a vehicle, a service date and a service type.',
        success: false
      }, { status: 400 })
    }

    // The reading must agree with the fill-ups on the days before and after the service.
    if (mileageAtService) {
      const from = new Date(serviceDate), until = new Date(from.getTime() + 86400000)
      const near = (date: object, order: 'asc' | 'desc') => prisma.fuelRecord.findFirst({
        where: { truckId, voidedAt: null, date }, orderBy: { date: order }, select: { odometerReading: true },
      })
      const [before, after] = await Promise.all([near({ lt: from }, 'desc'), near({ gte: until }, 'asc')])
      const km = (n: number) => n.toLocaleString('en-KE') + ' km'
      const problem = before && mileageAtService < before.odometerReading
        ? `The odometer already read ${km(before.odometerReading)} at the fill-up before this service. Check the reading and the date.`
        : after && mileageAtService > after.odometerReading
          ? `The fill-up after this service reads ${km(after.odometerReading)}, so this reading cannot be higher. Check the reading and the date.`
          : null
      if (problem) return NextResponse.json({ error: problem, success: false }, { status: 409 })
    }

    // Create maintenance record with spare parts
    console.log('💾 Creating maintenance record...')
    const result = await prisma.maintenanceRecord.create({
      data: {
        truckId,
        serviceDate: new Date(serviceDate),
        serviceType,
        maintenanceCategory: maintenanceCategory || 'CORRECTIVE',
        description: description || '',
        laborCost: Number(laborCost) || 0,
        vendorName: vendorName || '',
        vendorLocation: vendorLocation || '',
        technicianName: technicianName || '',
        mileageAtService: mileageAtService ? Number(mileageAtService) : null,
        nextServiceDue: nextServiceDue ? new Date(nextServiceDue) : null,
        nextServiceMileage: nextServiceMileage ?? null,
        workAreas,
        routeTaken: routeTaken || '',
        receiptUrl: receiptUrl || '',
        status: 'COMPLETED',
        createdBy: session.user.id,
        spareParts: {
          create: (spareParts || []).map((part: any) => ({
            name: part.name,
            quantity: Number(part.quantity) || 0,
            unitPrice: Number(part.unitPrice) || 0,
            totalPrice: Number(part.quantity) * Number(part.unitPrice),
            truckId: truckId
          }))
        }
      },
      include: {
        truck: {
          select: {
            registration: true,
            make: true,
            model: true
          }
        },
        spareParts: true,
        user: {
          select: {
            name: true
          }
        }
      }
    })

    console.log('✅ Maintenance record created successfully:', result.id)

    return NextResponse.json({
      success: true,
      data: result,
      message: 'Maintenance record created successfully'
    })

  } catch (error: any) {
    console.error('❌ ERROR creating maintenance record:', error)

    // Handle Prisma specific errors
    if (error?.code === 'P2002') {
      return NextResponse.json({
        error: 'This service record has already been saved. Refresh the list to see it.',
        success: false
      }, { status: 409 })
    }

    if (error?.code === 'P2003') {
      return NextResponse.json({
        error: 'This vehicle no longer exists. Choose another vehicle.',
        success: false
      }, { status: 400 })
    }

    return NextResponse.json({
      error: 'The service record was not saved. Please try again.',
      success: false,
      debug: process.env.NODE_ENV === 'development' ? {
        message: error?.message,
        code: error?.code
      } : undefined
    }, { status: 500 })
  }
}



