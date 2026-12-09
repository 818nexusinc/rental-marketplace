"use server";

import { redirect } from "next/navigation";
import { requireUser, safeNext } from "@/lib/auth";
import { siteUrl } from "@/lib/env";
import { startIdentityCheck } from "@/modules/trust/identity";

export async function startIdCheckAction(form: FormData): Promise<void> {
  const user = await requireUser("/account/verify");
  const next = safeNext(String(form.get("next") ?? ""), "/account");
  let url: string;
  try {
    url = await startIdentityCheck({
      profileId: user.id, email: user.email,
      returnUrl: `${siteUrl()}/account/verify/return?next=${encodeURIComponent(next)}`,
    });
  } catch (e) {
    console.error("identity check failed to start", e);
    redirect(`/account/verify?next=${encodeURIComponent(next)}&error=start`);
  }
  redirect(url);
}
