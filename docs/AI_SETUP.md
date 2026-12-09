# AI listing assistant setup (Claude)

"Draft it for me" on **Add an item** sends the store's uploaded photos (up to 3) and the vendor's
notes to Claude (`claude-opus-5-5`) and fills in title, description, category, condition, brand,
model and suggested prices. Nothing is saved until the vendor reviews and submits the form.
AI never decides prices, eligibility or availability (working agreement).

Off until `ANTHROPIC_MODE` is `sandbox` or `production` **and** `ANTHROPIC_API_KEY` is set.

## Cost

Pay-as-you-go: $4 per million input tokens and $20 per million output tokens. A draft with three
photos is roughly 6,000 input and 1,000-2,000 output tokens: about **5 cents** each. Each person
can make 20 drafts a day; every draft is logged in `ai_listing_drafts` with its token counts.

## Steps

1. Sign in at console.anthropic.com (an Anthropic Console account; separate from claude.ai).
2. Billing: buy credits (prepaid; the smallest top-up is enough for testing) and turn auto-reload off.
3. Settings > Limits: set a monthly spend limit (e.g. $10).
4. API keys > Create key, name `rental-marketplace`.
5. In Vercel (Production and Preview): `ANTHROPIC_API_KEY` = the key (Secret), `ANTHROPIC_MODE` = `sandbox`. Redeploy.
6. Run `supabase-update-0026.sql`. Open Sell > Add an item: the "Draft it for me" box appears under the photos.
