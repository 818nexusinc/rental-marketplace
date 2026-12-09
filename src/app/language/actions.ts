"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { getCurrentUser, safeNext } from "@/lib/auth";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { LANG_COOKIE } from "@/modules/sharing/format";

/** Header switch: remembers the language in this browser and, when signed in, on the account. */
export async function setLanguage(form: FormData): Promise<void> {
  const lang = form.get("lang") === "fr" ? "fr" : "en";
  const back = safeNext(String(form.get("back") ?? "/"), "/")
    // drop a ?lang= in the return path so it doesn't override the new choice
    .replace(/([?&])lang=(en|fr)(&|$)/, (_m, pre: string, _l: string, post: string) => (post ? pre : ""))
    .replace(/[?&]$/, "");
  (await cookies()).set(LANG_COOKIE, lang, { path: "/", maxAge: 60 * 60 * 24 * 365, sameSite: "lax", httpOnly: true, secure: process.env.NODE_ENV === "production" });
  const user = await getCurrentUser().catch(() => null);
  if (user) {
    const supabase = await createSupabaseServerClient();
    const { error } = await supabase.rpc("set_preferred_locale", { p_locale: lang === "fr" ? "fr-CA" : "en-CA" });
    if (error) console.error("set_preferred_locale failed", error.message);
  }
  redirect(back || "/");
}
