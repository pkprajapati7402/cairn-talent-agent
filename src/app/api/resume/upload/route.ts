import path from "node:path";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  appendChatMessage,
  createConversationForSession,
  getConversationWithMessages,
  recordAnalyticsEvent,
  saveSessionResumeProfile,
} from "@/server/db/chatRepo";
import {
  checkSessionAndIpRateLimit,
  getClientIp,
  isSameOriginWrite,
} from "@/server/guard/rateLimit";
import { attachSessionCookie, resolveSession } from "@/server/guard/session";
import {
  MAX_RESUME_BYTES,
  parseResumeBuffer,
  ResumeParseError,
} from "@/server/resume/parse";
import {
  extractResumeProfile,
  redactResumeText,
} from "@/server/resume/profile";

export const dynamic = "force-dynamic";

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
      { status: 429 },
    );
  }

  let formData: FormData;
  try {
    formData = await req.formData();
  } catch {
    return NextResponse.json(
      { error: "Expected multipart/form-data upload" },
      { status: 400 },
    );
  }

  const file = formData.get("file");
  const rawConvId = formData.get("conversationId");
  const requestedConvId =
    typeof rawConvId === "string" && z.uuid().safeParse(rawConvId).success
      ? rawConvId
      : undefined;

  if (!file || !(file instanceof Blob)) {
    return NextResponse.json(
      { error: "No resume file was provided." },
      { status: 400 },
    );
  }

  if (file.size === 0) {
    return NextResponse.json(
      { error: "Uploaded file is empty." },
      { status: 400 },
    );
  }

  if (file.size > MAX_RESUME_BYTES) {
    return NextResponse.json(
      { error: "Resume exceeds the 4 MB maximum upload size." },
      { status: 413 },
    );
  }

  try {
    const buffer = Buffer.from(await file.arrayBuffer());
    const parsed = await parseResumeBuffer(buffer);
    const redaction = redactResumeText(parsed.text);
    const profile = await extractResumeProfile(redaction.redactedText, {
      isSample: false,
    });

    await saveSessionResumeProfile(
      session.sessionId,
      profile,
      redaction.redactedCount,
    );
    await recordAnalyticsEvent(session.sessionId, "resume_uploaded", {
      format: parsed.format,
      skillCount: profile.skills.length,
    });

    const rawFileName =
      "name" in file && typeof file.name === "string"
        ? path.basename(file.name)
        : `Resume.${parsed.format}`;
    const safeFileName = rawFileName.includes("@")
      ? `Resume.${parsed.format}`
      : rawFileName.slice(0, 60);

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
        `Resume: ${safeFileName}`,
      );
      conversationId = created.id;
    }

    const userMessage = await appendChatMessage({
      conversationId,
      sessionId: session.sessionId,
      role: "user",
      content: `Uploaded ${safeFileName}`,
      status: "answered",
      attachment: {
        name: safeFileName,
        format: parsed.format,
        sizeBytes: parsed.byteSize,
        isSample: false,
      },
      questionCategory: "resume_and_jobs",
    });

    const res = NextResponse.json({
      ok: true,
      conversationId,
      userMessage,
      format: parsed.format,
      pageCount: parsed.pageCount ?? null,
      redactedCount: redaction.redactedCount,
      redactedCategories: redaction.categories,
      profile,
      notice:
        "Personal data was redacted before analysis. Resume skills are processed by Gemini through the Alumnx relay and may be logged.",
    });
    if (session.isNew) {
      attachSessionCookie(res, session.token);
    }
    return res;
  } catch (err) {
    if (err instanceof ResumeParseError) {
      return NextResponse.json(
        { error: err.message, code: err.code },
        { status: 400 },
      );
    }
    return NextResponse.json(
      { error: "Failed to parse resume file. Please upload a valid PDF or DOCX." },
      { status: 400 },
    );
  }
}
