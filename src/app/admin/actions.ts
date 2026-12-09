"use server";

import { redirect } from "next/navigation";
import { closeCase, refundOrder, resolveDispute } from "@/modules/admin/cases";
import { CAN_CAPTURE, CAN_REFUND, hasAny, requireStaff } from "@/modules/admin/staff";
import { approveRiskReview } from "@/modules/trust/risk-check";

const UUID = /^[0-9a-f-]{36}$/;
const ORDER = /^RM-[0-9A-F]{10}$/;

function cents(v: FormDataEntryValue | null): number {
  const n = Number(String(v ?? "").replace(/[$,\s]/g, ""));
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) : -1;
}

export async function resolveDisputeAction(form: FormData): Promise<void> {
  const { user, roles } = await requireStaff("/admin");
  const order = String(form.get("order") ?? "");
  const bookingId = String(form.get("bookingId") ?? "");
  if (!ORDER.test(order) || !UUID.test(bookingId)) redirect("/admin");
  const capture = cents(form.get("capture"));
  if (capture < 0) redirect(`/admin/orders/${order}?notice=too_much`);
  if (capture > 0 && !hasAny(roles, CAN_CAPTURE)) redirect(`/admin/orders/${order}?notice=not_allowed`);
  const r = await resolveDispute(user.id, bookingId, capture, String(form.get("findings") ?? ""));
  redirect(`/admin/orders/${order}?notice=${r.notice}`);
}

export async function refundAction(form: FormData): Promise<void> {
  const { user, roles } = await requireStaff("/admin");
  const order = String(form.get("order") ?? "");
  if (!ORDER.test(order)) redirect("/admin");
  if (!hasAny(roles, CAN_REFUND)) redirect(`/admin/orders/${order}?notice=not_allowed`);
  const amount = cents(form.get("amount"));
  if (amount <= 0) redirect(`/admin/orders/${order}?notice=too_much`);
  const r = await refundOrder(user.id, order, amount, String(form.get("reason") ?? ""));
  redirect(`/admin/orders/${order}?notice=${r.notice}`);
}

export async function closeCaseAction(form: FormData): Promise<void> {
  const { user } = await requireStaff("/admin");
  const caseId = String(form.get("caseId") ?? "");
  if (!UUID.test(caseId)) redirect("/admin");
  const status = form.get("status") === "dismissed" ? "dismissed" : "resolved";
  const r = await closeCase(user.id, caseId, status, String(form.get("note") ?? ""));
  redirect(`/admin?notice=${r.notice}`);
}

export async function findOrderAction(form: FormData): Promise<void> {
  await requireStaff("/admin");
  const order = String(form.get("order") ?? "").trim().toUpperCase();
  redirect(ORDER.test(order) ? `/admin/orders/${order}` : "/admin?notice=not_found");
}

/** Approve a customer flagged by the risk rules for that listing, for 7 days. */
export async function approveRiskAction(form: FormData): Promise<void> {
  const { user } = await requireStaff("/admin");
  const caseId = String(form.get("caseId") ?? "");
  if (!UUID.test(caseId)) redirect("/admin");
  const error = await approveRiskReview(caseId, user.id);
  redirect(`/admin?notice=${error ? "risk_failed" : "risk_approved"}`);
}
