import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  createConversationForSession,
  listConversationsForSession,
} from "@/server/db/chatRepo";
import { isSameOriginWrite } from "@/server/guard/rateLimit";
import { attachSessionCookie, resolveSession } from "@/server/guard/session";

export const dynamic = "force-dynamic";

const createSchema = z.object({
  title: z.string().trim().max(80).optional(),
});

export async function GET(req: NextRequest) {
  const session = resolveSession(req);
  const conversations = await listConversationsForSession(session.sessionId);
  const res = NextResponse.json({ conversations });
  if (session.isNew) {
    attachSessionCookie(res, session.token);
  }
  return res;
}

export async function POST(req: NextRequest) {
  if (!isSameOriginWrite(req)) {
    return NextResponse.json({ error: "Cross-origin write rejected" }, { status: 403 });
  }

  const session = resolveSession(req);
  let body: unknown = {};
  try {
    const text = await req.text();
    body = text ? JSON.parse(text) : {};
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = createSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid conversation payload" },
      { status: 400 },
    );
  }

  const conversation = await createConversationForSession(
    session.sessionId,
    parsed.data.title,
  );
  const res = NextResponse.json({ conversation }, { status: 201 });
  if (session.isNew) {
    attachSessionCookie(res, session.token);
  }
  return res;
}
