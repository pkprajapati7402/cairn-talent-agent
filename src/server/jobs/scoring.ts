import type { ResumeProfile } from "@/server/resume/profile";
import type { RawJobListing } from "./mcpClient";

export interface ScoredJob extends RawJobListing {
  score: number;
  matchedSkills: string[];
  missingSkills: string[];
  experienceFit: "strong" | "good" | "stretch";
  explanation: string;
}

const SKILL_ALIASES: Record<string, string> = {
  ts: "typescript",
  js: "javascript",
  nodejs: "node.js",
  "node js": "node.js",
  nextjs: "next.js",
  "next js": "next.js",
  reactjs: "react",
  "react.js": "react",
  postgres: "postgresql",
  pg: "postgresql",
  "retrieval augmented generation": "rag",
  "retrieval-augmented generation": "rag",
  "model context protocol": "mcp",
  "large language models": "llm apis",
  "large language model": "llm apis",
  llm: "llm apis",
  llms: "llm apis",
  genai: "llm apis",
  "generative ai": "llm apis",
  k8s: "kubernetes",
  tailwind: "tailwind css",
  tailwindcss: "tailwind css",
  cv: "computer vision",
  "ai agent": "ai agents",
  agentic: "ai agents",
  evals: "evaluations",
  eval: "evaluations",
};

const KNOWN_TEXT_SKILLS = [
  "Python",
  "TypeScript",
  "JavaScript",
  "React",
  "Next.js",
  "Node.js",
  "FastAPI",
  "LangChain",
  "LangGraph",
  "CrewAI",
  "RAG",
  "MCP",
  "LLM APIs",
  "Gemini",
  "OpenAI",
  "Claude",
  "AI Agents",
  "Prompt Engineering",
  "Evaluations",
  "Vector Databases",
  "PostgreSQL",
  "SQL",
  "PyTorch",
  "TensorFlow",
  "Computer Vision",
  "Docker",
  "Kubernetes",
  "AWS",
  "GCP",
  "Tailwind CSS",
  "Playwright",
];

export function normalizeSkillName(skill: string): string {
  const lower = skill.trim().toLowerCase().replace(/\s+/g, " ");
  return SKILL_ALIASES[lower] ?? lower;
}

export function extractJobRequiredSkills(job: Pick<RawJobListing, "title" | "skills" | "description">): string[] {
  const map = new Map<string, string>();
  for (const s of job.skills) {
    const norm = normalizeSkillName(s);
    if (norm && !map.has(norm)) {
      map.set(norm, s.trim());
    }
  }

  const corpus = `${job.title}\n${job.description}`.toLowerCase();
  for (const candidate of KNOWN_TEXT_SKILLS) {
    const norm = normalizeSkillName(candidate);
    if (map.has(norm)) continue;
    const escaped = candidate.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    if (new RegExp(`\\b${escaped}\\b`, "i").test(corpus)) {
      map.set(norm, candidate);
    }
  }

  return Array.from(map.values());
}

function computeExperienceFit(
  job: Pick<RawJobListing, "title" | "description">,
  profile: Pick<ResumeProfile, "yearsExperience" | "experienceLevel">,
): { fit: "strong" | "good" | "stretch"; points: number } {
  const text = `${job.title} ${job.description}`.toLowerCase();
  const yrs = profile.yearsExperience;

  const isSeniorRole = /\b(senior|sr\.?|staff|principal|lead|architect)\b/.test(text);
  const isInternOrFresher = /\b(intern|fresher|junior|jr\.?|entry[- ]level|associate)\b/.test(text);
  const minYearsMatch = text.match(/(\d{1,2})\s*\+?\s*(?:years?|yrs?)/);
  const requiredMinYears = minYearsMatch?.[1] ? Number.parseInt(minYearsMatch[1], 10) : null;

  if (yrs !== null && requiredMinYears !== null) {
    if (yrs >= requiredMinYears) return { fit: "strong", points: 10 };
    if (yrs >= requiredMinYears - 1.5) return { fit: "good", points: 7 };
    return { fit: "stretch", points: 3 };
  }

  if (isSeniorRole) {
    if (profile.experienceLevel === "senior" || profile.experienceLevel === "mid") {
      return { fit: "strong", points: 10 };
    }
    return { fit: "stretch", points: 3 };
  }

  if (isInternOrFresher) {
    if (profile.experienceLevel === "fresher" || profile.experienceLevel === "early") {
      return { fit: "strong", points: 10 };
    }
    return { fit: "good", points: 7 };
  }

  return { fit: "good", points: 8 };
}

/**
 * Pure deterministic scoring function (0-100). No side effects, no LLM calls.
 * Safe to run in both Node.js and the browser (used by What-If skill simulation).
 */
export function scoreJobForProfile(
  job: RawJobListing,
  profile: ResumeProfile,
): ScoredJob {
  const userSkillMap = new Map<string, string>();
  for (const s of profile.skills) {
    const norm = normalizeSkillName(s);
    if (norm) userSkillMap.set(norm, s);
  }

  const requiredSkills = extractJobRequiredSkills(job);
  const matchedSkills: string[] = [];
  const missingSkills: string[] = [];

  for (const reqSkill of requiredSkills) {
    const normReq = normalizeSkillName(reqSkill);
    if (userSkillMap.has(normReq)) {
      matchedSkills.push(reqSkill);
    } else {
      missingSkills.push(reqSkill);
    }
  }

  // Skill score: 0..70
  let skillScore = 0;
  if (requiredSkills.length > 0) {
    skillScore = Math.round((matchedSkills.length / requiredSkills.length) * 70);
  } else {
    // Fallback token overlap if listing did not specify structured skills
    const jobCorpus = `${job.title} ${job.description}`.toLowerCase();
    let hits = 0;
    for (const [norm, label] of userSkillMap.entries()) {
      if (jobCorpus.includes(norm)) {
        hits++;
        matchedSkills.push(label);
      }
    }
    skillScore = Math.min(60, hits * 15);
  }

  // Role alignment score: 0..20
  const titleLower = job.title.toLowerCase();
  let roleScore = 6;
  for (const role of profile.roles) {
    const roleTokens = role
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter((t) => t.length >= 2 && t !== "engineer");
    if (roleTokens.some((t) => titleLower.includes(t))) {
      roleScore = 20;
      break;
    }
  }
  if (roleScore < 20 && /\b(ai|fde|llm|full[- ]stack|software|ml)\b/.test(titleLower)) {
    roleScore = 14;
  }

  // Experience fit: 0..10
  const exp = computeExperienceFit(job, profile);
  const totalScore = Math.max(0, Math.min(100, skillScore + roleScore + exp.points));

  const explanationParts: string[] = [];
  if (matchedSkills.length > 0) {
    explanationParts.push(
      `Matches ${matchedSkills.length}${
        requiredSkills.length > 0 ? `/${requiredSkills.length}` : ""
      } skills (${matchedSkills.slice(0, 3).join(", ")})`,
    );
  } else {
    explanationParts.push("Limited direct skill overlap");
  }
  if (missingSkills.length > 0) {
    explanationParts.push(`gap in ${missingSkills.slice(0, 2).join(", ")}`);
  }

  return {
    ...job,
    score: totalScore,
    matchedSkills,
    missingSkills,
    experienceFit: exp.fit,
    explanation: explanationParts.join("; "),
  };
}

export function rankJobsForProfile(
  jobs: RawJobListing[],
  profile: ResumeProfile,
): ScoredJob[] {
  const deduped = new Map<string, RawJobListing>();
  for (const job of jobs) {
    const key = `${job.title.toLowerCase()}::${job.company.toLowerCase()}::${job.url}`;
    if (!deduped.has(key)) {
      deduped.set(key, job);
    }
  }

  return Array.from(deduped.values())
    .map((job) => scoreJobForProfile(job, profile))
    .sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      if (b.matchedSkills.length !== a.matchedSkills.length) {
        return b.matchedSkills.length - a.matchedSkills.length;
      }
      return a.title.localeCompare(b.title);
    });
}
