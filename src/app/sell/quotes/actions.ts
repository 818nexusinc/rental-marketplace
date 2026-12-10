"use server";

import { refuseContact } from "@/modules/messages/guard";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { answerQuote, dollarsToCents } from "@/modules/booking/quotes";
import { listMyOrganizations } from "@/modules/vendors/service";

export async function answerQuoteAction(form: FormData): Promise<void> {
  const user = await requireUser("/sell/quotes");
  const orgId = String(form.get("organizationId") ?? "");
  const store = (await listMyOrganizations(user.id)).find((s) => s.id === orgId);
  if (!store) redirect("/sell/quotes");
  const id = String(form.get("quoteId") ?? "");
  const decline = form.get("decline") === "1";
  const subtotal = dollarsToCents(String(form.get("total") ?? ""));
  const deposit = dollarsToCents(String(form.get("deposit") ?? "") || "0");
  if (!decline && (subtotal == null || deposit == null)) redirect(`/sell/quotes?store=${orgId}&notice=invalid_amount`);
  if (await refuseContact([String(form.get("note") ?? "")], true, "quote")) redirect(`/sell/quotes?store=${orgId}&notice=contact_blocked`);
  const error = /^[0-9a-f-]{36}$/.test(id) ? await answerQuote(id, { subtotalCents: subtotal, depositCents: deposit, note: String(form.get("note") ?? "").slice(0, 1000), decline }) : "failed";
  revalidatePath("/sell/quotes");
  redirect(`/sell/quotes?store=${orgId}&notice=${error ?? (decline ? "declined" : "quoted")}`);
}
