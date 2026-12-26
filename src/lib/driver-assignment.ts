import type { Prisma } from '@prisma/client'

// Keeps the history of who had which vehicle. Call it inside the transaction that saves the driver.
export async function recordAssignment(tx: Prisma.TransactionClient, driverId: string, truckId: string | null) {
  const open = await tx.driverAssignment.findMany({ where: { driverId, endedAt: null }, select: { truckId: true } })
  if (open.length === (truckId ? 1 : 0) && open.every((a) => a.truckId === truckId)) return
  const now = new Date()
  if (open.length) await tx.driverAssignment.updateMany({ where: { driverId, endedAt: null }, data: { endedAt: now } })
  if (truckId) await tx.driverAssignment.create({ data: { driverId, truckId, startedAt: now } })
}
