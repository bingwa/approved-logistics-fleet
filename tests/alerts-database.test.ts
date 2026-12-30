import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { randomUUID } from 'node:crypto'
import { NextRequest } from 'next/server'
import prisma from '@/lib/prisma'

const state = vi.hoisted(() => ({ id: '', role: 'MANAGER' }))
vi.mock('@/lib/session', () => ({ getAppSession: async () => ({ user: state }) }))
import { GET as bell, PATCH as act } from '@/app/api/notifications/route'
import { GET as settings, PUT as saveSettings } from '@/app/api/settings/route'
import { alertPerson } from '@/lib/daily-alerts'
import { digest } from '@/lib/auth-security'

// Explicit opt-in, and only ever the dedicated mfleet_test database.
const enabled = process.env.MFLEET_DATABASE_TESTS === '1'
if (enabled && new URL(process.env.DATABASE_URL!).pathname !== '/mfleet_test')
  throw new Error('Database tests run only against the mfleet_test database')

const id = 'test-' + randomUUID(), viewer = id + '-viewer'
const day = (offset: number) => new Date(Date.now() + offset * 86400000)
type Alert = { id: string; title: string; message: string; actionUrl: string }
// Other test files have vehicles and drivers of their own at the same time.
const mine = async () => ((await (await bell()).json()).notifications as Alert[]).filter((a) => a.message.startsWith(id))
const health = async () => (await mine()).filter((a) => /^\/(vehicles|drivers)\//.test(a.actionUrl)).map((a) => a.title).sort()
const repair = (daysAgo: number) => prisma.maintenanceRecord.create({ data: {
  truckId: id, serviceDate: day(-daysAgo), serviceType: 'MAINTENANCE', maintenanceCategory: 'CORRECTIVE', workAreas: ['BRAKES'],
  description: 'Brake pads', laborCost: 5000, vendorName: 'Test garage', status: 'COMPLETED', createdBy: id,
} })

describe.skipIf(!enabled)('daily alerts against PostgreSQL', () => {
  const sent = vi.fn()
  beforeAll(async () => {
    state.id = id
    await prisma.user.createMany({ data: [
      { id, email: id + '@example.test', role: 'MANAGER' }, { id: viewer, email: viewer + '@example.test', role: 'VIEWER' },
    ] })
    await prisma.truck.create({ data: { id, registration: id, make: 'Test', model: 'Test', year: 2024, currentMileage: 1000, startingMileage: 1000 } })
    await prisma.driverProfile.create({ data: {
      id, fullName: id + ' Driver', phone: '0700000000', licenseNumber: id, licenseClass: 'C', licenseExpiry: day(-5), status: 'ON_DUTY', assignedTruckId: id,
    } })
    await repair(40)
    await repair(10)
    // Nothing may leave this machine: the sender is made up and the request is caught.
    vi.stubEnv('RESEND_API_KEY', 'test-key')
    vi.stubEnv('AUTH_EMAIL_FROM', 'alerts@example.test')
    vi.stubGlobal('fetch', async (url: string, init: { body: string }) => {
      sent(url, JSON.parse(init.body))
      return new Response('{}', { status: 200 })
    })
  })
  afterAll(async () => {
    vi.unstubAllEnvs()
    vi.unstubAllGlobals()
    await prisma.notification.deleteMany({ where: { userId: { in: [id, viewer] } } })
    await prisma.maintenanceRecord.deleteMany({ where: { truckId: id } })
    await prisma.driverProfile.delete({ where: { id } })
    await prisma.truck.delete({ where: { id } })
    await prisma.notificationPreference.deleteMany({ where: { userId: id } })
    await prisma.authThrottle.deleteMany({ where: { key: { startsWith: 'morning-email:' + digest(id + ':' + new Date(Date.now() + 3 * 3600000).toISOString().slice(0, 10)) } } })
    await prisma.user.deleteMany({ where: { id: { in: [id, viewer] } } })
    await prisma.$disconnect()
  })

  it('tells managers about repeat repairs and licences, once, and clears what is put right', async () => {
    const both = ['Driving licence expired', 'Repairs keep coming back']
    expect(await health()).toEqual(both)
    expect(await health()).toEqual(both)
    Object.assign(state, { id: viewer, role: 'VIEWER' })
    expect(await health()).toEqual([])
    Object.assign(state, { id, role: 'MANAGER' })
    // Cleared stays cleared while it lasts. Once put right, going wrong again is a new alert.
    const { licenseExpiry } = await prisma.driverProfile.findUniqueOrThrow({ where: { id } })
    const renew = (date: Date) => prisma.driverProfile.update({ where: { id }, data: { licenseExpiry: date } })
    const licence = (await mine()).find((a) => a.title === both[0])!
    await act(new NextRequest('http://localhost/api/notifications', { method: 'PATCH', body: JSON.stringify({ action: 'clear', ids: [licence.id] }) }))
    expect(await health()).toEqual(['Repairs keep coming back'])
    await renew(day(400))
    expect(await health()).toEqual(['Repairs keep coming back'])
    await renew(licenseExpiry)
    expect(await health()).toEqual(both)
  })

  it('emails only those who turned it on, and only once a day', async () => {
    const person = () => prisma.user.findUniqueOrThrow({ where: { id }, select: { id: true, email: true, role: true, notificationPreferences: true } })
    expect((await (await settings()).json()).settings).toMatchObject({ notifications: { fuel: true, email: false }, delivery: { email: true } })
    expect(await alertPerson(await person())).toBe(false)
    const on = { push: true, maintenance: true, compliance: false, fuel: true, email: true }
    expect((await saveSettings(new NextRequest('http://localhost/api/settings', { method: 'PUT', body: JSON.stringify({ notifications: on }) }))).status).toBe(200)
    expect(await alertPerson(await person())).toBe(true)
    expect(await alertPerson(await person())).toBe(false)
    expect(sent).toHaveBeenCalledOnce()
    const [url, message] = sent.mock.calls[0]
    expect(url).toBe('https://api.resend.com/emails')
    expect(message).toMatchObject({ to: id + '@example.test', from: 'alerts@example.test' })
    expect(message.text).toContain('Repairs keep coming back: ' + id)
    // Documents were switched off, so they stay out of the email as well.
    expect(message.text).not.toContain('Required document missing')
  })
})
