# Stripe setup (test mode)

Test mode only. Live keys, live mode and `STRIPE_CONNECT_MODE=production` need the founder's separate approval.

## 1. Account and Connect

1. Create a Stripe account for a Canada-based business and stay in **test mode**.
2. Dashboard > Connect > Get started: choose a marketplace platform where the platform collects payments and pays sellers.

## 2. Vercel environment variables

| Name | Value |
| --- | --- |
| `STRIPE_SECRET_KEY` | `sk_test_…` (Developers > API keys). Mark as sensitive. The app refuses live keys in sandbox mode. |
| `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY` | `pk_test_…` |
| `STRIPE_CONNECT_MODE` | `sandbox` |
| `STRIPE_TAX_MODE` | `sandbox` (HST on every order via Stripe Tax; also add the registration below) |
| `STRIPE_IDENTITY_MODE` | `sandbox` (renter ID checks; Stripe Identity test mode is free) |
| `STRIPE_ACCOUNTS_WEBHOOK_SECRET` | signing secret from step 3 (`whsec_…`). Mark as sensitive. |
| `STRIPE_PAYMENTS_WEBHOOK_SECRET` | signing secret from step 4. Mark as sensitive. |
| `SUPABASE_SERVICE_ROLE_KEY` | must be set: the server records payout status with it |

Redeploy after changing variables.

## Stripe Tax registration (test mode)

Dashboard > Tax > Registrations > Add registration: Canada, GST/HST (and New Brunswick if asked). Without a
registration Stripe Tax returns $0 tax. Origin address: the business address. An accountant should confirm
the registrations and the "platform collects on every order" approach before live payments.

## 3. Webhook for connected accounts

Workbench > Webhooks > Create an event destination:

- Events from: **Connected accounts**
- Payload style: **Thin**
- Events: `v2.core.account.updated`, `v2.core.account[requirements].updated`,
  `v2.core.account[configuration.recipient].updated`, `v2.core.account[configuration.recipient].capability_status_updated`
- Destination: webhook endpoint `https://<production domain>/api/webhooks/stripe-accounts`

Copy the signing secret into `STRIPE_ACCOUNTS_WEBHOOK_SECRET`.

Preview deployments don't need the webhook: on return from Stripe's form the app reads the account's
status straight from Stripe. The webhook keeps status current when Stripe changes it later.

## 4. Webhook for payments

Workbench > Webhooks > Create an event destination:

- Events from: **Your account**
- Payload style: **Snapshot**
- Events: `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `checkout.session.expired`,
  `identity.verification_session.verified`, `identity.verification_session.requires_input`, `identity.verification_session.canceled`
- Destination: `https://<production domain>/api/webhooks/stripe-payments`

Copy its signing secret into `STRIPE_PAYMENTS_WEBHOOK_SECRET` (sensitive). On previews, the page Stripe
returns to confirms the order directly, so the webhook isn't needed for testing there.

Test card: `4242 4242 4242 4242`, any future expiry, any CVC.

## Test details for Stripe's onboarding form (test mode)

- SMS code: `000000`
- Bank: transit `11000`, institution `000`, account `000123456789`
- Any date of birth over 18, address in Canada; SIN `000000000`
