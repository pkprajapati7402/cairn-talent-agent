import { neon, type NeonQueryFunction } from "@neondatabase/serverless";
import { getDatabaseEnv, isConfiguredValue } from "@/server/env";
import type { LlmTraceRecord } from "@/server/llm/client";

export type SqlClient = NeonQueryFunction<false, false>;

let cachedSql: SqlClient | null = null;

export function isDatabaseConfigured(): boolean {
  const url = process.env.DATABASE_URL;
  return (
    isConfiguredValue(url) &&
    (url.startsWith("postgres://") || url.startsWith("postgresql://"))
  );
}

export function getSql(): SqlClient {
  if (cachedSql) {
    return cachedSql;
  }
  const { DATABASE_URL } = getDatabaseEnv();
  cachedSql = neon(DATABASE_URL);
  return cachedSql;
}

export function resetDbClientForTests(): void {
  cachedSql = null;
}

export async function recordLlmTrace(trace: LlmTraceRecord): Promise<void> {
  if (!isDatabaseConfigured()) {
    return;
  }
  const sql = getSql();
  await sql`
    INSERT INTO llm_traces (
      conversation_id,
      message_id,
      stage,
      model,
      input_tokens,
      output_tokens,
      thoughts_tokens,
      total_tokens,
      estimated_cost_usd,
      latency_ms,
      status,
      error_code
    ) VALUES (
      ${trace.conversationId ?? null}::uuid,
      ${trace.messageId ?? null}::uuid,
      ${trace.stage},
      ${trace.model},
      ${trace.inputTokens},
      ${trace.outputTokens},
      ${trace.thoughtsTokens},
      ${trace.totalTokens},
      ${trace.estimatedCostUsd},
      ${trace.latencyMs},
      ${trace.status},
      ${trace.errorCode ?? null}
    )
  `;
}

export async function pingDatabase(): Promise<boolean> {
  if (!isDatabaseConfigured()) {
    return false;
  }
  const sql = getSql();
  const rows = await sql`SELECT 1 AS ok`;
  return Array.isArray(rows) && rows.length > 0;
}
