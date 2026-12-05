import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import prisma from '@/lib/prisma'

// Recheck each API request: existing JWTs must not preserve disabled accounts
// or stale privileges after an administrator changes the account.
export async function getAppSession() {
  const session = await getServerSession(authOptions)
  if (!session?.user?.id) return null
  const user = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: { id: true, isActive: true, role: true, authVersion: true },
  })
  if (!user?.isActive || (user.authVersion ?? 0) !== (session.user.authVersion ?? 0)) return null
  return { ...session, user: { ...session.user, role: user.role } }
}