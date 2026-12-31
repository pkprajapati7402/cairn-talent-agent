import crypto from "node:crypto";
import type { NextRequest, NextResponse } from "next/server";
import { isConfiguredValue } from "@/server/env";

export const SESSION_COOKIE_NAME = "cairn_sid";
const SESSION_MAX_AGE_SEC = 60 * 60 * 24 * 30; // 30 days

// Dev/test fallback only when SESSION_SECRET is unset (e.g. unit tests)
let ephemeralDevSecret: string | null = null;

function getSessionSecret(): string {
  const configured = process.env.SESSION_SECRET;
  if (isConfiguredValue(configured) && configured.length >= 16) {
    return configured;
  }
  if (!ephemeralDevSecret) {
    ephemeralDevSecret = crypto.randomBytes(32).toString("hex");
  }
  return ephemeralDevSecret;
}

function signPayload(sessionId: string, secret: string): string {
  return crypto
    .createHmac("sha256", secret)
    .update(sessionId)
    .digest("base64url");
}

export function createSignedSessionToken(
  sessionId: string = crypto.randomUUID(),
  secret: string = getSessionSecret(),
): string {
  const sig = signPayload(sessionId, secret);
  return `${sessionId}.${sig}`;
}

export function verifySignedSessionToken(
  token: string | undefined | null,
  secret: string = getSessionSecret(),
): string | null {
  if (!token || typeof token !== "string") {
    return null;
  }
  const dotIdx = token.indexOf(".");
  if (dotIdx <= 0) {
    return null;
  }
  const sessionId = token.slice(0, dotIdx);
  const providedSig = token.slice(dotIdx + 1);
  if (!sessionId || !providedSig) {
    return null;
  }
  // Strict UUID / safe token check
  if (!/^[a-zA-Z0-9_-]{12,64}$/.test(sessionId)) {
    return null;
  }

  const expectedSig = signPayload(sessionId, secret);
  const a = Buffer.from(providedSig, "utf8");
  const b = Buffer.from(expectedSig, "utf8");
  if (a.length !== b.length) {
    return null;
  }
  if (!crypto.timingSafeEqual(a, b)) {
    return null;
  }
  return sessionId;
}

export function resolveSession(req: NextRequest): {
  sessionId: string;
  isNew: boolean;
  token: string;
} {
  const raw = req.cookies.get(SESSION_COOKIE_NAME)?.value;
  const verified = verifySignedSessionToken(raw);
  if (verified) {
    return {
      sessionId: verified,
      isNew: false,
      token: raw as string,
    };
  }
  const sessionId = crypto.randomUUID();
  return {
    sessionId,
    isNew: true,
    token: createSignedSessionToken(sessionId),
  };
}

export function attachSessionCookie(
  res: NextResponse,
  token: string,
): NextResponse {
  res.cookies.set(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: SESSION_MAX_AGE_SEC,
  });
  return res;
}

export function clearSessionCookie(res: NextResponse): NextResponse {
  res.cookies.set(SESSION_COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 0,
  });
  return res;
}
