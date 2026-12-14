# Implementation status

Last updated: 2026-12-10. A feature is done only when UI, backend, data, permissions, errors,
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

## Phase 1 slice: sign-up and vendor onboarding (in review)

- [x] `0006`: `create_vendor_organization` RPC (organization, owner, pickup address, fulfilment location and audit in one transaction; NB only; handle uniqueness; max 3 stores), vendors blocked from changing status, payouts, Stripe link or organization kind, email confirmation recorded as a verification record, terms version and language saved at sign-up
- [x] Supabase Auth: sign-up with name, language and draft-terms acceptance; sign-in; sign-out; email-link callback; session refresh in `src/proxy.ts`; open-redirect-safe `next` handling
- [x] `/account`: Trust Passport level and badges, stores, become-a-vendor entry
- [x] `/sell/onboarding`: individual / sole proprietor / incorporated, store name and link, rent and/or sell, NB pickup address, optional local delivery radius
- [x] `/sell`: storefront link, share panel, visits and shares per platform, next steps
- [x] Signed-out smoke test: forms render, `/account`, `/sell`, `/sell/onboarding` redirect to sign-in with a return path
- [ ] Signed-in flows tested against the real Supabase project (this environment cannot reach supabase.co)
- [x] Phone verification built (`0009`, `/account/phone`), switched off until an SMS provider is approved; see Phase 1 phone slice
- [ ] Address geocoding (Google)

## Phase 1 slice: listing creation (in review)

- [x] `0007`: public `listing-photos` and `vendor-logos` buckets; storage RLS so members upload only into their store's folder; `save_listing` saves a listing, its rent and sale offers and its stock in one transaction (runs as the caller, so RLS and the review trigger apply); `set_listing_status` for pause, resume and archive
- [x] Database publish rules for every writer: at least one photo, an active offer and an active store; photos must sit in the store's own folder; at most 10
- [x] Stock kept as one pool per listing with every change journaled; stock can't be cut below units already booked
- [x] Fixed: signed-in users lacked `USAGE` on the `app` schema that RLS policies call (tests had granted it by hand); the offer price-history trigger now runs as owner so vendors can change prices
- [x] `/sell/listings` (list with status), `/sell/listings/new` and `/sell/listings/[id]`: photos resized in the browser and uploaded one at a time with a type check, cover photo and order, category with examples and review notice, rent (day, week, deposit, minimum days, instant or on-request) and/or sell, quantity, draft or publish, pause/resume/archive, share panel once live; public listing and storefront pages refresh on save
- [x] Signed-in listing flow tested by Dolly on the Vercel preview against the real Supabase project (2026-12-09, after 0008)

## Integrations

| Provider | Status |
| --- | --- |
| Supabase | Project created; migrations 0001-0008 applied by Dolly |
| Stripe Connect | Vendor payout onboarding built (Accounts v2, recipient); sandbox (test mode) approved by Dolly 2026-12-09, live needs separate approval |
| Stripe Identity / Tax | Interfaces only; disabled |
| Google Maps | Disabled |
| Anthropic | Disabled |
| Resend / Twilio | Disabled |
| Freightcom | Disabled (Phase 2) |
| Insurance | Disabled, no provider chosen (Phase 3) |

## Phase 1 slice: phone verification (in review, switched off)

- [x] `0009`: a phone confirmed by Supabase Auth becomes a `phone` verification record (last 4 digits only); a new number revokes the old record
- [x] `/account/phone`: Canadian number check, one-time code by text through Supabase Auth, code confirmation, clear errors for rate limits, wrong codes and numbers in use; link from the account page until verified
- [x] `PHONE_VERIFICATION_MODE`: `disabled` (default, shows "coming soon"), `sandbox` (Supabase test numbers, no texts), `production`
- [ ] SMS provider account (Twilio Verify) approved by the founder and connected in Supabase

## Phase 1 slice: browse and search (in review)

- [x] `0010`: `public_listings` gains `search_tsv`, `category_rank` and `created_at` (appended columns)
- [x] `/browse`: keyword search (web-style queries), category chips and filter, town/city filter built from live listings, rent/buy filter, 24 per page, English/French by browser or `?lang=fr`, cached and refreshed when a vendor saves a listing
- [x] Home page search box and header "Browse" link
- [x] Verified locally through PostgREST: keyword, category, city, rent/buy and French rendering

## Phase 1 slice: availability and rental quotes (in review)

- [x] `0011`: `public_listings` exposes minimum/maximum days, cleaning fee and booking mode; `listing_availability(code, from, days)` returns free units per day (local Atlantic days, conservative, no booking details exposed)
- [x] Listing page "Check dates": 8-week availability calendar, pick-up/return dates, deterministic quote (daily vs weekly, cleaning fee, subtotal, deposit shown as a card hold that is not insurance, taxes at checkout), available/booked message, EN/FR
- [x] Verified locally through PostgREST: booked days crossed out, booked range refused, free range priced, invalid range explained, French
- [ ] Booking and checkout (needs Stripe; founder approval)

## Phase 1 slice: vendor payouts with Stripe Connect (in review, test mode)

- [x] `0012`: organizations record the Stripe account, sandbox flag, payout status and whether details are due; `payouts_enabled` must equal an active transfer capability (check constraint); vendors can't change any of it; `provider_webhook_events` logs each Stripe delivery once (service role only)
- [x] Connected accounts via Accounts v2: recipient configuration (`stripe_balance.stripe_transfers`), Express dashboard, platform collects fees and carries losses, Canada, CAD, EN/FR
- [x] `/sell/payouts`: owner-only "Set up payouts", single-use Stripe onboarding links with refresh and return routes; status read straight back from Stripe on return; test-mode banner with Stripe test details
- [x] `/api/webhooks/stripe-accounts`: thin-event destination, signature verified, re-reads the account from Stripe (replay-safe), duplicates ignored
- [x] Sandbox mode refuses live keys and production refuses test keys

## Phase 1 slice: rental checkout (in review, test mode)

- [x] `0013`: `create_rental_order` holds the dates (pool lock, 35 min) and creates the pending order, vendor order, item (price snapshot), booking, protection record (insurance `unavailable`) and pending deposit in one transaction; `confirm_rental_payment` confirms once, re-reserves a lapsed hold or flags a refund in `exception_items`, and posts a balanced ledger entry (Stripe balance / vendor payable / commission); `cancel_unpaid_order` frees the dates. All service-role only
- [x] Commission 10% from vendor payout, no customer fee (founder decision 2026-12-09), in `src/modules/payments/commission.ts`
- [x] "Book and pay" on listing pages (instant-book items, email confirmed, store payouts active) opens a Stripe Checkout Session (CAD, EN/FR, 30 min, `transfer_group` = order number)
- [x] Return routes confirm from Stripe's record of the session; back button releases the dates; `/orders` and `/orders/[number]` for customers (EN/FR)
- [x] `/api/webhooks/stripe-payments`: signature verified, deduped, `checkout.session.completed` / `async_payment_succeeded` / `expired`
- [x] Deposit card hold at pick-up, release at return, vendor transfer after return (see rental handover slice)
- [x] Staff refunds before the vendor is paid (see staff slice)
- [x] Self-serve cancellations by customers or vendors (see cancellations slice)
- [x] Sales tax with Stripe Tax (see sales tax slice)
- [x] Renter verification enforced at checkout (see ID checks slice)

## Phase 1 slice: rental handover, deposit and vendor payout (in review, test mode)

- [x] Checkout saves the card (`setup_future_usage=off_session`) and records customer, card and charge on the order
- [x] `0014`: `advance_rental_booking` (confirmed → active → returned → completed, or disputed), `record_deposit_result`, `record_vendor_transfer` (once per vendor order, amount must equal subtotal minus commission, settlement row + ledger posting that clears the vendor payable); deposits readable by the store and the customer. Service-role only
- [x] `/sell/orders`: "Hold deposit and hand over" places a manual-capture card hold off-session; if declined, the item must not be handed over. "Record return": good condition releases the hold and transfers the vendor's share (`source_transaction` = the order's charge); a problem keeps the hold and opens a high-severity case for staff
- [x] Staff console to review cases and capture deposits (see staff slice)
- [ ] Re-authorizing deposits for rentals longer than ~7 days

## Phase 1 slice: staff cases, deposit capture and refunds (in review, test mode)

- [x] `0015`: `record_deposit_capture` (claims_reviewer/finance/admin; written findings become an inspection record; captured amount owed to the vendor), `vendor_amount_due` (vendor's payable for one order, read from the ledger), `record_vendor_transfer` now pays that amount, `record_refund` (finance/admin; only before the vendor is paid; reduces vendor share and commission in proportion; a full refund cancels the booking and frees the dates), `resolve_exception`; disputed bookings can be completed
- [x] `/admin` (404 for non-staff): open cases by severity, close or dismiss with a note, order lookup
- [x] `/admin/orders/[number]`: settle a disputed return (capture part or all of the deposit, or release it), pay the vendor and close its cases; refund in Stripe; status history
- [x] Transfer reversals for refunds after the vendor is paid (see refunds after payout slice)

## Phase 1 slice: renter ID checks (in review, Stripe Identity test mode)

- [x] `0016`: `record_identity_check` (idempotent per Stripe session; verified + 18 or older gives identity_document and address (province/country from the ID) records; under 18 or no date of birth goes to review), `customer_verified_kinds` (test-mode checks count in test mode only; public badges still ignore them); category commission default set to 10%
- [x] Checkout applies `evaluateCustomerEligibility`: renting needs email, terms, phone and address (level 2); ID above the value threshold or in stricter categories (level 3). Address comes from the ID check, so in practice every renter verifies phone + photo ID once
- [x] `/account/verify`: step list (email, phone, ID) and "Verify my ID with Stripe" (document + live selfie); return route and webhook record the outcome; Book and pay sends unverified renters here and back
- [x] Only outcomes are stored: no images, ID numbers or dates of birth

## Phase 1 slice: sales tax (in review, Stripe Tax test mode)

- [x] Founder decision 2026-12-09: the platform charges GST/HST on every order (accountant to confirm before live)
- [x] Stripe Tax calculation at checkout using the pick-up address (`txcd_99999999`, tax exclusive); HST shown as its own Checkout line and on the order page; `STRIPE_TAX_MODE` switch
- [x] `0017`: orders store tax and the Stripe Tax calculation/transaction; payment posts HST to 2200 GST/HST payable (never revenue); refunds return HST in proportion; vendor share excludes tax
- [x] Stripe Tax transaction created after payment and reversed (fully or partly) on refunds, for filing reports

## Phase 1 slice: buy now for pick-up (in review, test mode)

- [x] `0018`: `create_sale_order` (quantity 1 to 10, price must match the live offer, holds the units from now on so a sold unit can't be rented, pending order + sale fulfilment + protection record), `confirm_rental_payment` also confirms sales and re-reserves lapsed sale holds, `cancel_unpaid_order` and full refunds cancel the sale and free the units, `complete_sale_pickup` (stock down, `sold` stock movement, reservation fulfilled, order completed), `listing_sale_stock` (units free to buy now). Service-role only except the stock count
- [x] "Buy now" box on listing pages: quantity, sold-out state, HST note, test-card hint; eligibility for purchases (level 1, ID above $2,000 or stricter categories); Stripe Checkout without saving the card
- [x] `/sell/orders` shows sales waiting for pick-up; "Customer picked it up" completes the sale and transfers the vendor's share (price minus 10%)
- [x] Customer order page and staff order page show purchases; staff refunds work before pick-up
- [ ] Shipping and local delivery for purchases (Freightcom deferred)
- [x] Returns policy for purchases (see the returns slice below)

## Phase 1 slice: giveaways (in review)

- [x] Founder request 2026-12-09: free giveaways, pick-up only, to encourage decluttering
- [x] `0019`: a giveaway is a sale offer at $0 and can't also be rented (`save_listing`); `claim_giveaway` (no payment, confirmed at once, one unit, one open claim per item per person, at most 3 open giveaway claims per person, holds the unit until pick-up); `release_giveaway_claim` (giver after a no-show, or claimer) frees the unit; pick-up uses `complete_sale_pickup`. No ledger entries, no commission, no Stripe. Service-role only
- [x] Listing form: "Give it away free"; listing page "Claim it (free)" box; "Free (giveaway)" label on cards, store pages and link previews; "Free (giveaways)" browse filter; share text "Free to a good home"
- [x] `/sell/orders`: claimed giveaways with "Customer picked it up" and "Didn't show up: release it"; customer order page with "I can't make it: release it"
- [x] Giving away without opening a store (`/give`, see below)
- [ ] Automatic release of claims not picked up after N days

## Phase 1 slice: booking requests (in review, test mode)

- [x] `0020`: `create_rental_order(..., p_request)` for on-request listings: booking `requested`, dates held 24 h, no payment; `respond_booking_request` (approve: renter has 24 h to pay, dates stay held; decline: order cancelled, dates freed; lapsed: cancelled); `expire_booking_requests` cancels lapsed requests and approvals; a trigger refuses to confirm payment for a booking that isn't approved; `attach_checkout_session` lets a renter retry payment while the order is unpaid
- [x] Listing page "Request to book" for on-request items (same date check and verification as instant booking)
- [x] Renter order page: request status, "Cancel request", and "Pay" after approval (one open Stripe session at a time; leaving Stripe keeps the approval)
- [x] `/sell/orders`: "Booking requests" with Accept / Decline and an optional note
- [ ] Email or SMS notifications for new requests and answers (needs an email provider)

## Phase 1 slice: cancellations (in review, test mode)

- [x] Founder decision 2026-12-09: renter cancels 48 h+ before pick-up = full refund; later = 50%; no self-serve cancel once picked up; vendor cancels = full refund; purchases before pick-up = full refund
- [x] `0021`: `cancellation_quote` (the policy, computed in the database) and `cancel_paid_order` (records the Stripe refund with the same ledger split as staff refunds, cancels the order, frees dates or units, releases pending deposits; refuses a refund below the policy)
- [x] Renter/buyer order page: "Cancel booking" shows the refund before confirming; vendor `/sell/orders`: "Cancel booking and refund" with a reason
- [x] Late cancellations pay the vendor their share of the kept half right away; Stripe Tax reversed for the refund

## Phase 1 slice: condition photos (in review)

- [x] `0022`: private `inspection-photos` bucket (server-only access), one inspection per booking and stage (pick-up, return), `add_inspection_photo` (right stage only, path tied to the booking, SHA-256 required, up to 12 per stage), inspection photos append-only
- [x] `/sell/orders`: take or upload photos before hand-over and when the item comes back (resized in the browser, camera on phones)
- [x] Renter's order page and the staff order page show the photos with time and hash, for deposit decisions
- [x] Renter's own photos at pick-up and return (`0038`, see below)

## Phase 1 slice: vendor insurance certificates (in review)

- [x] `0023`: private `insurance-certificates` bucket (server-only access), `submit_insurance_certificate` (owner or manager, path tied to the store, SHA-256 required, unexpired, up to 3 waiting), `review_insurance_certificate` (staff with insurance_ops, compliance, admin or super_admin: verify, reject with a note, revoke with a note), submitted facts can't be edited or deleted, `expire_insurance_certificates`
- [x] The public badge comes from `verification_records`: verified until the latest end date of the store's approved certificates, revoked when none is left
- [x] `/sell/insurance`: upload (PDF or photo, up to 2.5 MB) with coverage type, insured name, insurer, policy number, optional limit and dates; status and staff notes per certificate
- [x] `/admin/insurance`: review queue with the file (signed link), verify or reject, revoke current ones
- [ ] Reminder emails before a certificate ends (needs the email provider)
- [ ] AI reading of the certificate to pre-fill the form (needs the AI provider; staff still decide)

## Phase 1 slice: email notifications (in review)

- [x] `0024`: `email_messages` log (one row per dedupe key, so retries never email twice; staff-readable), `email_recipient` / `store_email_recipients` (server-only, addresses from auth.users)
- [x] Resend sender with modes: off (logged only), test (only `EMAIL_TEST_RECIPIENTS`, `[TEST]` subjects), live (founder approval); never blocks the order action
- [x] English and French emails: paid booking or purchase (customer + store team), giveaway claimed, booking request (store), request approved or declined (renter), cancellation with refund amount (both sides), giveaway released (other side), insurance certificate decision (store)
- [x] `/admin/emails`: recent emails with status; setup in `docs/EMAIL_SETUP.md`
- [ ] Reminders (pick-up tomorrow, return due, request about to expire, certificate ending): need a scheduler
- [ ] Bounce and complaint handling (Resend webhook)

## Phase 1 slice: addresses on the map and "near me" search (in review)

- [x] `0025`: `set_address_location` (server-only), `listings_near` (public: share codes and distances rounded up to whole km, never coordinates), spatial index
- [x] Google Geocoding (server key, off until set): store pick-up addresses are placed on the map at onboarding or on the next dashboard visit; street-level matches with the right postal code count as validated, others ask the store to check the address
- [x] Browse: "Near" a postal code or town (geocoded, cached a week), "Use my location" (browser, rounded to ~1 km), radius 5 to 100 km, nearest first with approximate distance on each card
- [ ] Address autocomplete while typing (Places Autocomplete; needs a browser key)
- [x] Delivery zones: `delivery_quote` checks the store's radius once both addresses are on the map (towns list until then)
- [ ] Re-geocoding when a store edits its address (no address editing yet)

## Phase 1 slice: AI listing assistant (in review)

- [x] "Draft it for me" on Add an item: up to 3 uploaded photos + notes -> Claude (`claude-opus-5-5`, structured output validated against the live category and condition lists, server-side refusal fallback) -> fills the form; prices are labelled suggestions and rounded; "worth checking" list
- [x] Guardrails: off until key + mode set; store managers only; photos must belong to the store; 20 drafts per person per day; never claims insurance or guarantees; nothing saved without the vendor submitting
- [x] `0026`: `ai_listing_drafts` usage log (tokens, status), staff-readable
- [ ] Drafting in French by default for French-speaking vendors (follows the notes' language today)

## Phase 1 slice: scheduled jobs and rental reminders (in review)

- Vercel Schedules (`vercel.json`): hourly housekeeping and daily 10:00 Atlantic reminders, off until `CRON_SECRET` is set. Setup in `docs/SCHEDULED_JOBS.md`.
- Housekeeping: expires requests, settles abandoned checkouts by asking Stripe (late payments confirmed, expired sessions cancelled), releases giveaway claims after 14 days (emails both sides), expires lapsed insurance certificates, frees lapsed holds.
- Reminders: pick-up (renter and store) and return (renter), for today and tomorrow, deduplicated per booking.
- Migration 0027: `stale_unpaid_orders`, `expire_giveaway_claims`, `rental_reminders_due`, `release_expired_holds`, `housekeeping_runs` log; staff view at `/admin/jobs`. Test `22_housekeeping`.
- Not yet: deposit re-authorisation for rentals longer than 7 days, overdue-return escalation.

## Phase 1 slice: late returns and long-rental deposits (in review, test mode)

- Deposit holds are renewed by the hourly job before they lapse (card holds last about 7 days; the real expiry is read from Stripe's `capture_before`). New hold first, then the old one is released, guarded against races with staff capture/release. A declined renewal opens a staff case and is retried once a day; the old hold stays usable until it lapses.
- Late returns: the daily job emails the renter and the store the day after the end date, and opens a staff case from 3 days late (critical from 7). Cases are opened once per booking and kind (`open_exception_once`).
- Migration 0028; test `23_overdue_deposits`.
- Not yet: late fees (needs a policy decision), Stripe extended authorizations (plan-dependent).

## Phase 1 slice: vendor local delivery (in review, test mode)

- Stores set delivery at `/sell/delivery`: flat fee, optional per-km, a radius (used once addresses are on the map) and a list of towns (used until then; the store's own town always counts).
- Listing page: pick-up or delivery choice with an address, for rentals (drop-off and collection) and purchases. The server prices delivery (`delivery_quote`), adds the fee to the vendor's line (no commission on it) and to the order total, taxes it with the rest, and stores the address as a snapshot (`attach_delivery`).
- Orders show the delivery address to the customer, the store and staff only (`order_delivery_address`); vendor buttons read "Mark as delivered".
- Late renter cancellations keep half of the rental but refund the delivery fee and its tax in full.
- Migration 0029; test `24_local_delivery`.
- Not yet: Google address autocomplete (needs the Google key), delivery time slots, reminder emails worded for delivery.

## Phase 1 slice: customer reviews of stores (in review)

- After a completed order (returned rental, picked-up purchase or giveaway), the customer can rate the store 1 to 5 stars with an optional comment, once per store order, within 60 days (`review_eligibility`, `submit_store_review`).
- Store page and listing pages show the average rating and count, and the store page lists recent reviews with first name and initial only (`store_rating`, `store_reviews_public`).
- Stores see their reviews at `/sell/reviews`, can reply once publicly, and can report a review; a report opens a staff case.
- Staff hide or restore reviews at `/admin/reviews` (support, compliance, admin); hiding resolves the open report case. Hidden reviews don't count in the average.
- Migration 0030; test `25_store_reviews`.
- Not yet: reviews of customers by stores, review reminder email, photos in reviews.

## Phase 1 slice: order messages (in review)

- One conversation per store order between the customer and the store team (spec §88 "secure messaging"): on the customer's order page, and for stores at `/sell/messages` (inbox with unread counts) and `/sell/messages/[order]`. Orders lists show "new message" badges.
- Only the two sides can read or send (`order_conversation`, `send_order_message`); staff (support, compliance, claims, admin) read conversations on the staff order page. Messages are append-only.
- Limits: 2,000 characters, 30 messages per person per hour; a conversation closes 30 days after the order is completed or cancelled.
- Either side can report a conversation; that opens one staff case per conversation (`report_conversation`).
- New-message email to the other side (at most one per 15 minutes per conversation), through the existing email setup, so nothing is sent until email is switched on.
- Migration 0031; test `26_order_messages`.
- Not yet: photos in messages, push/SMS alerts, automatic flagging of contact details or off-platform payment requests.

## Phase 1 slice: Trust Passport track records (in review)

- Store and listing pages show the store's completed orders and since when it has been on the platform (`store_track_record`, counted from returned rentals and picked-up purchases; demo orders excluded).
- Store order cards show the customer's passport (`customer_passports`): first name and initial, live checks (email, phone, address, ID) with test-mode checks shown separately, completed rentals and purchases, member since, and late returns or returns with a reported problem. Only members of a store that has an order from that customer can see it; never documents, numbers or addresses.
- Migration 0032; test `27_track_records`.
- Not yet: store response times, cancellation rate, using the track record in the risk rules.

## Phase 1 slice: renter home address (in review)

- Founder rule: photo ID only for deposits over $500 (or stricter categories); otherwise email + phone + address. Until now the address step only came from an ID check, so every renter needed ID.
- `/account/address`: the renter gives their home address (Canadian, postal code checked and normalised). It is private (the person and staff only) and saving it records an `address` verification with source `customer_declared` (`save_home_address`, migration 0033).
- `/account/verify` now lists email, phone, home address, and photo ID only when the item needs it (checkout returns `id_required`, and the page says so).
- An ID check no longer revokes a declared address; stores see "address on file" for a declared address and "address" when it came from an ID.
- Test `28_home_address`.
- Not yet: confirming the address against the card's billing address or a mailed code.

## Phase 1 slice: privacy self-service (in review)

- `/account/privacy`: what we keep in plain words, "Download my data" (JSON of every table tied to the account, logged, 5 a day) and "Ask to close my account" (staff case due in 30 days, can be withdrawn).
- `docs/PRIVACY_MODEL.md`: data inventory, who sees what, proposed retention, open questions. Draft for privacy/legal review.
- Migration 0034 (`privacy_requests`, `log_data_export`, `request_account_closure`, `withdraw_account_closure`); test `29_privacy_requests`.
- Closure and retention: see the privacy follow-up slice below. Not yet: privacy policy text (needs a lawyer).

## Phase 1 slice: risk rules at checkout (in review)

- Deterministic, versioned rules in `src/modules/trust/risk.ts` (spec §17): 2+ returns with a reported problem, 3+ late returns, 5+ orders in 24 hours, or an account under a day old with a deposit/price over $500 send the checkout to manual review. Signals come from order history only (`customer_risk_signals`).
- Every rental and purchase checkout records an assessment with its signals and reasons (`risk_assessments`).
- A flagged checkout stops before payment ("our team needs to check this order first"), opens one staff case per customer and listing, and staff can approve that customer for that item for 7 days from the cases page (`approve_risk_review`, `risk_approvals`).
- Migration 0035; tests `30_risk_reviews`, `risk.test.ts`.
- Not yet: emailing the customer when approved, rule thresholds editable by staff, payment-risk signals from Stripe Radar.

## Phase 1 slice: refunds after the store is paid (test mode)

- [x] `0036`: `refund_split` (one place for how a refund divides: HST, each store's share, commission), `record_refund` takes `p_after_payout` (default keeps the old "vendor already paid" guard), `transfer_reversals` table and `record_transfer_reversal` (idempotent per Stripe reversal; never more than the store's share of that refund or what's left of its transfer). Ledger: the refund leaves the paid store owing its share; the reversal clears it
- [x] `/admin/orders/[number]`: Refund is offered after payout too; the store's share is reversed from its Stripe transfer. Any share that can't be reversed opens a critical "Recover ... from the store" case
- Returns policy for purchases: done (returns slice below).

## Phase 1 slice: French for the everyday pages

- [x] Header language switch ("Français" / "English") on every page: remembered in a cookie for a year and, when signed in, saved on the account (`0037`: `set_preferred_locale`). Sign-in and sign-up set the cookie from the account's language
- [x] Page language order: `?lang=` link, then the switch, then the account's saved language, then the browser
- [x] French text: header, home page, sign-in, sign-up (incl. form errors), account page, phone check (incl. error messages). Browse, listing, storefront, orders, verify, address and privacy pages were already bilingual
- Not yet: professional review of the French wording. Staff pages (`/admin`) stay English

## Phase 1 slice: French for the vendor area

- [x] Every `/sell` page follows the account's language: store dashboard, store set-up, listings (list, add, edit, photos, listing assistant), orders (requests, rentals, sales and giveaways, condition photos, cancel, return), messages, reviews, payouts, delivery, insurance certificates
- [x] Messages produced in English by shared validation and services are translated through one dictionary (`src/lib/i18n.ts`); anything missing from it stays in English rather than showing nothing
- [x] Customer summary on store order cards (Trust Passport) and insurance coverage types have French wording
- Not yet: zod's built-in messages (rare: values out of range) stay English; native-speaker review


## Phase 1 slice: renter condition photos

- [x] Renters add their own photos on their order page: at pick-up (while waiting or out on rent) and at return (while out, just back, or under review). Up to 12 each, separate from the store's 12
- [x] `0038`: each photo records who took it (`taken_by` store or renter); the database refuses renter photos from anyone but the order's customer; same private bucket, SHA-256 and append-only rules as store photos
- [x] Store order cards, the renter's order page and the staff order page show both sides' photos, labelled ("At pick-up: renter's photos"), English and French
- Not yet: asking the renter to confirm the store's pick-up photos, AI comparison of pick-up and return photos (needs the AI provider; staff would still decide)

## Phase 1 slice: giving without a store

- [x] `/give` ("Give away" in the header, link on the home page): someone without a store gives their name and pick-up address (filled in from their saved home address) and goes straight to "What are you giving away?" with "Give it away free" ticked
- [x] Behind it is a personal (individual) store that only gives, with no delivery and an automatic store link (name plus 4 random characters). People who already run a store go straight to adding a giveaway
- [x] No new SQL: uses the same store set-up, New Brunswick rule and 3-store limit
- Not yet: a lighter dashboard for givers (they see the full store area today), giving without a street address (meeting point instead)

## Phase 1 slice: stores rate customers

- [x] `0039`: `customer_ratings` (one per store order, 1 to 5, optional note up to 500 characters, append-only); `rate_customer` lets the store's owner, managers and staff rate after the order is completed, within 60 days; the customer summary (`customer_passports`) now carries the average and count across all stores
- [x] `/sell/orders`: "Rate this customer" on returned rentals and picked-up sales and giveaways; "You rated this customer ★★★★☆" afterwards; the customer line shows "rated 4.5/5 by stores (2)"
- [x] The customer can read ratings about them (RLS) and they're in "download my data"
- Not yet: using ratings in the risk rules (deliberately not done: ratings inform people, they don't decide)

## Phase 1 slice: your own Trust Passport

- [x] `/account/passport` (linked from the account page): the exact summary stores see when you book (checks passed, past orders, late or problem returns, stores' average rating), plus each store's rating of you with its note and the order
- [x] `0040`: `my_passport()` and `my_customer_ratings()`, own data only
- Disputes and staff removal: see "rating disputes" below

## Phase 1 slice: store reliability

- [x] `0041`: `store_reliability` (public, counts only, last 12 months, demo orders left out): booking requests received and answered, median time to answer, confirmed orders, and how many of those the store itself cancelled
- [x] Storefront and listing pages, under the track record: "Usually answers booking requests within 2 hours", "Answered 4 of 5 requests", "No cancellations by the store in 12 orders" (English and French). Shown only after 3 answered requests / 5 confirmed orders, so new stores aren't judged on one case
- Not yet: response time for order messages, using these in search ranking

## Phase 1 slice: stores see refunds on their orders

- [x] `0042`: `store_order_refunds(org, order numbers)`: for members of the store only, the total refunded to the customer and the amount taken back from the store's payouts (transfer reversals) per order
- [x] `/sell/orders`: refunded orders show "Customer refunded $46.00 · $36.00 taken back from your payout" (or "nothing taken back from your payouts"), English and French
- Refunds started by the store: see "store-started refunds" below

## Phase 1 slice: French finishing touches

- [x] Browser tab titles follow the reader's language on the store area, account, orders, sign-in/up and Give pages (`localTitle` in `src/lib/page-title.ts`)
- [x] `<html lang>` is set to fr-CA by the header for French readers (the prerendered shell starts as en-CA), so screen readers pronounce French pages as French
- [x] Loading lines in `/sell` follow the page language (`LoadingText`)
- Not yet: native-speaker review; `/admin` stays English

## Phase 1 slice: payout statement for stores

- [x] `0043`: `store_payout_statement(org, from, to)`: every payout sent to the store and every amount taken back after a refund, by Moncton date; owners and finance members only (same people who can read `vendor_settlements`)
- [x] `/sell/payouts/statement` (linked from Payouts): month by month, totals (sales, commission, taken back, net), one line per payout or take-back, test-mode tag; English and French
- [x] "Download this month as a spreadsheet (CSV)" for bookkeeping; cells that look like spreadsheet formulas are neutralised
- Not yet: Stripe's own bank payout dates (Stripe pays the store's bank on its own schedule), yearly tax summaries

## Phase 1 slice: rating disputes

- [x] `0044`: `customer_rating_moderation` (ratings themselves stay append-only); `dispute_customer_rating` (the rated customer, once, with a reason, opens a staff case); `moderate_customer_rating` (support/compliance/admin, service role, reason required to remove, closes the case); `staff_customer_ratings` queue
- [x] Removed ratings leave the averages stores see (`customer_passports`) and the customer's own count (`my_passport`); the customer still sees them, marked removed, with staff's reason
- [x] `/account/passport`: "This rating is unfair" asks our team to review (the store doesn't see the reason); status shown afterwards; English and French
- [x] `/admin/ratings` (linked from Staff): disputed ratings first, remove or restore with a reason
- Not yet: emailing the customer the outcome, telling the store its rating was removed

## Phase 1 slice: store-started refunds

- [x] `0045`: `record_refund` now accepts the owner of the order's only store as approver (`app.can_approve_refund`), not only finance/admin staff; `refunds.approved_by_store` records which store refunded; `store_refundable` tells the owner what is left to refund per order
- [x] `/sell/orders`: "Refund the customer" on paid orders (owner only): amount up to what's left, reason shown to the customer; same money path as staff refunds (before payout the store's share comes off what it's owed, after payout it's reversed from the transfer; failures open a critical staff case)
- Not yet: emailing the customer about the refund, managers refunding, refunds on orders with several stores (staff only)


## Build-out of 2026-12-09/10 (all phases, buildable parts)

Founder asked to "complete the entire build" of everything buildable. Each item below has a
migration with database invariant tests (`supabase/tests/41`-`53`), English and French screens,
audit events, and passes lint, typecheck, unit tests and DB tests; every push built on Vercel.
**Migrations `0046`-`0058` must be applied to the Supabase project (`supabase db push`) before
these screens work on the preview.**

### Phase 1 completion
- [x] Store teams (`0046`, `/sell/team`, `/join/[token]`): owners invite by email with a role, single-use 14-day links (hash stored), matching confirmed account only; change roles, remove, leave; ownership never moves this way
- [x] Staff roles screen (`0047`, `/admin/staff`): super admins grant/revoke; last super admin protected
- [x] Returns for purchases (`0048`, `/sell/returns`, order page): per-store window (none/7/14/30 days) copied onto each order; buyer asks, store accepts/declines (decline opens a case), refund closes the return; policy shown in the Buy box
- [x] Message safety (`0049`): off-platform payment requests and shared contact details get a note; payment requests open one staff case per conversation
- [x] Account closure and retention (`0050`, `/admin/privacy`): closure blocked while anything is open; removes personal details, hides stores, blocks sign-in. Retention policies start **off** until a super admin approves each
- [x] Store details (`0051`, `/sell/settings`): name, bio, pick-up address with re-geocoding; logo upload (`0055`)
- [x] AI listing drafts in the vendor's language (Canadian French for French-speaking vendors)
- [ ] Demo seed data, address autocomplete (needs a browser Maps key), lighter giver dashboard

### Phase 4: Vendor Business OS
- [x] Calendar and blocks (`0052`, `/sell/calendar`): block dates for offline bookings, maintenance, own use; blocks are pool reservations so they can't overlap bookings
- [x] Insights (`0053`, `/sell/insights`): 12-month totals, monthly chart with table view, per-item earnings, booked share of unit-days, visits
- [x] Cart (`0054`, `/cart`): rentals and purchases from any stores in one Stripe Checkout; one order per item through the same functions; payment reference `<pi>/<order>` per grouped order; pick-up and instant-book only
- [x] Storefront extras (`0055`): store policies on the store page, logo, embeddable item card (`/embed/l/[code]`)
- [ ] Procurement, QuickBooks sync, custom domains (need outside accounts)

### Phase 5: AI workforce
- [x] Agent registry (`0056`, `/admin/ai`): 23 agents, all off, autonomy capped at 2 (prepare), daily limits, runs logged
- [x] Concierge on `/browse`: description to filters; search stays deterministic
- [x] Pricing proposals and store summary on `/sell/insights`: owner/manager applies each; refused if out of range or the price moved
- [x] Automatic messages (`/sell/automations`): trigger to message, once per rule and order, versioned
- [ ] The other 19 agents (registered, marked "not built"); visual workflow builder with branches/delays

### Phase 6: advanced commerce
- [x] Rental quotes (`0057`, `/quotes`, `/sell/quotes`): customer asks, store quotes a total and deposit, customer pays through the normal rental path within 7 days
- [x] Ex-rental sales: flag plus "rented N times here" from completed rentals
- [ ] Bundles, subscriptions (deferred); rent-to-own and international (blocked on legal approval)

### Phases 2 and 3 (providers still off)
- [x] Shipping prep (`0058`, `/sell/shipping`): packaging profiles, per-item box and weight, readiness list; shipment and tracking-event tables; provider interface for rates, labels, tracking
- [x] Corporate insurance register (`/admin/corporate-insurance`); insurance provider interface for quote, bind, claims
- [ ] Freightcom adapter (needs account and permission); insurance adapter (needs a licensed partner); claims centre

## 2026-12-10: founder requests

- [x] Backend pages: seller, admin and account pages show a banner when the database is behind the
      code (`EXPECTED_SCHEMA_VERSION` vs `public.schema_version()`), and an error panel with retry
      instead of a blank page. **Run `npx supabase db push` to apply migrations 0046 to 0062**; pages
      such as the calendar need them.
- [x] Dashboard pages use the full width.
- [x] Give away hero photo: a neighbour handing a box to another.
- [x] Import from Facebook Marketplace (`/sell/import`): Facebook's "Download your information"
      ZIP/JSON (read in the browser, photos included) or a pasted listing become drafts.
- [x] Contact details and outside payment refused everywhere people write (0059; see PRIVACY_MODEL).
- [x] Privacy hardening (0060): direct profile/store writes removed, private store columns hidden,
      signed-out access to personal tables removed, order-address reduction (retention kind, off
      until approved), security headers.
- [x] Snap and post (`/post`, migration 0063): photos, then one short screen (way, price, title,
      category, condition), then Publish. The first listing creates a personal store from just a
      postal code and town ("First L.", no street needed). Header and phone "List" buttons, the
      home page and Give away all start here; the full form and business onboarding stay available.
      The AI writes the draft when `ANTHROPIC_API_KEY` is set and AI is switched on; otherwise the
      title, price and category guess are filled from what the person types. A "similar items
      here" price range comes from published listings in the same category.

## Rental software feature set and industry challenges (2026-12-13, migrations 0064–0071)

Built from the founder's request for a full rental-software feature set and measures for common
rental-business problems. Payments stay in-app only, support staff get a read-only view, and paid
features are built but switched off.

- [x] Pricing (0064): monthly rates, longer-rental discounts, seasonal and date-range prices, closed
      days and dates (not charged, not bookable as start/end), bulk discounts on sales (checked by the
      database), a cleaning/turnaround buffer between rentals, late-return fees (2-hour grace, taken
      through a staff case, never automatically), and each store's own cancellation cutoff (24–72 h).
- [x] Add-ons, agreements, checklists (0065): optional extras priced per rental; each store's rental
      agreement, versioned, signed at checkout by typed name, and stored append-only with its hash;
      pick-up and return checklists recorded at handover; printable invoices at `/invoice/[number]`.
- [x] Licences and permits (0066): stores upload documents to private storage; staff approve; approved
      ones show as "verified" on the store page.
- [x] Catalog (0067): SKUs and barcodes, scanning with the phone camera (`/sell/scan`), QR labels
      (`/sell/labels`), listing files (manuals, spec sheets), low-stock alerts, a shared catalog stores
      can copy from or ask staff to add to, and category filters with values on each listing.
- [x] Search (0068): price range, available dates, category filters, sorting, grid/list/map view
      (approximate points only), compare up to 4 listings.
- [x] Content and SEO (0069): pages, blog, FAQ, collections, homepage banners, seasonal theme,
      header/footer links, social accounts, Product/Organization/WebSite structured data, sitemap, robots.
- [x] Promotions (0070): store promo codes (checked by the database at checkout), reward points earned
      on completed live orders (spending is off), featured listings with view/click counting (no
      charging), "rented together" suggestions, abandoned-cart reminders, editable email wording.
- [x] Admin tools (0071): approval queue for listings and new stores with switches to check every
      listing or every new store; at most 3 new stores per person per day (adjustable); commission by
      store plan or category; store plans (billing off, enforced in the database); custom store sign-up
      questions; account suspension (blocks orders and publishing); read-only support view that needs a
      reason and is shown to the store; sales, product, refund, store, customer and inventory reports.

How this addresses common rental-business problems: double bookings (database exclusion constraints
plus buffers), damage and late returns (checklists, deposits held, late fees through staff cases),
pricing complexity (rules above, all computed by deterministic code and frozen on the order), manual
paperwork (signed agreements, invoices, documents), inventory tracking (SKU/barcode, scan, low stock),
customer trust (verified documents, reviews, in-app-only messages and payments), discoverability (SEO,
collections, featured listings), and oversight (approvals, suspensions, reports, audited support view).

## "Looking for" requests (2026-12-13, migration 0072)

- [x] Anyone signed in can ask for an item at `/requests/new`: what it is, rent/buy/free (any mix),
      optional details, category, budget and dates, town and postal code. Only the first name and
      last initial, the town and the first three postal characters are shown. NB only; 5 open
      requests per person; they stay open 30 days and can be reopened.
- [x] `/requests` lists open requests with search and filters; the home page shows the newest
      ("Wanted nearby"); the header, footer, account page and empty search results link to it.
- [x] People who have the item answer with a listing: "List it now" opens snap-and-post filled in
      from the request and sends the new listing to the asker when it goes live; store owners and
      managers can also send one of their live listings with a short note. The asker gets an email.
- [x] The asker sees the answers as listing cards, can decline one, mark the request found or close
      it. Deals then happen through the normal listing checkout, so payments and messages stay in-app.
- [x] Store dashboards show open requests in the categories they list in.
- [x] Contact details are refused in requests and notes (database and app). Staff can take a
      request down from Admin → Approvals (logged).

## Polish pass (2026-12-13)

- [x] Database: migrations 0046–0072 applied to the Supabase project (via the connector) and checked
      function-for-function against the tested local copy; the migration history now uses the
      file numbers, so `scripts/db-push.sh` sees everything as applied.
- [x] Listing photos are never cropped: shown whole in their frame, with a soft blurred fill
      (`src/components/fit-image.tsx`) on cards, the listing gallery, browse list, compare, and the
      seller's own previews.
- [x] Home hero slider keeps running under the pointer; back, pause/play and forward buttons.
      Reduced-motion devices start paused (play still works).
- [x] "Open a store" button removed from the header (and the home empty state now points to
      "Post an item"). The footer link and account menu entry remain for businesses.
- [x] Dropdowns: one drawn chevron set in from the border for every select, and the same chevron on
      every expandable section, turning when open.
- [x] One page width everywhere: header, footer, home sections and all inner pages are full width
      with the dashboards' side padding (`.page-x`, `.site-main > main`). Sign-in/up keep a small card.
- [x] Multi-step forms with a step list beside the form on wide screens and auto-save
      (`src/components/form-draft.tsx`): drafts are kept in the browser only, offered back with
      "Start over", cleared when sent; passwords, files and hidden fields are never kept. Stepped:
      store set-up, listing editor, insurance certificate, ask for an item, promo codes, store
      pricing rules, store details, staff page/blog editor, corporate insurance register.
      Auto-save without steps: store rental terms, site settings.
- [x] Fixed: the cart's promo code box was inside each item's Remove form, so codes never reached
      checkout. The cart now has a checkout panel beside the items.

## Home page sections (2026-12-13)

- [x] Hero runs edge to edge again (the home page opts out of the page padding with `data-bleed`).
- [x] Under the hero, one band each for Rent, Buy, Give away and Wanted (`src/app/home-modes.tsx`):
      a story panel on the left in the section's colour (sliding photos, each with a short caption
      on a solid white tag; title and line on solid colour; three numbered "how it works" steps;
      "Show all" and an action button), beside a 3-across carousel of what's available (2 on tablets, 1 and a
      peek on phones), each with "Show all" to /browse?mode=… or /requests. Empty
      sections invite people to post. Wanted has its own colour (violet, `--color-want`).
- [x] The mixed "New near you" shelf and the separate "Wanted nearby" strip were replaced by these.

## AI Growth Team, guides and demo cards (2026-12-13, migration 0073)

- **AI Growth Team** (`/agents`, admins and super admins only; "AI Agents" in the account menu, "AI growth team" in the staff menu).
  Eight agents: Growth Director (daily plan), Social Media Manager, SEO and Content Writer, Outreach and Partnerships,
  Demand Matcher, Seller Success Coach, Community and Referrals, Market Insights Analyst (`src/modules/growth`).
  - Command center: 7-day numbers, today's plan, launch playbook (8 milestones), team cards, waiting drafts, recent runs.
  - Each agent's page: mission, what it reads and prepares, its rules, settings (on/off, daily run, level, run limit), drafts and history.
  - Approval queue with agent/type filters; outreach list with pipeline, add one, paste a list, CASL consent basis, permanent "do not contact".
  - Every output is a draft in `growth_drafts`. Approving does one owner-controlled thing: pages and articles go to Site content
    **unpublished**; store tips appear on that store's `/sell` dashboard (max 5 open, contact details blocked, internal links only);
    emails open in the owner's own mail app and are only recorded as sent; social posts are copied and recorded as posted.
    Agents never send email/SMS, post, publish, spend money, or touch orders, payouts, identity or claims.
  - With `ANTHROPIC_MODE` + `ANTHROPIC_API_KEY` set the AI writes (structured output, checked: kinds per agent, tips only for real
    stores, emails only for prospects with a consent basis). Without a key, built-in writers produce drafts from the same real data
    and are labelled "Built-in writer". All agents start **off**; "Switch on the whole team" turns them on at level 1 with a daily run.
  - Daily: `runReminders` runs scheduled agents (skips an agent with 20+ waiting drafts or over its daily run limit).
  - DB: `growth_drafts`, `outreach_prospects`, `store_tips`, `ai_agents.auto_daily`, RPCs `decide_growth_draft`, `save_outreach_prospect`,
    `set_prospect_status`, `add_store_tip`, `set_store_tip_status`, `set_agent_schedule`, `growth_metrics`; test 65.
- **How it works** (`/how-it-works`) and **FAQ** (`/faq`) rebuilt from `src/modules/content/guides.ts`: six use cases with numbered
  steps, "good to know" and calls to action, a money summary, EN/FR; 31 grouped answers with search and topic tabs plus FAQs from
  Site content. Linked from the header and footer. The home page's category grid and How-it-works section were removed.
- **Home bands**: two rows of three cards per section. Real items come first; "Example" cards (35 uncropped demo photos in
  `public/images/demo`, credits in CREDITS.md) fill each band to 12 and link to the real browse page, never to a fake listing.
- **Share panel** redesigned: link field with Copy link, the phone's share sheet, one tile per app, and a picture + caption step for
  Instagram and TikTok; sizes to its container.

## Founder requests, 2026-12-13 evening (migration 0074)

- **Home bands**: titles above the 2×3 carousels removed (arrows moved under the cards); every product and request title is one line
  (full title on hover); on desktop each band fills the screen under the sticky header (`.band`, `--band-h`, `--site-header-h` in
  globals.css; tested at 1440×900 and 1280×720). Real "wanted" requests now use a card shaped like the listings (category photo).
- **FAQ**: two columns (topics and search on the left, answers on the right), even padding, no stray whitespace.
- **Site editor** (`/admin/site-editor`): upload a PNG/JPEG/WebP logo (≤1 MB, SVG refused), site name and tagline in EN/FR, "show
  name next to logo"; header, phone header and footer use it (`components/site-logo.tsx`, `site_settings.brand`, `site-assets` bucket).
- **Clear data for launch** (`/admin/launch`, super admin only): preview of what goes and what stays, a tick box and typing
  CLEAR ALL DATA. `reset_marketplace_data` truncates everything except an explicit keep-list (settings, content, categories,
  catalog, plans, templates, staff, AI agent setup, outreach list, platform ledger accounts); refused once any real payment or real
  paid order exists; deletes non-staff accounts; recorded in the audit log; then uploaded files are removed from the user buckets.
- **Security**: database rate limits on inserts per person (messages, requests, offers, reviews, quotes, listings, stores, catalog
  requests, cart items) that the API can't bypass; per-network limits on sign-up (5/h) and sign-in (20 per 15 min, 8 per email);
  hidden bot trap and too-fast check on sign-in and sign-up; optional Cloudflare Turnstile (off until `TURNSTILE_SECRET_KEY` and
  `NEXT_PUBLIC_TURNSTILE_SITE_KEY` are set; CSP opens for it only then); share-tracking API capped per network; extra headers;
  robots exclude /agents. Counters older than 2 days are pruned hourly. Raw IPs are never stored (salted hash).
- **AI team works together**: the Growth Director sets one priority (supply, demand, trust, activation, reach) and a job for each
  agent (`teamAssignments`); runs go in team order (Director first); every agent gets its job and teammates' recent approved work
  (e.g. the Social Media Manager promotes landing pages once they're published). Shown on the Command center and agent pages.
- **Canadian French everywhere**: the staff area and AI agents area are now bilingual (`lib/staff-lang.ts`; language switch or
  account language), plus Canadian wording fixes ("fin de semaine", "party", "usagé"), a bilingual 404, and `?lang=fr` links now set
  the language for the whole page (proxy), including the home page.

## Home sections fit one screen (2026-12-13)

- Every home section — the hero with its reassurance strip, and the Rent, Buy, Give away and Wanted
  bands — is exactly the visible space between the sticky menu and (on phones/tablets) the bottom tab bar.
- `components/header-height.tsx` measures the real menu and tab-bar heights (ResizeObserver) and sets
  `--site-header-h` / `--tab-bar-h`; `--screen-h` in `globals.css` uses them, and the CSS defaults cover first paint.
- Phones and tablets show one row of example cards (two side by side per swipe), a compact story panel
  whose photo flexes to fill the rest; desktop keeps the 2-row × 3-column layout.
- Checked with no overflow at 1920×1080, 1440×900, 1280×720, 1024×768, 768×1024, 390×844, 360×740 and 360×640.

## Security advisor errors (2026-12-13, migrations 0075–0076)

- 0075 (applied): pinned `app.reset_keep_tables()` search path.
- 0076: `public_listings` / `public_storefronts` are now SECURITY INVOKER views over curated
  projections in the private `public_read` schema (not exposed by the Data API); both are select-only.
  Applied to Supabase 2026-12-13. The `spatial_ref_sys` revoke is a no-op on hosted Supabase: those
  grants were made by `supabase_admin`, so `postgres` cannot remove them (and cannot enable RLS on it);
  needs Supabase support. PostGIS can't be relocated without dropping the geography columns. Test 67 covers the views.

## Logo upload accepts SVG (2026-12-13)

- Admin → **Logo and branding** (`/admin/site-editor`, now second in the staff menu and linked from the
  overview header) accepts SVG as well as PNG/JPEG/WebP, up to 1 MB.
- `src/modules/admin/logo.ts`: SVGs are refused if they contain scripts, event handlers, entity
  declarations, foreignObject, or links/url() to anything outside the file; otherwise converted to a
  trimmed, transparent 240 px-tall PNG with sharp (now a direct dependency). No SVG is stored or served,
  so the `site-assets` bucket stays PNG/JPEG/WebP only. Tests in `logo.test.ts`.

## Header logo, smooth sections, animated banner (2026-12-13)

- Header shows the logo only (no name beside it): 64 px tall on computers, 48 px on phones, where the
  full logo replaces the square mark. The site editor's "show name" option is gone; the name is still
  used for alt text, SEO and emails.
- Raster logo uploads: a solid background colour (same in all four corners) is made transparent with
  soft edges, then margins are trimmed (`cleanRaster` in `modules/admin/logo.ts`). The logo uploaded
  on 2026-12-13 has a grey background and should be uploaded again (ideally the SVG).
- Home bands: soft colour wash per band blending into its neighbours (no hard borders); proximity
  scroll-snap settles each section under the menu; content rises in with a CSS scroll-driven
  animation (off for reduced motion).
- Removed the "Protection, in plain words" and "Have things to rent out or sell?" home sections.
- Footer "More possibilities" banner: the three waves drift and bob continuously (CSS, off for
  reduced motion).

## Home SEO, one-section scrolling, clearer calls to action (2026-12-13)

- SEO: one stable keyword h1 in the hero ("Rent, buy & give away locally in New Brunswick" / FR);
  slide titles are h2 subheads. Home metadata: absolute title "Pluvo | Rent, Buy & Give Away Locally
  in New Brunswick", 150-char description with NB cities, canonical + en-CA/fr-CA alternates, OG.
- One scroll = one section: CSS `scroll-snap-type: y mandatory` with `scroll-snap-stop: always`
  (touch, keyboard) plus `components/home/section-scroller.tsx` for wheels/trackpads (one gesture per
  section, inertia swallowed, sideways swipes and inner scrollers untouched).
- Bands: removed the "See all … / Got something …" line under the cards. Main button now names its
  destination with the count (e.g. "Browse rentals 12"); the secondary action is a quiet "+ …" link.
  Phones hide the tag, steps, secondary link and carousel arrows so everything fits one screen.

## Home cards centred; Facebook screenshot import (2026-12-14)

- Home bands: the 2×3 cards now fill the band beside the story panel, vertically centred (same top
  and bottom); carousel arrows float at the sides (hidden on phones, which swipe).
- `/sell/import`: option 1 is now "Screenshot your Facebook listings" (marked Easiest): add one or
  many screenshots; each becomes a draft with title, price, condition, description and the item's
  photo cut from the screenshot, read on the device (≈2 s per screenshot after a one-time ~4 MB
  load). Pasting a Facebook link explains to use a screenshot instead. Paste text and the download
  file remain as options 2 and 3. `/post` links to it ("Already listed on Facebook Marketplace?").
- Tests: `screenshot-import.test.ts` (OCR output fixtures from phone and desktop mock screenshots,
  photo detection on synthetic pages). Verified end to end in Chromium with the real CSP.

## Listing management; one-click Facebook import (2026-12-14, migration 0077)

- Your listings: "In use" / "Archived" tabs; Edit button on every live listing (jumps to the form);
  archived rows have Restore (as draft) and Delete; detail page adds Edit listing, Restore and Delete.
  Delete is offered only when the database confirms no rental, sale or giveaway ever happened
  (`deletable_listings`, `delete_listing`; test 65a). Needs migration 0077 on Supabase (schema 77).
- Facebook: "Bring every Facebook listing over in one click" on /sell/import (computers): drag the
  bookmark once, open Your listings on Facebook, click it; drafts arrive with descriptions, prices,
  condition and photos (photos copied on import via `importFacebookPhotoAction`). Phones keep the
  screenshot reader. Promoted on the home strip, footer, /post, the seller dashboard, How it works,
  FAQ and the growth team's outreach and social drafts. Verified end to end against a mock
  Facebook (Playwright route interception); needs a real-account check.

## Facebook bookmark v2 (2026-12-14); migration 0077 applied

- 0077 applied to Supabase (schema 77): Delete / Restore / Archived tab live.
- Real "Your listings" pages didn't expose item links. v2 finds listing numbers in more link shapes
  and in Facebook's embedded data (GroupCommerceProductItem ids, listing_id keys), scrolls the inner
  list panel, and if no numbers are found, imports the cards on screen (title, price, photo; marked
  "Description not included"). When nothing is found it offers "Copy details for Pluvo": counts and
  link shapes only (no names or numbers), to tune the collector. Sellers must re-add the bookmark (v2).

## Facebook bookmark v3 (2026-12-14)

- Real "Your listings" gave card-only imports (one photo, no description). v3 opens a small helper
  window at the click and loads each listing there like a person would, so Facebook sends the full
  page; it reads the embedded data and the rendered page (all photos ≥200 px, description, price,
  condition, place), then closes the window. Listing numbers hidden in card markup are tried and
  only used when the opened listing's title matches the card. If no listing can be opened it asks:
  "Import the cards anyway" or "Copy details for Pluvo" (now with card structure and how the last
  read went; still counts and field names only). Verified on mocks where background requests get a
  bare shell and only the opened page has the details. Sellers re-add the bookmark (v3).

## Header search, Want mode, home-only snapping, bulk publish (2026-12-14)

- Section snapping and the wheel handler run only while the home page shows: SectionScroller sets
  `html.home-snap` (Next keeps visited pages hidden in the DOM, so `:has(main .band)` leaked onto
  inner pages and made them jump).
- Header: Rent · Buy · Give away · **Want** (/requests, coral); the second row's links are replaced by
  a type-ahead search (`components/smart-search.tsx`, `/api/suggest`, `modules/search`): live
  listings with price and town, categories, wanted requests and site pages; grey inline completion
  (Tab or → accepts), arrow keys and Enter, "Search for …" fallback. How it works and FAQ moved to
  the top row. `--tab-bar-h` now re-measures when the tab bar is swapped in after streaming.
- Import: after importing, "Publish all N" and a Publish button per row; Your listings has
  "Publish all drafts". Every listing still passes its checks (photos, price, category review).
