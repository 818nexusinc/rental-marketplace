"use server";

import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { requestClosure, withdrawClosure } from "@/modules/privacy/export";

export async function requestClosureAction(form: FormData): Promise<void> {
  await requireUser("/account/privacy");
  if (form.get("confirm") !== "yes") redirect("/account/privacy?error=confirm");
  const error = await requestClosure(String(form.get("reason") ?? "").slice(0, 1000));
  redirect(error ? `/account/privacy?error=${error}` : "/account/privacy?notice=closure_requested");
}

export async function withdrawClosureAction(): Promise<void> {
  await requireUser("/account/privacy");
  await withdrawClosure();
  redirect("/account/privacy?notice=closure_withdrawn");
}
