import { NextResponse } from "next/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { countFeatured } from "@/modules/content/featured";

/** A click on a featured listing: counted (never charged), then on to the listing. */
export async function GET(request: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  if (!/^[0-9a-f-]{36}$/.test(id)) return NextResponse.redirect(new URL("/browse", request.url));
  const { data } = await createSupabaseAdminClient().from("featured_listings").select("products(share_code)").eq("id", id).maybeSingle();
  const code = (data as { products: { share_code: string } | null } | null)?.products?.share_code;
  if (!code) return NextResponse.redirect(new URL("/browse", request.url));
  await countFeatured([id], true);
  return NextResponse.redirect(new URL(`/l/${code}`, request.url));
}
