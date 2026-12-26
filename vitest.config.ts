import { defineConfig } from 'vitest/config'
import { fileURLToPath } from 'node:url'

// The database tests talk to a remote database, where one test can make dozens of round trips.
const remote = process.env.MFLEET_DATABASE_TESTS === '1' ? { testTimeout: 60000, hookTimeout: 60000 } : {}

export default defineConfig({
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  test: { environment: 'node', include: ['tests/**/*.test.ts'], setupFiles: ['tests/setup-database.ts'], clearMocks: true, ...remote },
})
