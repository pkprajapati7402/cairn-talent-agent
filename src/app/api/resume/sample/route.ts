import { NextRequest, NextResponse } from "next/server";
import {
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

export async function POST(req: NextRequest) {
  if (!isSameOriginWrite(req)) {
    return NextResponse.json({ error: "Cross-origin write rejected" }, { status: 403 });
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

  const res = NextResponse.json({
    ok: true,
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
