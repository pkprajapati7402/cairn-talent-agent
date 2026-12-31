export const RETRYABLE_HTTP_STATUSES = new Set([429, 502]);

export interface RetryOptions {
  maxAttempts?: number;
  baseDelayMs?: number;
  maxDelayMs?: number;
  retryableStatuses?: Set<number>;
  sleep?: (ms: number) => Promise<void>;
  random?: () => number;
  onRetry?: (info: {
    attempt: number;
    status: number;
    delayMs: number;
    error: unknown;
  }) => void;
}

const defaultSleep = (ms: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, ms));

export function extractHttpStatus(error: unknown): number | undefined {
  if (!error || typeof error !== "object") {
    return undefined;
  }
  const record = error as Record<string, unknown>;
  if (typeof record.status === "number") {
    return record.status;
  }
  if (typeof record.statusCode === "number") {
    return record.statusCode;
  }
  if (record.cause && typeof record.cause === "object") {
    return extractHttpStatus(record.cause);
  }
  return undefined;
}

export function extractRetryAfterMs(error: unknown): number | undefined {
  if (!error || typeof error !== "object") {
    return undefined;
  }
  const record = error as Record<string, unknown>;
  const headers = record.headers;
  let raw: string | null | undefined;
  if (headers instanceof Headers) {
    raw = headers.get("retry-after");
  } else if (headers && typeof headers === "object") {
    const h = headers as Record<string, unknown>;
    const value = h["retry-after"] ?? h["Retry-After"];
    if (typeof value === "string") {
      raw = value;
    }
  }
  if (!raw) {
    return undefined;
  }
  const asSeconds = Number(raw);
  if (Number.isFinite(asSeconds) && asSeconds >= 0) {
    return Math.round(asSeconds * 1000);
  }
  const asDate = Date.parse(raw);
  if (!Number.isNaN(asDate)) {
    return Math.max(0, asDate - Date.now());
  }
  return undefined;
}

export async function withRetry<T>(
  fn: () => Promise<T>,
  options: RetryOptions = {},
): Promise<T> {
  const maxAttempts = Math.max(1, options.maxAttempts ?? 3);
  const baseDelayMs = options.baseDelayMs ?? 400;
  const maxDelayMs = options.maxDelayMs ?? 8_000;
  const retryableStatuses = options.retryableStatuses ?? RETRYABLE_HTTP_STATUSES;
  const sleep = options.sleep ?? defaultSleep;
  const random = options.random ?? Math.random;

  let lastError: unknown;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await fn();
    } catch (error) {
      lastError = error;
      const status = extractHttpStatus(error);
      const shouldRetry =
        attempt < maxAttempts && status !== undefined && retryableStatuses.has(status);

      if (!shouldRetry) {
        throw error;
      }

      const retryAfterMs = extractRetryAfterMs(error);
      const exponentialMs = baseDelayMs * 2 ** (attempt - 1);
      const jitterMs = Math.round(exponentialMs * 0.25 * random());
      const delayMs = Math.min(
        maxDelayMs,
        retryAfterMs !== undefined ? Math.max(retryAfterMs, exponentialMs) : exponentialMs + jitterMs,
      );

      options.onRetry?.({ attempt, status, delayMs, error });
      await sleep(delayMs);
    }
  }

  throw lastError;
}
