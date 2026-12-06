// Fleet figures derived from records the pages already load. Pure functions, so every view agrees.

type Vehicle = { id: string; registration: string; make?: string; model?: string; status?: string }
type Fill = {
  truckId: string
  date: string | Date
  liters: number
  totalCost?: number | null
  costPerLiter?: number
  distanceCovered?: number | null
  efficiencyDistance?: number | null
  efficiencyLiters?: number | null
}
type Service = {
  truckId: string
  serviceDate: string | Date
  nextServiceDue?: string | Date | null
  totalCost?: number | null
  laborCost?: number | null
  partsCost?: number | null
  status?: string
}

const DAY = 86400000
const time = (v: string | Date) => new Date(v).getTime()
const cost = (f: Fill) => Number(f.totalCost ?? f.liters * Number(f.costPerLiter || 0))

export type VehicleEconomy = {
  truckId: string
  registration: string
  model: string
  kmpl: number | null
  kshPerKm: number | null
  litres: number
  spend: number
  fills: number
  lastFill: string | null
}

// km/L only from verified full-to-full windows; KSh/km from fuel spend over distance driven.
export function fuelEconomy(vehicles: Vehicle[], fills: Fill[], now = new Date(), days = 30) {
  const since = now.getTime() - days * DAY
  const rows: VehicleEconomy[] = vehicles.map((v) => {
    const own = fills.filter((f) => f.truckId === v.id)
    const windows = own.filter((f) => f.efficiencyDistance && f.efficiencyLiters)
    const dist = windows.reduce((n, f) => n + Number(f.efficiencyDistance), 0)
    const lit = windows.reduce((n, f) => n + Number(f.efficiencyLiters), 0)
    const driven = own.filter((f) => Number(f.distanceCovered) > 0)
    const drivenKm = driven.reduce((n, f) => n + Number(f.distanceCovered), 0)
    const drivenSpend = driven.reduce((n, f) => n + cost(f), 0)
    const last = own.reduce<Fill | null>((a, f) => (!a || time(f.date) > time(a.date) ? f : a), null)
    return {
      truckId: v.id,
      registration: v.registration,
      model: [v.make, v.model].filter(Boolean).join(" "),
      kmpl: lit > 0 ? dist / lit : null,
      kshPerKm: drivenKm > 0 ? drivenSpend / drivenKm : null,
      litres: own.reduce((n, f) => n + Number(f.liters || 0), 0),
      spend: own.reduce((n, f) => n + cost(f), 0),
      fills: own.length,
      lastFill: last ? new Date(last.date).toISOString() : null,
    }
  })
  // Measured vehicles first, best economy first; unmeasured ones keep registration order.
  rows.sort((a, b) =>
    a.kmpl !== null && b.kmpl !== null
      ? b.kmpl - a.kmpl
      : a.kmpl !== null
        ? -1
        : b.kmpl !== null
          ? 1
          : a.registration.localeCompare(b.registration),
  )
  const allWindows = fills.filter((f) => f.efficiencyDistance && f.efficiencyLiters)
  const fleetDist = allWindows.reduce((n, f) => n + Number(f.efficiencyDistance), 0)
  const fleetLit = allWindows.reduce((n, f) => n + Number(f.efficiencyLiters), 0)
  const recent = fills.filter((f) => time(f.date) >= since)
  const driven = fills.filter((f) => Number(f.distanceCovered) > 0)
  const drivenKm = driven.reduce((n, f) => n + Number(f.distanceCovered), 0)
  return {
    vehicles: rows,
    fleet: {
      kmpl: fleetLit > 0 ? fleetDist / fleetLit : null,
      windows: allWindows.length,
      kshPerKm: drivenKm > 0 ? driven.reduce((n, f) => n + cost(f), 0) / drivenKm : null,
      recentLitres: recent.reduce((n, f) => n + Number(f.liters || 0), 0),
      recentSpend: recent.reduce((n, f) => n + cost(f), 0),
      recentFills: recent.length,
    },
  }
}

export type ServiceState = "OVERDUE" | "DUE_SOON" | "SCHEDULED" | "NO_SCHEDULE"
export type VehicleService = {
  truckId: string
  registration: string
  model: string
  state: ServiceState
  nextDue: string | null
  daysToDue: number | null
  lastService: string | null
  spend: number
}

// The next service per vehicle comes from its most recent service record with a due date.
export function serviceSchedule(vehicles: Vehicle[], services: Service[], now = new Date()) {
  const today = new Date(now)
  today.setHours(0, 0, 0, 0)
  const rows: VehicleService[] = vehicles.map((v) => {
    const own = services.filter((s) => s.truckId === v.id && s.status !== "CANCELLED")
    const latest = own.reduce<Service | null>((a, s) => (!a || time(s.serviceDate) > time(a.serviceDate) ? s : a), null)
    const due = own
      .filter((s) => s.nextServiceDue)
      .reduce<Service | null>((a, s) => (!a || time(s.serviceDate) > time(a.serviceDate) ? s : a), null)
    const dueDate = due?.nextServiceDue ? new Date(due.nextServiceDue) : null
    if (dueDate) dueDate.setHours(0, 0, 0, 0)
    const daysToDue = dueDate ? Math.round((dueDate.getTime() - today.getTime()) / DAY) : null
    const state: ServiceState =
      daysToDue === null ? "NO_SCHEDULE" : daysToDue < 0 ? "OVERDUE" : daysToDue <= 30 ? "DUE_SOON" : "SCHEDULED"
    return {
      truckId: v.id,
      registration: v.registration,
      model: [v.make, v.model].filter(Boolean).join(" "),
      state,
      nextDue: dueDate ? dueDate.toISOString() : null,
      daysToDue,
      lastService: latest ? new Date(latest.serviceDate).toISOString() : null,
      spend: own.reduce((n, s) => n + Number(s.totalCost || 0), 0),
    }
  })
  const rank: Record<ServiceState, number> = { OVERDUE: 0, DUE_SOON: 1, SCHEDULED: 2, NO_SCHEDULE: 3 }
  rows.sort((a, b) => rank[a.state] - rank[b.state] || (a.daysToDue ?? 0) - (b.daysToDue ?? 0) || a.registration.localeCompare(b.registration))
  return {
    vehicles: rows,
    summary: {
      overdue: rows.filter((r) => r.state === "OVERDUE").length,
      dueSoon: rows.filter((r) => r.state === "DUE_SOON").length,
      unscheduled: rows.filter((r) => r.state === "NO_SCHEDULE").length,
      labour: services.reduce((n, s) => n + Number(s.laborCost || 0), 0),
      parts: services.reduce((n, s) => n + Number(s.partsCost || 0), 0),
    },
  }
}
