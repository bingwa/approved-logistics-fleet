import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { randomUUID } from 'node:crypto'
import { NextRequest } from 'next/server'
import prisma from '@/lib/prisma'

const state = vi.hoisted(() => ({ id: '', role: 'ADMIN' }))
vi.mock('@/lib/session', () => ({ getAppSession: async () => (state.id ? { user: state } : null) }))
import { GET, POST, PUT } from '@/app/api/setup/route'
import { GET as tour, POST as sawTour } from '@/app/api/tour/route'
import { POST as addVehicle } from '@/app/api/trucks/route'

const enabled = process.env.MFLEET_DATABASE_TESTS === '1'
if (enabled && new URL(process.env.DATABASE_URL!).pathname !== '/mfleet_test')
  throw new Error('Database tests run only against the mfleet_test database')

const id = 'setup-test-' + randomUUID()
const plate = id.slice(0, 24)
const request = (method: string, body: unknown) =>
  new NextRequest('http://localhost/api/setup', { method, body: JSON.stringify(body) })
const fleet = { name: 'Synthetic Haulage', operation: 'LOGISTICS' }
const row = () => prisma.fleetProfile.findUnique({ where: { id: 'fleet' } })

// The fleet profile is a single shared row, so only this file may touch it.
describe.skipIf(!enabled)('fleet setup', () => {
  beforeAll(async () => {
    state.id = id
    await prisma.user.create({ data: { id, email: id + '@example.test', role: 'ADMIN', password: 'unused' } })
  })
  beforeEach(async () => {
    state.id = id
    state.role = 'ADMIN'
    await prisma.fleetProfile.deleteMany()
  })
  afterAll(async () => {
    await prisma.fleetProfile.deleteMany()
    await prisma.truck.deleteMany({ where: { registration: plate } })
    await prisma.user.deleteMany({ where: { id } })
    await prisma.$disconnect()
  })

  it('is only for signed-in fleet managers', async () => {
    for (const role of ['DRIVER', 'VIEWER', 'USER']) {
      state.role = role
      expect((await GET()).status).toBe(403)
      expect((await PUT(request('PUT', fleet))).status).toBe(403)
      expect((await POST(request('POST', { action: 'complete' }))).status).toBe(403)
    }
    state.id = ''
    expect((await GET()).status).toBe(401)
    expect(await row()).toBeNull()
  })

  it('saves fleet details, stores blanks as not given, and names the field that is wrong', async () => {
    const bad = await PUT(request('PUT', { ...fleet, kraPin: '123' }))
    expect(bad.status).toBe(400)
    expect((await bad.json()).field).toBe('kraPin')
    expect((await (await PUT(request('PUT', { operation: 'SACCO' }))).json()).field).toBe('name')
    expect((await PUT(request('PUT', { ...fleet, phone: ' ', email: '', kraPin: 'p051234567x' }))).status).toBe(200)
    expect(await row()).toMatchObject({ ...fleet, phone: null, email: null, kraPin: 'P051234567X' })
  })

  it('remembers the step, can be put off, and resumes', async () => {
    await POST(request('POST', { action: 'defer' }))
    expect((await row())?.setupDeferredAt).not.toBeNull()
    await PUT(request('PUT', fleet))
    expect((await POST(request('POST', { action: 'progress', step: 2 }))).status).toBe(200)
    expect(await row()).toMatchObject({ setupStep: 2, setupDeferredAt: null, name: fleet.name })
    expect((await POST(request('POST', { action: 'progress', step: 99 }))).status).toBe(400)
  })

  it('finishes only once the fleet has a name and a vehicle', async () => {
    expect((await POST(request('POST', { action: 'complete' }))).status).toBe(409)
    expect((await row())?.setupCompletedAt ?? null).toBeNull()
    await PUT(request('PUT', fleet))
    const vehicle = { registration: plate, make: 'Test', model: 'Test', year: 2024, currentMileage: 0 }
    expect((await addVehicle(request('POST', vehicle))).status).toBe(201)
    const again = await addVehicle(request('POST', vehicle))
    expect(again.status).toBe(409)
    expect((await again.json()).error).toContain('already in your fleet')
    expect((await POST(request('POST', { action: 'complete' }))).status).toBe(200)
    const body = await (await GET()).json()
    expect(body.fleet.setupCompletedAt).not.toBeNull()
    expect(body.counts.vehicles).toBeGreaterThan(0)
  })

  it('offers the tour once to each person, whatever their role', async () => {
    state.role = 'DRIVER'
    expect(await (await tour()).json()).toEqual({ seen: false })
    expect((await sawTour()).status).toBe(200)
    expect(await (await tour()).json()).toEqual({ seen: true })
  })
})
