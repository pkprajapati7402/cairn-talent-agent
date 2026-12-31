import fs from "node:fs";
import path from "node:path";
import { getEnvReadiness } from "@/server/env";
import { getLlmClient } from "@/server/llm/client";
import { chunkAlumnxOverview } from "./chunker";
import {
  DEFAULT_KB_INDEX_PATH,
  DEFAULT_KB_SOURCE,
  type KbChunk,
  type KbIndex,
} from "./types";

export { DEFAULT_KB_INDEX_PATH, DEFAULT_KB_SOURCE };

export async function buildKbIndex(options: {
  sourcePath?: string;
  outPath?: string;
  withEmbeddings?: boolean;
} = {}): Promise<KbIndex> {
  const sourceRel = options.sourcePath ?? DEFAULT_KB_SOURCE;
  const outRel = options.outPath ?? DEFAULT_KB_INDEX_PATH;
  const sourceAbs = options.sourcePath
    ? path.resolve(/*turbopackIgnore: true*/ process.cwd(), sourceRel)
    : path.join(process.cwd(), "kb", "alumnx-overview.md");
  const outAbs = options.outPath
    ? path.resolve(/*turbopackIgnore: true*/ process.cwd(), outRel)
    : path.join(process.cwd(), "data", "kb.index.json");

  const raw = fs.readFileSync(sourceAbs, "utf8");
  const chunks: KbChunk[] = chunkAlumnxOverview(raw);

  const readiness = getEnvReadiness();
  const shouldEmbed = options.withEmbeddings ?? readiness.llmConfigured;

  let embeddingMode: "hybrid" | "bm25_only" = "bm25_only";
  let embeddingModel: string | null = null;

  if (shouldEmbed && chunks.length > 0) {
    const client = getLlmClient();
    const texts = chunks.map(
      (c) => `Section ${c.section}: ${c.title}\n\n${c.content}`,
    );
    // Embed in batches of 12 to stay comfortably below the 200 KB request limit
    const batchSize = 12;
    const allEmbeddings: number[][] = [];
    for (let i = 0; i < texts.length; i += batchSize) {
      const slice = texts.slice(i, i + batchSize);
      const res = await client.embedTexts({
        contents: slice,
        stage: "kb_embed",
      });
      allEmbeddings.push(...res.embeddings);
    }

    if (allEmbeddings.length === chunks.length) {
      for (let i = 0; i < chunks.length; i++) {
        const chunk = chunks[i];
        const vec = allEmbeddings[i];
        if (chunk && vec && vec.length > 0) {
          chunk.embedding = vec;
        }
      }
      embeddingMode = "hybrid";
      embeddingModel = readiness.geminiEmbeddingModel;
    }
  }

  const index: KbIndex = {
    version: 1,
    generatedAt: new Date().toISOString(),
    sourceFile: sourceRel,
    embeddingModel,
    embeddingMode,
    chunks,
  };

  fs.mkdirSync(path.dirname(outAbs), { recursive: true });
  fs.writeFileSync(outAbs, JSON.stringify(index, null, 2), "utf8");
  return index;
}
