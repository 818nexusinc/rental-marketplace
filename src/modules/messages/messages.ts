import "server-only";
import { refusedByDatabase } from "./guard";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { notifyNewMessage } from "@/modules/notifications/events";
import { messageError } from "./schema";

export type Side = "customer" | "store";
export interface Conversation {
  vendor_order_id: string; order_id: string; organization_id: string; side: Side; is_open: boolean;
  store_name: string; customer_name: string | null;
}
export interface Message { id: string; author_side: Side; author_profile_id: string; body: string; created_at: string; automation_id?: string | null }
export interface ConversationSummary { vendor_order_id: string; order_number: string; store_name: string; last_message_at: string; unread: number }

/** The signed-in person's conversation for an order (null if they're not the customer or on the store team). */
export async function getConversation(orderNumber: string): Promise<{ conversation: Conversation; messages: Message[] } | null> {
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase.rpc("order_conversation", { p_order_number: orderNumber });
  const conversation = ((data ?? []) as Conversation[])[0];
  if (!conversation) return null;
  const { data: rows, error } = await supabase.from("order_messages")
    .select("id, author_side, author_profile_id, body, created_at, automation_id")
    .eq("vendor_order_id", conversation.vendor_order_id).order("created_at", { ascending: true }).limit(500);
  if (error) throw new Error(error.message);
  return { conversation, messages: (rows ?? []) as Message[] };
}

export async function markRead(vendorOrderId: string): Promise<void> {
  await (await createSupabaseServerClient()).rpc("mark_conversation_read", { p_vendor_order_id: vendorOrderId });
}

/** Send, then email the other side (at most one email per conversation and person every 15 minutes). */
export async function sendMessage(vendorOrderId: string, body: string): Promise<{ ok: true } | { ok: false; error: string; blocked?: string[] }> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc("send_order_message", { p_vendor_order_id: vendorOrderId, p_body: body });
  if (error) {
    const blocked = await refusedByDatabase(error, "message");
    return blocked ? { ok: false, error: "blocked", blocked } : { ok: false, error: messageError(error.message) };
  }
  const sent = ((data ?? []) as { message_id: string; side: Side }[])[0];
  if (sent) await notifyNewMessage(vendorOrderId, sent.side, body);
  return { ok: true };
}

/** Conversations with messages: as a customer (no org) or for one store the person belongs to. */
export async function myConversations(orgId?: string): Promise<ConversationSummary[]> {
  const { data } = await (await createSupabaseServerClient()).rpc("my_conversations", { p_org: orgId ?? null, p_limit: 100 });
  return (data ?? []) as ConversationSummary[];
}

export async function unreadByOrder(orgId?: string): Promise<Map<string, number>> {
  return new Map((await myConversations(orgId)).map((c) => [c.order_number, c.unread]));
}

export async function reportConversation(vendorOrderId: string, reason: string): Promise<string | null> {
  const { error } = await (await createSupabaseServerClient()).rpc("report_conversation", { p_vendor_order_id: vendorOrderId, p_reason: reason });
  return error ? messageError(error.message) : null;
}

/** Every conversation on an order, for staff (caller checks the role). */
export async function listMessagesForStaff(orderId: string): Promise<(Message & { vendor_order_id: string })[]> {
  const db = createSupabaseAdminClient();
  const { data: vos } = await db.from("vendor_orders").select("id").eq("order_id", orderId);
  const ids = (vos ?? []).map((v) => v.id as string);
  if (ids.length === 0) return [];
  const { data, error } = await db.from("order_messages")
    .select("id, vendor_order_id, author_side, author_profile_id, body, created_at")
    .in("vendor_order_id", ids).order("created_at", { ascending: true }).limit(1000);
  if (error) throw new Error(error.message);
  return (data ?? []) as (Message & { vendor_order_id: string })[];
}
