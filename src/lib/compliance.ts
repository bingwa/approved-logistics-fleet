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
