import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { randomUUID } from 'node:crypto'
import { NextRequest } from 'next/server'
import prisma from '@/lib/prisma'

const state = vi.hoisted(() => ({ id: '', role: 'ADMIN' }))
vi.mock('@/lib/session', () => ({ getAppSession: async () => ({ user: state }) }))
import { GET, POST } from '@/app/api/fuel/route'
import { GET as options } from '@/app/api/fuel/options/route'
import { POST as addDriver } from '@/app/api/drivers/route'
import { GET as driverPage, PUT as editDriver } from '@/app/api/drivers/[id]/route'
import { GET as driversHealth } from '@/app/api/drivers/health/route'
import { GET as detail, PUT as editTruck } from '@/app/api/trucks/[id]/route'
import { GET as fleetHealth } from '@/app/api/trucks/health/route'
import { GET as listServices, POST as addService } from '@/app/api/maintenance/route'
import { voidRecord } from '@/lib/void-record'
import { syncNotifications } from '@/lib/notifications'
import { serviceSchedule } from '@/lib/fleet-metrics'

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
    odometerReading: 1000,
    ...overrides,
  }),
}))

describe.skipIf(!enabled)('fuel transaction against PostgreSQL', () => {
  beforeAll(async () => {
    state.id = truckId
    await prisma.user.create({ data: { id: truckId, email: truckId + '@example.test', name: 'Fuel test', role: 'ADMIN' } })
    await prisma.truck.create({ data: {
      id: truckId, registration: truckId, make: 'Test', model: 'Test', year: 2024, currentMileage: 1000, startingMileage: 1000,
    } })
  })
  afterAll(async () => {
    await prisma.fuelRecord.deleteMany({ where: { truckId } })
    await prisma.driverProfile.deleteMany({ where: { licenseNumber: { startsWith: truckId } } })
    await prisma.notification.deleteMany({ where: { userId: truckId } })
    await prisma.truck.delete({ where: { id: truckId } })
    await prisma.user.deleteMany({ where: { id: { startsWith: truckId } } })
    await prisma.$disconnect()
  })
  it('handles full, partial and next full fills without assigning false partial efficiency', async () => {
    expect((await entry({ fullTank: true })).status).toBe(201)
    expect((await entry({ date: day(-3), odometerReading: 1100, liters: 10 })).status).toBe(201)
    expect((await entry({ date: day(-2), odometerReading: 1300, liters: 20, fullTank: true })).status).toBe(201)
    const rows = await prisma.fuelRecord.findMany({ where: { truckId }, orderBy: { date: 'asc' } })
    expect(rows.map(row => row.efficiencyKmpl)).toEqual([null, null, 10])
    expect(rows[2].efficiencyLiters).toBe(30)
    expect(rows[2].efficiencyDistance).toBe(300)
  })
  it('rejects readings that do not fit their place, without changing mileage or records', async () => {
    // The same moment twice, an odometer above a later fill-up, and one below an earlier one.
    expect((await entry({ date: (await prisma.fuelRecord.findFirstOrThrow({ where: { truckId } })).date.toISOString(), odometerReading: 1400 })).status).toBe(409)
    expect((await entry({ date: day(-2.5), odometerReading: 1400 })).status).toBe(409)
    expect((await entry({ date: day(-1), odometerReading: 1200 })).status).toBe(409)
    expect(await prisma.fuelRecord.count({ where: { truckId } })).toBe(3)
    expect((await prisma.truck.findUniqueOrThrow({ where: { id: truckId } })).currentMileage).toBe(1300)
  })
  it('saves the same fill-up only once when it is sent twice', async () => {
    const body = { date: day(-1), odometerReading: 1400 }
    const results = await Promise.all([entry(body), entry(body)])
    expect(results.map(result => result.status).sort()).toEqual([201, 409])
    expect(await prisma.fuelRecord.count({ where: { truckId } })).toBe(4)
    expect((await prisma.truck.findUniqueOrThrow({ where: { id: truckId } })).currentMileage).toBe(1400)
  })
  it('saves fill-ups for different vehicles at the same time without conflicts', async () => {
    const others = Array.from({ length: 5 }, (_, i) => truckId + '-' + i)
    try {
      await prisma.truck.createMany({ data: others.map(id => ({
        id, registration: id, make: 'Test', model: 'Test', year: 2024, currentMileage: 1000, startingMileage: 1000,
      })) })
      const results = await Promise.all(others.map(id => entry({ truckId: id, odometerReading: 1100 })))
      expect(results.map(result => result.status)).toEqual(others.map(() => 201))
    } finally {
      await prisma.fuelRecord.deleteMany({ where: { truckId: { in: others } } })
      // One at a time: alerts written by other test files hold several vehicles at once.
      for (const id of others) await prisma.truck.delete({ where: { id } })
    }
  })

  const live = () => prisma.fuelRecord.findMany({ where: { truckId, voidedAt: null }, orderBy: { date: 'asc' } })
  const at = { params: Promise.resolve({ id: truckId }) }
  const send = (body: unknown) => new NextRequest('http://localhost/api/test', { method: 'POST', body: JSON.stringify(body) })
  const mileage = async () => (await prisma.truck.findUniqueOrThrow({ where: { id: truckId } })).currentMileage

  it('places a late receipt in order and measures the fill-ups after it again', async () => {
    // Day -2 was a full tank after 300 km on 30 L; a forgotten 20 L from before it makes that 50 L.
    // The same litres within two days look like a double entry, so they are confirmed.
    const late = await entry({ date: day(-2.5), odometerReading: 1200, liters: 20, confirmed: ['REPEAT_FILL'] })
    expect(late.status).toBe(201)
    const rows = await live()
    expect(rows.map(r => r.odometerReading)).toEqual([1000, 1100, 1200, 1300, 1400])
    expect(rows[3]).toMatchObject({ previousOdometer: 1200, distanceCovered: 100, efficiencyLiters: 50, efficiencyKmpl: 6 })
    expect(await mileage()).toBe(1400)
    // Voiding it, though it is not the latest, puts everything back.
    expect((await voidRecord(send({ reason: 'Entered twice' }), 'fuel', (await late.json()).fuelRecordId)).status).toBe(200)
    expect((await live())[2]).toMatchObject({ previousOdometer: 1100, distanceCovered: 200, efficiencyLiters: 30, efficiencyKmpl: 10 })
    expect(await mileage()).toBe(1400)
  })

  it('corrects the starting odometer, but not past a later fill-up', async () => {
    await prisma.truck.update({ where: { id: truckId }, data: { createdAt: new Date(day(-10)) } })
    expect((await editTruck(send({ startingMileage: 1001 }), at)).status).toBe(409)
    expect((await editTruck(send({ startingMileage: 700, tankCapacity: '60' }), at)).status).toBe(200)
    expect((await live())[0]).toMatchObject({ previousOdometer: 700, distanceCovered: 300 })
    expect(await mileage()).toBe(1400)
    expect((await prisma.truck.findUniqueOrThrow({ where: { id: truckId } })).tankCapacity).toBe(60)
  })

  it('credits the driver, keeps assignment history, and hides others from a driver', async () => {
    const driver = (n: number, userId?: string) => ({
      fullName: 'Driver ' + n, phone: '0700000000', licenseNumber: truckId + n, licenseClass: 'C', status: 'AVAILABLE',
      kraPin: 'A' + String(Date.now() + n).slice(-9) + 'F', licenseExpiry: '2029-01-01T00:00:00Z', assignedTruckId: truckId, userId,
    })
    const mine = truckId + '-driver'
    await prisma.user.create({ data: { id: mine, email: mine + '@example.test', role: 'DRIVER' } })
    const first = (await (await addDriver(send(driver(1)))).json()).driver.id
    const second = (await (await addDriver(send(driver(2, mine)))).json()).driver.id
    const unassigned = driver(1)
    expect((await editDriver(send({ ...unassigned, assignedTruckId: null }), { params: Promise.resolve({ id: first }) })).status).toBe(200)
    const history = await prisma.driverAssignment.findMany({ where: { truckId }, orderBy: { startedAt: 'asc' } })
    expect(history.map(a => [a.driverId, !!a.endedAt])).toEqual([[first, true], [second, false]])
    const offered = await (await options()).json()
    expect(offered.ownFuelTank).toBe(false)
    expect(offered.drivers.find((d: { id: string }) => d.id === second).assignments).toHaveLength(1)

    expect((await entry({ date: day(-0.5), odometerReading: 1500, liters: 45, driverId: first, stationName: 'Test station', attendantName: 'ignored at a station' })).status).toBe(201)
    // A driver's own account logs only that driver, whatever is sent.
    Object.assign(state, { id: mine, role: 'DRIVER' })
    expect((await (await options()).json()).drivers).toEqual([])
    expect((await entry({ date: day(-0.3), odometerReading: 1600, liters: 40, driverId: first })).status).toBe(201)
    const seen = (await (await GET()).json()).fuelRecords.filter((r: { truckId: string }) => r.truckId === truckId)
    expect(seen.map((r: { driverName: string }) => r.driverName).slice(0, 2)).toEqual(['Driver 2', null])
    // A driver opens their own page, not another's, and not the fleet's; entries are for managers.
    const open = (id: string) => driverPage(send({}), { params: Promise.resolve({ id }) })
    expect([(await open(first)).status, (await driversHealth()).status]).toEqual([404, 403])
    const areas = async (id: string) => (await (await open(id)).json()).health.findings.map((f: { area: string }) => f.area).sort()
    expect(await areas(second)).toEqual(['FUEL', 'LICENCE'])
    Object.assign(state, { id: truckId, role: 'ADMIN' })
    const rows = (await live()).slice(-2)
    expect(rows[0]).toMatchObject({ driverId: first, enteredById: truckId, stationName: 'Test station', attendantName: null })
    expect(rows[1]).toMatchObject({ driverId: second, enteredById: mine })
    expect(await areas(second)).toEqual(['ENTRIES', 'FUEL', 'LICENCE'])
    // The first driver no longer has the vehicle, but it stays in their history.
    const health = (await (await open(first)).json()).health
    expect(health.vehicles).toMatchObject([{ truckId, assigned: false }])
    expect(health.recent).toMatchObject({ fills: 1, litres: 45 })
    const listed = (await (await driversHealth()).json()).drivers.find((d: { driverId: string }) => d.driverId === first)
    expect(listed.attention.map((f: { title: string }) => f.title))
      .toEqual(health.findings.filter((f: { level: string }) => ['ACT', 'WATCH'].includes(f.level)).map((f: { title: string }) => f.title))
  })

  it('checks a service odometer, and clears the alert once the service is done', async () => {
    const service = (daysAgo: number, extra: object) => addService(send({
      truckId, serviceDate: day(-daysAgo), serviceType: 'SERVICE', maintenanceCategory: 'PREVENTIVE', workAreas: ['OIL_FILTERS'],
      description: 'Routine oil and filter service', laborCost: 1000, vendorName: 'Test garage', ...extra,
    }))
    const alerts = () => prisma.notification.findMany({ where: { userId: truckId, truckId, type: 'MAINTENANCE', dismissedAt: null } })
    expect((await service(1, { mileageAtService: 1100 })).status).toBe(409)
    expect((await service(6, { mileageAtService: 5000 })).status).toBe(409)
    expect((await service(6, { mileageAtService: 900, nextServiceMileage: 1550 })).status).toBe(200)
    await syncNotifications(truckId)
    expect((await alerts()).map(a => [a.title, a.message.endsWith('50 km overdue')])).toEqual([['Service overdue', true]])
    expect((await service(0.01, { mileageAtService: 1600, nextServiceMileage: 11600 })).status).toBe(200)
    await syncNotifications(truckId)
    expect(await alerts()).toEqual([])
    const page = await (await detail(send({}), at)).json()
    expect(page.service).toMatchObject({ state: 'SCHEDULED', kmToDue: 10000 })
    // The service page works from the list, and must reach the same answer.
    const listed = (await (await listServices(new NextRequest('http://localhost/api/maintenance?truckId=' + truckId))).json()).maintenanceRecords
    expect(serviceSchedule([page.truck], listed).vehicles[0]).toMatchObject({ state: 'SCHEDULED', kmToDue: 10000 })
    expect(page.economy.fills).toBe((await live()).length)
    // The fleet list and the vehicle page give the same verdict. No documents are on file, so: act.
    const row = (await (await fleetHealth()).json()).vehicles.find((v: { truckId: string }) => v.truckId === truckId)
    expect(row).toEqual({ truckId, verdict: page.health.verdict, reason: page.health.findings[0].title })
    expect(row).toMatchObject({ verdict: 'ACT', reason: '4 documents missing or expired' })
  })
})
