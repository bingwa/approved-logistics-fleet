import { describe, expect, it } from 'vitest'
import { customerKey, moveDay, nairobiDay, takingSchema, takingState, termsSchema, tripMoney, tripPaymentSchema, tripSchema } from '@/lib/income'

const trip = { truckId: 't', startedOn: '2026-12-01', origin: 'Mombasa', destination: 'Nairobi' }
const problem = (r: { success: boolean; error?: { issues: { path: PropertyKey[]; message: string }[] } }) =>
  r.success ? null : r.error!.issues[0].path[0]
const tripProblem = (extra: object) => problem(tripSchema.safeParse({ ...trip, ...extra }))
const taking = { truckId: 'm', day: '2026-12-01' }
const target = (extra: object) => takingSchema('TARGET').safeParse({ ...taking, target: 4000, ...extra })
const all = (extra: object) => takingSchema('ALL').safeParse({ ...taking, ...extra })

describe('a trip', () => {
  it('needs only the truck, the day and the route', () => {
    expect(tripSchema.parse(trip)).toMatchObject({ customer: null, rate: null, tonnes: null, deliveredOn: null, costs: [] })
  })
  it('keeps empty boxes as not given', () => {
    expect(tripSchema.parse({ ...trip, customer: '  ', cargo: '', deliveryNote: '', driverId: '' }))
      .toMatchObject({ customer: null, cargo: null, deliveryNote: null, driverId: null })
  })
  it.each([
    ['origin', { origin: ' ' }], ['startedOn', { startedOn: moveDay(nairobiDay(), 1) }], ['startedOn', { startedOn: '2026-02-30' }],
    ['deliveredOn', { deliveredOn: '2026-11-30' }], ['tonnes', { tonnes: 28000 }], ['rate', { rate: -5 }],
    ['tonnes', { priceBasis: 'TONNE', rate: 2500 }], ['rate', { priceBasis: 'TONNE', rate: 90_000_000, tonnes: 28 }],
    ['costs', { costs: [{ kind: 'TOLLS', amount: 0 }] }], ['distanceKm', { distanceKm: 0 }],
  ])('points at %s when it is wrong', (field, extra) => expect(tripProblem(extra)).toBe(field))
  it('accepts today, which in Nairobi starts three hours before UTC', () => {
    expect(nairobiDay(new Date('2026-12-27T21:30:00Z'))).toBe('2026-12-28')
    expect(tripProblem({ startedOn: nairobiDay() })).toBeNull()
  })
})

describe('what a trip is owed', () => {
  const money = (price: number | null, ...paid: number[]) => tripMoney({ price, costs: [{ amount: 1500.1 }, { amount: 0.2 }], payments: paid.map((amount) => ({ amount })) })
  it.each([
    [null, [], 'NO_PRICE', null], [0, [], 'NO_CHARGE', 0], [80000, [], 'UNPAID', 80000],
    [80000, [30000], 'PART_PAID', 50000], [80000, [30000, 50000], 'PAID', 0], [0.3, [0.1, 0.2], 'PAID', 0],
  ])('price %s with payments %s is %s', (price, paid, state, left) =>
    expect(money(price, ...paid)).toMatchObject({ state, left, spent: 1500.3 }))
  it('refuses a payment of nothing or from the future', () => {
    const pay = { amount: 100, paidOn: '2026-12-01', method: 'MPESA' }
    expect(tripPaymentSchema.safeParse(pay).success).toBe(true)
    expect(problem(tripPaymentSchema.safeParse({ ...pay, amount: 0.001 }))).toBe('amount')
    expect(problem(tripPaymentSchema.safeParse({ ...pay, paidOn: moveDay(nairobiDay(), 1) }))).toBe('paidOn')
  })
})

describe('a day of takings', () => {
  it('under a target asks why only when it fell short', () => {
    expect(target({ amount: 4000 }).data).toMatchObject({ amount: 4000, reason: null })
    expect(problem(target({ amount: 3999 }))).toBe('reason')
    expect(target({ amount: 0, reason: 'BREAKDOWN' }).data).toMatchObject({ amount: 0, reason: 'BREAKDOWN' })
    // A reason left over from before the amount was corrected is dropped.
    expect(target({ amount: 4500, reason: 'BREAKDOWN' }).data?.reason).toBeNull()
    expect(problem(target({}))).toBe('amount')
    expect(problem(target({ target: null, amount: 100 }))).toBe('target')
  })
  it('with every fare handed over has no target, but keeps what the crew and fees cost', () => {
    expect(all({ amount: 9000, crewPay: 2300, fees: 500, target: 4000 }).data).toMatchObject({ target: null, crewPay: 2300, fees: 500, reason: null })
    expect(target({ amount: 4000, crewPay: 2300 }).data?.crewPay).toBe(0)
  })
  it('that was not worked needs a reason and no money', () => {
    expect(problem(target({ worked: false }))).toBe('reason')
    expect(target({ worked: false, reason: 'SERVICE', amount: 500, driverId: 'd', conductor: 'X' }).data)
      .toMatchObject({ amount: 0, driverId: null, conductor: null, target: 4000 })
    expect(problem(all({ worked: false, reason: 'OTHER' }))).toBe('note')
  })
  it('is met, short, not worked or simply recorded', () => {
    const state = (extra: object) => takingState({ worked: true, basis: 'TARGET', target: 4000, amount: 4000, ...extra })
    expect([state({}), state({ amount: 10 }), state({ worked: false }), state({ basis: 'ALL', target: null })]).toEqual(['MET', 'SHORT', 'NOT_WORKED', 'RECORDED'])
  })
  it('has terms that always say who buys the fuel', () => {
    expect(problem(termsSchema.safeParse({ truckId: 'm', basis: 'ALL' }))).toBe('crewBuysFuel')
    expect(problem(termsSchema.safeParse({ truckId: 'm', basis: 'TARGET', crewBuysFuel: true }))).toBe('dailyTarget')
    expect(termsSchema.parse({ truckId: 'm', basis: 'ALL', dailyTarget: 4000, crewBuysFuel: false }).dailyTarget).toBeNull()
  })
})

it('treats spacing and capitals as the same customer', () => expect(customerKey(' Bamburi   LTD ')).toBe('bamburi ltd'))
