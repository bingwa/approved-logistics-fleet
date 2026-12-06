import { z } from 'zod'

const integer = z.union([z.number(), z.string().regex(/^\d+$/).transform(Number)])
  .pipe(z.number().int().nonnegative().max(2147483647))

export const truckCreateSchema = z.object({
  registration: z.string().trim().min(1).max(32),
  make: z.string().trim().min(1).max(100),
  model: z.string().trim().min(1).max(100),
  year: integer.pipe(z.number().min(1900).max(new Date().getFullYear() + 1)),
  currentMileage: integer,
  vehicleType: z.enum(['TRUCK', 'MATATU']).default('TRUCK'),
}).strict()

// Mileage changes must eventually use the odometer-event workflow; allowing
// arbitrary edits here would undermine fuel history.
export const truckUpdateSchema = truckCreateSchema.omit({ currentMileage: true, vehicleType: true })
  .extend({ vehicleType: z.enum(['TRUCK', 'MATATU']) })
  .extend({ status: z.enum(['ACTIVE', 'MAINTENANCE', 'INACTIVE', 'DECOMMISSIONED']) })
  .partial().strict().refine(value => Object.keys(value).length > 0)
