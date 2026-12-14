# Decisions

| Date | Decision | Why |
| --- | --- | --- |
| 2026-12-08 | Start with the MVP slice and Phase 0 in a new private repo `818nexusinc/rental-marketplace` | Founder chose it on the plan's decision card |
| 2026-12-08 | Supabase (Postgres + PostGIS, Auth, Storage, RLS) instead of Neon + Better Auth | Matches the founder's existing nexus-marketplace stack |
| 2026-12-08 | Next.js 16.5.1 | 16.4.x had published security advisories (npm audit) |
| 2026-12-08 | Double-booking prevention in Postgres (exclusion constraint + locked pool function) | Concurrency safety cannot depend on app code |
| 2026-12-08 | Individual vendors get an `individual` organization with no legal name | Never label an individual as a registered business (spec §14) |
| 2026-12-08 | Default verification thresholds: rentals over $500 and purchases over $2,000 need ID | Placeholder defaults, configurable; founder to confirm |
| 2026-12-08 | Pilot market: New Brunswick province-wide; NB is the only open region | Founder decision |
| 2026-12-08 | English and French at launch | NB is officially bilingual; about a third of residents are francophone |
| 2026-12-08 | 20 founder-ranked pilot categories, rent and sell; Baby & Kids listings reviewed before publishing | Founder list; child product safety and recall rules |
| 2026-12-08 | Vendor social sharing is an MVP feature: public listing and storefront links, share buttons, previews, per-platform attribution | Founder priority |
| 2026-12-08 | Auto-posting to vendors' social accounts deferred | Needs Meta/TikTok/X app review and OAuth per platform |
| 2026-12-08 | Storefronts go live (status `active`) when onboarding completes; checkout waits for `payouts_enabled`, which only the Stripe webhook sets | Lets vendors start sharing immediately without letting unpaid-out stores take money |
| 2026-12-08 | Sign-up records acceptance of draft terms (`draft-2026-12`) | Pilot needs consent now; final terms await legal review and will be re-accepted |
| 2026-12-09 | Stripe Connect via Accounts v2 with only the recipient configuration; separate charges and transfers | Rentals need the platform to hold funds until the item comes back, then transfer to the vendor; vendors are not merchant of record |
| 2026-12-09 | Payout status comes from `stripe_transfers` capability, re-read from Stripe on every webhook and on return from onboarding | Thin events carry no data; re-reading makes replays and out-of-order deliveries harmless |
| 2026-12-09 | Commission 10% of the rental subtotal, taken from the vendor payout; no customer fee | Founder decision (decision card) |
| 2026-12-09 | Checkout via Stripe Checkout Sessions; order rows and the date hold are created before payment, and only Stripe's record (webhook or session lookup) confirms them | Hosted page handles cards, 3DS and French; holds prevent double booking while the customer pays |
| 2026-12-09 | Vendor payout accounts: platform is losses and fees collector; platform profile declares platform loss liability | Stripe allows only "application" collectors for recipient-only accounts (req_v2HqbNq64LGNguQn5); founder decision 2026-12-09: "818 Nexus covers them" |
| 2026-12-09 | Purchases are pick-up only for the MVP; the vendor is paid when they mark the item picked up | Matches the rental flow (platform holds funds until handover); shipping waits for the Freightcom agreement |
| 2026-12-09 | A sale reserves its units from checkout onwards (`[now, infinity)`), and stock on hand drops at pick-up | One reservation model for rentals and sales means a unit can never be both sold and rented |
| 2026-12-09 | Giveaways are $0 sale offers, claimed without payment; claimers need a confirmed account (level 1); max 3 open claims per person | Founder request (decluttering). Reuses sale stock, pick-up and order pages; the claim limit stops hoarding |
| 2026-12-09 | Booking requests: vendor answers within 24 h, renter pays within 24 h of approval; dates held throughout; nothing charged before approval | Keeps "on request" listings bookable without card holds that could lapse before pick-up |
| 2026-12-09 | Cancellation policy: full refund until 48 h before pick-up, then 50%, none after pick-up; vendor cancellations always refund in full | Founder decision (decision card) |
| 2026-12-09 | Vendor insurance certificates are checked by staff by hand; an approved one gives the store a public "Insurance certificate verified" badge until the policy end date | A badge says the business holds a policy, never that an order is insured (working agreement); no insurance provider API is needed |
| 2026-12-09 | Transactional email through Resend (free plan for testing), logged in the database before sending | Simple HTTP API, free tier fits testing; the log makes sends idempotent and visible to staff while email is off |
| 2026-12-09 | Google Geocoding (server-side only) for store addresses and search points; public search returns distances rounded up to whole km | Free tier covers testing; rounding means a home pick-up address can't be pinpointed from search results |
| 2026-12-09 | AI listing drafts use Claude Opus 5.5 with structured output; the vendor reviews every field and prices are suggestions | Working agreement: AI drafts, people and deterministic rules decide. About 5 cents a draft; 20 per person per day |
| 2026-12-09 | Time-based clean-ups and reminders run on Vercel Schedules (hourly / daily), with the pages still cleaning up on their own; giveaway claims lapse after 14 days | No extra service or cost; each step is idempotent and logged. 14 days is a default the founder can change |
| 2026-12-09 | Deposits on rentals longer than a card hold are renewed automatically (new hold, then release the old); late returns get a reminder after 1 day and a staff case after 3 | Keeps the deposit covering the whole rental without charging anyone; no late fee until the founder sets a policy |
| 2026-12-09 | Vendor local delivery: the vendor sets and keeps the fee (no commission on it), area by towns until addresses are geocoded, then by radius; a cancelled delivery is always refunded | Works without a Google key; vendors do the driving so the fee is theirs; customers never pay for a delivery that didn't happen |
| 2026-12-09 | Reviews: only customers with a completed order can review that store, once per order, within 60 days; stores reply once and can report; staff hide, never edit | Every review comes from a real transaction; stores can't remove bad reviews themselves; 60 days is a default the founder can change |
| 2026-12-09 | Customers and stores talk through per-order messages on the platform; messages can't be edited or deleted, staff read them only for cases, either side can report | Pick-up and delivery need coordination; keeping it on the platform keeps phone numbers private and gives staff evidence when there's a dispute |
| 2026-12-09 | Track records come only from order records: stores show completed orders publicly; a customer's history (checks, completed orders, late or problem returns) is shown only to stores they ordered from | Spec §16 Trust Passport from authoritative records; customers' history stays private to the businesses that serve them |
| 2026-12-09 | The renter "address" step is met by a home address the renter gives (private, recorded as declared); ID checks stay for deposits over $500 and stricter categories | Applies the founder's rule (ID only above $500) without a paid address-check service; stores see that the address is declared, not verified by a document |
| 2026-12-09 | People download their own data and ask to close their account themselves; staff carry out closures by hand for now | Access and deletion requests are expected under Canadian privacy law; closure touches money and tax records, so a person checks first. Retention periods await a privacy review |
| 2026-12-09 | Risk rules only route a checkout to a person (manual review); they never suspend or refuse anyone on their own. Thresholds: 2 problem returns, 3 late returns, 5 orders a day, new account over $500 | Spec §17 (explainable rules, human review for adverse decisions). Thresholds are defaults the founder can change |

## 2026-12-09: Refunds after the store is paid reverse its share (Claude default)

Staff can refund after payout. The store gives back its share of the refund (amount minus HST and commission, same split as before payout) through a Stripe transfer reversal; the platform keeps absorbing its commission share. If the reversal fails (for example the store's Stripe balance can't cover it), the refund still goes to the customer and a critical case asks staff to recover the money: 818 Nexus carries that loss risk (decided earlier for payout accounts). Founder can change who bears the commission part.

## 2026-12-09: Language switch in the header (Claude default)

One switch for everyone. Signed-out choice lives in a cookie; signed-in choice also goes on the profile so emails follow it. A `?lang=` link still wins so shared links open in the sharer's language. French wording is Claude's and should be reviewed by a native speaker before launch.


## 2026-12-09: Store pages follow the account's language (Claude default)

The vendor area (`/sell`) uses the signed-in person's saved language, the same one the header switch sets. Store teams that mix languages each see their own. French wording is Claude's and should be reviewed by a native speaker before launch.

## 2026-12-09: Renters keep their own condition photos (Claude default)

Both sides can photograph the item at pick-up and at return, and staff see both sets when a deposit is disputed. Each side has its own 12-photo limit so one side can't use up the other's. Photos are evidence: they can't be edited or deleted, by either side or by staff.

## 2026-12-09: Giving without a store uses a personal giving page (Claude default)

Givers fill in only a name and a pick-up address; the app creates an individual "store" for them behind the scenes so giveaways reuse the existing claim, pick-up and review flow. They can rent or sell later from the same page. Founder can rename it or simplify the dashboard for givers.

## 2026-12-09: Stores rate customers; others see only the average (Claude default)

Two-sided trust: after a completed order the store gives the customer 1 to 5 stars. Other stores see only the average and how many ratings, never the notes. The customer can see ratings about them (privacy access). Ratings are informational and never block or flag anyone automatically. Window (60 days) matches customer reviews of stores.

## 2026-12-09: Customers see what stores see about them (Claude default)

The customer summary is shown to the customer too, word for word, with stores' notes. People should know what is said about them before it affects a booking (spec trust principles; privacy access).

## 2026-12-09: Public store reliability with minimums (Claude default)

Stores show how fast they answer booking requests and how often they cancel confirmed orders, from order records only. Nothing shows until 3 answered requests or 5 confirmed orders, so one bad day doesn't define a new store. Thresholds and the 12-month window can change.

## 2026-12-09: Stores see refunds and payout take-backs per order (Claude default)

When staff or a cancellation refunds a customer after the store was paid, the store sees on the order itself how much the customer got back and how much was taken from its payout. Money taken from a vendor should never be a surprise found only in Stripe.

## 2026-12-09: Payout statement by month, owners and finance only (Claude default)

Stores get a monthly statement of payouts and take-backs with a CSV download, using our own records (settlements and transfer reversals), in Atlantic time. Only the owner and finance members see it, matching who may read settlements. Bank deposit dates stay in Stripe's dashboard.

## 2026-12-09: Customers can dispute a store's rating; staff remove only rule-breaking ones (Claude default)

Same rules as store reviews: remove only for abuse, private details, or not being about the order; a low rating alone stays. Removed ratings are kept on record (append-only) but no longer count in the average other stores see. The customer's dispute reason goes to staff only.

## 2026-12-09: Store owners can refund their own customers (Claude default)

Only the store's owner, only on orders where that store is the only seller, up to what is left to refund. Commission comes back in proportion, as with staff refunds, so the store isn't charged the platform's cut on money it returned. Staff keep full refund powers for disputes.

## 2026-12-09: "Buoy and Tide" visual redesign

The founder approved a full redesign direction (preview canvas linked in `DESIGN.md`). Colours,
type, shape and motion are tokens in `src/app/globals.css`; Tailwind's zinc and emerald scales are
re-pointed at the brand so pages not yet rebuilt still match. Rolled out one area per PR; business
rules (HST, commission, refunds, ID rules, payouts) are unchanged by the redesign.

## 2026-12-09: "Marketplace" design replaces "Buoy and Tide"

The founder found Buoy and Tide too childish and approved a calmer, conventional multi-vendor
marketplace look (prototype https://claude.ai/artifact/HCy9aGFfLZRb1WB2vBQtJi): search-first header,
Rent / Buy / Give away always visible, real photos, a phone tab bar. See DESIGN.md. Marketing photos
come from Unsplash under its free licence. No business rules changed.


## 2026-12-10: Build-out defaults (Claude default)

Choices made while completing the buildable parts of every phase; each can be changed.

- **Cart pays several orders at once, without changing the money engine.** Each cart item stays its own order (same tested order, refund, payout and ledger functions); one Stripe Checkout pays them all. Each grouped order's payment reference is `<payment intent>/<order number>` so ledger postings and store balances stay per order.
- **Returns are the store's choice.** None, 7, 14 or 30 days, copied onto each order when placed, so later changes never apply to past orders. Declines need a note and open a low-severity case.
- **AI never acts alone.** Agents are off until staff switch them on, capped at "prepare". Price proposals stay within half and double today's price, are applied only by the store's owner or a manager, and are refused if the price changed meanwhile.
- **Retention is opt-in per data kind.** Proposed periods stay off until a super admin approves each one (recorded), because periods need a privacy review.
- **Team invitations can't hand over ownership**, and only the matching confirmed email can accept.
- **Quotes are for rentals only.** Sales keep list prices, so the database's price check on sales stays intact.
- **Blocks are reservations.** Offline bookings, maintenance and own-use blocks go through `app.reserve_pool`, so the same constraint that prevents double-booking applies.
- **Facebook import uses the person's own download, not their account.** Facebook has no API for a person's Marketplace listings; signing in or scraping for them would break Facebook's terms and need their password. People bring the "Download your information" file or paste a listing; everything lands as a draft.
- **Contact blocking is enforced in the database** (triggers on every table people write to each other or the public), with the app mirroring the rules for clear messages. Conversations use a strict rule (also blocks "text me", messaging apps, spelled-out numbers); public text uses a looser one so product names like "WhatsApp-compatible" still work.
- **Organizations use column grants** (0060). New columns aren't readable from the browser until granted; test 55 fails if a column is in neither the public nor the private list.
- **Order-address reduction is a retention kind**, off until a super admin approves it, proposed at 120 days so card disputes still have the address.
- **CSP without nonces**: nonces would turn off partial prerendering; inline scripts stay allowed, everything else is limited to this site.
- **Listing first, setup later.** A personal store is created from a postal code and town on the first listing; the public name is "First L."; the street address and payouts are asked for when they matter (payouts before taking money; the street only for map precision). Quick listings default to 1 item, rentals ask before booking, no deposit; the full form has the rest.

### 2026-12-13 rental software feature set

- **Payments stay in-app only.** No cash on delivery, installments or outside gateways; one Stripe flow keeps deposits, refunds and contact blocking intact.
- **Paid features are built switched off.** Store plans set commission and listing limits but `store_plans_billing` can only be "off" (the database refuses anything else); featured listings count views and clicks but nothing is charged. Turning billing on needs the founder and a connected payment account.
- **Commission order:** store plan rate, else category rate (`categories.commission_bps`, default 10%), applied when the order is placed and frozen on it.
- **Support staff see, never act.** The store view needs a written reason, is logged append-only, lasts 2 hours per reason, and every visit shows in the store's settings.
- **Late fees and damage go through staff cases**, never automatic captures, matching how deposits already work.
- **Reward points are earned but can't be spent yet**, because spending them changes order totals and needs a ledger account the founder should agree to.
- **Map view shows approximate points** (2 decimal places, about 1 km), never a store's street address.
- **Requests are answered with listings, not messages.** A reply is always a real listing (new or existing), so price, availability, payment and protection go through the same checked path, and no private chat or contact swap is needed. Requests go live without review; staff can take them down.
- **Facebook import adds screenshots, read on the device.** Still no access to Facebook accounts or
  links (their terms). The easiest path for sellers, especially on phones, is a screenshot of their
  own listing: tesseract.js (English + French data, self-hosted under `/ocr`, copied from npm by
  `scripts/copy-ocr-assets.mjs`) reads it in the browser; pure functions in
  `modules/listings/screenshot-import.ts` pick the title (largest text), price, condition, place and
  description, drop Facebook's UI text and contact details, and find the photo as the largest
  text-free area with plain borders trimmed. Screenshots are never uploaded; only drafts the person
  imports. Chosen over an AI vision model because it costs nothing per use and needs no API key;
  an AI clean-up could be layered on later when the assistant is switched on. CSP gains
  `'wasm-unsafe-eval'` (WebAssembly only, not eval) and `worker-src 'self' blob:`.
- **One-click Facebook import runs in the seller's own browser (founder request, 2026-12-14).**
  Supersedes "no automated reading" for the seller's *own* listings: the "Pluvo: import from
  Facebook" bookmark (`modules/listings/facebook-collector.ts`) runs on facebook.com in the
  seller's signed-in tab, reads only their own listings (viewer-is-seller / c_user / owner buttons),
  at about one per second, up to 60 per click, and moves the tab to `/import/facebook#…` (fragment:
  never sent to a server). Pluvo never crawls Facebook from its servers, never asks for Facebook
  credentials, and copies photos server-side only from `https://*.fbcdn.net` (no redirects, 12 MB,
  sniffed, re-encoded). Risk accepted by the founder: Facebook's terms on automated collection are
  restrictive and its page data can change without notice; the collector falls back to share
  previews and link data, and screenshots / the download file remain as alternatives. Field names
  (marketplace_listing_title, redacted_description, listing_price, listing_photos…) are verified
  only against a mock; confirm on a real account and adjust if Facebook differs.
- **Deleting a listing retires it instead of removing the row** (0077): stock_movements is
  append-only and references the listing. `delete_listing` refuses anything with history (orders,
  reservations, inspections, non-opening stock movements, reviews), then hides it (deleted_at),
  clears text and photos, switches offers off and freezes the row. Archived listings restore as drafts.
