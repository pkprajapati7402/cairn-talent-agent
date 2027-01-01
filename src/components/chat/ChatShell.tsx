"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { Button, Modal } from "@heroui/react";
import { ChatBubble, type FeedbackSelection } from "./ChatBubble";
import { MessageInfoModal } from "./MessageInfoModal";
import { ResumeProfileModal } from "./ResumeProfileModal";
import { ResumeUploadModal } from "./ResumeUploadModal";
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
  const [sidebarFilter, setSidebarFilter] = useState<"all" | "jobs" | "programmes">("all");
  const [chatSearchOpen, setChatSearchOpen] = useState(false);
  const [chatSearchQuery, setChatSearchQuery] = useState("");
  const [uploadModalOpen, setUploadModalOpen] = useState(false);
  const [canvasDragOver, setCanvasDragOver] = useState(false);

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
  const [headerMenuOpen, setHeaderMenuOpen] = useState(false);
  const [quickPromptsOpen, setQuickPromptsOpen] = useState(false);

  const scrollRef = useRef<HTMLDivElement | null>(null);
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
    setUploadModalOpen(false);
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

  const handleResumeUploadFile = async (file: File) => {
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
      setUploadModalOpen(false);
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
      setUploadModalOpen(false);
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
      setUploadModalOpen(false);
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
    return conversations.filter((c) => {
      if (sidebarFilter === "jobs") {
        const preview = (c.lastMessagePreview ?? "").toLowerCase();
        const isJob =
          c.questionCategory === "job_matching" ||
          /\b(resume|job|role|match|skill)\b/.test(preview) ||
          /\b(resume|job)\b/i.test(c.title);
        if (!isJob) return false;
      } else if (sidebarFilter === "programmes") {
        const preview = (c.lastMessagePreview ?? "").toLowerCase();
        const isProg =
          c.questionCategory === "program_info" ||
          /\b(fde|accelerator|fee|cohort|curriculum|alumnx|prize)\b/.test(
            `${c.title.toLowerCase()} ${preview}`,
          );
        if (!isProg) return false;
      }
      if (!q) return true;
      return (
        c.title.toLowerCase().includes(q) ||
        (c.lastMessagePreview ?? "").toLowerCase().includes(q)
      );
    });
  }, [conversations, sidebarSearch, sidebarFilter]);

  const visibleMessages = useMemo(() => {
    const q = chatSearchQuery.trim().toLowerCase();
    if (!q) return messages;
    return messages.filter((m) => m.content.toLowerCase().includes(q));
  }, [messages, chatSearchQuery]);

  const activeConversation = conversations.find((c) => c.id === activeId) ?? null;

  const handleCanvasDragOver = (e: React.DragEvent<HTMLElement>) => {
    if (e.dataTransfer.types.includes("Files")) {
      e.preventDefault();
      setCanvasDragOver(true);
    }
  };

  const handleCanvasDragLeave = (e: React.DragEvent<HTMLElement>) => {
    if (e.currentTarget === e.target) {
      setCanvasDragOver(false);
    }
  };

  const handleCanvasDrop = (e: React.DragEvent<HTMLElement>) => {
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      e.preventDefault();
      setCanvasDragOver(false);
      setUploadModalOpen(true);
      const file = e.dataTransfer.files[0];
      if (file) {
        const lower = file.name.toLowerCase();
        if (lower.endsWith(".pdf") || lower.endsWith(".docx")) {
          void handleResumeUploadFile(file);
        }
      }
    }
  };

  return (
    <div className="flex h-[100dvh] w-full overflow-hidden bg-[var(--cairn-canvas)] text-[var(--cairn-text)]">
      {/* Far-left WhatsApp Web / Desktop Navigation Rail */}
      <nav
        aria-label="Workspace navigation"
        className="hidden w-[62px] shrink-0 flex-col items-center justify-between border-r border-[var(--cairn-border)] bg-[var(--cairn-rail)] py-3 md:flex"
      >
        <div className="flex flex-col items-center gap-3">
          <button
            type="button"
            onClick={() => setMobilePane("list")}
            title="Chats"
            aria-label="Chats"
            className="relative flex h-10 w-10 items-center justify-center rounded-xl bg-white/10 text-white transition-colors hover:bg-white/15"
          >
            <svg className="h-5 w-5" viewBox="0 0 24 24" fill="currentColor">
              <path d="M12 3C6.48 3 2 6.82 2 11.5c0 2.38 1.15 4.53 3.01 6.07L4 21l3.9-1.56c1.27.36 2.66.56 4.1.56 5.52 0 10-3.82 10-8.5S17.52 3 12 3z" />
            </svg>
            {conversations.length > 0 && (
              <span className="absolute -right-1 -top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#25d366] px-1 text-[10px] font-bold text-[#0b141a]">
                {conversations.length}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => setUploadModalOpen(true)}
            title="Upload resume & match jobs"
            aria-label="Open resume upload dialog"
            className="flex h-10 w-10 items-center justify-center rounded-xl text-[#aebac1] transition-colors hover:bg-white/10 hover:text-white"
          >
            <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
              <path d="M14 3H7a2 2 0 00-2 2v14a2 2 0 002 2h10a2 2 0 002-2V8l-5-5z" />
              <path d="M14 3v5h5M9 13h6M9 17h4" strokeLinecap="round" />
            </svg>
          </button>

          <Link
            href="/"
            title="Project Home"
            aria-label="Project Home"
            className="flex h-10 w-10 items-center justify-center rounded-xl text-[#aebac1] transition-colors hover:bg-white/10 hover:text-white"
          >
            <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
              <path d="M3 10.5L12 3l9 7.5V20a1 1 0 01-1 1h-5.5v-6.5h-5V21H4a1 1 0 01-1-1v-9.5z" strokeLinejoin="round" />
            </svg>
          </Link>
        </div>

        <div className="flex flex-col items-center gap-3">
          <Link
            href="/admin"
            title="Admin Dashboard"
            aria-label="Admin Dashboard"
            className="flex h-10 w-10 items-center justify-center rounded-xl text-[#aebac1] transition-colors hover:bg-white/10 hover:text-white"
          >
            <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
              <path d="M4 20V10M10 20V4M16 20v-7M22 20H2" strokeLinecap="round" />
            </svg>
          </Link>

          <button
            type="button"
            onClick={() => setDeleteDialogOpen(true)}
            title="Delete my session data"
            aria-label="Delete session data"
            className="flex h-10 w-10 items-center justify-center rounded-xl text-[#aebac1] transition-colors hover:bg-red-500/15 hover:text-red-300"
          >
            <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
              <path d="M3 6h18M8 6V4h8v2M6 6l1 14a1 1 0 001 1h8a1 1 0 001-1l1-14" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>

          <div
            title="Alumnx AI Labs"
            className="flex h-8 w-8 items-center justify-center rounded-full bg-white text-xs font-extrabold text-[#5b21b6]"
          >
            A
          </div>
        </div>
      </nav>

      {/* Middle Sidebar: WhatsApp Chats List Panel */}
      <aside
        className={`${
          mobilePane === "list" ? "flex" : "hidden"
        } w-full flex-col border-r border-[var(--cairn-border)] bg-[var(--cairn-sidebar)] md:flex md:w-[330px] lg:w-[375px]`}
      >
        <div className="flex h-[59px] items-center justify-between px-4">
          <h1 className="text-xl font-bold tracking-tight text-white">Chats</h1>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={handleNewChat}
              aria-label="New chat"
              title="New chat"
              className="flex h-9 items-center gap-1.5 rounded-lg bg-[#00a884] px-2.5 text-xs font-semibold text-[#0b141a] transition-colors hover:bg-[#25d366] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#25d366]"
            >
              <svg className="h-4 w-4" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M10 4v12M4 10h12" strokeLinecap="round" />
              </svg>
              <span className="hidden sm:inline">New chat</span>
            </button>
          </div>
        </div>

        <div className="space-y-2.5 px-3 pb-2.5">
          <label className="sr-only" htmlFor="sidebar-search">
            Search conversations
          </label>
          <div className="flex items-center gap-2.5 rounded-full bg-[var(--cairn-elevated)] px-3.5 py-2">
            <svg className="h-4 w-4 shrink-0 text-[var(--cairn-text-muted)]" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2">
              <circle cx="9" cy="9" r="6" />
              <path d="M14 14l4 4" strokeLinecap="round" />
            </svg>
            <input
              id="sidebar-search"
              type="search"
              value={sidebarSearch}
              onChange={(e) => setSidebarSearch(e.target.value)}
              placeholder="Search or start a new chat"
              className="w-full bg-transparent text-xs text-[#e9edef] outline-none placeholder:text-[var(--cairn-text-muted)]"
            />
          </div>

          {/* WhatsApp Desktop-style Filter Pills */}
          <div className="flex items-center gap-1.5">
            {(
              [
                { id: "all", label: "All" },
                { id: "programmes", label: "Programmes" },
                { id: "jobs", label: "Resumes & Jobs" },
              ] as const
            ).map((pill) => {
              const active = sidebarFilter === pill.id;
              return (
                <button
                  key={pill.id}
                  type="button"
                  onClick={() => setSidebarFilter(pill.id)}
                  className={`rounded-full px-3 py-1 text-xs font-medium transition-colors ${
                    active
                      ? "bg-[#00a884]/25 text-[#25d366]"
                      : "bg-[var(--cairn-elevated)] text-[var(--cairn-text-muted)] hover:bg-[#2a3942] hover:text-[#e9edef]"
                  }`}
                >
                  {pill.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex-1 overflow-y-auto">
          {listLoading ? (
            <div className="space-y-2 p-4 text-xs text-[var(--cairn-text-muted)]">
              Loading saved chats...
            </div>
          ) : filteredConversations.length === 0 ? (
            <div className="p-6 text-center text-xs text-[var(--cairn-text-muted)]">
              {sidebarSearch || sidebarFilter !== "all"
                ? "No chats match this filter."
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
                      className={`flex w-full items-center gap-3 px-3.5 py-3 text-left transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--cairn-accent)] ${
                        selected
                          ? "bg-[#2a3942]"
                          : "hover:bg-[var(--cairn-elevated)]/65"
                      }`}
                    >
                      <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-white text-sm font-extrabold text-[#5b21b6]">
                        A
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="truncate text-sm font-medium text-[#e9edef]">
                            {conv.title}
                          </span>
                          <span className="shrink-0 text-[11px] text-[var(--cairn-text-muted)]">
                            {formatShortTime(conv.updatedAt)}
                          </span>
                        </div>
                        <div className="mt-0.5 flex items-center gap-1 text-xs text-[var(--cairn-text-muted)]">
                          <svg className="h-3.5 w-3.5 shrink-0 text-[var(--cairn-tick-read)]" viewBox="0 0 20 16" fill="none" stroke="currentColor" strokeWidth="1.9">
                            <path d="M2 8.5L5.2 11.5L11.5 4.5" strokeLinecap="round" strokeLinejoin="round" />
                            <path d="M7.5 8.5L10.7 11.5L17.5 4.5" strokeLinecap="round" strokeLinejoin="round" />
                          </svg>
                          <p className="truncate">
                            {conv.lastMessagePreview ?? "Empty conversation"}
                          </p>
                        </div>
                      </div>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <div className="flex items-center justify-between border-t border-[var(--cairn-border)] px-3 py-2.5 text-xs">
          <div className="flex items-center gap-2">
            <Link
              href="/"
              className="rounded px-2 py-1 font-medium text-[#aebac1] hover:bg-white/5 hover:text-white"
            >
              Home
            </Link>
            <Link
              href="/admin"
              className="rounded px-2 py-1 font-medium text-[#25d366] hover:bg-white/5 focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--cairn-accent)]"
            >
              Admin Dashboard
            </Link>
          </div>
          <button
            type="button"
            onClick={() => setDeleteDialogOpen(true)}
            className="rounded px-2 py-1 font-medium text-red-400 hover:bg-red-500/10 focus:outline-none focus-visible:ring-2 focus-visible:ring-red-500"
          >
            Delete my data
          </button>
        </div>
      </aside>

      {/* Right Pane: Active WhatsApp Desktop Conversation */}
      <section
        onDragOver={handleCanvasDragOver}
        onDragLeave={handleCanvasDragLeave}
        onDrop={handleCanvasDrop}
        className={`${
          mobilePane === "chat" ? "flex" : "hidden"
        } cairn-chat-bg relative flex-1 flex-col md:flex`}
      >
        <header className="relative z-20 flex h-[59px] shrink-0 items-center justify-between border-b border-[var(--cairn-border)] bg-[var(--cairn-header)] px-2.5 text-[#e9edef] sm:px-4">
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
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white text-base font-extrabold text-[#5b21b6] shadow-xs">
              A
            </div>
            <div className="min-w-0">
              <h2 className="truncate text-[15px] font-semibold leading-tight text-white">
                {activeConversation?.title ?? "Alumnx AI Labs Assistant"}
              </h2>
              <p className="text-[11px] text-[#8696a0]" aria-live="polite">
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
                className="hidden rounded-full bg-[#00a884]/20 px-3 py-1 text-[11px] font-medium text-[#25d366] hover:bg-[#00a884]/30 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#00a884] sm:inline-flex"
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
              className="rounded-full p-2 text-[#aebac1] hover:bg-white/10 hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-white"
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
                className="rounded-full p-2 text-[#aebac1] hover:bg-white/10 hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-white"
              >
                <svg className="h-4 w-4" viewBox="0 0 16 16" fill="currentColor">
                  <circle cx="8" cy="3" r="1.4" />
                  <circle cx="8" cy="8" r="1.4" />
                  <circle cx="8" cy="13" r="1.4" />
                </svg>
              </button>

              {headerMenuOpen && (
                <div className="absolute right-0 top-11 z-30 w-56 rounded-xl border border-[var(--cairn-border)] bg-[#233138] py-1.5 text-xs text-[#e9edef] shadow-2xl">
                  <button
                    type="button"
                    onClick={() => {
                      setHeaderMenuOpen(false);
                      handleNewChat();
                    }}
                    className="block w-full px-4 py-2 text-left hover:bg-white/5"
                  >
                    New chat
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setHeaderMenuOpen(false);
                      setUploadModalOpen(true);
                    }}
                    className="block w-full px-4 py-2 text-left hover:bg-white/5"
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
                      className="block w-full px-4 py-2 text-left hover:bg-white/5"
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
                      className="block w-full px-4 py-2 text-left hover:bg-white/5"
                    >
                      End &amp; evaluate chat
                    </button>
                  )}
                  <Link
                    href="/"
                    onClick={() => setHeaderMenuOpen(false)}
                    className="block w-full px-4 py-2 text-left hover:bg-white/5"
                  >
                    Project Home
                  </Link>
                  <Link
                    href="/admin"
                    onClick={() => setHeaderMenuOpen(false)}
                    className="block w-full px-4 py-2 text-left hover:bg-white/5"
                  >
                    Admin Dashboard
                  </Link>
                  <button
                    type="button"
                    onClick={() => {
                      setHeaderMenuOpen(false);
                      setDeleteDialogOpen(true);
                    }}
                    className="block w-full px-4 py-2 text-left text-red-400 hover:bg-red-500/10"
                  >
                    Delete my data
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>

        {canvasDragOver && (
          <div className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center bg-[#0b141a]/85 backdrop-blur-xs">
            <div className="rounded-2xl border-2 border-dashed border-[#25d366] bg-[#111b21] px-8 py-6 text-center shadow-2xl">
              <p className="text-base font-semibold text-[#25d366]">
                Drop PDF or DOCX resume to analyze &amp; match Alumnx jobs
              </p>
              <p className="mt-1 text-xs text-[#8696a0]">
                Parsed in memory · Personal identifiers automatically redacted
              </p>
            </div>
          </div>
        )}

        {chatSearchOpen && (
          <div className="flex items-center gap-2 border-b border-[var(--cairn-border)] bg-[var(--cairn-surface)] px-4 py-2">
            <input
              type="search"
              value={chatSearchQuery}
              onChange={(e) => setChatSearchQuery(e.target.value)}
              placeholder="Search messages in this chat..."
              className="flex-1 rounded-lg border border-[var(--cairn-border)] bg-[var(--cairn-elevated)] px-3 py-1.5 text-sm text-[#e9edef] outline-none focus:border-[var(--cairn-accent)]"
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
                ? "bg-amber-500/15 text-amber-200"
                : "bg-red-500/15 text-red-200"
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
          className="flex-1 overflow-y-auto px-3 py-4 sm:px-8"
        >
          {messagesLoading ? (
            <div className="mx-auto max-w-md rounded-xl bg-[var(--cairn-incoming)] p-4 text-center text-xs text-[var(--cairn-text-muted)] shadow-xs">
              Loading conversation...
            </div>
          ) : visibleMessages.length === 0 ? (
            <div className="mx-auto mt-4 flex max-w-md flex-col items-start">
              <div className="mb-3 self-center">
                <span className="rounded-lg bg-[#182229] px-3 py-1 text-[11px] font-medium text-[var(--cairn-text-muted)] shadow-xs">
                  Today
                </span>
              </div>

              {/* WhatsApp Business-style Welcome Bubble + Stacked Action Buttons */}
              <div className="cairn-bubble-enter cairn-tail-left relative w-full rounded-lg rounded-tl-none bg-[var(--cairn-incoming)] px-4 py-3.5 shadow-sm">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-[#25d366]">
                  Alumnx AI Labs Assistant
                </p>
                <h3 className="mt-1 text-base font-semibold text-white">
                  Ask anything about Alumnx AI Labs
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-[#a8b6be]">
                  Every answer is grounded in the official Alumnx knowledge base. Upload your resume to find matched Alumnx roles with live scoring.
                </p>
                <p className="mt-1.5 text-right text-[10px] text-[var(--cairn-text-muted)]">
                  Grounded · PII-safe
                </p>
              </div>

              <div className="mt-1.5 flex w-full flex-col gap-1">
                {STARTER_QUESTIONS.map((q) => (
                  <button
                    key={q}
                    type="button"
                    onClick={() => void sendMessageText(q)}
                    className="flex w-full items-center justify-between gap-2 rounded-lg bg-[var(--cairn-incoming)] px-4 py-2.5 text-left text-xs font-medium text-[#53bdeb] shadow-xs transition-colors hover:bg-[#2a3942] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--cairn-accent)]"
                  >
                    <span>{q}</span>
                    <span aria-hidden="true" className="text-[var(--cairn-text-muted)]">-&gt;</span>
                  </button>
                ))}
              </div>

              <div className="mt-3 flex w-full flex-wrap items-center justify-between gap-2 rounded-lg bg-[#182229]/90 px-3.5 py-2.5">
                <span className="text-xs text-[var(--cairn-text-muted)]">
                  Match roles with your resume:
                </span>
                <div className="flex items-center gap-2">
                  <Button
                    size="sm"
                    variant="secondary"
                    onPress={() => void handleTrySampleResume()}
                    isDisabled={uploadingResume}
                    className="rounded-full bg-[var(--cairn-elevated)] text-[#e9edef] hover:bg-[#2a3942]"
                  >
                    {uploadingResume ? "Loading..." : "Try a sample resume"}
                  </Button>
                  <Button
                    size="sm"
                    variant="primary"
                    onPress={() => setUploadModalOpen(true)}
                    className="rounded-full bg-[#00a884] font-semibold text-[#0b141a] hover:bg-[#25d366]"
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
                        <span className="rounded-lg bg-[#182229] px-3 py-1 text-[11px] font-medium text-[var(--cairn-text-muted)] shadow-xs">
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
                      onOpenAttachments={() => setUploadModalOpen(true)}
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
            className="absolute bottom-20 right-5 flex h-10 w-10 items-center justify-center rounded-full border border-[var(--cairn-border)] bg-[var(--cairn-elevated)] text-[#aebac1] shadow-md hover:bg-[#2a3942] hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--cairn-accent)]"
          >
            <svg className="h-4 w-4" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M3.5 6L8 10.5L12.5 6" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
        )}

        {/* Quick starter prompts sheet */}
        {quickPromptsOpen && (
          <div className="mx-2.5 mb-2 rounded-2xl border border-[var(--cairn-border)] bg-[var(--cairn-elevated)] p-3 text-xs shadow-xl sm:mx-4">
            <div className="mb-2 flex items-center justify-between">
              <span className="font-semibold text-white">Quick Questions</span>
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
                  className="rounded-full border border-[#2a3942] bg-[#111b21] px-3 py-1.5 text-left text-[11px] text-[#e9edef] hover:border-[var(--cairn-accent)]"
                >
                  {q}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* WhatsApp Web / Desktop Bottom Pill Composer */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void sendMessageText(draft);
          }}
          className="flex shrink-0 items-center gap-2 px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-1.5 sm:px-5"
        >
          <div className="flex h-11 flex-1 items-center gap-1 rounded-full bg-[var(--cairn-elevated)] px-2.5 shadow-sm ring-1 ring-white/5">
            <button
              type="button"
              onClick={() => setUploadModalOpen(true)}
              aria-label="Open attachments"
              title="Upload resume or search jobs"
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[#aebac1] hover:bg-white/10 hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--cairn-accent)]"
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
              onClick={() => setQuickPromptsOpen((v) => !v)}
              aria-label="Quick starter questions"
              title="Quick questions"
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[#aebac1] hover:bg-white/10 hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--cairn-accent)]"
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
              className="h-full min-w-0 flex-1 bg-transparent px-1.5 text-sm text-[#e9edef] outline-none placeholder:text-[var(--cairn-text-muted)] disabled:opacity-60"
            />

            <button
              type="button"
              onClick={() => setUploadModalOpen(true)}
              aria-label="Resume and job matcher"
              title="Upload PDF/DOCX resume"
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[#aebac1] hover:bg-white/10 hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--cairn-accent)]"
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
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[var(--cairn-accent)] text-[#0b141a] shadow-sm transition-all hover:bg-[#25d366] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--cairn-accent)] disabled:opacity-55"
          >
            <svg className="h-5 w-5 translate-x-0.5" viewBox="0 0 20 20" fill="currentColor">
              <path d="M2.5 3.2l15 6.8-15 6.8 2.4-5.3L12 10 4.9 8.5 2.5 3.2z" />
            </svg>
          </button>
        </form>
      </section>

      <ResumeUploadModal
        isOpen={uploadModalOpen}
        isUploading={uploadingResume}
        isMatchingJobs={matchingJobs}
        resumeProfile={resumeProfile}
        onClose={() => setUploadModalOpen(false)}
        onUploadFile={handleResumeUploadFile}
        onTrySampleResume={handleTrySampleResume}
        onOpenEditProfile={() => {
          setProfileModalKey((k) => k + 1);
          setProfileModalOpen(true);
        }}
        onSearchJobs={runJobMatch}
      />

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
          <Modal.Dialog className="border border-[#222e35] bg-[#111b21] text-[#e9edef]">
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
