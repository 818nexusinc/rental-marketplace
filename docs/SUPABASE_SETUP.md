# Supabase setup

Project: `https://ikxibyjwdnhbkvpubabe.supabase.co`. The publishable key is in `.env.example`
(it is safe to publish). The secret/service role key goes only in Vercel and `.env.local`.

## Apply the database

Option A, Supabase CLI (recommended once the repo is cloned locally):

```bash
npx supabase link --project-ref ikxibyjwdnhbkvpubabe
npx supabase db push
```

Option B, Dashboard: open SQL Editor, paste the combined `supabase-setup.sql` (all migrations
in order, from the project files) and run it once on the empty project.

## Environment variables (Vercel > Project > Settings > Environment Variables)

| Name | Value |
| --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | `https://ikxibyjwdnhbkvpubabe.supabase.co` |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | the publishable key |
| `SUPABASE_SERVICE_ROLE_KEY` | the secret key (Supabase > Project Settings > API Keys). Mark as sensitive. |
| `NEXT_PUBLIC_SITE_URL` | only once the site has its own domain (e.g. `https://example.ca`). Leave it unset before that: production uses Vercel's production domain and previews use their own URL automatically. |
| `SHARE_VISITOR_SALT` | any random string of 16+ characters |

## Storage buckets

Migration `0007` creates the two public image buckets, `listing-photos` and `vendor-logos`,
with their upload rules (if you already created them by hand, it updates them). Private buckets
for inspection photos and insurance certificates come with those features.

## Phone verification (when approved)

Texts cost money, so this stays off (`PHONE_VERIFICATION_MODE=disabled`) until the founder approves an SMS account.

1. Supabase > Authentication > Sign In / Providers > Phone: enable, choose **Twilio Verify**, paste the Twilio Account SID, Auth Token and Verify Service SID.
2. To try it without sending texts, add a test number and code in the same screen (for example `15065550100` = `123456`) and set `PHONE_VERIFICATION_MODE=sandbox` in Vercel.
3. To go live, set `PHONE_VERIFICATION_MODE=production` and redeploy.

A confirmed number becomes a `phone` verification record (only its last 4 digits are kept there).
