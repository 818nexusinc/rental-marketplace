"use server";

import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { serverEnv } from "@/lib/env";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { toCanadianE164 } from "@/modules/trust/phone";

export type PhoneState = { step: "number" | "code"; phone?: string; error?: string; message?: string };

const AUTH_ERRORS: Record<string, string> = {
  over_sms_send_rate_limit: "Too many codes sent. Please wait a few minutes and try again.",
  over_request_rate_limit: "Too many tries. Please wait a few minutes and try again.",
  otp_expired: "That code is wrong or has expired. Check it, or send a new one.",
  phone_exists: "That number is already used by another account.",
  sms_send_failed: "We couldn't send a text to that number. Check it and try again.",
  phone_provider_disabled: "Phone checks aren't switched on yet.",
};

function authError(code: string | undefined, fallback: string): string {
  return (code && AUTH_ERRORS[code]) || fallback;
}

export async function sendPhoneCode(_prev: PhoneState, form: FormData): Promise<PhoneState> {
  await requireUser("/account/phone");
  if (serverEnv().PHONE_VERIFICATION_MODE === "disabled") return { step: "number", error: "Phone checks aren't switched on yet." };
  const phone = toCanadianE164(String(form.get("phone") ?? ""));
  if (!phone) return { step: "number", error: "Enter a Canadian mobile number, like 506 555 0123." };
  const supabase = await createSupabaseServerClient();
  // Supabase Auth texts a one-time code to the new number; the number is saved only once confirmed.
  const { error } = await supabase.auth.updateUser({ phone });
  if (error) {
    console.error("phone code send failed", error.code, error.message);
    return { step: "number", phone, error: authError(error.code, "We couldn't send a code. Please try again.") };
  }
  return { step: "code", phone, message: "We texted you a 6-digit code." };
}

export async function confirmPhoneCode(_prev: PhoneState, form: FormData): Promise<PhoneState> {
  await requireUser("/account/phone");
  const phone = toCanadianE164(String(form.get("phone") ?? ""));
  const token = String(form.get("code") ?? "").replace(/\s/g, "");
  if (!phone) return { step: "number", error: "Enter your number again." };
  if (!/^\d{6}$/.test(token)) return { step: "code", phone, error: "Enter the 6-digit code from the text." };
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.auth.verifyOtp({ phone, token, type: "phone_change" });
  if (error) {
    console.error("phone code check failed", error.code, error.message);
    return { step: "code", phone, error: authError(error.code, "That code didn't work. Check it, or send a new one.") };
  }
  redirect("/account?phone=verified");
}
