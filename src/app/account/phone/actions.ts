"use server";

import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { serverEnv } from "@/lib/env";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { toCanadianE164 } from "@/modules/trust/phone";

export type PhoneState = { step: "number" | "code"; phone?: string; error?: string; message?: string };

type T = { en: string; fr: string };

const AUTH_ERRORS: Record<string, T> = {
  over_sms_send_rate_limit: { en: "Too many codes sent. Please wait a few minutes and try again.", fr: "Trop de codes envoyés. Attendez quelques minutes et réessayez." },
  over_request_rate_limit: { en: "Too many tries. Please wait a few minutes and try again.", fr: "Trop de tentatives. Attendez quelques minutes et réessayez." },
  otp_expired: { en: "That code is wrong or has expired. Check it, or send a new one.", fr: "Ce code est erroné ou expiré. Vérifiez-le, ou demandez-en un nouveau." },
  phone_exists: { en: "That number is already used by another account.", fr: "Ce numéro est déjà utilisé par un autre compte." },
  sms_send_failed: { en: "We couldn't send a text to that number. Check it and try again.", fr: "Impossible d'envoyer un texto à ce numéro. Vérifiez-le et réessayez." },
  phone_provider_disabled: { en: "Phone checks aren't switched on yet.", fr: "La vérification par téléphone n'est pas encore activée." },
};

const MSG = {
  off: { en: "Phone checks aren't switched on yet.", fr: "La vérification par téléphone n'est pas encore activée." },
  badNumber: { en: "Enter a Canadian mobile number, like 506 555 0123.", fr: "Entrez un numéro de cellulaire canadien, par exemple 506 555 0123." },
  sendFailed: { en: "We couldn't send a code. Please try again.", fr: "Impossible d'envoyer un code. Veuillez réessayer." },
  sent: { en: "We texted you a 6-digit code.", fr: "Nous vous avons texté un code à 6 chiffres." },
  numberAgain: { en: "Enter your number again.", fr: "Entrez votre numéro de nouveau." },
  sixDigits: { en: "Enter the 6-digit code from the text.", fr: "Entrez le code à 6 chiffres reçu par texto." },
  codeFailed: { en: "That code didn't work. Check it, or send a new one.", fr: "Ce code n'a pas fonctionné. Vérifiez-le, ou demandez-en un nouveau." },
} satisfies Record<string, T>;

function authError(code: string | undefined, fallback: T, fr: boolean): string {
  const m = (code && AUTH_ERRORS[code]) || fallback;
  return fr ? m.fr : m.en;
}

export async function sendPhoneCode(_prev: PhoneState, form: FormData): Promise<PhoneState> {
  const user = await requireUser("/account/phone");
  const fr = user.locale === "fr-CA";
  const t = (m: T) => (fr ? m.fr : m.en);
  if (serverEnv().PHONE_VERIFICATION_MODE === "disabled") return { step: "number", error: t(MSG.off) };
  const phone = toCanadianE164(String(form.get("phone") ?? ""));
  if (!phone) return { step: "number", error: t(MSG.badNumber) };
  const supabase = await createSupabaseServerClient();
  // Supabase Auth texts a one-time code to the new number; the number is saved only once confirmed.
  const { error } = await supabase.auth.updateUser({ phone });
  if (error) {
    console.error("phone code send failed", error.code, error.message);
    return { step: "number", phone, error: authError(error.code, MSG.sendFailed, fr) };
  }
  return { step: "code", phone, message: t(MSG.sent) };
}

export async function confirmPhoneCode(_prev: PhoneState, form: FormData): Promise<PhoneState> {
  const user = await requireUser("/account/phone");
  const fr = user.locale === "fr-CA";
  const t = (m: T) => (fr ? m.fr : m.en);
  const phone = toCanadianE164(String(form.get("phone") ?? ""));
  const token = String(form.get("code") ?? "").replace(/\s/g, "");
  if (!phone) return { step: "number", error: t(MSG.numberAgain) };
  if (!/^\d{6}$/.test(token)) return { step: "code", phone, error: t(MSG.sixDigits) };
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.auth.verifyOtp({ phone, token, type: "phone_change" });
  if (error) {
    console.error("phone code check failed", error.code, error.message);
    return { step: "code", phone, error: authError(error.code, MSG.codeFailed, fr) };
  }
  redirect("/account?phone=verified");
}
