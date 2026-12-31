import { describe, expect, it, vi } from "vitest";
import type { EmbedContentResponse, GenerateContentResponse } from "@google/genai";
import { getEnvReadiness, parseEnv } from "@/server/env";
import { RateLimitError, SlidingWindowLimiter } from "@/server/llm/limiter";
import { computeTokenUsage } from "@/server/llm/pricing";
import { withRetry } from "@/server/llm/retry";
import {
  BudgetExhaustedError,
  createLlmClient,
  LlmPolicyError,
  type LlmTraceRecord,
} from "@/server/llm/client";
import { ensureSchema, loadSchemaStatements } from "@/server/db/migrate";
import type { SqlClient } from "@/server/db";

const VALID_ENV = {
  GEMINI_FDE_TALENT_HUNT_KEY: "test-key-123",
  GEMINI_BASE_URL: "https://fde-talent-hunt-geminikeys.onrender.com",
  GEMINI_MODEL: "gemini-3.5-flash-lite",
  GEMINI_EMBEDDING_MODEL: "gemini-embedding-001",
  ALUMNX_MCP_URL: "https://api.alumnx.com/mcp/sample",
  DATABASE_URL: "postgresql://user:pass@ep-demo.us-east-2.aws.neon.tech/neondb",
  SESSION_SECRET: "a".repeat(64),
  ADMIN_PASSWORD: "super-secret-password",
  DAILY_BUDGET_USD: "0.10",
};

describe("Phase 1: env validation", () => {
  it("parses valid server env", () => {
    const parsed = parseEnv(VALID_ENV);
    expect(parsed.GEMINI_MODEL).toBe("gemini-3.5-flash-lite");
    expect(parsed.DAILY_BUDGET_USD).toBe(0.1);
  });

  it("rejects placeholder values and over-cap daily budget", () => {
    expect(() =>
      parseEnv({ ...VALID_ENV, GEMINI_FDE_TALENT_HUNT_KEY: "PLACEHOLDER_ADD_KEY" }),
    ).toThrow();
    expect(() => parseEnv({ ...VALID_ENV, DAILY_BUDGET_USD: "1.00" })).toThrow();
    expect(() => parseEnv({ ...VALID_ENV, GEMINI_BASE_URL: "not-a-url" })).toThrow();
  });

  it("reports readiness accurately without throwing on placeholders", () => {
    const readiness = getEnvReadiness({
      ...VALID_ENV,
      GEMINI_FDE_TALENT_HUNT_KEY: "PLACEHOLDER_KEY",
      DATABASE_URL: "PLACEHOLDER_DB",
    });
    expect(readiness.llmConfigured).toBe(false);
    expect(readiness.databaseConfigured).toBe(false);
    expect(readiness.sessionConfigured).toBe(true);
    expect(readiness.adminConfigured).toBe(true);
  });
});

describe("Phase 1: 30-per-minute sliding window limiter", () => {
  it("allows 30 requests in 60s, blocks the 31st, and resets after 60s", async () => {
    let currentTime = 1_000_000;
    const limiter = new SlidingWindowLimiter({
      limit: 30,
      windowMs: 60_000,
      maxWaitMs: 0,
      now: () => currentTime,
    });

    for (let i = 0; i < 30; i++) {
      await limiter.acquire();
      currentTime += 100;
    }

    expect(limiter.getRemaining()).toBe(0);
    await expect(limiter.acquire()).rejects.toBeInstanceOf(RateLimitError);

    currentTime += 60_001;
    await limiter.acquire();
    expect(limiter.getRemaining()).toBe(29);
  });

  it("waits when oldest slot expires within maxWaitMs", async () => {
    let currentTime = 10_000;
    const slept: number[] = [];
    const limiter = new SlidingWindowLimiter({
      limit: 2,
      windowMs: 60_000,
      maxWaitMs: 2_000,
      now: () => currentTime,
      sleep: async (ms) => {
        slept.push(ms);
        currentTime += ms;
      },
    });

    await limiter.acquire();
    currentTime += 59_000;
    await limiter.acquire();
    await limiter.acquire();

    expect(slept).toEqual([1000]);
  });
});

describe("Phase 1: retry with backoff on 429 and 502", () => {
  it("retries 429 and 502 with exponential backoff and succeeds", async () => {
    const delays: number[] = [];
    let calls = 0;

    const result = await withRetry(
      async () => {
        calls++;
        if (calls === 1) {
          throw Object.assign(new Error("Too Many Requests"), { status: 429 });
        }
        if (calls === 2) {
          throw Object.assign(new Error("Bad Gateway"), {
            status: 502,
            headers: new Headers({ "retry-after": "1" }),
          });
        }
        return "ok";
      },
      {
        maxAttempts: 3,
        baseDelayMs: 200,
        maxDelayMs: 5_000,
        random: () => 0,
        sleep: async (ms) => {
          delays.push(ms);
        },
      },
    );

    expect(result).toBe("ok");
    expect(calls).toBe(3);
    expect(delays).toEqual([200, 1000]);
  });

  it("does not retry non-retryable 400 errors", async () => {
    let calls = 0;
    await expect(
      withRetry(
        async () => {
          calls++;
          throw Object.assign(new Error("Bad Request"), { status: 400 });
        },
        { maxAttempts: 3, sleep: async () => {} },
      ),
    ).rejects.toThrow("Bad Request");
    expect(calls).toBe(1);
  });
});

describe("Phase 1: LLM client, token/cost tracking, policy guards, and /v1/usage", () => {
  it("computes token usage and cost accurately", () => {
    const usage = computeTokenUsage({
      model: "gemini-3.5-flash-lite",
      promptTokenCount: 1000,
      candidatesTokenCount: 250,
      thoughtsTokenCount: 50,
      totalTokenCount: 1300,
    });
    expect(usage.inputTokens).toBe(1000);
    expect(usage.outputTokens).toBe(250);
    expect(usage.thoughtsTokens).toBe(50);
    expect(usage.totalTokens).toBe(1300);
    expect(usage.estimatedCostUsd).toBeCloseTo(0.00022, 8);
  });

  it("logs traces, caps maxOutputTokens at 4096, and enforces daily budget", async () => {
    const traces: LlmTraceRecord[] = [];
    const generateContent = vi.fn(async (params) => {
      expect(params.config?.maxOutputTokens).toBe(4096);
      return {
        text: "Grounded answer",
        usageMetadata: {
          promptTokenCount: 500,
          candidatesTokenCount: 100,
          thoughtsTokenCount: 20,
          totalTokenCount: 620,
        },
      } as unknown as GenerateContentResponse;
    });

    const embedContent = vi.fn(async () => {
      return {
        embeddings: [{ values: [0.1, 0.2, 0.3] }],
        usageMetadata: { promptTokenCount: 20, totalTokenCount: 20 },
      } as unknown as EmbedContentResponse;
    });

    const client = createLlmClient({
      apiKey: "secret-key",
      baseUrl: "https://fde-talent-hunt-geminikeys.onrender.com",
      defaultModel: "gemini-3.5-flash-lite",
      defaultEmbeddingModel: "gemini-embedding-001",
      dailyBudgetUsd: 0.05,
      backend: { models: { generateContent, embedContent } },
      traceSink: (t) => {
        traces.push(t);
      },
      log: () => {},
    });

    const res = await client.generateText({
      stage: "chat_agent",
      contents: "What is Alumnx?",
      config: { maxOutputTokens: 9999 },
    });

    expect(res.text).toBe("Grounded answer");
    expect(res.usage.totalTokens).toBe(620);
    expect(traces).toHaveLength(1);
    expect(traces[0]?.stage).toBe("chat_agent");
    expect(traces[0]?.status).toBe("ok");

    const emb = await client.embedTexts({ contents: ["hello world"] });
    expect(emb.embeddings).toEqual([[0.1, 0.2, 0.3]]);
    expect(traces).toHaveLength(2);

    client.seedDailySpendUsd(0.05);
    await expect(
      client.generateText({ contents: "Over budget" }),
    ).rejects.toBeInstanceOf(BudgetExhaustedError);
  });

  it("blocks inlineData/fileData and oversized >200KB requests before network", async () => {
    const generateContent = vi.fn();
    const client = createLlmClient({
      apiKey: "secret-key",
      baseUrl: "https://fde-talent-hunt-geminikeys.onrender.com",
      defaultModel: "gemini-3.5-flash-lite",
      defaultEmbeddingModel: "gemini-embedding-001",
      dailyBudgetUsd: 0.1,
      backend: {
        models: {
          generateContent,
          embedContent: vi.fn(),
        },
      },
      log: () => {},
    });

    await expect(
      client.generateText({
        contents: [
          {
            role: "user",
            parts: [{ inlineData: { mimeType: "image/png", data: "abc" } }],
          },
        ],
      }),
    ).rejects.toBeInstanceOf(LlmPolicyError);

    await expect(
      client.generateText({
        contents: "x".repeat(210 * 1024),
      }),
    ).rejects.toBeInstanceOf(LlmPolicyError);

    expect(generateContent).not.toHaveBeenCalled();
  });

  it("queries GET /v1/usage with Bearer auth and caches briefly", async () => {
    let nowMs = 5_000;
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      expect(String(input)).toBe("https://fde-talent-hunt-geminikeys.onrender.com/v1/usage");
      expect((init?.headers as Record<string, string>)?.Authorization).toBe(
        "Bearer relay-secret",
      );
      return new Response(
        JSON.stringify({ remaining_usd: 0.48, spent_usd: 0.07, limit_usd: 0.55 }),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    });

    const client = createLlmClient({
      apiKey: "relay-secret",
      baseUrl: "https://fde-talent-hunt-geminikeys.onrender.com/",
      defaultModel: "gemini-3.5-flash-lite",
      defaultEmbeddingModel: "gemini-embedding-001",
      dailyBudgetUsd: 0.1,
      fetchFn: fetchMock as unknown as typeof fetch,
      now: () => nowMs,
      log: () => {},
    });

    const first = await client.getRelayUsage();
    expect(first.ok).toBe(true);
    expect(first.remainingUsd).toBe(0.48);
    expect(first.spentUsd).toBe(0.07);
    expect(first.limitUsd).toBe(0.55);

    nowMs += 5_000;
    await client.getRelayUsage();
    expect(fetchMock).toHaveBeenCalledTimes(1);

    await client.getRelayUsage({ forceRefresh: true });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});

describe("Phase 1: database schema", () => {
  it("keeps Human Provided and AI Evaluated sentiment in separate columns and applies all DDL", async () => {
    const statements = loadSchemaStatements();
    expect(statements.length).toBeGreaterThanOrEqual(8);

    const joined = statements.join("\n");
    expect(joined).toContain("user_sentiment TEXT");
    expect(joined).toContain("ai_sentiment TEXT");
    expect(joined).toContain("CREATE TABLE IF NOT EXISTS llm_traces");

    const queryCalls: string[] = [];
    const mockSql = {
      query: async (stmt: string) => {
        queryCalls.push(stmt);
        return [];
      },
    } as unknown as SqlClient;

    const executed = await ensureSchema(mockSql);
    expect(executed).toBe(statements.length);
    expect(queryCalls).toHaveLength(statements.length);
  });
});
