import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { randomUUID } from 'node:crypto'
import { NextRequest } from 'next/server'
import prisma from '@/lib/prisma'

const state = vi.hoisted(() => ({ role: 'ADMIN', signedIn: true }))
vi.mock('@/lib/session', () => ({
  getAppSession: async () => (state.signedIn ? { user: { id: 'vehicle-test', role: state.role } } : null),
}))
import { GET as list, POST as add } from '@/app/api/trucks/route'
import { GET as detail, PUT as edit } from '@/app/api/trucks/[id]/route'
import { GET as picture } from '@/app/api/trucks/[id]/photo/route'

const enabled = process.env.MFLEET_DATABASE_TESTS === '1'
if (enabled && new URL(process.env.DATABASE_URL!).pathname !== '/mfleet_test')
  throw new Error('Database tests run only against the mfleet_test database')

const tag = randomUUID().slice(0, 8).toUpperCase()
const jpeg = 'data:image/jpeg;base64,' + Buffer.from([0xff, 0xd8, 0xff, 0xe0, 9, 8, 7, 0xff, 0xd9]).toString('base64')
const request = (body?: unknown) => new NextRequest('http://localhost/api/trucks', {
  method: 'POST', ...(body === undefined ? {} : { body: JSON.stringify(body) }),
})
const vehicle = (plate: string, extra: Record<string, unknown> = {}) => ({
  registration: `T-${tag}-${plate}`, make: 'Test', model: 'Test', year: 2024, currentMileage: 0, ...extra,
})
const at = (id: string) => ({ params: Promise.resolve({ id }) })

describe.skipIf(!enabled)('vehicle identity and photo', () => {
  beforeEach(() => Object.assign(state, { role: 'ADMIN', signedIn: true }))
  afterAll(async () => {
    await prisma.truck.deleteMany({ where: { registration: { startsWith: `T-${tag}` } } })
    await prisma.$disconnect()
  })

  it('keeps chassis and engine numbers unique however they are typed', async () => {
    const first = await add(request(vehicle('A', { chassisNumber: ` jal ${tag} 01 `, engineNumber: `4hk1-${tag}` })))
    expect(first.status).toBe(201)
    expect((await first.json()).truck).toMatchObject({ chassisNumber: `JAL${tag}01`, engineNumber: `4HK1-${tag}` })
    const sameChassis = await add(request(vehicle('B', { chassisNumber: `JAL${tag}01` })))
    expect(sameChassis.status).toBe(409)
    expect((await sameChassis.json()).error).toContain('chassis number')
    const sameEngine = await add(request(vehicle('B', { engineNumber: `4HK1 -${tag}` })))
    expect(sameEngine.status).toBe(409)
    expect((await sameEngine.json()).error).toContain('engine number')
    const samePlate = await add(request(vehicle('A')))
    expect((await samePlate.json()).error).toContain('registration')
  })

  it('allows any number of vehicles without them, and explains a bad one', async () => {
    for (const plate of ['C', 'D'])
      expect((await add(request(vehicle(plate, { chassisNumber: '', engineNumber: ' ' })))).status).toBe(201)
    const bad = await add(request(vehicle('E', { chassisNumber: 'AB#1' })))
    expect(bad.status).toBe(400)
    expect((await bad.json()).error).toContain('chassis number')
  })

  it('saves, serves, keeps and removes a photo', async () => {
    const created = await add(request(vehicle('F', { photo: jpeg })))
    const { id } = (await created.json()).truck
    const url = async () => (await (await detail(request(), at(id))).json()).truck.photoUrl
    expect(await url()).toContain(`/api/trucks/${id}/photo?v=`)
    const listed = (await (await list()).json()).trucks.find((t: { id: string }) => t.id === id)
    expect(listed.photoUrl).toContain('/photo?v=')
    expect(listed.photo).toBeUndefined()
    // Anyone signed in may see it; nobody else.
    state.role = 'VIEWER'
    const shown = await picture(request(), at(id))
    expect('data:image/jpeg;base64,' + Buffer.from(await shown.arrayBuffer()).toString('base64')).toBe(jpeg)
    expect((await edit(request({ photo: null }), at(id))).status).toBe(403)
    state.signedIn = false
    expect((await picture(request(), at(id))).status).toBe(401)
    Object.assign(state, { role: 'ADMIN', signedIn: true })
    // Other edits leave it alone; only an explicit removal clears it.
    expect((await edit(request({ make: 'Changed' }), at(id))).status).toBe(200)
    expect((await picture(request(), at(id))).status).toBe(200)
    expect((await edit(request({ photo: 'data:text/html;base64,PGI+' }), at(id))).status).toBe(400)
    expect((await edit(request({ photo: null }), at(id))).status).toBe(200)
    expect((await picture(request(), at(id))).status).toBe(404)
    expect(await url()).toBeUndefined()
  })
})
