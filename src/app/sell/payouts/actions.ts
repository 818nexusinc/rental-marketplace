"use server";

import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { IntegrationUnavailableError } from "@/modules/integrations/types";
import { canManagePayouts, listMyOrganizations } from "@/modules/vendors/service";
import { onboardingLinkFor } from "./links";

/** Sends the store owner to Stripe's hosted onboarding (creating the Stripe account on first use). */
export async function startPayoutSetup(form: FormData): Promise<void> {
  const user = await requireUser("/sell/payouts");
  const organizationId = String(form.get("organizationId") ?? "");
  const store = (await listMyOrganizations(user.id)).find((s) => s.id === organizationId);
  if (!store || !canManagePayouts(store.role)) redirect(`/sell/payouts?store=${encodeURIComponent(organizationId)}&error=owner`);
  let url: string;
  try {
    url = await onboardingLinkFor(user, store.id);
  } catch (e) {
    console.error("payout onboarding failed", e);
    const code = e instanceof IntegrationUnavailableError ? "off" : "failed";
    redirect(`/sell/payouts?store=${store.id}&error=${code}`);
  }
  redirect(url);
}
