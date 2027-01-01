import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  appendChatMessage,
  createConversationForSession,
  getConversationWithMessages,
  recordAnalyticsEvent,
  saveSessionResumeProfile,
} from "@/server/db/chatRepo";
import { isSameOriginWrite } from "@/server/guard/rateLimit";
import { attachSessionCookie, resolveSession } from "@/server/guard/session";
import {
  extractResumeProfileDeterministic,
  redactResumeText,
} from "@/server/resume/profile";
import { SAMPLE_FICTIONAL_RESUME_TEXT } from "@/server/resume/sampleResume";

export const dynamic = "force-dynamic";

const sampleBodySchema = z.object({
  conversationId: z.uuid().optional(),
});

export async function POST(req: NextRequest) {
  if (!isSameOriginWrite(req)) {
    return NextResponse.json({ error: "Cross-origin write rejected" }, { status: 403 });
  }

  let requestedConvId: string | undefined;
  try {
    const raw = await req.text();
    if (raw) {
      const parsed = sampleBodySchema.safeParse(JSON.parse(raw));
      if (parsed.success) requestedConvId = parsed.data.conversationId;
    }
  } catch {
    // optional body
  }

  const session = resolveSession(req);
  const redaction = redactResumeText(SAMPLE_FICTIONAL_RESUME_TEXT);
  const profile = extractResumeProfileDeterministic(redaction.redactedText, true);

  await saveSessionResumeProfile(
    session.sessionId,
    profile,
    redaction.redactedCount,
  );
  await recordAnalyticsEvent(session.sessionId, "sample_resume_loaded", {
    skillCount: profile.skills.length,
  });

  let conversationId = requestedConvId;
  if (conversationId) {
    const found = await getConversationWithMessages(
      conversationId,
      session.sessionId,
    );
    if (!found) conversationId = undefined;
  }
  if (!conversationId) {
    const created = await createConversationForSession(
      session.sessionId,
      "Sample Resume Review",
    );
    conversationId = created.id;
  }

  const userMessage = await appendChatMessage({
    conversationId,
    sessionId: session.sessionId,
    role: "user",
    content: "Uploaded Sample_Resume.pdf",
    status: "answered",
    attachment: {
      name: "Sample_Resume.pdf",
      format: "pdf",
      sizeBytes: SAMPLE_FICTIONAL_RESUME_TEXT.length,
      isSample: true,
    },
    questionCategory: "resume_and_jobs",
  });

  const res = NextResponse.json({
    ok: true,
    conversationId,
    userMessage,
    isSample: true,
    redactedCount: redaction.redactedCount,
    redactedCategories: redaction.categories,
    profile,
  });
  if (session.isNew) {
    attachSessionCookie(res, session.token);
  }
  return res;
}
