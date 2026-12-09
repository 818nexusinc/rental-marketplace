"use server";

import { revalidatePath, updateTag } from "next/cache";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { replyToReview, reportReview } from "@/modules/reviews/reviews";
import { replySchema } from "@/modules/reviews/schema";

const UUID = /^[0-9a-f-]{36}$/;

export async function replyAction(form: FormData): Promise<void> {
  const store = String(form.get("store") ?? "");
  const reviewId = String(form.get("reviewId") ?? "");
  await requireUser("/sell/reviews");
  const reply = replySchema.safeParse(form.get("reply") ?? "");
  const back = `/sell/reviews?store=${encodeURIComponent(store)}`;
  if (!UUID.test(reviewId) || !reply.success) redirect(`${back}&notice=reply_invalid`);
  const problem = await replyToReview(reviewId, reply.data);
  if (problem) redirect(`${back}&notice=reply_failed`);
  updateTag("reviews");
  revalidatePath("/sell/reviews");
  redirect(`${back}&notice=replied`);
}

export async function reportAction(form: FormData): Promise<void> {
  const store = String(form.get("store") ?? "");
  const reviewId = String(form.get("reviewId") ?? "");
  const reason = String(form.get("reason") ?? "").trim().slice(0, 500);
  await requireUser("/sell/reviews");
  const back = `/sell/reviews?store=${encodeURIComponent(store)}`;
  if (!UUID.test(reviewId) || !reason) redirect(`${back}&notice=report_invalid`);
  const problem = await reportReview(reviewId, reason);
  redirect(`${back}&notice=${problem ? "report_failed" : "reported"}`);
}
