import { redirect } from "next/navigation";
import type { NextRequest } from "next/server";
import { requireUser } from "@/lib/auth";
import { canManagePayouts, listMyOrganizations } from "@/modules/vendors/service";
import { onboardingLinkFor } from "../links";

/** Stripe links are single-use; when one expires Stripe sends the owner here for a new one. */
export async function GET(request: NextRequest) {
  const storeId = request.nextUrl.searchParams.get("store") ?? "";
  const user = await requireUser(`/sell/payouts/refresh?store=${encodeURIComponent(storeId)}`);
  const store = (await listMyOrganizations(user.id)).find((s) => s.id === storeId);
  if (!store || !canManagePayouts(store.role)) redirect(`/sell/payouts?store=${encodeURIComponent(storeId)}&error=owner`);
  let url: string;
  try {
    url = await onboardingLinkFor(user, store.id);
  } catch (e) {
    console.error("payout onboarding refresh failed", e);
    redirect(`/sell/payouts?store=${store.id}&error=failed`);
  }
  redirect(url);
}
