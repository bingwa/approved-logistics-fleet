import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

const mocks = vi.hoisted(() => ({
  session: vi.fn(),
  prisma: {
    user: { findUnique: vi.fn() },
    authThrottle: { deleteMany: vi.fn() },
    truck: { findMany: vi.fn(), findUnique: vi.fn(), create: vi.fn(), update: vi.fn() },
    maintenanceRecord: { findMany: vi.fn() },
  },
  compare: vi.fn(),
  checks: vi.fn(),
}))
vi.mock('next-auth', () => ({ getServerSession: mocks.session }))
vi.mock('@/lib/prisma', () => ({ default: mocks.prisma }))
vi.mock('bcryptjs', () => ({ default: { compare: mocks.compare, hashSync: () => 'dummy-hash' } }))
vi.mock('@/lib/auth-security', async importOriginal => ({
  ...await importOriginal<typeof import('@/lib/auth-security')>(),
  allowAttempt: async () => true,
}))
vi.mock('@/lib/daily-alerts', () => ({ runDailyAlerts: mocks.checks }))

import { getAppSession } from '@/lib/session'
import type { NextApiRequest, NextApiResponse } from 'next'
import { decode, encode } from 'next-auth/jwt'
import { authOptions } from '@/lib/auth'
import { GET as attachment } from '@/app/api/files/[name]/route'
import { GET as listTrucks, POST as createTruck } from '@/app/api/trucks/route'
import { GET as getTruck, PUT as updateTruck } from '@/app/api/trucks/[id]/route'
import { GET as maintenance } from '@/app/api/maintenance/route'
import { GET as checkNotifications } from '@/app/api/notifications/check/route'

const context = { params: Promise.resolve({ id: 'truck-1' }) }
const vehicle = { registration: 'TEST 001', make: 'Test', model: 'Van', year: '2024', currentMileage: '100' }
function request(body?: unknown, method = 'POST') {
  return new NextRequest('http://localhost/api/trucks', {
    method, ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  })
}
function signedIn(role = 'ADMIN', isActive = true) {
  mocks.session.mockResolvedValue({ user: { id: 'user-1', role: 'ADMIN' } })
  mocks.prisma.user.findUnique.mockResolvedValue({ id: 'user-1', role, isActive })
}

beforeEach(() => {
  vi.resetAllMocks()
  vi.unstubAllEnvs()
  mocks.session.mockResolvedValue(null)
})

describe('account access', () => {
  it('does not query accounts for anonymous requests', async () => {
    expect(await getAppSession()).toBeNull()
    expect(mocks.prisma.user.findUnique).not.toHaveBeenCalled()
  })
  it('rejects disabled accounts with existing sessions', async () => {
    signedIn('ADMIN', false)
    expect(await getAppSession()).toBeNull()
  })
  it('rejects deleted accounts with existing sessions', async () => {
    signedIn()
    mocks.prisma.user.findUnique.mockResolvedValue(null)
    expect(await getAppSession()).toBeNull()
  })
  it('uses the current role instead of the old JWT role', async () => {
    signedIn('VIEWER')
    expect((await getAppSession())?.user.role).toBe('VIEWER')
  })
  it('fails closed when account lookup fails', async () => {
    signedIn()
    mocks.prisma.user.findUnique.mockRejectedValue(new Error('database unavailable'))
    expect((await listTrucks()).status).toBe(500)
    expect(mocks.prisma.truck.findMany).not.toHaveBeenCalled()
  })
})

// Through next-auth itself, since it is what decides whether the cookie survives.
describe('a sign-in while the database is away', () => {
  const secret = 'test-secret', name = 'next-auth.session-token'
  const read = async (token: string) => {
    const { getServerSession } = await vi.importActual<typeof import('next-auth')>('next-auth')
    let sent: string[] = []
    const res = { getHeader: () => sent, setHeader: (_: string, value: string[]) => { sent = value } }
    const session = await getServerSession({ headers: {}, cookies: { [name]: token } } as unknown as NextApiRequest, res as unknown as NextApiResponse,
      { ...authOptions, secret, logger: { error() {} } })
    return { user: session?.user, cookie: sent.map(c => c.split(';')[0].split('=')).find(([key]) => key === name)![1] }
  }
  const signIn = () => encode({ secret, token: { sub: 'user-1', role: 'MANAGER', authVersion: 2 } })
  const account = { isActive: true, role: 'MANAGER', authVersion: 2, name: 'Test', email: 'synthetic@example.test' }
  const away = () => mocks.prisma.user.findUnique.mockRejectedValueOnce(new Error("Can't reach database server"))
  beforeEach(() => { vi.spyOn(console, 'error').mockImplementation(() => {}) })

  it('is kept, and works again once the database is back', async () => {
    away()
    const during = await read(await signIn())
    expect(during.user).toMatchObject({ id: 'user-1', role: 'MANAGER' })
    expect(await decode({ secret, token: during.cookie })).toMatchObject({ sub: 'user-1', authVersion: 2 })
    mocks.prisma.user.findUnique.mockResolvedValueOnce(account)
    expect((await read(during.cookie)).user).toMatchObject({ id: 'user-1', role: 'MANAGER' })
  })
  it.each([
    ['disabled', { ...account, isActive: false }], ['deleted', null], ['given a new password', { ...account, authVersion: 3 }],
  ])('still ends at the next check when the account was %s meanwhile', async (_, now) => {
    away()
    const { cookie } = await read(await signIn())
    mocks.prisma.user.findUnique.mockResolvedValueOnce(now)
    const after = await read(cookie)
    expect(after.user).toMatchObject({ id: '' })
    expect((await decode({ secret, token: after.cookie }))?.sub).toBe('')
  })
  it('takes a changed role at the next check', async () => {
    away()
    const { cookie } = await read(await signIn())
    mocks.prisma.user.findUnique.mockResolvedValueOnce({ ...account, role: 'VIEWER' })
    expect((await read(cookie)).user?.role).toBe('VIEWER')
  })
  it('opens nothing meanwhile, and does not say the session has ended', async () => {
    signedIn()
    mocks.prisma.user.findUnique.mockRejectedValue(new Error("Can't reach database server"))
    const file = { params: Promise.resolve({ name: '00000000-0000-0000-0000-000000000000.pdf' }) }
    const replies = await Promise.all([listTrucks(), getTruck(request(undefined, 'GET'), context), maintenance(request(undefined, 'GET')), attachment(request(undefined, 'GET'), file)])
    for (const reply of replies) {
      expect(reply.status).toBeGreaterThanOrEqual(500)
      expect(await reply.text()).not.toContain('session has ended')
    }
    expect(mocks.prisma.truck.findMany).not.toHaveBeenCalled()
  })
})

describe('protected routes', () => {
  it('denies anonymous truck list, detail, create, update and maintenance', async () => {
    const responses = await Promise.all([
      listTrucks(), getTruck(request(undefined, 'GET'), context),
      createTruck(request(vehicle)), updateTruck(request({ make: 'Changed' }, 'PUT'), context),
      maintenance(request(undefined, 'GET')),
    ])
    expect(responses.map(r => r.status)).toEqual([401, 401, 401, 401, 401])
    expect(mocks.prisma.truck.findMany).not.toHaveBeenCalled()
    expect(mocks.prisma.truck.findUnique).not.toHaveBeenCalled()
    expect(mocks.prisma.truck.create).not.toHaveBeenCalled()
    expect(mocks.prisma.truck.update).not.toHaveBeenCalled()
    expect(mocks.prisma.maintenanceRecord.findMany).not.toHaveBeenCalled()
  })
  it.each(['VIEWER', 'DRIVER', 'USER'])('denies %s truck writes', async role => {
    signedIn(role)
    expect((await createTruck(request(vehicle))).status).toBe(403)
    expect((await updateTruck(request({ make: 'Changed' }, 'PUT'), context)).status).toBe(403)
    expect(mocks.prisma.truck.create).not.toHaveBeenCalled()
    expect(mocks.prisma.truck.update).not.toHaveBeenCalled()
  })
  it.each(['ADMIN', 'MANAGER'])('allows validated %s truck writes', async role => {
    signedIn(role)
    mocks.prisma.truck.create.mockResolvedValue({ id: 'truck-1' })
    mocks.prisma.truck.update.mockResolvedValue({ id: 'truck-1' })
    expect((await createTruck(request(vehicle))).status).toBe(201)
    expect(mocks.prisma.truck.create).toHaveBeenCalledWith({
      data: { ...vehicle, year: 2024, currentMileage: 100, startingMileage: 100, vehicleType: 'TRUCK', status: 'ACTIVE' },
    })
    expect((await updateTruck(request({ make: 'Changed' }, 'PUT'), context)).status).toBe(200)
    expect(mocks.prisma.truck.update).toHaveBeenCalledWith({
      where: { id: 'truck-1' }, data: { make: 'Changed' },
    })
  })
  it.each([{ id: 'other' }, { fuelRecords: { deleteMany: {} } }, { currentMileage: 0 }, {}])(
    'rejects unsafe update %j without writing', async body => {
      signedIn()
      expect((await updateTruck(request(body, 'PUT'), context)).status).toBe(400)
      expect(mocks.prisma.truck.update).not.toHaveBeenCalled()
    },
  )
  it.each(['-1', '10km', '', 1.5, null])('rejects invalid mileage %j', async mileage => {
    signedIn()
    expect((await createTruck(request({ ...vehicle, currentMileage: mileage }))).status).toBe(400)
    expect(mocks.prisma.truck.create).not.toHaveBeenCalled()
  })
  it('rejects malformed JSON without writing', async () => {
    signedIn()
    const invalid = new NextRequest('http://localhost/api/trucks', { method: 'POST', body: '{' })
    expect((await createTruck(invalid)).status).toBe(400)
    expect(mocks.prisma.truck.create).not.toHaveBeenCalled()
  })
  it('allows authenticated reads and retains the missing-truck response', async () => {
    signedIn('VIEWER')
    mocks.prisma.truck.findMany.mockResolvedValue([{ id: 'truck-1' }])
    expect(await (await listTrucks()).json()).toEqual({ trucks: [{ id: 'truck-1' }], count: 1 })
    mocks.prisma.truck.findUnique.mockResolvedValue(null)
    expect((await getTruck(request(undefined, 'GET'), context)).status).toBe(404)
  })
})

describe('scheduler', () => {
  it.each([undefined, '', 'wrong-secret'])('denies absent or incorrect secret %s', async secret => {
    vi.stubEnv('CRON_SECRET', secret === undefined ? undefined : 'test-secret')
    const req = new NextRequest('http://localhost/api/notifications/check', {
      method: 'POST', headers: secret ? { authorization: 'Bearer ' + secret } : {},
    })
    expect((await checkNotifications(req)).status).toBe(401)
    expect(mocks.checks).not.toHaveBeenCalled()
  })
  it('runs only with the configured secret', async () => {
    vi.stubEnv('CRON_SECRET', 'test-secret')
    const run = () => checkNotifications(new NextRequest('http://localhost/api/notifications/check', { headers: { authorization: 'Bearer test-secret' } }))
    mocks.checks.mockResolvedValueOnce({ people: 2, emailed: 1, failed: 0 })
    expect((await run()).status).toBe(200)
    expect(mocks.checks).toHaveBeenCalledOnce()
    // The scheduler's log must show it when someone was missed.
    mocks.checks.mockResolvedValueOnce({ people: 2, emailed: 0, failed: 1 })
    expect((await run()).status).toBe(500)
  })
})

describe('credentials provider', () => {
  // NextAuth keeps the configured authorize callback on provider.options.
  const provider = authOptions.providers[0] as typeof authOptions.providers[0] & {
    options: { authorize: (credentials: { email: string; password: string }) => Promise<unknown> }
  }
  const login = () => provider.options.authorize({ email: 'synthetic@example.test', password: 'synthetic' })
  it('rejects disabled accounts at login', async () => {
    mocks.prisma.user.findUnique.mockResolvedValue({ isActive: false, password: 'hash' })
    expect(await login()).toBeNull()
    expect(mocks.compare).toHaveBeenCalled()
  })
  it('rejects an incorrect password', async () => {
    mocks.prisma.user.findUnique.mockResolvedValue({ isActive: true, password: 'hash' })
    mocks.compare.mockResolvedValue(false)
    expect(await login()).toBeNull()
  })
  it('returns identity and role without the password hash', async () => {
    mocks.prisma.user.findUnique.mockResolvedValue({
      id: 'user-1', email: 'synthetic@example.test', name: 'Test', role: 'MANAGER',
      isActive: true, password: 'hash',
    })
    mocks.compare.mockResolvedValue(true)
    expect(await login()).toEqual({
      id: 'user-1', email: 'synthetic@example.test', name: 'Test', role: 'MANAGER',
      authVersion: undefined,
    })
  })
})
