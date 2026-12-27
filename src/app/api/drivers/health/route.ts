import { NextResponse } from 'next/server'
import { getAppSession } from '@/lib/session'
import { loadDriverHealth } from '@/lib/driver-health-data'

export const dynamic = 'force-dynamic'

// The points that need attention for every driver, for the list. The driver page has the rest.
export async function GET() {
  try {
    const session = await getAppSession()
    if (!session) return NextResponse.json({ error: 'Your session has ended. Sign in again to continue.' }, { status: 401 })
    if (!['ADMIN', 'MANAGER'].includes(session.user.role))
      return NextResponse.json({ error: 'Only fleet managers can see this.' }, { status: 403 })
    const health = await loadDriverHealth({})
    return NextResponse.json({
      drivers: [...health].map(([driverId, { findings }]) => ({
        driverId,
        attention: findings.filter((f) => f.level === 'ACT' || f.level === 'WATCH').map(({ area, level, title }) => ({ area, level, title })),
      })),
    })
  } catch (error) {
    console.error('Failed to work out driver health', error)
    return NextResponse.json({ error: 'This could not be worked out. Please try again.' }, { status: 503 })
  }
}
