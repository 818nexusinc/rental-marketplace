"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { frFieldErrors, frMessage } from "@/lib/i18n";
import { locateStore } from "@/modules/geo/stores";
import { onboardingSchema } from "@/modules/vendors/onboarding-schema";
import { giverHandle, giverOnboardingInput } from "@/modules/vendors/giving";
import { createVendorOrganization } from "@/modules/vendors/service";

export type GiveState = { error?: string; fieldErrors?: Record<string, string[] | undefined>; values?: Record<string, string> };

/** Sets up the person's giving page, then opens "Add an item" with "Give it away free" ticked. */
export async function startGiving(_prev: GiveState, form: FormData): Promise<GiveState> {
  const user = await requireUser("/give");
  const raw = Object.fromEntries(form) as Record<string, string>;
  const details = { displayName: raw.displayName ?? "", line1: raw.line1 ?? "", line2: raw.line2 ?? "", city: raw.city ?? "", postalCode: raw.postalCode ?? "" };
  let organizationId: string | null = null;
  for (let attempt = 0; attempt < 3 && !organizationId; attempt++) {
    const parsed = onboardingSchema.safeParse(giverOnboardingInput(details, giverHandle(details.displayName)));
    if (!parsed.success) {
      const fieldErrors = z.flattenError(parsed.error).fieldErrors as Record<string, string[] | undefined>;
      // The province is fixed to NB; show a wrong region next to the postal code.
      if (fieldErrors.displayName) fieldErrors.displayName = ["Enter the name people see"];
      if (fieldErrors.province) fieldErrors.postalCode = [...(fieldErrors.postalCode ?? []), ...fieldErrors.province];
      return { fieldErrors: frFieldErrors(fieldErrors, user.locale), values: raw };
    }
    const r = await createVendorOrganization(parsed.data);
    if (r.ok) organizationId = r.organizationId;
    else if (r.field !== "handle") {
      const message = frMessage(r.message, user.locale);
      return r.field && r.field in details ? { fieldErrors: { [r.field]: [message] }, values: raw } : { error: message, values: raw };
    }
  }
  if (!organizationId) return { error: frMessage("Something went wrong. Please try again.", user.locale), values: raw };
  await locateStore(organizationId);
  redirect(`/sell/listings/new?store=${organizationId}&give=1`);
}
