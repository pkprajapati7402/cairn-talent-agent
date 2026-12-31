import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { recordAnalyticsEvent } from "@/server/db/chatRepo";
import { isSameOriginWrite } from "@/server/guard/rateLimit";
import { attachSessionCookie, resolveSession } from "@/server/guard/session";

export const dynamic = "force-dynamic";

const eventSchema = z.object({
  eventType: z.enum(["gap_viewed", "programme_viewed", "message_info_opened"]),
  metadata: z.record(z.string(), z.unknown()).optional(),
});

export async function POST(req: NextRequest) {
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

  const parsed = eventSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid event payload" }, { status: 400 });
  }

  await recordAnalyticsEvent(
    session.sessionId,
    parsed.data.eventType,
    parsed.data.metadata ?? {},
  );

  const res = NextResponse.json({ ok: true });
  if (session.isNew) {
    attachSessionCookie(res, session.token);
  }
  return res;
}
