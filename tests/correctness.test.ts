import { describe, expect, it } from 'vitest'
import { complianceState } from '@/lib/compliance'
import { aggregateEfficiency, fuelSchema } from '@/lib/fuel'

describe('Kenyan compliance dates', () => {
  const now = new Date('2026-10-19T09:00:00Z')
  it.each([
    [null, 'VALID', 0],
    ['2026-10-18T00:00:00Z', 'EXPIRED', -1],
    ['2026-10-19T00:00:00Z', 'EXPIRING', 0],
    ['2026-11-18T00:00:00Z', 'EXPIRING', 30],
    ['2026-11-19T00:00:00Z', 'VALID', 31],
  ])('derives %s as %s', (expiry, status, days) => {
    expect(complianceState(expiry ? new Date(expiry) : null, now)).toEqual({ status, daysToExpiry: days })
  })
  it('changes status at midnight in Kenya', () => {
    const expiry = new Date('2026-10-19T00:00:00Z')
    expect(complianceState(expiry, new Date('2026-10-19T20:59:59Z')).status).toBe('EXPIRING')
    expect(complianceState(expiry, new Date('2026-10-19T21:00:00Z')).status).toBe('EXPIRED')
  })
})

describe('fuel measurement', () => {
  it('weights valid intervals by actual covered fuel, not record count', () => {
    expect(aggregateEfficiency([
      { efficiencyDistance: 100, efficiencyLiters: 10 },
      { efficiencyDistance: 300, efficiencyLiters: 60 },
      { efficiencyDistance: null, efficiencyLiters: null },
    ])).toBeCloseTo(400 / 70)
  })
  it('does not invent efficiency from partial or legacy records', () => {
    expect(aggregateEfficiency([{}, { efficiencyDistance: -1, efficiencyLiters: 20 }])).toBeNull()
  })
  it('needs no attendant, and assumes a filling station', () => {
    const parsed = fuelSchema.parse({ truckId: 'test', date: '2026-10-10T00:00:00Z', liters: 20, costPerLiter: 100, odometerReading: 200 })
    expect(parsed.source).toBe('STATION')
  })
  it.each([0, -5, Infinity, NaN, '20'])('rejects invalid fuel quantity %s', liters => {
    expect(fuelSchema.safeParse({
      truckId: 'test', date: '2026-10-10T00:00:00Z', liters, costPerLiter: 100,
      odometerReading: 200,
    }).success).toBe(false)
  })
})
