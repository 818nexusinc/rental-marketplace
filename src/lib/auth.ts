import "server-only";
import { redirect } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const TERMS_VERSION = "draft-2026-12";

export interface CurrentUser {
  id: string;
  email: string | null;
  emailConfirmed: boolean;
  displayName: string;
  locale: "en-CA" | "fr-CA";
  termsAcceptedVersion: string | null;
}

/** The signed-in user, verified with Supabase Auth (not just the cookie), or null. */
export async function getCurrentUser(): Promise<CurrentUser | null> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) return null;
  const { data: profile } = await supabase
    .from("profiles").select("display_name, preferred_locale, terms_accepted_version").eq("id", data.user.id).maybeSingle();
  return {
    id: data.user.id,
    email: data.user.email ?? null,
    emailConfirmed: Boolean(data.user.email_confirmed_at),
    displayName: profile?.display_name || data.user.email?.split("@")[0] || "",
    locale: profile?.preferred_locale === "fr-CA" ? "fr-CA" : "en-CA",
    termsAcceptedVersion: profile?.terms_accepted_version ?? null,
  };
}

/** Redirects to sign-in (returning here afterwards) when nobody is signed in. */
export async function requireUser(returnTo: string): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!user) redirect(`/sign-in?next=${encodeURIComponent(safeNext(returnTo))}`);
  return user;
}

/** Only same-site relative paths are allowed as post-login destinations (no open redirects). */
export function safeNext(next: string | null | undefined, fallback = "/account"): string {
  if (!next || !next.startsWith("/") || next.startsWith("//") || next.startsWith("/\\")) return fallback;
  return next;
}
