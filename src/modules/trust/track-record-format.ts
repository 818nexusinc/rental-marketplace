/** Wording for Trust Passport track records (pure, shared by pages and tests). */

export interface CustomerPassport {
  order_number: string; customer_name: string | null; member_since: string; verified_kinds: string[]; test_kinds: string[];
  completed_rentals: number; completed_purchases: number; late_returns: number; problem_returns: number;
  /** How the address step was met: "document" (from an ID check) or "declared" (given by the customer). */
  address_source?: string | null;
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

const KIND: Record<string, string> = { email: "email", phone: "phone", address: "address", identity_document: "ID" };

/** One line for a store about a customer: checks, history, and anything to watch. English (store pages are English). */
export function passportSummary(p: CustomerPassport): { checks: string; history: string; flags: string[] } {
  const kindLabel = (k: string) => (k === "address" && p.address_source === "declared" ? "address on file" : KIND[k]);
  const live = p.verified_kinds.filter((k) => k in KIND).map(kindLabel);
  const test = p.test_kinds.filter((k) => k in KIND && !p.verified_kinds.includes(k)).map(kindLabel);
  const checks = [live.length ? `Verified: ${live.join(", ")}` : "No live checks yet", test.length ? `test mode: ${test.join(", ")}` : null]
    .filter(Boolean).join(" · ");
  const parts: string[] = [];
  if (p.completed_rentals) parts.push(`${p.completed_rentals} rental${p.completed_rentals === 1 ? "" : "s"} returned`);
  if (p.completed_purchases) parts.push(`${p.completed_purchases} purchase${p.completed_purchases === 1 ? "" : "s"} picked up`);
  const history = `${parts.length ? parts.join(", ") : "First order"} · member since ${month(p.member_since, false)}`;
  const flags: string[] = [];
  if (p.late_returns) flags.push(`${p.late_returns} late return${p.late_returns === 1 ? "" : "s"}`);
  if (p.problem_returns) flags.push(`${p.problem_returns} return${p.problem_returns === 1 ? "" : "s"} with a reported problem`);
  return { checks, history, flags };
}
