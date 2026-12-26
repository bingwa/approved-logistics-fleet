import prisma from '@/lib/prisma'
import { FLEET_ID } from '@/lib/fleet-profile'

// A manager of a fleet that has not been set up starts in setup, not on an empty dashboard.
// Choosing "Finish later" opens the dashboard; a fleet that already has vehicles is never held back.
export async function needsSetup(role: string) {
  if (!['ADMIN', 'MANAGER'].includes(role)) return false
  const [fleet, vehicles] = await Promise.all([
    prisma.fleetProfile.findUnique({
      where: { id: FLEET_ID },
      select: { setupCompletedAt: true, setupDeferredAt: true },
    }),
    prisma.truck.count(),
  ])
  return fleet ? !fleet.setupCompletedAt && !fleet.setupDeferredAt : vehicles === 0
}
