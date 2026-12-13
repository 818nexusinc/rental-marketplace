import { getCurrentUser } from "@/lib/auth";
import { EXPECTED_SCHEMA_VERSION, schemaBehind } from "@/lib/schema-status";

/** Shown across the dashboards when the database is missing migrations the app needs. */
export async function SchemaBanner() {
  const s = await schemaBehind();
  if (!s.behind) return null;
  const fr = (await getCurrentUser().catch(() => null))?.locale === "fr-CA";
  return (
    <div role="alert" className="mx-4 mt-4 rounded-xl border border-warn/40 bg-warn-soft p-4 text-sm text-ink lg:mx-0">
      <p className="font-semibold">{fr ? "La base de données n'est pas à jour" : "The database is missing recent updates"}</p>
      <p className="mt-1">{fr
        ? `Certaines pages (calendrier, statistiques, équipe, retours, soumissions…) ne peuvent pas s'ouvrir tant que les migrations ne sont pas appliquées. Version de la base : ${s.have ?? "avant 62"}; requise : ${EXPECTED_SCHEMA_VERSION}.`
        : `Some pages (calendar, insights, team, returns, quotes…) can't open until the migrations are applied. Database version: ${s.have ?? "older than 62"}; needed: ${EXPECTED_SCHEMA_VERSION}.`}</p>
      <p className="mt-1 text-zinc-700">{fr ? "Pour l'équipe technique : " : "For the technical team: "}<code className="rounded bg-white px-1">npx supabase db push</code></p>
    </div>
  );
}
