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
      {missingSkillPool.length > 0 && (
        <div className="rounded-xl border border-[var(--cairn-border)] bg-[var(--cairn-surface)] p-2.5 text-[11px]">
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
                Reset simulation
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
                      : "border border-[var(--cairn-border)] bg-[var(--cairn-canvas)] hover:border-[var(--cairn-accent)]"
                  }`}
                >
                  {active ? `✓ Simulated: ${skill}` : `+ Learn ${skill}`}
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

      {displayedJobs.map((job) => (
        <article
          key={`${job.id}-${job.url}`}
          className="rounded-xl border border-[var(--cairn-border)] bg-[var(--cairn-canvas)] p-3 text-xs"
        >
          <div className="flex items-start justify-between gap-2">
            <div>
              <h4 className="text-[13px] font-semibold leading-snug">
                {job.title}
              </h4>
              <p className="text-[11px] text-[var(--cairn-text-muted)]">
                {job.company} · {job.location}
              </p>
            </div>
            <span className="shrink-0 rounded-full bg-[var(--cairn-accent)] px-2 py-0.5 text-[11px] font-semibold text-white">
              {job.score}% fit{whatIfSkills.length > 0 ? " (sim)" : ""}
            </span>
          </div>

          <p className="mt-1.5 text-[11px] text-[var(--cairn-text-muted)]">
            {job.explanation}
          </p>

          {(job.matchedSkills.length > 0 || job.missingSkills.length > 0) && (
            <div className="mt-2 flex flex-wrap gap-1">
              {job.matchedSkills.slice(0, 5).map((skill) => (
                <span
                  key={`m-${skill}`}
                  className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-medium text-emerald-800 dark:text-emerald-300"
                >
                  ✓ {skill}
                </span>
              ))}
              {job.missingSkills.slice(0, 4).map((skill) => (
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

          {isSafePortalHref(job.url) && (
            <div className="mt-2.5 flex items-center justify-between border-t border-[var(--cairn-border)] pt-2">
              <span className="text-[10px] uppercase tracking-wide text-[var(--cairn-text-muted)]">
                {job.experienceFit} fit
              </span>
              <a
                href={job.url}
                target="_blank"
                rel="noopener noreferrer"
                className="font-semibold text-[var(--cairn-header)] underline underline-offset-2 hover:opacity-80 dark:text-[var(--cairn-accent)]"
              >
                Open on Alumnx Jobs →
              </a>
            </div>
          )}
        </article>
      ))}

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
