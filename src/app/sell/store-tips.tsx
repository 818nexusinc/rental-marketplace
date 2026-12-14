import Link from "next/link";
import { revalidatePath } from "next/cache";
import { createSupabaseServerClient } from "@/lib/supabase/server";

async function setTipStatus(form: FormData) {
  "use server";
  const status = String(form.get("status") ?? "");
  if (status !== "done" && status !== "dismissed") return;
  const supabase = await createSupabaseServerClient();
  await supabase.rpc("set_store_tip_status", { p_id: String(form.get("id") ?? ""), p_status: status });
  revalidatePath("/sell");
}

/** Tips the marketplace team sent this store (written by the Seller Success Coach, approved by staff). */
export async function StoreTips({ orgId, fr }: { orgId: string; fr: boolean }) {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.from("store_tips").select("id, title, body, link").eq("organization_id", orgId).eq("status", "open")
    .order("created_at", { ascending: false }).limit(5);
  const tips = (data ?? []) as { id: string; title: string; body: string; link: string | null }[];
  if (error || !tips.length) return null;
  return (
    <section aria-labelledby="tips" className="flex flex-col gap-3 rounded-2xl border border-rent/25 bg-rent-soft p-5 sm:p-6">
      <h2 id="tips" className="flex items-center gap-2 font-semibold text-ink">
        <svg viewBox="0 0 20 20" className="size-5 text-rent" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" aria-hidden="true"><path d="M10 2.5a5 5 0 0 0-3 9v2h6v-2a5 5 0 0 0-3-9ZM8 16.5h4" /></svg>
        {fr ? "Conseils de l'équipe Pluvo" : "Tips from the Pluvo team"}
      </h2>
      <ul className="flex flex-col gap-3">
        {tips.map((tip) => (
          <li key={tip.id} className="flex flex-col gap-2 rounded-xl bg-white p-4 sm:flex-row sm:items-center">
            <div className="min-w-0 flex-1">
              <p className="font-semibold text-ink">{tip.title}</p>
              <p className="text-sm text-zinc-700">{tip.body}</p>
            </div>
            <div className="flex shrink-0 flex-wrap items-center gap-2">
              {tip.link ? <Link href={tip.link} className="press inline-flex h-10 items-center rounded-lg bg-rent px-3.5 text-sm font-semibold text-white hover:bg-rent-dark">{fr ? "Y aller" : "Do it"}</Link> : null}
              <form action={setTipStatus}><input type="hidden" name="id" value={tip.id} /><input type="hidden" name="status" value="done" />
                <button className="press inline-flex h-10 items-center rounded-lg border border-line-strong px-3 text-sm font-semibold hover:border-ink">{fr ? "Fait" : "Done"}</button></form>
              <form action={setTipStatus}><input type="hidden" name="id" value={tip.id} /><input type="hidden" name="status" value="dismissed" />
                <button className="press inline-flex h-10 items-center rounded-lg px-3 text-sm font-semibold text-zinc-600 hover:bg-fog">{fr ? "Ignorer" : "Dismiss"}</button></form>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
