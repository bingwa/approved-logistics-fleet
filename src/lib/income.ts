import { z } from 'zod'

// What the fleet earns: paid trips by truck, and daily takings by matatu. The forms and the
// routes read the same rules from here, so they can never disagree about an entry.

export const TRIP_COSTS = {
  ALLOWANCE: 'Driver allowance', TOLLS: 'Tolls & road charges', LOADING: 'Loading & offloading', PARKING: 'Parking', OTHER: 'Other',
} as const
export type TripCostKind = keyof typeof TRIP_COSTS
export const PAYMENT_METHODS = { MPESA: 'M-Pesa', BANK: 'Bank transfer', CHEQUE: 'Cheque', CASH: 'Cash' } as const
export type PaymentMethod = keyof typeof PAYMENT_METHODS
export const TAKINGS_REASONS = {
  BREAKDOWN: 'Breakdown', SERVICE: 'In for service', FEW_PASSENGERS: 'Few passengers', TRAFFIC_OR_WEATHER: 'Traffic or weather',
  POLICE: 'Held by police or NTSA', CREW_ABSENT: 'No crew', OTHER: 'Other',
} as const
export type TakingsReason = keyof typeof TAKINGS_REASONS

const keys = <T extends string>(of: Record<T, unknown>) => Object.keys(of) as [T, ...T[]]
const cents = (v: number) => Math.round(v * 100) / 100
const sum = (rows: { amount: number }[]) => cents(rows.reduce((t, r) => t + r.amount, 0))
export const ksh = (v: number) => 'KSh ' + v.toLocaleString('en-KE', { maximumFractionDigits: 2 })

// Days are plain dates in Nairobi (2026-12-28), never moments, so they cannot slip across midnight.
export const nairobiDay = (at = new Date()) => new Date(at.getTime() + 3 * 3600000).toISOString().slice(0, 10)
export const toDay = (value: Date) => value.toISOString().slice(0, 10)
export const fromDay = (value: string) => new Date(value + 'T00:00:00Z')
export const moveDay = (value: string, days: number) => toDay(new Date(fromDay(value).getTime() + days * 86400000))

const day = (missing: string) => z.iso.date(missing)
  .refine((v) => v <= nairobiDay(), 'This date is in the future.')
  .refine((v) => v >= '2010-01-01', 'Check the year.')
const MAX = 100_000_000
const amount = (missing: string) => z.number(missing).nonnegative('Enter the amount without a minus sign.')
  .max(MAX, 'This amount looks too large. Check it.').transform(cents)
const spent = (missing: string) => amount(missing).refine((v) => v > 0, missing)
// Empty boxes mean "not given": they are stored as null, never as an empty string.
const text = (max: number) => z.string().trim().max(max, `Keep this under ${max} characters.`).nullish().transform((v) => v || null)
const named = (missing: string) => z.string(missing).trim().min(1, missing).max(100, 'Keep this under 100 characters.')
const choice = z.string().nullish().transform((v) => v || null)
// Made by the form, so a save that is sent again after a lost connection is recorded once.
const id = z.uuid().optional()

const tripFields = z.object({
  truckId: named('Choose the truck.'),
  driverId: choice,
  customer: text(100),
  startedOn: day('Enter the date the truck left.'),
  deliveredOn: day('Enter the delivery date.').nullish().transform((v) => v || null),
  origin: named('Enter where the load was picked up.'),
  destination: named('Enter where it was going.'),
  distanceKm: z.number('Enter the distance in km.').int('Enter whole kilometres.').min(1, 'Enter the distance in km.')
    .max(5000, 'This distance looks too large. Check it.').nullish().transform((v) => v ?? null),
  cargo: text(100),
  tonnes: z.number('Enter the weight in tonnes.').positive('Enter the weight in tonnes.')
    .max(200, 'This is more than a truck carries. Enter tonnes, not kilograms.').transform(cents).nullish().transform((v) => v ?? null),
  deliveryNote: text(60),
  priceBasis: z.enum(['TRIP', 'TONNE']).default('TRIP'),
  rate: amount('Enter the price in KSh.').nullish().transform((v) => v ?? null),
  notes: text(500),
}).strict()

type TripRules = { startedOn: string; deliveredOn: string | null; priceBasis: 'TRIP' | 'TONNE'; rate: number | null; tonnes: number | null }
function tripRules(trip: TripRules, ctx: z.RefinementCtx) {
  if (trip.deliveredOn && trip.deliveredOn < trip.startedOn)
    ctx.addIssue({ code: 'custom', path: ['deliveredOn'], message: 'The delivery cannot be before the truck left.' })
  if (trip.priceBasis === 'TONNE' && trip.rate !== null && trip.tonnes === null)
    ctx.addIssue({ code: 'custom', path: ['tonnes'], message: 'Enter the tonnes, since the price is per tonne.' })
  else if ((tripPrice(trip) ?? 0) > MAX)
    ctx.addIssue({ code: 'custom', path: ['rate'], message: 'This price looks too large. Check it.' })
}
const cost = z.object({ kind: z.enum(keys(TRIP_COSTS), 'Choose what it was for.'), amount: spent('Enter the amount spent.'), note: text(200) }).strict()

export const tripSchema = tripFields.extend({ id, costs: z.array(cost).max(20).default([]) }).superRefine(tripRules)
export const tripUpdateSchema = tripFields.superRefine(tripRules)
export const tripCostSchema = cost.extend({ id })
export const tripPaymentSchema = z.object({
  id,
  amount: spent('Enter the amount received.'),
  paidOn: day('Enter the date it was paid.'),
  method: z.enum(keys(PAYMENT_METHODS), 'Choose how it was paid.'),
  reference: text(100),
}).strict()

export const tripPrice = ({ priceBasis, rate, tonnes }: Pick<TripRules, 'priceBasis' | 'rate' | 'tonnes'>) =>
  rate === null ? null : priceBasis === 'TRIP' ? rate : tonnes === null ? null : cents(rate * tonnes)

export type PaymentState = 'NO_PRICE' | 'NO_CHARGE' | 'UNPAID' | 'PART_PAID' | 'PAID'
export function tripMoney({ price, costs, payments }: { price: number | null; costs: { amount: number }[]; payments: { amount: number }[] }) {
  const paid = sum(payments), spent = sum(costs)
  const left = price === null ? null : cents(price - paid)
  const state: PaymentState = price === null ? 'NO_PRICE' : price === 0 ? 'NO_CHARGE' : left! <= 0 ? 'PAID' : paid > 0 ? 'PART_PAID' : 'UNPAID'
  return { paid, spent, left, state }
}

export type TakingsBasis = 'TARGET' | 'ALL'
export type Terms = { basis: TakingsBasis; dailyTarget: number | null; crewBuysFuel: boolean }
export const termsSchema = z.object({
  truckId: named('Choose the matatu.'),
  basis: z.enum(['TARGET', 'ALL'], 'Choose what the crew hands over.'),
  dailyTarget: amount('Enter the daily target.').nullish().transform((v) => v ?? null),
  crewBuysFuel: z.boolean('Choose who pays for fuel.'),
  // Also use these for every matatu that has none yet.
  forOthers: z.boolean().default(false),
}).strict().superRefine((terms, ctx) => {
  if (terms.basis === 'TARGET' && !terms.dailyTarget)
    ctx.addIssue({ code: 'custom', path: ['dailyTarget'], message: 'Enter the daily target.' })
}).transform((terms) => terms.basis === 'ALL' ? { ...terms, dailyTarget: null } : terms)

const takingFields = z.object({
  id,
  truckId: named('Choose the matatu.'),
  day: day('Choose the day.'),
  worked: z.boolean().default(true),
  target: amount('Enter the target for this day.').nullish().transform((v) => v ?? null),
  amount: amount('Enter the amount handed over.').nullish().transform((v) => v ?? null),
  crewPay: amount('Enter what the crew was paid.').nullish().transform((v) => v ?? 0),
  fees: amount('Enter the fees paid.').nullish().transform((v) => v ?? 0),
  driverId: choice,
  conductor: text(100),
  reason: z.enum(keys(TAKINGS_REASONS), 'Choose the reason.').nullish().transform((v) => v || null),
  note: text(300),
}).strict()

// What counts depends on how this matatu hands over its money, so the rules are built from that.
export const takingSchema = (basis: TakingsBasis) => takingFields.transform((t) => ({
  ...t,
  amount: t.worked ? t.amount : 0,
  target: basis === 'TARGET' ? t.target : null,
  // Under a target the crew settles these from its own share.
  crewPay: t.worked && basis === 'ALL' ? t.crewPay : 0,
  fees: t.worked && basis === 'ALL' ? t.fees : 0,
  driverId: t.worked ? t.driverId : null,
  conductor: t.worked ? t.conductor : null,
  reason: !t.worked || (basis === 'TARGET' && (t.amount ?? 0) < (t.target ?? 0)) ? t.reason : null,
})).superRefine((t, ctx) => {
  const need = (path: string, message: string) => ctx.addIssue({ code: 'custom', path: [path], message })
  if (basis === 'TARGET' && !t.target) need('target', 'Enter the target for this day.')
  if (t.amount === null) need('amount', 'Enter the amount handed over. Enter 0 if there was none.')
  else if (!t.reason && !t.worked) need('reason', 'Choose why it did not work.')
  else if (!t.reason && basis === 'TARGET' && t.amount < (t.target ?? 0)) need('reason', 'Choose why it was short.')
  if (t.reason === 'OTHER' && !t.note) need('note', 'Say what happened.')
}).transform((t) => ({ ...t, amount: t.amount ?? 0 }))

export type TakingState = 'NOT_WORKED' | 'SHORT' | 'MET' | 'RECORDED'
export const takingState = (t: { worked: boolean; basis: TakingsBasis; target: number | null; amount: number }): TakingState =>
  !t.worked ? 'NOT_WORKED' : t.basis === 'ALL' ? 'RECORDED' : t.amount < (t.target ?? 0) ? 'SHORT' : 'MET'

// The first thing wrong, in the words shown beside its box.
export const firstProblem = (error: z.ZodError) => ({ error: error.issues[0].message, field: String(error.issues[0].path[0] ?? '') || null })
// "Bamburi  Ltd" and "bamburi ltd" are one customer.
export const customerKey = (name: string) => name.trim().replace(/\s+/g, ' ').toLowerCase()
