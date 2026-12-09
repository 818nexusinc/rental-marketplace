"use server";

import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { releaseGiveaway } from "@/modules/booking/giveaways";

/** The claimer can't pick up a giveaway after all: give it back so someone else can claim it. */
export async function cancelClaimAction(form: FormData): Promise<void> {
  const order = String(form.get("order") ?? "");
  const fulfilmentId = String(form.get("fulfilmentId") ?? "");
  if (!/^RM-[0-9A-F]{10}$/.test(order)) redirect("/orders");
  const user = await requireUser(`/orders/${order}`);
  if (/^[0-9a-f-]{36}$/.test(fulfilmentId)) await releaseGiveaway(user.id, fulfilmentId, "claimer");
  redirect(`/orders/${order}`);
}
