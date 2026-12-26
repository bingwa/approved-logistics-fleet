import { z } from 'zod'
import { photoInput } from '@/lib/photo-input'

const integer = z.union([z.number(), z.string().regex(/^\d+$/).transform(Number)])
  .pipe(z.number().int().nonnegative().max(2147483647))

// A whole number that may be left blank.
const optionalNumber = (max: number, message: string) => z.union([z.number(), z.string().trim().transform(v => v === '' ? null : Number(v))])
  .refine(v => v === null || (Number.isInteger(v) && v >= 1 && v <= max), message).nullable().optional()

// Stamped numbers, kept in capitals without spaces so one vehicle cannot be entered twice.
// Imports carry short frame numbers (NHP10-1234567) as well as 17-character VINs. Blank: not given.
const stamped = (name: string, min: number) => z.string().trim().toUpperCase()
  .transform(value => value.replace(/\s+/g, '') || null)
  .refine(value => !value || new RegExp(`^[A-Z0-9-]{${min},25}$`).test(value),
    `Check the ${name} number: ${min} to 25 letters and digits, as written in the logbook.`)
  .nullable().optional()

export const truckCreateSchema = z.object({
  registration: z.string().trim().min(1).max(32),
  make: z.string().trim().min(1).max(100),
  model: z.string().trim().min(1).max(100),
  year: integer.pipe(z.number().min(1900).max(new Date().getFullYear() + 1)),
  currentMileage: integer,
  vehicleType: z.enum(['TRUCK', 'MATATU']).default('TRUCK'),
  chassisNumber: stamped('chassis', 6),
  engineNumber: stamped('engine', 4),
  tankCapacity: optionalNumber(2000, 'Tank size must be a whole number of litres, up to 2,000.'),
  serviceIntervalKm: optionalNumber(100000, 'Service interval must be a whole number of km, up to 100,000.'),
  photo: photoInput,
}).strict()

// The odometer follows the fill-ups, so only the reading it started from can be corrected.
export const truckUpdateSchema = truckCreateSchema.omit({ currentMileage: true, vehicleType: true })
  .extend({ vehicleType: z.enum(['TRUCK', 'MATATU']) })
  .extend({ startingMileage: integer })
  .extend({ status: z.enum(['ACTIVE', 'MAINTENANCE', 'INACTIVE', 'DECOMMISSIONED']) })
  .partial().strict().refine(value => Object.keys(value).length > 0)

// These fields explain their own mistakes; the rest are caught by the form before sending.
export function vehicleProblem(error: z.ZodError) {
  const issue = error.issues.find(i => ['chassisNumber', 'engineNumber', 'tankCapacity', 'serviceIntervalKm', 'photo'].includes(String(i.path[0])))
  return issue?.message ?? 'Some vehicle details are missing or not valid. Check the form and try again.'
}

// Says which number already belongs to another vehicle, from the database's unique-field error.
export function duplicateVehicle(error: { meta?: Record<string, unknown> }) {
  const fields = String(error.meta?.target ?? '')
  return fields.includes('chassisNumber') ? 'Another vehicle already has this chassis number.'
    : fields.includes('engineNumber') ? 'Another vehicle already has this engine number.'
    : 'A vehicle with this registration is already in your fleet.'
}

export const vehiclePhotoUrl = (id: string, photo?: { updatedAt: Date } | null) =>
  photo ? `/api/trucks/${id}/photo?v=${photo.updatedAt.getTime()}` : undefined
