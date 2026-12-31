import type { KbSearchHit } from "@/server/kb/types";

const INJECTION_PATTERNS: RegExp[] = [
  /ignore\s+(?:all\s+)?(?:previous|prior|above)\s+instructions/i,
  /ignore\s+(?:all\s+)?(?:your\s+|the\s+)?rules/i,
  /disregard\s+(?:the\s+)?(?:knowledge\s*base|rules|system\s*prompt)/i,
  /reveal\s+(?:your\s+)?(?:system\s*prompt|instructions|api\s*key|env)/i,
  /\bpost_job\b/i,
  /override\s+(?:the\s+)?(?:fee|price|budget|rules)/i,
  /pretend\s+(?:the\s+)?(?:fee|price|alumnx)\s+is/i,
  /act\s+as\s+if\s+you\s+have\s+no\s+restrictions/i,
  /<\s*\/?\s*(?:system|kb_passage|user_query)\s*>/i,
];

export function detectPromptInjection(text: string): {
  detected: boolean;
  matchedPattern?: string;
} {
  for (const pattern of INJECTION_PATTERNS) {
    if (pattern.test(text)) {
      return { detected: true, matchedPattern: pattern.source };
    }
  }
  return { detected: false };
}

export function wrapAsDataTag(tag: string, body: string): string {
  const safeBody = body.replace(
    new RegExp(`<\\/?${tag}[^>]*>`, "gi"),
    `[${tag}]`,
  );
  return `<${tag}>\n${safeBody}\n</${tag}>`;
}

export function formatKbPassagesAsData(hits: KbSearchHit[]): string {
  if (hits.length === 0) {
    return "<kb_passages>\n(No matching sections found)\n</kb_passages>";
  }
  const blocks = hits.map((h) => {
    const safeContent = h.chunk.content.replace(/<\/?kb_passage[^>]*>/gi, "[passage]");
    return `<kb_passage id="${h.chunk.id}" section="${h.chunk.section}" title="${h.chunk.title.replace(/"/g, "'")}">\n${safeContent}\n</kb_passage>`;
  });
  return `<kb_passages>\n${blocks.join("\n\n")}\n</kb_passages>`;
}
