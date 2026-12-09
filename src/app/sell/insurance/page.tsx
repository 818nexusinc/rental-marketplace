import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { requireUser } from "@/lib/auth";
import { listStoreCertificates, type CertificateRow } from "@/modules/protection/insurance";
import { coverageLabel } from "@/modules/protection/insurance-schema";
import { canManageListings, getActiveStore } from "@/modules/vendors/service";
import { CertificateForm } from "./certificate-form";

export const metadata = { title: "Insurance certificate" };

type SP = Promise<{ store?: string }>;

const day = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString("en-CA", { year: "numeric", month: "short", day: "numeric" });

const STATUS: Record<CertificateRow["review_status"], { label: string; cls: string }> = {
  pending: { label: "Waiting for review", cls: "bg-amber-50 text-amber-900" },
  verified: { label: "Verified", cls: "bg-emerald-50 text-emerald-900" },
  rejected: { label: "Not accepted", cls: "bg-red-50 text-red-900" },
  expired: { label: "Ended", cls: "bg-zinc-100 text-zinc-700" },
};

async function Insurance({ searchParams }: { searchParams: SP }) {
  const user = await requireUser("/sell/insurance");
  const { store: storeId } = await searchParams;
  const active = await getActiveStore(user.id, storeId);
  if (!active) redirect("/sell/onboarding");
  const { store } = active;
  const certificates = await listStoreCertificates(store.id);
  const canUpload = canManageListings(store.role);

  return (
    <div className="flex flex-col gap-8">
      <header className="flex flex-col gap-2">
        <p className="text-sm text-zinc-500"><Link href={`/sell?store=${store.id}`} className="underline">{store.display_name}</Link></p>
        <h1 className="text-3xl font-semibold tracking-tight text-zinc-900">Insurance certificate</h1>
        <p className="text-zinc-700">
          If your store carries business insurance, upload your certificate of insurance. Once our team checks it, your store
          shows an &quot;Insurance certificate verified&quot; badge until the policy ends. Customers see the badge, never the file.
        </p>
        <p className="text-sm text-zinc-500">
          The badge means your business holds a policy. It doesn&apos;t mean each rental is insured, and your policy&apos;s terms
          decide what it covers.
        </p>
      </header>

      {certificates.length > 0 ? (
        <section aria-labelledby="yours" className="flex flex-col gap-3">
          <h2 id="yours" className="text-xl font-semibold text-zinc-900">Your certificates</h2>
          <ul className="flex flex-col gap-2">
            {certificates.map((c) => (
              <li key={c.id} className="flex flex-col gap-1 rounded-xl border border-zinc-200 p-4">
                <div className="flex flex-wrap items-center gap-2">
                  <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${STATUS[c.review_status].cls}`}>{STATUS[c.review_status].label}</span>
                  <span className="font-medium text-zinc-900">{coverageLabel(c.coverage_type)}</span>
                  <span className="text-sm text-zinc-600">{c.insurer_name} · {c.policy_number}</span>
                </div>
                <p className="text-sm text-zinc-600">{day(c.effective_on)} to {day(c.expires_on)}</p>
                {c.review_note ? <p className="rounded bg-zinc-50 p-2 text-sm text-zinc-700">Our team: {c.review_note}</p> : null}
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section aria-labelledby="upload" className="rounded-xl border border-zinc-200 p-5">
        <h2 id="upload" className="mb-4 text-xl font-semibold text-zinc-900">Upload a certificate</h2>
        {canUpload
          ? <CertificateForm organizationId={store.id} defaultName={store.display_name} />
          : <p className="text-zinc-600">Only the store&apos;s owner or a manager can upload certificates.</p>}
      </section>
    </div>
  );
}

export default function InsurancePage(props: { searchParams: SP }) {
  return (
    <main className="mx-auto w-full max-w-2xl px-6 py-10">
      <Suspense fallback={<p className="text-zinc-500">Loading…</p>}><Insurance searchParams={props.searchParams} /></Suspense>
    </main>
  );
}
