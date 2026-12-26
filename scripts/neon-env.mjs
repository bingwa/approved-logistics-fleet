// Writes the Neon connection strings into .env.local without showing them:
//   npm run db:neon-env -- <project-id>
// Needs a signed-in Neon CLI (npx neonctl auth). Only masked host names are printed, and
// nothing is written unless all four strings check out.
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'

const projectId = process.argv[2]
if (!/^[a-z0-9-]+$/.test(projectId || '')) throw new Error('Usage: npm run db:neon-env -- <project-id>')

const wanted = [
  { key: 'DATABASE_URL', branch: 'main', database: 'mfleet', pooled: true },
  { key: 'DIRECT_URL', branch: 'main', database: 'mfleet', pooled: false },
  { key: 'TEST_DATABASE_URL', branch: 'test', database: 'mfleet_test', pooled: true },
  { key: 'TEST_DIRECT_URL', branch: 'test', database: 'mfleet_test', pooled: false },
]
const hide = (text) => text.replace(/postgres(ql)?:\/\/\S+/g, '<connection string>')
const mask = (host) => host.replace(/^(ep-[a-z]+)[^.]*?(-pooler)?\./, '$1-…$2.')

function connectionString({ key, branch, database, pooled }) {
  const run = spawnSync(
    `npx --no-install neonctl connection-string ${branch} --project-id ${projectId} --database-name ${database} --prisma --no-analytics${pooled ? ' --pooled' : ''}`,
    { shell: true, encoding: 'utf8' },
  )
  const value = run.stdout?.match(/postgres(?:ql)?:\/\/\S+/)?.[0]
  if (run.status !== 0 || !value)
    throw new Error(`${key}: the Neon CLI returned no connection string. ${hide(run.stderr || '').trim()}`)
  const url = new URL(value)
  if (!url.hostname.endsWith('.neon.tech')) throw new Error(`${key}: unexpected host`)
  if (url.pathname !== '/' + database) throw new Error(`${key}: expected database ${database}`)
  if (url.hostname.includes('-pooler') !== pooled)
    throw new Error(`${key}: expected a ${pooled ? 'pooled' : 'direct'} connection`)
  // --prisma adds useful timeouts, and pgbouncer=true for old PgBouncer versions. Neon's supports
  // prepared statements, and the flag makes every query take about five round trips instead of one.
  url.searchParams.delete('pgbouncer')
  return { key, value: url.href, label: mask(url.hostname) + url.pathname }
}

const results = wanted.map(connectionString)
const endpoint = (key) => new URL(results.find((r) => r.key === key).value).hostname
if (endpoint('DIRECT_URL') === endpoint('TEST_DIRECT_URL'))
  throw new Error('The test branch and the main branch resolve to the same endpoint')

let env = existsSync('.env.local') ? readFileSync('.env.local', 'utf8') : ''
if (env && !existsSync('.local-db/env.before-neon')) {
  // Keep the previous settings beside the old local database (git-ignored).
  mkdirSync('.local-db', { recursive: true })
  copyFileSync('.env.local', '.local-db/env.before-neon')
}
const eol = env.includes('\r\n') ? '\r\n' : '\n'
for (const { key, value } of results) {
  const line = `${key}="${value}"`
  const existing = new RegExp(`^${key}=.*$`, 'm')
  // A function keeps "$" in a password from being read as a replacement pattern.
  if (existing.test(env)) env = env.replace(existing, () => line)
  else env = env.replace(/\s*$/, eol) + line + eol
}
writeFileSync('.env.local', env)
for (const { key, label } of results) console.log(`${key} -> ${label}`)
