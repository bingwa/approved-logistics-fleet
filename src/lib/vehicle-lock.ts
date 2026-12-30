import type { Prisma } from '@prisma/client'

// Every fill-up depends on the vehicle's last odometer reading, so saving or voiding one first
// locks that vehicle's row until the transaction ends. A second entry for the same vehicle waits
// and then sees the result of the first; entries for other vehicles are not held up at all.
export async function lockVehicle(tx: Prisma.TransactionClient, truckId: string) {
  await tx.$queryRaw`SELECT "id" FROM "trucks" WHERE "id" = ${truckId} FOR UPDATE`
}
