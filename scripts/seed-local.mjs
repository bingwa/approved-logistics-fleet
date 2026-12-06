import { PrismaClient } from '@prisma/client'
import bcrypt from 'bcryptjs'
import { randomBytes } from 'node:crypto'
import { writeFileSync, mkdirSync } from 'node:fs'

const url = new URL(process.env.DATABASE_URL)
if (url.hostname !== '127.0.0.1' || url.port !== '55432' || url.pathname !== '/mfleet_dev') {
  throw new Error('This seed only supports the isolated local m-fleet database')
}
const db = new PrismaClient()
try {
  const email = 'admin@mfleet.local'
  let user = await db.user.findUnique({ where: { email } })
  if (!user) {
    const password = randomBytes(12).toString('base64url')
    user = await db.user.create({ data: {
      email, name: 'Local Demo Manager', role: 'ADMIN', isActive: true,
      password: await bcrypt.hash(password, 12),
    } })
    mkdirSync('.local-db', { recursive: true })
    writeFileSync('.local-db/login.txt', 'Local demo only\nEmail: ' + email + '\nPassword: ' + password + '\n')
  }
  const day = offset => new Date(Date.now() + offset * 86400000)
  for (const [id, registration, make, model, mileage, vehicleType] of [
    ['local-demo-logistics', 'DEMO L001', 'Isuzu', 'NPR', 10500, 'TRUCK'],
    ['local-demo-matatu', 'DEMO M001', 'Toyota', 'Hiace', 52000, 'MATATU'],
  ]) {
    await db.truck.upsert({ where: { id }, update: { vehicleType }, create: {
      id, registration, make, model, year: 2022, currentMileage: mileage, vehicleType,
    } })
  }
  for (const [id, offset, status] of [
    ['local-demo-expired', -10, 'EXPIRED'],
    ['local-demo-expiring', 15, 'EXPIRING'],
    ['local-demo-valid', 90, 'VALID'],
  ]) {
    await db.complianceDocument.upsert({ where: { id }, update: {}, create: {
      id, truckId: 'local-demo-logistics', userId: user.id,
      documentType: 'INSURANCE', certificateNumber: id, issueDate: day(-180),
      expiryDate: day(offset), status, cost: 10000, issuingAuthority: 'Synthetic demo insurer',
    } })
  }
  console.log('Synthetic local vehicles and compliance examples ready. Login details: .local-db/login.txt')
} finally { await db.$disconnect() }
