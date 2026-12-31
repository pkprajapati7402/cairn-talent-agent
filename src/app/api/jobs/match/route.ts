import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  appendChatMessage,
  createConversationForSession,
  getConversationWithMessages,
  getSessionResumeProfile,
  recordAnalyticsEvent,
} from "@/server/db/chatRepo";
import { isConfiguredValue } from "@/server/env";
import {
  checkSessionAndIpRateLimit,
  getClientIp,
  isSameOriginWrite,
} from "@/server/guard/rateLimit";
import { attachSessionCookie, resolveSession } from "@/server/guard/session";
import {
  callAlumnxJobsMcp,
  McpUnavailableError,
  type DiscoveredMcpTool,
  type RawJobListing,
} from "@/server/jobs/mcpClient";
import { rankJobsForProfile, type ScoredJob } from "@/server/jobs/scoring";

export const dynamic = "force-dynamic";

const matchBodySchema = z.object({
  keyword: z.string().trim().max(120).optional(),
  conversationId: z.uuid().optional(),
  postToChat: z.boolean().optional().default(true),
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
      { status: 429 },
    );
  }

  let rawBody: unknown = {};
  try {
    const text = await req.text();
    rawBody = text ? JSON.parse(text) : {};
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = matchBodySchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid request" },
      { status: 400 },
    );
  }

  const savedProfile = await getSessionResumeProfile(session.sessionId);
  const keyword = parsed.data.keyword;

  if (!savedProfile && !keyword) {
    return NextResponse.json(
      {
        error:
          "Upload a resume (or try the sample resume) or enter a job keyword first.",
      },
      { status: 400 },
    );
  }

  if (!isConfiguredValue(process.env.ALUMNX_MCP_URL)) {
    return NextResponse.json(
      {
        error:
          "Alumnx Jobs MCP link (ALUMNX_MCP_URL) is not configured yet. Add your personal MCP link in .env.local to fetch live jobs.",
        mcpStatus: "unconfigured",
        jobs: [],
      },
      { status: 503 },
    );
  }

  try {
    const collectedJobs: RawJobListing[] = [];
    let discoveredTools: DiscoveredMcpTool[] = [];

    if (savedProfile) {
      const byResume = await callAlumnxJobsMcp({
        toolName: "search_jobs_by_resume",
        profile: savedProfile.profile,
      });
      collectedJobs.push(...byResume.jobs);
      discoveredTools = byResume.discoveredTools;
    }

    if (keyword) {
      const byKw = await callAlumnxJobsMcp({
        toolName: "search_jobs_by_keyword",
        keyword,
      });
      collectedJobs.push(...byKw.jobs);
      if (discoveredTools.length === 0) {
        discoveredTools = byKw.discoveredTools;
      }
    }

    const scoringProfile = savedProfile?.profile ?? {
      skills: keyword ? keyword.split(/\s+/).filter((w) => w.length >= 2) : [],
      yearsExperience: null,
      experienceLevel: "early" as const,
      roles: keyword ? [keyword] : ["Software Engineer"],
      education: [],
      domains: [],
      summary: keyword ?? "",
    };

    const rankedJobs: ScoredJob[] = rankJobsForProfile(collectedJobs, scoringProfile);
    await recordAnalyticsEvent(session.sessionId, "jobs_matched", {
      count: rankedJobs.length,
      usedKeyword: Boolean(keyword),
      usedResume: Boolean(savedProfile),
    });

    let conversationId = parsed.data.conversationId;
    let assistantMessage = null;

    if (parsed.data.postToChat) {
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
          keyword ? `Jobs: ${keyword}` : "Resume job matches",
        );
        conversationId = created.id;
      }

      const summaryText =
        rankedJobs.length > 0
          ? `Found **${rankedJobs.length}** matching role${
              rankedJobs.length === 1 ? "" : "s"
            } on Alumnx Jobs, ranked by your skill and role fit:`
          : "I queried Alumnx Jobs via MCP, and no matching roles were returned for that profile/keyword right now. Try broadening your skills or searching a specific keyword at https://alumnx.com/jobs.";

      assistantMessage = await appendChatMessage({
        conversationId,
        sessionId: session.sessionId,
        role: "assistant",
        content: summaryText,
        status: "answered",
        routeTaken: "mcp_jobs",
        jobs: rankedJobs.slice(0, 8),
        verifierStatus: "pass",
        verifierNotes: `Discovered ${discoveredTools.length} allowlisted MCP tool(s); ranked ${rankedJobs.length} jobs`,
        tokensUsed: {
          inputTokens: 0,
          outputTokens: 0,
          thoughtsTokens: 0,
          totalTokens: 0,
        },
        latencyMs: 0,
        questionCategory: "resume_and_jobs",
      });
    }

    const res = NextResponse.json({
      ok: true,
      mcpStatus: "ok",
      discoveredTools: discoveredTools.map((t) => ({
        name: t.name,
        description: t.description,
      })),
      jobs: rankedJobs,
      conversationId,
      assistantMessage,
    });
    if (session.isNew) {
      attachSessionCookie(res, session.token);
    }
    return res;
  } catch (err) {
    const message =
      err instanceof McpUnavailableError
        ? err.message
        : "Alumnx Jobs MCP server is currently unavailable. Please try again shortly.";
    return NextResponse.json(
      {
        error: message,
        mcpStatus: "unavailable",
        jobs: [],
      },
      { status: 503 },
    );
  }
}
