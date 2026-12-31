"use client";

import type { ClientScoredJob } from "./types";

function isSafePortalHref(url: string): boolean {
  try {
    const u = new URL(url);
    return u.protocol === "https:" || u.protocol === "http:";
  } catch {
    return false;
  }
}

export function JobCards({ jobs }: { jobs: ClientScoredJob[] }) {
  if (!jobs || jobs.length === 0) return null;

  return (
    <div className="mt-2.5 space-y-2.5">
      {jobs.map((job) => (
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
              {job.score}% fit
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
                <span
                  key={`g-${skill}`}
                  className="rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-medium text-amber-800 dark:text-amber-300"
                >
                  + {skill}
                </span>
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
    </div>
  );
}
