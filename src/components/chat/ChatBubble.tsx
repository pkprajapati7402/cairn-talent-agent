"use client";

import { JobCards } from "./JobCards";
import { SafeMessageText } from "./SafeMessageText";
import type { ClientMessage, ClientMessageStatus } from "./types";

function formatTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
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
      <svg className="h-3.5 w-4 text-[var(--cairn-tick-read)]" viewBox="0 0 20 16" fill="none" stroke="currentColor" strokeWidth="1.8">
        <path d="M2 8.5L5.2 11.5L11.5 4.5" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M7.5 8.5L10.7 11.5L17.5 4.5" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </span>
  );
}

interface ChatBubbleProps {
  message: ClientMessage;
  isFirstInGroup: boolean;
  onInspectInfo?: (message: ClientMessage) => void;
}

export function ChatBubble({
  message,
  isFirstInGroup,
  onInspectInfo,
}: ChatBubbleProps) {
  const isUser = message.role === "user";

  return (
    <div
      className={`flex w-full ${isUser ? "justify-end" : "justify-start"} ${
        isFirstInGroup ? "mt-2.5" : "mt-0.5"
      }`}
    >
      <div
        className={`cairn-bubble-enter relative max-w-[85%] sm:max-w-[72%] rounded-xl px-3 py-2 shadow-xs ${
          isUser
            ? `bg-[var(--cairn-outgoing)] ${isFirstInGroup ? "rounded-tr-none cairn-tail-right" : ""}`
            : `bg-[var(--cairn-incoming)] ${isFirstInGroup ? "rounded-tl-none cairn-tail-left" : ""}`
        }`}
      >
        {!isUser && message.sources && message.sources.length > 0 && (
          <div className="mb-1.5 flex flex-wrap gap-1">
            {message.sources.slice(0, 3).map((src) => (
              <span
                key={src.chunkId}
                className="rounded-full bg-[var(--cairn-accent)]/15 px-2 py-0.5 text-[10px] font-medium text-[var(--cairn-header)] dark:text-[var(--cairn-accent)]"
              >
                Sec {src.section}
              </span>
            ))}
          </div>
        )}

        <SafeMessageText text={message.content} />

        {!isUser && message.jobs && message.jobs.length > 0 && (
          <JobCards jobs={message.jobs} />
        )}

        <div className="mt-1 flex items-center justify-end gap-1.5">
          {!isUser && onInspectInfo && (
            <button
              type="button"
              onClick={() => onInspectInfo(message)}
              className="mr-auto inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] text-[var(--cairn-text-muted)] hover:bg-black/5 focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--cairn-accent)] dark:hover:bg-white/10"
              aria-label="Message info"
            >
              <svg className="h-3 w-3" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6">
                <circle cx="8" cy="8" r="6.5" />
                <path d="M8 7v4M8 4.8v.4" strokeLinecap="round" />
              </svg>
              <span>Info</span>
            </button>
          )}
          <span className="text-[11px] leading-none text-[var(--cairn-text-muted)]">
            {formatTime(message.createdAt)}
          </span>
          {isUser && <StatusTicks status={message.status} />}
        </div>
      </div>
    </div>
  );
}
