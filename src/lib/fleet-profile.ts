import { z } from 'zod'
import { isKraPin } from '@/lib/kra-pin'

// One fleet per installation today, so its details live in a single row.
export const FLEET_ID = 'fleet'

export type FleetOperation = 'LOGISTICS' | 'SACCO' | 'MIXED'
export const OPERATIONS: Array<{ value: FleetOperation; title: string; text: string }> = [
  { value: 'LOGISTICS', title: 'Logistics', text: 'Company trucks carrying goods' },
  { value: 'SACCO', title: 'Matatu SACCO', text: 'Member-owned passenger vehicles' },
  { value: 'MIXED', title: 'Both', text: 'Trucks and matatus together' },
]

export const SETUP_STEPS = ['fleet', 'vehicles', 'documents', 'drivers', 'preferences', 'ready'] as const

// Empty boxes mean "not given": they are stored as null, never as an empty string.
const optional = (max: number) => z.string().trim().max(max, `Keep this under ${max} characters`)
  .nullish().transform((value) => value || null)

export const fleetProfileSchema = z.object({
  name: z.string({ error: 'Enter your fleet or company name' }).trim()
    .min(2, 'Enter your fleet or company name').max(100, 'Keep the name under 100 characters'),
  operation: z.enum(['LOGISTICS', 'SACCO', 'MIXED'], { error: 'Choose what your fleet does' }),
  base: optional(100),
  phone: optional(30).refine((v) => !v || /^\+?[\d\s()-]{7,}$/.test(v), 'Enter a valid phone number, such as 0712 345 678'),
  email: optional(200).refine((v) => !v || z.email().safeParse(v).success, 'Enter a valid email address'),
  registrationNumber: optional(100),
  kraPin: optional(20).transform((v) => v?.toUpperCase() ?? null)
    .refine((v) => !v || isKraPin(v), 'A KRA PIN is a letter, nine digits and a letter, such as P051234567X'),
  // A ticked box arrives as "on"; an unticked one is not sent at all.
  ownFuelTank: z.union([z.boolean(), z.literal('on')]).optional().transform((v) => v === true || v === 'on'),
}).strict()

export type FleetProfileInput = z.input<typeof fleetProfileSchema>
