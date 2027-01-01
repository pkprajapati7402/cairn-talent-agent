import type { SourceCitation } from "@/server/db/chatRepo";
import type { KbSearchHit } from "@/server/kb/types";

export interface VerificationResult {
  status: "pass" | "fail";
  abstained: boolean;
  cleanedReply: string;
  citedSources: SourceCitation[];
  notes: string;
}

const ABSTENTION_PATTERNS = [
  /not in the (?:alumnx )?knowledge base/i,
  /not mentioned in the (?:alumnx )?(?:knowledge base|overview|document)/i,
  /do not have (?:that|this|enough) information/i,
  /don't have (?:that|this|enough) information/i,
  /cannot answer (?:that|this) from the (?:alumnx )?knowledge base/i,
  /no information about (?:that|this) in the (?:alumnx )?knowledge base/i,
  /cannot comply with/i,
  /i can only answer questions grounded in/i,
];

const URL_IN_TEXT_RE = /https?:\/\/[^\s)>,\]]+/gi;
const CHUNK_CITE_RE = /\[(sec-[a-z0-9-]+|addendum-[a-z0-9-]+)\]/gi;
const RUPEE_AMOUNT_RE = /₹\s*[\d,]+(?:\.\d+)?/g;

function normalizeNumericToken(token: string): string {
  return token.replace(/[₹,\s]/g, "").toLowerCase();
}

function normalizeUrlForAllowlist(url: string): string {
  return url.replace(/[.,;:!?]+$/, "").replace(/\/+$/, "").toLowerCase();
}

export function isAbstentionReply(text: string): boolean {
  return ABSTENTION_PATTERNS.some((re) => re.test(text));
}

export function verifyAssistantReply(
  draftText: string,
  retrievedHits: KbSearchHit[],
  allowedUrls: Set<string>,
  options: { hasToolJobs?: boolean; hasResumeContext?: boolean } = {},
): VerificationResult {
  const trimmed = draftText.trim();
  if (!trimmed) {
    return {
      status: "fail",
      abstained: false,
      cleanedReply:
        "I couldn't generate a verified response from the Alumnx knowledge base. Please rephrase your question.",
      citedSources: [],
      notes: "Empty model response",
    };
  }

  // 1. Check all URLs against KB/portal allowlist
  const normalizedAllowed = new Set(
    Array.from(allowedUrls).map(normalizeUrlForAllowlist),
  );
  const urlsFound = trimmed.match(URL_IN_TEXT_RE) ?? [];
  for (const rawUrl of urlsFound) {
    const norm = normalizeUrlForAllowlist(rawUrl);
    if (!normalizedAllowed.has(norm)) {
      return {
        status: "fail",
        abstained: false,
        cleanedReply:
          "I couldn't verify an external link in that response against the Alumnx knowledge base, so I withheld it. You can reach Alumnx directly at https://alumnx.com or support@alumnx.com.",
        citedSources: [],
        notes: `Unapproved URL blocked: ${rawUrl}`,
      };
    }
  }

  // 2. Check explicit honest abstention
  if (isAbstentionReply(trimmed)) {
    const cleanAbstention = trimmed.replace(CHUNK_CITE_RE, "").replace(/\s{2,}/g, " ").trim();
    return {
      status: "pass",
      abstained: true,
      cleanedReply: cleanAbstention,
      citedSources: [],
      notes: "Honest abstention verified",
    };
  }

  // 3. Verify citations exist in retrieved hits
  const hitById = new Map(retrievedHits.map((h) => [h.chunk.id.toLowerCase(), h]));
  const citedIds = new Set<string>();
  let match: RegExpExecArray | null;
  const citeRe = new RegExp(CHUNK_CITE_RE.source, "gi");
  while ((match = citeRe.exec(trimmed)) !== null) {
    if (match[1]) {
      const id = match[1].toLowerCase();
      if (hitById.has(id)) {
        citedIds.add(id);
      }
    }
  }

  // Fallback: if the model referenced Section X.Y explicitly and we retrieved that section
  if (citedIds.size === 0) {
    for (const hit of retrievedHits) {
      const sec = hit.chunk.section.replace(".", "\\.");
      if (new RegExp(`\\bsection\\s+${sec}\\b`, "i").test(trimmed)) {
        citedIds.add(hit.chunk.id.toLowerCase());
      }
    }
  }

  if (citedIds.size === 0 && !options.hasToolJobs && !options.hasResumeContext) {
    return {
      status: "fail",
      abstained: false,
      cleanedReply:
        "This question could not be verified with a matching section in the Alumnx knowledge base. Please ask about Alumnx programs, curriculum, Vijender Pochampally, projects, career advice, or the FDE Talent Hunt, or contact support@alumnx.com.",
      citedSources: [],
      notes: "Missing valid KB citation in non-abstention reply",
    };
  }

  // 4. Verify rupee amounts / key currency numbers appear in cited KB chunks
  const citedHits = Array.from(citedIds)
    .map((id) => hitById.get(id))
    .filter((h): h is KbSearchHit => Boolean(h));

  const citedCorpusNormalized = citedHits
    .map((h) => `${h.chunk.title} ${h.chunk.content}`)
    .join("\n")
    .replace(/[,\s]/g, "")
    .toLowerCase();

  const rupeeMatches = trimmed.match(RUPEE_AMOUNT_RE) ?? [];
  for (const amt of rupeeMatches) {
    const normAmt = normalizeNumericToken(amt);
    if (normAmt && !citedCorpusNormalized.includes(normAmt)) {
      return {
        status: "fail",
        abstained: false,
        cleanedReply:
          "I found a currency figure I could not verify word-for-word in the cited Alumnx knowledge base section. Please refer to the official Alumnx overview or contact support@alumnx.com.",
        citedSources: [],
        notes: `Unverified currency figure: ${amt}`,
      };
    }
  }

  const citedSources: SourceCitation[] = citedHits.map((h) => ({
    chunkId: h.chunk.id,
    section: h.chunk.section,
    title: h.chunk.title,
    quote: h.chunk.content.slice(0, 280).trim(),
    score: h.score,
  }));

  // Clean raw [sec-...] IDs into readable section references for the chat bubble
  const cleanedReply = trimmed
    .replace(CHUNK_CITE_RE, (_full, rawId: string) => {
      const hit = hitById.get(rawId.toLowerCase());
      return hit ? `(Section ${hit.chunk.section})` : "";
    })
    .replace(/\s+\)/g, ")")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

  return {
    status: "pass",
    abstained: false,
    cleanedReply,
    citedSources,
    notes: `Verified against ${citedSources.length} KB section(s)`,
  };
}
