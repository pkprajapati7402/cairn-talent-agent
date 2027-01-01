"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { Button, Modal } from "@heroui/react";
import { ChatBubble, type FeedbackSelection } from "./ChatBubble";
import { MessageInfoModal } from "./MessageInfoModal";
import { ResumeProfileModal } from "./ResumeProfileModal";
import type {
  ClientConversation,
  ClientMessage,
  ClientResumeProfile,
} from "./types";

const STARTER_QUESTIONS = [
  "What is the AI FDE Accelerator fee and weekly schedule?",
  "Can you review my resume and suggest relevant job opportunities?",
  "What are the FDE Talent Hunt prizes and deadline?",
];

function getDateChipLabel(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "Today";
  const now = new Date();
  const todayKey = now.toDateString();
  const yest = new Date(now);
  yest.setDate(now.getDate() - 1);
  if (date.toDateString() === todayKey) return "Today";
  if (date.toDateString() === yest.toDateString()) return "Yesterday";
  return date.toLocaleDateString(undefined, {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

function formatShortTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

export function ChatShell() {
  const [conversations, setConversations] = useState<ClientConversation[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ClientMessage[]>([]);
  const [mobilePane, setMobilePane] = useState<"list" | "chat">("chat");

  const [listLoading, setListLoading] = useState(true);
  const [messagesLoading, setMessagesLoading] = useState(false);
  const [isTyping, setIsTyping] = useState(false);
  const [draft, setDraft] = useState("");
  const [sidebarSearch, setSidebarSearch] = useState("");
  const [chatSearchOpen, setChatSearchOpen] = useState(false);
  const [chatSearchQuery, setChatSearchQuery] = useState("");
  const [attachmentSheetOpen, setAttachmentSheetOpen] = useState(false);

  const [errorState, setErrorState] = useState<{
    message: string;
    rateLimited?: boolean;
  } | null>(null);
  const [infoMessage, setInfoMessage] = useState<ClientMessage | null>(null);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [deletingData, setDeletingData] = useState(false);
  const [showScrollToLatest, setShowScrollToLatest] = useState(false);

  const [resumeProfile, setResumeProfile] = useState<ClientResumeProfile | null>(null);
  const [redactedCount, setRedactedCount] = useState(0);
  const [profileModalOpen, setProfileModalOpen] = useState(false);
  const [profileModalKey, setProfileModalKey] = useState(0);
  const [uploadingResume, setUploadingResume] = useState(false);
  const [matchingJobs, setMatchingJobs] = useState(false);
  const [quickJobKeyword, setQuickJobKeyword] = useState("");
  const [headerMenuOpen, setHeaderMenuOpen] = useState(false);
  const [quickPromptsOpen, setQuickPromptsOpen] = useState(false);

  const scrollRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const tempSeqRef = useRef(0);

  const scrollToBottom = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    el.scrollTop = el.scrollHeight;
    setShowScrollToLatest(false);
  }, []);

  const refreshConversations = useCallback(async () => {
    try {
      const res = await fetch("/api/conversations", { cache: "no-store" });
      if (!res.ok) throw new Error("Failed to load conversations");
      const data = (await res.json()) as { conversations: ClientConversation[] };
      setConversations(data.conversations);
      if (data.conversations.length > 0) {
        setActiveId((prev) => prev ?? data.conversations[0]!.id);
      }
    } catch (err) {
      setErrorState({
        message:
          err instanceof Error
            ? `${err.message}. Refresh to retry.`
            : "Could not load conversation history.",
      });
    } finally {
      setListLoading(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/conversations", { cache: "no-store" })
      .then(async (res) => {
        if (!res.ok) throw new Error("Failed to load conversations");
        return (await res.json()) as { conversations: ClientConversation[] };
      })
      .then((data) => {
        if (cancelled) return;
        setConversations(data.conversations);
        if (data.conversations.length > 0) {
          setActiveId((prev) => prev ?? data.conversations[0]!.id);
        }
      })
      .catch((err) => {
        if (cancelled) return;
        setErrorState({
          message:
            err instanceof Error
              ? `${err.message}. Refresh to retry.`
              : "Could not load conversation history.",
        });
      })
      .finally(() => {
        if (!cancelled) setListLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/resume/profile", { cache: "no-store" })
      .then(async (res) => {
        if (!res.ok) return null;
        return (await res.json()) as {
          profile: ClientResumeProfile | null;
          redactedCount: number;
        };
      })
      .then((data) => {
        if (!cancelled && data?.profile) {
          setResumeProfile(data.profile);
          setRedactedCount(data.redactedCount ?? 0);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!activeId) return;
    let cancelled = false;
    fetch(`/api/conversations/${activeId}`, { cache: "no-store" })
      .then(async (res) => {
        if (!res.ok) throw new Error("Failed to load messages");
        return (await res.json()) as { messages: ClientMessage[] };
      })
      .then((data) => {
        if (cancelled) return;
        setMessages(data.messages);
        setTimeout(scrollToBottom, 50);
      })
      .catch((err) => {
        if (cancelled) return;
        setErrorState({
          message:
            err instanceof Error ? err.message : "Could not load messages.",
        });
      })
      .finally(() => {
        if (!cancelled) setMessagesLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [activeId, scrollToBottom]);

  const handleScroll = () => {
    const el = scrollRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    setShowScrollToLatest(distanceFromBottom > 120);
  };

  const finishConversation = useCallback((convId: string | null) => {
    if (!convId) return;
    void fetch(`/api/conversations/${convId}/finish`, { method: "POST" }).catch(
      () => {},
    );
  }, []);

  const handleNewChat = () => {
    if (activeId && messages.length >= 2) {
      finishConversation(activeId);
    }
    setErrorState(null);
    setActiveId(null);
    setMessages([]);
    setMessagesLoading(false);
    setMobilePane("chat");
  };

  const trackFunnelEvent = useCallback(
    (
      eventType: "gap_viewed" | "programme_viewed" | "message_info_opened",
      metadata?: Record<string, unknown>,
    ) => {
      void fetch("/api/events", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ eventType, metadata }),
      }).catch(() => {});
    },
    [],
  );

  const handleFeedback = async (
    msg: ClientMessage,
    feedback: FeedbackSelection,
  ) => {
    const derivedSentiment =
      feedback.sentiment ??
      (feedback.thumb === "up"
        ? "happy"
        : feedback.thumb === "down"
          ? "not_happy"
          : feedback.rating !== undefined
            ? feedback.rating >= 4
              ? "happy"
              : feedback.rating === 3
                ? "neutral"
                : "not_happy"
            : undefined);

    setMessages((prev) =>
      prev.map((m) =>
        m.id === msg.id
          ? {
              ...m,
              feedbackValue: derivedSentiment ?? m.feedbackValue,
              feedbackThumb: feedback.thumb ?? m.feedbackThumb,
              feedbackRating: feedback.rating ?? m.feedbackRating,
            }
          : m,
      ),
    );

    try {
      await fetch("/api/feedback", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          conversationId: msg.conversationId,
          messageId: msg.id,
          ...feedback,
        }),
      });
    } catch {
      // Non-fatal; UI already indicates attempt
    }
  };

  const sendMessageText = async (textToSend: string) => {
    const trimmed = textToSend.trim();
    if (!trimmed || isTyping) return;

    setErrorState(null);
    setAttachmentSheetOpen(false);
    tempSeqRef.current += 1;
    const tempId = `temp-${tempSeqRef.current}`;
    const optimisticUser: ClientMessage = {
      id: tempId,
      conversationId: activeId ?? "pending",
      role: "user",
      content: trimmed,
      status: "sending",
      createdAt: new Date().toISOString(),
    };

    setMessages((prev) => [...prev, optimisticUser]);
    setDraft("");
    setIsTyping(true);
    setMobilePane("chat");
    setTimeout(scrollToBottom, 30);

    try {
      setMessages((prev) =>
        prev.map((m) => (m.id === tempId ? { ...m, status: "processing" } : m)),
      );

      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...(activeId ? { conversationId: activeId } : {}),
          message: trimmed,
        }),
      });

      const payload = (await res.json()) as {
        conversationId?: string;
        userMessage?: ClientMessage;
        assistantMessage?: ClientMessage;
        error?: string;
        retryAfterSec?: number;
      };

      if (res.status === 429) {
        setMessages((prev) =>
          prev.map((m) => (m.id === tempId ? { ...m, status: "error" } : m)),
        );
        setErrorState({
          rateLimited: true,
          message: `${payload.error ?? "Rate limit reached."} Wait ${payload.retryAfterSec ?? 30}s and send again.`,
        });
        return;
      }

      if (!res.ok || !payload.userMessage || !payload.assistantMessage) {
        throw new Error(payload.error ?? "Unable to send message");
      }

      const convId = payload.conversationId!;
      setActiveId(convId);
      setMessages((prev) => [
        ...prev.filter((m) => m.id !== tempId),
        payload.userMessage!,
        payload.assistantMessage!,
      ]);
      void refreshConversations();
      setTimeout(scrollToBottom, 40);
    } catch (err) {
      setMessages((prev) =>
        prev.map((m) => (m.id === tempId ? { ...m, status: "error" } : m)),
      );
      setErrorState({
        message:
          err instanceof Error
            ? `${err.message}. Check your connection and try again.`
            : "Something went wrong sending that message.",
      });
    } finally {
      setIsTyping(false);
    }
  };

  const handleDeleteAllData = async () => {
    setDeletingData(true);
    try {
      const res = await fetch("/api/session/delete", { method: "POST" });
      if (!res.ok) throw new Error("Failed to clear session data");
      setConversations([]);
      setActiveId(null);
      setMessages([]);
      setResumeProfile(null);
      setRedactedCount(0);
      setDeleteDialogOpen(false);
      setErrorState(null);
    } catch (err) {
      setErrorState({
        message:
          err instanceof Error ? err.message : "Could not delete session data.",
      });
    } finally {
      setDeletingData(false);
    }
  };

  const handleResumeFileChange = async (
    e: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    setErrorState(null);
    setUploadingResume(true);
    try {
      const formData = new FormData();
      formData.append("file", file);
      if (activeId) {
        formData.append("conversationId", activeId);
      }
      const res = await fetch("/api/resume/upload", {
        method: "POST",
        body: formData,
      });
      const data = (await res.json()) as {
        conversationId?: string;
        userMessage?: ClientMessage;
        profile?: ClientResumeProfile;
        redactedCount?: number;
        error?: string;
      };
      if (!res.ok || !data.profile) {
        throw new Error(data.error ?? "Resume upload failed.");
      }
      if (data.conversationId) {
        setActiveId(data.conversationId);
      }
      if (data.userMessage) {
        setMessages((prev) => [...prev, data.userMessage!]);
        void refreshConversations();
        setTimeout(scrollToBottom, 40);
      }
      setResumeProfile(data.profile);
      setRedactedCount(data.redactedCount ?? 0);
      setProfileModalKey((k) => k + 1);
      setProfileModalOpen(true);
      setAttachmentSheetOpen(false);
    } catch (err) {
      setErrorState({
        message:
          err instanceof Error ? err.message : "Could not parse uploaded resume.",
      });
    } finally {
      setUploadingResume(false);
    }
  };

  const handleTrySampleResume = async () => {
    setErrorState(null);
    setUploadingResume(true);
    try {
      const res = await fetch("/api/resume/sample", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...(activeId ? { conversationId: activeId } : {}),
        }),
      });
      const data = (await res.json()) as {
        conversationId?: string;
        userMessage?: ClientMessage;
        profile?: ClientResumeProfile;
        redactedCount?: number;
        error?: string;
      };
      if (!res.ok || !data.profile) {
        throw new Error(data.error ?? "Could not load sample resume.");
      }
      if (data.conversationId) {
        setActiveId(data.conversationId);
      }
      if (data.userMessage) {
        setMessages((prev) => [...prev, data.userMessage!]);
        void refreshConversations();
        setTimeout(scrollToBottom, 40);
      }
      setResumeProfile(data.profile);
      setRedactedCount(data.redactedCount ?? 0);
      setProfileModalKey((k) => k + 1);
      setProfileModalOpen(true);
      setAttachmentSheetOpen(false);
    } catch (err) {
      setErrorState({
        message:
          err instanceof Error ? err.message : "Could not load sample resume.",
      });
    } finally {
      setUploadingResume(false);
    }
  };

  const runJobMatch = async (keyword: string) => {
    setErrorState(null);
    setMatchingJobs(true);
    setIsTyping(true);
    try {
      const res = await fetch("/api/jobs/match", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...(keyword ? { keyword } : {}),
          ...(activeId ? { conversationId: activeId } : {}),
          postToChat: true,
        }),
      });
      const data = (await res.json()) as {
        conversationId?: string;
        assistantMessage?: ClientMessage;
        error?: string;
      };
      if (!res.ok) {
        throw new Error(data.error ?? "Could not match jobs.");
      }
      if (data.conversationId) {
        setActiveId(data.conversationId);
      }
      if (data.assistantMessage) {
        setMessages((prev) => [...prev, data.assistantMessage!]);
        void refreshConversations();
        setTimeout(scrollToBottom, 40);
      }
      setProfileModalOpen(false);
      setAttachmentSheetOpen(false);
    } catch (err) {
      setErrorState({
        message:
          err instanceof Error
            ? err.message
            : "Alumnx Jobs matching is unavailable right now.",
      });
    } finally {
      setMatchingJobs(false);
      setIsTyping(false);
    }
  };

  const handleSaveProfileAndMatch = async (
    updated: ClientResumeProfile,
    keyword: string,
  ) => {
    setErrorState(null);
    setMatchingJobs(true);
    try {
      const saveRes = await fetch("/api/resume/profile", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(updated),
      });
      const saveData = (await saveRes.json()) as {
        profile?: ClientResumeProfile;
        error?: string;
      };
      if (!saveRes.ok || !saveData.profile) {
        throw new Error(saveData.error ?? "Could not save profile changes.");
      }
      setResumeProfile(saveData.profile);
      await runJobMatch(keyword);
    } catch (err) {
      setMatchingJobs(false);
      setErrorState({
        message:
          err instanceof Error ? err.message : "Could not save resume profile.",
      });
    }
  };

  const filteredConversations = useMemo(() => {
    const q = sidebarSearch.trim().toLowerCase();
    if (!q) return conversations;
    return conversations.filter(
      (c) =>
        c.title.toLowerCase().includes(q) ||
        (c.lastMessagePreview ?? "").toLowerCase().includes(q),
    );
  }, [conversations, sidebarSearch]);

  const visibleMessages = useMemo(() => {
    const q = chatSearchQuery.trim().toLowerCase();
    if (!q) return messages;
    return messages.filter((m) => m.content.toLowerCase().includes(q));
  }, [messages, chatSearchQuery]);

  const activeConversation = conversations.find((c) => c.id === activeId) ?? null;

  return (
    <div className="flex h-[100dvh] w-full overflow-hidden bg-[var(--cairn-canvas)] text-[var(--cairn-text)]">
      {/* Left Sidebar: Chat list (30%, min 320px on desktop) */}
      <aside
        className={`${
          mobilePane === "list" ? "flex" : "hidden"
        } w-full flex-col border-r border-[var(--cairn-border)] bg-[var(--cairn-surface)] md:flex md:w-[30%] md:min-w-[320px] md:max-w-[420px]`}
      >
        <div className="flex h-14 items-center justify-between bg-[var(--cairn-header)] px-4 text-white">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-full bg-white text-base font-extrabold text-[#5b21b6] shadow-xs">
              A
            </div>
            <div>
              <h1 className="text-sm font-semibold leading-tight">Cairn</h1>
              <p className="text-[11px] opacity-80">Alumnx AI Labs</p>
            </div>
          </div>
          <Button
            size="sm"
            variant="secondary"
            onPress={handleNewChat}
            className="rounded-full bg-white/15 px-3 text-xs font-medium text-white hover:bg-white/25"
          >
            New chat
          </Button>
        </div>

        <div className="border-b border-[var(--cairn-border)] bg-[var(--cairn-surface)] p-2.5">
          <label className="sr-only" htmlFor="sidebar-search">
            Search conversations
          </label>
          <div className="flex items-center gap-2 rounded-full bg-[var(--cairn-canvas)] px-3 py-1.5">
            <svg className="h-3.5 w-3.5 shrink-0 text-[var(--cairn-text-muted)]" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2">
              <circle cx="9" cy="9" r="6" />
              <path d="M14 14l4 4" strokeLinecap="round" />
            </svg>
            <input
              id="sidebar-search"
              type="search"
              value={sidebarSearch}
              onChange={(e) => setSidebarSearch(e.target.value)}
              placeholder="Search or start new chat"
              className="w-full bg-transparent text-xs outline-none placeholder:text-[var(--cairn-text-muted)]"
            />
          </div>
        </div>

        <div className="flex-1 overflow-y-auto">
          {listLoading ? (
            <div className="space-y-2 p-4 text-xs text-[var(--cairn-text-muted)]">
              Loading saved chats...
            </div>
          ) : filteredConversations.length === 0 ? (
            <div className="p-6 text-center text-xs text-[var(--cairn-text-muted)]">
              {sidebarSearch
                ? "No chats match your search."
                : "No conversations yet. Send a question to start."}
            </div>
          ) : (
            <ul className="divide-y divide-[var(--cairn-border)]">
              {filteredConversations.map((conv) => {
                const selected = conv.id === activeId;
                return (
                  <li key={conv.id}>
                    <button
                      type="button"
                      onClick={() => {
                        if (activeId && activeId !== conv.id && messages.length >= 2) {
                          finishConversation(activeId);
                        }
                        setActiveId(conv.id);
                        setMobilePane("chat");
                      }}
                      className={`w-full px-4 py-3 text-left transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--cairn-accent)] ${
                        selected
                          ? "bg-[var(--cairn-accent)]/12"
                          : "hover:bg-black/5 dark:hover:bg-white/5"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate text-sm font-medium">
                          {conv.title}
                        </span>
                        <span className="shrink-0 text-[11px] text-[var(--cairn-text-muted)]">
                          {formatShortTime(conv.updatedAt)}
                        </span>
                      </div>
                      <p className="mt-0.5 truncate text-xs text-[var(--cairn-text-muted)]">
                        {conv.lastMessagePreview ?? "Empty conversation"}
                      </p>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <div className="flex items-center justify-between border-t border-[var(--cairn-border)] px-3 py-2.5 text-xs">
          <Link
            href="/admin"
            className="rounded px-2 py-1 font-medium text-[var(--cairn-header)] hover:bg-black/5 focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--cairn-accent)] dark:text-[var(--cairn-accent)] dark:hover:bg-white/10"
          >
            Admin Dashboard
          </Link>
          <button
            type="button"
            onClick={() => setDeleteDialogOpen(true)}
            className="rounded px-2 py-1 font-medium text-red-600 hover:bg-red-500/10 focus:outline-none focus-visible:ring-2 focus-visible:ring-red-500"
          >
            Delete my data
          </button>
        </div>
      </aside>

      {/* Right Pane: Active conversation (70% on desktop, full on mobile) */}
      <section
        className={`${
          mobilePane === "chat" ? "flex" : "hidden"
        } cairn-chat-bg relative flex-1 flex-col md:flex`}
      >
        <header className="relative z-20 flex h-14 shrink-0 items-center justify-between bg-[var(--cairn-header)] px-2.5 text-white shadow-xs sm:px-4">
          <div className="flex min-w-0 items-center gap-2.5">
            <button
              type="button"
              onClick={() => setMobilePane("list")}
              className="rounded-full p-1.5 hover:bg-white/10 focus:outline-none focus-visible:ring-2 focus-visible:ring-white md:hidden"
              aria-label="Back to chat list"
            >
              <svg className="h-5 w-5" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2.2">
                <path d="M15 10H5M9.5 5.5L5 10l4.5 4.5" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </button>
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white text-base font-extrabold text-[#5b21b6] shadow-xs">
              A
            </div>
            <div className="min-w-0">
              <h2 className="truncate text-[15px] font-semibold leading-tight">
                {activeConversation?.title ?? "Alumnx AI Labs Assistant"}
              </h2>
              <p className="text-[11px] opacity-85" aria-live="polite">
                {isTyping ? "typing..." : "online"}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1">
            {resumeProfile && (
              <button
                type="button"
                onClick={() => {
                  setProfileModalKey((k) => k + 1);
                  setProfileModalOpen(true);
                }}
                className="hidden rounded-full bg-white/15 px-2.5 py-1 text-[11px] font-medium hover:bg-white/25 focus:outline-none focus-visible:ring-2 focus-visible:ring-white sm:inline-flex"
              >
                Resume ({resumeProfile.skills.length})
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setChatSearchOpen((v) => !v);
                setChatSearchQuery("");
              }}
              aria-label="Search in conversation"
              className="rounded-full p-2 hover:bg-white/10 focus:outline-none focus-visible:ring-2 focus-visible:ring-white"
            >
              <svg className="h-4 w-4" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2">
                <circle cx="9" cy="9" r="6" />
                <path d="M14 14l4 4" strokeLinecap="round" />
              </svg>
            </button>

            <div className="relative">
              <button
                type="button"
                onClick={() => setHeaderMenuOpen((v) => !v)}
                aria-label="Chat options"
                className="rounded-full p-2 hover:bg-white/10 focus:outline-none focus-visible:ring-2 focus-visible:ring-white"
              >
                <svg className="h-4 w-4" viewBox="0 0 16 16" fill="currentColor">
                  <circle cx="8" cy="3" r="1.4" />
                  <circle cx="8" cy="8" r="1.4" />
                  <circle cx="8" cy="13" r="1.4" />
                </svg>
              </button>

              {headerMenuOpen && (
                <div className="absolute right-0 top-11 z-30 w-52 rounded-xl border border-[var(--cairn-border)] bg-[var(--cairn-surface)] py-1.5 text-xs text-[var(--cairn-text)] shadow-lg">
                  <button
                    type="button"
                    onClick={() => {
                      setHeaderMenuOpen(false);
                      handleNewChat();
                    }}
                    className="block w-full px-4 py-2 text-left hover:bg-black/5 dark:hover:bg-white/5"
                  >
                    New chat
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setHeaderMenuOpen(false);
                      setAttachmentSheetOpen(true);
                    }}
                    className="block w-full px-4 py-2 text-left hover:bg-black/5 dark:hover:bg-white/5"
                  >
                    Upload resume &amp; match jobs
                  </button>
                  {resumeProfile && (
                    <button
                      type="button"
                      onClick={() => {
                        setHeaderMenuOpen(false);
                        setProfileModalKey((k) => k + 1);
                        setProfileModalOpen(true);
                      }}
                      className="block w-full px-4 py-2 text-left hover:bg-black/5 dark:hover:bg-white/5"
                    >
                      Edit resume profile ({resumeProfile.skills.length})
                    </button>
                  )}
                  {activeId && messages.length >= 2 && (
                    <button
                      type="button"
                      onClick={() => {
                        setHeaderMenuOpen(false);
                        finishConversation(activeId);
                      }}
                      className="block w-full px-4 py-2 text-left hover:bg-black/5 dark:hover:bg-white/5"
                    >
                      End &amp; evaluate chat
                    </button>
                  )}
                  <Link
                    href="/admin"
                    onClick={() => setHeaderMenuOpen(false)}
                    className="block w-full px-4 py-2 text-left hover:bg-black/5 dark:hover:bg-white/5"
                  >
                    Admin Dashboard
                  </Link>
                  <button
                    type="button"
                    onClick={() => {
                      setHeaderMenuOpen(false);
                      setDeleteDialogOpen(true);
                    }}
                    className="block w-full px-4 py-2 text-left text-red-600 hover:bg-red-500/10"
                  >
                    Delete my data
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>

        {chatSearchOpen && (
          <div className="flex items-center gap-2 border-b border-[var(--cairn-border)] bg-[var(--cairn-surface)] px-4 py-2">
            <input
              type="search"
              value={chatSearchQuery}
              onChange={(e) => setChatSearchQuery(e.target.value)}
              placeholder="Search messages in this chat..."
              className="flex-1 rounded-lg border border-[var(--cairn-border)] bg-[var(--cairn-canvas)] px-3 py-1 text-sm outline-none focus:border-[var(--cairn-accent)]"
            />
            <Button
              size="sm"
              variant="secondary"
              onPress={() => {
                setChatSearchOpen(false);
                setChatSearchQuery("");
              }}
            >
              Done
            </Button>
          </div>
        )}

        {errorState && (
          <div
            role="alert"
            className={`flex items-center justify-between gap-2 px-4 py-2 text-xs ${
              errorState.rateLimited
                ? "bg-amber-500/15 text-amber-900 dark:text-amber-200"
                : "bg-red-500/15 text-red-900 dark:text-red-200"
            }`}
          >
            <span>{errorState.message}</span>
            <button
              type="button"
              onClick={() => setErrorState(null)}
              className="font-semibold underline"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* Messages viewport */}
        <div
          ref={scrollRef}
          onScroll={handleScroll}
          className="flex-1 overflow-y-auto px-3 py-4 sm:px-6"
        >
          {messagesLoading ? (
            <div className="mx-auto max-w-md rounded-xl bg-[var(--cairn-surface)] p-4 text-center text-xs text-[var(--cairn-text-muted)] shadow-xs">
              Loading conversation...
            </div>
          ) : visibleMessages.length === 0 ? (
            <div className="mx-auto mt-6 max-w-lg rounded-2xl border border-[var(--cairn-border)] bg-[var(--cairn-surface)] p-5 shadow-xs">
              <p className="text-xs font-semibold uppercase tracking-wide text-[var(--cairn-accent)]">
                Welcome to Cairn
              </p>
              <h3 className="mt-1 text-base font-semibold">
                Ask anything about Alumnx AI Labs
              </h3>
              <p className="mt-1 text-xs text-[var(--cairn-text-muted)]">
                Every answer is grounded in the official Alumnx knowledge base. If something is not documented, I&apos;ll say so honestly.
              </p>

              <div className="mt-4 space-y-2">
                {STARTER_QUESTIONS.map((q) => (
                  <button
                    key={q}
                    type="button"
                    onClick={() => void sendMessageText(q)}
                    className="block w-full rounded-xl border border-[var(--cairn-border)] bg-[var(--cairn-canvas)] px-3.5 py-2.5 text-left text-xs font-medium transition-colors hover:border-[var(--cairn-accent)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--cairn-accent)]"
                  >
                    {q}
                  </button>
                ))}
              </div>

              <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--cairn-border)] pt-3">
                <span className="text-xs text-[var(--cairn-text-muted)]">
                  Want to match roles with a resume?
                </span>
                <div className="flex items-center gap-2">
                  <Button
                    size="sm"
                    variant="secondary"
                    onPress={() => void handleTrySampleResume()}
                    isDisabled={uploadingResume}
                  >
                    {uploadingResume ? "Loading..." : "Try a sample resume"}
                  </Button>
                  <Button
                    size="sm"
                    variant="primary"
                    onPress={() => setAttachmentSheetOpen(true)}
                  >
                    Upload PDF/DOCX
                  </Button>
                </div>
              </div>
            </div>
          ) : (
            <div className="mx-auto flex max-w-3xl flex-col">
              {visibleMessages.map((msg, idx) => {
                const prev = idx > 0 ? visibleMessages[idx - 1] : null;
                const dateLabel = getDateChipLabel(msg.createdAt);
                const prevDateLabel = prev ? getDateChipLabel(prev.createdAt) : null;
                const showDateChip = dateLabel !== prevDateLabel;
                const isFirstInGroup =
                  showDateChip || !prev || prev.role !== msg.role;

                return (
                  <React.Fragment key={msg.id}>
                    {showDateChip && (
                      <div className="my-3 flex justify-center">
                        <span className="rounded-lg bg-[var(--cairn-surface)] px-3 py-1 text-[11px] font-medium text-[var(--cairn-text-muted)] shadow-xs">
                          {dateLabel}
                        </span>
                      </div>
                    )}
                    <ChatBubble
                      message={msg}
                      isFirstInGroup={isFirstInGroup}
                      resumeProfile={resumeProfile}
                      onInspectInfo={(m) => {
                        trackFunnelEvent("message_info_opened", { messageId: m.id });
                        setInfoMessage(m);
                      }}
                      onFeedback={(m, fb) => void handleFeedback(m, fb)}
                      onTrackEvent={trackFunnelEvent}
                      onOpenAttachments={() => setAttachmentSheetOpen(true)}
                      onTrySampleResume={() => void handleTrySampleResume()}
                    />
                  </React.Fragment>
                );
              })}
            </div>
          )}
        </div>

        {/* Scroll-to-latest button */}
        {showScrollToLatest && (
          <button
            type="button"
            onClick={scrollToBottom}
            aria-label="Scroll to latest message"
            className="absolute bottom-20 right-5 flex h-9 w-9 items-center justify-center rounded-full border border-[var(--cairn-border)] bg-[var(--cairn-surface)] shadow-md hover:bg-[var(--cairn-canvas)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--cairn-accent)]"
          >
            <svg className="h-4 w-4" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M3.5 6L8 10.5L12.5 6" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
        )}

        {/* Attachment sheet */}
        {attachmentSheetOpen && (
          <div className="mx-3 mb-2 space-y-2.5 rounded-xl border border-[var(--cairn-border)] bg-[var(--cairn-surface)] p-3.5 text-xs shadow-md sm:mx-6">
            <div className="flex items-center justify-between">
              <span className="font-semibold">Resume Upload &amp; Alumnx Jobs</span>
              <button
                type="button"
                onClick={() => setAttachmentSheetOpen(false)}
                className="text-[var(--cairn-text-muted)] underline"
              >
                Close
              </button>
            </div>

            <p className="rounded-lg bg-[var(--cairn-canvas)] p-2 text-[11px] text-[var(--cairn-text-muted)]">
              Privacy notice: Uploaded PDF/DOCX files (max 4 MB) are parsed in memory and never stored. Name, email, phone, address, and personal links are redacted before analysis; redacted text is processed by Gemini through the Alumnx relay and may be logged.
            </p>

            <input
              ref={fileInputRef}
              type="file"
              accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
              onChange={(e) => void handleResumeFileChange(e)}
              className="hidden"
            />

            <div className="flex flex-wrap items-center gap-2">
              <Button
                size="sm"
                variant="primary"
                onPress={() => fileInputRef.current?.click()}
                isDisabled={uploadingResume}
              >
                {uploadingResume ? "Parsing resume..." : "Choose PDF / DOCX"}
              </Button>
              <Button
                size="sm"
                variant="secondary"
                onPress={() => void handleTrySampleResume()}
                isDisabled={uploadingResume}
              >
                Try sample resume (fictional)
              </Button>
              {resumeProfile && (
                <Button
                  size="sm"
                  variant="secondary"
                  onPress={() => {
                    setProfileModalKey((k) => k + 1);
                    setProfileModalOpen(true);
                  }}
                >
                  Edit profile &amp; match jobs
                </Button>
              )}
            </div>

            <div className="flex items-center gap-2 border-t border-[var(--cairn-border)] pt-2">
              <input
                type="text"
                value={quickJobKeyword}
                onChange={(e) => setQuickJobKeyword(e.target.value)}
                placeholder="Search Alumnx Jobs by keyword (e.g. AI Engineer)"
                className="flex-1 rounded-lg border border-[var(--cairn-border)] bg-[var(--cairn-canvas)] px-3 py-1.5 text-xs outline-none focus:border-[var(--cairn-accent)]"
              />
              <Button
                size="sm"
                variant="secondary"
                isDisabled={matchingJobs || (!quickJobKeyword.trim() && !resumeProfile)}
                onPress={() => void runJobMatch(quickJobKeyword.trim())}
              >
                {matchingJobs ? "Searching..." : "Find Jobs"}
              </Button>
            </div>
          </div>
        )}

        {/* Quick starter prompts sheet */}
        {quickPromptsOpen && (
          <div className="mx-2.5 mb-2 rounded-2xl border border-[var(--cairn-border)] bg-[var(--cairn-surface)] p-3 text-xs shadow-md sm:mx-4">
            <div className="mb-2 flex items-center justify-between">
              <span className="font-semibold">Quick Questions</span>
              <button
                type="button"
                onClick={() => setQuickPromptsOpen(false)}
                className="text-[var(--cairn-text-muted)] underline"
              >
                Close
              </button>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {STARTER_QUESTIONS.map((q) => (
                <button
                  key={`quick-${q}`}
                  type="button"
                  onClick={() => {
                    setQuickPromptsOpen(false);
                    void sendMessageText(q);
                  }}
                  className="rounded-full border border-[var(--cairn-border)] bg-[var(--cairn-canvas)] px-3 py-1 text-left text-[11px] hover:border-[var(--cairn-accent)]"
                >
                  {q}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Floating WhatsApp-style Pill Composer */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void sendMessageText(draft);
          }}
          className="flex shrink-0 items-center gap-2 px-2.5 pb-[max(0.625rem,env(safe-area-inset-bottom))] pt-1.5 sm:px-4"
        >
          <div className="flex h-11 flex-1 items-center gap-1 rounded-full bg-[var(--cairn-incoming)] px-2.5 shadow-sm ring-1 ring-black/5 dark:ring-white/10">
            <button
              type="button"
              onClick={() => setQuickPromptsOpen((v) => !v)}
              aria-label="Quick starter questions"
              title="Quick questions"
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[var(--cairn-text-muted)] hover:bg-black/5 focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--cairn-accent)] dark:hover:bg-white/10"
            >
              <svg className="h-5 w-5" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6">
                <circle cx="10" cy="10" r="7.5" />
                <circle cx="7.5" cy="8.5" r="0.8" fill="currentColor" stroke="none" />
                <circle cx="12.5" cy="8.5" r="0.8" fill="currentColor" stroke="none" />
                <path d="M7 12c.8 1.2 1.8 1.7 3 1.7s2.2-.5 3-1.7" strokeLinecap="round" />
              </svg>
            </button>

            <label className="sr-only" htmlFor="chat-composer">
              Type a message
            </label>
            <input
              id="chat-composer"
              type="text"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder="Type a message"
              disabled={isTyping}
              className="h-full min-w-0 flex-1 bg-transparent px-1.5 text-sm outline-none placeholder:text-[var(--cairn-text-muted)] disabled:opacity-60"
            />

            <button
              type="button"
              onClick={() => setAttachmentSheetOpen((v) => !v)}
              aria-label="Open attachments"
              title="Attach resume or search jobs"
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[var(--cairn-text-muted)] hover:bg-black/5 focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--cairn-accent)] dark:hover:bg-white/10"
            >
              <svg className="h-5 w-5 -rotate-45" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.7">
                <path
                  d="M15.5 9.5L9.2 15.8a3.8 3.8 0 01-5.4-5.4l7-7a2.5 2.5 0 013.5 3.5l-6.8 6.8a1.2 1.2 0 01-1.7-1.7l6-6"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </button>

            <button
              type="button"
              onClick={() => setAttachmentSheetOpen(true)}
              aria-label="Resume and job matcher"
              title="Upload PDF/DOCX resume"
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[var(--cairn-text-muted)] hover:bg-black/5 focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--cairn-accent)] dark:hover:bg-white/10"
            >
              <svg className="h-5 w-5" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6">
                <path d="M5.5 3.5h6l3.5 3.5v9.5a1 1 0 01-1 1h-8.5a1 1 0 01-1-1v-12a1 1 0 011-1z" />
                <path d="M11.5 3.5V7H15" />
                <path d="M7.5 11h5M7.5 13.8h3.5" strokeLinecap="round" />
              </svg>
            </button>
          </div>

          <button
            type="submit"
            disabled={!draft.trim() || isTyping}
            aria-label="Send message"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[var(--cairn-accent)] text-white shadow-sm transition-all hover:brightness-95 focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--cairn-accent)] disabled:opacity-60"
          >
            <svg className="h-5 w-5 translate-x-0.5" viewBox="0 0 20 20" fill="currentColor">
              <path d="M2.5 3.2l15 6.8-15 6.8 2.4-5.3L12 10 4.9 8.5 2.5 3.2z" />
            </svg>
          </button>
        </form>
      </section>

      <MessageInfoModal
        message={infoMessage}
        onClose={() => setInfoMessage(null)}
      />

      <ResumeProfileModal
        key={profileModalKey}
        isOpen={profileModalOpen}
        profile={resumeProfile}
        redactedCount={redactedCount}
        isMatchingJobs={matchingJobs}
        onClose={() => setProfileModalOpen(false)}
        onSaveAndMatch={handleSaveProfileAndMatch}
      />

      <Modal.Backdrop
        isOpen={deleteDialogOpen}
        onOpenChange={setDeleteDialogOpen}
        isDismissable
      >
        <Modal.Container placement="center" size="sm">
          <Modal.Dialog>
            <Modal.Header>
              <Modal.Heading>Delete your chat data?</Modal.Heading>
            </Modal.Header>
            <Modal.Body className="text-sm text-[var(--cairn-text-muted)]">
              This permanently removes all saved conversations and messages for your current browser session.
            </Modal.Body>
            <Modal.Footer>
              <Button
                variant="secondary"
                onPress={() => setDeleteDialogOpen(false)}
                isDisabled={deletingData}
              >
                Cancel
              </Button>
              <Button
                variant="danger"
                onPress={() => void handleDeleteAllData()}
                isDisabled={deletingData}
              >
                {deletingData ? "Deleting..." : "Delete data"}
              </Button>
            </Modal.Footer>
          </Modal.Dialog>
        </Modal.Container>
      </Modal.Backdrop>
    </div>
  );
}
