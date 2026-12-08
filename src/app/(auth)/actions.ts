"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { safeNext, TERMS_VERSION } from "@/lib/auth";
import { serverEnv } from "@/lib/env";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export type AuthFormState = { error?: string; message?: string; fieldErrors?: Record<string, string[] | undefined> };

const signUpSchema = z.object({
  displayName: z.string().trim().min(1, "Enter your name").max(80),
  email: z.email("Enter a valid email address"),
  password: z.string().min(10, "Use at least 10 characters"),
  terms: z.literal("on", { error: "Please accept the terms to continue" }),
  locale: z.enum(["en-CA", "fr-CA"]).default("en-CA"),
});

export async function signUp(_prev: AuthFormState, form: FormData): Promise<AuthFormState> {
  const parsed = signUpSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { fieldErrors: z.flattenError(parsed.error).fieldErrors };
  const next = safeNext(form.get("next")?.toString(), "/account");
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.auth.signUp({
    email: parsed.data.email,
    password: parsed.data.password,
    options: {
      data: { display_name: parsed.data.displayName, terms_version: TERMS_VERSION, locale: parsed.data.locale },
      emailRedirectTo: `${serverEnv().NEXT_PUBLIC_SITE_URL}/auth/callback?next=${encodeURIComponent(next)}`,
    },
  });
  if (error) return { error: error.message };
  if (data.user && !data.session) {
    return { message: "Check your email and click the link to confirm your account." };
  }
  redirect(next);
}

const signInSchema = z.object({ email: z.email("Enter a valid email address"), password: z.string().min(1, "Enter your password") });

export async function signIn(_prev: AuthFormState, form: FormData): Promise<AuthFormState> {
  const parsed = signInSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { fieldErrors: z.flattenError(parsed.error).fieldErrors };
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.auth.signInWithPassword(parsed.data);
  if (error) {
    return { error: error.code === "email_not_confirmed" ? "Please confirm your email first. Check your inbox for the link." : "Email or password is incorrect." };
  }
  redirect(safeNext(form.get("next")?.toString()));
}

export async function signOut() {
  const supabase = await createSupabaseServerClient();
  await supabase.auth.signOut();
  redirect("/");
}
