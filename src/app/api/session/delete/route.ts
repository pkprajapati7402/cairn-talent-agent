import { NextRequest, NextResponse } from "next/server";
import { deleteSessionData } from "@/server/db/chatRepo";
import { isSameOriginWrite } from "@/server/guard/rateLimit";
import {
  clearSessionCookie,
  resolveSession,
} from "@/server/guard/session";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  if (!isSameOriginWrite(req)) {
    return NextResponse.json({ error: "Cross-origin write rejected" }, { status: 403 });
  }

  const session = resolveSession(req);
  const deletedConversations = await deleteSessionData(session.sessionId);

  const res = NextResponse.json({
    ok: true,
    deletedConversations,
  });
  clearSessionCookie(res);
  return res;
}
