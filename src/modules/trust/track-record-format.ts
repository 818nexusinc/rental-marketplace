/** Wording for Trust Passport track records (pure, shared by pages and tests). */

export interface CustomerPassport {
  order_number: string; customer_name: string | null; member_since: string; verified_kinds: string[]; test_kinds: string[];
  completed_rentals: number; completed_purchases: number; late_returns: number; problem_returns: number;
  /** How the address step was met: "document" (from an ID check) or "declared" (given by the customer). */
  address_source?: string | null;
  /** Stores' ratings of this customer (1 to 5), average and count. */
  rating_avg?: number | string | null;
  rating_count?: number;
}

const month = (isoDate: string, fr: boolean) =>
  new Date(`${isoDate}T12:00:00Z`).toLocaleDateString(fr ? "fr-CA" : "en-CA", { month: "long", year: "numeric", timeZone: "UTC" });

/** "12 completed orders · On the platform since December 2026" (nothing about orders when there are none). */
export function storeTrackLabel(completed: number, since: string, fr: boolean): string {
  const s = fr ? `Sur la plateforme depuis ${month(since, fr)}` : `On the platform since ${month(since, fr)}`;
  if (completed <= 0) return s;
  const c = fr ? `${completed} commande${completed > 1 ? "s" : ""} terminée${completed > 1 ? "s" : ""}` : `${completed} completed order${completed === 1 ? "" : "s"}`;
  return `${c} · ${s}`;
}

const KIND: Record<string, [string, string]> = {
  email: ["email", "courriel"], phone: ["phone", "téléphone"], address: ["address", "adresse"], identity_document: ["ID", "pièce d'identité"],
};

/** One line for a store about a customer: checks, history, and anything to watch. */
export function passportSummary(p: CustomerPassport, fr = false): { checks: string; history: string; flags: string[] } {
  const i = fr ? 1 : 0;
  const s = (n: number) => (n === 1 ? "" : "s");
  const kindLabel = (k: string) => (k === "address" && p.address_source === "declared" ? (fr ? "adresse déclarée" : "address on file") : KIND[k][i]);
  const live = p.verified_kinds.filter((k) => k in KIND).map(kindLabel);
  const test = p.test_kinds.filter((k) => k in KIND && !p.verified_kinds.includes(k)).map(kindLabel);
  const checks = [
    live.length ? `${fr ? "Vérifié :" : "Verified:"} ${live.join(", ")}` : fr ? "Aucune vérification réelle pour l'instant" : "No live checks yet",
    test.length ? `${fr ? "mode test :" : "test mode:"} ${test.join(", ")}` : null,
  ].filter(Boolean).join(" · ");
  const parts: string[] = [];
  if (p.completed_rentals) parts.push(fr ? `${p.completed_rentals} location${s(p.completed_rentals)} retournée${s(p.completed_rentals)}` : `${p.completed_rentals} rental${s(p.completed_rentals)} returned`);
  if (p.completed_purchases) parts.push(fr ? `${p.completed_purchases} achat${s(p.completed_purchases)} récupéré${s(p.completed_purchases)}` : `${p.completed_purchases} purchase${s(p.completed_purchases)} picked up`);
  const first = fr ? "Première commande" : "First order";
  const n = p.rating_count ?? 0;
  if (n > 0 && p.rating_avg != null) {
    const avg = Number(p.rating_avg).toFixed(1);
    parts.push(fr ? `noté ${avg.replace(".", ",")}/5 par les boutiques (${n})` : `rated ${avg}/5 by stores (${n})`);
  }
  const history = `${parts.length ? parts.join(", ") : first} · ${fr ? "membre depuis" : "member since"} ${month(p.member_since, fr)}`;
  const flags: string[] = [];
  if (p.late_returns) flags.push(fr ? `${p.late_returns} retour${s(p.late_returns)} en retard` : `${p.late_returns} late return${s(p.late_returns)}`);
  if (p.problem_returns) flags.push(fr ? `${p.problem_returns} retour${s(p.problem_returns)} avec un problème signalé` : `${p.problem_returns} return${s(p.problem_returns)} with a reported problem`);
  return { checks, history, flags };
}
