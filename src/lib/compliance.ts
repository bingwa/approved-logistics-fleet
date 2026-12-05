import type { ComplianceStatus } from '@prisma/client'

// Kenyan operating day, independent of the server's timezone.
function day(date: Date) {
  const shifted = new Date(date.getTime() + 3 * 60 * 60 * 1000)
  return Date.UTC(shifted.getUTCFullYear(), shifted.getUTCMonth(), shifted.getUTCDate())
}

export function complianceState(expiry: Date | null, now = new Date()): {
  status: ComplianceStatus; daysToExpiry: number
} {
  if (!expiry) return { status: 'VALID', daysToExpiry: 0 }
  const daysToExpiry = Math.round((day(expiry) - day(now)) / 86400000)
  // A document stays valid through its expiry day.
  return { daysToExpiry, status: daysToExpiry < 0 ? 'EXPIRED' : daysToExpiry <= 30 ? 'EXPIRING' : 'VALID' }
}

export type VehicleKind = 'TRUCK' | 'MATATU'
export type RequiredDocument =
  | 'NTSA_INSPECTION' | 'INSURANCE' | 'TGL_LICENSE' | 'COMMERCIAL_LICENSE' | 'PSV_LICENSE' | 'SPEED_GOVERNOR'

// Confirmed with the pilots (PRODUCT.md): a vehicle is covered only when every
// document its type requires is on file and in date.
export const REQUIRED_DOCUMENTS: Record<VehicleKind, RequiredDocument[]> = {
  MATATU: ['PSV_LICENSE', 'SPEED_GOVERNOR', 'NTSA_INSPECTION', 'INSURANCE'],
  TRUCK: ['TGL_LICENSE', 'NTSA_INSPECTION', 'INSURANCE', 'COMMERCIAL_LICENSE'],
}

export const DOCUMENT_LABELS: Record<RequiredDocument, string> = {
  NTSA_INSPECTION: 'NTSA inspection',
  INSURANCE: 'Insurance',
  TGL_LICENSE: 'TGL licence',
  COMMERCIAL_LICENSE: 'Commercial licence',
  PSV_LICENSE: 'PSV licence',
  SPEED_GOVERNOR: 'Speed governor',
}

export type CellState = 'VALID' | 'EXPIRING' | 'EXPIRED' | 'MISSING' | 'NO_EXPIRY'
export type CoverageStatus = 'COVERED' | 'DUE_SOON' | 'NOT_COVERED'

export type CoverageDocument = {
  id: string
  truckId: string
  documentType: string
  issueDate: Date | string
  expiryDate: Date | string | null
  createdAt?: Date | string
}

export type CoverageCell = {
  documentType: RequiredDocument
  state: CellState
  documentId: string | null
  expiryDate: string | null
  daysToExpiry: number | null
}

export type VehicleCoverage = {
  truckId: string
  registration: string
  make: string
  model: string
  vehicleType: VehicleKind
  status: CoverageStatus
  cells: CoverageCell[]
}

const time = (v: Date | string | null | undefined) => (v ? new Date(v).getTime() : 0)

// The newest document of a type decides: latest issue date, then latest entry.
// Older documents of the same type are history, never alerts.
export function currentDocuments<T extends CoverageDocument>(docs: T[]) {
  const current = new Map<string, T>()
  for (const doc of docs) {
    const key = doc.truckId + ':' + doc.documentType
    const held = current.get(key)
    if (!held || time(doc.issueDate) > time(held.issueDate) ||
      (time(doc.issueDate) === time(held.issueDate) && time(doc.createdAt) > time(held.createdAt))) current.set(key, doc)
  }
  return current
}

export function vehicleCoverage(
  vehicle: { id: string; registration: string; make: string; model: string; vehicleType: VehicleKind },
  current: Map<string, CoverageDocument>,
  now = new Date(),
): VehicleCoverage {
  const cells = REQUIRED_DOCUMENTS[vehicle.vehicleType].map((documentType): CoverageCell => {
    const doc = current.get(vehicle.id + ':' + documentType)
    if (!doc) return { documentType, state: 'MISSING', documentId: null, expiryDate: null, daysToExpiry: null }
    if (!doc.expiryDate) return { documentType, state: 'NO_EXPIRY', documentId: doc.id, expiryDate: null, daysToExpiry: null }
    const { status, daysToExpiry } = complianceState(new Date(doc.expiryDate), now)
    return { documentType, state: status, documentId: doc.id, expiryDate: new Date(doc.expiryDate).toISOString(), daysToExpiry }
  })
  const status: CoverageStatus = cells.some(c => c.state === 'MISSING' || c.state === 'EXPIRED')
    ? 'NOT_COVERED'
    : cells.some(c => c.state === 'EXPIRING' || c.state === 'NO_EXPIRY') ? 'DUE_SOON' : 'COVERED'
  return { truckId: vehicle.id, registration: vehicle.registration, make: vehicle.make, model: vehicle.model, vehicleType: vehicle.vehicleType, status, cells }
}

const severity: Record<CoverageStatus, number> = { NOT_COVERED: 0, DUE_SOON: 1, COVERED: 2 }

export function fleetCoverage(
  vehicles: Array<{ id: string; registration: string; make: string; model: string; vehicleType: VehicleKind }>,
  docs: CoverageDocument[],
  now = new Date(),
) {
  const current = currentDocuments(docs)
  const rows = vehicles.map(v => vehicleCoverage(v, current, now))
    .sort((a, b) => severity[a.status] - severity[b.status] || a.registration.localeCompare(b.registration))
  return {
    vehicles: rows,
    currentDocumentIds: [...current.values()].map(d => d.id),
    summary: {
      total: rows.length,
      covered: rows.filter(r => r.status === 'COVERED').length,
      dueSoon: rows.filter(r => r.status === 'DUE_SOON').length,
      notCovered: rows.filter(r => r.status === 'NOT_COVERED').length,
    },
  }
}
