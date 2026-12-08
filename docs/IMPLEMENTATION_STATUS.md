# Implementation status

Last updated: 2026-12-08. A feature is done only when UI, backend, data, permissions, errors,
audit, integration status, tests and docs are all in place (spec §111).

## Phase 0: Foundation (in review)

- [x] Next.js 16.5 app, Tailwind, strict TypeScript, ESLint, Vitest, CI workflow
- [x] Schema: profiles, organizations (individual vs business), members and staff roles, audit log, outbox, idempotency keys, integration configs (`0001`)
- [x] Trust: verification sessions/records, derived trust badges, risk assessments, compliance reviews (`0002`)
- [x] Catalogue and inventory: addresses with PostGIS, schema-driven categories, products and offers with price history, fulfilment locations, assets, pools, stock journal, reservations with exclusion constraint and `app.reserve_pool` (`0003`)
- [x] Orders, agreements, inspections, protection records, deposits, vendor insurance certificates, payments, refunds, double-entry ledger with balance check, settlements, exception queue (`0004`)
- [x] Row-level security on every table, tenant isolation tested
- [x] Domain logic with tests: rental pricing, commitment windows, verification levels and eligibility, ledger postings, protection wording
- [x] Provider interfaces; sandbox identity provider; insurance and Freightcom explicitly unavailable
- [ ] Auth flows (sign-up, sign-in, phone OTP) and session proxy (Phase 1)
- [ ] Demo seed data (Phase 1, once flows exist to show it)

## Integrations

| Provider | Status |
| --- | --- |
| Supabase | Code ready; project not yet created |
| Stripe Connect / Identity / Tax | Interfaces only; disabled |
| Google Maps | Disabled |
| Anthropic | Disabled |
| Resend / Twilio | Disabled |
| Freightcom | Disabled (Phase 2) |
| Insurance | Disabled, no provider chosen (Phase 3) |
