import { describe, expect, it } from 'vitest'
import { fuelChecks, serviceChecks, unconfirmed } from '@/lib/entry-checks'
import { fuelSchema } from '@/lib/fuel'

const at = (days: number, hours = 0) => new Date(Date.UTC(2026, 9, 1 + days, 6 + hours))
const vehicle = { vehicleType: 'TRUCK' as const, tankCapacity: 300, startingMileage: 50000, createdAt: at(0) }
const fill = (day: number, odometerReading: number, extra = {}) => ({
  date: at(day), liters: 200 + day, odometerReading, costPerLiter: 180, source: 'STATION' as const, efficiencyKmpl: null as number | null, ...extra,
})
const fills = [fill(1, 50400), fill(3, 51200, { efficiencyKmpl: 4 }), fill(5, 52000, { efficiencyKmpl: 4.2 }), fill(7, 52800, { efficiencyKmpl: 4.4 })]
const codes = (entry: object, more: object = {}) => fuelChecks({
  vehicle, fills, kmpl: null, sameReceipt: [], entry: { ...fill(9, 53600), ...entry }, ...more,
}).map((c) => c.code)

describe('fuel entry checks', () => {
  it('stays quiet about an ordinary fill-up', () => {
    expect(codes({}, { kmpl: 4.1 })).toEqual([])
  })
  it('compares litres with the tank, or with a usual tank when its size is not known', () => {
    expect(codes({ liters: 310 })).toEqual([])
    expect(codes({ liters: 316 })).toEqual(['TANK'])
    expect(codes({ liters: 390 }, { vehicle: { ...vehicle, tankCapacity: null } })).toEqual([])
    expect(codes({ liters: 120 }, { vehicle: { ...vehicle, tankCapacity: null, vehicleType: 'MATATU' } })).toEqual(['TANK'])
  })
  it('compares the price with what this vehicle has been paying', () => {
    expect(codes({ costPerLiter: 195 })).toEqual([])
    expect(codes({ costPerLiter: 230 })).toEqual(['PRICE'])
    expect(codes({ costPerLiter: 18 })).toEqual(['PRICE'])
    expect(codes({ costPerLiter: 230 }, { fills: fills.slice(0, 2) })).not.toContain('PRICE')
    // Fuel already in the fleet's own tank may be costed at anything.
    expect(codes({ costPerLiter: 0, source: 'OWN_TANK' })).toEqual([])
  })
  it('questions a long jump, whatever order receipts are entered in', () => {
    expect(codes({ odometerReading: 54301 })).toEqual(['DISTANCE'])
    expect(codes({ date: at(8), odometerReading: 53900 })).toEqual(['DISTANCE'])
    // A late receipt is compared with the fill-up before it, not the latest one.
    expect(codes({ date: at(4), odometerReading: 51600 })).toEqual([])
    // Nothing is known about a fill-up from before the vehicle was added.
    expect(codes({ date: at(-9), odometerReading: 20000 }, { fills: [] })).toEqual([])
  })
  it('compares economy with the vehicle itself once it has three measurements', () => {
    expect(codes({}, { kmpl: 3 })).toEqual(['ECONOMY'])
    expect(codes({}, { kmpl: 6.5 })).toEqual(['ECONOMY'])
    const few = { fills: fills.slice(0, 3) }
    expect(codes({ odometerReading: 53400 }, { kmpl: 3, ...few })).toEqual([])
    expect(codes({ odometerReading: 53400 }, { kmpl: 0.6, ...few })).toEqual(['ECONOMY'])
  })
  it('spots the same fill-up entered twice', () => {
    expect(codes({ date: at(7, 2), odometerReading: 52850 })).toEqual(['REPEAT_FILL'])
    expect(codes({ date: at(8), odometerReading: 53000, liters: 207 })).toEqual(['REPEAT_FILL'])
    expect(codes({ date: at(8), odometerReading: 53000 })).toEqual([])
  })
  it('spots a receipt number used again, unless it is from another station', () => {
    const sameReceipt = [{ date: at(2), liters: 90, stationName: 'Rubis Naivasha', registration: 'KDA 111A' }]
    expect(codes({ receiptNumber: '0042' }, { sameReceipt })).toEqual(['RECEIPT'])
    expect(codes({ receiptNumber: '0042', stationName: 'rubis naivasha ' }, { sameReceipt })).toEqual(['RECEIPT'])
    expect(codes({ receiptNumber: '0042', stationName: 'Total Nakuru' }, { sameReceipt })).toEqual([])
  })
  it('asks again when a new point appears after confirming', () => {
    const both = [{ code: 'TANK' as const, message: '' }, { code: 'PRICE' as const, message: '' }]
    expect(unconfirmed(both, ['TANK'])).toBe(true)
    expect(unconfirmed(both, ['PRICE', 'TANK'])).toBe(false)
  })
  it.each([{ liters: 5000 }, { costPerLiter: 1800 }])('refuses the impossible: %o', (wrong) => {
    expect(fuelSchema.safeParse({ truckId: 'a', date: at(1).toISOString(), liters: 50, costPerLiter: 180, odometerReading: 1, ...wrong }).success).toBe(false)
  })
})

describe('service entry checks', () => {
  const service = (entry: object, more: object = {}) => serviceChecks({
    entry: { serviceDate: at(10), total: 12000, vendorName: 'Kamau Garage', ...entry },
    last: { at: at(8), reading: 53000 }, previous: [], usualCosts: [], ...more,
  }).map((c) => c.code)
  it('stays quiet about an ordinary service', () => {
    expect(service({ mileageAtService: 53400, nextServiceMileage: 63400, nextServiceDue: at(190) })).toEqual([])
  })
  it('allows for the distance a vehicle covers over time', () => {
    expect(service({ mileageAtService: 54600 })).toEqual(['DISTANCE'])
    // A fleet that logs only services: 10,000 km in two months is normal.
    expect(service({ mileageAtService: 63000 }, { last: { at: at(-50), reading: 53000 } })).toEqual([])
  })
  it('questions an extra zero, a repeat, and a next service too far away', () => {
    expect(service({ total: 120000 }, { usualCosts: [10000, 11000, 12000, 13000, 14000] })).toEqual(['COST'])
    expect(service({ total: 600000 })).toEqual(['COST'])
    expect(service({}, { previous: [{ serviceDate: at(10), vendorName: 'kamau garage', total: 5 }] })).toEqual(['REPEAT_SERVICE'])
    expect(service({}, { previous: [{ serviceDate: at(9), vendorName: 'Kamau Garage', total: 12000 }] })).toEqual([])
    expect(service({ mileageAtService: 53400, nextServiceMileage: 634000 })).toEqual(['NEXT_SERVICE'])
    expect(service({ nextServiceDue: at(3000) })).toEqual(['NEXT_SERVICE'])
  })
})
