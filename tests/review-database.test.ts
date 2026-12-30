import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { randomUUID } from 'node:crypto'
import { NextRequest } from 'next/server'
import prisma from '@/lib/prisma'

const state = vi.hoisted(() => ({ id: '', role: 'MANAGER' }))
vi.mock('@/lib/session', () => ({ getAppSession: async () => ({ user: state }) }))
import { GET as listFuel, POST as addFuel } from '@/app/api/fuel/route'
import { POST as addService } from '@/app/api/maintenance/route'
import { GET as list } from '@/app/api/review/route'
import { PATCH } from '@/app/api/review/[id]/route'
import { voidRecord } from '@/lib/void-record'
import { syncNotifications } from '@/lib/notifications'

// Explicit opt-in, and only ever the dedicated mfleet_test database.
const enabled = process.env.MFLEET_DATABASE_TESTS === '1'
if (enabled && new URL(process.env.DATABASE_URL!).pathname !== '/mfleet_test')
  throw new Error('Database tests run only against the mfleet_test database')

const id = 'test-' + randomUUID(), other = id + '-2'
const day = (offset: number) => new Date(Date.now() + offset * 86400000).toISOString()
const send = (body: unknown, query = '') => new NextRequest('http://localhost/api/test' + query, { method: 'POST', body: JSON.stringify(body) })
const fill = (extra: object, query = '') => addFuel(send({
  truckId: id, date: day(-5), liters: 60, costPerLiter: 180, odometerReading: 5000, ...extra,
}, query))
const service = (extra: object, query = '') => addService(send({
  truckId: id, serviceDate: day(-1), serviceType: 'SERVICE', maintenanceCategory: 'PREVENTIVE', workAreas: ['OIL_FILTERS'],
  description: 'Routine oil and filter service', laborCost: 3000, vendorName: 'Garage ' + id, ...extra,
}, query))
type Row = { id: string; recordId: string; registration: string; outcome: string | null; checks: { code: string }[] } & Record<string, unknown>
const mine = async () => {
  const body = await (await list()).json() as { open: Row[]; checked: Row[] }
  const own = (r: Row) => r.registration.startsWith(id)
  return { open: body.open.filter(own), checked: body.checked.filter(own) }
}
const mark = (review: string, correct: boolean) => PATCH(send({ correct }), { params: Promise.resolve({ id: review }) })
const codes = async (res: Response) => ((await res.json()).checks as { code: string }[]).map((c) => c.code)

describe.skipIf(!enabled)('entry checks and the review list against PostgreSQL', () => {
  beforeAll(async () => {
    state.id = id
    await prisma.user.create({ data: { id, email: id + '@example.test', name: 'Review test', role: 'MANAGER' } })
    await prisma.truck.createMany({ data: [id, other].map((t) => ({
      id: t, registration: t, make: 'Test', model: 'Test', year: 2024, currentMileage: 5000, startingMileage: 5000, tankCapacity: 100,
    })) })
  })
  afterAll(async () => {
    const trucks = { truckId: { in: [id, other] } }
    await prisma.fuelRecord.deleteMany({ where: trucks })
    await prisma.maintenanceRecord.deleteMany({ where: trucks })
    await prisma.notification.deleteMany({ where: { userId: id } })
    for (const t of [id, other]) await prisma.truck.delete({ where: { id: t } })
    await prisma.user.delete({ where: { id } })
    await prisma.$disconnect()
  })

  it('saves nothing until the person confirms, then puts the entry on the list', async () => {
    expect((await fill({ receiptNumber: id })).status).toBe(201)
    expect((await fill({ liters: 5000 })).status).toBe(400)
    const odd = { date: day(-3), odometerReading: 5300, liters: 150 }
    const asked = await fill(odd, '?check=1')
    expect([asked.status, await codes(asked)]).toEqual([200, ['TANK']])
    const refused = await fill(odd)
    expect([refused.status, await codes(refused)]).toEqual([422, ['TANK']])
    // Confirming one point does not cover another.
    expect((await fill({ ...odd, confirmed: ['PRICE'] })).status).toBe(422)
    expect(await prisma.fuelRecord.count({ where: { truckId: id } })).toBe(1)
    expect((await mine()).open).toEqual([])

    expect((await fill({ ...odd, confirmed: ['TANK'], note: 'Filled a drum too' })).status).toBe(201)
    expect((await mine()).open).toMatchObject([{
      kind: 'fuel', liters: 150, total: 27000, note: 'Filled a drum too', enteredByName: 'Review test', checks: [{ code: 'TANK' }],
    }])
  })

  it('finds a receipt number used for another vehicle', async () => {
    const res = await fill({ truckId: other, receiptNumber: ' ' + id.toUpperCase() }, '?check=1')
    expect(await codes(res)).toEqual(['RECEIPT'])
  })

  it('tells managers, and only managers, until the entry is dealt with', async () => {
    const alerts = () => prisma.notification.count({ where: { userId: id, actionUrl: '/review', dismissedAt: null } })
    const flagged = async () => (await (await listFuel()).json()).fuelRecords.find((r: { truckId: string; liters: number }) => r.truckId === id && r.liters === 150).review
    await syncNotifications(id)
    await syncNotifications(id)
    expect(await alerts()).toBe(1)
    expect(await flagged()).toMatchObject({ outcome: null })
    const [entry] = (await mine()).open
    state.role = 'DRIVER'
    expect([(await list()).status, (await mark(entry.id, true)).status]).toEqual([403, 403])
    expect(await flagged()).toBeUndefined()
    state.role = 'MANAGER'
    expect((await mark(entry.id, true)).status).toBe(200)
    expect((await mark(entry.id, true)).status).toBe(409)
    expect(await mine()).toMatchObject({ open: [], checked: [{ outcome: 'CONFIRMED', reviewedByName: 'Review test' }] })
    // Undo puts it back; voiding the record closes it for good.
    expect((await mark(entry.id, false)).status).toBe(200)
    expect((await mine()).open).toHaveLength(1)
    expect((await voidRecord(send({ reason: 'Litres typed wrong' }), 'fuel', entry.recordId)).status).toBe(200)
    expect(await mine()).toMatchObject({ open: [], checked: [{ outcome: 'VOIDED', voidReason: 'Litres typed wrong' }] })
    expect((await mark(entry.id, false)).status).toBe(409)
  })

  it('does the same for services', async () => {
    expect((await service({})).status).toBe(200)
    const again = await service({ laborCost: 4000 })
    expect([again.status, await codes(again)]).toEqual([422, ['REPEAT_SERVICE']])
    expect(await codes(await service({ serviceDate: day(-2), mileageAtService: 5400, nextServiceMileage: 155000 }, '?check=1'))).toEqual(['NEXT_SERVICE'])
    expect(await prisma.maintenanceRecord.count({ where: { truckId: id } })).toBe(1)
    expect((await service({ laborCost: 4000, confirmed: ['REPEAT_SERVICE'] })).status).toBe(200)
    const [entry] = (await mine()).open
    expect(entry).toMatchObject({ kind: 'maintenance', total: 4000, enteredByName: 'Review test' })
    expect((await voidRecord(send({ reason: 'Entered twice' }), 'maintenance', entry.recordId)).status).toBe(200)
    expect((await mine()).open).toEqual([])
  })
})
