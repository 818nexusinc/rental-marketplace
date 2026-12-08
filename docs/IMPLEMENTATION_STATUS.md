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

## Phase 1 slice: New Brunswick pilot and vendor sharing (in review)

- [x] `0005`: NB open as the first market (others closed), 20 pilot categories in English and French with risk tiers; Baby & Kids listings held for manual review by a trigger
- [x] Storefront handles, 8-character listing share codes, `public_listings` / `public_storefronts` read models exposing only public fields (city and province, never street addresses)
- [x] Public listing page `/l/[code]` and storefront `/v/[handle]`, English/French by browser or `?lang=fr`, with Open Graph and X previews and generated 1200x630 share images
- [x] Share panel: phone share sheet, Facebook, WhatsApp, X, LinkedIn, Pinterest, email, SMS, copy-for-Instagram/TikTok, copy link, download share image
- [x] Attribution: tagged links per platform, share clicks via `/api/share-events`, visits recorded once per anonymous visitor per day (salted daily hash, no IPs), crawler previews ignored; `vendor_share_stats` view for the vendor dashboard
- [x] Verified end to end on local Postgres + PostgREST: published listing renders with price and preview tags, drafts and review-held listings 404, French storefront, PNG preview image
- [ ] Vendor dashboard card showing share stats (needs vendor sign-in, Phase 1 auth)
- [ ] Visit and share recording verified against the real Supabase project (needs service role key in Vercel env)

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
