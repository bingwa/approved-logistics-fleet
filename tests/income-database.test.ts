import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { randomUUID } from 'node:crypto'
import { NextRequest } from 'next/server'
import prisma from '@/lib/prisma'

const state = vi.hoisted(() => ({ id: '', role: 'MANAGER' }))
vi.mock('@/lib/session', () => ({ getAppSession: async () => ({ user: { ...state } }) }))
import { GET as listTrips, POST as addTrip } from '@/app/api/trips/route'
import { PUT as editTrip } from '@/app/api/trips/[id]/route'
import { POST as addCost } from '@/app/api/trips/[id]/costs/route'
import { POST as addPayment } from '@/app/api/trips/[id]/payments/route'
import { GET as options } from '@/app/api/trips/options/route'
import { GET as listTakings, POST as addTaking } from '@/app/api/takings/route'
import { PUT as setTerms } from '@/app/api/takings/terms/route'
import { voidRecord, type VoidKind } from '@/lib/void-record'
import { moveDay, nairobiDay } from '@/lib/income'
import type { TripRow } from '@/lib/trips'

// Explicit opt-in, and only ever the dedicated mfleet_test database.
const enabled = process.env.MFLEET_DATABASE_TESTS === '1'
if (enabled && new URL(process.env.DATABASE_URL!).pathname !== '/mfleet_test')
  throw new Error('Database tests run only against the mfleet_test database')

const id = 'test-' + randomUUID()
const truck = id + '-truck', matatu = id + '-matatu', second = id + '-matatu-2', driverUser = id + '-driver', driver = id + '-profile'
const customer = 'Customer ' + id
const today = nairobiDay(), yesterday = moveDay(today, -1)
const send = (body: unknown, method = 'POST', query = '') => new NextRequest('http://localhost/api/test' + query, { method, body: method === 'GET' ? undefined : JSON.stringify(body) })
const at = (tripId: string) => ({ params: Promise.resolve({ id: tripId }) })
const as = (role: string, userId = id) => Object.assign(state, { id: userId, role })
const trip = (extra: object = {}) => ({ truckId: truck, driverId: driver, customer, startedOn: yesterday, origin: 'Mombasa', destination: 'Nairobi', ...extra })
const save = async (extra: object = {}) => {
  const res = await addTrip(send(trip(extra)))
  const body = await res.json()
  return { status: res.status, id: body.tripId as string, error: body.error as string, field: body.field as string }
}
const trips = async () => ((await (await listTrips()).json()).trips as TripRow[]).filter((t) => t.truck.id === truck)
const one = async (tripId: string) => (await trips()).find((t) => t.id === tripId)
const pay = (tripId: string, amount: number, extra: object = {}) => addPayment(send({ amount, paidOn: today, method: 'MPESA', ...extra }), at(tripId))
const cancel = (kind: VoidKind, record: string) => voidRecord(send({ reason: 'Entered by mistake' }), kind, record)
type Day = { truckId?: string; id: string; terms: object | null; suggestedDriverId: string | null; lastConductor: string | null; taking: ({ id: string } & Record<string, unknown>) | null }
const day = async (on: string, vehicle = matatu) =>
  ((await (await listTakings(send(null, 'GET', '?day=' + on))).json()).vehicles as Day[]).find((v) => v.id === vehicle)
const take = (extra: object) => addTaking(send({ truckId: matatu, day: today, target: 4000, ...extra }))
const terms = (extra: object) => setTerms(send({ truckId: matatu, basis: 'TARGET', dailyTarget: 4000, crewBuysFuel: true, ...extra }, 'PUT'))

describe.skipIf(!enabled)('trips and daily takings against PostgreSQL', () => {
  beforeAll(async () => {
    as('MANAGER')
    await prisma.user.createMany({ data: [
      { id, email: id + '@example.test', name: 'Income test', role: 'MANAGER' },
      { id: driverUser, email: driverUser + '@example.test', name: 'Driver test', role: 'DRIVER' },
    ] })
    await prisma.truck.createMany({ data: ([[truck, 'TRUCK'], [matatu, 'MATATU'], [second, 'MATATU']] as const).map(([t, vehicleType]) => ({
      id: t, registration: t, make: 'Test', model: 'Test', year: 2024, currentMileage: 5000, startingMileage: 5000, vehicleType,
    })) })
    await prisma.driverProfile.create({ data: {
      id: driver, userId: driverUser, fullName: 'Driver ' + id, phone: '0700000000', licenseNumber: id, licenseClass: 'CE', licenseExpiry: new Date('2030-01-01'),
      assignments: { create: { truckId: matatu, startedAt: new Date(Date.now() - 5 * 86400000) } },
    } })
  })
  afterAll(async () => {
    const own = { truckId: { in: [truck, matatu, second] } }
    await prisma.trip.deleteMany({ where: own })
    await prisma.dailyTaking.deleteMany({ where: own })
    await prisma.customer.deleteMany({ where: { nameKey: { contains: id } } })
    await prisma.driverProfile.delete({ where: { id: driver } })
    for (const t of [truck, matatu, second]) await prisma.truck.delete({ where: { id: t } })
    await prisma.user.deleteMany({ where: { id: { in: [id, driverUser] } } })
    await prisma.$disconnect()
  })

  it('works out the price, the costs and what is left to pay', async () => {
    const { id: t } = await save({ priceBasis: 'TONNE', rate: 2850.5, tonnes: 28, costs: [{ kind: 'ALLOWANCE', amount: 6000 }] })
    expect(await one(t)).toMatchObject({ customer, spent: 6000, startedOn: yesterday, money: { price: 79814, left: 79814, state: 'UNPAID' } })
    expect((await addCost(send({ kind: 'TOLLS', amount: 1200 }), at(t))).status).toBe(201)
    expect((await pay(t, 30000)).status).toBe(201)
    expect(await one(t)).toMatchObject({ spent: 7200, money: { paid: 30000, left: 49814, state: 'PART_PAID' } })
    // Never more than is owed, and the price never below what was paid.
    expect((await pay(t, 49814.01)).status).toBe(409)
    expect((await editTrip(send(trip({ rate: 29999 }), 'PUT'), at(t))).status).toBe(409)
    expect((await editTrip(send(trip(), 'PUT'), at(t))).status).toBe(409)
    expect((await pay(t, 49814)).status).toBe(201)
    expect((await one(t))?.money).toMatchObject({ left: 0, state: 'PAID' })
  })

  it('counts a payment once when it is sent twice, and lets only one of two people record the last one', async () => {
    const { id: t } = await save({ rate: 50000 })
    const same = randomUUID()
    expect([(await pay(t, 50000, { id: same })).status, (await pay(t, 50000, { id: same })).status]).toEqual([201, 201])
    expect((await one(t))?.money?.paid).toBe(50000)
    const { id: other } = await save({ rate: 50000 })
    expect((await Promise.all([pay(other, 40000), pay(other, 40000)])).map((r) => r.status).sort()).toEqual([201, 409])
    expect((await one(other))?.money?.paid).toBe(40000)
    const again = randomUUID()
    expect([(await save({ id: again })).status, (await save({ id: again })).status]).toEqual([201, 201])
    expect((await trips()).filter((x) => x.id === again)).toHaveLength(1)
  })

  it('needs a price before a payment, which can be added later', async () => {
    const { id: t } = await save()
    expect((await one(t))?.money?.state).toBe('NO_PRICE')
    expect((await pay(t, 100)).status).toBe(409)
    expect((await editTrip(send(trip({ rate: 65000, deliveredOn: today, deliveryNote: 'DN 7' }), 'PUT'), at(t))).status).toBe(200)
    expect(await one(t)).toMatchObject({ deliveredOn: today, deliveryNote: 'DN 7', money: { price: 65000 } })
  })

  it('keeps one customer however the name is typed', async () => {
    await save({ customer: '  ' + customer.toUpperCase().replace(' ', '   ') })
    expect(await prisma.customer.count({ where: { nameKey: { contains: id } } })).toBe(1)
  })

  it('voids a mistake, but never a trip that has been paid for', async () => {
    const { id: t } = await save({ rate: 9000, costs: [{ kind: 'PARKING', amount: 300 }] })
    await pay(t, 4000)
    expect((await cancel('trips', t)).status).toBe(409)
    const before = (await one(t))!
    expect((await cancel('trip-payments', before.money!.payments[0].id)).status).toBe(200)
    expect((await cancel('trip-costs', before.costs[0].id)).status).toBe(200)
    expect(await one(t)).toMatchObject({ spent: 0, money: { left: 9000, state: 'UNPAID' } })
    expect((await cancel('trips', t)).status).toBe(200)
    expect(await one(t)).toBeUndefined()
    expect((await cancel('trips', t)).status).toBe(409)
    expect((await pay(t, 100)).status).toBe(409)
  })

  it('refuses the wrong kind of vehicle', async () => {
    expect((await save({ truckId: matatu })).status).toBe(409)
    expect((await take({ truckId: truck, amount: 4000 })).status).toBe(409)
    expect((await setTerms(send({ truckId: truck, basis: 'ALL', crewBuysFuel: false }, 'PUT'))).status).toBe(409)
  })

  it('lets drivers log their own trips without ever seeing the money', async () => {
    const { id: managers } = await save({ rate: 70000, driverId: null })
    try {
      as('DRIVER', driverUser)
      expect((await save({ rate: 1000 })).status).toBe(403)
      const { id: t } = await save({ driverId: null, costs: [{ kind: 'TOLLS', amount: 500 }] })
      const seen = await trips()
      expect(seen.find((x) => x.id === t)).toMatchObject({ driverId: driver, spent: 500, money: null })
      expect(seen.every((x) => x.money === null)).toBe(true)
      expect(seen.some((x) => x.id === managers)).toBe(false)
      expect((await addCost(send({ kind: 'TOLLS', amount: 5 }), at(managers))).status).toBe(409)
      const refused = await Promise.all([pay(t, 5), editTrip(send(trip(), 'PUT'), at(t)), cancel('trips', t), listTakings(send(null, 'GET')), take({ amount: 1 }), terms({})])
      expect(refused.map((r) => r.status)).toEqual([403, 403, 403, 403, 403, 403])
      expect(await (await options()).json()).toMatchObject({ drivers: [], customers: [] })
      as('VIEWER')
      expect((await trips()).every((x) => x.money === null)).toBe(true)
      expect((await save()).status).toBe(403)
    } finally {
      as('MANAGER')
    }
    expect((await (await options()).json()).customers).toContain(customer)
  })

  it('records one day per matatu, on the terms it had that day', async () => {
    expect((await take({ amount: 4000 })).status).toBe(409)
    expect((await terms({})).status).toBe(200)
    expect(await day(today)).toMatchObject({ terms: { basis: 'TARGET', dailyTarget: 4000, crewBuysFuel: true }, suggestedDriverId: driver, taking: null })
    expect((await take({ amount: 3000 })).status).toBe(400)
    // Both at once: only one is kept.
    const both = await Promise.all([1, 2].map(() => take({ amount: 3000, reason: 'BREAKDOWN', driverId: driver, conductor: 'Conductor A' })))
    expect(both.map((r) => r.status).sort()).toEqual([201, 409])
    expect((await terms({ basis: 'ALL', crewBuysFuel: false })).status).toBe(200)
    const saved = await day(today)
    expect(saved).toMatchObject({ terms: { basis: 'ALL' }, lastConductor: 'Conductor A', taking: { basis: 'TARGET', target: 4000, amount: 3000, crewBuysFuel: true, state: 'SHORT' } })
    // Voided, the day can be entered again; other days are untouched.
    expect((await cancel('takings', saved!.taking!.id)).status).toBe(200)
    expect((await day(today))?.taking).toBeNull()
    expect((await take({ amount: 9000, crewPay: 2300 })).status).toBe(201)
    expect((await day(today))?.taking).toMatchObject({ state: 'RECORDED', crewPay: 2300, target: null })
    expect((await day(yesterday))?.taking).toBeNull()
    expect((await listTakings(send(null, 'GET', '?day=' + moveDay(today, 1)))).status).toBe(400)
  })

  it('can give the same terms to every matatu that has none', async () => {
    expect((await day(today, second))?.terms).toBeNull()
    expect((await terms({ dailyTarget: 5000, forOthers: true })).status).toBe(200)
    expect((await day(today, second))?.terms).toMatchObject({ dailyTarget: 5000 })
  })
})
