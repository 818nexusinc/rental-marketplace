import { NextResponse } from "next/server";
import { countFeatured } from "@/modules/content/featured";

/** Views of the featured row (one beacon per page view). */
export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as { ids?: unknown } | null;
  const ids = Array.isArray(body?.ids) ? body.ids.filter((x): x is string => typeof x === "string") : [];
  await countFeatured(ids, false);
  return new NextResponse(null, { status: 204 });
}
