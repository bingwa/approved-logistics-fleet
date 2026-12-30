// Database tests create and delete real rows, so they run only against the dedicated test
// database: TEST_DATABASE_URL, a database named mfleet_test (a Neon branch of its own), never
// the app's DATABASE_URL. This runs before any test file imports the Prisma client.
import { existsSync } from 'node:fs'

if (process.env.MFLEET_DATABASE_TESTS === '1') {
  if (existsSync('.env.local')) process.loadEnvFile('.env.local')
  const test = process.env.TEST_DATABASE_URL
  if (!test) throw new Error('Database tests need TEST_DATABASE_URL (the mfleet_test database) in .env.local')
  if (new URL(test).pathname !== '/mfleet_test')
    throw new Error('TEST_DATABASE_URL must point at a database named mfleet_test')
  if (test === process.env.DATABASE_URL || test === process.env.DIRECT_URL)
    throw new Error('TEST_DATABASE_URL must not be the app database')
  process.env.DATABASE_URL = test
  process.env.DIRECT_URL = process.env.TEST_DIRECT_URL || test
}
