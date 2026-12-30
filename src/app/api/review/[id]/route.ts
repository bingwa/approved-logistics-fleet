import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { getAppSession } from '@/lib/session'
import prisma from '@/lib/prisma'

// Marks an entry as right, or puts it back on the list. Wrong entries are voided instead, which
// closes the review with it.
export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await getAppSession()
    if (!session) return NextResponse.json({ error: 'Your session has ended. Sign in again to continue.' }, { status: 401 })
    if (!['ADMIN', 'MANAGER'].includes(session.user.role))
      return NextResponse.json({ error: 'Only fleet managers can check entries.' }, { status: 403 })
    const parsed = z.object({ correct: z.boolean() }).strict().safeParse(await request.json().catch(() => null))
    if (!parsed.success) return NextResponse.json({ error: 'This entry could not be updated. Refresh and try again.' }, { status: 400 })
    const { count } = await prisma.entryReview.updateMany({
      where: { id: (await params).id, outcome: parsed.data.correct ? null : 'CONFIRMED' },
      data: parsed.data.correct
        ? { outcome: 'CONFIRMED', reviewedAt: new Date(), reviewedById: session.user.id }
        : { outcome: null, reviewedAt: null, reviewedById: null },
    })
    if (!count) return NextResponse.json({ error: 'Someone has already dealt with this entry. Refresh to see the latest.' }, { status: 409 })
    return NextResponse.json({ success: true })
  } catch (error) {
    console.error('Failed to update a review', error)
    return NextResponse.json({ error: 'This entry could not be updated. Please try again.' }, { status: 503 })
  }
}
