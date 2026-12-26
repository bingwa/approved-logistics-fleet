import { describe, expect, it } from 'vitest'
import { maintenanceInput } from '@/lib/maintenance-validation'
const valid={truckId:'synthetic',serviceDate:'2026-01-01T09:00:00Z',serviceType:'SERVICE',maintenanceCategory:'PREVENTIVE',description:'Routine oil and filter service',laborCost:1000,vendorName:'Synthetic garage',workAreas:['OIL_FILTERS']}
describe('maintenance form contract',()=>{
 it('accepts a completed service with optional parts',()=>expect(maintenanceInput.safeParse(valid).success).toBe(true))
 it.each([-1,NaN,Infinity])('rejects invalid labour %s',laborCost=>expect(maintenanceInput.safeParse({...valid,laborCost}).success).toBe(false))
 it('rejects fractional part quantities and backwards service schedules',()=>{
 expect(maintenanceInput.safeParse({...valid,spareParts:[{name:'Filter',quantity:1.5,unitPrice:10}]}).success).toBe(false)
 expect(maintenanceInput.safeParse({...valid,nextServiceDue:'2025-12-01T00:00:00Z'}).success).toBe(false)
 expect(maintenanceInput.safeParse({...valid,mileageAtService:9000,nextServiceMileage:9000}).success).toBe(false)
 expect(maintenanceInput.safeParse({...valid,workAreas:[]}).success).toBe(false)
 })
})
