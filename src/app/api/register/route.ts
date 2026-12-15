// src/app/api/auth/register/route.ts
import { NextRequest, NextResponse } from 'next/server'
import { getAppSession } from '@/lib/session'
import bcrypt from 'bcryptjs'
import prisma from '@/lib/prisma'

export async function POST(request: NextRequest) {
  try {
    const session = await getAppSession()

    // Only admins can create users
    if (!session || session.user?.role !== 'ADMIN') {
      return NextResponse.json(
        { error: 'Your session has ended. Sign in again to continue.' },
        { status: 401 }
      )
    }

    const body = await request.json()
    const { email, name, password, role, phone, department } = body

    // Check if user already exists
    const existingUser = await prisma.user.findUnique({
      where: { email }
    })

    if (existingUser) {
      return NextResponse.json(
        { error: 'An account with this email address already exists.' },
        { status: 400 }
      )
    }

    // Hash password
    const hashedPassword = await bcrypt.hash(password, 12)

    // Create user
    const user = await prisma.user.create({
      data: {
        email,
        name,
        password: hashedPassword,
        role: role || 'VIEWER',
        phone,
        department,
      },
      select: {
        id: true,
        email: true,
        name: true,
        role: true,
        phone: true,
        department: true,
        createdAt: true,
      }
    })

    return NextResponse.json({ user }, { status: 201 })
  } catch (error) {
    console.error('Error creating user:', error)
    return NextResponse.json(
      { error: 'The account was not created. Please try again.' },
      { status: 500 }
    )
  }
}
