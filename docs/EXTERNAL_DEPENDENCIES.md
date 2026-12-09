# External dependencies

| Provider | Purpose | Needed for | Activation dependency | Notes |
| --- | --- | --- | --- | --- |
| Supabase | Database, auth, storage | Phase 0+ | Project created (Canada region if available) | PostGIS and btree_gist extensions required |
| Vercel | Hosting | Phase 0+ | Project linked to this repo | Preview deploys only until launch |
| Stripe Connect | Payments, payouts, deposit holds | MVP | Canadian platform account approved for marketplace | Card authorizations usually expire after ~7 days; longer rental deposits need re-authorization or charge-and-refund |
| Stripe Identity | ID + selfie checks | MVP | Access for a Canada-based business | Public beta for CA businesses as of Dec 2026 (docs.stripe.com/identity/use-cases); cannot verify under-16s. Fallback: Persona, Veriff |
| Stripe Tax | GST/HST/PST/QST | MVP | Tax registrations; accountant review | |
| Google Maps Platform | Autocomplete, geocoding, validation, routes | MVP | Billing account, restricted keys | Debounce autocomplete, use session tokens |
| Twilio Verify | Phone verification | MVP | Twilio account (paid per check), connected in Supabase Auth > Sign In / Providers > Phone; then `PHONE_VERIFICATION_MODE=production` | Founder approval needed: chargeable. Test with Supabase test numbers and `sandbox` first |
| Resend | Email | MVP | Verified domain | CASL consent for marketing |
| Anthropic (via AI Gateway) | Listing assistant, later agents | MVP | API key, budget cap | No identity documents sent to models |
| Freightcom | Rates, booking, labels, tracking | Phase 2 | Account, API key, written permission for account model | Docs show rate, shipment, finance, service, manifest endpoints; polling for long requests; no webhooks documented |
| Insurance partner | Transaction coverage, claims | Phase 3 | Signed licensed partner; licensing confirmed per province | Nothing hard-coded until signed |
| QuickBooks Online | Accounting sync | Phase 4 | Intuit app review | |
