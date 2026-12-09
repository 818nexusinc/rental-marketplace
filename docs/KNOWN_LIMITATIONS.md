# Known limitations

- No live integrations yet: every provider is disabled until its activation dependency is met.
- Insurance is never offered or implied; protection status shows "not insured" until Phase 3.
- Damage waivers are blocked by a database check until legal review.
- Agreement templates are drafts and cannot be marked legal-approved without a lawyer's sign-off.
- French translations are not written yet; Quebec launch waits for them.
- `app.reserve_pool` checks peak usage at reservation start points; it serializes on the pool row, which is fine for pilot volumes but should be load-tested before scale.
- The local database tests stub Supabase's `auth` schema; RLS is also to be verified on a real Supabase project.
- Listing pages stream under Partial Prerendering, so a missing or unpublished listing shows the not-found page (with noindex) but returns HTTP 200 rather than 404.
- Instagram and TikTok have no web share intent: vendors copy the caption and link, and can download the share image to post.
- Share attribution is skipped (logged) until `SUPABASE_SERVICE_ROLE_KEY` and `SHARE_VISITOR_SALT` are set.

- Photos uploaded to a listing form that is then abandoned stay in storage (harmless, not shown anywhere); a cleanup job can remove files no listing references.
- The vendor screens (`/sell`) are English only for now; public listing and storefront pages are bilingual.
- A listing's stock sits at the store's first pickup location; multiple locations per store come later.
- Payout setup runs in Stripe test mode only; a store linked to a test account gets a new account when live mode is switched on.
- Sales tax: the platform charges GST/HST on every order (founder's choice for testing). Whether the platform or each vendor must collect, small-supplier rules and the right tax code for rentals need an accountant's review before live payments.
- The item's deposit stands in for its replacement value in the ID threshold; listings don't record a replacement value yet. Address is only verified through the ID check.
- Stripe Identity for Canada-based businesses is in public beta; live mode needs Stripe's approval.
- Deposit card holds expire after about 7 days; longer rentals need re-authorization (not built). Capturing a deposit for damage needs the staff console (not built); for now problems open a case in `exception_items`.
- One item per checkout; request-to-book items can't be booked online yet.
- Refunds after the vendor has been paid need a transfer reversal, which isn't built; staff see a message instead.
- Staff roles are granted with SQL (`staff_roles` table); there's no screen for it yet.
