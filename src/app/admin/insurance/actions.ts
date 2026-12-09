"use server";

import { redirect } from "next/navigation";
import { CAN_REVIEW_INSURANCE, hasAny, requireStaff } from "@/modules/admin/staff";
import { reviewCertificate, type ReviewDecision } from "@/modules/protection/insurance";

const UUID = /^[0-9a-f-]{36}$/;
const DECISIONS: ReviewDecision[] = ["verify", "reject", "revoke"];

export async function reviewCertificateAction(form: FormData): Promise<void> {
  const { user, roles } = await requireStaff("/admin/insurance");
  if (!hasAny(roles, CAN_REVIEW_INSURANCE)) redirect("/admin/insurance?notice=not_allowed");
  const id = String(form.get("certificateId") ?? "");
  const decision = String(form.get("decision") ?? "") as ReviewDecision;
  if (!UUID.test(id) || !DECISIONS.includes(decision)) redirect("/admin/insurance");
  const notice = await reviewCertificate(user.id, id, decision, String(form.get("note") ?? "").slice(0, 500));
  redirect(`/admin/insurance?notice=${notice}`);
}
