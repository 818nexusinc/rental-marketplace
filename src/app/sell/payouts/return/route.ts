import { redirect } from "next/navigation";
import type { NextRequest } from "next/server";
import { requireUser } from "@/lib/auth";
import { syncPayoutStatus } from "@/modules/payments/connect";
import { listMyOrganizations } from "@/modules/vendors/service";

/** Back from Stripe: read the account's current state straight away rather than wait for the webhook. */
export async function GET(request: NextRequest) {
  const storeId = request.nextUrl.searchParams.get("store") ?? "";
  const user = await requireUser(`/sell/payouts?store=${encodeURIComponent(storeId)}`);
  const store = (await listMyOrganizations(user.id)).find((s) => s.id === storeId);
  if (!store) redirect("/sell/payouts");
  try {
    await syncPayoutStatus(store.id);
  } catch (e) {
    console.error("payout status sync failed", e);
  }
  redirect(`/sell/payouts?store=${store.id}&returned=1`);
}
