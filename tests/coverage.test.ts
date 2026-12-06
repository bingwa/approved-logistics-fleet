import { describe, expect, it } from 'vitest'
import { fleetCoverage, REQUIRED_DOCUMENTS } from '@/lib/compliance'

const now = new Date('2026-12-05T09:00:00Z')
const truck = { id: 't1', registration: 'KDA 001A', make: 'Isuzu', model: 'NPR', vehicleType: 'TRUCK' as const }
const matatu = { id: 'm1', registration: 'KCB 202M', make: 'Toyota', model: 'Hiace', vehicleType: 'MATATU' as const }
const doc = (id: string, truckId: string, documentType: string, issueDate: string, expiryDate: string | null) =>
  ({ id, truckId, documentType, issueDate, expiryDate, createdAt: issueDate })
const fullTruckSet = REQUIRED_DOCUMENTS.TRUCK.map((t, i) => doc('ok' + i, 't1', t, '2026-01-01', '2027-06-01'))

describe('fleet compliance coverage', () => {
  it('lets a renewal replace an expired document instead of alerting on it', () => {
    const docs = [
      ...fullTruckSet.filter(d => d.documentType !== 'INSURANCE'),
      doc('old', 't1', 'INSURANCE', '2025-04-22', '2026-10-09'),
      doc('new', 't1', 'INSURANCE', '2026-10-01', '2027-01-17'),
    ]
    const { vehicles, currentDocumentIds } = fleetCoverage([truck], docs, now)
    const insurance = vehicles[0].cells.find(c => c.documentType === 'INSURANCE')!
    expect(insurance).toMatchObject({ state: 'VALID', documentId: 'new' })
    expect(vehicles[0].status).toBe('COVERED')
    expect(currentDocumentIds).not.toContain('old')
  })

  it('marks a vehicle with no documents as not covered, with every required type missing', () => {
    const { vehicles, summary } = fleetCoverage([matatu], [], now)
    expect(vehicles[0].status).toBe('NOT_COVERED')
    expect(vehicles[0].cells.map(c => c.documentType)).toEqual(REQUIRED_DOCUMENTS.MATATU)
    expect(vehicles[0].cells.every(c => c.state === 'MISSING')).toBe(true)
    expect(summary).toEqual({ total: 1, covered: 0, dueSoon: 0, notCovered: 1 })
  })

  it('ignores documents a vehicle type does not require', () => {
    const { vehicles } = fleetCoverage([matatu], [doc('tgl', 'm1', 'TGL_LICENSE', '2026-01-01', '2027-01-01')], now)
    expect(vehicles[0].cells.some(c => c.documentId === 'tgl')).toBe(false)
  })

  it('treats a document expiring within 30 days or without an expiry date as due soon', () => {
    const expiring = fleetCoverage([truck], [
      ...fullTruckSet.filter(d => d.documentType !== 'TGL_LICENSE'),
      doc('tgl', 't1', 'TGL_LICENSE', '2025-12-20', '2026-12-20'),
    ], now)
    expect(expiring.vehicles[0].status).toBe('DUE_SOON')
    const undated = fleetCoverage([truck], [
      ...fullTruckSet.filter(d => d.documentType !== 'TGL_LICENSE'),
      doc('tgl', 't1', 'TGL_LICENSE', '2025-12-20', null),
    ], now)
    expect(undated.vehicles[0].cells.find(c => c.documentType === 'TGL_LICENSE')!.state).toBe('NO_EXPIRY')
    expect(undated.vehicles[0].status).toBe('DUE_SOON')
  })

  it('lists the vehicles that need action first', () => {
    const { vehicles } = fleetCoverage([truck, matatu], fullTruckSet, now)
    expect(vehicles.map(v => v.registration)).toEqual(['KCB 202M', 'KDA 001A'])
  })
})
