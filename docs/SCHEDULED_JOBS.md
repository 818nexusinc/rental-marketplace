# Scheduled jobs

Two jobs run on Vercel Schedules (`vercel.json`), **production only**. No account or payment is needed.

| Schedule | Route | What it does |
|---|---|---|
| `housekeeping`, every hour at :07 (UTC) | `/api/jobs/housekeeping` | Expires booking requests and approvals past their 24 hours; asks Stripe about unpaid orders older than an hour and confirms or cancels them (orders that never reached Stripe are cancelled); releases giveaway claims not picked up in 14 days and emails both sides; renews deposit holds that lapse within 36 hours while the item is out or under review (new hold first, then the old one is released; a declined renewal opens a staff case and is retried once a day); expires lapsed insurance certificates (drops the badge); frees lapsed holds that never became an order. |
| `rental-reminders`, daily 10:00 America/Moncton | `/api/jobs/reminders` | Pick-up reminder to the renter and the store, return reminder to the renter, for rentals due today or tomorrow. Late returns: one email to each side the day after the end date, and a staff case from 3 days late (critical from 7). All deduplicated. |

Every run is logged in `housekeeping_runs` and shown to staff at `/admin/jobs`. Each step runs on its own, so one failure doesn't stop the others, and every step is safe to repeat.

The pages still do their own clean-up when opened, so nothing depends on the schedule being on; it only stops things waiting for a visitor.

## Turn it on

1. Run `supabase-update-0027.sql` and `supabase-update-0028.sql` in the Supabase SQL Editor.
2. In Vercel > Project > Settings > Environment Variables add `CRON_SECRET` (Production), type Secret, value: any random string of at least 24 characters (for example the output of `openssl rand -hex 32`, or a password manager's generator). You never need to type it anywhere else: Vercel sends it to the job routes itself.
3. Redeploy production. The schedules appear under Project > Schedules, where **Run Schedule** runs one now.

Without `CRON_SECRET` the routes answer 503 and do nothing. Hobby plans run schedules within a 15-minute window of the set time.

Emails follow the email setup (`docs/EMAIL_SETUP.md`): while email is off they are only logged.
