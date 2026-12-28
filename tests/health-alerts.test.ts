import { describe, expect, it } from 'vitest'
import { morningEmail } from '@/lib/daily-alerts'
import { healthAlerts } from '@/lib/health-alerts'
import type { DriverHealth } from '@/lib/driver-health'
import type { Finding } from '@/lib/vehicle-health'

const now = new Date('2026-12-20T09:00:00Z')
const finding = (area: Finding['area'], level: Finding['level'], title = area + ' title', mark?: string): Finding => ({ area, level, title, detail: '', mark })
const vehicle = (...findings: Finding[]) => ({ id: 'v', registration: 'KDA 001A', findings })
const driver = (findings: DriverHealth['findings'], drove: string[] = []) => ({
  id: 'd', fullName: 'Otieno', licenseClass: 'C', licenseExpiry: new Date('2026-12-01'), assignedTruckId: 'v',
  health: { findings, vehicles: drove.map((truckId) => ({ truckId, tanks: 3 })) } as DriverHealth,
})
const titles = (...args: Parameters<typeof healthAlerts>) => healthAlerts(...args).map((a) => a.title)

describe('alerts from vehicle and driver health', () => {
  it('raises only what needs attention, and leaves documents and services to their own alerts', () => {
    expect(titles({ vehicles: [vehicle(finding('PAPERS', 'ACT'), finding('SERVICE', 'ACT'), finding('FUEL', 'GOOD'), finding('REPAIRS', 'UNKNOWN'))], drivers: [] }, now)).toEqual([])
    expect(healthAlerts({ vehicles: [vehicle(finding('FUEL', 'ACT', 'Using 28% more fuel than usual'))], drivers: [] }, now)).toMatchObject([
      { type: 'FUEL', priority: 'CRITICAL', title: 'Fuel use has gone up', message: 'KDA 001A · Using 28% more fuel than usual', actionUrl: '/vehicles/v' }])
  })
  it('gives one alert for one cause', () => {
    const cost = finding('COST', 'WATCH')
    expect(titles({ vehicles: [vehicle(cost)], drivers: [] }, now)).toEqual(['Running cost has gone up'])
    expect(titles({ vehicles: [vehicle(finding('REPAIRS', 'WATCH'), cost)], drivers: [] }, now)).toEqual(['Repairs keep coming back'])
    const uses = driver([{ area: 'FUEL', level: 'WATCH', title: 'Uses 20% more fuel than usual', detail: '' }], ['v'])
    expect(titles({ vehicles: [vehicle(finding('FUEL', 'WATCH'))], drivers: [uses] }, now)).toEqual(['Fuel use has gone up'])
    expect(titles({ vehicles: [vehicle()], drivers: [uses] }, now)).toEqual(['Driver using more fuel than usual'])
  })
  it('is the same alert until something happens: another repair, a worse level or a new month', () => {
    const key = (f: Finding, at = now) => healthAlerts({ vehicles: [vehicle(f)], drivers: [] }, at)[0].key
    const brakes = finding('REPAIRS', 'WATCH', 'Brakes repaired twice', 'BRAKES:1')
    expect(key({ ...brakes, title: 'Reworded' }, new Date('2027-02-01'))).toBe(key(brakes))
    expect(key({ ...brakes, mark: 'BRAKES:2' })).not.toBe(key(brakes))
    const fuel = finding('FUEL', 'WATCH', '12% more')
    expect(key({ ...fuel, title: '14% more' })).toBe(key(fuel))
    expect(key({ ...fuel, level: 'ACT' })).not.toBe(key(fuel))
    // 22:00 UTC on the 31st is already January in Nairobi.
    expect(key(fuel, new Date('2026-12-31T22:00:00Z'))).not.toBe(key(fuel))
  })
  it('names the driver and what is wrong with the licence', () => {
    const alerts = healthAlerts({ vehicles: [], drivers: [driver([
      { area: 'LICENCE', level: 'ACT', title: 'Driving licence has expired', detail: 'It ran out 19 days ago.' },
      { area: 'LICENCE', about: 'CLASS', level: 'WATCH', title: 'Class C may not cover KDB 002B', detail: '' },
      { area: 'ENTRIES', level: 'WATCH', title: '1 fill-up waiting to be checked', detail: '' },
    ])] }, now)
    expect(alerts.map((a) => [a.title, a.message, a.priority])).toEqual([
      ['Driving licence expired', 'Otieno · It ran out 19 days ago', 'CRITICAL'],
      ['Licence class to check', 'Otieno · Class C may not cover KDB 002B', 'HIGH'],
    ])
  })
})

describe('morning email', () => {
  const line = (n: number) => ({ title: 'Service overdue', message: 'KDA 00' + n })
  it('puts what is new first, then what is still urgent, and says how to stop it', () => {
    const { subject, text } = morningEmail([line(1)], [line(2)], 'https://fleet.example')
    expect(subject).toBe('m-fleet: Service overdue')
    expect(text.split('\n')).toEqual(['New since yesterday', '- Service overdue: KDA 001', '', 'Still urgent', '- Service overdue: KDA 002', '',
      'Open m-fleet: https://fleet.example/dashboard', 'To stop these emails, open Settings, then Manage alerts.'])
  })
  it('stays short for a large fleet', () => {
    const { subject, text } = morningEmail(Array.from({ length: 40 }, (_, i) => line(i)), [], 'https://fleet.example')
    expect(subject).toBe('m-fleet: 40 new alerts')
    expect(text).toContain('- and 25 more')
    expect(text).not.toContain('Still urgent')
  })
})
