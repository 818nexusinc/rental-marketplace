"use server";

import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { disputeCustomerRating } from "@/modules/trust/rating-disputes";

export async function disputeRatingAction(form: FormData): Promise<void> {
  await requireUser("/account/passport");
  const id = String(form.get("ratingId") ?? "");
  const reason = String(form.get("reason") ?? "").trim().slice(0, 500);
  if (!/^[0-9a-f-]{36}$/.test(id)) redirect("/account/passport");
  if (!reason) redirect("/account/passport?notice=reason_required");
  const error = await disputeCustomerRating(id, reason);
  redirect(`/account/passport?notice=${error === null ? "disputed" : error === "already_disputed" || error === "reason_required" ? error : "failed"}`);
}
