import { NextRequest, NextResponse } from 'next/server'
import { getAppSession } from '@/lib/session'
import prisma from '@/lib/prisma'

export async function GET(request: NextRequest) {
  try {
    const session = await getAppSession()

    if (!session?.user?.id) {
      return NextResponse.json({
        error: 'Your session has ended. Sign in again to continue.',
        message: 'Please sign in to view your profile'
      }, { status: 401 })
    }

    // Try to get user from database
    const user = await prisma.user.findUnique({
      where: { id: session.user.id },
      select: {
        id: true,
        name: true,
        email: true,
        image: true,
        createdAt: true,
        updatedAt: true
      }
    })

    if (!user) return NextResponse.json({ error: 'Your session has ended. Sign in again to continue.' }, { status: 401 })

    // Get additional stats (optional)
    const stats = {
      maintenanceRecords: await prisma.maintenanceRecord.count({
        where: { createdBy: session.user.id }
      }).catch(() => 0),

      fuelRecords: await prisma.fuelRecord.count({
        where: { enteredById: session.user.id }
      }).catch(() => 0),

      complianceDocuments: await prisma.complianceDocument.count({
        where: { userId: session.user.id }
      }).catch(() => 0)
    }

    return NextResponse.json({
      success: true,
      user: {
        ...user,
        stats
      }
    })

  } catch (error) {
    console.error('Profile API error:', error)
    return NextResponse.json({
      error: 'Your profile was not saved. Please try again.',
      message: 'Failed to load profile data'
    }, { status: 500 })
  }
}

export async function PUT(request: NextRequest) {
  try {
    const session = await getAppSession()

    if (!session?.user?.id) {
      return NextResponse.json({
        error: 'Your session has ended. Sign in again to continue.'
      }, { status: 401 })
    }

    const body = await request.json().catch(() => null)
    if (typeof body?.name !== 'string' || body.name.trim().length < 2 || body.name.trim().length > 100) {
      return NextResponse.json({ error: 'Enter a name between 2 and 100 characters.' }, { status: 400 })
    }
    const updatedUser = await prisma.user.update({
      where: { id: session.user.id },
      data: { name: body.name.trim() },
      select: { id: true, name: true, email: true, image: true, createdAt: true, updatedAt: true }
    })
    return NextResponse.json({
      success: true,
      message: 'Profile updated successfully',
      user: updatedUser
    })

  } catch (error) {
    console.error('Profile update error:', error)
    return NextResponse.json({
      error: 'Your profile was not saved. Please try again.'
    }, { status: 500 })
  }
}

