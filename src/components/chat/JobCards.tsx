"use client";

import { useMemo, useState } from "react";
import { rankJobsForProfile } from "@/server/jobs/scoring";
import type { ClientResumeProfile, ClientScoredJob } from "./types";

interface SkillProgrammeMatch {
  skill: string;
  programmeName: string;
  section: string;
  title: string;
  quote: string;
}

function isSafePortalHref(url: string): boolean {
  try {
    const u = new URL(url);
    return u.protocol === "https:" || u.protocol === "http:";
  } catch {
    return false;
  }
}

export function JobCards({
  jobs,
  profile,
  onTrackEvent,
}: {
  jobs: ClientScoredJob[];
  profile?: ClientResumeProfile | null;
  onTrackEvent?: (
    eventType: "gap_viewed" | "programme_viewed",
    metadata?: Record<string, unknown>,
  ) => void;
}) {
  const [whatIfSkills, setWhatIfSkills] = useState<string[]>([]);
  const [expandedJobId, setExpandedJobId] = useState<string | null>(null);
  const [selectedGapSkill, setSelectedGapSkill] = useState<string | null>(null);
  const [programmeMatches, setProgrammeMatches] = useState<
    Record<string, SkillProgrammeMatch | null>
  >({});
  const [loadingGap, setLoadingGap] = useState(false);

  const missingSkillPool = useMemo(() => {
    const set = new Set<string>();
    for (const j of jobs) {
      for (const m of j.missingSkills) {
        set.add(m);
      }
    }
    return Array.from(set).slice(0, 6);
  }, [jobs]);

  const displayedJobs = useMemo(() => {
    if (whatIfSkills.length === 0) return jobs;
    const baseProfile: ClientResumeProfile = profile ?? {
      skills: [],
      yearsExperience: null,
      experienceLevel: "early",
      roles: ["AI Engineer"],
      education: [],
      domains: [],
      summary: "",
    };
    const simulatedProfile: ClientResumeProfile = {
      ...baseProfile,
      skills: Array.from(new Set([...baseProfile.skills, ...whatIfSkills])),
    };
    return rankJobsForProfile(jobs, simulatedProfile);
  }, [jobs, profile, whatIfSkills]);

  if (!jobs || jobs.length === 0) return null;

  const toggleWhatIf = (skill: string) => {
    setWhatIfSkills((prev) =>
      prev.includes(skill) ? prev.filter((s) => s !== skill) : [...prev, skill],
    );
    onTrackEvent?.("gap_viewed", { skill, source: "what_if_chip" });
  };

  const inspectSkillGap = async (skill: string) => {
    setSelectedGapSkill(skill);
    onTrackEvent?.("gap_viewed", { skill, source: "missing_skill_chip" });

    if (skill in programmeMatches) {
      if (programmeMatches[skill]) {
        onTrackEvent?.("programme_viewed", {
          skill,
          section: programmeMatches[skill]!.section,
        });
      }
      return;
    }

    setLoadingGap(true);
    try {
      const res = await fetch("/api/jobs/skill-gap", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ skills: [skill] }),
      });
      const data = (await res.json()) as {
        matches?: Record<string, SkillProgrammeMatch>;
      };
      const match = data.matches?.[skill] ?? null;
      setProgrammeMatches((prev) => ({ ...prev, [skill]: match }));
      if (match) {
        onTrackEvent?.("programme_viewed", {
          skill,
          section: match.section,
          programmeName: match.programmeName,
        });
      }
    } catch {
      setProgrammeMatches((prev) => ({ ...prev, [skill]: null }));
    } finally {
      setLoadingGap(false);
    }
  };

  return (
    <div className="mt-2.5 space-y-2.5">
      {/* Screenshot-style grouped WhatsApp Job List Card */}
      <div className="overflow-hidden rounded-xl border border-[var(--cairn-border)] bg-[var(--cairn-surface)] divide-y divide-[var(--cairn-border)]">
        {displayedJobs.map((job) => {
          const isExpanded = expandedJobId === job.id;
          return (
            <article key={`${job.id}-${job.url}`} className="p-2.5 text-xs">
              <div className="flex items-center justify-between gap-2.5">
                <div className="flex min-w-0 items-center gap-2.5">
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[var(--cairn-canvas)] text-[var(--cairn-text-muted)]">
                    <svg className="h-4 w-4" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6">
                      <rect x="2.5" y="6" width="15" height="10.5" rx="2" />
                      <path d="M7 6V4.5A1.5 1.5 0 018.5 3h3A1.5 1.5 0 0113 4.5V6" />
                      <path d="M2.5 10.5h15" />
                    </svg>
                  </div>
                  <div className="min-w-0">
                    <h4 className="truncate text-[13px] font-semibold text-blue-700 dark:text-sky-400">
                      {job.title}
                    </h4>
                    <p className="truncate text-[11px] text-[var(--cairn-text-muted)]">
                      {job.company} · {job.location} ·{" "}
                      <span className="font-semibold text-[var(--cairn-header)] dark:text-[var(--cairn-accent)]">
                        {job.score}% fit{whatIfSkills.length > 0 ? " (sim)" : ""}
                      </span>
                    </p>
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-2">
                  {isSafePortalHref(job.url) && (
                    <a
                      href={job.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-0.5 text-[11.5px] font-semibold text-blue-700 hover:underline dark:text-sky-400"
                    >
                      <span>View Job</span>
                      <span aria-hidden="true">↗</span>
                    </a>
                  )}
                </div>
              </div>

              <div className="mt-1.5 flex items-center justify-between gap-2 pl-10">
                <p className="truncate text-[11px] text-[var(--cairn-text-muted)]">
                  {job.explanation}
                </p>
                <button
                  type="button"
                  onClick={() => setExpandedJobId(isExpanded ? null : job.id)}
                  className="shrink-0 text-[10.5px] font-medium text-[var(--cairn-accent)] hover:underline"
                >
                  {isExpanded ? "Hide skills" : "Skills"}
                </button>
              </div>

              {isExpanded && (
                <div className="mt-2 flex flex-wrap gap-1 pl-10">
                  {job.matchedSkills.slice(0, 6).map((skill) => (
                    <span
                      key={`m-${skill}`}
                      className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-medium text-emerald-800 dark:text-emerald-300"
                    >
                      ✓ {skill}
                    </span>
                  ))}
                  {job.missingSkills.slice(0, 5).map((skill) => (
                    <button
                      key={`g-${skill}`}
                      type="button"
                      onClick={() => void inspectSkillGap(skill)}
                      title="Check if an Alumnx programme covers this skill"
                      className="rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-medium text-amber-800 underline decoration-dotted hover:bg-amber-500/25 dark:text-amber-300"
                    >
                      + {skill} (Alumnx?)
                    </button>
                  ))}
                </div>
              )}
            </article>
          );
        })}
      </div>

      {missingSkillPool.length > 0 && (
        <div className="rounded-xl border border-[var(--cairn-border)] bg-[var(--cairn-canvas)] p-2.5 text-[11px]">
          <div className="flex flex-wrap items-center justify-between gap-1">
            <span className="font-semibold">
              What if I learn… (instant browser simulation)
            </span>
            {whatIfSkills.length > 0 && (
              <button
                type="button"
                onClick={() => setWhatIfSkills([])}
                className="text-[var(--cairn-accent)] underline"
              >
                Reset
              </button>
            )}
          </div>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {missingSkillPool.map((skill) => {
              const active = whatIfSkills.includes(skill);
              return (
                <button
                  key={`sim-${skill}`}
                  type="button"
                  onClick={() => toggleWhatIf(skill)}
                  className={`rounded-full px-2.5 py-0.5 font-medium transition-colors ${
                    active
                      ? "bg-[var(--cairn-accent)] text-white"
                      : "border border-[var(--cairn-border)] bg-[var(--cairn-surface)] hover:border-[var(--cairn-accent)]"
                  }`}
                >
                  {active ? `✓ ${skill}` : `+ ${skill}`}
                </button>
              );
            })}
          </div>
          {whatIfSkills.length > 0 && (
            <p className="mt-1.5 text-[10px] font-medium text-amber-800 dark:text-amber-300">
              Simulation mode: pretending you learned {whatIfSkills.join(", ")}. Your saved resume profile is unchanged.
            </p>
          )}
        </div>
      )}

      {selectedGapSkill && (
        <div className="rounded-xl border border-[var(--cairn-border)] bg-[var(--cairn-surface)] p-3 text-[11px]">
          <div className="flex items-center justify-between">
            <span className="font-semibold">
              Alumnx programme check for &ldquo;{selectedGapSkill}&rdquo;
            </span>
            <button
              type="button"
              onClick={() => setSelectedGapSkill(null)}
              className="text-[var(--cairn-text-muted)] underline"
            >
              Close
            </button>
          </div>
          {loadingGap ? (
            <p className="mt-1 text-[var(--cairn-text-muted)]">
              Checking Alumnx KB programme sections...
            </p>
          ) : programmeMatches[selectedGapSkill] ? (
            <div className="mt-1.5 space-y-1">
              <p className="font-medium text-[var(--cairn-header)] dark:text-[var(--cairn-accent)]">
                Covered in {programmeMatches[selectedGapSkill]!.programmeName} (Section{" "}
                {programmeMatches[selectedGapSkill]!.section})
              </p>
              <p className="rounded bg-[var(--cairn-canvas)] p-2 text-[var(--cairn-text-muted)]">
                &ldquo;{programmeMatches[selectedGapSkill]!.quote}&rdquo;
              </p>
            </div>
          ) : (
            <p className="mt-1 text-[var(--cairn-text-muted)]">
              No Alumnx programme section in the KB mentions &ldquo;{selectedGapSkill}&rdquo;.
            </p>
          )}
        </div>
      )}
    </div>
  );
}
