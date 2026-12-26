import { describe, expect, it } from 'vitest'
import { vehicleHealth } from '@/lib/vehicle-health'
import type { CoverageCell } from '@/lib/compliance'
import type { VehicleService } from '@/lib/fleet-metrics'

const now = new Date('2026-12-20T09:00:00Z')
const ago = (days: number) => new Date(now.getTime() - days * 86400000)
const cell = (documentType: CoverageCell['documentType'], state: CoverageCell['state'] = 'VALID', daysToExpiry: number | null = 200): CoverageCell =>
  ({ documentType, state, documentId: 'd', expiryDate: null, daysToExpiry })
const valid = [cell('INSURANCE'), cell('NTSA_INSPECTION')]
const schedule = (state: VehicleService['state'], extra = {}): VehicleService => ({
  truckId: 'a', registration: 'KDA 001A', model: '', state, recordId: 's', nextDue: null, daysToDue: null, nextDueKm: 1, kmToDue: 6000, lastService: null, spend: 0, ...extra,
})
// Full tanks, newest last, ten days apart: each drives 400 km at the given economy.
const tanks = (...kmpl: number[]) => kmpl.map((e, i) => ({
  date: ago((kmpl.length - i) * 10), liters: 400 / e, costPerLiter: 180, totalCost: (400 / e) * 180, distanceCovered: 400, efficiencyDistance: 400, efficiencyLiters: 400 / e,
}))
const repair = (days: number, workAreas: string[], extra = {}) => ({
  serviceDate: ago(days), maintenanceCategory: 'CORRECTIVE', status: 'COMPLETED', workAreas, vendorName: 'Kamau Garage', laborCost: 5000, spareParts: [{ totalPrice: 3000 }], ...extra,
})
const health = (over: Partial<Parameters<typeof vehicleHealth>[0]> = {}) =>
  vehicleHealth({ cells: valid, service: schedule('SCHEDULED'), fills: tanks(4, 4, 4, 4, 4, 4), services: [repair(100, ['OIL_FILTERS'], { maintenanceCategory: 'PREVENTIVE' })], ...over }, now)
const of = (h: ReturnType<typeof health>, area: string) => h.findings.filter((f) => f.area === area)

describe('vehicle health', () => {
  it('says a vehicle is working well only when the records show it', () => {
    expect(health().verdict).toBe('GOOD')
    expect(health({ fills: [] }).verdict).toBe('UNKNOWN')
    expect(health({ service: schedule('NO_SCHEDULE') }).verdict).toBe('UNKNOWN')
  })
  it('puts legal standing first, and names what is wrong', () => {
    const h = health({ cells: [cell('INSURANCE', 'EXPIRED', -12), cell('TGL_LICENSE', 'MISSING', null)], service: schedule('OVERDUE', { kmToDue: -350 }) })
    expect(h.verdict).toBe('ACT')
    expect(h.findings.slice(0, 2).map((f) => f.area)).toEqual(['PAPERS', 'SERVICE'])
    expect(h.findings[0].detail).toBe('Not covered to work today: Insurance (12 days overdue), TGL licence (not on file).')
    expect(h.findings[1].detail).toBe('350 km overdue.')
    expect(health({ cells: [cell('INSURANCE', 'EXPIRING', 1)] }).findings[0]).toMatchObject({ level: 'WATCH', detail: 'Insurance (expires in 1 day).' })
  })
  it('compares fuel economy with the vehicle’s own normal and prices the difference', () => {
    expect(of(health({ fills: tanks(4, 4, 4, 3.8, 3.8, 3.8) }), 'FUEL')[0].level).toBe('GOOD')
    expect(of(health({ fills: tanks(4, 4, 4, 3.5, 3.5, 3.5) }), 'FUEL')[0].level).toBe('WATCH')
    const h = health({ fills: tanks(4, 4, 4, 3, 3, 3) })
    // 1,200 km at 3 instead of 4 km/L is 100 L more, at KSh 180.
    expect(of(h, 'FUEL')[0]).toMatchObject({ level: 'ACT', title: 'Using 33% more fuel than usual' })
    expect(of(h, 'FUEL')[0].detail).toContain('KSh 18,000 extra over 1,200 km')
    expect(h.economy.change).toBeCloseTo(-0.25)
    // One short fill made up by the next is not a change.
    expect(of(health({ fills: tanks(4, 4, 4, 3, 6, 4) }), 'FUEL')[0].level).toBe('GOOD')
  })
  it('waits for enough recent full tanks before judging', () => {
    expect(of(health({ fills: tanks(4, 4, 2) }), 'FUEL')[0]).toMatchObject({ level: 'UNKNOWN', detail: expect.stringContaining('2 more full-tank fill-ups') })
    const old = tanks(4, 4, 4, 2, 2, 2).map((f) => ({ ...f, date: new Date(f.date.getTime() - 100 * 86400000) }))
    expect(of(health({ fills: old }), 'FUEL')[0].title).toBe('No recent full-tank fill-ups')
  })
  it('finds the same part repaired again, but not planned work or old jobs', () => {
    const repairs = (...services: ReturnType<typeof repair>[]) => of(health({ services }), 'REPAIRS')
    expect(repairs(repair(10, ['BRAKES']), repair(60, ['BRAKES', 'TYRES']))).toMatchObject([
      { level: 'WATCH', title: 'Brakes repaired twice in 3 months', detail: 'KSh 16,000 on these jobs, all at Kamau Garage.' }])
    expect(repairs(repair(10, ['BRAKES']), repair(100, ['BRAKES']), repair(170, ['BRAKES'], { vendorName: 'Other' }))).toMatchObject([
      { level: 'ACT', title: 'Brakes repaired 3 times in 6 months', detail: 'KSh 24,000 on these jobs, at 2 garages.' }])
    expect(repairs(repair(10, ['BRAKES']), repair(60, ['BRAKES'], { maintenanceCategory: 'PREVENTIVE' }))[0].level).toBe('GOOD')
    expect(repairs(repair(10, ['TYRES']), repair(60, ['TYRES']))[0].level).toBe('GOOD')
    expect(repairs(repair(10, ['ENGINE'], { maintenanceCategory: 'EMERGENCY' }), repair(30, ['COOLING'], { maintenanceCategory: 'EMERGENCY' }))[0].title)
      .toBe('2 emergency repairs in 3 months')
  })
  it('counts repairs in the cost per km, and says what pushed it up', () => {
    const year = Array.from({ length: 30 }, (_, i) => ({ ...tanks(4)[0], date: ago(300 - i * 10) }))
    const steady = health({ fills: year, services: [] })
    expect(steady.cost).toMatchObject({ perKm: 45, fuel: 45, repairs: 0, usual: 45 })
    expect(of(steady, 'COST')).toEqual([])
    const h = health({ fills: year, services: [repair(20, ['ENGINE'], { laborCost: 97000 })] })
    expect(h.cost!.repairs).toBeCloseTo(100000 / (year.filter((f) => now.getTime() - f.date.getTime() <= 90 * 86400000).length * 400))
    expect(of(h, 'COST')[0]).toMatchObject({ level: 'WATCH', detail: expect.stringContaining('Most of the rise is services and repairs') })
    expect(health({ fills: tanks(4), services: [] }).cost).toBeNull()
  })
})
