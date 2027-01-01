"use client";

import React, { useRef, useState } from "react";
import { Button, Modal } from "@heroui/react";
import type { ClientResumeProfile } from "./types";

const MAX_UPLOAD_BYTES = 4 * 1024 * 1024;
const QUICK_ROLE_CHIPS = [
  "AI Engineer",
  "Forward Deployed Engineer",
  "Machine Learning Engineer",
  "Data Engineer",
];

interface ResumeUploadModalProps {
  isOpen: boolean;
  isUploading: boolean;
  isMatchingJobs: boolean;
  resumeProfile: ClientResumeProfile | null;
  onClose: () => void;
  onUploadFile: (file: File) => Promise<void>;
  onTrySampleResume: () => Promise<void>;
  onOpenEditProfile: () => void;
  onSearchJobs: (keyword: string) => Promise<void>;
}

export function ResumeUploadModal({
  isOpen,
  isUploading,
  isMatchingJobs,
  resumeProfile,
  onClose,
  onUploadFile,
  onTrySampleResume,
  onOpenEditProfile,
  onSearchJobs,
}: ResumeUploadModalProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [selectedFileLabel, setSelectedFileLabel] = useState<string | null>(null);
  const [keyword, setKeyword] = useState("");

  const handleCandidateFile = async (file: File | null | undefined) => {
    if (!file) return;
    setLocalError(null);
    const lower = file.name.toLowerCase();
    if (!lower.endsWith(".pdf") && !lower.endsWith(".docx")) {
      setLocalError("Unsupported file type. Please upload a .pdf or .docx resume.");
      return;
    }
    if (file.size === 0) {
      setLocalError("The selected file is empty.");
      return;
    }
    if (file.size > MAX_UPLOAD_BYTES) {
      setLocalError("File exceeds 4 MB limit. Please upload a smaller PDF or DOCX.");
      return;
    }
    const kb = Math.max(1, Math.round(file.size / 1024));
    setSelectedFileLabel(`${file.name} (${kb} KB)`);
    await onUploadFile(file);
  };

  const handleDragOver = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    if (!isUploading) setIsDragging(true);
  };

  const handleDragLeave = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
    if (isUploading) return;
    const file = e.dataTransfer.files?.[0];
    void handleCandidateFile(file);
  };

  return (
    <Modal.Backdrop
      isOpen={isOpen}
      onOpenChange={(open) => {
        if (!open) {
          setLocalError(null);
          setIsDragging(false);
          onClose();
        }
      }}
      isDismissable
    >
      <Modal.Container placement="center" size="lg" scroll="inside">
        <Modal.Dialog className="border border-[#222e35] bg-[#111b21] text-[#e9edef] shadow-2xl">
          <Modal.Header className="border-b border-[#222e35] pb-3">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-full bg-[#00a884]/15 text-[#25d366]">
                <svg className="h-5 w-5" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.7">
                  <path d="M10 13V4M10 4L6.5 7.5M10 4l3.5 3.5" strokeLinecap="round" strokeLinejoin="round" />
                  <path d="M4 13.5v1.8A1.7 1.7 0 005.7 17h8.6a1.7 1.7 0 001.7-1.7v-1.8" strokeLinecap="round" />
                </svg>
              </div>
              <div>
                <Modal.Heading className="text-base font-semibold text-white">
                  Upload Resume &amp; Match Alumnx Jobs
                </Modal.Heading>
                <p className="text-xs text-[#8696a0]">
                  Drag and drop your PDF or Word resume, or search live roles below.
                </p>
              </div>
            </div>
          </Modal.Header>

          <Modal.Body className="space-y-4 py-4 text-xs">
            {/* Hidden file input */}
            <input
              ref={inputRef}
              type="file"
              accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = "";
                void handleCandidateFile(f);
              }}
              className="hidden"
            />

            {/* Interactive Drag-and-Drop Zone */}
            <div
              role="button"
              tabIndex={0}
              onClick={() => {
                if (!isUploading) inputRef.current?.click();
              }}
              onKeyDown={(e) => {
                if ((e.key === "Enter" || e.key === " ") && !isUploading) {
                  e.preventDefault();
                  inputRef.current?.click();
                }
              }}
              onDragEnter={handleDragOver}
              onDragOver={handleDragOver}
              onDragLeave={handleDragLeave}
              onDrop={handleDrop}
              aria-label="Drop PDF or DOCX resume here or click to browse"
              className={`group relative flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed px-5 py-7 text-center transition-all duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#00a884] ${
                isDragging
                  ? "scale-[1.01] border-[#25d366] bg-[#00a884]/15 shadow-lg shadow-emerald-950/50"
                  : "border-[#2a3942] bg-[#0b141a]/80 hover:border-[#00a884]/70 hover:bg-[#202c33]/40"
              }`}
            >
              <div
                className={`mb-3 flex h-12 w-12 items-center justify-center rounded-2xl transition-transform duration-150 ${
                  isDragging
                    ? "scale-110 bg-[#00a884] text-[#0b141a]"
                    : "bg-[#202c33] text-[#25d366] group-hover:scale-105"
                }`}
              >
                <svg className="h-6 w-6" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
                  <path d="M12 16V4m0 0l-4 4m4-4l4 4" strokeLinecap="round" strokeLinejoin="round" />
                  <path d="M20 16.5v1.8A2.2 2.2 0 0117.8 20.5H6.2A2.2 2.2 0 014 18.3v-1.8" strokeLinecap="round" />
                </svg>
              </div>

              {isUploading ? (
                <div className="space-y-1">
                  <p className="text-sm font-semibold text-[#25d366]">
                    Parsing &amp; Redacting Resume...
                  </p>
                  {selectedFileLabel && (
                    <p className="text-[11px] text-[#8696a0]">{selectedFileLabel}</p>
                  )}
                </div>
              ) : (
                <>
                  <p className="text-sm font-semibold text-white">
                    {isDragging
                      ? "Release to analyze resume"
                      : "Drag & drop your resume here"}
                  </p>
                  <p className="mt-1 text-[11px] text-[#8696a0]">
                    Supports <span className="font-medium text-[#e9edef]">.PDF</span> and{" "}
                    <span className="font-medium text-[#e9edef]">.DOCX</span> up to 4 MB
                  </p>
                  <span className="mt-3 inline-flex items-center rounded-full bg-[#00a884] px-4 py-1.5 text-xs font-semibold text-[#0b141a] transition-colors group-hover:bg-[#25d366]">
                    Browse Files
                  </span>
                </>
              )}
            </div>

            {localError && (
              <div
                role="alert"
                className="rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-300"
              >
                {localError}
              </div>
            )}

            {/* Privacy / Redaction guarantee */}
            <div className="flex items-start gap-2.5 rounded-xl border border-[#222e35] bg-[#202c33]/60 px-3.5 py-2.5 text-[11px] text-[#a8b6be]">
              <svg className="mt-0.5 h-4 w-4 shrink-0 text-[#25d366]" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.8">
                <path d="M10 2.5l6 2.5v4.5c0 4-2.6 7-6 8.5-3.4-1.5-6-4.5-6-8.5V5l6-2.5z" strokeLinejoin="round" />
                <path d="M7.5 10l1.8 1.8L13 8" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
              <span>
                <strong className="text-[#e9edef]">In-Memory PII Redaction:</strong> Files are never written to disk. Name, email, phone, address, and personal URLs are stripped before sending skills to Gemini or Alumnx MCP.
              </span>
            </div>

            {/* Quick actions: Sample resume & existing profile */}
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#222e35] bg-[#0b141a]/60 px-3.5 py-2.5">
              <div>
                <p className="font-semibold text-[#e9edef]">No resume handy right now?</p>
                <p className="text-[11px] text-[#8696a0]">
                  Test with our fictional sample resume and live MCP ranking.
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button
                  size="sm"
                  variant="secondary"
                  isDisabled={isUploading || isMatchingJobs}
                  onPress={() => void onTrySampleResume()}
                  className="rounded-full bg-[#202c33] text-[#e9edef] hover:bg-[#2a3942]"
                >
                  Try sample resume
                </Button>
                {resumeProfile && (
                  <Button
                    size="sm"
                    variant="primary"
                    isDisabled={isUploading || isMatchingJobs}
                    onPress={() => {
                      onClose();
                      onOpenEditProfile();
                    }}
                    className="rounded-full bg-[#00a884] text-[#0b141a] hover:bg-[#25d366]"
                  >
                    Edit Profile ({resumeProfile.skills.length})
                  </Button>
                )}
              </div>
            </div>

            {/* Keyword search directly inside dialog */}
            <div className="space-y-2 border-t border-[#222e35] pt-3">
              <p className="font-semibold text-[#e9edef]">
                Or search Alumnx Jobs directly by role / keyword
              </p>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={keyword}
                  onChange={(e) => setKeyword(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && (keyword.trim() || resumeProfile) && !isMatchingJobs) {
                      e.preventDefault();
                      void onSearchJobs(keyword.trim());
                    }
                  }}
                  placeholder="e.g. AI Engineer, Forward Deployed Engineer, Python"
                  className="flex-1 rounded-xl border border-[#2a3942] bg-[#0b141a] px-3 py-2 text-xs text-[#e9edef] outline-none placeholder:text-[#8696a0] focus:border-[#00a884]"
                />
                <Button
                  size="sm"
                  variant="primary"
                  isDisabled={isMatchingJobs || (!keyword.trim() && !resumeProfile)}
                  onPress={() => void onSearchJobs(keyword.trim())}
                  className="rounded-xl bg-[#00a884] px-4 font-semibold text-[#0b141a] hover:bg-[#25d366]"
                >
                  {isMatchingJobs ? "Searching..." : "Find Jobs"}
                </Button>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {QUICK_ROLE_CHIPS.map((chip) => (
                  <button
                    key={chip}
                    type="button"
                    disabled={isMatchingJobs}
                    onClick={() => void onSearchJobs(chip)}
                    className="rounded-full border border-[#2a3942] bg-[#202c33] px-2.5 py-1 text-[11px] text-[#e9edef] transition-colors hover:border-[#00a884] hover:text-[#25d366] disabled:opacity-50"
                  >
                    {chip}
                  </button>
                ))}
              </div>
            </div>
          </Modal.Body>

          <Modal.Footer className="border-t border-[#222e35] pt-3">
            <Button
              size="sm"
              variant="secondary"
              onPress={onClose}
              className="rounded-full bg-[#202c33] text-[#e9edef] hover:bg-[#2a3942]"
            >
              Close
            </Button>
          </Modal.Footer>
        </Modal.Dialog>
      </Modal.Container>
    </Modal.Backdrop>
  );
}
