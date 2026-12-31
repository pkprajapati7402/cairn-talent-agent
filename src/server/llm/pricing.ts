export interface TokenUsageInput {
  model: string;
  promptTokenCount?: number;
  candidatesTokenCount?: number;
  thoughtsTokenCount?: number;
  toolUsePromptTokenCount?: number;
  cachedContentTokenCount?: number;
  totalTokenCount?: number;
}

export interface ComputedTokenUsage {
  inputTokens: number;
  outputTokens: number;
  thoughtsTokens: number;
  toolUsePromptTokens: number;
  cachedTokens: number;
  totalTokens: number;
  estimatedCostUsd: number;
}

interface ModelRatesPerMillion {
  inputUsd: number;
  outputUsd: number;
  cachedInputUsd: number;
}

// Local cost estimates per 1M tokens for per-query/stage attribution.
// Authoritative remaining monthly credit comes from GET /v1/usage.
const MODEL_RATES: Record<string, ModelRatesPerMillion> = {
  "gemini-3.5-flash-lite": {
    inputUsd: 0.1,
    outputUsd: 0.4,
    cachedInputUsd: 0.025,
  },
  "gemini-2.5-flash-lite": {
    inputUsd: 0.1,
    outputUsd: 0.4,
    cachedInputUsd: 0.025,
  },
  "gemini-embedding-001": {
    inputUsd: 0.02,
    outputUsd: 0,
    cachedInputUsd: 0.02,
  },
};

const DEFAULT_RATE: ModelRatesPerMillion = {
  inputUsd: 0.1,
  outputUsd: 0.4,
  cachedInputUsd: 0.025,
};

export function getModelRates(model: string): ModelRatesPerMillion {
  return MODEL_RATES[model] ?? DEFAULT_RATE;
}

export function computeTokenUsage(input: TokenUsageInput): ComputedTokenUsage {
  const promptTokens = Math.max(0, input.promptTokenCount ?? 0);
  const cachedTokens = Math.max(0, Math.min(promptTokens, input.cachedContentTokenCount ?? 0));
  const toolUsePromptTokens = Math.max(0, input.toolUsePromptTokenCount ?? 0);
  const outputTokens = Math.max(0, input.candidatesTokenCount ?? 0);
  const thoughtsTokens = Math.max(0, input.thoughtsTokenCount ?? 0);

  const nonCachedInputTokens = Math.max(0, promptTokens - cachedTokens) + toolUsePromptTokens;
  const totalInputTokens = promptTokens + toolUsePromptTokens;
  const billedOutputTokens = outputTokens + thoughtsTokens;

  const computedTotal = totalInputTokens + billedOutputTokens;
  const totalTokens = Math.max(computedTotal, input.totalTokenCount ?? 0);

  const rates = getModelRates(input.model);
  const cost =
    (nonCachedInputTokens / 1_000_000) * rates.inputUsd +
    (cachedTokens / 1_000_000) * rates.cachedInputUsd +
    (billedOutputTokens / 1_000_000) * rates.outputUsd;

  return {
    inputTokens: totalInputTokens,
    outputTokens,
    thoughtsTokens,
    toolUsePromptTokens,
    cachedTokens,
    totalTokens,
    estimatedCostUsd: Number(cost.toFixed(8)),
  };
}
