# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

m-fleet serves four groups, all confirmed as day-to-day users:

- **Fleet managers** (logistics operator and matatu SACCO), mainly on a desktop or laptop in the office: check costs, compliance and vehicle status, approve access, pull reports.
- **Office clerks**, on a phone or PC: record fuel receipts, services and compliance documents, often several at a time.
- **Drivers and conductors**, on a phone: log their own fill-ups and see their assigned vehicle and licence.
- **SACCO owners / members**, mainly on a phone: see their own vehicles' status and costs.

Roles in the system today: ADMIN, MANAGER, DRIVER, VIEWER (USER is the schema default). Owner/member visibility is not built yet.

## Product Purpose

Fleet operations for Kenyan transport operators: one place to know whether each vehicle can legally work today, what it costs to run, and when it needs attention. It replaces paper receipts, spreadsheets and memory for fuel, maintenance, compliance documents and drivers.

Success for the pilots: managers trust the compliance and cost picture enough to act on it, and recording a fill-up or a document is fast enough that clerks and drivers actually do it.

## Positioning

Built for Kenyan fleets specifically: Kenyan compliance documents (NTSA inspection, TGL licence, insurance, commercial licence, and a matatu-specific set), KSh, the Nairobi operating day, and both the logistics model (company-owned trucks) and the matatu SACCO model (member-owned vehicles under a cooperative). Generic fleet tools model neither the SACCO ownership structure nor Kenyan document requirements.

## Operating Context

- Two confirmed pilots: one logistics operator (trucks) and one matatu SACCO (minibuses). Launching logistics first is a proposal, not decided.
- Fuel records arrive both ways, and which dominates is not decided: clerks batch-entering collected receipts, and drivers logging at the pump on a phone. Design must support both until the pilots confirm.
- Fuel is assumed to come from filling stations. Only fleets that say they keep a tank of their own are asked about issuing from it.
- Fuel efficiency is computed from full-to-full fills; odometer readings must not go backwards. Late receipts are placed in date order and the figures after them worked out again.
- Every fill-up names its driver where known, and records who entered it.
- Trucks earn by the trip: one record per paid load, with its price (whole trip or per tonne), trip costs and payments, including part payments. Matatus earn by the day: one record per vehicle per day.
- How a matatu hands over money is set per vehicle: a fixed target or all the fares, and whether the crew or the owner buys fuel. Sources disagree on what is usual, so the app asks and never assumes. Each day keeps the terms it was recorded under.
- Prices, payments and takings are for fleet managers. Drivers log their own trips and trip costs and never receive the price.
- Compliance status is calculated daily in Africa/Nairobi time; documents expiring within 30 days need attention.
- Alerts refresh every morning at 6:00 Nairobi time and appear in the app. A morning email is built but needs an email sender set up; each person turns it on for themselves. SMS is not available.

## Capabilities and Constraints

- Records today: vehicles (trucks), fuel, maintenance and services with spare parts, compliance documents with expiry and attachments, driver profiles with licence details and vehicle assignment, truck trips with customers and payments, daily matatu takings, in-app notifications, CSV/PDF reports, user preferences (density, reduced motion).
- **Multi-operator SaaS:** one product sold to many fleets, not built for a single client. Per-operator data isolation is required and not yet implemented.
- **Low-end Android and patchy mobile data:** screens must stay light and usable on mid/low-range phones over slow or intermittent connections.
- **English and Swahili:** the interface must be ready for Swahili; English only today.
- **Vehicle-type document sets (confirmed):** a vehicle is covered only when every required document for its type is on file and in date.
  - Matatu: PSV licence (NTSA), speed governor certificate, NTSA inspection, insurance (PSV cover).
  - Truck: TGL licence, NTSA inspection, insurance, commercial licence.
- **Operating status and compliance status are separate.** A vehicle can be Active (operating) but Not covered (compliance); both are shown, and Not covered leads.
- Currency KSh (en-KE formatting); time zone Africa/Nairobi.
- Open decisions: SACCO ownership, collections, deductions and financial visibility rules; approximate vehicle, driver and office-user counts per pilot; pilot target date; durable private file storage provider; transactional email provider.

## Brand Commitments

- Product name: **m-fleet** (lowercase).
- No other binding brand assets. The current sign-in photographs (Unsplash, see `docs/IMAGE-CREDITS.md`) are presentation stand-ins, not the operators' fleets.

## Evidence on Hand

- Synthetic demo data only (e.g. DEMO L001 truck, DEMO M001 Toyota Hiace matatu). No real pilot data yet; the app is not ready for it.
- No customer testimonials, logos, case studies, metrics or photographs of the pilots' vehicles. Do not fabricate any of these.

## Product Principles

1. **Legal status first.** The first question on any vehicle is "can it legally work today?"; answer it before costs.
2. **The vehicle is the unit.** Documents, fills, services and drivers belong to a number plate; views should let you follow one vehicle.
3. **Fast, safe entry.** Recording must be quick on a cheap phone, hard to get wrong, and correctable afterwards.
4. **Alerts must be true.** A false "critical" or a missed expiry costs more trust than no alert at all.
5. **Built for two models.** Every feature must make sense for both a company truck fleet and a member-owned matatu SACCO.

## Accessibility & Inclusion

- Readable outdoors on small, low-end phone screens: sufficient contrast, 44px touch targets, no reliance on colour alone for status.
- Bilingual readiness (English/Swahili): no text baked into images, layouts that tolerate longer strings.
