import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { randomUUID } from 'node:crypto'
import { NextRequest } from 'next/server'
import prisma from '@/lib/prisma'

vi.mock('@/lib/session', () => ({ getAppSession: async () => ({ user: { id: 'test', role: 'ADMIN' } }) }))
import { POST } from '@/app/api/fuel/route'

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
const entry = (overrides: Record<string, unknown>) => POST(new NextRequest('http://localhost/api/fuel', {
  method: 'POST', body: JSON.stringify({
    truckId, date: day(-4), liters: 50, costPerLiter: 100,
    previousOdometer: 1000, odometerReading: 1000, attendantName: 'Synthetic test',
    ...overrides,
  }),
}))

describe.skipIf(!enabled)('fuel transaction against PostgreSQL', () => {
  beforeAll(async () => {
    await prisma.truck.create({ data: {
      id: truckId, registration: truckId, make: 'Test', model: 'Test', year: 2024, currentMileage: 1000,
    } })
  })
  afterAll(async () => {
    await prisma.fuelRecord.deleteMany({ where: { truckId } })
    await prisma.truck.delete({ where: { id: truckId } })
    await prisma.$disconnect()
  })
  it('handles full, partial and next full fills without assigning false partial efficiency', async () => {
    expect((await entry({ fullTank: true })).status).toBe(201)
    expect((await entry({ date: day(-3), odometerReading: 1100, liters: 10 })).status).toBe(201)
    expect((await entry({ date: day(-2), previousOdometer: 1100, odometerReading: 1300, liters: 20, fullTank: true })).status).toBe(201)
    const rows = await prisma.fuelRecord.findMany({ where: { truckId }, orderBy: { date: 'asc' } })
    expect(rows.map(row => row.efficiencyKmpl)).toEqual([null, null, 10])
    expect(rows[2].efficiencyLiters).toBe(30)
    expect(rows[2].efficiencyDistance).toBe(300)
  })
  it('rejects stale and backdated submissions without changing mileage or records', async () => {
    expect((await entry({ previousOdometer: 1000, odometerReading: 1400 })).status).toBe(409)
    expect((await entry({ previousOdometer: 1300, odometerReading: 1400 })).status).toBe(409)
    expect(await prisma.fuelRecord.count({ where: { truckId } })).toBe(3)
    expect((await prisma.truck.findUniqueOrThrow({ where: { id: truckId } })).currentMileage).toBe(1300)
  })
  it('allows only one concurrent submission from the same mileage', async () => {
    const body = { date: day(-1), previousOdometer: 1300, odometerReading: 1400 }
    const results = await Promise.all([entry(body), entry(body)])
    expect(results.map(result => result.status).sort()).toEqual([201, 409])
    expect(await prisma.fuelRecord.count({ where: { truckId } })).toBe(4)
    expect((await prisma.truck.findUniqueOrThrow({ where: { id: truckId } })).currentMileage).toBe(1400)
  })
  it('saves fill-ups for different vehicles at the same time without conflicts', async () => {
    const others = Array.from({ length: 5 }, (_, i) => truckId + '-' + i)
    try {
      await prisma.truck.createMany({ data: others.map(id => ({
        id, registration: id, make: 'Test', model: 'Test', year: 2024, currentMileage: 1000,
      })) })
      const results = await Promise.all(others.map(id => entry({ truckId: id, odometerReading: 1100 })))
      expect(results.map(result => result.status)).toEqual(others.map(() => 201))
    } finally {
      await prisma.fuelRecord.deleteMany({ where: { truckId: { in: others } } })
      await prisma.truck.deleteMany({ where: { id: { in: others } } })
    }
  })
})
