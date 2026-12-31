import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  attachAdminCookie,
  checkAdminLoginRateLimit,
  createAdminToken,
  verifyAdminPassword,
} from "@/server/guard/adminAuth";
import { getClientIp, isSameOriginWrite } from "@/server/guard/rateLimit";

export const dynamic = "force-dynamic";

const loginSchema = z.object({
  password: z.string().min(1, "Password is required"),
});

export async function POST(req: NextRequest) {
  if (!isSameOriginWrite(req)) {
    return NextResponse.json({ error: "Cross-origin write rejected" }, { status: 403 });
  }

  const ip = getClientIp(req);
  const rate = await checkAdminLoginRateLimit(ip);
  if (!rate.allowed) {
    return NextResponse.json(
      {
        error: `Too many login attempts. Retry after ${rate.retryAfterSec ?? 60}s.`,
      },
      { status: 429 },
    );
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = loginSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Password required" },
      { status: 400 },
    );
  }

  if (!verifyAdminPassword(parsed.data.password)) {
    return NextResponse.json({ error: "Invalid admin password" }, { status: 401 });
  }

  const token = createAdminToken();
  const res = NextResponse.json({ ok: true });
  return attachAdminCookie(res, token);
}
