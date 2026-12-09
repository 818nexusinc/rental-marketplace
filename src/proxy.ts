import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

/**
 * Refreshes the Supabase session cookie so Server Components see a current session.
 * Authorization is NOT decided here; pages call requireUser() and the database enforces RLS.
 */
export async function proxy(request: NextRequest) {
  const response = NextResponse.next({ request });
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return response;

  const supabase = createServerClient(url, key, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (toSet) => {
        for (const { name, value } of toSet) request.cookies.set(name, value);
        for (const { name, value, options } of toSet) response.cookies.set(name, value, options);
      },
    },
  });
  await supabase.auth.getUser();
  return response;
}

export const config = {
  // Public share pages (/l, /v) and their images don't need a session refresh.
  matcher: ["/((?!_next/static|_next/image|favicon.ico|l/|v/|api/share-events|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)"],
};
