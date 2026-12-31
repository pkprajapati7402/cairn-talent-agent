import fs from "node:fs";
import path from "node:path";
import { getEnvReadiness } from "@/server/env";
import { getLlmClient } from "@/server/llm/client";
import { ensureSchema } from "@/server/db/migrate";
import { pingDatabase } from "@/server/db";

function loadDotEnvLocal(): void {
  const envPath = path.resolve(process.cwd(), ".env.local");
  if (!fs.existsSync(envPath)) {
    return;
  }
  const lines = fs.readFileSync(envPath, "utf8").split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) {
      continue;
    }
    const eqIdx = trimmed.indexOf("=");
    if (eqIdx === -1) {
      continue;
    }
    const key = trimmed.slice(0, eqIdx).trim();
    const val = trimmed.slice(eqIdx + 1).trim();
    if (!(key in process.env)) {
      process.env[key] = val;
    }
  }
}

async function main(): Promise<void> {
  loadDotEnvLocal();
  const readiness = getEnvReadiness();
  console.log("Phase 1 readiness:", JSON.stringify(readiness, null, 2));

  if (readiness.databaseConfigured) {
    const ok = await pingDatabase();
    const statements = await ensureSchema();
    console.log(`Database reachable=${ok}, ensured ${statements} schema statements.`);
  } else {
    console.log("Database check skipped: DATABASE_URL is still a placeholder.");
  }

  if (readiness.llmConfigured) {
    const client = getLlmClient();
    const usage = await client.getRelayUsage({ forceRefresh: true });
    console.log(
      "GET /v1/usage:",
      JSON.stringify({
        ok: usage.ok,
        status: usage.status,
        remainingUsd: usage.remainingUsd,
        spentUsd: usage.spentUsd,
        limitUsd: usage.limitUsd,
      }),
    );

    const res = await client.generateText({
      stage: "health_check",
      contents: "Reply with the single word OK.",
      config: { maxOutputTokens: 16, temperature: 0 },
    });
    console.log(
      "Live LLM call:",
      JSON.stringify({
        model: res.model,
        text: res.text.trim(),
        usage: res.usage,
        latencyMs: res.latencyMs,
      }),
    );
  } else {
    console.log(
      "Live LLM & /v1/usage checks skipped: GEMINI_FDE_TALENT_HUNT_KEY is still a placeholder.",
    );
  }
}

main().catch((err) => {
  console.error("Phase 1 check failed:", err instanceof Error ? err.message : err);
  process.exit(1);
});
