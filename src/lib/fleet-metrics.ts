// Fleet figures derived from records the pages already load. Pure functions, so every view agrees.

type Vehicle = {
  id: string
  registration: string
  make?: string
  model?: string
  status?: string
  currentMileage?: number | null
  serviceIntervalKm?: number | null
}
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
  id?: string
  truckId: string
  serviceDate: string | Date
  createdAt?: string | Date
  serviceType?: string
  mileageAtService?: number | null
  nextServiceDue?: string | Date | null
  nextServiceMileage?: number | null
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
  // The service record that set the schedule.
  recordId: string | null
  nextDue: string | null
  daysToDue: number | null
  nextDueKm: number | null
  kmToDue: number | null
  lastService: string | null
  spend: number
}

export const SERVICE_SOON_DAYS = 30
export const SERVICE_SOON_KM = 1000

// "5 days overdue", "in 12 days or 900 km": whichever limits have been passed, or else both.
export function serviceDue(r: Pick<VehicleService, "daysToDue" | "kmToDue">) {
  const days = (n: number) => n.toLocaleString("en-KE") + (n === 1 ? " day" : " days")
  const km = (n: number) => n.toLocaleString("en-KE") + " km"
  const late = [
    r.daysToDue !== null && r.daysToDue < 0 && days(-r.daysToDue),
    r.kmToDue !== null && r.kmToDue < 0 && km(-r.kmToDue),
  ].filter(Boolean)
  if (late.length) return late.join(" and ") + " overdue"
  const left = [r.daysToDue !== null && days(r.daysToDue), r.kmToDue !== null && km(r.kmToDue)].filter(Boolean)
  return left.length ? "in " + left.join(" or ") : "not scheduled"
}

// Whole days in Kenya, so the server and every phone count the same way.
const nairobiDay = (v: string | Date) => Math.floor((time(v) + 3 * 3600000) / DAY)

// The next service comes from the latest record that settles the question: one that names a next
// date or odometer, or any routine service, which closes whatever was due before it. A repair that
// names neither leaves the schedule alone. Due by date or by distance, whichever comes first.
export function serviceSchedule(vehicles: Vehicle[], services: Service[], now = new Date()) {
  const newer = (a: Service | null, s: Service) =>
    !a || time(s.serviceDate) - time(a.serviceDate) > 0 ||
    (time(s.serviceDate) === time(a.serviceDate) && time(s.createdAt ?? "1970-01-01") > time(a.createdAt ?? "1970-01-01")) ? s : a
  const rows: VehicleService[] = vehicles.map((v) => {
    const own = services.filter((s) => s.truckId === v.id && s.status !== "CANCELLED")
    const latest = own.reduce(newer, null)
    const from = own.filter((s) => s.nextServiceDue || s.nextServiceMileage || s.serviceType === "SERVICE").reduce(newer, null)
    const nextDueKm =
      from?.nextServiceMileage ??
      (from?.serviceType === "SERVICE" && from.mileageAtService && v.serviceIntervalKm
        ? from.mileageAtService + v.serviceIntervalKm
        : null)
    // A service can carry a newer reading than the last fill-up.
    const odometer = Math.max(v.currentMileage ?? 0, ...own.map((s) => s.mileageAtService ?? 0))
    const daysToDue = from?.nextServiceDue ? nairobiDay(from.nextServiceDue) - nairobiDay(now) : null
    const kmToDue = nextDueKm !== null ? nextDueKm - odometer : null
    const state: ServiceState =
      daysToDue === null && kmToDue === null
        ? "NO_SCHEDULE"
        : (daysToDue ?? 0) < 0 || (kmToDue ?? 0) < 0
          ? "OVERDUE"
          : (daysToDue ?? Infinity) <= SERVICE_SOON_DAYS || (kmToDue ?? Infinity) <= SERVICE_SOON_KM
            ? "DUE_SOON"
            : "SCHEDULED"
    return {
      truckId: v.id,
      registration: v.registration,
      model: [v.make, v.model].filter(Boolean).join(" "),
      state,
      recordId: from?.id ?? null,
      nextDue: from?.nextServiceDue ? new Date(from.nextServiceDue).toISOString() : null,
      daysToDue,
      nextDueKm,
      kmToDue,
      lastService: latest ? new Date(latest.serviceDate).toISOString() : null,
      spend: own.reduce((n, s) => n + Number(s.totalCost || 0), 0),
    }
  })
  const rank: Record<ServiceState, number> = { OVERDUE: 0, DUE_SOON: 1, SCHEDULED: 2, NO_SCHEDULE: 3 }
  // For ordering only, 100 km counts as a day, so the two kinds of limit can be ranked together.
  const urgency = (r: VehicleService) => Math.min(r.daysToDue ?? Infinity, r.kmToDue === null ? Infinity : r.kmToDue / 100)
  rows.sort((a, b) => rank[a.state] - rank[b.state] || (a.state === "NO_SCHEDULE" ? 0 : urgency(a) - urgency(b)) || a.registration.localeCompare(b.registration))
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
