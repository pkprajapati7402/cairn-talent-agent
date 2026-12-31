import { NextRequest, NextResponse } from "next/server";
import { clearAdminCookie } from "@/server/guard/adminAuth";
import { isSameOriginWrite } from "@/server/guard/rateLimit";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  if (!isSameOriginWrite(req)) {
    return NextResponse.json({ error: "Cross-origin write rejected" }, { status: 403 });
  }
  const res = NextResponse.json({ ok: true });
  return clearAdminCookie(res);
}
