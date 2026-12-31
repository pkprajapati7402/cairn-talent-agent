import { getEnvReadiness } from "@/server/env";
import { getLlmClient, type RelayUsageResponse } from "./client";

export type BudgetGovernorMode = "normal" | "conserve" | "limited";

export interface BudgetGovernorStatus {
  mode: BudgetGovernorMode;
  remainingUsd: number | null;
  limitUsd: number;
  remainingPct: number | null;
  reason: string;
  skipAiSentiment: boolean;
  cacheFirst: boolean;
  rateLimitedUntilMs: number | null;
}

const MONTHLY_RELAY_DEFAULT_LIMIT_USD = 0.55;
let rateLimitedUntilMs: number | null = null;
let cachedRelayUsage: { data: RelayUsageResponse; expiresAt: number } | null = null;

export function markRelayRateLimited(
  cooldownMs = 45_000,
  nowMs: number = Date.now(),
): void {
  rateLimitedUntilMs = nowMs + cooldownMs;
}

export function resetBudgetGovernorForTests(): void {
  rateLimitedUntilMs = null;
  cachedRelayUsage = null;
}

export async function getBudgetGovernorStatus(options: {
  relayUsageOverride?: RelayUsageResponse | null;
  dailySpendOverride?: number;
  dailyBudgetOverride?: number;
  nowMs?: number;
} = {}): Promise<BudgetGovernorStatus> {
  const nowMs = options.nowMs ?? Date.now();
  const readiness = getEnvReadiness();

  if (rateLimitedUntilMs !== null && rateLimitedUntilMs > nowMs) {
    return {
      mode: "limited",
      remainingUsd: 0,
      limitUsd: MONTHLY_RELAY_DEFAULT_LIMIT_USD,
      remainingPct: 0,
      reason: "Relay 429 rate-limit cooldown active; quoting KB directly.",
      skipAiSentiment: true,
      cacheFirst: true,
      rateLimitedUntilMs,
    };
  }

  let relayUsage: RelayUsageResponse | null = options.relayUsageOverride ?? null;
  if (relayUsage === null && options.relayUsageOverride === undefined && readiness.llmConfigured) {
    if (cachedRelayUsage && cachedRelayUsage.expiresAt > nowMs) {
      relayUsage = cachedRelayUsage.data;
    } else {
      try {
        relayUsage = await getLlmClient().getRelayUsage();
        if (relayUsage.ok) {
          cachedRelayUsage = { data: relayUsage, expiresAt: nowMs + 30_000 };
        }
      } catch {
        relayUsage = null;
      }
    }
  }

  // Check local daily spend cap if configured
  const dailyBudget = options.dailyBudgetOverride ?? readiness.dailyBudgetUsd;
  const dailySpend =
    options.dailySpendOverride ??
    (readiness.llmConfigured ? getLlmClient().getDailySpendUsd() : 0);

  if (dailySpend >= dailyBudget) {
    return {
      mode: "limited",
      remainingUsd: 0,
      limitUsd: dailyBudget,
      remainingPct: 0,
      reason: "Daily spend cap reached; assistant is in limited mode.",
      skipAiSentiment: true,
      cacheFirst: true,
      rateLimitedUntilMs: null,
    };
  }

  if (relayUsage && relayUsage.remainingUsd !== null) {
    const limitUsd = relayUsage.limitUsd ?? MONTHLY_RELAY_DEFAULT_LIMIT_USD;
    const remainingUsd = Math.max(0, relayUsage.remainingUsd);
    const remainingPct =
      limitUsd > 0 ? Math.round((remainingUsd / limitUsd) * 100) : 0;

    if (remainingUsd <= 0) {
      return {
        mode: "limited",
        remainingUsd: 0,
        limitUsd,
        remainingPct: 0,
        reason: "Monthly relay credit exhausted ($0 remaining); assistant is in limited mode.",
        skipAiSentiment: true,
        cacheFirst: true,
        rateLimitedUntilMs: null,
      };
    }

    if (remainingPct < 20) {
      return {
        mode: "conserve",
        remainingUsd,
        limitUsd,
        remainingPct,
        reason: `Relay credit below 20% (${remainingPct}% remaining): prioritizing cache and skipping AI sentiment.`,
        skipAiSentiment: true,
        cacheFirst: true,
        rateLimitedUntilMs: null,
      };
    }

    return {
      mode: "normal",
      remainingUsd,
      limitUsd,
      remainingPct,
      reason: "Healthy budget",
      skipAiSentiment: false,
      cacheFirst: false,
      rateLimitedUntilMs: null,
    };
  }

  // Fallback to local daily budget ratio when relay /v1/usage has not been polled yet
  const localRemaining = Math.max(0, dailyBudget - dailySpend);
  const localPct = dailyBudget > 0 ? Math.round((localRemaining / dailyBudget) * 100) : 100;

  if (localPct < 20) {
    return {
      mode: "conserve",
      remainingUsd: Number(localRemaining.toFixed(6)),
      limitUsd: dailyBudget,
      remainingPct: localPct,
      reason: `Daily budget below 20% (${localPct}% remaining): prioritizing cache and skipping AI sentiment.`,
      skipAiSentiment: true,
      cacheFirst: true,
      rateLimitedUntilMs: null,
    };
  }

  return {
    mode: "normal",
    remainingUsd: Number(localRemaining.toFixed(6)),
    limitUsd: dailyBudget,
    remainingPct: localPct,
    reason: readiness.llmConfigured
      ? "Healthy daily budget"
      : "Relay key placeholder; running deterministic KB fallback",
    skipAiSentiment: false,
    cacheFirst: false,
    rateLimitedUntilMs: null,
  };
}
