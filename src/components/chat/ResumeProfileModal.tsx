"use client";

import { useState } from "react";
import { Button, Modal } from "@heroui/react";
import type { ClientResumeProfile } from "./types";

interface ResumeProfileModalProps {
  isOpen: boolean;
  profile: ClientResumeProfile | null;
  redactedCount: number;
  isMatchingJobs: boolean;
  onClose: () => void;
  onSaveAndMatch: (
    updated: ClientResumeProfile,
    keyword: string,
  ) => Promise<void>;
}

export function ResumeProfileModal({
  isOpen,
  profile,
  redactedCount,
  isMatchingJobs,
  onClose,
  onSaveAndMatch,
}: ResumeProfileModalProps) {
  const [skills, setSkills] = useState<string[]>(profile?.skills ?? []);
  const [newSkill, setNewSkill] = useState("");
  const [yearsText, setYearsText] = useState(
    profile?.yearsExperience !== null && profile?.yearsExperience !== undefined
      ? String(profile.yearsExperience)
      : "",
  );
  const [experienceLevel, setExperienceLevel] =
    useState<ClientResumeProfile["experienceLevel"]>(
      profile?.experienceLevel ?? "early",
    );
  const [rolesText, setRolesText] = useState((profile?.roles ?? []).join(", "));
  const [summary, setSummary] = useState(profile?.summary ?? "");
  const [keyword, setKeyword] = useState("");

  const addSkill = () => {
    const clean = newSkill.trim();
    if (!clean) return;
    if (!skills.some((s) => s.toLowerCase() === clean.toLowerCase())) {
      setSkills((prev) => [...prev, clean].slice(0, 40));
    }
    setNewSkill("");
  };

  const handleSubmit = async () => {
    if (!profile) return;
    const parsedYears = yearsText.trim() === "" ? null : Number(yearsText);
    const updated: ClientResumeProfile = {
      ...profile,
      skills,
      yearsExperience:
        parsedYears !== null && Number.isFinite(parsedYears) && parsedYears >= 0
          ? parsedYears
          : null,
      experienceLevel,
      roles: rolesText
        .split(",")
        .map((r) => r.trim())
        .filter(Boolean)
        .slice(0, 10),
      summary: summary.trim(),
    };
    await onSaveAndMatch(updated, keyword.trim());
  };

  return (
    <Modal.Backdrop
      isOpen={isOpen}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      isDismissable
    >
      <Modal.Container placement="center" size="lg" scroll="inside">
        <Modal.Dialog>
          <Modal.Header>
            <Modal.Heading>
              {profile?.isSample
                ? "Sample Resume Profile (Fictional)"
                : "Your Redacted Resume Profile"}
            </Modal.Heading>
          </Modal.Header>
          <Modal.Body className="space-y-4 text-sm">
            <div className="rounded-xl border border-[var(--cairn-border)] bg-[var(--cairn-canvas)] p-3 text-xs">
              <p className="font-medium">
                Privacy check: {redactedCount} personal item
                {redactedCount === 1 ? "" : "s"} redacted before any model or MCP call.
              </p>
              <p className="mt-0.5 text-[var(--cairn-text-muted)]">
                Review or correct your extracted skills, experience, and target roles below before matching jobs.
              </p>
            </div>

            <div>
              <label className="text-xs font-semibold">Skills</label>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {skills.map((skill) => (
                  <span
                    key={skill}
                    className="inline-flex items-center gap-1 rounded-full bg-[var(--cairn-accent)]/15 px-2.5 py-1 text-xs font-medium"
                  >
                    <span>{skill}</span>
                    <button
                      type="button"
                      onClick={() =>
                        setSkills((prev) => prev.filter((s) => s !== skill))
                      }
                      aria-label={`Remove ${skill}`}
                      className="ml-0.5 text-[var(--cairn-text-muted)] hover:text-red-600"
                    >
                      ×
                    </button>
                  </span>
                ))}
              </div>
              <div className="mt-2 flex gap-2">
                <input
                  type="text"
                  value={newSkill}
                  onChange={(e) => setNewSkill(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      addSkill();
                    }
                  }}
                  placeholder="Add a skill (e.g. FastAPI, LangGraph)"
                  className="flex-1 rounded-lg border border-[var(--cairn-border)] bg-[var(--cairn-canvas)] px-3 py-1.5 text-xs outline-none focus:border-[var(--cairn-accent)]"
                />
                <Button size="sm" variant="secondary" onPress={addSkill}>
                  Add
                </Button>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="profile-years"
                  className="text-xs font-semibold"
                >
                  Years of experience
                </label>
                <input
                  id="profile-years"
                  type="number"
                  min={0}
                  max={50}
                  step={0.5}
                  value={yearsText}
                  onChange={(e) => setYearsText(e.target.value)}
                  placeholder="e.g. 2.5"
                  className="mt-1 w-full rounded-lg border border-[var(--cairn-border)] bg-[var(--cairn-canvas)] px-3 py-1.5 text-xs outline-none focus:border-[var(--cairn-accent)]"
                />
              </div>

              <div>
                <label
                  htmlFor="profile-level"
                  className="text-xs font-semibold"
                >
                  Experience level
                </label>
                <select
                  id="profile-level"
                  value={experienceLevel}
                  onChange={(e) =>
                    setExperienceLevel(
                      e.target.value as ClientResumeProfile["experienceLevel"],
                    )
                  }
                  className="mt-1 w-full rounded-lg border border-[var(--cairn-border)] bg-[var(--cairn-canvas)] px-3 py-1.5 text-xs outline-none focus:border-[var(--cairn-accent)]"
                >
                  <option value="fresher">Fresher / Student</option>
                  <option value="early">Early Career (1–3 yrs)</option>
                  <option value="mid">Mid Level (4–7 yrs)</option>
                  <option value="senior">Senior (8+ yrs)</option>
                </select>
              </div>
            </div>

            <div>
              <label htmlFor="profile-roles" className="text-xs font-semibold">
                Target roles (comma-separated)
              </label>
              <input
                id="profile-roles"
                type="text"
                value={rolesText}
                onChange={(e) => setRolesText(e.target.value)}
                className="mt-1 w-full rounded-lg border border-[var(--cairn-border)] bg-[var(--cairn-canvas)] px-3 py-1.5 text-xs outline-none focus:border-[var(--cairn-accent)]"
              />
            </div>

            <div>
              <label htmlFor="profile-summary" className="text-xs font-semibold">
                Redacted summary
              </label>
              <textarea
                id="profile-summary"
                rows={2}
                value={summary}
                onChange={(e) => setSummary(e.target.value)}
                className="mt-1 w-full rounded-lg border border-[var(--cairn-border)] bg-[var(--cairn-canvas)] px-3 py-1.5 text-xs outline-none focus:border-[var(--cairn-accent)]"
              />
            </div>

            <div>
              <label htmlFor="job-keyword" className="text-xs font-semibold">
                Optional keyword filter for Alumnx Jobs
              </label>
              <input
                id="job-keyword"
                type="text"
                value={keyword}
                onChange={(e) => setKeyword(e.target.value)}
                placeholder="e.g. AI Engineer, React, FDE"
                className="mt-1 w-full rounded-lg border border-[var(--cairn-border)] bg-[var(--cairn-canvas)] px-3 py-1.5 text-xs outline-none focus:border-[var(--cairn-accent)]"
              />
            </div>
          </Modal.Body>
          <Modal.Footer>
            <Button
              variant="secondary"
              onPress={onClose}
              isDisabled={isMatchingJobs}
            >
              Close
            </Button>
            <Button
              variant="primary"
              onPress={() => void handleSubmit()}
              isDisabled={isMatchingJobs}
            >
              {isMatchingJobs
                ? "Matching on Alumnx Jobs..."
                : "Save & Find Matching Jobs"}
            </Button>
          </Modal.Footer>
        </Modal.Dialog>
      </Modal.Container>
    </Modal.Backdrop>
  );
}
