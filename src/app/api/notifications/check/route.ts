import { NextRequest, NextResponse } from 'next/server'
import { runDailyAlerts } from '@/lib/daily-alerts'

export const dynamic = 'force-dynamic'

// Run once a day by the scheduler (vercel.json), which signs its request with CRON_SECRET.
export async function GET(request: NextRequest) {
  const secret = process.env.CRON_SECRET
  if (!secret || request.headers.get('authorization') !== `Bearer ${secret}`)
    return NextResponse.json({ error: 'Your session has ended. Sign in again to continue.' }, { status: 401 })
  try {
    const result = await runDailyAlerts()
    return NextResponse.json({ success: !result.failed, ...result }, { status: result.failed ? 500 : 200 })
  } catch (error) {
    console.error('Daily alerts could not run', error)
    return NextResponse.json({ error: 'Alerts could not be refreshed. Please try again.' }, { status: 500 })
  }
}
export const POST = GET
