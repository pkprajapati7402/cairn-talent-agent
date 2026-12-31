import { NextRequest, NextResponse } from "next/server";
import { listUnevaluatedConversationsForAdmin } from "@/server/db/chatRepo";
import { evaluateConversationSentimentOnce } from "@/server/feedback/sentiment";
import { isAdminRequest } from "@/server/guard/adminAuth";
import { isSameOriginWrite } from "@/server/guard/rateLimit";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  if (!isSameOriginWrite(req)) {
    return NextResponse.json({ error: "Cross-origin write rejected" }, { status: 403 });
  }
  if (!isAdminRequest(req)) {
    return NextResponse.json({ error: "Admin authentication required" }, { status: 401 });
  }

  const pending = await listUnevaluatedConversationsForAdmin(10);
  let evaluatedCount = 0;

  for (const conv of pending) {
    const res = await evaluateConversationSentimentOnce({
      conversationId: conv.id,
      sessionId: conv.sessionId,
    });
    if (res.evaluated) evaluatedCount++;
  }

  return NextResponse.json({
    ok: true,
    checked: pending.length,
    evaluated: evaluatedCount,
  });
}
