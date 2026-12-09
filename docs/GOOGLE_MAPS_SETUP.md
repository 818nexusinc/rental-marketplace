# Google Maps setup (address check and "near me" search)

The server uses Google's **Geocoding API** to put each store's pick-up address on the map and
to turn a postal code or town typed in Browse into a search point. Only rounded distances are
ever shown publicly. "Use my location" in Browse works without Google (it uses the browser).

While `GOOGLE_MAPS_MODE` is `disabled` or `GOOGLE_MAPS_SERVER_KEY` is empty, nothing calls Google:
stores aren't placed on the map, and Browse explains that postal-code search isn't on yet.

## Cost

Geocoding is an Essentials SKU: the first 10,000 requests each month are free. Google requires a
billing account with a card even for free usage. The app calls Geocoding once per store and once
per new search text (cached for a week), so testing stays far below the free amount. Set the
daily cap in step 5 so it can never go over.

## Steps

1. Go to console.cloud.google.com, create a project (e.g. `rental-marketplace`) and link a billing account.
2. APIs & Services > Library: enable **Geocoding API**.
3. Google Maps Platform > Keys & Credentials > Create credentials > API key.
4. Edit the key: Application restrictions = None (Vercel servers have no fixed IP);
   API restrictions = Restrict key > **Geocoding API** only. Save.
5. APIs & Services > Geocoding API > Quotas: set "Requests per day" to 300 (about 9,000 a month,
   under the free 10,000). Optionally Billing > Budgets & alerts: a $1 budget with email alerts.
6. In Vercel (Production and Preview): `GOOGLE_MAPS_SERVER_KEY` = the key (Secret),
   `GOOGLE_MAPS_MODE` = `sandbox`. Redeploy.
7. Run `supabase-update-0025.sql`. Open your store dashboard (/sell) once: the store is placed on
   the map then. Browse > "Near" now works.
