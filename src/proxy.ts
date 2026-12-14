import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { LANG_COOKIE } from "@/modules/sharing/format";

/**
 * Refreshes the Supabase session cookie so Server Components see a current session.
 * Authorization is NOT decided here; pages call requireUser() and the database enforces RLS.
 */
export async function proxy(request: NextRequest) {
  // A link with ?lang=fr or ?lang=en sets the language for the whole page (header and footer
  // included) and is remembered, like the language switch.
  const lang = request.nextUrl.searchParams.get("lang");
  const langCookie = lang === "fr" || lang === "en" ? lang : null;
  if (langCookie && request.cookies.get(LANG_COOKIE)?.value !== langCookie) request.cookies.set(LANG_COOKIE, langCookie);
  const response = NextResponse.next({ request });
  if (langCookie) {
    response.cookies.set(LANG_COOKIE, langCookie, { path: "/", maxAge: 60 * 60 * 24 * 365, sameSite: "lax", httpOnly: true, secure: process.env.NODE_ENV === "production" });
  }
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
