import { describe, expect, it } from 'vitest'
import { fuelEconomy, serviceSchedule } from '@/lib/fleet-metrics'

const now = new Date('2026-12-06T09:00:00Z')
const vehicles = [
  { id: 'a', registration: 'KDA 001A', make: 'Isuzu', model: 'NPR' },
  { id: 'b', registration: 'KCB 202M', make: 'Toyota', model: 'Hiace' },
]

describe('fuel economy', () => {
  it('measures km/L only from full-to-full windows and ranks the best first', () => {
    const { vehicles: rows, fleet } = fuelEconomy(vehicles, [
      { truckId: 'a', date: '2026-12-01', liters: 100, totalCost: 18000, distanceCovered: 400, efficiencyDistance: 400, efficiencyLiters: 100 },
      { truckId: 'b', date: '2026-12-02', liters: 40, totalCost: 7200, distanceCovered: 360, efficiencyDistance: 360, efficiencyLiters: 40 },
      { truckId: 'b', date: '2026-12-03', liters: 20, totalCost: 3600, distanceCovered: 0 },
    ], now)
    expect(rows.map((r) => r.registration)).toEqual(['KCB 202M', 'KDA 001A'])
    expect(rows[0].kmpl).toBe(9)
    expect(rows[1].kmpl).toBe(4)
    expect(rows[0].kshPerKm).toBe(20)
    expect(fleet.kmpl).toBeCloseTo(760 / 140)
    expect(fleet.recentFills).toBe(3)
  })

  it('leaves economy empty until a full-to-full window exists', () => {
    const { vehicles: rows, fleet } = fuelEconomy(vehicles, [
      { truckId: 'a', date: '2026-10-23', liters: 30, totalCost: 6000 },
    ], now)
    expect(rows.every((r) => r.kmpl === null)).toBe(true)
    expect(fleet.kmpl).toBeNull()
    expect(fleet.recentFills).toBe(0)
    expect(rows.find((r) => r.truckId === 'a')!.spend).toBe(6000)
  })
})

describe('service schedule', () => {
  it('takes the next due date from the latest service and puts overdue vehicles first', () => {
    const { vehicles: rows, summary } = serviceSchedule(vehicles, [
      { truckId: 'a', serviceDate: '2026-06-01', nextServiceDue: '2026-09-01', totalCost: 5000, laborCost: 2000, partsCost: 3000 },
      { truckId: 'a', serviceDate: '2026-11-01', nextServiceDue: '2027-03-01', totalCost: 4000, laborCost: 4000, partsCost: 0 },
      { truckId: 'b', serviceDate: '2026-08-01', nextServiceDue: '2026-11-20', totalCost: 3000, laborCost: 3000, partsCost: 0 },
    ], now)
    expect(rows.map((r) => [r.registration, r.state])).toEqual([['KCB 202M', 'OVERDUE'], ['KDA 001A', 'SCHEDULED']])
    expect(rows[0].daysToDue).toBeLessThan(0)
    expect(summary).toMatchObject({ overdue: 1, dueSoon: 0, unscheduled: 0, labour: 9000, parts: 3000 })
  })

  it('marks vehicles with no due date as unscheduled', () => {
    const { vehicles: rows, summary } = serviceSchedule(vehicles, [], now)
    expect(rows.every((r) => r.state === 'NO_SCHEDULE')).toBe(true)
    expect(summary.unscheduled).toBe(2)
  })
})
