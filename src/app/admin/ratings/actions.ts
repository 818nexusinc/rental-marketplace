"use server";

import { redirect } from "next/navigation";
import { CAN_MODERATE_REVIEWS, hasAny, requireStaff } from "@/modules/admin/staff";
import { moderateCustomerRating } from "@/modules/trust/rating-disputes";

export async function moderateRatingAction(form: FormData): Promise<void> {
  const { user, roles } = await requireStaff("/admin/ratings");
  if (!hasAny(roles, CAN_MODERATE_REVIEWS)) redirect("/admin/ratings?notice=not_allowed");
  const id = String(form.get("ratingId") ?? "");
  const hide = form.get("hide") === "1";
  const reason = String(form.get("reason") ?? "").trim().slice(0, 500);
  if (!/^[0-9a-f-]{36}$/.test(id)) redirect("/admin/ratings");
  if (hide && !reason) redirect("/admin/ratings?notice=reason_required");
  const error = await moderateCustomerRating(id, user.id, hide, reason);
  if (error) redirect("/admin/ratings?notice=failed");
  redirect(`/admin/ratings?notice=${hide ? "hidden" : "restored"}`);
}
