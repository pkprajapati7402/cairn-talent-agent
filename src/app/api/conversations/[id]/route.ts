import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getConversationWithMessages } from "@/server/db/chatRepo";
import { attachSessionCookie, resolveSession } from "@/server/guard/session";

export const dynamic = "force-dynamic";

const uuidSchema = z.uuid();

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  if (!uuidSchema.safeParse(id).success) {
    return NextResponse.json({ error: "Invalid conversation ID" }, { status: 400 });
  }

  const session = resolveSession(req);
  const data = await getConversationWithMessages(id, session.sessionId);
  if (!data) {
    const notFound = NextResponse.json(
      { error: "Conversation not found" },
      { status: 404 },
    );
    if (session.isNew) {
      attachSessionCookie(notFound, session.token);
    }
    return notFound;
  }

  const res = NextResponse.json(data);
  if (session.isNew) {
    attachSessionCookie(res, session.token);
  }
  return res;
}
