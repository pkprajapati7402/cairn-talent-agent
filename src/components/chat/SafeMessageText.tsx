"use client";

import React from "react";

const ALLOWED_HOSTNAMES = new Set([
  "alumnx.com",
  "www.alumnx.com",
  "linkedin.com",
  "www.linkedin.com",
  "chat.whatsapp.com",
]);

function isSafeLink(raw: string): boolean {
  try {
    const u = new URL(raw);
    if (u.protocol !== "https:" && u.protocol !== "http:") {
      return false;
    }
    return ALLOWED_HOSTNAMES.has(u.hostname.toLowerCase());
  } catch {
    return false;
  }
}

const TOKEN_RE = /(\*\*[^*]+\*\*|https?:\/\/[^\s)>,\]]+|`[^`]+`)/g;

function renderInlineTokens(line: string, keyPrefix: string): React.ReactNode[] {
  const parts = line.split(TOKEN_RE);
  return parts.map((part, idx) => {
    const key = `${keyPrefix}-${idx}`;
    if (part.startsWith("**") && part.endsWith("**") && part.length > 4) {
      return (
        <strong key={key} className="font-semibold">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith("`") && part.endsWith("`") && part.length > 2) {
      return (
        <code
          key={key}
          className="rounded bg-black/5 px-1 py-0.5 text-[0.85em] dark:bg-white/10"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    if (part.startsWith("http://") || part.startsWith("https://")) {
      const cleaned = part.replace(/[.,;:!?]+$/, "");
      const trailing = part.slice(cleaned.length);
      if (isSafeLink(cleaned)) {
        return (
          <React.Fragment key={key}>
            <a
              href={cleaned}
              target="_blank"
              rel="noopener noreferrer"
              className="underline decoration-[var(--cairn-accent)] underline-offset-2 hover:opacity-80"
            >
              {cleaned}
            </a>
            {trailing}
          </React.Fragment>
        );
      }
      return <span key={key}>{part}</span>;
    }
    return <React.Fragment key={key}>{part}</React.Fragment>;
  });
}

export function SafeMessageText({ text }: { text: string }) {
  const lines = text.split(/\r?\n/);

  return (
    <div className="space-y-1 text-[14.5px] leading-[1.45] break-words">
      {lines.map((line, i) => {
        const trimmed = line.trim();
        if (!trimmed) {
          return <div key={i} className="h-1.5" aria-hidden="true" />;
        }
        if (/^[-*•]\s+/.test(trimmed)) {
          const itemText = trimmed.replace(/^[-*•]\s+/, "");
          return (
            <div key={i} className="flex gap-2 pl-1">
              <span aria-hidden="true" className="text-[var(--cairn-accent)]">
                •
              </span>
              <span>{renderInlineTokens(itemText, `l-${i}`)}</span>
            </div>
          );
        }
        return <p key={i}>{renderInlineTokens(line, `l-${i}`)}</p>;
      })}
    </div>
  );
}
