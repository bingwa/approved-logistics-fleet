import type { DriverHealth } from '@/lib/driver-health'
import type { Finding, Level } from '@/lib/vehicle-health'

// Turns what the vehicle and driver pages say into alerts. One cause gives one alert: a vehicle
// using more fuel is not also reported as its driver using more, nor as costing more to run.
// Documents, services and entries to check have alerts of their own.

export type HealthAlert = {
  // Two alerts with the same key are the same alert, so a cleared one stays cleared.
  key: string
  type: 'COMPLIANCE' | 'MAINTENANCE' | 'FUEL'
  priority: 'CRITICAL' | 'HIGH'
  title: string
  message: string
  truckId?: string
  truckRegistration?: string
  actionUrl: string
}

const priority = (level: Level) => (level === 'ACT' ? 'CRITICAL' : 'HIGH') as HealthAlert['priority']
const pressing = (f: { level: Level }) => f.level === 'ACT' || f.level === 'WATCH'

export function healthAlerts({ vehicles, drivers }: {
  vehicles: { id: string; registration: string; findings: Finding[] }[]
  drivers: { id: string; fullName: string; licenseClass: string; licenseExpiry: Date; assignedTruckId: string | null; health: DriverHealth }[]
}, now = new Date()): HealthAlert[] {
  // Something that goes on for months is raised again each month, not with every new record.
  const month = new Date(now.getTime() + 3 * 3600000).toISOString().slice(0, 7)
  const alerts: HealthAlert[] = []
  const thirsty = new Set<string>()
  for (const v of vehicles) {
    const found = v.findings.filter(pressing)
    const about = (f: Finding, type: HealthAlert['type'], title: string, mark: string) =>
      alerts.push({
        key: ['vehicle', v.id, f.area, f.level, mark].join(':'), type, title, priority: priority(f.level),
        message: v.registration + ' · ' + f.title, truckId: v.id, truckRegistration: v.registration, actionUrl: '/vehicles/' + encodeURIComponent(v.id),
      })
    const fuel = found.find((f) => f.area === 'FUEL')
    if (fuel) {
      thirsty.add(v.id)
      about(fuel, 'FUEL', 'Fuel use has gone up', month)
    }
    const repairs = found.filter((f) => f.area === 'REPAIRS')
    // Marked by the latest repair, so one more makes it a new alert.
    for (const f of repairs) about(f, 'MAINTENANCE', 'Repairs keep coming back', f.mark ?? month)
    const cost = found.find((f) => f.area === 'COST')
    if (cost && !fuel && !repairs.length) about(cost, 'MAINTENANCE', 'Running cost has gone up', month)
  }
  for (const d of drivers) {
    const about = (level: Level, type: HealthAlert['type'], title: string, detail: string, mark: string) =>
      alerts.push({
        key: ['driver', d.id, title, level, mark].join(':'), type, title, priority: priority(level),
        message: d.fullName + ' · ' + detail, actionUrl: '/drivers/' + encodeURIComponent(d.id),
      })
    for (const f of d.health.findings.filter(pressing)) {
      if (f.area === 'LICENCE')
        about(f.level, 'COMPLIANCE', f.about === 'CLASS' ? 'Licence class to check' : f.level === 'ACT' ? 'Driving licence expired' : 'Driving licence renewal',
          f.about === 'CLASS' ? f.title : f.detail.replace(/\.$/, ''), f.about === 'CLASS' ? `${d.licenseClass}:${d.assignedTruckId}` : d.licenseExpiry.toISOString())
      else if (f.area === 'FUEL' && !d.health.vehicles.some((v) => v.tanks && thirsty.has(v.truckId)))
        about(f.level, 'FUEL', 'Driver using more fuel than usual', f.title, month)
    }
  }
  return alerts
}
