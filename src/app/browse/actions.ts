"use server";

import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { conciergeSearch } from "@/modules/ai/concierge";

/** "Describe what you need": the concierge suggests filters; plain keyword search if it can't. */
export async function conciergeAction(form: FormData): Promise<void> {
  const text = String(form.get("need") ?? "").trim().slice(0, 300);
  const fr = form.get("lang") === "fr";
  if (text.length < 3) redirect(`/browse${fr ? "?lang=fr" : ""}`);
  const user = await getCurrentUser().catch(() => null);
  const url = await conciergeSearch(text, { profileId: user?.id ?? null, fr });
  redirect(url ?? `/browse?q=${encodeURIComponent(text.slice(0, 80))}${fr ? "&lang=fr" : ""}`);
}
