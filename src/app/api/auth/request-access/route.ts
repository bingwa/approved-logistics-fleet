import { NextRequest, NextResponse } from 'next/server'
import bcrypt from 'bcryptjs'
import prisma from '@/lib/prisma'
import { allowAttempt, emailSchema, passwordSchema } from '@/lib/auth-security'
import { z } from 'zod'
const schema = z.object({ name: z.string().trim().min(2).max(100), email: emailSchema, password: passwordSchema }).strict()
export async function POST(request: NextRequest) {
  try {
    const parsed = schema.safeParse(await request.json().catch(() => null))
    if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0].message }, { status: 400 })
    const { name, email, password } = parsed.data
    if (!await allowAttempt('signup-global', 'all', 50, 3600) || !await allowAttempt('signup', email, 3, 3600)) {
      return NextResponse.json({ error: 'Too many requests. Please try again in an hour.' }, { status: 429, headers: { 'Retry-After': '3600' } })
    }
    const hash = await bcrypt.hash(password, 12)
    // Never change an existing account via public registration.
    await prisma.user.upsert({ where: { email }, update: {}, create: { name, email, password: hash, role: 'VIEWER', isActive: false, accessRequested: true } })
    return NextResponse.json({ message: 'Your request has been received. An administrator must approve new accounts before sign-in. If you already have an account, sign in or reset your password.' }, { status: 202 })
  } catch {
    return NextResponse.json({ error: 'We could not submit your request. Please try again.' }, { status: 503 })
  }
}
