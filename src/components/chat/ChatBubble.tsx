"use client";

import { useState } from "react";
import { JobCards } from "./JobCards";
import { SafeMessageText } from "./SafeMessageText";
import type {
  ClientAttachment,
  ClientMessage,
  ClientMessageStatus,
  ClientResumeProfile,
} from "./types";

function formatTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
}

function formatFileSize(bytes: number): string {
  if (bytes >= 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

function AttachmentCard({ attachment }: { attachment: ClientAttachment }) {
  const isPdf = attachment.format === "pdf";
  return (
    <div className="mb-1 flex items-center gap-2.5 rounded-lg bg-black/5 px-2.5 py-2 dark:bg-white/10">
      <div
        className={`flex h-9 w-8 shrink-0 items-center justify-center rounded-md text-[10px] font-bold text-white shadow-xs ${
          isPdf ? "bg-red-600" : "bg-blue-600"
        }`}
      >
        {attachment.format.toUpperCase()}
      </div>
      <div className="min-w-0">
        <p className="truncate text-[13px] font-semibold leading-snug">
          {attachment.name}
        </p>
        <p className="text-[11px] text-[var(--cairn-text-muted)]">
          {formatFileSize(attachment.sizeBytes)}
          {attachment.isSample ? " · Fictional sample" : ""}
        </p>
      </div>
    </div>
  );
}

function StatusTicks({ status }: { status: ClientMessageStatus }) {
  if (status === "sending") {
    return (
      <span title="Sending" aria-label="Sending" className="inline-flex items-center">
        <svg className="h-3.5 w-3.5 text-[var(--cairn-text-muted)]" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5">
          <circle cx="8" cy="8" r="6" />
          <path d="M8 4.5V8l2.2 1.5" strokeLinecap="round" />
        </svg>
      </span>
    );
  }
  if (status === "sent") {
    return (
      <span title="Sent" aria-label="Sent" className="inline-flex items-center">
        <svg className="h-3.5 w-3.5 text-[var(--cairn-text-muted)]" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8">
          <path d="M3 8.5L6.2 11.5L13 4.5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </span>
    );
  }
  if (status === "processing") {
    return (
      <span title="Processing" aria-label="Processing" className="inline-flex items-center">
        <svg className="h-3.5 w-4 text-[var(--cairn-text-muted)]" viewBox="0 0 20 16" fill="none" stroke="currentColor" strokeWidth="1.8">
          <path d="M2 8.5L5.2 11.5L11.5 4.5" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M7.5 8.5L10.7 11.5L17.5 4.5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </span>
    );
  }
  if (status === "error") {
    return (
      <span title="Failed" aria-label="Failed" className="text-[11px] font-bold text-red-600">
        !
      </span>
    );
  }
  return (
    <span title="Answered" aria-label="Answered" className="inline-flex items-center">
      <svg className="h-3.5 w-4 text-[var(--cairn-tick-read)]" viewBox="0 0 20 16" fill="none" stroke="currentColor" strokeWidth="1.9">
        <path d="M2 8.5L5.2 11.5L11.5 4.5" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M7.5 8.5L10.7 11.5L17.5 4.5" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </span>
  );
}

export interface FeedbackSelection {
  sentiment?: "happy" | "neutral" | "not_happy";
  thumb?: "up" | "down";
  rating?: number;
}

interface ChatBubbleProps {
  message: ClientMessage;
  isFirstInGroup: boolean;
  resumeProfile?: ClientResumeProfile | null;
  onInspectInfo?: (message: ClientMessage) => void;
  onFeedback?: (message: ClientMessage, feedback: FeedbackSelection) => void;
  onTrackEvent?: (
    eventType: "gap_viewed" | "programme_viewed",
    metadata?: Record<string, unknown>,
  ) => void;
  onOpenAttachments?: () => void;
  onTrySampleResume?: () => void;
}

export function ChatBubble({
  message,
  isFirstInGroup,
  resumeProfile,
  onInspectInfo,
  onFeedback,
  onTrackEvent,
  onOpenAttachments,
  onTrySampleResume,
}: ChatBubbleProps) {
  const isUser = message.role === "user";
  const [showRatings, setShowRatings] = useState(false);

  return (
    <div
      className={`flex w-full ${isUser ? "justify-end" : "justify-start"} ${
        isFirstInGroup ? "mt-2.5" : "mt-1"
      }`}
    >
      <div
        className={`cairn-bubble-enter relative max-w-[85%] sm:max-w-[74%] rounded-lg px-3 py-2 shadow-[0_1px_1.5px_rgba(11,20,26,0.13)] ${
          isUser
            ? `bg-[var(--cairn-outgoing)] ${isFirstInGroup ? "rounded-tr-none cairn-tail-right" : ""}`
            : `bg-[var(--cairn-incoming)] ${isFirstInGroup ? "rounded-tl-none cairn-tail-left" : ""}`
        }`}
      >
        {message.attachment ? (
          <AttachmentCard attachment={message.attachment} />
        ) : (
          <SafeMessageText text={message.content} />
        )}

        {!isUser && message.routeTaken === "resume_prompt" && (
          <div className="mt-2.5 flex flex-col divide-y divide-[#2a3942] overflow-hidden rounded-lg border border-[#2a3942] bg-[#182229]/90">
            {onOpenAttachments && (
              <button
                type="button"
                onClick={onOpenAttachments}
                className="flex w-full items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-[#25d366] transition-colors hover:bg-white/5 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#00a884]"
              >
                <svg className="h-3.5 w-3.5" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.8">
                  <path d="M10 13V4M10 4L6.5 7.5M10 4l3.5 3.5" strokeLinecap="round" strokeLinejoin="round" />
                  <path d="M4 13.5v1.8A1.7 1.7 0 005.7 17h8.6a1.7 1.7 0 001.7-1.7v-1.8" strokeLinecap="round" />
                </svg>
                <span>Upload PDF / DOCX</span>
              </button>
            )}
            {onTrySampleResume && (
              <button
                type="button"
                onClick={onTrySampleResume}
                className="flex w-full items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-[#e9edef] transition-colors hover:bg-white/5 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#00a884]"
              >
                <span>Try sample resume</span>
              </button>
            )}
          </div>
        )}

        {!isUser && message.jobs && message.jobs.length > 0 && (
          <JobCards
            jobs={message.jobs}
            profile={resumeProfile}
            onTrackEvent={onTrackEvent}
          />
        )}

        <div className="mt-1 flex flex-wrap items-center justify-end gap-1.5">
          {!isUser && (
            <div className="mr-auto flex items-center gap-1 opacity-75 transition-opacity hover:opacity-100 focus-within:opacity-100">
              {message.sources && message.sources.length > 0 && (
                <span className="rounded bg-[var(--cairn-accent)]/12 px-1.5 py-0.5 text-[10px] font-medium text-[var(--cairn-header)] dark:text-[var(--cairn-accent)]">
                  Sec {message.sources[0]!.section}
                  {message.sources.length > 1 ? ` +${message.sources.length - 1}` : ""}
                </span>
              )}

              {onInspectInfo && (
                <button
                  type="button"
                  onClick={() => onInspectInfo(message)}
                  className="inline-flex items-center gap-0.5 rounded px-1 py-0.5 text-[11px] text-[var(--cairn-text-muted)] hover:bg-black/5 focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--cairn-accent)] dark:hover:bg-white/10"
                  aria-label="Message info"
                >
                  <svg className="h-3 w-3" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6">
                    <circle cx="8" cy="8" r="6.5" />
                    <path d="M8 7v4M8 4.8v.4" strokeLinecap="round" />
                  </svg>
                  <span>Info</span>
                </button>
              )}

              {onFeedback && (
                <div className="flex items-center">
                  <button
                    type="button"
                    onClick={() => onFeedback(message, { thumb: "up", sentiment: "happy" })}
                    aria-label="Thumbs up"
                    title="Helpful (Happy)"
                    className={`rounded px-1 py-0.5 text-[11px] transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--cairn-accent)] ${
                      message.feedbackThumb === "up"
                        ? "bg-emerald-500/20 text-emerald-700 dark:text-emerald-300"
                        : "text-[var(--cairn-text-muted)] hover:bg-black/5 dark:hover:bg-white/10"
                    }`}
                  >
                    👍
                  </button>
                  <button
                    type="button"
                    onClick={() => onFeedback(message, { thumb: "down", sentiment: "not_happy" })}
                    aria-label="Thumbs down"
                    title="Not helpful (Not happy)"
                    className={`rounded px-1 py-0.5 text-[11px] transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--cairn-accent)] ${
                      message.feedbackThumb === "down"
                        ? "bg-red-500/20 text-red-700 dark:text-red-300"
                        : "text-[var(--cairn-text-muted)] hover:bg-black/5 dark:hover:bg-white/10"
                    }`}
                  >
                    👎
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowRatings((v) => !v)}
                    aria-label="Rate response"
                    className={`rounded px-1 py-0.5 text-[11px] transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--cairn-accent)] ${
                      message.feedbackValue || message.feedbackRating
                        ? "bg-[var(--cairn-accent)]/15 font-medium text-[var(--cairn-header)] dark:text-[var(--cairn-accent)]"
                        : "text-[var(--cairn-text-muted)] hover:bg-black/5 dark:hover:bg-white/10"
                    }`}
                  >
                    {message.feedbackRating ? `${message.feedbackRating}★` : "Rate"}
                  </button>
                </div>
              )}
            </div>
          )}

          <span
            className={`text-[11px] leading-none ${
              isUser ? "text-[#b7d8cf]" : "text-[var(--cairn-text-muted)]"
            }`}
          >
            {formatTime(message.createdAt)}
          </span>
          {isUser && <StatusTicks status={message.status} />}
        </div>

        {!isUser && onFeedback && showRatings && (
          <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--cairn-border)] pt-2 text-[11px]">
            <div className="flex items-center gap-1">
              {(
                [
                  { id: "happy", label: "Happy" },
                  { id: "neutral", label: "Neutral" },
                  { id: "not_happy", label: "Not happy" },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onFeedback(message, { sentiment: opt.id })}
                  className={`rounded-full px-2 py-0.5 font-medium transition-colors ${
                    message.feedbackValue === opt.id
                      ? "bg-[var(--cairn-accent)] text-white"
                      : "border border-[var(--cairn-border)] hover:border-[var(--cairn-accent)]"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
            <div className="flex items-center gap-0.5" aria-label="Star rating">
              {[1, 2, 3, 4, 5].map((star) => (
                <button
                  key={star}
                  type="button"
                  onClick={() => onFeedback(message, { rating: star })}
                  aria-label={`Rate ${star} out of 5`}
                  className={`px-0.5 text-sm ${
                    (message.feedbackRating ?? 0) >= star
                      ? "text-amber-500"
                      : "text-[var(--cairn-text-muted)] opacity-50 hover:opacity-100"
                  }`}
                >
                  ★
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
