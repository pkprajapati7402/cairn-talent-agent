import { describe, expect, it, vi } from "vitest";
import type { GenerateContentResponse } from "@google/genai";
import {
  getDashboardAnalytics,
  getRedactedAdminConversationDetail,
} from "@/server/db/analyticsRepo";
import {
  appendChatMessage,
  createConversationForSession,
  getMemoryStore,
  persistLlmTrace,
  recordAnalyticsEvent,
  resetMemoryStoreForTests,
} from "@/server/db/chatRepo";
import {
  evaluateConversationSentimentOnce,
  recordHumanFeedbackForSession,
} from "@/server/feedback/sentiment";
import {
  checkAdminLoginRateLimit,
  createAdminToken,
  resetAdminLoginRateLimitersForTests,
  verifyAdminPassword,
  verifyAdminToken,
} from "@/server/guard/adminAuth";
import { createLlmClient } from "@/server/llm/client";

describe("Phase 4: Human Provided vs AI Evaluated sentiment (never overwritten)", () => {
  it("stores human feedback and AI sentiment in separate columns and runs at most 1 AI call per finished conversation", async () => {
    resetMemoryStoreForTests();
    const conv = await createConversationForSession(
      "sess-fb-1",
      "My email is jane@example.com about Accelerator fees",
    );
    await appendChatMessage({
      conversationId: conv.id,
      sessionId: "sess-fb-1",
      role: "user",
      content: "What is the Accelerator fee?",
      status: "answered",
      questionCategory: "programs_and_fees",
    });
    const assistantMsg = await appendChatMessage({
      conversationId: conv.id,
      sessionId: "sess-fb-1",
      role: "assistant",
      content: "AI FDE Accelerator (Standard) is ₹20,060 incl. GST.",
      status: "answered",
      routeTaken: "rag_single_call",
    });

    // 1. Human submits explicit feedback ("not_happy" / thumbs down / rating 2)
    await recordHumanFeedbackForSession("sess-fb-1", {
      conversationId: conv.id,
      messageId: assistantMsg.id,
      sentiment: "not_happy",
      thumb: "down",
      rating: 2,
    });

    // 2. One batched AI sentiment call runs when conversation finishes (returns "happy")
    const generateContent = vi.fn(async () => {
      return {
        text: JSON.stringify({
          sentiment: "happy",
          confidence: 0.91,
          reason: "Clear and accurate fee answer provided.",
        }),
        usageMetadata: {
          promptTokenCount: 120,
          candidatesTokenCount: 30,
          totalTokenCount: 150,
        },
      } as unknown as GenerateContentResponse;
    });

    const mockClient = createLlmClient({
      apiKey: "test-key",
      baseUrl: "https://fde-talent-hunt-geminikeys.onrender.com",
      defaultModel: "gemini-3.5-flash-lite",
      defaultEmbeddingModel: "gemini-embedding-001",
      dailyBudgetUsd: 0.1,
      log: () => {},
      traceSink: persistLlmTrace,
      backend: {
        models: { generateContent, embedContent: vi.fn() },
      },
    });

    const firstEval = await evaluateConversationSentimentOnce({
      conversationId: conv.id,
      sessionId: "sess-fb-1",
      llmClient: mockClient,
    });
    expect(firstEval.evaluated).toBe(true);
    expect(firstEval.aiSentiment).toBe("happy");
    expect(generateContent).toHaveBeenCalledTimes(1);

    // Second finish call MUST NOT invoke LLM again
    const secondEval = await evaluateConversationSentimentOnce({
      conversationId: conv.id,
      sessionId: "sess-fb-1",
      llmClient: mockClient,
    });
    expect(secondEval.evaluated).toBe(false);
    expect(secondEval.alreadyEvaluated).toBe(true);
    expect(generateContent).toHaveBeenCalledTimes(1);

    // Verify neither column overwrote the other
    const stored = getMemoryStore().conversations.get(conv.id)!;
    expect(stored.userSentiment).toBe("not_happy");
    expect(stored.aiSentiment).toBe("happy");

    // 3. Updating human feedback afterwards still preserves AI Evaluated sentiment
    await recordHumanFeedbackForSession("sess-fb-1", {
      conversationId: conv.id,
      messageId: assistantMsg.id,
      sentiment: "neutral",
      rating: 3,
    });
    expect(stored.userSentiment).toBe("neutral");
    expect(stored.aiSentiment).toBe("happy");
  });
});

describe("Phase 4: Admin auth and dashboard analytics aggregation", () => {
  it("verifies admin password, signed tokens, and login rate limit", async () => {
    process.env.ADMIN_PASSWORD = "correct-horse-battery";
    expect(verifyAdminPassword("correct-horse-battery")).toBe(true);
    expect(verifyAdminPassword("wrong-password")).toBe(false);

    const token = createAdminToken(1_000_000, "secret-key-0123456789abcdef");
    expect(verifyAdminToken(token, 1_000_500, "secret-key-0123456789abcdef")).toBe(true);
    expect(verifyAdminToken(`${token}x`, 1_000_500, "secret-key-0123456789abcdef")).toBe(false);
    expect(
      verifyAdminToken(token, 1_000_000 + 1000 * 60 * 60 * 25, "secret-key-0123456789abcdef"),
    ).toBe(false);

    resetAdminLoginRateLimitersForTests();
    for (let i = 0; i < 10; i++) {
      const r = await checkAdminLoginRateLimit("10.0.0.1");
      expect(r.allowed).toBe(true);
    }
    const blocked = await checkAdminLoginRateLimit("10.0.0.1");
    expect(blocked.allowed).toBe(false);
  });

  it("computes dashboard analytics with separated sentiment, stage/query/conv tokens & cost, behaviour, and redacted titles", async () => {
    resetMemoryStoreForTests();
    const conv = await createConversationForSession(
      "sess-dash-1",
      "Contact me at alice@example.com for AI FDE Accelerator",
    );
    await appendChatMessage({
      conversationId: conv.id,
      sessionId: "sess-dash-1",
      role: "user",
      content: "Tell me about Week 4 RAG",
      status: "answered",
      questionCategory: "curriculum_and_schedule",
    });
    const aMsg = await appendChatMessage({
      conversationId: conv.id,
      sessionId: "sess-dash-1",
      role: "assistant",
      content: "Week 4 covers RAG chunking.",
      status: "answered",
      routeTaken: "rag_single_call",
      verifierStatus: "pass",
    });

    await persistLlmTrace({
      conversationId: conv.id,
      messageId: aMsg.id,
      stage: "chat_agent",
      model: "gemini-3.5-flash-lite",
      inputTokens: 400,
      outputTokens: 80,
      thoughtsTokens: 10,
      totalTokens: 490,
      estimatedCostUsd: 0.000076,
      latencyMs: 320,
      status: "ok",
    });

    await recordHumanFeedbackForSession("sess-dash-1", {
      conversationId: conv.id,
      messageId: aMsg.id,
      sentiment: "happy",
      thumb: "up",
      rating: 5,
    });
    await evaluateConversationSentimentOnce({
      conversationId: conv.id,
      sessionId: "sess-dash-1",
      skipAiCall: true,
    });
    await recordAnalyticsEvent("sess-dash-1", "chat_sent", { category: "curriculum_and_schedule" });

    const dash = await getDashboardAnalytics();
    expect(dash.summary.totalConversations).toBe(1);
    expect(dash.summary.totalTokens).toBe(490);
    expect(dash.questionTypes[0]?.category).toBe("curriculum_and_schedule");
    expect(dash.sentiment.humanProvided.happy).toBe(1);
    expect(dash.sentiment.humanProvided.thumbsUp).toBe(1);
    expect(dash.sentiment.humanProvided.avgRating).toBe(5);
    expect(dash.sentiment.aiEvaluated.total).toBe(1);
    expect(dash.tokensByStage[0]?.stage).toBe("chat_agent");
    expect(dash.recentQueries).toHaveLength(1);
    expect(dash.conversations[0]?.title).toContain("[REDACTED_EMAIL]");
    expect(dash.conversations[0]?.title).not.toContain("alice@example.com");
    expect(dash.behaviour.events[0]?.eventType).toBe("chat_sent");
    expect(dash.guardrails.verifierPassCount).toBe(1);
    expect(dash.guardrails.verifierPassRatePct).toBe(100);
    expect(dash.readiness.dbMode).toBe("memory");

    const detail = await getRedactedAdminConversationDetail(conv.id);
    expect(detail).not.toBeNull();
    expect(detail?.title).toContain("[REDACTED_EMAIL]");
    expect(detail?.title).not.toContain("alice@example.com");
    expect(detail?.messages).toHaveLength(2);
    expect(detail?.messages[1]?.verifierStatus).toBe("pass");
    expect(detail?.messages[1]?.routeTaken).toBe("rag_single_call");
  });
});
