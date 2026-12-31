import type { NextRequest } from "next/server";
import { SlidingWindowLimiter } from "@/server/llm/limiter";

const sessionLimiters = new Map<string, SlidingWindowLimiter>();
const ipLimiters = new Map<string, SlidingWindowLimiter>();

export function getClientIp(req: NextRequest): string {
  const xff = req.headers.get("x-forwarded-for");
  if (xff) {
    const first = xff.split(",")[0]?.trim();
    if (first) return first;
  }
  return req.headers.get("x-real-ip")?.trim() || "unknown";
}

export async function checkSessionAndIpRateLimit(
  sessionId: string,
  ip: string,
): Promise<{ allowed: boolean; retryAfterSec?: number; reason?: string }> {
  let sLimiter = sessionLimiters.get(sessionId);
  if (!sLimiter) {
    sLimiter = new SlidingWindowLimiter({
      limit: 20,
      windowMs: 60_000,
      maxWaitMs: 0,
    });
    sessionLimiters.set(sessionId, sLimiter);
  }

  let iLimiter = ipLimiters.get(ip);
  if (!iLimiter) {
    iLimiter = new SlidingWindowLimiter({
      limit: 45,
      windowMs: 60_000,
      maxWaitMs: 0,
    });
    ipLimiters.set(ip, iLimiter);
  }

  try {
    await sLimiter.acquire();
  } catch (err) {
    const ms =
      err && typeof err === "object" && "retryAfterMs" in err
        ? Number((err as { retryAfterMs: number }).retryAfterMs)
        : 60_000;
    return {
      allowed: false,
      retryAfterSec: Math.max(1, Math.ceil(ms / 1000)),
      reason: "Session rate limit exceeded. Please wait a moment before sending another message.",
    };
  }

  try {
    await iLimiter.acquire();
  } catch (err) {
    const ms =
      err && typeof err === "object" && "retryAfterMs" in err
        ? Number((err as { retryAfterMs: number }).retryAfterMs)
        : 60_000;
    return {
      allowed: false,
      retryAfterSec: Math.max(1, Math.ceil(ms / 1000)),
      reason: "Too many requests from this network. Please retry shortly.",
    };
  }

  return { allowed: true };
}

export function isSameOriginWrite(req: NextRequest): boolean {
  const origin = req.headers.get("origin");
  const host =
    req.headers.get("x-forwarded-host") || req.headers.get("host");

  if (!origin) {
    // Allow non-browser / server-side requests without Origin header,
    // unless Referer explicitly indicates a different host.
    const referer = req.headers.get("referer");
    if (!referer || !host) return true;
    try {
      return new URL(referer).host === host;
    } catch {
      return false;
    }
  }

  if (!host) return false;
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

export function resetRateLimitersForTests(): void {
  sessionLimiters.clear();
  ipLimiters.clear();
}
