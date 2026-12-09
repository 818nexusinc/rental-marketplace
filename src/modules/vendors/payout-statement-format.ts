/** Pure helpers for the store payout statement (month range, totals, CSV). */

export interface StatementRow {
  happened_at: string;
  kind: "payout" | "taken_back";
  order_number: string;
  gross_cents: number | null;
  commission_cents: number | null;
  amount_cents: number;
  stripe_reference: string | null;
  is_sandbox: boolean;
}

export interface MonthRange { month: string; from: string; to: string; prev: string; next: string }

const MONTH = /^(\d{4})-(0[1-9]|1[0-2])$/;

function ym(y: number, m: number): string {
  const d = new Date(Date.UTC(y, m - 1, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

/** "2026-12" -> first and last day; anything else -> the month of `today` (YYYY-MM-DD, Moncton). */
export function monthRange(param: string | undefined, today: string): MonthRange {
  const match = MONTH.exec(param ?? "") ?? MONTH.exec(today.slice(0, 7))!;
  const y = Number(match[1]);
  const m = Number(match[2]);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const month = ym(y, m);
  return { month, from: `${month}-01`, to: `${month}-${String(last).padStart(2, "0")}`, prev: ym(y, m - 1), next: ym(y, m + 1) };
}

export function statementTotals(rows: StatementRow[]) {
  let paidOut = 0, takenBack = 0, gross = 0, commission = 0;
  for (const r of rows) {
    if (r.kind === "payout") {
      paidOut += r.amount_cents;
      gross += r.gross_cents ?? 0;
      commission += r.commission_cents ?? 0;
    } else takenBack += -r.amount_cents;
  }
  return { paidOut, takenBack, gross, commission, net: paidOut - takenBack };
}

function cell(v: string): string {
  // Quote, and neutralise spreadsheet formulas.
  const safe = /^-?\d+(\.\d+)?$/.test(v) || !/^[=+\-@\t\r]/.test(v) ? v : `'${v}`;
  return `"${safe.replace(/"/g, '""')}"`;
}

const dollars = (c: number | null) => (c === null ? "" : (c / 100).toFixed(2));

export function statementCsv(rows: StatementRow[], fr: boolean): string {
  const header = fr
    ? ["Date", "Type", "Commande", "Ventes (CAD)", "Commission (CAD)", "Montant (CAD)", "Référence Stripe", "Test"]
    : ["Date", "Type", "Order", "Sales (CAD)", "Commission (CAD)", "Amount (CAD)", "Stripe reference", "Test"];
  const lines = rows.map((r) => [
    r.happened_at,
    r.kind === "payout" ? (fr ? "Versement" : "Payout") : (fr ? "Repris" : "Taken back"),
    r.order_number,
    dollars(r.gross_cents),
    dollars(r.commission_cents),
    dollars(r.amount_cents),
    r.stripe_reference ?? "",
    r.is_sandbox ? (fr ? "oui" : "yes") : (fr ? "non" : "no"),
  ].map((v) => cell(String(v))).join(","));
  return [header.map(cell).join(","), ...lines].join("\r\n") + "\r\n";
}

/** Today's date in Moncton as YYYY-MM-DD. */
export function monctonToday(now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Moncton", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}
