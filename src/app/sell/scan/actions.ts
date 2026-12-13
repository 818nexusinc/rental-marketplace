"use server";

import { requireUser } from "@/lib/auth";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { listMyOrganizations } from "@/modules/vendors/service";

export type ScanMatch = { productId: string; title: string; shareCode: string; status: string };

export async function lookupCodeAction(organizationId: string, code: string): Promise<ScanMatch[]> {
  const user = await requireUser("/sell/scan");
  if (!(await listMyOrganizations(user.id)).some((s) => s.id === organizationId)) return [];
  const clean = String(code ?? "").trim().slice(0, 300);
  if (!clean) return [];
  const { data } = await (await createSupabaseServerClient()).rpc("find_listing_by_code", { p_org: organizationId, p_code: clean });
  return ((data ?? []) as { product_id: string; title: string; share_code: string; status: string }[])
    .map((r) => ({ productId: r.product_id, title: r.title, shareCode: r.share_code, status: r.status }));
}
