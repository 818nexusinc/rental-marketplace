import "server-only";
import { siteUrl } from "@/lib/env";
import type { CurrentUser } from "@/lib/auth";
import { payoutOnboardingLink } from "@/modules/payments/connect";

/** Stripe sends the vendor back to these routes; both re-check who is signed in. */
export function onboardingLinkFor(user: CurrentUser, organizationId: string) {
  if (!user.email) throw new Error("account has no email");
  const base = siteUrl();
  const store = encodeURIComponent(organizationId);
  return payoutOnboardingLink({
    organizationId,
    contactEmail: user.email,
    locale: user.locale,
    refreshUrl: `${base}/sell/payouts/refresh?store=${store}`,
    returnUrl: `${base}/sell/payouts/return?store=${store}`,
  });
}
