import {
  GoogleGenAI,
  type ContentListUnion,
  type EmbedContentResponse,
  type GenerateContentConfig,
  type GenerateContentResponse,
  type Part,
} from "@google/genai";
import { getLlmEnv } from "@/server/env";
import { SlidingWindowLimiter } from "./limiter";
import { computeTokenUsage, type ComputedTokenUsage } from "./pricing";
import { extractHttpStatus, withRetry } from "./retry";

export const MAX_REQUEST_BYTES = 200 * 1024;
export const MAX_OUTPUT_TOKENS_CAP = 4096;

export class LlmPolicyError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "LlmPolicyError";
  }
}

export class BudgetExhaustedError extends Error {
  readonly dailySpendUsd: number;
  readonly dailyBudgetUsd: number;

  constructor(dailySpendUsd: number, dailyBudgetUsd: number) {
    super(
      `Daily LLM budget exhausted ($${dailySpendUsd.toFixed(4)} / $${dailyBudgetUsd.toFixed(2)}).`,
    );
    this.name = "BudgetExhaustedError";
    this.dailySpendUsd = dailySpendUsd;
    this.dailyBudgetUsd = dailyBudgetUsd;
  }
}

export type LlmStage =
  | "health_check"
  | "kb_embed"
  | "chat_agent"
  | "verifier"
  | "sentiment"
  | "resume_parse"
  | "other";

export interface LlmTraceRecord {
  conversationId?: string;
  messageId?: string;
  stage: LlmStage;
  model: string;
  inputTokens: number;
  outputTokens: number;
  thoughtsTokens: number;
  totalTokens: number;
  estimatedCostUsd: number;
  latencyMs: number;
  status: "ok" | "error";
  errorCode?: string;
}

export type TraceSink = (record: LlmTraceRecord) => Promise<void> | void;

export interface GenerateTextParams {
  contents: ContentListUnion;
  systemInstruction?: string;
  model?: string;
  config?: Omit<GenerateContentConfig, "systemInstruction">;
  stage?: LlmStage;
  conversationId?: string;
  messageId?: string;
}

export interface GenerateTextResult {
  text: string;
  response: GenerateContentResponse;
  usage: ComputedTokenUsage;
  latencyMs: number;
  model: string;
}

export interface EmbedTextsParams {
  contents: string[];
  model?: string;
  stage?: LlmStage;
  conversationId?: string;
  messageId?: string;
}

export interface EmbedTextsResult {
  embeddings: number[][];
  response: EmbedContentResponse;
  usage: ComputedTokenUsage;
  latencyMs: number;
  model: string;
}

export interface RelayUsageResponse {
  ok: boolean;
  status: number;
  raw: Record<string, unknown>;
  remainingUsd: number | null;
  spentUsd: number | null;
  limitUsd: number | null;
  checkedAt: string;
}

interface GenAiBackend {
  models: {
    generateContent: (params: {
      model: string;
      contents: ContentListUnion;
      config?: GenerateContentConfig;
    }) => Promise<GenerateContentResponse>;
    embedContent: (params: {
      model: string;
      contents: ContentListUnion;
    }) => Promise<EmbedContentResponse>;
  };
}

export interface LlmClientDependencies {
  apiKey: string;
  baseUrl: string;
  defaultModel: string;
  defaultEmbeddingModel: string;
  dailyBudgetUsd: number;
  backend?: GenAiBackend;
  limiter?: SlidingWindowLimiter;
  fetchFn?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
  now?: () => number;
  traceSink?: TraceSink;
  log?: (entry: Record<string, unknown>) => void;
}

function assertPartIsTextOnly(part: unknown): void {
  if (typeof part === "string") {
    return;
  }
  if (!part || typeof part !== "object") {
    return;
  }
  const p = part as Part & Record<string, unknown>;
  if ("inlineData" in p && p.inlineData !== undefined) {
    throw new LlmPolicyError(
      "Relay policy forbids inline binary/file/image data; text and function calling only.",
    );
  }
  if ("fileData" in p && p.fileData !== undefined) {
    throw new LlmPolicyError(
      "Relay policy forbids fileData URIs; text and function calling only.",
    );
  }
  if ("videoMetadata" in p && p.videoMetadata !== undefined) {
    throw new LlmPolicyError("Relay policy forbids videoMetadata.");
  }
}

export function assertTextOnlyContents(contents: ContentListUnion): void {
  if (typeof contents === "string") {
    return;
  }
  if (Array.isArray(contents)) {
    for (const item of contents) {
      assertTextOnlyContents(item as ContentListUnion);
    }
    return;
  }
  if (contents && typeof contents === "object") {
    const obj = contents as Record<string, unknown>;
    if ("parts" in obj && Array.isArray(obj.parts)) {
      for (const part of obj.parts) {
        assertPartIsTextOnly(part);
      }
      return;
    }
    assertPartIsTextOnly(obj);
  }
}

export function assertPayloadSizeWithinLimit(payload: unknown): number {
  const bytes = Buffer.byteLength(JSON.stringify(payload), "utf8");
  if (bytes > MAX_REQUEST_BYTES) {
    throw new LlmPolicyError(
      `Request payload (${bytes} bytes) exceeds 200 KB relay limit (${MAX_REQUEST_BYTES} bytes).`,
    );
  }
  return bytes;
}

function normalizeUrl(baseUrl: string): string {
  return baseUrl.replace(/\/+$/, "");
}

function pickNumber(obj: Record<string, unknown>, keys: string[]): number | null {
  for (const key of keys) {
    const val = obj[key];
    if (typeof val === "number" && Number.isFinite(val)) {
      return val;
    }
    if (typeof val === "string" && val.trim() !== "") {
      const parsed = Number(val);
      if (Number.isFinite(parsed)) {
        return parsed;
      }
    }
  }
  return null;
}

export function createLlmClient(deps: LlmClientDependencies) {
  const baseUrl = normalizeUrl(deps.baseUrl);
  const limiter = deps.limiter ?? new SlidingWindowLimiter({ limit: 30, windowMs: 60_000 });
  const fetchFn = deps.fetchFn ?? fetch;
  const now = deps.now ?? Date.now;
  const log =
    deps.log ??
    ((entry: Record<string, unknown>) => {
      console.info(JSON.stringify(entry));
    });

  const backend: GenAiBackend =
    deps.backend ??
    new GoogleGenAI({
      apiKey: deps.apiKey,
      httpOptions: {
        baseUrl,
        timeout: 25_000,
        retryOptions: { attempts: 1 },
      },
    });

  let spendDayKey = new Date(now()).toISOString().slice(0, 10);
  let dailySpendUsd = 0;
  let cachedUsage: { value: RelayUsageResponse; expiresAt: number } | null = null;

  function rollDayIfNeeded(): void {
    const today = new Date(now()).toISOString().slice(0, 10);
    if (today !== spendDayKey) {
      spendDayKey = today;
      dailySpendUsd = 0;
    }
  }

  function assertWithinDailyBudget(): void {
    rollDayIfNeeded();
    if (dailySpendUsd >= deps.dailyBudgetUsd) {
      throw new BudgetExhaustedError(dailySpendUsd, deps.dailyBudgetUsd);
    }
  }

  async function recordTrace(trace: LlmTraceRecord): Promise<void> {
    log({
      event: "llm_call",
      stage: trace.stage,
      model: trace.model,
      inputTokens: trace.inputTokens,
      outputTokens: trace.outputTokens,
      thoughtsTokens: trace.thoughtsTokens,
      totalTokens: trace.totalTokens,
      estimatedCostUsd: trace.estimatedCostUsd,
      latencyMs: trace.latencyMs,
      status: trace.status,
      errorCode: trace.errorCode,
    });
    if (deps.traceSink) {
      try {
        await deps.traceSink(trace);
      } catch (err) {
        log({
          event: "llm_trace_sink_error",
          message: err instanceof Error ? err.message : "Failed to persist trace",
        });
      }
    }
  }

  async function generateText(params: GenerateTextParams): Promise<GenerateTextResult> {
    assertTextOnlyContents(params.contents);
    assertWithinDailyBudget();

    const model = params.model ?? deps.defaultModel;
    const requestedMax = params.config?.maxOutputTokens ?? 1024;
    const cappedMaxOutputTokens = Math.min(
      MAX_OUTPUT_TOKENS_CAP,
      Math.max(1, requestedMax),
    );

    const config: GenerateContentConfig = {
      ...params.config,
      maxOutputTokens: cappedMaxOutputTokens,
      ...(params.systemInstruction
        ? { systemInstruction: params.systemInstruction }
        : {}),
    };

    assertPayloadSizeWithinLimit({
      model,
      contents: params.contents,
      config,
    });

    const startMs = now();
    try {
      const response = await withRetry(
        async () => {
          await limiter.acquire();
          return backend.models.generateContent({
            model,
            contents: params.contents,
            config,
          });
        },
        {
          sleep: deps.sleep,
          onRetry: ({ attempt, status, delayMs }) => {
            log({
              event: "llm_retry",
              stage: params.stage ?? "other",
              model,
              attempt,
              status,
              delayMs,
            });
          },
        },
      );

      const latencyMs = Math.max(0, now() - startMs);
      const usage = computeTokenUsage({
        model,
        promptTokenCount: response.usageMetadata?.promptTokenCount,
        candidatesTokenCount: response.usageMetadata?.candidatesTokenCount,
        thoughtsTokenCount: response.usageMetadata?.thoughtsTokenCount,
        toolUsePromptTokenCount: response.usageMetadata?.toolUsePromptTokenCount,
        cachedContentTokenCount: response.usageMetadata?.cachedContentTokenCount,
        totalTokenCount: response.usageMetadata?.totalTokenCount,
      });

      dailySpendUsd = Number((dailySpendUsd + usage.estimatedCostUsd).toFixed(8));

      await recordTrace({
        conversationId: params.conversationId,
        messageId: params.messageId,
        stage: params.stage ?? "other",
        model,
        inputTokens: usage.inputTokens,
        outputTokens: usage.outputTokens,
        thoughtsTokens: usage.thoughtsTokens,
        totalTokens: usage.totalTokens,
        estimatedCostUsd: usage.estimatedCostUsd,
        latencyMs,
        status: "ok",
      });

      return {
        text: response.text ?? "",
        response,
        usage,
        latencyMs,
        model,
      };
    } catch (error) {
      const latencyMs = Math.max(0, now() - startMs);
      const httpStatus = extractHttpStatus(error);
      await recordTrace({
        conversationId: params.conversationId,
        messageId: params.messageId,
        stage: params.stage ?? "other",
        model,
        inputTokens: 0,
        outputTokens: 0,
        thoughtsTokens: 0,
        totalTokens: 0,
        estimatedCostUsd: 0,
        latencyMs,
        status: "error",
        errorCode: httpStatus
          ? String(httpStatus)
          : error instanceof Error
            ? error.name
            : "UNKNOWN_ERROR",
      });
      throw error;
    }
  }

  async function embedTexts(params: EmbedTextsParams): Promise<EmbedTextsResult> {
    if (params.contents.length === 0) {
      return {
        embeddings: [],
        response: { embeddings: [] } as EmbedContentResponse,
        usage: computeTokenUsage({ model: params.model ?? deps.defaultEmbeddingModel }),
        latencyMs: 0,
        model: params.model ?? deps.defaultEmbeddingModel,
      };
    }

    assertWithinDailyBudget();
    const model = params.model ?? deps.defaultEmbeddingModel;
    assertPayloadSizeWithinLimit({ model, contents: params.contents });

    const startMs = now();
    try {
      const response = await withRetry(
        async () => {
          await limiter.acquire();
          return backend.models.embedContent({
            model,
            contents: params.contents,
          });
        },
        { sleep: deps.sleep },
      );

      const latencyMs = Math.max(0, now() - startMs);
      const usage = computeTokenUsage({
        model,
        promptTokenCount: response.usageMetadata?.promptTokenCount,
        totalTokenCount: response.usageMetadata?.totalTokenCount,
      });

      dailySpendUsd = Number((dailySpendUsd + usage.estimatedCostUsd).toFixed(8));

      await recordTrace({
        conversationId: params.conversationId,
        messageId: params.messageId,
        stage: params.stage ?? "kb_embed",
        model,
        inputTokens: usage.inputTokens,
        outputTokens: 0,
        thoughtsTokens: 0,
        totalTokens: usage.totalTokens,
        estimatedCostUsd: usage.estimatedCostUsd,
        latencyMs,
        status: "ok",
      });

      const embeddings = (response.embeddings ?? []).map((item) => item.values ?? []);
      return {
        embeddings,
        response,
        usage,
        latencyMs,
        model,
      };
    } catch (error) {
      const latencyMs = Math.max(0, now() - startMs);
      const httpStatus = extractHttpStatus(error);
      await recordTrace({
        conversationId: params.conversationId,
        messageId: params.messageId,
        stage: params.stage ?? "kb_embed",
        model,
        inputTokens: 0,
        outputTokens: 0,
        thoughtsTokens: 0,
        totalTokens: 0,
        estimatedCostUsd: 0,
        latencyMs,
        status: "error",
        errorCode: httpStatus
          ? String(httpStatus)
          : error instanceof Error
            ? error.name
            : "UNKNOWN_ERROR",
      });
      throw error;
    }
  }

  async function getRelayUsage(options?: {
    forceRefresh?: boolean;
    cacheTtlMs?: number;
  }): Promise<RelayUsageResponse> {
    const currentMs = now();
    const ttlMs = options?.cacheTtlMs ?? 15_000;
    if (!options?.forceRefresh && cachedUsage && cachedUsage.expiresAt > currentMs) {
      return cachedUsage.value;
    }

    const res = await fetchFn(`${baseUrl}/v1/usage`, {
      method: "GET",
      headers: {
        Authorization: `Bearer ${deps.apiKey}`,
        Accept: "application/json",
      },
    });

    const text = await res.text();
    let parsed: Record<string, unknown> = {};
    try {
      const json = JSON.parse(text) as unknown;
      if (json && typeof json === "object" && !Array.isArray(json)) {
        parsed = json as Record<string, unknown>;
      } else {
        parsed = { data: json };
      }
    } catch {
      parsed = { rawText: text };
    }

    const value: RelayUsageResponse = {
      ok: res.ok,
      status: res.status,
      raw: parsed,
      remainingUsd: pickNumber(parsed, [
        "remaining_usd",
        "remainingUsd",
        "remaining",
        "remaining_budget_usd",
        "budget_remaining",
      ]),
      spentUsd: pickNumber(parsed, [
        "spent_usd",
        "spentUsd",
        "used_usd",
        "usedUsd",
        "spent",
        "total_cost_usd",
      ]),
      limitUsd: pickNumber(parsed, [
        "limit_usd",
        "limitUsd",
        "budget_usd",
        "monthly_limit_usd",
        "limit",
      ]),
      checkedAt: new Date(currentMs).toISOString(),
    };

    if (res.ok) {
      cachedUsage = { value, expiresAt: currentMs + ttlMs };
    }

    return value;
  }

  return {
    generateText,
    embedTexts,
    getRelayUsage,
    getDailySpendUsd: () => {
      rollDayIfNeeded();
      return dailySpendUsd;
    },
    seedDailySpendUsd: (amountUsd: number) => {
      rollDayIfNeeded();
      dailySpendUsd = Math.max(0, amountUsd);
    },
    getRemainingRpmQuota: () => limiter.getRemaining(),
    resetForTests: () => {
      limiter.reset();
      dailySpendUsd = 0;
      cachedUsage = null;
    },
  };
}

export type LlmClient = ReturnType<typeof createLlmClient>;

let singletonClient: LlmClient | null = null;
let defaultTraceSink: TraceSink | undefined;

export function setDefaultTraceSink(sink: TraceSink | undefined): void {
  defaultTraceSink = sink;
  singletonClient = null;
}

export function getLlmClient(): LlmClient {
  if (singletonClient) {
    return singletonClient;
  }
  const env = getLlmEnv();
  singletonClient = createLlmClient({
    apiKey: env.GEMINI_FDE_TALENT_HUNT_KEY,
    baseUrl: env.GEMINI_BASE_URL,
    defaultModel: env.GEMINI_MODEL,
    defaultEmbeddingModel: env.GEMINI_EMBEDDING_MODEL,
    dailyBudgetUsd: env.DAILY_BUDGET_USD,
    traceSink: defaultTraceSink,
  });
  return singletonClient;
}
