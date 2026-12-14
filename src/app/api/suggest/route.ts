import { NextResponse } from "next/server";
import { suggest } from "@/modules/search/suggest";

/** Type-ahead suggestions for the header search: public listings, categories, requests and pages. */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const q = (url.searchParams.get("q") ?? "").slice(0, 60);
  const fr = url.searchParams.get("lang") === "fr";
  const body = await suggest(q, fr);
  return NextResponse.json(body, { headers: { "Cache-Control": "public, max-age=30, s-maxage=60, stale-while-revalidate=300" } });
}
