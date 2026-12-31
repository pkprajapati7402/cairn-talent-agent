import fs from "node:fs";
import path from "node:path";

export interface KbAuditFact {
  source: "kb" | "guide";
  topic: string;
  kind: "date" | "fee" | "duration";
  value: string;
  context: string;
}

export interface KbConflict {
  topic: string;
  kind: "date" | "fee" | "duration";
  description: string;
  values: Array<{ source: "kb" | "guide"; value: string; context: string }>;
}

export interface KbAuditReport {
  generatedAt: string;
  facts: KbAuditFact[];
  conflicts: KbConflict[];
}

const FEE_RE = /₹\s?[\d,]+(?:\s*\+\s*18%\s*GST|\s*incl\.\s*GST)?/gi;
const DURATION_RE = /\b\d+(?:\s*to\s*\d+)?[-\s]*(?:week|weeks|month|months|day|days|hour|hours)\b/gi;
const DATE_RE =
  /\b(?:\d{1,2}\s+(?:Jan|January|Feb|February|Mar|March|Apr|April|May|Jun|June|Jul|July|Aug|August|Sep|September|Oct|October|Nov|November|Dec|December)(?:\s+\d{4})?|(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\s+\d{1,2}(?:\s*[–-]\s*(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\s+\d{1,2},?\s*\d{4})?)\b/gi;

function inferTopic(line: string, currentHeading: string): string {
  const lower = `${currentHeading} ${line}`.toLowerCase();
  if (/talent\s+hunt|deliverable|architecture\s+form|7\s*jan|8\s*jan|29\s*dec|3\s*jan/.test(lower)) {
    return "FDE Talent Hunt";
  }
  if (/mentorship|1,25,000|5\s*leaders/.test(lower)) {
    return "Personalised AI Mentorship";
  }
  if (/accelerator|20,060|25,000|orchard|18\s*jan|26\s*feb|27\s*feb|week\s*\d|5-week|6-week/.test(lower)) {
    return "AI FDE Accelerator";
  }
  if (/workshop|28\s*nov/.test(lower)) {
    return "Workshops & Events";
  }
  return currentHeading || "General";
}

function extractFactsFromText(
  raw: string,
  source: "kb" | "guide",
): KbAuditFact[] {
  const facts: KbAuditFact[] = [];
  const lines = raw.split(/\r?\n/);
  let currentHeading = "General";
  const seen = new Set<string>();

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) continue;

    if (/^(?:\d+(?:\.\d+)?\s{2,}|#\s+|Scope\s+\d+:)/i.test(trimmed)) {
      currentHeading = trimmed.slice(0, 60);
    }

    const topic = inferTopic(trimmed, currentHeading);
    const matches: Array<{ kind: KbAuditFact["kind"]; list: string[] }> = [
      { kind: "fee", list: trimmed.match(FEE_RE) ?? [] },
      { kind: "duration", list: trimmed.match(DURATION_RE) ?? [] },
      { kind: "date", list: trimmed.match(DATE_RE) ?? [] },
    ];

    for (const group of matches) {
      for (const val of group.list) {
        const cleanVal = val.replace(/\s+/g, " ").trim();
        const key = `${source}|${topic}|${group.kind}|${cleanVal.toLowerCase()}`;
        if (seen.has(key)) continue;
        seen.add(key);
        facts.push({
          source,
          topic,
          kind: group.kind,
          value: cleanVal,
          context: trimmed.slice(0, 140),
        });
      }
    }
  }

  return facts;
}

export function auditKbTexts(kbText: string, guideText?: string): KbAuditReport {
  const facts: KbAuditFact[] = [...extractFactsFromText(kbText, "kb")];
  if (guideText) {
    facts.push(...extractFactsFromText(guideText, "guide"));
  }

  const conflicts: KbConflict[] = [];

  // 1. Flag duration inconsistencies within Accelerator (e.g. "6 weeks" in Sec 3.1 vs "5-week structure" in Sec 5.6 alumni quote)
  const accelDurations = facts.filter(
    (f) =>
      f.topic === "AI FDE Accelerator" &&
      f.kind === "duration" &&
      /week/i.test(f.value),
  );
  const weekNums = new Set(
    accelDurations
      .map((f) => f.value.match(/(\d+)/)?.[1])
      .filter((n): n is string => Boolean(n)),
  );
  if (weekNums.size > 1) {
    conflicts.push({
      topic: "AI FDE Accelerator",
      kind: "duration",
      description: `Multiple week durations appear in KB for Accelerator (${Array.from(weekNums)
        .map((n) => `${n} weeks`)
        .join(" vs ")}).`,
      values: accelDurations.map((f) => ({
        source: f.source,
        value: f.value,
        context: f.context,
      })),
    });
  }

  // 2. Compare Talent Hunt dates between KB and Guide if both present
  if (guideText) {
    const kbHuntDates = new Set(
      facts
        .filter((f) => f.source === "kb" && f.topic === "FDE Talent Hunt" && f.kind === "date")
        .map((f) => f.value.toLowerCase()),
    );
    const guideOnlyDates = facts.filter(
      (f) =>
        f.source === "guide" &&
        f.topic === "FDE Talent Hunt" &&
        f.kind === "date" &&
        !kbHuntDates.has(f.value.toLowerCase()),
    );
    if (guideOnlyDates.length > 0) {
      conflicts.push({
        topic: "FDE Talent Hunt",
        kind: "date",
        description:
          "Participant Guide mentions additional Talent Hunt dates not present verbatim in kb/alumnx-overview.md.",
        values: [
          ...facts
            .filter((f) => f.source === "kb" && f.topic === "FDE Talent Hunt" && f.kind === "date")
            .slice(0, 4)
            .map((f) => ({ source: f.source, value: f.value, context: f.context })),
          ...guideOnlyDates
            .slice(0, 4)
            .map((f) => ({ source: f.source, value: f.value, context: f.context })),
        ],
      });
    }
  }

  // 3. Check if any single plan/sub-topic lists conflicting GST-inclusive fees
  const standardFees = facts.filter(
    (f) => f.kind === "fee" && /standard/i.test(f.context) && /incl/i.test(f.value),
  );
  if (new Set(standardFees.map((f) => f.value.replace(/\s+/g, ""))).size > 1) {
    conflicts.push({
      topic: "AI FDE Accelerator (Standard)",
      kind: "fee",
      description: "Conflicting GST-inclusive fee values found for Standard plan.",
      values: standardFees.map((f) => ({
        source: f.source,
        value: f.value,
        context: f.context,
      })),
    });
  }

  return {
    generatedAt: new Date().toISOString(),
    facts,
    conflicts,
  };
}

export function runDefaultKbAudit(): KbAuditReport {
  const kbPath = path.join(process.cwd(), "kb", "alumnx-overview.md");
  const guidePath = path.join(process.cwd(), "kb", "overview.md");
  const kbText = fs.existsSync(kbPath) ? fs.readFileSync(kbPath, "utf8") : "";
  const guideText = fs.existsSync(guidePath)
    ? fs.readFileSync(guidePath, "utf8")
    : undefined;
  return auditKbTexts(kbText, guideText);
}
