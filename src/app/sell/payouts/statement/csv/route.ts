import { redirect } from "next/navigation";
import type { NextRequest } from "next/server";
import { requireUser } from "@/lib/auth";
import { canReadPayoutStatement, storePayoutStatement } from "@/modules/vendors/payout-statement";
import { monctonToday, monthRange, statementCsv } from "@/modules/vendors/payout-statement-format";
import { listMyOrganizations } from "@/modules/vendors/service";

/** The month's statement as a spreadsheet file (for the store's bookkeeping). */
export async function GET(request: NextRequest) {
  const sp = request.nextUrl.searchParams;
  const storeId = sp.get("store") ?? "";
  const range = monthRange(sp.get("month") ?? undefined, monctonToday());
  const user = await requireUser(`/sell/payouts/statement?store=${encodeURIComponent(storeId)}&month=${range.month}`);
  const store = (await listMyOrganizations(user.id)).find((s) => s.id === storeId);
  if (!store || !canReadPayoutStatement(store.role)) redirect(`/sell/payouts/statement?store=${encodeURIComponent(storeId)}`);
  const rows = await storePayoutStatement(store.id, range.from, range.to);
  const fr = user.locale === "fr-CA";
  return new Response(statementCsv(rows, fr), {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="${fr ? "releve-versements" : "payout-statement"}-${store.handle}-${range.month}.csv"`,
      "cache-control": "private, no-store",
    },
  });
}
