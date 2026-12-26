import { z } from 'zod'

export const fuelSchema = z.object({
  truckId: z.string().min(1),
  date: z.iso.datetime({ offset: true }).transform(value => new Date(value)),
  liters: z.number().finite().positive().max(100000),
  costPerLiter: z.number().finite().nonnegative().max(100000),
  odometerReading: z.number().int().nonnegative().max(2147483647),
  fullTank: z.boolean().default(false),
  route: z.string().max(200).nullish(),
  source: z.enum(['STATION', 'OWN_TANK']).default('STATION'),
  stationName: z.string().trim().max(100).nullish(),
  attendantName: z.string().trim().max(200).nullish(),
  driverId: z.string().min(1).nullish(),
  receiptNumber: z.string().max(200).nullish(),
  receiptUrl: z.string().max(2048).nullish(),
}).strict()

export function aggregateEfficiency(records: Array<{
  efficiencyDistance?: number | null; efficiencyLiters?: number | null
}>) {
  const covered = records.filter(record => (record.efficiencyDistance ?? 0) > 0 && (record.efficiencyLiters ?? 0) > 0)
  if (!covered.length) return null
  return covered.reduce((sum, record) => sum + record.efficiencyDistance!, 0)
    / covered.reduce((sum, record) => sum + record.efficiencyLiters!, 0)
}
