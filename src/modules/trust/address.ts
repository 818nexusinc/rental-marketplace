import "server-only";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { ADDRESS_ERRORS, type HomeAddress } from "./address-schema";

export interface SavedHomeAddress { line1: string; line2: string | null; city: string; province: string; postal_code: string; updated_at: string }

/** The signed-in person's home address (RLS: only theirs). */
export async function getMyHomeAddress(): Promise<SavedHomeAddress | null> {
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase.from("customer_home_addresses").select("line1, line2, city, province, postal_code, updated_at").maybeSingle();
  return (data as SavedHomeAddress | null) ?? null;
}

export async function saveMyHomeAddress(a: HomeAddress): Promise<string | null> {
  const { error } = await (await createSupabaseServerClient()).rpc("save_home_address", {
    p_line1: a.line1, p_line2: a.line2 || null, p_city: a.city, p_province: a.province, p_postal_code: a.postalCode,
  });
  if (!error) return null;
  return Object.keys(ADDRESS_ERRORS).find((k) => error.message.includes(k)) ?? "failed";
}
