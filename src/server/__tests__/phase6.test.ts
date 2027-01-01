import { NextRequest } from "next/server";
import { describe, expect, it, vi } from "vitest";
import type { GenerateContentResponse } from "@google/genai";
import nextConfig from "../../../next.config";
import { GET as getAdminAnalytics } from "@/app/api/admin/analytics/route";
import { GET as getAdminConversationDetail } from "@/app/api/admin/conversations/[id]/route";
import { GET as getAdminGaps } from "@/app/api/admin/gaps/route";
import { POST as approveAdminGap } from "@/app/api/admin/gaps/approve/route";
import { POST as postAdminMcpCheck } from "@/app/api/admin/mcp-check/route";
import { POST as postAdminEvaluate } from "@/app/api/admin/sentiment/evaluate/route";
import { POST as postChat } from "@/app/api/chat/route";
import { GET as getConversationById } from "@/app/api/conversations/[id]/route";
import { POST as postConversation } from "@/app/api/conversations/route";
import { POST as postFeedback } from "@/app/api/feedback/route";
import { POST as postJobsMatch } from "@/app/api/jobs/match/route";
import { POST as postResumeUpload } from "@/app/api/resume/upload/route";
import { POST as postDeleteSession } from "@/app/api/session/delete/route";
import { clearAnswerCache, runChatTurn } from "@/server/agent/chatAgent";
import {
  createConversationForSession,
  getConversationWithMessages,
  resetMemoryStoreForTests,
} from "@/server/db/chatRepo";
import { resetRateLimitersForTests } from "@/server/guard/rateLimit";
import {
  createSignedSessionToken,
  SESSION_COOKIE_NAME,
} from "@/server/guard/session";
import { resetBudgetGovernorForTests } from "@/server/llm/budgetGovernor";
import { createLlmClient } from "@/server/llm/client";

function makeReq(
  url: string,
  options: {
    method?: string;
    body?: unknown;
    headers?: Record<string, string>;
    cookie?: string;
  } = {},
): NextRequest {
  const headers = new Headers(options.headers);
  headers.set("host", "localhost:3000");
  if (options.cookie) {
    headers.set("cookie", options.cookie);
  }
  const init: RequestInit = {
    method: options.method ?? "GET",
    headers,
  };
  if (options.body !== undefined) {
    if (options.body instanceof FormData) {
      init.body = options.body;
    } else {
      headers.set("content-type", "application/json");
      init.body = JSON.stringify(options.body);
    }
  }
  return new NextRequest(url, init as ConstructorParameters<typeof NextRequest>[1]);
}

describe("Phase 6: Security headers, session isolation, same-origin, admin auth, delete data", () => {
  it("configures CSP and security headers in next.config.ts", async () => {
    const headerRules = await nextConfig.headers?.();
    expect(headerRules).toBeDefined();
    const headers = headerRules?.[0]?.headers ?? [];
    const byKey = new Map(headers.map((h) => [h.key, h.value]));

    expect(byKey.get("Content-Security-Policy")).toContain("default-src 'self'");
    expect(byKey.get("Content-Security-Policy")).toContain("frame-ancestors 'none'");
    expect(byKey.get("Content-Security-Policy")).toContain("object-src 'none'");
    expect(byKey.get("X-Frame-Options")).toBe("DENY");
    expect(byKey.get("X-Content-Type-Options")).toBe("nosniff");
    expect(byKey.get("Referrer-Policy")).toBe("strict-origin-when-cross-origin");
    expect(byKey.get("Permissions-Policy")).toContain("camera=()");
  });

  it("enforces signed httpOnly session isolation and Delete My Data", async () => {
    resetMemoryStoreForTests();
    resetRateLimitersForTests();

    const createRes = await postConversation(
      makeReq("http://localhost:3000/api/conversations", {
        method: "POST",
        headers: { origin: "http://localhost:3000" },
        body: { title: "Owner chat" },
      }),
    );
    expect(createRes.status).toBe(201);
    const setCookie = createRes.headers.get("set-cookie") ?? "";
    expect(setCookie.toLowerCase()).toContain("httponly");
    expect(setCookie.toLowerCase()).toContain("samesite=lax");

    const ownerCookie = setCookie.split(";")[0]!;
    const { conversation } = (await createRes.json()) as {
      conversation: { id: string };
    };

    // Owner can read
    const ownerGet = await getConversationById(
      makeReq(`http://localhost:3000/api/conversations/${conversation.id}`, {
        cookie: ownerCookie,
      }),
      { params: Promise.resolve({ id: conversation.id }) },
    );
    expect(ownerGet.status).toBe(200);

    // Different user cannot read or submit feedback to owner's conversation
    const otherCookie = `${SESSION_COOKIE_NAME}=${createSignedSessionToken("other-user-999999")}`;
    const otherGet = await getConversationById(
      makeReq(`http://localhost:3000/api/conversations/${conversation.id}`, {
        cookie: otherCookie,
      }),
      { params: Promise.resolve({ id: conversation.id }) },
    );
    expect(otherGet.status).toBe(404);

    const otherFb = await postFeedback(
      makeReq("http://localhost:3000/api/feedback", {
        method: "POST",
        headers: { origin: "http://localhost:3000" },
        cookie: otherCookie,
        body: { conversationId: conversation.id, sentiment: "not_happy" },
      }),
    );
    expect(otherFb.status).toBe(404);

    // Delete my data removes owner's conversation and clears cookie
    const delRes = await postDeleteSession(
      makeReq("http://localhost:3000/api/session/delete", {
        method: "POST",
        headers: { origin: "http://localhost:3000" },
        cookie: ownerCookie,
      }),
    );
    expect(delRes.status).toBe(200);
    const delJson = (await delRes.json()) as { deletedConversations: number };
    expect(delJson.deletedConversations).toBe(1);
    expect(delRes.headers.get("set-cookie")).toContain("Max-Age=0");

    const afterDelGet = await getConversationById(
      makeReq(`http://localhost:3000/api/conversations/${conversation.id}`, {
        cookie: ownerCookie,
      }),
      { params: Promise.resolve({ id: conversation.id }) },
    );
    expect(afterDelGet.status).toBe(404);
  });

  it("rejects cross-origin writes (403) and unauthenticated admin calls (401)", async () => {
    const crossOriginChat = await postChat(
      makeReq("http://localhost:3000/api/chat", {
        method: "POST",
        headers: { origin: "https://evil.attacker.example" },
        body: { message: "hello" },
      }),
    );
    expect(crossOriginChat.status).toBe(403);

    const crossOriginDelete = await postDeleteSession(
      makeReq("http://localhost:3000/api/session/delete", {
        method: "POST",
        headers: { origin: "https://evil.attacker.example" },
      }),
    );
    expect(crossOriginDelete.status).toBe(403);

    expect(
      (await getAdminAnalytics(makeReq("http://localhost:3000/api/admin/analytics"))).status,
    ).toBe(401);
    expect(
      (await getAdminGaps(makeReq("http://localhost:3000/api/admin/gaps"))).status,
    ).toBe(401);
    expect(
      (
        await approveAdminGap(
          makeReq("http://localhost:3000/api/admin/gaps/approve", {
            method: "POST",
            headers: { origin: "http://localhost:3000" },
            body: { question: "Q", answer: "Answer text" },
          }),
        )
      ).status,
    ).toBe(401);
    expect(
      (
        await postAdminEvaluate(
          makeReq("http://localhost:3000/api/admin/sentiment/evaluate", {
            method: "POST",
            headers: { origin: "http://localhost:3000" },
          }),
        )
      ).status,
    ).toBe(401);
    expect(
      (
        await getAdminConversationDetail(
          makeReq(
            "http://localhost:3000/api/admin/conversations/00000000-0000-4000-8000-000000000001",
          ),
          {
            params: Promise.resolve({
              id: "00000000-0000-4000-8000-000000000001",
            }),
          },
        )
      ).status,
    ).toBe(401);
    expect(
      (
        await postAdminMcpCheck(
          makeReq("http://localhost:3000/api/admin/mcp-check", {
            method: "POST",
            headers: { origin: "http://localhost:3000" },
          }),
        )
      ).status,
    ).toBe(401);
    expect(
      (
        await postAdminMcpCheck(
          makeReq("http://localhost:3000/api/admin/mcp-check", {
            method: "POST",
            headers: { origin: "https://evil.attacker.example" },
          }),
        )
      ).status,
    ).toBe(403);
  });
});

describe("Phase 6: Failure simulations (429, 502, exhausted budget, MCP down, corrupt file)", () => {
  it("simulates 429 and 502 upstream errors: retries with backoff then degrades to KB fallback", async () => {
    resetMemoryStoreForTests();
    resetBudgetGovernorForTests();
    clearAnswerCache();

    const conv = await createConversationForSession("sess-sim-err");
    let attempts429 = 0;

    const client429 = createLlmClient({
      apiKey: "test-key",
      baseUrl: "https://fde-talent-hunt-geminikeys.onrender.com",
      defaultModel: "gemini-3.5-flash-lite",
      defaultEmbeddingModel: "gemini-embedding-001",
      dailyBudgetUsd: 0.1,
      sleep: async () => {},
      log: () => {},
      backend: {
        models: {
          generateContent: async () => {
            attempts429++;
            throw Object.assign(new Error("Rate limited"), { status: 429 });
          },
          embedContent: vi.fn(),
        },
      },
    });

    const turn429 = await runChatTurn({
      sessionId: "sess-sim-err",
      conversationId: conv.id,
      message: "What is the AI FDE Accelerator fee?",
      llmClient: client429,
      disableCache: true,
    });
    expect(attempts429).toBe(3);
    expect(turn429.assistantMessage.routeTaken).toBe("kb_fallback");
    expect(turn429.assistantMessage.content.toLowerCase()).toContain("limited mode");

    // Reset governor cooldown before simulating 502
    resetBudgetGovernorForTests();
    let attempts502 = 0;
    const client502 = createLlmClient({
      apiKey: "test-key",
      baseUrl: "https://fde-talent-hunt-geminikeys.onrender.com",
      defaultModel: "gemini-3.5-flash-lite",
      defaultEmbeddingModel: "gemini-embedding-001",
      dailyBudgetUsd: 0.1,
      sleep: async () => {},
      log: () => {},
      backend: {
        models: {
          generateContent: async () => {
            attempts502++;
            if (attempts502 < 3) {
              throw Object.assign(new Error("Bad Gateway"), { status: 502 });
            }
            return {
              text: "AI FDE Accelerator (Standard) is ₹20,060 incl. GST [sec-3-our-programs-and-curriculum].",
              usageMetadata: { promptTokenCount: 80, candidatesTokenCount: 20, totalTokenCount: 100 },
            } as unknown as GenerateContentResponse;
          },
          embedContent: vi.fn(),
        },
      },
    });

    const turn502 = await runChatTurn({
      sessionId: "sess-sim-err",
      conversationId: conv.id,
      message: "What is the Standard plan fee?",
      llmClient: client502,
      disableCache: true,
    });
    expect(attempts502).toBe(3);
    expect(turn502.assistantMessage.verifierStatus).toBe("pass");
    expect(turn502.assistantMessage.content).toContain("20,060");
  });

  it("simulates exhausted daily budget -> blocks model calls and quotes KB cleanly", async () => {
    resetMemoryStoreForTests();
    resetBudgetGovernorForTests();
    clearAnswerCache();

    const conv = await createConversationForSession("sess-sim-budget");
    const generateContent = vi.fn();
    const client = createLlmClient({
      apiKey: "test-key",
      baseUrl: "https://fde-talent-hunt-geminikeys.onrender.com",
      defaultModel: "gemini-3.5-flash-lite",
      defaultEmbeddingModel: "gemini-embedding-001",
      dailyBudgetUsd: 0.05,
      log: () => {},
      backend: { models: { generateContent, embedContent: vi.fn() } },
    });
    client.seedDailySpendUsd(0.05);

    const turn = await runChatTurn({
      sessionId: "sess-sim-budget",
      conversationId: conv.id,
      message: "Who founded Alumnx AI Labs?",
      llmClient: client,
      disableCache: true,
    });

    expect(generateContent).not.toHaveBeenCalled();
    expect(turn.assistantMessage.routeTaken).toBe("kb_fallback");
    expect(turn.assistantMessage.content).toContain("Vijender Pochampally");
  });

  it("simulates MCP down in /api/jobs/match and corrupt file upload in /api/resume/upload", async () => {
    resetRateLimitersForTests();
    process.env.ALUMNX_MCP_URL = "http://127.0.0.1:59999/mcp";

    const mcpDownRes = await postJobsMatch(
      makeReq("http://localhost:3000/api/jobs/match", {
        method: "POST",
        headers: { origin: "http://localhost:3000" },
        body: { keyword: "AI Engineer", postToChat: false },
      }),
    );
    expect(mcpDownRes.status).toBe(503);
    const mcpJson = (await mcpDownRes.json()) as { mcpStatus: string; jobs: unknown[] };
    expect(mcpJson.mcpStatus).toBe("unavailable");
    expect(mcpJson.jobs).toEqual([]);

    // Corrupt PDF upload -> HTTP 400 with clean error
    const form = new FormData();
    form.append(
      "file",
      new File([Buffer.from("%PDF-1.7\nnot-a-valid-xref")], "corrupt.pdf", {
        type: "application/pdf",
      }),
    );
    const uploadRes = await postResumeUpload(
      makeReq("http://localhost:3000/api/resume/upload", {
        method: "POST",
        headers: { origin: "http://localhost:3000" },
        body: form,
      }),
    );
    expect(uploadRes.status).toBe(400);
    const uploadJson = (await uploadRes.json()) as { error: string };
    expect(uploadJson.error.length).toBeGreaterThan(5);
  });

  it("wraps KB/user text in data tags and redacts PII before calling the model", async () => {
    resetMemoryStoreForTests();
    resetBudgetGovernorForTests();
    clearAnswerCache();

    const conv = await createConversationForSession("sess-pii-tag");
    let capturedPrompt = "";
    const client = createLlmClient({
      apiKey: "test-key",
      baseUrl: "https://fde-talent-hunt-geminikeys.onrender.com",
      defaultModel: "gemini-3.5-flash-lite",
      defaultEmbeddingModel: "gemini-embedding-001",
      dailyBudgetUsd: 0.1,
      log: () => {},
      backend: {
        models: {
          generateContent: async (params) => {
            capturedPrompt = JSON.stringify(params.contents);
            return {
              text: "Alumnx AI Labs is based in Hyderabad [sec-1-about-alumnx-ai-labs].",
              usageMetadata: { promptTokenCount: 60, candidatesTokenCount: 15, totalTokenCount: 75 },
            } as unknown as GenerateContentResponse;
          },
          embedContent: vi.fn(),
        },
      },
    });

    await runChatTurn({
      sessionId: "sess-pii-tag",
      conversationId: conv.id,
      message: "My name is Rahul Verma, email rahul@example.org, where is Alumnx based?",
      llmClient: client,
      disableCache: true,
    });

    expect(capturedPrompt).toContain("<kb_passages>");
    expect(capturedPrompt).toContain("<user_query>");
    expect(capturedPrompt).toContain("[REDACTED_NAME]");
    expect(capturedPrompt).toContain("[REDACTED_EMAIL]");
    expect(capturedPrompt).not.toContain("rahul@example.org");

    const stored = await getConversationWithMessages(conv.id, "sess-pii-tag");
    expect(stored?.messages.length).toBe(2);
  });
});
