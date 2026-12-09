# Email setup (Resend)

The app sends transactional email (bookings, requests, cancellations, giveaways, insurance
reviews) through [Resend](https://resend.com). Every email is logged in `email_messages` and
shown to staff at `/admin/emails`, even while email is off.

## Modes (`RESEND_MODE`)

| Mode | What happens |
| --- | --- |
| `disabled` (default, or no `RESEND_API_KEY`) | Nothing is sent; emails are logged as "skipped". |
| `sandbox` | Only addresses in `EMAIL_TEST_RECIPIENTS` get mail, with `[TEST]` in the subject. Others are logged as "held". |
| `production` | Every customer and store gets mail. Needs the founder's approval (working agreement: email to real people). |

## Test setup (free plan: 3,000 emails a month, 100 a day)

1. Sign up at resend.com (free plan, no card).
2. API Keys > Create API key: name `rental-marketplace`, permission **Sending access**.
3. In Vercel (Production and Preview), add:
   - `RESEND_API_KEY` = the key (type Secret)
   - `RESEND_MODE` = `sandbox`
   - `EMAIL_TEST_RECIPIENTS` = the email you signed up to Resend with
4. Redeploy.

Until a domain is verified, Resend only sends from `onboarding@resend.dev` and only to the
Resend account's own address. To email other test accounts, or before going live:

5. Domains > Add domain (for example `mail.yourdomain.ca`), add the DNS records it shows, wait for "Verified".
6. Set `EMAIL_FROM` = `Your Brand <hello@mail.yourdomain.ca>` and add the other test addresses to `EMAIL_TEST_RECIPIENTS`.
