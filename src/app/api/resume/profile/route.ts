import { NextRequest, NextResponse } from "next/server";
import {
  getSessionResumeProfile,
  saveSessionResumeProfile,
} from "@/server/db/chatRepo";
import { isSameOriginWrite } from "@/server/guard/rateLimit";
import { attachSessionCookie, resolveSession } from "@/server/guard/session";
import { resumeProfileSchema } from "@/server/resume/profile";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const session = resolveSession(req);
  const saved = await getSessionResumeProfile(session.sessionId);
  const res = NextResponse.json({
    profile: saved?.profile ?? null,
    redactedCount: saved?.redactedCount ?? 0,
    updatedAt: saved?.updatedAt ?? null,
  });
  if (session.isNew) {
    attachSessionCookie(res, session.token);
  }
  return res;
}

export async function PUT(req: NextRequest) {
  if (!isSameOriginWrite(req)) {
    return NextResponse.json({ error: "Cross-origin write rejected" }, { status: 403 });
  }

  const session = resolveSession(req);
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = resumeProfileSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid profile data" },
      { status: 400 },
    );
  }

  const existing = await getSessionResumeProfile(session.sessionId);
  const saved = await saveSessionResumeProfile(
    session.sessionId,
    parsed.data,
    existing?.redactedCount ?? 0,
  );

  const res = NextResponse.json({
    ok: true,
    profile: saved.profile,
    redactedCount: saved.redactedCount,
    updatedAt: saved.updatedAt,
  });
  if (session.isNew) {
    attachSessionCookie(res, session.token);
  }
  return res;
}
