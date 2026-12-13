"use server";

import { revalidatePath, updateTag } from "next/cache";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { decideProposal, suggestPrices, summariseStore } from "@/modules/ai/store-agents";
import { storeInsights } from "@/modules/vendors/insights";
import { canManageListings, listMyOrganizations } from "@/modules/vendors/service";

async function managed(orgId: string) {
  const user = await requireUser("/sell/insights");
  const store = (await listMyOrganizations(user.id)).find((s) => s.id === orgId);
  if (!store || !canManageListings(store.role)) redirect(`/sell/insights?store=${orgId}&notice=not_allowed`);
  return { user, store: store! };
}

export async function suggestPricesAction(form: FormData): Promise<void> {
  const { user, store } = await managed(String(form.get("organizationId") ?? ""));
  const insights = await storeInsights(store.id, 12);
  const r = insights ? await suggestPrices(store.id, user.id, insights) : { ok: false as const, error: "not_allowed" };
  revalidatePath("/sell/insights");
  redirect(`/sell/insights?store=${store.id}&notice=${r.ok ? (r.proposed ? "proposed" : "no_change") : `ai_${r.error}`}`);
}

export type SummaryState = { summary?: string; steps?: string[]; error?: string };

export async function summariseAction(_prev: SummaryState, form: FormData): Promise<SummaryState> {
  const { user, store } = await managed(String(form.get("organizationId") ?? ""));
  const insights = await storeInsights(store.id, 12);
  if (!insights) return { error: "not_allowed" };
  const r = await summariseStore(store.id, user.id, insights, user.locale === "fr-CA");
  return r.ok ? { summary: r.output.summary, steps: r.output.next_steps } : { error: r.error };
}

export async function decideProposalAction(form: FormData): Promise<void> {
  const { store } = await managed(String(form.get("organizationId") ?? ""));
  const id = String(form.get("proposalId") ?? "");
  const result = /^[0-9a-f-]{36}$/.test(id) ? await decideProposal(id, form.get("apply") === "1") : "failed";
  updateTag("listings");
  revalidatePath("/sell/insights");
  redirect(`/sell/insights?store=${store.id}&notice=proposal_${result}`);
}
