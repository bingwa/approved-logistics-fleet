import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { randomUUID } from 'node:crypto'
import { NextRequest } from 'next/server'
import prisma from '@/lib/prisma'

const state = vi.hoisted(() => ({ role: 'MANAGER' }))
vi.mock('@/lib/session', () => ({ getAppSession: async () => ({ user: { id: 'test', role: state.role } }) }))
import { POST as addFuel } from '@/app/api/fuel/route'
import { POST as voidFuel } from '@/app/api/fuel/[id]/void/route'
import { GET as listFuel } from '@/app/api/fuel/route'

// Explicit opt-in, and never allow these tests against a hosted database.
const enabled = process.env.MFLEET_DATABASE_TESTS === '1'
if (enabled) {
  const url = new URL(process.env.DATABASE_URL!)
  if (url.hostname !== '127.0.0.1' || url.port !== '55432' || url.pathname !== '/mfleet_dev') {
    throw new Error('Database tests require the isolated local database')
  }
}
const truckId = 'test-' + randomUUID()
const day = (offset: number) => new Date(Date.now() + offset * 86400000).toISOString()
const fill = (overrides: Record<string, unknown>) => addFuel(new NextRequest('http://localhost/api/fuel', {
  method: 'POST', body: JSON.stringify({
    truckId, date: day(-3), liters: 40, costPerLiter: 180,
    previousOdometer: 5000, odometerReading: 5200, attendantName: 'Synthetic test', ...overrides,
  }),
}))
const voiding = (id: string, reason: unknown) => voidFuel(
  new NextRequest('http://localhost/api/fuel/' + id + '/void', { method: 'POST', body: JSON.stringify({ reason }) }),
  { params: Promise.resolve({ id }) },
)

describe.skipIf(!enabled)('voiding records against local PostgreSQL', () => {
  const ids: string[] = []
  beforeAll(async () => {
    await prisma.truck.create({ data: {
      id: truckId, registration: truckId, make: 'Test', model: 'Test', year: 2024, currentMileage: 5000,
    } })
    for (const body of [{}, { date: day(-2), previousOdometer: 5200, odometerReading: 5450 }]) {
      const res = await fill(body)
      ids.push((await res.json()).fuelRecordId)
    }
  })
  afterAll(async () => {
    await prisma.fuelRecord.deleteMany({ where: { truckId } })
    await prisma.truck.delete({ where: { id: truckId } })
    await prisma.$disconnect()
  })
  it('refuses drivers and empty reasons', async () => {
    state.role = 'DRIVER'
    expect((await voiding(ids[1], 'Typed the wrong odometer')).status).toBe(403)
    state.role = 'MANAGER'
    expect((await voiding(ids[1], 'no')).status).toBe(400)
  })
  it('only voids the latest fill, because later fills depend on earlier odometers', async () => {
    expect((await voiding(ids[0], 'Typed the wrong odometer')).status).toBe(409)
  })
  it('voids the latest fill, keeps it for audit, hides it and rolls the odometer back', async () => {
    expect((await voiding(ids[1], 'Typed the wrong odometer')).status).toBe(200)
    const row = await prisma.fuelRecord.findUniqueOrThrow({ where: { id: ids[1] } })
    expect(row.voidReason).toBe('Typed the wrong odometer')
    expect(row.voidedById).toBe('test')
    expect((await prisma.truck.findUniqueOrThrow({ where: { id: truckId } })).currentMileage).toBe(5200)
    const listed = (await (await listFuel()).json()).fuelRecords.map((r: { id: string }) => r.id)
    expect(listed).not.toContain(ids[1])
    expect(listed).toContain(ids[0])
    // The next fill continues from the restored odometer.
    expect((await fill({ date: day(-1), previousOdometer: 5200, odometerReading: 5300 })).status).toBe(201)
  })
})
