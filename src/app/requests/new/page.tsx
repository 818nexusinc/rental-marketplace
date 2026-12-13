import { notFound } from "next/navigation";
import { Suspense } from "react";
import { requireUser } from "@/lib/auth";
import { localTitle } from "@/lib/page-title";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { listCategories } from "@/modules/listings/service";
import { RequestForm, type RequestFormValues } from "./request-form";

export const generateMetadata = localTitle("Ask for an item", "Demander un article");
type SP = Promise<{ id?: string; q?: string; category?: string }>;

const todayInMoncton = () => new Date().toLocaleDateString("en-CA", { timeZone: "America/Moncton" });

async function NewRequest({ searchParams }: { searchParams: SP }) {
  const { id, q, category } = await searchParams;
  const user = await requireUser(id ? `/requests/new?id=${id}` : "/requests/new");
  const fr = user.locale === "fr-CA";
  const categories = (await listCategories()).map((c) => ({ slug: c.slug, name: fr ? c.name_fr : c.name_en }));
  let initial: RequestFormValues = { title: (q ?? "").slice(0, 80), details: "", category: categories.some((c) => c.slug === category) ? category! : "", wants: ["rent"], budget: "", from: "", to: "", city: "", postalCode: "" };
  if (id) {
    const { data } = await (await createSupabaseServerClient()).from("item_requests")
      .select("id, title, details, wants, budget_cents, needed_from, needed_to, city, postal_prefix, status, categories(slug)").eq("id", id).eq("profile_id", user.id).maybeSingle();
    if (!data || data.status !== "open") notFound();
    initial = {
      id: data.id, title: data.title, details: data.details, category: (data.categories as unknown as { slug: string } | null)?.slug ?? "", wants: data.wants,
      budget: data.budget_cents != null ? String(data.budget_cents / 100) : "", from: data.needed_from ?? "", to: data.needed_to ?? "", city: data.city, postalCode: "",
    };
  }
  return (
    <>
      <header>
        <h1 className="text-3xl font-semibold tracking-tight">{id ? (fr ? "Modifier la demande" : "Edit your request") : fr ? "Demander un article" : "Ask for an item"}</h1>
        <p className="mt-1 text-zinc-600">{fr ? "Dites ce qu'il vous faut. Les gens qui l'ont peuvent vous répondre avec une annonce à louer, à vendre ou à donner."
          : "Say what you need. People who have one can answer with a listing to rent, sell or give away."}</p>
        {id ? <p className="mt-1 text-sm text-zinc-500">{fr ? "Entrez de nouveau votre code postal." : "Enter your postal code again."}</p> : null}
      </header>
      <RequestForm initial={initial} categories={categories} fr={fr} today={todayInMoncton()} />
    </>
  );
}

export default function Page({ searchParams }: { searchParams: SP }) {
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-col gap-6 px-4 pb-28 pt-8 sm:px-6">
      <Suspense fallback={<p className="text-zinc-500">…</p>}><NewRequest searchParams={searchParams} /></Suspense>
    </main>
  );
}
