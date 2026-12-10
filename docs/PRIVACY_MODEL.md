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
| Delivery addresses | `address_snapshots` (per order) | Customer, that store, staff | Kept with the order (*proposed*: 7 years, tax and dispute records) |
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
