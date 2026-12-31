import fs from "node:fs";
import path from "node:path";
import { buildKbIndex } from "@/server/kb/indexBuilder";

function loadDotEnvLocal(): void {
  const envPath = path.resolve(process.cwd(), ".env.local");
  if (!fs.existsSync(envPath)) return;
  for (const line of fs.readFileSync(envPath, "utf8").split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq === -1) continue;
    const k = trimmed.slice(0, eq).trim();
    const v = trimmed.slice(eq + 1).trim();
    if (!(k in process.env)) process.env[k] = v;
  }
}

async function main() {
  loadDotEnvLocal();
  const index = await buildKbIndex();
  console.log(
    JSON.stringify(
      {
        chunks: index.chunks.length,
        embeddingMode: index.embeddingMode,
        embeddingModel: index.embeddingModel,
        generatedAt: index.generatedAt,
      },
      null,
      2,
    ),
  );
}

main().catch((err) => {
  console.error("Failed to build KB index:", err);
  process.exit(1);
});
