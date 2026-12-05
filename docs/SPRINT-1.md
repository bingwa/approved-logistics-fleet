# Sprint 1: access-control foundation

Scope: start the stabilization sprint from the shared m-fleet handoff, using
the existing application. This is an initial implementation slice, not a
completed security review or a pilot-ready release.

## Implemented

- One credentials configuration shared by login and server sessions.
- Disabled accounts cannot sign in. Application APIs recheck account existence,
  active status and current role for every authenticated request.
- Truck list/detail and maintenance reads require an active account.
- Truck creation/update requires ADMIN or MANAGER; other roles retain read access.
  This is a provisional staging policy, not a substitute for organization isolation.
- Truck inputs use strict field validation; nested Prisma operations, IDs and
  direct mileage edits cannot be submitted through the update route.
- Removed public database/authentication diagnostic routes and credential logging.
- Removed profile/report fallback logic that recreated missing users from sessions.
- Automated notification checks require the configured CRON_SECRET bearer token;
  unset configuration denies all requests.
- Netlify builds no longer run database migrations automatically.

## Local setup and validation

Use Node 22 and npm. Run npm ci, then npm run db:generate. Prisma generation
does not migrate or connect to a database. npm test uses synthetic fixtures and
mocked persistence; it does not require database credentials.

For application/database integration, create a separate disposable PostgreSQL
database. Configure DATABASE_URL and DIRECT_URL locally, NEXTAUTH_URL to the local
origin, and a newly generated NEXTAUTH_SECRET. Configure CRON_SECRET separately
only if testing scheduled checks. Never copy production database credentials.

Review existing migrations before explicitly running npm run migrate:deploy
against the disposable database. Do not use the existing seed for a real pilot:
it contains public demo accounts. Database integration and browser login must be
verified separately from unit tests.

Before deploying the scheduler change, configure CRON_SECRET on the server and
set the scheduler Authorization header to Bearer followed by that same secret.
Database migrations are now an explicit release step: review against staging,
back up the target database, apply approved migrations, verify, then deploy.

## Remaining sprint work

1. Separate synthetic demo/staging setup and seed accounts from pilot data.
2. Review and enforce the complete role/permission matrix for all mutations,
   reports and documents. The current change only adds truck write restrictions.
3. Replace public upload URLs with durable private storage and authorized reads;
   decide storage provider and verify access denial.
4. Correct odometer/fuel transactions, concurrency and efficiency calculation.
5. Derive compliance expiry at read time and align schema/API/dashboard contracts.
6. Consolidate Next.js configuration, remove ignored type/lint checks, repair
   existing errors, and add CI after the baseline is understood.
7. Database-backed login/session revocation and browser regression tests.
8. Review and upgrade vulnerable dependencies. The initial npm ci reported
   46 audit findings (6 moderate, 35 high, 5 critical); no automatic or forced
   dependency upgrades were applied. Re-audit after the test-tool changes.

## Validation on 17 October 2026

- Prisma client generation passed without a database migration.
- 29 regression tests passed using mocked sessions, persistence and scheduler.
- Focused ESLint checks passed for authentication, session guard, truck validation,
  truck routes, scheduler route, type declarations and tests.
- Full ESLint check reports 94 errors and 67 warnings in the broader repository.
- Production build completed under the existing configuration, which skips type
  and lint validation. It also warned that the settings route imports a named
  Prisma export that does not exist. Build completion is not a release gate yet.
- A local HTTP smoke check was attempted, but automatic approval review rejected
  the server-start command without a specific reason. No HTTP result is claimed.
- Full TypeScript check reports 66 errors in the broader application. None are
  reported in the new auth/session/validation files, truck routes or test files.
  Examples include compliance schema mismatches, profile record filters,
  nullable notification values and existing component props/imports.
- Real database, browser login and live deployment remain unverified.

Pilot onboarding also requires organization and owner isolation. Existing JWT
session metadata shown in the browser may remain stale until sign-in; API access
uses the current database role and rejects disabled/deleted accounts immediately.

## Discovery still needed

- Approximate vehicles, drivers and office users for each pilot.
- Each operator's daily pain point and current records.
- SACCO ownership, collections, deductions and financial visibility rules.
- Team capacity and pilot target date.

Confirmed pilots: one logistics operator and one matatu SACCO. Launching logistics
first remains a proposal. No deployment, migration or GitHub push is part of this slice.
