# Privacy model

**Status: draft for privacy/legal review.** Nothing here claims compliance with PIPEDA or New
Brunswick law; it records what the system does so a privacy professional can review it. Retention
periods marked *proposed* are placeholders until that review.

## What we hold, who sees it

| Data | Where | Who can see it | Proposed retention after closure |
| --- | --- | --- | --- |
| Name, email, language | `auth.users`, `profiles` | The person; staff; stores see first name + initial on their own orders | Removed (name replaced) unless tied to a kept record |
| Phone | Supabase Auth, `profiles.phone_e164` | The person; staff | Removed |
| Home address | `customer_home_addresses` | The person; staff (support, compliance, claims, admin) | Removed |
| Delivery and billing addresses | `address_snapshots` (per order) | Customer, that store, staff | Street details *proposed* to be reduced to city, province and first three postal characters 120 days after the order closes (retention kind `order_addresses`, off until approved); the order itself is kept |
| Verification results | `verification_records` (no images; minimal facts: province, over 18) | The person; staff; stores see kinds only ("ID verified") | *Proposed*: 2 years after last order |
| ID images | Stripe Identity (not in our database) | Stripe | Stripe's retention; ask Stripe to redact on closure |
| Card details | Stripe | Stripe | Stripe's retention |
| Orders, payments, refunds, ledger | `orders`, `payments`, `ledger_*` | Customer, that store, staff | Kept (*proposed*: 7 years, CRA record keeping) |
| Order messages | `order_messages` | Customer, that store's team, staff for cases | *Proposed*: 2 years after the order |
| Reviews | `store_reviews` | Public (first name + initial), store, staff | Author name removed; text kept or hidden on request |
| Condition photos | private storage bucket | Customer, store, staff | *Proposed*: 1 year after the rental unless a case is open |
| Emails sent | `email_messages` | Staff | *Proposed*: 1 year |
| AI listing drafts | `ai_listing_drafts` | The store's members, staff | *Proposed*: 90 days |

## Self-service

- `/account/privacy`: explains the above in plain words, "Download my data" (JSON of every table
  tied to the account; each download logged in `privacy_requests`, 5 a day), and "Ask to close my
  account" (opens a staff case with a 30-day due date; the person can withdraw it).
- Closing: staff use `/admin/privacy`. The step refuses while the person has open orders (as a
  customer or at a store they own), deposits still held, or payouts still due to their store. Once
  clear, `close_account` (migration 0050) removes their name, phone, home address, team and staff
  access, hides stores they own and archives their listings, closes the request and its case, and
  the app blocks sign-in in Supabase Auth. Orders, payments, the ledger and verification outcomes
  stay for record keeping, showing "Closed account". Staff still ask Stripe to redact Identity data.
- Retention: each kind of data in `retention_policies` has a proposed keep period and is **off**
  until a super admin approves it on `/admin/privacy` (approval recorded). The hourly job removes
  data only for approved kinds; order conversations are never removed while a case on the order is
  open. Photos in storage are not covered yet.

## Contact stays in the app (2026-12-10)

- Phone numbers, emails, links, other messaging apps and payment outside the app are refused in
  everything one person writes to another or to the public: order messages, quotes, return
  requests and answers, reviews and replies, customer ratings, inspection notes, automatic
  messages, listing titles and descriptions, store names and descriptions, and display names.
- The database refuses such text (`app.contact_violations`, migration 0059), so no code path can
  skip it; the app checks the same rules first (`src/modules/messages/safety.ts`, kept in step by
  shared test cases) and explains why the text wasn't sent, including while typing a message.
- Each refusal is counted (kinds only, never the text) in `blocked_text_attempts`; three in seven
  days opens a trust case for staff. Listings imported from Facebook have such lines taken out.
- Known limits: determined people can still disguise details (images, unusual spellings). Rules
  are tuned to avoid blocking normal text such as dates, times, prices, sizes and model numbers.

## Who can read what (2026-12-10 hardening, migration 0060)

- Browsers can't write `profiles` or `organizations` directly; changes go through checked functions.
- A store's registered legal name, its creator's account id and its Stripe account id aren't
  readable with the public key; only the server reads them.
- Signed-out visitors have no access at all to tables holding people's details, orders, money,
  messages or cases (row-level security already returned nothing; the access itself is now gone).
- Security headers: content security policy limited to this site (plus Supabase images and Stripe
  as form targets), no framing except the listing embed, HSTS, no-sniff, strict referrer policy,
  and a permissions policy that only allows location for "near me".
- The database tests now start from Supabase's real default grants, so they catch a migration or
  test that opens access by mistake.

## Principles in the code

- Private data is read through RLS or server-only service-role code; public pages use functions
  that return only what is meant to be public (no addresses, no full names, no documents).
- Test-mode checks never produce public badges.
- Staff can read conversations and addresses to handle a case, not to monitor people.

## Open questions for review

- Retention periods above; whether reviews must be deleted (not just anonymised) on request.
- Privacy policy text, consent wording at sign-up, and cross-border transfer notice (Supabase,
  Vercel, Stripe, Resend and Anthropic may process data outside Canada).
- Breach notification procedure and the person accountable for privacy.

## Additions 2026-12-13

- The search map shows listings at approximate points (rounded to about 1 km), never street addresses.
- Staff support view (0071): read-only, needs a reason, logged append-only in `staff_support_views`, and each visit (time and reason) is listed in the store's settings.
- Sign-up answers, agreements and promo codes go through the same contact-detail blocking as other public text.
- Store licences and permits are in a private bucket; only staff and the store see the files, the public sees only "verified".
- "Looking for" requests (0072) show only a first name and last initial, a town and the first three postal-code characters; the table itself isn't readable by others, only through functions that leave out who asked. Answer notes are visible only to the asker and the store.
- Form drafts (auto-save) live only in the person's own browser storage, never on the server; passwords, files and hidden fields are excluded, and drafts expire after 14 days or when the form is sent.
