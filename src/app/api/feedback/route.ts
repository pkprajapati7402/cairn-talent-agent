import { NextRequest, NextResponse } from "next/server";
import { recordAnalyticsEvent } from "@/server/db/chatRepo";
import {
  deriveHumanSentiment,
  humanFeedbackSchema,
  recordHumanFeedbackForSession,
} from "@/server/feedback/sentiment";
import { isSameOriginWrite } from "@/server/guard/rateLimit";
import { attachSessionCookie, resolveSession } from "@/server/guard/session";

export const dynamic = "force-dynamic";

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

  const parsed = humanFeedbackSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid feedback payload" },
      { status: 400 },
    );
  }

  try {
    await recordHumanFeedbackForSession(session.sessionId, parsed.data);
    const sentiment = deriveHumanSentiment(parsed.data);
    await recordAnalyticsEvent(session.sessionId, "feedback_submitted", {
      sentiment,
      thumb: parsed.data.thumb ?? null,
      rating: parsed.data.rating ?? null,
    });

    const res = NextResponse.json({
      ok: true,
      sentiment,
      source: "Human Provided",
    });
    if (session.isNew) {
      attachSessionCookie(res, session.token);
    }
    return res;
  } catch {
    return NextResponse.json(
      { error: "Conversation not found for this session" },
      { status: 404 },
    );
  }
}
