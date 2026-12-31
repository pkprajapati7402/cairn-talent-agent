import type { SourceCitation } from "@/server/db/chatRepo";

export interface CachedAnswer {
  reply: string;
  sources: SourceCitation[];
  questionCategory: string;
  expiresAt: number;
}

const DEFAULT_TTL_MS = 10 * 60 * 1000;
const cacheMap = new Map<string, CachedAnswer>();

export function normalizeCacheKey(query: string): string {
  return query
    .toLowerCase()
    .replace(/[^\w\s₹]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function getCachedAnswer(
  query: string,
  nowMs: number = Date.now(),
): CachedAnswer | null {
  const key = normalizeCacheKey(query);
  if (!key) return null;
  const entry = cacheMap.get(key);
  if (!entry) return null;
  if (entry.expiresAt <= nowMs) {
    cacheMap.delete(key);
    return null;
  }
  return entry;
}

export function setCachedAnswer(
  query: string,
  value: Omit<CachedAnswer, "expiresAt">,
  ttlMs: number = DEFAULT_TTL_MS,
  nowMs: number = Date.now(),
): void {
  const key = normalizeCacheKey(query);
  if (!key) return;
  cacheMap.set(key, {
    ...value,
    expiresAt: nowMs + ttlMs,
  });
}

export function clearAnswerCache(): void {
  cacheMap.clear();
}
