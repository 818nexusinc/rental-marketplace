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
0001-0005 in order, from the project files) and run it once on the empty project.

## Environment variables (Vercel > Project > Settings > Environment Variables)

| Name | Value |
| --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | `https://ikxibyjwdnhbkvpubabe.supabase.co` |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | the publishable key |
| `SUPABASE_SERVICE_ROLE_KEY` | the secret key (Supabase > Project Settings > API Keys). Mark as sensitive. |
| `NEXT_PUBLIC_SITE_URL` | the site's public URL |
| `SHARE_VISITOR_SALT` | any random string of 16+ characters |

## Storage buckets

Create two public buckets for images: `listing-photos` and `vendor-logos`. Private buckets for
inspection photos and insurance certificates come with those features.
