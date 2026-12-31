import crypto from "node:crypto";
import type { NextRequest, NextResponse } from "next/server";
import { isConfiguredValue } from "@/server/env";
import { SlidingWindowLimiter } from "@/server/llm/limiter";

export const ADMIN_COOKIE_NAME = "cairn_admin";
const ADMIN_SESSION_TTL_MS = 1000 * 60 * 60 * 24; // 24 hours

let ephemeralAdminSecret: string | null = null;
const loginIpLimiters = new Map<string, SlidingWindowLimiter>();

function getSigningSecret(): string {
  const secret = process.env.SESSION_SECRET;
  if (isConfiguredValue(secret) && secret.length >= 16) {
    return secret;
  }
  if (!ephemeralAdminSecret) {
    ephemeralAdminSecret = crypto.randomBytes(32).toString("hex");
  }
  return ephemeralAdminSecret;
}

function sha256(value: string): Buffer {
  return crypto.createHash("sha256").update(value, "utf8").digest();
}

export function verifyAdminPassword(candidate: string): boolean {
  const configured = process.env.ADMIN_PASSWORD;
  if (!isConfiguredValue(configured)) {
    return false;
  }
  const a = sha256(candidate);
  const b = sha256(configured);
  return crypto.timingSafeEqual(a, b);
}

export function createAdminToken(
  nowMs: number = Date.now(),
  secret: string = getSigningSecret(),
): string {
  const exp = nowMs + ADMIN_SESSION_TTL_MS;
  const payload = `admin.${exp}`;
  const sig = crypto
    .createHmac("sha256", secret)
    .update(payload)
    .digest("base64url");
  return `${payload}.${sig}`;
}

export function verifyAdminToken(
  token: string | undefined | null,
  nowMs: number = Date.now(),
  secret: string = getSigningSecret(),
): boolean {
  if (!token || typeof token !== "string") return false;
  const parts = token.split(".");
  if (parts.length !== 3 || parts[0] !== "admin") return false;
  const exp = Number(parts[1]);
  if (!Number.isFinite(exp) || exp <= nowMs) return false;

  const payload = `${parts[0]}.${parts[1]}`;
  const expectedSig = crypto
    .createHmac("sha256", secret)
    .update(payload)
    .digest("base64url");
  const a = Buffer.from(parts[2] ?? "", "utf8");
  const b = Buffer.from(expectedSig, "utf8");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function isAdminRequest(req: NextRequest): boolean {
  const token = req.cookies.get(ADMIN_COOKIE_NAME)?.value;
  return verifyAdminToken(token);
}

export function attachAdminCookie(res: NextResponse, token: string): NextResponse {
  res.cookies.set(ADMIN_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: Math.floor(ADMIN_SESSION_TTL_MS / 1000),
  });
  return res;
}

export function clearAdminCookie(res: NextResponse): NextResponse {
  res.cookies.set(ADMIN_COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 0,
  });
  return res;
}

export async function checkAdminLoginRateLimit(ip: string): Promise<{
  allowed: boolean;
  retryAfterSec?: number;
}> {
  let limiter = loginIpLimiters.get(ip);
  if (!limiter) {
    limiter = new SlidingWindowLimiter({
      limit: 10,
      windowMs: 5 * 60_000,
      maxWaitMs: 0,
    });
    loginIpLimiters.set(ip, limiter);
  }
  try {
    await limiter.acquire();
    return { allowed: true };
  } catch (err) {
    const ms =
      err && typeof err === "object" && "retryAfterMs" in err
        ? Number((err as { retryAfterMs: number }).retryAfterMs)
        : 60_000;
    return { allowed: false, retryAfterSec: Math.max(1, Math.ceil(ms / 1000)) };
  }
}

export function resetAdminLoginRateLimitersForTests(): void {
  loginIpLimiters.clear();
}
