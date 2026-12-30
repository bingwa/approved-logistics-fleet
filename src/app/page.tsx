import { redirect } from 'next/navigation'
import { needsSetup } from '@/lib/needs-setup'
import { getAppSession } from '@/lib/session'

// The front door, and where sign-in lands. The choice is made here, before the workspace
// starts to load, so a new fleet never sees an empty dashboard flash past.
export default async function HomePage() {
  const session = await getAppSession()
  if (!session) redirect('/auth/signin')
  redirect((await needsSetup(session.user.role)) ? '/setup' : '/dashboard')
}
