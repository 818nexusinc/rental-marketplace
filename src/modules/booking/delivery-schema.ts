import { z } from "zod";

/** A delivery address typed at checkout. Province defaults to NB (the launch region). */
export interface DeliveryAddress { line1: string; line2: string | null; city: string; province: string; postalCode: string }

export const PROVINCES = ["NB", "NS", "PE", "QC", "ON", "NL"] as const;

const schema = z.object({
  line1: z.string().trim().min(3).max(120),
  line2: z.string().trim().max(120).optional().transform((v) => v || null),
  city: z.string().trim().min(2).max(60),
  province: z.enum(PROVINCES).default("NB"),
  postalCode: z.string().trim().toUpperCase().transform((v) => v.replace(/\s+/g, "")).pipe(z.string().regex(/^[A-Z]\d[A-Z]\d[A-Z]\d$/))
    .transform((v) => `${v.slice(0, 3)} ${v.slice(3)}`),
});

export type FulfilmentChoice = { method: "pickup" } | { method: "delivery"; address: DeliveryAddress } | { method: "invalid" };

/** Reads the pick-up / delivery choice from a checkout form. */
export function parseFulfilmentChoice(form: FormData): FulfilmentChoice {
  if (form.get("fulfilment") !== "delivery") return { method: "pickup" };
  const s = (k: string) => (typeof form.get(k) === "string" ? String(form.get(k)) : undefined);
  const r = schema.safeParse({ line1: s("delivery_line1"), line2: s("delivery_line2"), city: s("delivery_city"), province: s("delivery_province") || undefined, postalCode: s("delivery_postal") });
  return r.success ? { method: "delivery", address: r.data } : { method: "invalid" };
}

/** Store delivery settings form. */
export const deliverySettingsSchema = z.object({
  offers: z.boolean(),
  feeDollars: z.coerce.number().min(0).max(1000).optional(),
  perKmDollars: z.coerce.number().min(0).max(20).optional(),
  radiusKm: z.coerce.number().int().min(1).max(300).optional(),
  cities: z.string().max(2000).optional().transform((v) => (v ?? "").split(/[,\n]/).map((c) => c.trim()).filter(Boolean).slice(0, 50)),
}).superRefine((v, ctx) => {
  if (!v.offers) return;
  if (v.feeDollars == null) ctx.addIssue({ code: "custom", path: ["feeDollars"], message: "Set a delivery fee (0 for free delivery)." });
  if (v.radiusKm == null && v.cities.length === 0) ctx.addIssue({ code: "custom", path: ["cities"], message: "List the towns you deliver to, or a distance." });
});

export const toCents = (dollars: number | undefined) => (dollars == null ? null : Math.round(dollars * 100));
