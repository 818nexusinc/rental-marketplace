import type { InspectionSet } from "@/modules/booking/inspections";

/** Read-only condition photos (pick-up and return) for an order or a staff review. */
export function InspectionGallery({ set, fr = false }: { set: InspectionSet | undefined; fr?: boolean }) {
  if (!set || (set.customer_receipt.length === 0 && set.return.length === 0)) return null;
  const when = (iso: string) => new Intl.DateTimeFormat(fr ? "fr-CA" : "en-CA", { timeZone: "America/Moncton", dateStyle: "medium", timeStyle: "short" }).format(new Date(iso));
  const stages: [keyof InspectionSet, string][] = [
    ["customer_receipt", fr ? "État à la prise en charge" : "Condition at pick-up"],
    ["return", fr ? "État au retour" : "Condition at return"],
  ];
  return (
    <div className="mt-2 flex flex-col gap-2">
      {stages.filter(([k]) => set[k].length).map(([k, label]) => (
        <div key={k} className="flex flex-col gap-1">
          <span className="text-sm font-medium text-zinc-900">{label}</span>
          <ul className="flex flex-wrap gap-2">
            {set[k].map((p, i) => (
              <li key={i}>
                <a href={p.url} target="_blank" rel="noreferrer" title={`${when(p.capturedAt)} · SHA-256 ${p.sha256.slice(0, 12)}…`}>
                  {/* eslint-disable-next-line @next/next/no-img-element -- short-lived signed URLs from private storage */}
                  <img src={p.url} alt={`${label} ${i + 1}`} className="h-20 w-20 rounded object-cover" />
                </a>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}
