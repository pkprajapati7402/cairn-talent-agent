const STOPWORDS = new Set([
  "a",
  "an",
  "and",
  "are",
  "as",
  "at",
  "be",
  "by",
  "for",
  "from",
  "how",
  "in",
  "is",
  "it",
  "of",
  "on",
  "or",
  "that",
  "the",
  "this",
  "to",
  "was",
  "what",
  "when",
  "where",
  "which",
  "who",
  "why",
  "will",
  "with",
  "you",
  "your",
]);

export function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[₹]/g, " rs ")
    .split(/[^a-z0-9+]+/i)
    .map((t) => t.trim())
    .filter((t) => t.length >= 2 && !STOPWORDS.has(t));
}

export interface Bm25Document {
  id: string;
  titleTokens: string[];
  bodyTokens: string[];
}

export interface Bm25ScoreResult {
  id: string;
  score: number;
  matchedTerms: string[];
}

export function scoreBm25(
  query: string,
  docs: Bm25Document[],
  options: { k1?: number; b?: number; titleBoost?: number } = {},
): Bm25ScoreResult[] {
  const k1 = options.k1 ?? 1.5;
  const b = options.b ?? 0.75;
  const titleBoost = options.titleBoost ?? 2.2;

  const queryTokens = Array.from(new Set(tokenize(query)));
  if (queryTokens.length === 0 || docs.length === 0) {
    return docs.map((d) => ({ id: d.id, score: 0, matchedTerms: [] }));
  }

  const N = docs.length;
  const avgDocLen =
    docs.reduce((sum, d) => sum + d.bodyTokens.length, 0) / Math.max(1, N);

  const df = new Map<string, number>();
  for (const token of queryTokens) {
    let count = 0;
    for (const d of docs) {
      if (d.bodyTokens.includes(token) || d.titleTokens.includes(token)) {
        count++;
      }
    }
    df.set(token, count);
  }

  return docs.map((d) => {
    const tf = new Map<string, number>();
    for (const t of d.bodyTokens) {
      tf.set(t, (tf.get(t) ?? 0) + 1);
    }
    const titleSet = new Set(d.titleTokens);
    const docLen = Math.max(1, d.bodyTokens.length);

    let score = 0;
    const matchedTerms: string[] = [];

    for (const qt of queryTokens) {
      const nqi = df.get(qt) ?? 0;
      if (nqi === 0) continue;
      const idf = Math.log(1 + (N - nqi + 0.5) / (nqi + 0.5));
      const freq = tf.get(qt) ?? 0;
      if (freq > 0) {
        const denom = freq + k1 * (1 - b + b * (docLen / Math.max(1, avgDocLen)));
        score += idf * ((freq * (k1 + 1)) / denom);
        matchedTerms.push(qt);
      }
      if (titleSet.has(qt)) {
        score += idf * titleBoost;
        if (!matchedTerms.includes(qt)) {
          matchedTerms.push(qt);
        }
      }
    }

    return { id: d.id, score, matchedTerms };
  });
}

export function cosineSimilarity(a: number[], b: number[]): number {
  if (a.length === 0 || b.length === 0 || a.length !== b.length) {
    return 0;
  }
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    const va = a[i] ?? 0;
    const vb = b[i] ?? 0;
    dot += va * vb;
    normA += va * va;
    normB += vb * vb;
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  if (denom === 0) return 0;
  return dot / denom;
}
