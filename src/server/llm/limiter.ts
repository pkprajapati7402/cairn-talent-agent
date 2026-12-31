export class RateLimitError extends Error {
  readonly status = 429;
  readonly retryAfterMs: number;

  constructor(retryAfterMs: number, message?: string) {
    super(
      message ??
        `LLM rate limit reached (30 requests/minute). Retry after ${Math.ceil(retryAfterMs / 1000)}s.`,
    );
    this.name = "RateLimitError";
    this.retryAfterMs = retryAfterMs;
  }
}

export interface SlidingWindowLimiterOptions {
  limit?: number;
  windowMs?: number;
  maxWaitMs?: number;
  now?: () => number;
  sleep?: (ms: number) => Promise<void>;
}

const defaultSleep = (ms: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, ms));

export class SlidingWindowLimiter {
  private readonly limit: number;
  private readonly windowMs: number;
  private readonly maxWaitMs: number;
  private readonly now: () => number;
  private readonly sleep: (ms: number) => Promise<void>;
  private timestamps: number[] = [];

  constructor(options: SlidingWindowLimiterOptions = {}) {
    this.limit = options.limit ?? 30;
    this.windowMs = options.windowMs ?? 60_000;
    this.maxWaitMs = options.maxWaitMs ?? 2_500;
    this.now = options.now ?? Date.now;
    this.sleep = options.sleep ?? defaultSleep;
  }

  private prune(currentTime: number): void {
    const cutoff = currentTime - this.windowMs;
    while (this.timestamps.length > 0 && (this.timestamps[0] ?? 0) <= cutoff) {
      this.timestamps.shift();
    }
  }

  getRemaining(currentTime = this.now()): number {
    this.prune(currentTime);
    return Math.max(0, this.limit - this.timestamps.length);
  }

  async acquire(): Promise<void> {
    let currentTime = this.now();
    this.prune(currentTime);

    if (this.timestamps.length < this.limit) {
      this.timestamps.push(currentTime);
      return;
    }

    const oldest = this.timestamps[0] ?? currentTime;
    const waitMs = Math.max(1, oldest + this.windowMs - currentTime);

    if (waitMs > this.maxWaitMs) {
      throw new RateLimitError(waitMs);
    }

    await this.sleep(waitMs);
    currentTime = this.now();
    this.prune(currentTime);

    if (this.timestamps.length >= this.limit) {
      const nextOldest = this.timestamps[0] ?? currentTime;
      throw new RateLimitError(Math.max(1, nextOldest + this.windowMs - currentTime));
    }

    this.timestamps.push(currentTime);
  }

  reset(): void {
    this.timestamps = [];
  }
}
