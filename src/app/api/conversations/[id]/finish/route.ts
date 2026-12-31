import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { evaluateConversationSentimentOnce } from "@/server/feedback/sentiment";
import { isSameOriginWrite } from "@/server/guard/rateLimit";
import { attachSessionCookie, resolveSession } from "@/server/guard/session";

export const dynamic = "force-dynamic";

const uuidSchema = z.uuid();

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  if (!isSameOriginWrite(req)) {
    return NextResponse.json({ error: "Cross-origin write rejected" }, { status: 403 });
  }

  const { id } = await context.params;
  if (!uuidSchema.safeParse(id).success) {
    return NextResponse.json({ error: "Invalid conversation ID" }, { status: 400 });
  }

  const session = resolveSession(req);
  try {
    const result = await evaluateConversationSentimentOnce({
      conversationId: id,
      sessionId: session.sessionId,
    });
    const res = NextResponse.json({
      ok: true,
      source: "AI Evaluated",
      ...result,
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
