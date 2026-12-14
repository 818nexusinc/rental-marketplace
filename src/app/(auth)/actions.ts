"use server";

import { noContact } from "@/modules/messages/safety";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { safeNext, TERMS_VERSION } from "@/lib/auth";
import { siteUrl } from "@/lib/env";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { LANG_COOKIE } from "@/modules/sharing/format";
import { humanCheck, looksLikeBot, rateLimit, visitorKey } from "@/lib/security/guard";

/** Shown for bots and for too many tries; it says nothing about which check failed. */
const slowDown = (fr: boolean) => fr ? "Trop de tentatives. Attendez quelques minutes et réessayez." : "Too many tries. Please wait a few minutes and try again.";

export type AuthFormState = { error?: string; message?: string; fieldErrors?: Record<string, string[] | undefined> };

/** The language the form was shown in ("fr" from a hidden field), for its messages. */
const isFr = (form: FormData) => form.get("ui") === "fr";

function signUpSchema(fr: boolean) {
  return z.object({
    displayName: z.string().trim().min(1, fr ? "Entrez votre nom" : "Enter your name").max(80)
      .refine(noContact(false), fr ? "Votre nom ne peut pas contenir de numéro, de courriel ni de lien." : "Your name can't include a phone number, email or link."),
    email: z.email(fr ? "Entrez une adresse courriel valide" : "Enter a valid email address"),
    password: z.string().min(10, fr ? "Utilisez au moins 10 caractères" : "Use at least 10 characters"),
    terms: z.literal("on", { error: fr ? "Veuillez accepter les conditions pour continuer" : "Please accept the terms to continue" }),
    locale: z.enum(["en-CA", "fr-CA"]).default("en-CA"),
  });
}

async function rememberLanguage(locale: string | null | undefined) {
  if (locale !== "fr-CA" && locale !== "en-CA") return;
  (await cookies()).set(LANG_COOKIE, locale === "fr-CA" ? "fr" : "en", {
    path: "/", maxAge: 60 * 60 * 24 * 365, sameSite: "lax", httpOnly: true, secure: process.env.NODE_ENV === "production",
  });
}

export async function signUp(_prev: AuthFormState, form: FormData): Promise<AuthFormState> {
  const fr = isFr(form);
  // Spam accounts: hidden-field trap, Turnstile when set up, and 5 sign-ups an hour per network.
  if (looksLikeBot(form) || !(await humanCheck(form))) return { error: slowDown(fr) };
  if (!(await rateLimit("signup", await visitorKey(), 5, 3600))) return { error: slowDown(fr) };
  const parsed = signUpSchema(fr).safeParse(Object.fromEntries(form));
  if (!parsed.success) return { fieldErrors: z.flattenError(parsed.error).fieldErrors };
  const next = safeNext(form.get("next")?.toString(), "/account");
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.auth.signUp({
    email: parsed.data.email,
    password: parsed.data.password,
    options: {
      data: { display_name: parsed.data.displayName, terms_version: TERMS_VERSION, locale: parsed.data.locale },
      emailRedirectTo: `${siteUrl()}/auth/callback?next=${encodeURIComponent(next)}`,
    },
  });
  if (error) return { error: error.message };
  await rememberLanguage(parsed.data.locale);
  if (data.user && !data.session) {
    return {
      message: parsed.data.locale === "fr-CA"
        ? "Vérifiez vos courriels et cliquez sur le lien pour confirmer votre compte."
        : "Check your email and click the link to confirm your account.",
    };
  }
  redirect(next);
}

function signInSchema(fr: boolean) {
  return z.object({
    email: z.email(fr ? "Entrez une adresse courriel valide" : "Enter a valid email address"),
    password: z.string().min(1, fr ? "Entrez votre mot de passe" : "Enter your password"),
  });
}

export async function signIn(_prev: AuthFormState, form: FormData): Promise<AuthFormState> {
  const fr = isFr(form);
  const parsed = signInSchema(fr).safeParse(Object.fromEntries(form));
  if (!parsed.success) return { fieldErrors: z.flattenError(parsed.error).fieldErrors };
  // Password guessing: 20 tries per network and 8 per email address every 15 minutes.
  if (looksLikeBot(form) || !(await humanCheck(form))) return { error: slowDown(fr) };
  const [byIp, byEmail] = await Promise.all([
    rateLimit("signin_ip", await visitorKey(), 20, 900),
    rateLimit("signin_email", parsed.data.email.toLowerCase(), 8, 900),
  ]);
  if (!byIp || !byEmail) return { error: slowDown(fr) };
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.auth.signInWithPassword({ email: parsed.data.email, password: parsed.data.password });
  if (error) {
    if (error.code === "email_not_confirmed") {
      return { error: fr ? "Confirmez d'abord votre courriel. Le lien se trouve dans votre boîte de réception." : "Please confirm your email first. Check your inbox for the link." };
    }
    return { error: fr ? "Courriel ou mot de passe incorrect." : "Email or password is incorrect." };
  }
  // Pages follow the account's saved language on this browser from now on.
  const { data: profile } = await supabase.from("profiles").select("preferred_locale").eq("id", data.user.id).maybeSingle();
  await rememberLanguage(profile?.preferred_locale as string | undefined);
  redirect(safeNext(form.get("next")?.toString()));
}

export async function signOut() {
  const supabase = await createSupabaseServerClient();
  await supabase.auth.signOut();
  redirect("/");
}
