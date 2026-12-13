/** Store roles a team member can hold, with what each can do. Owners are never invited. */
export const INVITABLE_ROLES = ["manager", "staff", "warehouse", "delivery", "finance"] as const;
export type InvitableRole = (typeof INVITABLE_ROLES)[number];
export type StoreRole = InvitableRole | "owner";

const LABELS: Record<StoreRole, { en: string; fr: string; whatEn: string; whatFr: string }> = {
  owner: { en: "Owner", fr: "Propriétaire", whatEn: "Everything, including payouts, refunds and the team.", whatFr: "Tout, y compris les versements, les remboursements et l'équipe." },
  manager: { en: "Manager", fr: "Gestionnaire", whatEn: "Listings, orders, hand-overs, delivery and messages.", whatFr: "Annonces, commandes, remises, livraison et messages." },
  staff: { en: "Staff", fr: "Employé", whatEn: "Sees orders and helps with hand-overs and messages.", whatFr: "Voit les commandes et aide aux remises et aux messages." },
  warehouse: { en: "Warehouse", fr: "Entrepôt", whatEn: "Sees orders to prepare items and record returns.", whatFr: "Voit les commandes pour préparer les articles et noter les retours." },
  delivery: { en: "Delivery", fr: "Livraison", whatEn: "Sees orders to deliver and collect.", whatFr: "Voit les commandes à livrer et à récupérer." },
  finance: { en: "Finance", fr: "Finances", whatEn: "Sees payouts and the payout statement.", whatFr: "Voit les versements et le relevé des versements." },
};

export function roleLabel(role: string, fr: boolean): string {
  const l = LABELS[role as StoreRole];
  return l ? (fr ? l.fr : l.en) : role;
}

export function roleWhat(role: string, fr: boolean): string {
  const l = LABELS[role as StoreRole];
  return l ? (fr ? l.whatFr : l.whatEn) : "";
}

export function isInvitableRole(v: unknown): v is InvitableRole {
  return typeof v === "string" && (INVITABLE_ROLES as readonly string[]).includes(v);
}

/** Lower-cased, trimmed email, or null when it doesn't look like one. */
export function normaliseEmail(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const e = v.trim().toLowerCase();
  return /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e) && e.length <= 254 ? e : null;
}
