import { Suspense } from "react";
import { buttonClass, inputClass } from "@/components/form";
import { CAN_MODERATE_REVIEWS, hasAny, requireStaff } from "@/modules/admin/staff";
import { pendingDocumentsForStaff } from "@/modules/vendors/documents";
import { serviceKeyProblem } from "@/lib/supabase/admin";
import { SetupProblem } from "../setup-problem";
import { reviewDocumentAction } from "./actions";

export const metadata = { title: "Store documents", robots: { index: false } };

const NOTICES: Record<string, string> = {
  approved: "Verified. The store page shows it.", rejected: "Not accepted. The store sees your note.",
  already_reviewed: "Someone already reviewed that document.", not_allowed: "Your role can't review documents.", failed: "That didn't work.",
};

async function Queue({ searchParams }: { searchParams: Promise<{ notice?: string }> }) {
  const { roles } = await requireStaff("/admin/documents");
  const problem = serviceKeyProblem();
  if (problem) return <SetupProblem detail={problem} />;
  const { notice } = await searchParams;
  const docs = await pendingDocumentsForStaff();
  const can = hasAny(roles, CAN_MODERATE_REVIEWS);
  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-3xl font-semibold tracking-tight">Licences and permits to check</h1>
      <p className="text-zinc-600">Check the file matches the store and isn&apos;t expired. Verifying records that the store holds the document; it isn&apos;t a compliance opinion.</p>
      {notice && NOTICES[notice] ? <p role="status" className="rounded-lg bg-zinc-50 p-3 text-sm">{NOTICES[notice]}</p> : null}
      {docs.length === 0 ? <p className="text-zinc-600">Nothing waiting.</p> : (
        <ul className="flex flex-col gap-4">
          {docs.map((d) => (
            <li key={d.id} className="flex flex-col gap-2 rounded-xl border border-line p-4 text-sm">
              <p><strong>{d.store}</strong> · {d.title} ({d.kind.replace("_", " ")}){d.number ? ` · #${d.number}` : ""}{d.issued_by ? ` · ${d.issued_by}` : ""}{d.expires_on ? ` · expires ${d.expires_on}` : ""}</p>
              {d.url ? <a href={d.url} target="_blank" rel="noreferrer" className="w-fit font-semibold text-rent underline">Open file</a> : <span>File missing</span>}
              {can ? (
                <form action={reviewDocumentAction} className="flex flex-wrap items-end gap-2">
                  <input type="hidden" name="id" value={d.id} />
                  <label className="flex flex-col gap-1">Note for the store (if not accepted)<input name="note" maxLength={500} className={inputClass} /></label>
                  <button type="submit" name="decision" value="approved" className={buttonClass}>Verify</button>
                  <button type="submit" name="decision" value="rejected" className="rounded-lg border border-line px-4 py-2 font-semibold">Not accepted</button>
                </form>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export default function Page({ searchParams }: { searchParams: Promise<{ notice?: string }> }) {
  return <main className="mx-auto w-full max-w-4xl px-6 py-10"><Suspense fallback={<p className="text-zinc-500">Loading…</p>}><Queue searchParams={searchParams} /></Suspense></main>;
}
