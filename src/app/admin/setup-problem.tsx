import { staffFr } from "@/lib/staff-lang";

/** Shown to staff when the server can't reach the database with the service key. */
export async function SetupProblem({ detail }: { detail: string }) {
  const fr = await staffFr();
  return (
    <div role="alert" className="flex flex-col gap-3 rounded-xl border border-red-200 bg-red-50 p-6 text-red-900">
      <h1 className="text-xl font-semibold">{fr ? "L'écran du personnel n'est pas encore configuré sur ce déploiement" : "The staff screen isn't set up on this deployment yet"}</h1>
      <p>{detail}</p>
      <p className="text-sm">
        {fr
          ? "Solution : dans Supabase, ouvrez Project Settings, puis API Keys, et copiez la clé service_role (ou secrète). Dans Vercel, ouvrez Settings, puis Environment Variables, réglez SUPABASE_SERVICE_ROLE_KEY à cette clé pour Production et Preview, puis redéployez."
          : "Fix: in Supabase, open Project Settings, then API Keys, and copy the service_role (or secret) key. In Vercel, open Settings, then Environment Variables, set SUPABASE_SERVICE_ROLE_KEY to that key for Production and Preview, then redeploy."}
      </p>
    </div>
  );
}
