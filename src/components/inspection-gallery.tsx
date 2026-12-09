import type { InspectionSet, PhotoParty } from "@/modules/booking/inspections";

/**
 * Read-only condition photos (pick-up and return) for an order or a staff review, grouped by
 * stage and by who took them. `only` limits it to one side (e.g. the other side's photos).
 */
export function InspectionGallery({ set, fr = false, only }: { set: InspectionSet | undefined; fr?: boolean; only?: PhotoParty }) {
  if (!set) return null;
  const when = (iso: string) => new Intl.DateTimeFormat(fr ? "fr-CA" : "en-CA", { timeZone: "America/Moncton", dateStyle: "medium", timeStyle: "short" }).format(new Date(iso));
  const stageLabel = { customer_receipt: fr ? "À la prise en charge" : "At pick-up", return: fr ? "Au retour" : "At return" };
  const partyLabel = { store: fr ? "photos de la boutique" : "store's photos", renter: fr ? "photos du locataire" : "renter's photos" };
  const groups = (["customer_receipt", "return"] as const).flatMap((stage) =>
    (["store", "renter"] as const).filter((party) => !only || party === only).map((party) => ({
      key: `${stage}-${party}`, label: `${stageLabel[stage]}: ${partyLabel[party]}`, photos: set[stage].filter((p) => p.takenBy === party),
    })))
    .filter((g) => g.photos.length);
  if (groups.length === 0) return null;
  return (
    <div className="mt-2 flex flex-col gap-2">
      {groups.map((g) => (
        <div key={g.key} className="flex flex-col gap-1">
          <span className="text-sm font-medium text-zinc-900">{g.label}</span>
          <ul className="flex flex-wrap gap-2">
            {g.photos.map((p, i) => (
              <li key={i}>
                <a href={p.url} target="_blank" rel="noreferrer" title={`${when(p.capturedAt)} · SHA-256 ${p.sha256.slice(0, 12)}…`}>
                  {/* eslint-disable-next-line @next/next/no-img-element -- short-lived signed URLs from private storage */}
                  <img src={p.url} alt={`${g.label} ${i + 1}`} className="h-20 w-20 rounded object-cover" />
                </a>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}
