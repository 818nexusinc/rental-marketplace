import { redirect } from "next/navigation";
import type { NextRequest } from "next/server";
import { requireUser, safeNext } from "@/lib/auth";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { applyIdentitySession } from "@/modules/trust/identity";

/** Back from Stripe Identity: read the latest session's result for this user straight away. */
export async function GET(request: NextRequest) {
  const next = safeNext(request.nextUrl.searchParams.get("next"), "/account");
  const user = await requireUser("/account/verify");
  const { data } = await createSupabaseAdminClient().from("verification_sessions").select("provider_session_ref")
    .eq("profile_id", user.id).eq("provider", "stripe_identity").order("created_at", { ascending: false }).limit(1).maybeSingle();
  let result: string | null = null;
  if (data?.provider_session_ref) {
    try {
      result = await applyIdentitySession(data.provider_session_ref as string);
    } catch (e) {
      console.error("identity sync failed", e);
    }
  }
  redirect(`/account/verify?next=${encodeURIComponent(next)}&result=${result ?? "processing"}`);
}
