// Creates the first administrator in the database named by DATABASE_URL (.env.local).
// Run it yourself in a terminal: npm run db:create-admin
// The password is typed at a hidden prompt and only its bcrypt hash is stored.
// It refuses once an administrator exists: later people request access in the app and are approved there.
import { existsSync } from 'node:fs'
import { createInterface } from 'node:readline'
import { PrismaClient } from '@prisma/client'
import bcrypt from 'bcryptjs'

if (existsSync('.env.local')) process.loadEnvFile('.env.local')
if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is not set in .env.local')
const target = new URL(process.env.DATABASE_URL)
if (target.pathname === '/mfleet_test') throw new Error('This is the test database. Point DATABASE_URL at the app database.')

function ask(question, hidden = false) {
  return new Promise((resolve) => {
    const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true })
    if (hidden) {
      // Echo nothing while the password is typed.
      rl._writeToOutput = (s) => {
        if (s.includes(question)) rl.output.write(s)
      }
    }
    rl.question(question, (answer) => {
      rl.close()
      if (hidden) process.stdout.write('\n')
      resolve(answer.trim())
    })
  })
}

const db = new PrismaClient()
try {
  console.log(`Database: ${target.hostname}${target.pathname}`)
  if (await db.user.findFirst({ where: { role: 'ADMIN' } })) {
    console.log('An administrator already exists. Ask them to approve new people from Settings.')
    process.exit(1)
  }
  const name = await ask('Full name: ')
  const email = (await ask('Email: ')).toLowerCase()
  if (name.length < 2 || name.length > 100) throw new Error('Enter a name between 2 and 100 characters.')
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error('Enter a valid email address.')
  if (await db.user.findUnique({ where: { email } })) throw new Error('An account with this email address already exists.')
  const password = await ask('Password (12 to 72 characters, hidden): ', true)
  if (password.length < 12 || Buffer.byteLength(password, 'utf8') > 72)
    throw new Error('Use a password of 12 to 72 characters.')
  if ((await ask('Repeat the password: ', true)) !== password) throw new Error('The passwords do not match.')
  await db.user.create({
    data: { name, email, role: 'ADMIN', isActive: true, password: await bcrypt.hash(password, 12) },
  })
  console.log(`Administrator ${email} created. Sign in at your m-fleet address.`)
} catch (error) {
  console.error(error instanceof Error ? error.message : error)
  process.exitCode = 1
} finally {
  await db.$disconnect()
}
