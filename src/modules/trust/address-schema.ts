import { z } from "zod";

export const PROVINCES = ["NB", "NS", "PE", "NL", "QC", "ON", "MB", "SK", "AB", "BC", "YT", "NT", "NU"] as const;

/** Canadian postal code, normalised to "E1C 4B2"; null if it isn't one. */
export function normalizePostalCode(raw: string): string | null {
  const s = raw.replace(/\s/g, "").toUpperCase();
  return /^[ABCEGHJ-NPRSTVXY]\d[A-Z]\d[A-Z]\d$/.test(s) ? `${s.slice(0, 3)} ${s.slice(3)}` : null;
}

export const homeAddressSchema = z.object({
  line1: z.string().trim().min(3, "Enter your street address.").max(200),
  line2: z.string().trim().max(200).default(""),
  city: z.string().trim().min(2, "Enter your town or city.").max(100),
  province: z.enum(PROVINCES, { message: "Choose a province or territory." }),
  postalCode: z.string().transform((v, ctx) => {
    const n = normalizePostalCode(v);
    if (!n) ctx.addIssue({ code: "custom", message: "Enter a Canadian postal code, like E1C 4B2." });
    return n ?? "";
  }),
});
export type HomeAddress = z.infer<typeof homeAddressSchema>;

export const ADDRESS_ERRORS: Record<string, { en: string; fr: string }> = {
  invalid_line1: { en: "Enter your street address.", fr: "Entrez votre adresse." },
  invalid_city: { en: "Enter your town or city.", fr: "Entrez votre ville." },
  invalid_province: { en: "Choose a province or territory.", fr: "Choisissez une province ou un territoire." },
  invalid_postal_code: { en: "Enter a Canadian postal code, like E1C 4B2.", fr: "Entrez un code postal canadien, comme E1C 4B2." },
  failed: { en: "Your address didn't save. Please try again.", fr: "Votre adresse n'a pas été enregistrée. Réessayez." },
};
