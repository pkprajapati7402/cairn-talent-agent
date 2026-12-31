export const DEFAULT_KB_SOURCE = "kb/alumnx-overview.md";
export const DEFAULT_KB_INDEX_PATH = "data/kb.index.json";

export interface KbChunk {
  id: string;
  section: string;
  title: string;
  content: string;
  sourceFile: string;
  urls: string[];
  embedding?: number[];
  isAddendum?: boolean;
  addedAt?: string;
}

export interface KbIndex {
  version: number;
  generatedAt: string;
  sourceFile: string;
  embeddingModel: string | null;
  embeddingMode: "hybrid" | "bm25_only";
  chunks: KbChunk[];
}

export interface KbSearchHit {
  chunk: KbChunk;
  score: number;
  bm25Score: number;
  semanticScore: number;
  matchedTerms: string[];
}
