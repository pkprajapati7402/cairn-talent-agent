import { NextResponse } from "next/server";
import { pingDatabase } from "@/server/db";
import { getEnvReadiness } from "@/server/env";

export const dynamic = "force-dynamic";

export async function GET() {
  const readiness = getEnvReadiness();
  let dbReachable = false;

  if (readiness.databaseConfigured) {
    try {
      dbReachable = await pingDatabase();
    } catch {
      dbReachable = false;
    }
  }

  return NextResponse.json({
    ok: true,
    llmConfigured: readiness.llmConfigured,
    databaseConfigured: readiness.databaseConfigured,
    databaseReachable: dbReachable,
    mcpConfigured: readiness.mcpConfigured,
    model: readiness.geminiModel,
    embeddingModel: readiness.geminiEmbeddingModel,
    dailyBudgetUsd: readiness.dailyBudgetUsd,
  });
}
