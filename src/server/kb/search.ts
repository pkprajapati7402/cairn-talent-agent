import fs from "node:fs";
import path from "node:path";
import { getEnvReadiness } from "@/server/env";
import { getLlmClient } from "@/server/llm/client";
import { cosineSimilarity, scoreBm25, tokenize } from "./bm25";
import { chunkAlumnxOverview } from "./chunker";
import {
  DEFAULT_KB_SOURCE,
  type KbChunk,
  type KbIndex,
  type KbSearchHit,
} from "./types";

let cachedIndex: KbIndex | null = null;
const dynamicAddenda: KbChunk[] = [];

export function loadKbIndex(): KbIndex {
  if (cachedIndex) {
    return cachedIndex;
  }

  const indexAbs = path.join(process.cwd(), "data", "kb.index.json");
  if (fs.existsSync(indexAbs)) {
    const raw = fs.readFileSync(indexAbs, "utf8");
    cachedIndex = JSON.parse(raw) as KbIndex;
    return cachedIndex;
  }

  const sourceAbs = path.join(process.cwd(), "kb", "alumnx-overview.md");
  const rawMd = fs.readFileSync(sourceAbs, "utf8");
  const chunks = chunkAlumnxOverview(rawMd);
  cachedIndex = {
    version: 1,
    generatedAt: new Date().toISOString(),
    sourceFile: DEFAULT_KB_SOURCE,
    embeddingModel: null,
    embeddingMode: "bm25_only",
    chunks,
  };
  return cachedIndex;
}

export function resetKbIndexCacheForTests(): void {
  cachedIndex = null;
}

export function registerKbAddendumChunk(chunk: KbChunk): void {
  const existingIdx = dynamicAddenda.findIndex((c) => c.id === chunk.id);
  if (existingIdx >= 0) {
    dynamicAddenda[existingIdx] = chunk;
  } else {
    dynamicAddenda.push(chunk);
  }
}

export function getAllKbChunks(): KbChunk[] {
  const index = loadKbIndex();
  return [...index.chunks, ...dynamicAddenda];
}

export function getAllowedKbUrls(): Set<string> {
  const urls = new Set<string>([
    "https://alumnx.com",
    "https://alumnx.com/jobs",
    "https://alumnx.com/blog",
    "https://alumnx.com/fde-talent-hunt",
    "https://linkedin.com/in/vijenderp",
    "https://www.linkedin.com/in/vijenderp",
    "https://chat.whatsapp.com/IqvSblln3sbDHO5sHVXFPJ",
  ]);
  for (const chunk of getAllKbChunks()) {
    for (const url of chunk.urls) {
      urls.add(url);
    }
  }
  return urls;
}

export async function hybridSearchKb(
  query: string,
  options: {
    topK?: number;
    useEmbeddings?: boolean;
    embedQueryFn?: (q: string) => Promise<number[]>;
    chunksOverride?: KbChunk[];
  } = {},
): Promise<KbSearchHit[]> {
  const topK = options.topK ?? 5;
  const chunks = options.chunksOverride ?? getAllKbChunks();
  if (chunks.length === 0) {
    return [];
  }

  const docs = chunks.map((c) => ({
    id: c.id,
    titleTokens: tokenize(`${c.section} ${c.title}`),
    bodyTokens: tokenize(c.content),
  }));

  const bm25Results = scoreBm25(query, docs);
  const maxBm25 = Math.max(0.0001, ...bm25Results.map((r) => r.score));
  const bm25ById = new Map(bm25Results.map((r) => [r.id, r]));

  const hasChunkEmbeddings = chunks.some((c) => Array.isArray(c.embedding) && c.embedding.length > 0);
  const readiness = getEnvReadiness();
  const shouldEmbed =
    (options.useEmbeddings ?? true) &&
    hasChunkEmbeddings &&
    (Boolean(options.embedQueryFn) || readiness.llmConfigured);

  let queryEmbedding: number[] | null = null;
  if (shouldEmbed) {
    try {
      if (options.embedQueryFn) {
        queryEmbedding = await options.embedQueryFn(query);
      } else {
        const res = await getLlmClient().embedTexts({
          contents: [query],
          stage: "kb_embed",
        });
        queryEmbedding = res.embeddings[0] ?? null;
      }
    } catch {
      // Degrade gracefully to BM25 when embedding fails or budget/rate limit hits
      queryEmbedding = null;
    }
  }

  const hits: KbSearchHit[] = chunks.map((chunk) => {
    const bm25 = bm25ById.get(chunk.id);
    const bm25Score = bm25?.score ?? 0;
    const bm25Norm = bm25Score > 0 ? bm25Score / maxBm25 : 0;

    let semanticScore = 0;
    if (queryEmbedding && chunk.embedding && chunk.embedding.length > 0) {
      semanticScore = Math.max(0, cosineSimilarity(queryEmbedding, chunk.embedding));
    }

    const score =
      queryEmbedding && chunk.embedding
        ? 0.55 * semanticScore + 0.45 * bm25Norm
        : bm25Norm;

    return {
      chunk,
      score: Number(score.toFixed(4)),
      bm25Score: Number(bm25Score.toFixed(4)),
      semanticScore: Number(semanticScore.toFixed(4)),
      matchedTerms: bm25?.matchedTerms ?? [],
    };
  });

  hits.sort((a, b) => b.score - a.score);
  return hits.slice(0, topK);
}
