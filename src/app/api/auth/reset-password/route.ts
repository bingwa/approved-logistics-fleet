import { NextRequest, NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import bcrypt from 'bcryptjs'
import { z } from 'zod'
import { allowAttempt, passwordSchema, digest } from '@/lib/auth-security'
const schema = z.object({ token: z.string().regex(/^[a-f0-9]{64}$/), password: passwordSchema }).strict()
export async function POST(request: NextRequest) {
  try {
    const parsed = schema.safeParse(await request.json().catch(() => null))
    if (!parsed.success) return NextResponse.json({ error: 'Check the link and use a password of 12–72 characters.' }, { status: 400 })
    if (!await allowAttempt('reset-verify-global', 'all', 100, 60) || !await allowAttempt('reset-verify', parsed.data.token, 5, 900)) {
      return NextResponse.json({ error: 'Too many attempts. Request a new link.' }, { status: 429 })
    }
    const hash = digest(parsed.data.token)
    const password = await bcrypt.hash(parsed.data.password, 12)
    const changed = await prisma.$transaction(async tx => {
      const token = await tx.passwordReset.findUnique({ where: { hash } })
      if (!token || token.usedAt || token.expiresAt <= new Date()) return false
      const claimed = await tx.passwordReset.updateMany({
        where: { hash, usedAt: null, expiresAt: { gt: new Date() } }, data: { usedAt: new Date() },
      })
      if (claimed.count !== 1) return false
      const updated = await tx.user.updateMany({
        where: { id: token.userId, isActive: true }, data: { password, authVersion: { increment: 1 } },
      })
      return updated.count === 1
    })
    if (!changed) return NextResponse.json({ error: 'This reset link has expired or was already used. Request a new one.' }, { status: 400 })
    return NextResponse.json({ message: 'Password updated. Sign in with your new password.' })
  } catch {
    return NextResponse.json({ error: 'We could not reset your password. Please try again.' }, { status: 503 })
  }
}
