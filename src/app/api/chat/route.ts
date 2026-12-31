import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { runChatTurn } from "@/server/agent/chatAgent";
import {
  createConversationForSession,
  getConversationWithMessages,
  recordAnalyticsEvent,
} from "@/server/db/chatRepo";
import {
  checkSessionAndIpRateLimit,
  getClientIp,
  isSameOriginWrite,
} from "@/server/guard/rateLimit";
import { attachSessionCookie, resolveSession } from "@/server/guard/session";

export const dynamic = "force-dynamic";

const chatBodySchema = z.object({
  conversationId: z.uuid().optional(),
  message: z
    .string()
    .trim()
    .min(1, "Message cannot be empty")
    .max(4000, "Message is too long (max 4000 characters)"),
});

export async function POST(req: NextRequest) {
  if (!isSameOriginWrite(req)) {
    return NextResponse.json({ error: "Cross-origin write rejected" }, { status: 403 });
  }

  const session = resolveSession(req);
  const ip = getClientIp(req);
  const rate = await checkSessionAndIpRateLimit(session.sessionId, ip);
  if (!rate.allowed) {
    return NextResponse.json(
      {
        error: rate.reason ?? "Rate limit exceeded",
        retryAfterSec: rate.retryAfterSec ?? 30,
      },
      {
        status: 429,
        headers: {
          "Retry-After": String(rate.retryAfterSec ?? 30),
        },
      },
    );
  }

  let rawBody: unknown;
  try {
    rawBody = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = chatBodySchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid request" },
      { status: 400 },
    );
  }

  let conversationId = parsed.data.conversationId;
  if (conversationId) {
    const found = await getConversationWithMessages(
      conversationId,
      session.sessionId,
    );
    if (!found) {
      return NextResponse.json(
        { error: "Conversation not found for this session" },
        { status: 404 },
      );
    }
  } else {
    const created = await createConversationForSession(
      session.sessionId,
      parsed.data.message.slice(0, 60),
    );
    conversationId = created.id;
  }

  const result = await runChatTurn({
    sessionId: session.sessionId,
    conversationId,
    message: parsed.data.message,
  });

  await recordAnalyticsEvent(session.sessionId, "chat_sent", {
    category: result.questionCategory,
    route: result.assistantMessage.routeTaken ?? "unknown",
    abstained: result.abstained,
  });

  const res = NextResponse.json({
    conversationId,
    userMessage: result.userMessage,
    assistantMessage: result.assistantMessage,
    questionCategory: result.questionCategory,
    abstained: result.abstained,
    redactedPiiCount: result.redactedPiiCount,
  });
  if (session.isNew) {
    attachSessionCookie(res, session.token);
  }
  return res;
}
