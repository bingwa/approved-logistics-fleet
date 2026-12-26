// What part of the vehicle was worked on. Fixed choices, so repeat repairs can be counted.
export const WORK_AREAS = {
  OIL_FILTERS: 'Oil & filters',
  ENGINE: 'Engine',
  BRAKES: 'Brakes',
  TYRES: 'Tyres & wheels',
  SUSPENSION: 'Suspension',
  STEERING: 'Steering',
  CLUTCH_GEARBOX: 'Clutch & gearbox',
  COOLING: 'Cooling',
  ELECTRICAL: 'Battery & electrical',
  BODY: 'Body & glass',
  OTHER: 'Other',
} as const
export type WorkArea = keyof typeof WORK_AREAS
export const workAreaKeys = Object.keys(WORK_AREAS) as [WorkArea, ...WorkArea[]]
export const workAreaNames = (areas?: string[] | null) =>
  (areas || []).map((a) => WORK_AREAS[a as WorkArea] ?? a).join(', ')
