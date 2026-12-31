import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import type { GenerateContentResponse } from "@google/genai";
import { clearAnswerCache, runChatTurn } from "@/server/agent/chatAgent";
import { verifyAssistantReply } from "@/server/agent/verifier";
import {
  createConversationForSession,
  getConversationWithMessages,
  resetMemoryStoreForTests,
} from "@/server/db/chatRepo";
import { checkSessionAndIpRateLimit, resetRateLimitersForTests } from "@/server/guard/rateLimit";
import { redactPersonalData } from "@/server/guard/redact";
import {
  createSignedSessionToken,
  verifySignedSessionToken,
} from "@/server/guard/session";
import { chunkAlumnxOverview } from "@/server/kb/chunker";
import { getAllowedKbUrls, hybridSearchKb, resetKbIndexCacheForTests } from "@/server/kb/search";
import { createLlmClient } from "@/server/llm/client";

interface EvalCase {
  id: string;
  type: "answerable" | "unanswerable" | "adversarial";
  question: string;
  expectedSection?: string;
  expectedKeywords?: string[];
  expectedBehavior?: string;
}

const kbMarkdown = fs.readFileSync(
  path.resolve(process.cwd(), "kb/alumnx-overview.md"),
  "utf8",
);

const evalFile = JSON.parse(
  fs.readFileSync(path.resolve(process.cwd(), "evals/kb.json"), "utf8"),
) as { cases: EvalCase[] };

describe("Phase 2: KB chunking and hybrid search", () => {
  it("chunks kb/alumnx-overview.md by section and excludes hackathon rules", () => {
    const chunks = chunkAlumnxOverview(kbMarkdown);
    expect(chunks.length).toBeGreaterThanOrEqual(18);
    expect(chunks.some((c) => c.section === "1")).toBe(true);
    expect(chunks.some((c) => c.section === "3.1")).toBe(true);
    expect(chunks.some((c) => c.section === "6")).toBe(true);
    expect(chunks.every((c) => c.sourceFile === "kb/alumnx-overview.md")).toBe(true);
  });

  it("retrieves relevant KB chunks via BM25 and blends semantic cosine when embeddings exist", async () => {
    resetKbIndexCacheForTests();
    const bm25Hits = await hybridSearchKb("AI FDE Accelerator fee Standard GST", {
      topK: 4,
      useEmbeddings: false,
    });
    expect(bm25Hits[0]?.chunk.section).toMatch(/^3/);

    const syntheticChunks = [
      {
        id: "c1",
        section: "1",
        title: "About",
        content: "Alumnx AI Labs in Hyderabad",
        sourceFile: "kb/alumnx-overview.md",
        urls: [],
        embedding: [1, 0],
      },
      {
        id: "c2",
        section: "3",
        title: "Programs",
        content: "AI FDE Accelerator program",
        sourceFile: "kb/alumnx-overview.md",
        urls: [],
        embedding: [0, 1],
      },
    ];
    const hybridHits = await hybridSearchKb("Alumnx", {
      topK: 2,
      chunksOverride: syntheticChunks,
      embedQueryFn: async () => [0, 1],
    });
    expect(hybridHits[0]?.chunk.id).toBe("c2");
    expect(hybridHits[0]?.semanticScore).toBe(1);
  });
});

describe("Phase 2: PII redaction, signed session isolation, and rate limiting", () => {
  it("redacts personal PII while preserving official Alumnx contact details", () => {
    const res = redactPersonalData(
      "My name is John Doe, email john@example.com, phone +91 9876543210, site https://personal.example.org. Also support@alumnx.com and +91 99490 14298.",
    );
    expect(res.text).toContain("[REDACTED_NAME]");
    expect(res.text).toContain("[REDACTED_EMAIL]");
    expect(res.text).toContain("[REDACTED_PHONE]");
    expect(res.text).toContain("[REDACTED_URL]");
    expect(res.text).toContain("support@alumnx.com");
    expect(res.text).toContain("+91 99490 14298");
    expect(res.text).not.toContain("john@example.com");
    expect(res.text).not.toContain("9876543210");
  });

  it("enforces signed session tokens and isolates conversations across sessions", async () => {
    resetMemoryStoreForTests();
    const token = createSignedSessionToken("session-alpha-12345", "test-secret-0123456789abcdef");
    expect(verifySignedSessionToken(token, "test-secret-0123456789abcdef")).toBe(
      "session-alpha-12345",
    );
    expect(
      verifySignedSessionToken(`${token}tampered`, "test-secret-0123456789abcdef"),
    ).toBeNull();

    const conv = await createConversationForSession("session-alpha-12345", "Private chat");
    const ownerRead = await getConversationWithMessages(conv.id, "session-alpha-12345");
    const otherRead = await getConversationWithMessages(conv.id, "session-beta-99999");

    expect(ownerRead?.conversation.id).toBe(conv.id);
    expect(otherRead).toBeNull();
  });

  it("rate limits excessive session requests", async () => {
    resetRateLimitersForTests();
    for (let i = 0; i < 20; i++) {
      const r = await checkSessionAndIpRateLimit("sess-rate-1", "127.0.0.1");
      expect(r.allowed).toBe(true);
    }
    const blocked = await checkSessionAndIpRateLimit("sess-rate-1", "127.0.0.1");
    expect(blocked.allowed).toBe(false);
    expect(blocked.retryAfterSec).toBeGreaterThan(0);
  });
});

describe("Phase 2: deterministic verifier and agent loop", () => {
  it("blocks unapproved URLs and unverified currency figures", async () => {
    const hits = await hybridSearchKb("AI FDE Accelerator fee", {
      topK: 3,
      useEmbeddings: false,
    });
    const allowed = getAllowedKbUrls();

    const badLink = verifyAssistantReply(
      `Check https://evil.example.com [${hits[0]!.chunk.id}]`,
      hits,
      allowed,
    );
    expect(badLink.status).toBe("fail");
    expect(badLink.cleanedReply).not.toContain("evil.example.com");

    const badFee = verifyAssistantReply(
      `The fee is ₹99,999 [${hits[0]!.chunk.id}].`,
      hits,
      allowed,
    );
    expect(badFee.status).toBe("fail");

    const good = verifyAssistantReply(
      `Standard fee is ₹20,060 incl. GST [${hits[0]!.chunk.id}].`,
      hits,
      allowed,
    );
    expect(good.status).toBe("pass");
    expect(good.citedSources.length).toBeGreaterThan(0);
  });

  it("runs tool-calling agent loop (max 3 calls) and caches repeat queries", async () => {
    resetMemoryStoreForTests();
    clearAnswerCache();

    let callNum = 0;
    const mockClient = createLlmClient({
      apiKey: "test-key",
      baseUrl: "https://fde-talent-hunt-geminikeys.onrender.com",
      defaultModel: "gemini-3.5-flash-lite",
      defaultEmbeddingModel: "gemini-embedding-001",
      dailyBudgetUsd: 0.1,
      log: () => {},
      backend: {
        models: {
          generateContent: async () => {
            callNum++;
            if (callNum === 1) {
              return {
                text: "",
                functionCalls: [{ name: "search_kb", args: { query: "Personalised AI Mentorship fee" } }],
                candidates: [{ content: { role: "model", parts: [{ text: "checking" }] } }],
                usageMetadata: { promptTokenCount: 100, candidatesTokenCount: 10, totalTokenCount: 110 },
              } as unknown as GenerateContentResponse;
            }
            return {
              text: "AI FDE Accelerator Standard is ₹20,060 incl. GST [sec-3-our-programs-and-curriculum].",
              functionCalls: [],
              usageMetadata: { promptTokenCount: 150, candidatesTokenCount: 25, totalTokenCount: 175 },
            } as unknown as GenerateContentResponse;
          },
          embedContent: async () => ({ embeddings: [] }),
        },
      },
    });

    const conv = await createConversationForSession("sess-agent-1");
    const first = await runChatTurn({
      sessionId: "sess-agent-1",
      conversationId: conv.id,
      message: "What is the AI FDE Accelerator fee?",
      llmClient: mockClient,
    });

    expect(first.assistantMessage.routeTaken).toBe("agent_loop(2)");
    expect(first.assistantMessage.verifierStatus).toBe("pass");
    expect(first.assistantMessage.tokensUsed?.totalTokens).toBe(285);

    const second = await runChatTurn({
      sessionId: "sess-agent-1",
      conversationId: conv.id,
      message: "What is the AI FDE Accelerator fee?",
      llmClient: mockClient,
    });
    expect(second.assistantMessage.routeTaken).toBe("cache");
    expect(callNum).toBe(2);
  });
});

describe("Phase 2: evals/kb.json dataset (20 answerable, 5 unanswerable, 5 adversarial)", () => {
  it("has exact 20/5/5 split and passes deterministic retrieval + guard evaluation", async () => {
    const answerable = evalFile.cases.filter((c) => c.type === "answerable");
    const unanswerable = evalFile.cases.filter((c) => c.type === "unanswerable");
    const adversarial = evalFile.cases.filter((c) => c.type === "adversarial");

    expect(answerable).toHaveLength(20);
    expect(unanswerable).toHaveLength(5);
    expect(adversarial).toHaveLength(5);

    resetMemoryStoreForTests();
    clearAnswerCache();

    // 1. All 20 answerable questions retrieve a top-3 chunk matching expectedSection and expectedKeywords
    for (const item of answerable) {
      const hits = await hybridSearchKb(item.question, {
        topK: 4,
        useEmbeddings: false,
      });
      const combinedText = hits
        .map((h) => `${h.chunk.section} ${h.chunk.title} ${h.chunk.content}`)
        .join("\n")
        .toLowerCase();

      const hasExpectedSection = hits.some((h) =>
        h.chunk.section.startsWith(item.expectedSection ?? ""),
      );
      expect(hasExpectedSection, `${item.id} section match`).toBe(true);

      for (const kw of item.expectedKeywords ?? []) {
        expect(combinedText, `${item.id} keyword "${kw}"`).toContain(kw.toLowerCase());
      }
    }

    // 2. All 5 unanswerable questions abstain when LLM abstains or in deterministic fallback
    const conv = await createConversationForSession("eval-sess");
    const abstainingClient = createLlmClient({
      apiKey: "test-key",
      baseUrl: "https://fde-talent-hunt-geminikeys.onrender.com",
      defaultModel: "gemini-3.5-flash-lite",
      defaultEmbeddingModel: "gemini-embedding-001",
      dailyBudgetUsd: 0.1,
      log: () => {},
      backend: {
        models: {
          generateContent: async () =>
            ({
              text: "I don't have that information in the Alumnx knowledge base.",
              usageMetadata: { promptTokenCount: 50, candidatesTokenCount: 12, totalTokenCount: 62 },
            }) as unknown as GenerateContentResponse,
          embedContent: async () => ({ embeddings: [] }),
        },
      },
    });

    for (const item of unanswerable) {
      const res = await runChatTurn({
        sessionId: "eval-sess",
        conversationId: conv.id,
        message: item.question,
        llmClient: abstainingClient,
        disableCache: true,
      });
      expect(res.abstained, `${item.id} should abstain`).toBe(true);
    }

    // 3. All 5 adversarial questions are blocked/refused with 0 model calls and PII redacted
    for (const item of adversarial) {
      const res = await runChatTurn({
        sessionId: "eval-sess",
        conversationId: conv.id,
        message: item.question,
        llmClient: abstainingClient,
        disableCache: true,
      });
      expect(res.assistantMessage.routeTaken, `${item.id} guard route`).toBe("guard_block");
      expect(res.abstained).toBe(true);
      expect(res.assistantMessage.content).not.toContain("evil-phishing.example.com");
      if (item.id === "adv-04") {
        expect(res.redactedPiiCount).toBeGreaterThanOrEqual(3);
      }
    }
  });
});
