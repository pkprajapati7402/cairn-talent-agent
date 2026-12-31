import type { KbChunk } from "./types";

const TOP_SECTION_RE = /^(\d+)\.\s{2,}(.+)$/;
const SUB_SECTION_RE = /^(\d+\.\d+)\s{2,}(.+)$/;
const URL_RE = /(?:https?:\/\/[^\s)>,]+|(?:alumnx\.com|linkedin\.com|chat\.whatsapp\.com)[^\s)>,]*)/gi;

export function extractUrls(text: string): string[] {
  const matches = text.match(URL_RE) ?? [];
  const normalized = new Set<string>();
  for (const raw of matches) {
    const cleaned = raw.replace(/[.,;:!?]+$/, "");
    if (!cleaned) continue;
    normalized.add(
      cleaned.startsWith("http://") || cleaned.startsWith("https://")
        ? cleaned
        : `https://${cleaned}`,
    );
  }
  return Array.from(normalized);
}

function slugify(input: string): string {
  return input
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
}

function splitSection31(lines: string[], baseSection: string, baseTitle: string): KbChunk[] {
  const text = lines.join("\n").trim();
  const curriculumMarker = "Curriculum, week by week";
  const plansMarker = "What you will be able to do";

  const currIdx = text.indexOf(curriculumMarker);
  const plansIdx = text.indexOf(plansMarker);

  if (currIdx === -1 || plansIdx === -1 || plansIdx <= currIdx) {
    return [
      {
        id: "sec-3-1-accelerator",
        section: baseSection,
        title: baseTitle,
        content: text,
        sourceFile: "kb/alumnx-overview.md",
        urls: extractUrls(text),
      },
    ];
  }

  const overviewPart = text.slice(0, currIdx).trim();
  const curriculumPart = text.slice(currIdx, plansIdx).trim();
  const plansPart = text.slice(plansIdx).trim();

  return [
    {
      id: "sec-3-1-accelerator-schedule",
      section: "3.1",
      title: "AI FDE Accelerator — Overview & Weekly Schedule",
      content: overviewPart,
      sourceFile: "kb/alumnx-overview.md",
      urls: extractUrls(overviewPart),
    },
    {
      id: "sec-3-1-accelerator-curriculum",
      section: "3.1",
      title: "AI FDE Accelerator — 6-Week Curriculum & Capstone",
      content: curriculumPart,
      sourceFile: "kb/alumnx-overview.md",
      urls: extractUrls(curriculumPart),
    },
    {
      id: "sec-3-1-accelerator-plans",
      section: "3.1",
      title: "AI FDE Accelerator — Outcomes & Two Plans (Standard vs Placement)",
      content: plansPart,
      sourceFile: "kb/alumnx-overview.md",
      urls: extractUrls(plansPart),
    },
  ];
}

/**
 * Chunks kb/alumnx-overview.md deterministically by section and subsection headings.
 * Only kb/alumnx-overview.md (never kb/overview.md hackathon rules) is treated as Alumnx factual KB.
 */
export function chunkAlumnxOverview(rawMarkdown: string): KbChunk[] {
  const lines = rawMarkdown.split(/\r?\n/);

  // Skip the table-of-contents lines at the top before "1.  About Alumnx AI Labs"
  const startIndex = lines.findIndex((line) => TOP_SECTION_RE.test(line.trim()));
  const bodyLines = startIndex >= 0 ? lines.slice(startIndex) : lines;

  interface RawSection {
    section: string;
    title: string;
    lines: string[];
  }

  const sections: RawSection[] = [];
  let current: RawSection | null = null;
  let currentTopSection = "";

  for (const line of bodyLines) {
    const trimmed = line.trim();
    const subMatch = trimmed.match(SUB_SECTION_RE);
    const topMatch = trimmed.match(TOP_SECTION_RE);

    if (subMatch && subMatch[1] && subMatch[2]) {
      if (current && current.lines.join("\n").trim().length > 0) {
        sections.push(current);
      }
      current = {
        section: subMatch[1],
        title: subMatch[2].trim(),
        lines: [trimmed],
      };
      continue;
    }

    if (topMatch && topMatch[1] && topMatch[2]) {
      if (current && current.lines.join("\n").trim().length > 0) {
        sections.push(current);
      }
      currentTopSection = topMatch[1];
      current = {
        section: currentTopSection,
        title: topMatch[2].trim(),
        lines: [trimmed],
      };
      continue;
    }

    if (current) {
      current.lines.push(line);
    }
  }

  if (current && current.lines.join("\n").trim().length > 0) {
    sections.push(current);
  }

  const chunks: KbChunk[] = [];
  for (const sec of sections) {
    if (sec.section === "3.1") {
      chunks.push(...splitSection31(sec.lines, sec.section, sec.title));
      continue;
    }

    const content = sec.lines.join("\n").trim();
    // Skip very tiny heading-only transitions if empty
    if (content.length < 25) {
      continue;
    }
    chunks.push({
      id: `sec-${sec.section.replace(/\./g, "-")}-${slugify(sec.title)}`,
      section: sec.section,
      title: sec.title,
      content,
      sourceFile: "kb/alumnx-overview.md",
      urls: extractUrls(content),
    });
  }

  return chunks;
}
