import { redirect } from "next/navigation";
import type { NextRequest } from "next/server";
import { requireUser } from "@/lib/auth";
import { abandonGroup } from "@/modules/booking/checkout";

/** Customer pressed "back" on Stripe: release every item and return to the cart (still full). */
export async function GET(request: NextRequest) {
  const user = await requireUser("/cart");
  const group = request.nextUrl.searchParams.get("group") ?? "";
  if (/^[0-9a-f-]{36}$/.test(group)) await abandonGroup(group, user.id);
  redirect("/cart?notice=cancelled");
}
