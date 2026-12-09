"use server";

import { updateTag } from "next/cache";
import { redirect } from "next/navigation";
import { CAN_MODERATE_REVIEWS, hasAny, requireStaff } from "@/modules/admin/staff";
import { moderateReview } from "@/modules/reviews/reviews";

export async function moderateAction(form: FormData): Promise<void> {
  const { user, roles } = await requireStaff("/admin/reviews");
  if (!hasAny(roles, CAN_MODERATE_REVIEWS)) redirect("/admin/reviews?notice=not_allowed");
  const id = String(form.get("reviewId") ?? "");
  const hide = form.get("hide") === "1";
  const reason = String(form.get("reason") ?? "").trim().slice(0, 500);
  if (!/^[0-9a-f-]{36}$/.test(id)) redirect("/admin/reviews");
  if (hide && !reason) redirect("/admin/reviews?notice=reason_required");
  const r = await moderateReview(id, user.id, hide, reason);
  if (r.error) redirect("/admin/reviews?notice=failed");
  updateTag("reviews");
  redirect(`/admin/reviews?notice=${hide ? "hidden" : "restored"}`);
}
