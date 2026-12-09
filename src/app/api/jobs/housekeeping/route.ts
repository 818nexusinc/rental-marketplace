import { NextResponse, type NextRequest } from "next/server";
import { checkJobAuth } from "@/modules/jobs/auth";
import { runHousekeeping } from "@/modules/jobs/run";

/** Called by the Vercel schedule in vercel.json. Off until CRON_SECRET is set (Vercel sends it as a Bearer token). */
export async function GET(request: NextRequest) {
  const auth = checkJobAuth(request.headers.get("authorization"), process.env.CRON_SECRET);
  if (auth === "not_configured") return NextResponse.json({ error: "scheduled jobs are not configured" }, { status: 503 });
  if (auth === "unauthorized") return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const out = await runHousekeeping();
  return NextResponse.json(out, { status: out.ok ? 200 : 500 });
}
