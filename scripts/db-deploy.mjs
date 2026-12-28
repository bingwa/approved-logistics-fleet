// Applies pending migrations to a database: npm run db:deploy (the app database) or
// npm run db:deploy -- test (the mfleet_test database). The Prisma CLI does not read
// .env.local, so this loads it and names the target before anything runs.
import { existsSync } from 'node:fs'
import { spawnSync } from 'node:child_process'

if (existsSync('.env.local')) process.loadEnvFile('.env.local')
const test = process.argv[2] === 'test'
const url = test ? process.env.TEST_DATABASE_URL : process.env.DATABASE_URL
const direct = test ? process.env.TEST_DIRECT_URL || url : process.env.DIRECT_URL || url
if (!url) throw new Error((test ? 'TEST_DATABASE_URL' : 'DATABASE_URL') + ' is not set in .env.local')
const target = new URL(direct)
// The same rule the database tests follow, so a changed setting cannot send this somewhere else.
if (test && [url, direct].some((u) => new URL(u).pathname !== '/mfleet_test'))
  throw new Error('TEST_DATABASE_URL must point at a database named mfleet_test. Nothing was changed.')
console.log(`Applying migrations to ${target.hostname}${target.pathname}`)
const run = spawnSync('npx prisma migrate deploy', {
  shell: true,
  stdio: 'inherit',
  env: { ...process.env, DATABASE_URL: url, DIRECT_URL: direct },
})
process.exit(run.status ?? 1)
