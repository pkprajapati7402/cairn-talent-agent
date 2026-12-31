import { describe, expect, it, vi } from "vitest";
import { clearAnswerCache, runChatTurn } from "@/server/agent/chatAgent";
import { getDashboardAnalytics } from "@/server/db/analyticsRepo";
import {
  appendChatMessage,
  createConversationForSession,
  recordAnalyticsEvent,
  recordKbGap,
  resetMemoryStoreForTests,
} from "@/server/db/chatRepo";
import { rankJobsForProfile } from "@/server/jobs/scoring";
import { runDefaultKbAudit } from "@/server/kb/audit";
import {
  approveGapAddendum,
  listGroupedGapsAndAddenda,
  resetAddendaForTests,
} from "@/server/kb/gaps";
import { hybridSearchKb } from "@/server/kb/search";
import { matchSkillToAlumnxProgramme } from "@/server/kb/skillToProgramme";
import {
  getBudgetGovernorStatus,
  markRelayRateLimited,
  resetBudgetGovernorForTests,
} from "@/server/llm/budgetGovernor";
import { createLlmClient } from "@/server/llm/client";
import {
  extractResumeProfileDeterministic,
  redactResumeText,
} from "@/server/resume/profile";
import { SAMPLE_FICTIONAL_RESUME_TEXT } from "@/server/resume/sampleResume";

describe("Phase 5.1: Gap and conflict desk + KB audit", () => {
  it("audits dates, fees, and durations across KB and guide and flags conflicts explicitly", () => {
    const report = runDefaultKbAudit();
    expect(report.facts.length).toBeGreaterThan(10);
    expect(report.conflicts.some((c) => c.topic === "AI FDE Accelerator" && c.kind === "duration")).toBe(
      true,
    );
  });

  it("groups unanswered and thumbs-down questions, approves addendum, and reruns golden tests", async () => {
    resetMemoryStoreForTests();
    resetAddendaForTests();

    await recordKbGap({
      question: "Do Accelerator learners get a certificate on completion?",
      reason: "Unanswered",
    });
    const conv = await createConversationForSession("sess-gap-1");
    await appendChatMessage({
      conversationId: conv.id,
      sessionId: "sess-gap-1",
      role: "user",
      content: "What certificate do Accelerator learners get?",
      status: "answered",
    });
    const badAssistant = await appendChatMessage({
      conversationId: conv.id,
      sessionId: "sess-gap-1",
      role: "assistant",
      content: "Not sure.",
      status: "answered",
    });
    badAssistant.feedbackThumb = "down";

    const before = await listGroupedGapsAndAddenda();
    expect(before.groups.length).toBeGreaterThanOrEqual(1);

    const approved = await approveGapAddendum({
      question: "Do Accelerator learners get a certificate on completion?",
      answer:
        "Yes, Section 3.1 lists Saturday sessions and the AI agent project, with certificate.",
      gapIds: before.groups[0]?.gapIds,
    });

    expect(approved.chunk.section).toMatch(/^admin addendum, \d{4}-\d{2}-\d{2}$/);
    expect(approved.golden.totalCases).toBe(20);
    expect(approved.golden.retrievalPassed).toBe(20);
    expect(approved.golden.addendumRetrieved).toBe(true);

    const hits = await hybridSearchKb(
      "certificate on completion Accelerator learners",
      { topK: 4, useEmbeddings: false },
    );
    expect(hits.some((h) => h.chunk.id === approved.chunk.id)).toBe(true);
  });
});

describe("Phase 5.2: What-if job ranking (pure browser simulation)", () => {
  it("re-ranks jobs when simulating a missing skill without mutating the saved profile", () => {
    const profile = extractResumeProfileDeterministic(
      redactResumeText(SAMPLE_FICTIONAL_RESUME_TEXT).redactedText,
      true,
    );
    const originalSkillsSnapshot = [...profile.skills];

    const jobs = [
      {
        id: "j-k8s",
        title: "Platform AI Engineer",
        company: "CloudCo",
        location: "Remote",
        skills: ["Python", "Kubernetes", "Docker"],
        description: "Deploy AI services on Kubernetes.",
        url: "https://alumnx.com/jobs/j-k8s",
        sourceTool: "search_jobs_by_resume" as const,
      },
      {
        id: "j-web",
        title: "Frontend React Developer",
        company: "WebCo",
        location: "Remote",
        skills: ["React", "TypeScript"],
        description: "Build React interfaces.",
        url: "https://alumnx.com/jobs/j-web",
        sourceTool: "search_jobs_by_resume" as const,
      },
    ];

    const baseRanked = rankJobsForProfile(jobs, profile);
    const baseK8s = baseRanked.find((j) => j.id === "j-k8s")!;
    expect(baseK8s.missingSkills).toContain("Kubernetes");

    const simProfile = {
      ...profile,
      skills: [...profile.skills, "Kubernetes"],
    };
    const simRanked = rankJobsForProfile(jobs, simProfile);
    const simK8s = simRanked.find((j) => j.id === "j-k8s")!;

    expect(simK8s.score).toBeGreaterThan(baseK8s.score);
    expect(simK8s.missingSkills).not.toContain("Kubernetes");
    expect(profile.skills).toEqual(originalSkillsSnapshot);
  });
});

describe("Phase 5.3: Skill gap to Alumnx programme & dashboard funnel", () => {
  it("matches only skills literally present in KB programme sections and returns null otherwise", async () => {
    const ragMatch = matchSkillToAlumnxProgramme("RAG");
    expect(ragMatch).not.toBeNull();
    expect(ragMatch?.programmeName).toBe("AI FDE Accelerator");
    expect(ragMatch?.quote.toLowerCase()).toContain("rag");

    const mcpMatch = matchSkillToAlumnxProgramme("MCP");
    expect(mcpMatch).not.toBeNull();

    // Skill absent from Alumnx KB programmes -> NO suggestion
    expect(matchSkillToAlumnxProgramme("Rust")).toBeNull();
    expect(matchSkillToAlumnxProgramme("SAP ABAP")).toBeNull();

    resetMemoryStoreForTests();
    await recordAnalyticsEvent("s1", "resume_uploaded");
    await recordAnalyticsEvent("s1", "jobs_matched");
    await recordAnalyticsEvent("s1", "gap_viewed");
    await recordAnalyticsEvent("s1", "programme_viewed");

    const dash = await getDashboardAnalytics();
    expect(dash.funnel).toEqual({
      resumeLoaded: 1,
      jobsShown: 1,
      gapViewed: 1,
      programmeViewed: 1,
    });
  });
});

describe("Phase 5.4: Budget governor & limited mode", () => {
  it("switches to conserve below 20% and limited mode at $0 or on 429 cooldown", async () => {
    resetBudgetGovernorForTests();

    const conserve = await getBudgetGovernorStatus({
      relayUsageOverride: {
        ok: true,
        status: 200,
        raw: {},
        remainingUsd: 0.08,
        spentUsd: 0.47,
        limitUsd: 0.55,
        checkedAt: new Date().toISOString(),
      },
      dailySpendOverride: 0.01,
      dailyBudgetOverride: 0.1,
    });
    expect(conserve.mode).toBe("conserve");
    expect(conserve.skipAiSentiment).toBe(true);
    expect(conserve.cacheFirst).toBe(true);

    const exhausted = await getBudgetGovernorStatus({
      relayUsageOverride: {
        ok: true,
        status: 200,
        raw: {},
        remainingUsd: 0,
        spentUsd: 0.55,
        limitUsd: 0.55,
        checkedAt: new Date().toISOString(),
      },
      dailySpendOverride: 0.01,
      dailyBudgetOverride: 0.1,
    });
    expect(exhausted.mode).toBe("limited");

    markRelayRateLimited(30_000, 1_000_000);
    const rateLimited = await getBudgetGovernorStatus({ nowMs: 1_005_000 });
    expect(rateLimited.mode).toBe("limited");
    resetBudgetGovernorForTests();

    // In limited mode, chatAgent quotes best KB passage with 0 model calls
    resetMemoryStoreForTests();
    clearAnswerCache();
    const conv = await createConversationForSession("sess-gov-1");
    const generateContent = vi.fn();
    const mockClient = createLlmClient({
      apiKey: "test",
      baseUrl: "https://fde-talent-hunt-geminikeys.onrender.com",
      defaultModel: "gemini-3.5-flash-lite",
      defaultEmbeddingModel: "gemini-embedding-001",
      dailyBudgetUsd: 0.1,
      log: () => {},
      backend: { models: { generateContent, embedContent: vi.fn() } },
    });

    const turn = await runChatTurn({
      sessionId: "sess-gov-1",
      conversationId: conv.id,
      message: "What is the AI FDE Accelerator fee?",
      llmClient: mockClient,
      budgetStatusOverride: exhausted,
    });

    expect(generateContent).not.toHaveBeenCalled();
    expect(turn.assistantMessage.routeTaken).toBe("kb_fallback");
    expect(turn.assistantMessage.content.toLowerCase()).toContain("limited mode");
    expect(turn.assistantMessage.sources?.length).toBeGreaterThan(0);
  });
});
