# Implementation plan

Agreed with the founder on 2026-12-08. Living version: the "Rental Marketplace: phased build plan
and MVP" doc in the project. This file is the in-repo summary.

## MVP: verified rent-or-buy marketplace, one Canadian region

| Pillar | In the MVP |
| --- | --- |
| Commerce | Products with rent and/or sale offers (RENT_ONLY, SALE_ONLY, RENT_OR_BUY); daily/weekly pricing, fees, deposits; serialized and pooled inventory with database-enforced double-booking prevention; one checkout per vendor; rental and retail lifecycles. |
| Trust and identity | Verification levels 0-3 (email, phone, address, ID via Stripe Identity when rules require it); vendor payout onboarding via Stripe Connect; Trust Passport badges from verification records only; admin review queue. |
| Protection | Deposits as card authorization holds, separate from insurance; per-order protection status that says "not insured" plainly; vendor insurance certificate upload with manual review; inspection photos. |
| Logistics | Google Places autocomplete and geocoding; pickup and vendor local delivery with radius/zone fees; nearby search with PostGIS. |
| AI | Listing assistant only (drafts from photos, vendor approves). Nothing transaction-critical depends on AI. |
| Finance and admin | Stripe Connect payments, commission, Stripe Tax, double-entry ledger, payouts after completion; admin console and exception queue. |

Deferred: Freightcom booking, transaction insurance and claims, multi-vendor single checkout,
wholesale/RFQ, rent-to-own, subscriptions, ex-rental sales, custom domains, automation studio,
other AI agents, international.

## Phases

0. Foundation: repo, schema, invariants tests, adapters, docs, CI. **(this PR)**
1. MVP as above. Gate: Stripe live account approved; agreement templates reviewed by a lawyer; tax setup reviewed by an accountant.
2. Logistics: Freightcom adapter (rates, booking, labels, pickup validation, polling-based tracking), packaging, round-trip rental shipping. Gate: Freightcom account and written permission for the account model.
3. Insurance and protection: corporate register, vendor insurance workflow, InsuranceProvider adapter, quotes/binding, claims centre. Gate: signed licensed partner; distribution licensing confirmed.
4. Vendor Business OS: dashboards, external orders, storefronts, maintenance, procurement, multi-vendor checkout, QuickBooks.
5. AI workforce: concierge, vendor copilot, claims assistant, approval gates, automation studio.
6. Advanced commerce: wholesale/RFQ, subscriptions, ex-rental sales, bundles, LTL; rent-to-own and international only after legal approval.
7. Production readiness: security, accessibility, privacy reviews; failure and load tests; restore drill; activation gates (spec §108).
