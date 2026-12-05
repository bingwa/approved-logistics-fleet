import { NextRequest, NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import { allowAttempt, emailSchema, digest, newToken, deliverReset } from '@/lib/auth-security'
export async function POST(request: NextRequest) {
  try {
    const body = await request.json().catch(() => null)
    const parsed = emailSchema.safeParse(body?.email)
    if (!parsed.success) return NextResponse.json({ error: 'Enter a valid email address.' }, { status: 400 })
    const email = parsed.data
    if (!await allowAttempt('reset-global', 'all', 100, 3600) || !await allowAttempt('reset', email, 3, 3600)) {
      return NextResponse.json({ error: 'Too many reset requests. Please try again in an hour.' }, { status: 429, headers: { 'Retry-After': '3600' } })
    }
    if (!(process.env.NODE_ENV !== 'production' && process.env.LOCAL_AUTH_MAILBOX === 'true')
      && !(process.env.RESEND_API_KEY && process.env.AUTH_EMAIL_FROM)) {
      return NextResponse.json({ error: 'Password recovery is currently unavailable. Please contact your administrator.' }, { status: 503 })
    }
    const user = await prisma.user.findUnique({ where: { email } })
    if (user?.isActive) {
      const token = newToken()
      await prisma.$transaction(async tx => {
        await tx.user.update({ where: { id: user.id }, data: { updatedAt: new Date() } })
        await tx.passwordReset.deleteMany({ where: { userId: user.id } })
        await tx.passwordReset.create({ data: { hash: digest(token), userId: user.id, expiresAt: new Date(Date.now() + 20 * 60000) } })
      })
      // Delivery failure must not reveal whether an account exists.
      try { await deliverReset(email, token) } catch { console.error('Password reset email could not be delivered') }
    }
    return NextResponse.json({ message: 'If an active account matches that address, a reset link is on its way. It expires in 20 minutes. Check your spam folder too.' })
  } catch {
    return NextResponse.json({ error: 'We could not process your request. Please try again.' }, { status: 503 })
  }
}
