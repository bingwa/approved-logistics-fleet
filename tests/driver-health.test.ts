import { describe, expect, it } from 'vitest'
import { driverHealth, measuredTanks, type DriverFill } from '@/lib/driver-health'

const now = new Date('2026-12-20T09:00:00Z')
const ago = (days: number) => new Date(now.getTime() - days * 86400000)
const vehicles = new Map([
  ['t', { id: 't', registration: 'KDA 001A', vehicleType: 'TRUCK' as const }],
  ['m', { id: 'm', registration: 'KDB 002B', vehicleType: 'MATATU' as const }],
])
let id = 0
// Full tanks 400 km apart, five days between them, the last one `end` days ago.
const run = (driverId: string | null, kmpl: number[], end: number, extra: Partial<DriverFill> = {}): DriverFill[] =>
  kmpl.map((e, i) => ({
    id: String(++id), truckId: 't', driverId, date: ago(end + (kmpl.length - 1 - i) * 5), odometerReading: 1000 + i * 400, liters: 400 / e, costPerLiter: 180,
    totalCost: (400 / e) * 180, fullTank: true, efficiencyDistance: 400, efficiencyLiters: 400 / e, questioned: false, ...extra,
  }))
const base = { id: 'a', licenseClass: 'C', licenseExpiry: ago(-400), status: 'ON_DUTY', assignedTruckId: 't' as string | null, past: [] as string[] }
type Reviews = Parameters<typeof driverHealth>[0]['reviews']
const health = (fills: DriverFill[], driver: Partial<typeof base> = {}, reviews: Reviews = []) =>
  driverHealth({ driver: { ...base, ...driver }, vehicles, fills: fills.filter((f) => f.driverId === 'a'), tanks: measuredTanks(fills), reviews }, now)
const of = (h: ReturnType<typeof health>, area: string) => h.findings.filter((f) => f.area === area)

describe('whose tank it was', () => {
  it('counts a tank for a driver only when every fill-up in it was theirs', () => {
    const by = (...who: (string | null)[]) => measuredTanks(run(null, who.map(() => 4), 1).map((f, i) => ({ ...f, driverId: who[i] }))).map((t) => t.by)
    // The first full tank opens the first stretch, so it measures nothing itself.
    expect(by('a', 'a', 'b', 'b', null, 'b')).toEqual(['a', null, 'b', null, null])
    // A top-up by someone else along the way makes it shared.
    const [open, top, close] = run('a', [4, 4, 4], 1)
    const topped = [open, { ...top, driverId: 'b', fullTank: false, efficiencyDistance: null, efficiencyLiters: null }, close]
    expect(measuredTanks(topped)).toMatchObject([{ by: null, drivers: new Set(['a', 'b']) }])
  })
  it('leaves out figures that are still being questioned', () => {
    const fills = run('a', [4, 4, 4], 1)
    fills[1].questioned = true
    expect(measuredTanks(fills)).toEqual([])
  })
})

describe('driver health', () => {
  const others = run('b', [4, 4, 4, 4, 4], 60)
  it('compares fuel use with others on the same vehicle and prices the difference', () => {
    const h = health([...others, ...run('a', [3.2, 3.2, 3.2, 3.2], 5)])
    // 1,200 km at 3.2 instead of 4 km/L is 75 L more, at KSh 180.
    expect(of(h, 'FUEL')).toMatchObject([{ level: 'WATCH', title: 'Uses 25% more fuel than usual' }])
    expect(of(h, 'FUEL')[0].detail).toBe('3.2 km/L on KDA 001A, which does 4 with others. About KSh 13,500 extra over 1,200 km.')
    // Nobody has driven it since, so the vehicle is the first thing to rule out.
    expect(of(h, 'FUEL')[0].step).toContain('have the vehicle checked first')
    expect(h.vehicles).toEqual([{ truckId: 't', registration: 'KDA 001A', vehicleType: 'TRUCK', assigned: true, tanks: 3, kmpl: expect.closeTo(3.2), usual: expect.closeTo(4) }])
    const since = health([...others, ...run('a', [3.2, 3.2, 3.2, 3.2], 30), ...run('b', [4, 4], 5)])
    expect(of(since, 'FUEL')[0].step).toContain('Ask about loads')
  })
  it('does not flag small differences, and says when a driver uses less', () => {
    expect(of(health([...others, ...run('a', [3.8, 3.8, 3.8, 3.8], 5)]), 'FUEL')[0]).toMatchObject({ level: 'GOOD', title: 'Fuel use is normal' })
    expect(of(health([...others, ...run('a', [5, 5, 5, 5], 5)]), 'FUEL')[0]).toMatchObject({ level: 'GOOD', title: 'Uses 20% less fuel than usual' })
  })
  it('says what is missing rather than guess', () => {
    const title = (fills: DriverFill[]) => of(health(fills), 'FUEL')[0]
    expect(title(others)).toMatchObject({ level: 'UNKNOWN', title: 'No fill-ups recorded for this driver' })
    expect(title([...others, ...run('a', [2, 2], 5)])).toMatchObject({ level: 'UNKNOWN', title: 'Not enough full tanks to compare', detail: expect.stringContaining('1 of 3') })
    expect(title(run('a', [4, 4, 4, 4], 5))).toMatchObject({ level: 'UNKNOWN', title: 'Nobody to compare with yet' })
  })
  it('puts an expired licence first, and questions a class that may not fit the vehicle', () => {
    const h = health([...others, ...run('a', [3, 3, 3, 3], 5)], { licenseExpiry: ago(3) })
    expect(h.findings[0]).toMatchObject({ area: 'LICENCE', level: 'ACT', detail: 'It ran out 3 days ago, and KDA 001A is assigned to this driver.' })
    expect(of(health([], { licenseExpiry: ago(3), status: 'INACTIVE' }), 'LICENCE')[0].level).toBe('WATCH')
    expect(of(health([], { licenseExpiry: ago(-1) }), 'LICENCE')[0]).toMatchObject({ level: 'WATCH', detail: 'It expires in 1 day.' })
    const fit = (licenseClass: string, assignedTruckId: string | null) => of(health([], { licenseClass, assignedTruckId }), 'LICENCE')[0].title
    expect(fit('B2', 't')).toBe('Class B2 may not cover KDA 001A')
    expect(fit('C', 'm')).toBe('Class C may not cover KDB 002B')
    // Old-style and fitting classes, and drivers without a vehicle, are left alone.
    for (const [c, t] of [['C1', 't'], ['D1', 'm'], ['BCE', 'm'], ['B2', null]] as const) expect(fit(c, t)).toBe('Licence in order')
  })
  it('lists entries to check, and a pattern of wrong ones, but not those found right', () => {
    const fills = run('a', [4, 4], 5)
    const entries = (...outcomes: Reviews[number]['outcome'][]) => of(health(fills, {}, outcomes.map((outcome) => ({ outcome, date: ago(10) }))), 'ENTRIES').map((f) => [f.level, f.title])
    expect(entries('CONFIRMED', 'CONFIRMED', 'VOIDED')).toEqual([['GOOD', 'Nothing to check in their fill-ups']])
    expect(entries(null, 'VOIDED', 'VOIDED')).toEqual([['WATCH', '2 fill-ups found wrong in 6 months'], ['WATCH', '1 fill-up waiting to be checked']])
  })
})
