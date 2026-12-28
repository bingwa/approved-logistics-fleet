import type { NotificationPreference, NotificationType } from '@prisma/client'
import prisma from '@/lib/prisma'
import { allowAttempt } from '@/lib/auth-security'
import { emailReady, sendEmail } from '@/lib/email'
import { syncNotifications } from '@/lib/notifications'

// The kinds of alert someone has chosen. Entries to check and other notices are always shown.
export const chosenTypes = (p: Pick<NotificationPreference, 'compliance' | 'maintenance' | 'fuel'> | null | undefined): NotificationType[] => [
  ...((p?.compliance ?? true) ? ['COMPLIANCE' as const] : []),
  ...((p?.maintenance ?? true) ? ['MAINTENANCE' as const] : []),
  ...((p?.fuel ?? true) ? ['FUEL' as const] : []),
  'SYSTEM',
]

type Line = { title: string; message: string }
const SHOWN = 15

// Plain text: it opens on any phone and costs little data.
export function morningEmail(fresh: Line[], open: Line[], origin: string) {
  const list = (lines: Line[]) => [
    ...lines.slice(0, SHOWN).map((l) => `- ${l.title}: ${l.message}`),
    ...(lines.length > SHOWN ? [`- and ${lines.length - SHOWN} more`] : []),
  ]
  return {
    subject: fresh.length === 1 ? `m-fleet: ${fresh[0].title}` : `m-fleet: ${fresh.length} new alerts`,
    text: [
      'New since yesterday', ...list(fresh),
      ...(open.length ? ['', 'Still urgent', ...list(open)] : []),
      '', 'Open m-fleet: ' + new URL('/dashboard', origin),
      'To stop these emails, open Settings, then Manage alerts.',
    ].join('\n'),
  }
}

type Person = { id: string; email: string; role: string; notificationPreferences: NotificationPreference | null }

// Brings one person's alerts up to date, then emails what is new if they asked for that.
export async function alertPerson({ id, email, role, notificationPreferences: prefs }: Person, now = new Date()) {
  await syncNotifications(id, role)
  if (!emailReady() || !prefs?.email || !prefs.push) return false
  const rows = await prisma.notification.findMany({
    where: { userId: id, dismissedAt: null, type: { in: chosenTypes(prefs) } },
    select: { title: true, message: true, priority: true, isRead: true, createdAt: true },
    orderBy: { createdAt: 'desc' },
  })
  // An hour over a day, since the daily run does not start at the same minute.
  const isNew = (r: (typeof rows)[number]) => !r.isRead && now.getTime() - r.createdAt.getTime() < 25 * 3600000
  const urgentFirst = (a: { priority: string }, b: { priority: string }) => Number(b.priority === 'CRITICAL') - Number(a.priority === 'CRITICAL')
  const fresh = rows.filter(isNew).sort(urgentFirst)
  if (!fresh.length) return false
  // A run that is started twice must not email twice.
  const today = new Date(now.getTime() + 3 * 3600000).toISOString().slice(0, 10)
  if (!(await allowAttempt('morning-email', id + ':' + today, 1, 86400))) return false
  await sendEmail({ to: email, ...morningEmail(fresh, rows.filter((r) => !isNew(r) && r.priority === 'CRITICAL'), process.env.NEXTAUTH_URL || 'http://localhost:3000') })
  return true
}

export async function runDailyAlerts() {
  const people = await prisma.user.findMany({ where: { isActive: true }, select: { id: true, email: true, role: true, notificationPreferences: true } })
  const result = { people: people.length, emailed: 0, failed: 0 }
  // One at a time, and one person's failure does not stop the rest.
  for (const person of people)
    try {
      if (await alertPerson(person)) result.emailed++
    } catch (error) {
      result.failed++
      console.error('Daily alerts failed for one account', error)
    }
  return result
}
