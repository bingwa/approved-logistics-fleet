# Database

m-fleet runs on **Neon** (serverless PostgreSQL) in **AWS Europe Central 1 (Frankfurt)**, next to
the Vercel functions (`vercel.json` pins them to `fra1`). Prisma connects through two URLs: a
pooled one for the app and a direct one for migrations.

| Branch    | Database      | Used by                                | Variables                                |
| --------- | ------------- | -------------------------------------- | ---------------------------------------- |
| `main`    | `mfleet`      | Production, and local development      | `DATABASE_URL`, `DIRECT_URL`             |
| `preview` | `mfleet`      | Vercel preview deployments             | Same names, set for the Preview environment |
| `test`    | `mfleet_test` | Database tests only (rows are created and deleted) | `TEST_DATABASE_URL`, `TEST_DIRECT_URL` |

The tests refuse to run against anything but a database named `mfleet_test`, and refuse if it is
the same as `DATABASE_URL` (`tests/setup-database.ts`).

The Neon project is `m-fleet` (`shiny-tooth-52958465`), PostgreSQL 17.

Fill-ups lock their vehicle's row while they are saved or voided (`src/lib/vehicle-lock.ts`), so
entries for one vehicle queue up and entries for different vehicles never block each other.

## Setting up a computer

1. **Sign in to Neon.** `npx neonctl auth` opens the browser to approve it.
2. **Fill in `.env.local`.** `npm run db:neon-env -- shiny-tooth-52958465` writes the four
   connection strings straight into the file and prints only masked host names. Never paste a
   connection string into a chat or commit it. Do not add `pgbouncer=true`: Neon does not need it
   and it makes every query about five times slower.
3. Set `NEXTAUTH_SECRET` and `NEXTAUTH_URL` in the same file.
4. **Create or update the tables.** `npm run db:deploy` and `npm run db:deploy:test`.
5. **Create the first administrator.** `npm run db:create-admin` asks for a name, email and a
   password (hidden as you type; only its hash is stored). It works only while no administrator
   exists; everyone after that requests access in the app and an administrator approves them.
6. **Set up Vercel.** In the Vercel project's *Environment Variables*, set `DATABASE_URL` and
   `DIRECT_URL` for **Production** (main branch) and for **Preview** (preview branch), alongside
   `NEXTAUTH_SECRET` and `NEXTAUTH_URL`. Redeploy.

## Everyday commands

| Command                  | What it does                                                  |
| ------------------------ | ------------------------------------------------------------- |
| `npm run dev`            | Runs the app against `DATABASE_URL`                           |
| `npm run db:deploy`      | Applies pending migrations to the app database                |
| `npm run db:deploy:test` | Applies pending migrations to the test database               |
| `npm run test:db`        | Runs every test, including the database tests, on `mfleet_test` |
| `npm run db:migrate`     | Authors a new migration while developing a schema change      |

Schema changes go through migrations only. `prisma db push` and `prisma migrate reset` are not
scripts on purpose: the first skips the migration history and the second deletes every row.
Apply migrations to production with `npm run db:deploy` before deploying code that needs them.
