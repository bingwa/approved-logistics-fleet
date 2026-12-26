import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { randomUUID } from 'node:crypto'
import { NextRequest } from 'next/server'
import prisma from '@/lib/prisma'

const state = vi.hoisted(() => ({ id: '', role: 'MANAGER' }))
vi.mock('@/lib/session', () => ({ getAppSession: async () => ({ user: state }) }))
import { POST as addFuel } from '@/app/api/fuel/route'
import { POST as voidFuel } from '@/app/api/fuel/[id]/void/route'
import { GET as listFuel } from '@/app/api/fuel/route'

// Explicit opt-in, and only ever the dedicated mfleet_test database.
const enabled = process.env.MFLEET_DATABASE_TESTS === '1'
if (enabled) {
  const url = new URL(process.env.DATABASE_URL!)
  if (url.pathname !== '/mfleet_test') {
    throw new Error('Database tests run only against the mfleet_test database')
  }
}
const truckId = 'test-' + randomUUID()
const day = (offset: number) => new Date(Date.now() + offset * 86400000).toISOString()
const fill = (overrides: Record<string, unknown>) => addFuel(new NextRequest('http://localhost/api/fuel', {
  method: 'POST', body: JSON.stringify({
    truckId, date: day(-3), liters: 40, costPerLiter: 180,
    odometerReading: 5200, ...overrides,
  }),
}))
const voiding = (id: string, reason: unknown) => voidFuel(
  new NextRequest('http://localhost/api/fuel/' + id + '/void', { method: 'POST', body: JSON.stringify({ reason }) }),
  { params: Promise.resolve({ id }) },
)

describe.skipIf(!enabled)('voiding records against PostgreSQL', () => {
  const ids: string[] = []
  beforeAll(async () => {
    state.id = truckId
    await prisma.user.create({ data: { id: truckId, email: truckId + '@example.test', role: 'MANAGER' } })
    await prisma.truck.create({ data: {
      id: truckId, registration: truckId, make: 'Test', model: 'Test', year: 2024, currentMileage: 5000, startingMileage: 5000,
    } })
    for (const body of [{}, { date: day(-2), odometerReading: 5450, liters: 45 }]) {
      const res = await fill(body)
      ids.push((await res.json()).fuelRecordId)
    }
  })
  afterAll(async () => {
    await prisma.fuelRecord.deleteMany({ where: { truckId } })
    await prisma.truck.delete({ where: { id: truckId } })
    await prisma.user.delete({ where: { id: truckId } })
    await prisma.$disconnect()
  })
  it('refuses drivers and empty reasons', async () => {
    state.role = 'DRIVER'
    expect((await voiding(ids[1], 'Typed the wrong odometer')).status).toBe(403)
    state.role = 'MANAGER'
    expect((await voiding(ids[1], 'no')).status).toBe(400)
  })
  it('voids the latest fill, keeps it for audit, hides it and rolls the odometer back', async () => {
    expect((await voiding(ids[1], 'Typed the wrong odometer')).status).toBe(200)
    const row = await prisma.fuelRecord.findUniqueOrThrow({ where: { id: ids[1] } })
    expect(row.voidReason).toBe('Typed the wrong odometer')
    expect(row.voidedById).toBe(truckId)
    expect((await prisma.truck.findUniqueOrThrow({ where: { id: truckId } })).currentMileage).toBe(5200)
    const listed = (await (await listFuel()).json()).fuelRecords.map((r: { id: string }) => r.id)
    expect(listed).not.toContain(ids[1])
    expect(listed).toContain(ids[0])
    // The next fill continues from the restored odometer.
    expect((await fill({ date: day(-1), odometerReading: 5300 })).status).toBe(201)
  })
})
