"use server";

import { redirect } from "next/navigation";
import { CAN_MODERATE_REVIEWS, hasAny, requireStaff } from "@/modules/admin/staff";
import { reviewStoreDocument } from "@/modules/vendors/documents";

export async function reviewDocumentAction(form: FormData): Promise<void> {
  const { user, roles } = await requireStaff("/admin/documents");
  if (!hasAny(roles, CAN_MODERATE_REVIEWS)) redirect("/admin/documents?notice=not_allowed");
  const id = String(form.get("id") ?? "");
  const decision = form.get("decision") === "approved" ? "approved" : "rejected";
  if (!/^[0-9a-f-]{36}$/.test(id)) redirect("/admin/documents");
  const error = await reviewStoreDocument(user.id, id, decision, String(form.get("note") ?? ""));
  redirect(`/admin/documents?notice=${error ?? decision}`);
}
