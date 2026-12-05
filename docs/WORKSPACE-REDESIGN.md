# Workspace redesign — local verification

The m-fleet visual identity uses navy, blue, subtle translucent surfaces, consistent Lucide icons, and real transport photography (see IMAGE-CREDITS.md).

## Implemented

- Real photography on sign-in/sign-up; existing password throttling and reset-token protections retained.
- Responsive dashboard, explicit empty chart state, operating cost breakdown, fleet table, record-specific activity links and guided quick entry.
- Modal forms for vehicles, activity, profile and settings. Fuel, maintenance, compliance and driver entry use three steps with review and save feedback.
- Driver directory, individual profiles, licence/contact/emergency information and vehicle assignment. Managers administer profiles; other accounts see their linked profile only.
- User-scoped notification read/unread, clear/undo and record-specific links. Automated checks use the same idempotent generator as the inbox.
- Persisted content density, reduced motion and in-app notification preferences. Regional defaults are defined, read-only values. Unavailable email/SMS delivery is explicitly labelled.

## Validation on isolated local PostgreSQL

- 61 tests passed using `MFLEET_DATABASE_TESTS=1`, including real database authentication, fuel, notification, driver and settings tests. Tests require 127.0.0.1:55432/mfleet_dev.
- `npm run build` passed. Focused lint of redesigned components and APIs passed; this does not claim the legacy repository-wide lint backlog is resolved.
- Browser checked sign-in photography, notification read/clear/undo and exact compliance record navigation, driver creation and saved profile, persisted density settings, and phone-width dashboard and activity wizard.
- Local schema was synchronized with Prisma db push. The new migration is provided but has not been exercised against a hosted production database.

## Production dependencies

This remains a local development environment with synthetic data. Hosted database configuration, transactional email, durable private file storage, deployment verification and organization isolation require separate completion before onboarding independent fleets. No hosted services were changed or deployed.

## Full-screen layout correction — 31 October 2026

The workspace now fills the viewport without an outer frame. Its header and sidebar stay outside the independently scrollable main area. Ancestor containers use overflow: clip to prevent keyboard focus from scrolling hidden ancestors. Navigation resets the content scroll position.

The workspace uses white surfaces, one neutral background and one action colour. Removed dashboard charts, breadcrumbs, decorative workspace labels, status pills, panel borders, divider lines, gradients and negative letter spacing. Added clear hover, pressed and keyboard-focus feedback while preserving reduced-motion preferences.

Browser checks: desktop 1280×720 frame covers (0,0) through (1280,720); scrolling content leaves window scroll at zero, sidebar top at zero and sidebar bottom at 720. Mobile 390×844 content scroll reaches 1288.8 while header/frame top and window scroll remain zero; document width is 390. Checked mobile navigation and modal required-field feedback.
