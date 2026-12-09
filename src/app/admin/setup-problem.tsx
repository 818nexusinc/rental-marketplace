/** Shown to staff when the server can't reach the database with the service key. */
export function SetupProblem({ detail }: { detail: string }) {
  return (
    <div role="alert" className="flex flex-col gap-3 rounded-xl border border-red-200 bg-red-50 p-6 text-red-900">
      <h1 className="text-xl font-semibold">The staff screen isn&apos;t set up on this deployment yet</h1>
      <p>{detail}</p>
      <p className="text-sm">
        Fix: in Supabase, open Project Settings, then API Keys, and copy the service_role (or secret) key. In Vercel, open
        Settings, then Environment Variables, set SUPABASE_SERVICE_ROLE_KEY to that key for Production and Preview, then redeploy.
      </p>
    </div>
  );
}
