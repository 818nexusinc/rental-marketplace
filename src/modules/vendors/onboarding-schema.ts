import { noContact, PUBLIC_TEXT_RULE } from "@/modules/messages/safety";
import { z } from "zod";
import { toHandle } from "@/modules/sharing/links";

/** Canadian postal code; New Brunswick codes start with E. */
const POSTAL = /^[ABCEGHJ-NPRSTVXY]\d[ABCEGHJ-NPRSTV-Z] ?\d[ABCEGHJ-NPRSTV-Z]\d$/i;

export const onboardingSchema = z
  .object({
    kind: z.enum(["individual", "sole_proprietor", "incorporated"]),
    displayName: z.string().trim().min(2, "Enter a store name").max(80).refine(noContact(false), PUBLIC_TEXT_RULE),
    legalName: z.string().trim().max(160).optional().default(""),
    handle: z.string().trim().transform((v, ctx) => {
      const h = toHandle(v);
      if (!h) ctx.addIssue({ code: "custom", message: "Use 3 to 40 letters, numbers or dashes" });
      return h ?? "";
    }),
    rents: z.boolean(),
    sells: z.boolean(),
    line1: z.string().trim().min(3, "Enter the street address").max(120),
    line2: z.string().trim().max(60).optional().default(""),
    city: z.string().trim().min(2, "Enter the city or town").max(60),
    province: z.literal("NB", { error: "The pilot is open in New Brunswick only" }),
    postalCode: z.string().trim().regex(POSTAL, "Enter a valid postal code, like E1C 4B6"),
    offersDelivery: z.boolean(),
    deliveryRadiusKm: z.coerce.number().min(1).max(300).optional(),
  })
  .superRefine((v, ctx) => {
    if (v.kind !== "individual" && v.legalName.length < 2) {
      ctx.addIssue({ code: "custom", path: ["legalName"], message: "Enter the registered business name" });
    }
    if (!v.rents && !v.sells) ctx.addIssue({ code: "custom", path: ["rents"], message: "Choose rent, sell or both" });
    if (v.postalCode && !/^E/i.test(v.postalCode)) ctx.addIssue({ code: "custom", path: ["postalCode"], message: "New Brunswick postal codes start with E" });
    if (v.offersDelivery && !v.deliveryRadiusKm) ctx.addIssue({ code: "custom", path: ["deliveryRadiusKm"], message: "How far will you deliver, in km?" });
  });

export type OnboardingInput = z.infer<typeof onboardingSchema>;

export function businessModels(v: Pick<OnboardingInput, "rents" | "sells">): ("rental" | "retail" | "hybrid")[] {
  if (v.rents && v.sells) return ["hybrid"];
  return v.rents ? ["rental"] : ["retail"];
}

/** Database error codes from create_vendor_organization, as messages a vendor can act on. */
export const ONBOARDING_ERRORS: Record<string, { field?: keyof OnboardingInput; message: string }> = {
  handle_taken: { field: "handle", message: "That store link is taken. Try another." },
  region_not_open: { field: "province", message: "The pilot is open in New Brunswick only." },
  legal_name_required: { field: "legalName", message: "Enter the registered business name" },
  display_name_required: { field: "displayName", message: "Enter a store name" },
  too_many_stores: { message: "You've started the most new stores allowed in one day. Try again tomorrow." },
  account_suspended: { message: "Your account is suspended. Contact support from your account page." },
  too_many_organizations: { message: "You can own up to 3 stores during the pilot." },
  not_authenticated: { message: "Please sign in again." },
};
