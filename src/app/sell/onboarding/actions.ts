"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { onboardingSchema } from "@/modules/vendors/onboarding-schema";
import { createVendorOrganization } from "@/modules/vendors/service";
import { locateStore } from "@/modules/geo/stores";
import { frFieldErrors, frMessage } from "@/lib/i18n";

export type OnboardingState = { error?: string; fieldErrors?: Record<string, string[] | undefined>; values?: Record<string, string> };

export async function onboardVendor(_prev: OnboardingState, form: FormData): Promise<OnboardingState> {
  const user = await requireUser("/sell/onboarding");
  const raw = Object.fromEntries(form) as Record<string, string>;
  const parsed = onboardingSchema.safeParse({
    ...raw,
    rents: raw.rents === "on",
    sells: raw.sells === "on",
    offersDelivery: raw.offersDelivery === "on",
    deliveryRadiusKm: raw.deliveryRadiusKm || undefined,
  });
  if (!parsed.success) return { fieldErrors: frFieldErrors(z.flattenError(parsed.error).fieldErrors, user.locale), values: raw };
  const result = await createVendorOrganization(parsed.data);
  if (!result.ok) {
    const message = frMessage(result.message, user.locale);
    return result.field ? { fieldErrors: { [result.field]: [message] }, values: raw } : { error: message, values: raw };
  }
  await locateStore(result.organizationId);
  redirect(`/sell?store=${result.organizationId}&welcome=1`);
}
