"use server";

import { refresh } from "next/cache";
import { requireUser } from "@/lib/auth";
import { reportConversation, sendMessage } from "./messages";
import { messageSchema, reportSchema } from "./schema";
import { refuseContact } from "./guard";

export type MessageFormState = { error?: string; blocked?: string[]; sent?: number; reported?: boolean };

const UUID = /^[0-9a-f-]{36}$/;

/** Customer or store team member sends a message on an order. */
export async function sendMessageAction(prev: MessageFormState, form: FormData): Promise<MessageFormState> {
  await requireUser("/orders");
  const vendorOrderId = String(form.get("conversation") ?? "");
  if (!UUID.test(vendorOrderId)) return { error: "failed" };
  const parsed = messageSchema.safeParse(form.get("body") ?? "");
  if (!parsed.success) return { error: String(form.get("body") ?? "").trim() ? "too_long" : "empty_message" };
  const blocked = await refuseContact([parsed.data], true, "message");
  if (blocked) return { error: "blocked", blocked };
  const r = await sendMessage(vendorOrderId, parsed.data);
  if (!r.ok) return r.blocked ? { error: "blocked", blocked: r.blocked } : { error: r.error };
  refresh();
  return { sent: (prev.sent ?? 0) + 1 };
}

/** Either side reports the conversation to staff. */
export async function reportConversationAction(_prev: MessageFormState, form: FormData): Promise<MessageFormState> {
  await requireUser("/orders");
  const vendorOrderId = String(form.get("conversation") ?? "");
  if (!UUID.test(vendorOrderId)) return { error: "failed" };
  const parsed = reportSchema.safeParse(form.get("reason") ?? "");
  if (!parsed.success) return { error: "reason_required" };
  const error = await reportConversation(vendorOrderId, parsed.data);
  return error ? { error } : { reported: true };
}
