import { getAllKbChunks } from "./search";
import type { KbChunk } from "./types";

export interface SkillProgrammeMatch {
  skill: string;
  programmeName: string;
  section: string;
  title: string;
  quote: string;
}

const SKILL_KB_TERMS: Record<string, string[]> = {
  rag: ["rag", "retrieval-augmented generation", "retrieval augmented generation"],
  mcp: ["mcp", "model context protocol"],
  langchain: ["langchain"],
  langgraph: ["langgraph"],
  crewai: ["crewai"],
  "llm apis": ["llm api", "llm apis", "gemini", "claude", "openai"],
  gemini: ["gemini"],
  openai: ["openai"],
  claude: ["claude"],
  "ai agents": ["ai agent", "ai agents", "agentic"],
  evaluations: ["evals", "ragas", "langsmith", "evaluation"],
  "vector databases": ["vector database", "vector databases", "vector embeddings"],
  "computer vision": ["computer vision", "fruit-detection"],
  python: ["python"],
  fastapi: ["fastapi"],
  react: ["react"],
};

function findMatchingQuote(content: string, terms: string[]): string | null {
  const lines = content
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 10);

  for (const line of lines) {
    const lower = line.toLowerCase();
    for (const term of terms) {
      const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const match = lower.match(new RegExp(`\\b${escaped}\\b`, "i"));
      if (match && match.index !== undefined) {
        if (line.length <= 260) return line;
        const start = Math.max(0, match.index - 90);
        const end = Math.min(line.length, start + 260);
        const prefix = start > 0 ? "…" : "";
        const suffix = end < line.length ? "…" : "";
        return `${prefix}${line.slice(start, end).trim()}${suffix}`;
      }
    }
  }
  return null;
}

/**
 * Matches a missing skill strictly against Alumnx programme KB sections (Section 3.*).
 * If no KB programme section literally mentions the skill, returns null (no suggestion).
 */
export function matchSkillToAlumnxProgramme(
  skill: string,
  chunksOverride?: KbChunk[],
): SkillProgrammeMatch | null {
  const clean = skill.trim();
  if (!clean) return null;

  const lower = clean.toLowerCase();
  const terms = SKILL_KB_TERMS[lower] ?? [lower];

  const allChunks = chunksOverride ?? getAllKbChunks();
  const programmeChunks = allChunks.filter((c) => c.section.startsWith("3"));

  for (const chunk of programmeChunks) {
    const quote = findMatchingQuote(chunk.content, terms);
    if (quote) {
      const programmeName = chunk.section.startsWith("3.2")
        ? "Personalised AI Mentorship"
        : "AI FDE Accelerator";
      return {
        skill: clean,
        programmeName,
        section: chunk.section,
        title: chunk.title,
        quote,
      };
    }
  }

  return null;
}

export function matchSkillsToProgrammes(
  skills: string[],
  chunksOverride?: KbChunk[],
): Record<string, SkillProgrammeMatch> {
  const out: Record<string, SkillProgrammeMatch> = {};
  for (const skill of skills) {
    const match = matchSkillToAlumnxProgramme(skill, chunksOverride);
    if (match) {
      out[skill] = match;
    }
  }
  return out;
}
