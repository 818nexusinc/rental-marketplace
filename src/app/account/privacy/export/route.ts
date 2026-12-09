import { getCurrentUser } from "@/lib/auth";
import { buildDataExport } from "@/modules/privacy/export";
import { exportFilename } from "@/modules/privacy/schema";

/** "Download my data": a JSON file with everything tied to the signed-in account. */
export async function GET(request: Request) {
  const user = await getCurrentUser();
  if (!user) return Response.redirect(new URL("/sign-in?next=/account/privacy", request.url), 303);
  try {
    const r = await buildDataExport({ id: user.id, email: user.email });
    if (!r.ok) return Response.redirect(new URL(`/account/privacy?error=${r.error}`, request.url), 303);
    return new Response(JSON.stringify(r.data, null, 2), {
      headers: {
        "content-type": "application/json; charset=utf-8",
        "content-disposition": `attachment; filename="${exportFilename()}"`,
        "cache-control": "no-store",
      },
    });
  } catch (e) {
    console.error("data export failed", e);
    return Response.redirect(new URL("/account/privacy?error=failed", request.url), 303);
  }
}
