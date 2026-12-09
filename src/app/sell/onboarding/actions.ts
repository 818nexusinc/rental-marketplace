"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { onboardingSchema } from "@/modules/vendors/onboarding-schema";
import { createVendorOrganization } from "@/modules/vendors/service";
import { locateStore } from "@/modules/geo/stores";

export type OnboardingState = { error?: string; fieldErrors?: Record<string, string[] | undefined>; values?: Record<string, string> };

export async function onboardVendor(_prev: OnboardingState, form: FormData): Promise<OnboardingState> {
  await requireUser("/sell/onboarding");
  const raw = Object.fromEntries(form) as Record<string, string>;
  const parsed = onboardingSchema.safeParse({
    ...raw,
    rents: raw.rents === "on",
    sells: raw.sells === "on",
    offersDelivery: raw.offersDelivery === "on",
    deliveryRadiusKm: raw.deliveryRadiusKm || undefined,
  });
  if (!parsed.success) return { fieldErrors: z.flattenError(parsed.error).fieldErrors, values: raw };
  const result = await createVendorOrganization(parsed.data);
  if (!result.ok) {
    return result.field ? { fieldErrors: { [result.field]: [result.message] }, values: raw } : { error: result.message, values: raw };
  }
  await locateStore(result.organizationId);
  redirect(`/sell?store=${result.organizationId}&welcome=1`);
}
