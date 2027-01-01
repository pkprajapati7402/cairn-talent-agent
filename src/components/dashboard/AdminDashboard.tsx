"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Button, Modal, Tabs } from "@heroui/react";
import type {
  AdminRedactedConversationDetail,
  DashboardAnalytics,
  SentimentCounts,
} from "@/server/db/analyticsRepo";
import type { KbAuditReport } from "@/server/kb/audit";
import type {
  GoldenEvalResult,
  GroupedGapItem,
  KbAddendumRecord,
} from "@/server/kb/gaps";
import {
  CategoryMixDonut,
  ConversionFunnelChart,
  QueryLatencyCostTrend,
  SentimentComparisonChart,
  StageTokenCostChart,
} from "./AnalyticsCharts";

interface GapDeskData {
  groups: GroupedGapItem[];
  addenda: KbAddendumRecord[];
  audit: KbAuditReport;
}

interface McpCheckResult {
  ok: boolean;
  latencyMs?: number;
  discoveredTools?: string[];
  blockedCount?: number;
  postJobBlocked?: boolean;
  error?: string;
}

function formatUsd(val: number): string {
  return `$${val.toFixed(6)}`;
}

function downloadBlob(filename: string, mime: string, body: string) {
  const blob = new Blob([body], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function SentimentBreakdownCard({
  title,
  badge,
  counts,
  extra,
}: {
  title: string;
  badge: string;
  counts: SentimentCounts;
  extra: string;
}) {
  const total = Math.max(1, counts.total);
  const items = [
    { label: "Happy", count: counts.happy, color: "bg-emerald-500" },
    { label: "Neutral", count: counts.neutral, color: "bg-amber-500" },
    { label: "Not happy", count: counts.not_happy, color: "bg-red-500" },
  ];

  return (
    <section className="rounded-2xl border border-[var(--cairn-border)] bg-[var(--cairn-surface)] p-5 shadow-xs">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-white">{title}</h3>
        <span className="rounded-full bg-[var(--cairn-accent)]/15 px-2.5 py-0.5 text-[11px] font-medium text-[#25d366]">
          {badge}
        </span>
      </div>
      <p className="mt-1 text-xs text-[var(--cairn-text-muted)]">{extra}</p>

      {counts.total === 0 ? (
        <p className="mt-4 rounded-xl bg-[var(--cairn-canvas)] p-3 text-xs text-[var(--cairn-text-muted)]">
          No {title.toLowerCase()} records yet.
        </p>
      ) : (
        <div className="mt-4 space-y-3">
          {items.map((item) => {
            const pct = Math.round((item.count / total) * 100);
            return (
              <div key={item.label} className="space-y-1">
                <div className="flex justify-between text-xs">
                  <span className="font-medium text-[#e9edef]">{item.label}</span>
                  <span className="text-[var(--cairn-text-muted)]">
                    {item.count} ({pct}%)
                  </span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--cairn-canvas)]">
                  <div
                    className={`h-full rounded-full ${item.color}`}
                    style={{ width: `${pct}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}

export function AdminDashboard({
  initialAuthenticated,
}: {
  initialAuthenticated: boolean;
}) {
  const [authenticated, setAuthenticated] = useState(initialAuthenticated);
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loginError, setLoginError] = useState<string | null>(null);
  const [loggingIn, setLoggingIn] = useState(false);

  const [analytics, setAnalytics] = useState<DashboardAnalytics | null>(null);
  const [loading, setLoading] = useState(initialAuthenticated);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [batchEvaluating, setBatchEvaluating] = useState(false);
  const [batchNotice, setBatchNotice] = useState<string | null>(null);
  const [gapDesk, setGapDesk] = useState<GapDeskData | null>(null);
  const [gapDrafts, setGapDrafts] = useState<Record<string, string>>({});
  const [approvingKey, setApprovingKey] = useState<string | null>(null);
  const [lastGoldenResult, setLastGoldenResult] = useState<{
    label: string;
    golden: GoldenEvalResult;
  } | null>(null);

  const [mcpChecking, setMcpChecking] = useState(false);
  const [mcpStatus, setMcpStatus] = useState<McpCheckResult | null>(null);

  const [convSearch, setConvSearch] = useState("");
  const [convCategoryFilter, setConvCategoryFilter] = useState("all");
  const [inspectingId, setInspectingId] = useState<string | null>(null);
  const [convDetail, setConvDetail] =
    useState<AdminRedactedConversationDetail | null>(null);
  const [convDetailLoading, setConvDetailLoading] = useState(false);

  const fetchAnalytics = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const [anRes, gapRes] = await Promise.all([
        fetch("/api/admin/analytics", { cache: "no-store" }),
        fetch("/api/admin/gaps", { cache: "no-store" }),
      ]);
      if (anRes.status === 401 || gapRes.status === 401) {
        setAuthenticated(false);
        return;
      }
      if (!anRes.ok) throw new Error("Failed to load analytics");
      const data = (await anRes.json()) as DashboardAnalytics;
      setAnalytics(data);
      if (gapRes.ok) {
        setGapDesk((await gapRes.json()) as GapDeskData);
      }
    } catch (err) {
      setLoadError(
        err instanceof Error ? err.message : "Could not load dashboard metrics.",
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!authenticated) return;
    let cancelled = false;
    Promise.all([
      fetch("/api/admin/analytics", { cache: "no-store" }),
      fetch("/api/admin/gaps", { cache: "no-store" }),
    ])
      .then(async ([anRes, gapRes]) => {
        if (anRes.status === 401 || gapRes.status === 401) {
          if (!cancelled) setAuthenticated(false);
          return null;
        }
        if (!anRes.ok) throw new Error("Failed to load analytics");
        const anData = (await anRes.json()) as DashboardAnalytics;
        const gData = gapRes.ok ? ((await gapRes.json()) as GapDeskData) : null;
        return { anData, gData };
      })
      .then((res) => {
        if (!cancelled && res) {
          setAnalytics(res.anData);
          if (res.gData) setGapDesk(res.gData);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setLoadError(
            err instanceof Error
              ? err.message
              : "Could not load dashboard metrics.",
          );
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [authenticated]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError(null);
    setLoggingIn(true);
    try {
      const res = await fetch("/api/admin/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password }),
      });
      const data = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok) {
        throw new Error(data.error ?? "Invalid password");
      }
      setPassword("");
      setLoading(true);
      setAuthenticated(true);
    } catch (err) {
      setLoginError(err instanceof Error ? err.message : "Sign-in failed");
    } finally {
      setLoggingIn(false);
    }
  };

  const handleLogout = async () => {
    await fetch("/api/admin/logout", { method: "POST" });
    setAuthenticated(false);
    setAnalytics(null);
  };

  const handleBatchEvaluate = async () => {
    setBatchEvaluating(true);
    setBatchNotice(null);
    try {
      const res = await fetch("/api/admin/sentiment/evaluate", {
        method: "POST",
      });
      const data = (await res.json()) as {
        checked?: number;
        evaluated?: number;
        error?: string;
      };
      if (!res.ok) throw new Error(data.error ?? "Batch evaluation failed");
      setBatchNotice(
        `Evaluated ${data.evaluated ?? 0} of ${data.checked ?? 0} pending conversations (max 1 call each; human feedback untouched).`,
      );
      await fetchAnalytics();
    } catch (err) {
      setBatchNotice(
        err instanceof Error ? err.message : "Could not evaluate conversations.",
      );
    } finally {
      setBatchEvaluating(false);
    }
  };

  const handlePingMcp = async () => {
    setMcpChecking(true);
    try {
      const res = await fetch("/api/admin/mcp-check", { method: "POST" });
      const data = (await res.json()) as McpCheckResult;
      setMcpStatus(data);
    } catch (err) {
      setMcpStatus({
        ok: false,
        error: err instanceof Error ? err.message : "MCP ping failed",
      });
    } finally {
      setMcpChecking(false);
    }
  };

  const handleInspectConversation = async (id: string) => {
    setInspectingId(id);
    setConvDetail(null);
    setConvDetailLoading(true);
    try {
      const res = await fetch(`/api/admin/conversations/${id}`, {
        cache: "no-store",
      });
      if (!res.ok) throw new Error("Failed to load conversation details");
      const detail = (await res.json()) as AdminRedactedConversationDetail;
      setConvDetail(detail);
    } catch (err) {
      setLoadError(
        err instanceof Error ? err.message : "Could not open conversation.",
      );
      setInspectingId(null);
    } finally {
      setConvDetailLoading(false);
    }
  };

  const handleApproveGap = async (group: GroupedGapItem) => {
    const answer = (gapDrafts[group.groupKey] ?? "").trim();
    if (!answer) return;
    setApprovingKey(group.groupKey);
    try {
      const res = await fetch("/api/admin/gaps/approve", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          question: group.sampleQuestion,
          answer,
          gapIds: group.gapIds,
        }),
      });
      const data = (await res.json()) as {
        addendum?: KbAddendumRecord;
        golden?: GoldenEvalResult;
        error?: string;
      };
      if (!res.ok || !data.golden || !data.addendum) {
        throw new Error(data.error ?? "Failed to approve addendum");
      }
      setLastGoldenResult({
        label: data.addendum.label,
        golden: data.golden,
      });
      setGapDrafts((prev) => {
        const next = { ...prev };
        delete next[group.groupKey];
        return next;
      });
      await fetchAnalytics();
    } catch (err) {
      setLoadError(
        err instanceof Error ? err.message : "Could not approve gap answer.",
      );
    } finally {
      setApprovingKey(null);
    }
  };

  const handleExportJson = () => {
    if (!analytics) return;
    downloadBlob(
      `cairn-analytics-${new Date().toISOString().slice(0, 10)}.json`,
      "application/json",
      JSON.stringify(analytics, null, 2),
    );
  };

  const handleExportCsv = () => {
    if (!analytics) return;
    const header = [
      "id",
      "title_redacted",
      "category",
      "messages",
      "human_sentiment",
      "ai_sentiment",
      "ai_confidence",
      "tokens",
      "estimated_cost_usd",
      "updated_at",
    ].join(",");
    const escapeCsv = (val: unknown) =>
      `"${String(val ?? "").replace(/"/g, '""')}"`;
    const rows = analytics.conversations.map((c) =>
      [
        escapeCsv(c.id),
        escapeCsv(c.title),
        escapeCsv(c.questionCategory),
        c.messageCount,
        escapeCsv(c.userSentiment ?? ""),
        escapeCsv(c.aiSentiment ?? ""),
        c.aiConfidence ?? "",
        c.totalTokens,
        c.estimatedCostUsd,
        escapeCsv(c.updatedAt),
      ].join(","),
    );
    downloadBlob(
      `cairn-conversations-${new Date().toISOString().slice(0, 10)}.csv`,
      "text/csv;charset=utf-8",
      [header, ...rows].join("\n"),
    );
  };

  const filteredConversations = useMemo(() => {
    if (!analytics) return [];
    const q = convSearch.trim().toLowerCase();
    return analytics.conversations.filter((c) => {
      if (
        convCategoryFilter !== "all" &&
        c.questionCategory !== convCategoryFilter
      ) {
        return false;
      }
      if (!q) return true;
      return (
        c.title.toLowerCase().includes(q) ||
        c.questionCategory.toLowerCase().includes(q)
      );
    });
  }, [analytics, convSearch, convCategoryFilter]);

  const conversationCategories = useMemo(() => {
    if (!analytics) return [];
    return Array.from(
      new Set(analytics.conversations.map((c) => c.questionCategory)),
    );
  }, [analytics]);

  if (!authenticated) {
    return (
      <main className="cairn-hero-grid relative flex min-h-screen items-center justify-center overflow-hidden px-4 py-12 text-[#e9edef]">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-24 h-72 w-[38rem] rounded-full bg-[#00a884]/18 blur-3xl"
        />

        <div className="relative w-full max-w-md overflow-hidden rounded-3xl border border-white/10 bg-[#111b21]/92 p-7 shadow-2xl shadow-black/60 backdrop-blur-md">
          {/* Top Emerald Beam Accent */}
          <div
            aria-hidden="true"
            className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-transparent via-[#25d366] to-transparent"
          />

          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[#00a884]/35 bg-[#00a884]/15 px-3 py-1 text-[11px] font-semibold text-[#25d366]">
              <svg
                className="h-3.5 w-3.5"
                viewBox="0 0 20 20"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
              >
                <rect x="4.5" y="9" width="11" height="8" rx="2" />
                <path d="M7 9V6.5a3 3 0 016 0V9" strokeLinecap="round" />
              </svg>
              Admin Console
            </span>

            <div className="flex items-center gap-3 text-xs text-[#8696a0]">
              <Link href="/" className="transition-colors hover:text-white">
                Home
              </Link>
              <span className="text-white/20">|</span>
              <Link href="/chat" className="transition-colors hover:text-white">
                Back to Chat
              </Link>
            </div>
          </div>

          <div className="mt-5 flex items-center gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-white text-lg font-extrabold text-[#5b21b6] shadow-md">
              A
            </div>
            <div>
              <h1 className="text-xl font-bold tracking-tight text-white">
                Cairn Analytics Dashboard
              </h1>
              <p className="text-xs text-[#8696a0]">
                Alumnx AI Labs · Observability &amp; Cost Control
              </p>
            </div>
          </div>

          <p className="mt-3 text-xs leading-relaxed text-[#a8b6be]">
            Sign in to inspect topic analytics, Human Provided vs. AI Evaluated sentiment, stage-level token cost, live MCP status, and KB gap resolution.
          </p>

          <form onSubmit={(e) => void handleLogin(e)} className="mt-5 space-y-4">
            <div>
              <label
                htmlFor="admin-password"
                className="block text-xs font-semibold text-[#e9edef]"
              >
                Admin Password
              </label>
              <div className="relative mt-1.5">
                <input
                  id="admin-password"
                  type={showPassword ? "text" : "password"}
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter ADMIN_PASSWORD"
                  className="w-full rounded-xl border border-[#2a3942] bg-[#0b141a] py-2.5 pl-3.5 pr-11 text-sm text-white outline-none transition-colors placeholder:text-[#667781] focus:border-[#00a884] focus:ring-2 focus:ring-[#00a884]/25"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-[#8696a0] transition-colors hover:bg-white/10 hover:text-white"
                >
                  {showPassword ? (
                    <svg className="h-4 w-4" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.7">
                      <path d="M3 3l14 14M8.5 8.6a2 2 0 002.9 2.9" strokeLinecap="round" />
                      <path d="M6.3 6.5C4.4 7.7 3 9.7 2.5 10c1 2 4 5.5 7.5 5.5 1.4 0 2.7-.5 3.8-1.2M11 4.6c3.2.5 5.7 3.2 6.5 5.4-.4.8-1.2 1.9-2.2 2.9" strokeLinecap="round" />
                    </svg>
                  ) : (
                    <svg className="h-4 w-4" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.7">
                      <path d="M2.5 10c1.4-3 4.2-5.5 7.5-5.5s6.1 2.5 7.5 5.5c-1.4 3-4.2 5.5-7.5 5.5S3.9 13 2.5 10z" />
                      <circle cx="10" cy="10" r="2.2" />
                    </svg>
                  )}
                </button>
              </div>
            </div>

            {loginError && (
              <div
                role="alert"
                className="rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-300"
              >
                {loginError}
              </div>
            )}

            <Button
              type="submit"
              variant="primary"
              fullWidth
              isDisabled={loggingIn || !password}
              className="h-11 rounded-xl bg-[#00a884] font-semibold text-[#071015] shadow-lg shadow-emerald-500/20 hover:bg-[#25d366]"
            >
              {loggingIn ? "Verifying credentials..." : "Sign in to Dashboard"}
            </Button>
          </form>

          <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-4 text-[11px] text-[#8696a0]">
            <span>HMAC-SHA256 Session</span>
            <span>IP Rate Limit: 10 / 5m</span>
            <span>PII Auto-Redacted</span>
          </div>
        </div>
      </main>
    );
  }

  const budgetUsagePct =
    analytics?.budgetGovernor.remainingPct !== null &&
    analytics?.budgetGovernor.remainingPct !== undefined
      ? Math.max(0, Math.min(100, analytics.budgetGovernor.remainingPct))
      : 100;

  return (
    <div className="min-h-screen bg-[var(--cairn-canvas)] text-[var(--cairn-text)]">
      <header className="border-b border-[var(--cairn-border)] bg-[var(--cairn-header)] px-4 py-3 text-white sm:px-6">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-white text-sm font-extrabold text-[#5b21b6]">
              A
            </div>
            <div>
              <h1 className="text-base font-semibold">
                Cairn Analytics &amp; Cost Dashboard
              </h1>
              <p className="text-[11px] text-[#8696a0]">
                Personal data stays redacted · Human Provided and AI Evaluated sentiment stored separately
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Link
              href="/"
              className="rounded-lg bg-white/10 px-3 py-1.5 text-xs font-medium hover:bg-white/20"
            >
              Home
            </Link>
            <Link
              href="/chat"
              className="rounded-lg bg-[#00a884]/25 px-3 py-1.5 text-xs font-semibold text-[#25d366] hover:bg-[#00a884]/35"
            >
              Chat App
            </Link>
            {analytics && (
              <>
                <Button
                  size="sm"
                  variant="secondary"
                  onPress={handleExportCsv}
                  className="bg-white/10 text-white hover:bg-white/20"
                >
                  Export CSV
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  onPress={handleExportJson}
                  className="bg-white/10 text-white hover:bg-white/20"
                >
                  Export JSON
                </Button>
              </>
            )}
            <Button
              size="sm"
              variant="secondary"
              onPress={() => void fetchAnalytics()}
              isDisabled={loading}
              className="bg-white/15 text-white hover:bg-white/25"
            >
              {loading ? "Refreshing..." : "Refresh"}
            </Button>
            <Button
              size="sm"
              variant="secondary"
              onPress={() => void handleLogout()}
              className="bg-white/15 text-white hover:bg-white/25"
            >
              Sign out
            </Button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-6 px-4 py-6 sm:px-6">
        {loadError && (
          <div
            role="alert"
            className="rounded-xl bg-red-500/15 px-4 py-3 text-xs text-red-200"
          >
            {loadError}
          </div>
        )}

        {loading && !analytics ? (
          <div className="rounded-2xl border border-[var(--cairn-border)] bg-[var(--cairn-surface)] p-8 text-center text-sm text-[var(--cairn-text-muted)]">
            Loading analytics...
          </div>
        ) : analytics ? (
          <>
            {/* Top 6 KPI Cards */}
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
              <div className="rounded-2xl border border-[var(--cairn-border)] bg-[var(--cairn-surface)] p-4">
                <p className="text-[11px] text-[var(--cairn-text-muted)]">Conversations</p>
                <p className="mt-1 text-2xl font-bold text-white">
                  {analytics.summary.totalConversations}
                </p>
                <p className="mt-0.5 text-[10px] text-[#25d366]">
                  Feedback {analytics.summary.humanFeedbackRatePct}%
                </p>
              </div>
              <div className="rounded-2xl border border-[var(--cairn-border)] bg-[var(--cairn-surface)] p-4">
                <p className="text-[11px] text-[var(--cairn-text-muted)]">Messages</p>
                <p className="mt-1 text-2xl font-bold text-white">
                  {analytics.summary.totalMessages}
                </p>
                <p className="mt-0.5 text-[10px] text-[var(--cairn-text-muted)]">
                  Avg {analytics.behaviour.avgMessagesPerConversation}/chat
                </p>
              </div>
              <div className="rounded-2xl border border-[var(--cairn-border)] bg-[var(--cairn-surface)] p-4">
                <p className="text-[11px] text-[var(--cairn-text-muted)]">Total Tokens</p>
                <p className="mt-1 text-2xl font-bold text-white">
                  {analytics.summary.totalTokens.toLocaleString()}
                </p>
                <p className="mt-0.5 text-[10px] text-[var(--cairn-text-muted)]">
                  {analytics.summary.totalModelCalls} model calls
                </p>
              </div>
              <div className="rounded-2xl border border-[var(--cairn-border)] bg-[var(--cairn-surface)] p-4">
                <p className="text-[11px] text-[var(--cairn-text-muted)]">Est. Cost (USD)</p>
                <p className="mt-1 text-2xl font-bold text-white">
                  ${analytics.summary.totalEstimatedCostUsd.toFixed(5)}
                </p>
                <p className="mt-0.5 text-[10px] text-[var(--cairn-text-muted)]">
                  {analytics.readiness.model}
                </p>
              </div>
              <div className="rounded-2xl border border-[var(--cairn-border)] bg-[var(--cairn-surface)] p-4">
                <p className="text-[11px] text-[var(--cairn-text-muted)]">Relay Budget Left</p>
                <p className="mt-1 text-xl font-bold text-white">
                  {analytics.relayUsage?.remainingUsd !== null &&
                  analytics.relayUsage?.remainingUsd !== undefined
                    ? `$${analytics.relayUsage.remainingUsd.toFixed(4)}`
                    : analytics.readiness.llmMode === "google_ai_studio"
                      ? "AI Studio Dev"
                      : "Pending key"}
                </p>
                <p className="mt-0.5 text-[10px] text-[var(--cairn-text-muted)]">
                  {analytics.readiness.llmMode === "google_ai_studio"
                    ? "Local daily cap active"
                    : "Authoritative /v1/usage"}
                </p>
              </div>
              <div className="rounded-2xl border border-[var(--cairn-border)] bg-[var(--cairn-surface)] p-4">
                <p className="text-[11px] text-[var(--cairn-text-muted)]">Open KB Gaps</p>
                <p className="mt-1 text-2xl font-bold text-white">
                  {analytics.summary.openKbGaps}
                </p>
                <p className="mt-0.5 text-[10px] text-[var(--cairn-text-muted)]">
                  {gapDesk?.audit.conflicts.length ?? 0} KB conflicts
                </p>
              </div>
            </div>

            {/* Live Guardrails & System Diagnostics Strip */}
            <section className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--cairn-border)] bg-[var(--cairn-surface)] px-5 py-3.5 text-xs">
              <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
                <span className="inline-flex items-center gap-1.5 font-medium text-white">
                  <span className="h-2 w-2 rounded-full bg-[#25d366]" />
                  DB: {analytics.readiness.dbMode === "postgres" ? "Neon Postgres" : "Memory"}
                </span>
                <span className="text-[#a8b6be]">
                  Verifier Pass Rate:{" "}
                  <strong className="text-white">
                    {analytics.guardrails.verifierPassRatePct !== null
                      ? `${analytics.guardrails.verifierPassRatePct}%`
                      : "—"}
                  </strong>
                </span>
                <span className="text-[#a8b6be]">
                  Zero-LLM / Cache Hits:{" "}
                  <strong className="text-[#25d366]">
                    {analytics.guardrails.zeroLlmReplies}
                  </strong>{" "}
                  ({analytics.guardrails.cacheHits} cached)
                </span>
                <span className="text-[#a8b6be]">
                  Avg Latency:{" "}
                  <strong className="text-white">
                    {analytics.guardrails.avgLatencyMs !== null
                      ? `${analytics.guardrails.avgLatencyMs} ms`
                      : "—"}
                  </strong>
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {mcpStatus && (
                  <span
                    className={`rounded-full px-2.5 py-1 text-[11px] font-medium ${
                      mcpStatus.ok
                        ? "bg-emerald-500/15 text-emerald-300"
                        : "bg-red-500/15 text-red-300"
                    }`}
                  >
                    {mcpStatus.ok
                      ? `MCP OK (${mcpStatus.latencyMs}ms · ${mcpStatus.discoveredTools?.join(", ")} · ${mcpStatus.blockedCount ?? 0} blocked)`
                      : `MCP Error: ${mcpStatus.error}`}
                  </span>
                )}
                <Button
                  size="sm"
                  variant="secondary"
                  isDisabled={mcpChecking || !analytics.readiness.mcpConfigured}
                  onPress={() => void handlePingMcp()}
                  className="bg-[var(--cairn-elevated)] text-[#e9edef] hover:bg-[#2a3942]"
                >
                  {mcpChecking ? "Testing MCP..." : "Ping Live MCP"}
                </Button>
              </div>
            </section>

            <Tabs defaultSelectedKey="overview">
              <Tabs.ListContainer className="overflow-x-auto">
                <Tabs.List aria-label="Dashboard sections">
                  <Tabs.Tab id="overview">
                    Overview &amp; Behaviour
                    <Tabs.Indicator />
                  </Tabs.Tab>
                  <Tabs.Tab id="sentiment">
                    Sentiment &amp; Feedback
                    <Tabs.Indicator />
                  </Tabs.Tab>
                  <Tabs.Tab id="costs">
                    Tokens &amp; Cost
                    <Tabs.Indicator />
                  </Tabs.Tab>
                  <Tabs.Tab id="conversations">
                    Conversations
                    <Tabs.Indicator />
                  </Tabs.Tab>
                  <Tabs.Tab id="gaps">
                    Gap &amp; Conflict Desk
                    <Tabs.Indicator />
                  </Tabs.Tab>
                </Tabs.List>
              </Tabs.ListContainer>

              <Tabs.Panel id="overview" className="mt-4 space-y-5">
                {/* Budget Governor & Resume-to-Programme Funnel */}
                <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
                  <section className="rounded-2xl border border-[var(--cairn-border)] bg-[var(--cairn-surface)] p-5">
                    <div className="flex items-center justify-between gap-2">
                      <h2 className="text-sm font-semibold text-white">Budget Governor</h2>
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold uppercase ${
                          analytics.budgetGovernor.mode === "normal"
                            ? "bg-emerald-500/15 text-emerald-300"
                            : analytics.budgetGovernor.mode === "conserve"
                              ? "bg-amber-500/15 text-amber-300"
                              : "bg-red-500/15 text-red-300"
                        }`}
                      >
                        {analytics.budgetGovernor.mode}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-[var(--cairn-text-muted)]">
                      {analytics.budgetGovernor.reason}
                    </p>
                    <div className="mt-3 space-y-1.5">
                      <div className="flex justify-between text-xs">
                        <span className="text-[var(--cairn-text-muted)]">Remaining Capacity</span>
                        <span className="font-semibold text-white">
                          {analytics.budgetGovernor.remainingUsd !== null
                            ? `$${analytics.budgetGovernor.remainingUsd.toFixed(4)} (${budgetUsagePct}%)`
                            : "—"}{" "}
                          of ${analytics.budgetGovernor.limitUsd.toFixed(2)}
                        </span>
                      </div>
                      <div className="h-2.5 w-full overflow-hidden rounded-full bg-[var(--cairn-canvas)]">
                        <div
                          className={`h-full rounded-full transition-all ${
                            analytics.budgetGovernor.mode === "normal"
                              ? "bg-[#00a884]"
                              : analytics.budgetGovernor.mode === "conserve"
                                ? "bg-amber-400"
                                : "bg-red-500"
                          }`}
                          style={{ width: `${budgetUsagePct}%` }}
                        />
                      </div>
                    </div>
                  </section>

                  <section className="rounded-2xl border border-[var(--cairn-border)] bg-[var(--cairn-surface)] p-5">
                    <div className="mb-3">
                      <h2 className="text-sm font-semibold text-white">
                        Resume &amp; Skill-Gap Funnel
                      </h2>
                      <p className="mt-0.5 text-xs text-[var(--cairn-text-muted)]">
                        Conversion from resume upload through Alumnx programme discovery
                      </p>
                    </div>
                    <ConversionFunnelChart funnel={analytics.funnel} />
                  </section>
                </div>

                <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
                  {/* Question Types Donut & Legend */}
                  <section className="rounded-2xl border border-[var(--cairn-border)] bg-[var(--cairn-surface)] p-5">
                    <div className="mb-4">
                      <h2 className="text-sm font-semibold text-white">Question Types</h2>
                      <p className="mt-0.5 text-xs text-[var(--cairn-text-muted)]">
                        Interactive topic distribution, share %, and token load
                      </p>
                    </div>
                    <CategoryMixDonut
                      questionTypes={analytics.questionTypes}
                      totalConversations={analytics.summary.totalConversations}
                    />
                  </section>

                  {/* User Behaviour & Routes */}
                  <section className="rounded-2xl border border-[var(--cairn-border)] bg-[var(--cairn-surface)] p-5">
                    <h2 className="text-sm font-semibold text-white">
                      User Behaviour &amp; Agent Routes
                    </h2>
                    <p className="mt-0.5 text-xs text-[var(--cairn-text-muted)]">
                      Avg {analytics.behaviour.avgMessagesPerConversation} messages/conversation · Storage: {analytics.storageMode}
                    </p>

                    <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
                      <div>
                        <h3 className="text-xs font-semibold text-[var(--cairn-text-muted)]">
                          Actions
                        </h3>
                        {analytics.behaviour.events.length === 0 ? (
                          <p className="mt-2 text-xs text-[var(--cairn-text-muted)]">
                            No user events yet.
                          </p>
                        ) : (
                          <ul className="mt-2 space-y-1.5 text-xs">
                            {analytics.behaviour.events.map((ev) => (
                              <li
                                key={ev.eventType}
                                className="flex justify-between rounded-lg bg-[var(--cairn-canvas)] px-2.5 py-1.5"
                              >
                                <span className="capitalize text-[#e9edef]">
                                  {ev.eventType.replace(/_/g, " ")}
                                </span>
                                <span className="font-semibold text-white">{ev.count}</span>
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>

                      <div>
                        <h3 className="text-xs font-semibold text-[var(--cairn-text-muted)]">
                          Reply Routes
                        </h3>
                        {analytics.behaviour.routes.length === 0 ? (
                          <p className="mt-2 text-xs text-[var(--cairn-text-muted)]">
                            No replies recorded yet.
                          </p>
                        ) : (
                          <ul className="mt-2 space-y-1.5 text-xs">
                            {analytics.behaviour.routes.map((r) => (
                              <li
                                key={r.route}
                                className="flex justify-between rounded-lg bg-[var(--cairn-canvas)] px-2.5 py-1.5"
                              >
                                <span className="text-[#e9edef]">{r.route}</span>
                                <span className="font-semibold text-white">{r.count}</span>
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>
                    </div>
                  </section>
                </div>
              </Tabs.Panel>

              <Tabs.Panel id="sentiment" className="mt-4 space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--cairn-border)] bg-[var(--cairn-surface)] p-4">
                  <div className="text-xs">
                    <p className="font-semibold text-white">
                      Human Provided vs AI Evaluated Sentiment (Separate Columns, Never Overwritten)
                    </p>
                    <p className="text-[var(--cairn-text-muted)]">
                      Both recorded: {analytics.sentiment.comparison.bothCount} · Agreement:{" "}
                      {analytics.sentiment.comparison.agreementPct !== null
                        ? `${analytics.sentiment.comparison.agreementPct}%`
                        : "—"}
                    </p>
                  </div>
                  <Button
                    size="sm"
                    variant="primary"
                    onPress={() => void handleBatchEvaluate()}
                    isDisabled={batchEvaluating}
                    className="bg-[#00a884] font-semibold text-[#071015] hover:bg-[#25d366]"
                  >
                    {batchEvaluating
                      ? "Evaluating..."
                      : "Batch-evaluate finished chats"}
                  </Button>
                </div>

                {batchNotice && (
                  <p className="rounded-xl bg-[var(--cairn-accent)]/15 px-4 py-2 text-xs font-medium text-[#25d366]">
                    {batchNotice}
                  </p>
                )}

                <SentimentComparisonChart
                  humanProvided={analytics.sentiment.humanProvided}
                  aiEvaluated={analytics.sentiment.aiEvaluated}
                  comparison={analytics.sentiment.comparison}
                />

                <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
                  <SentimentBreakdownCard
                    title="Human Provided"
                    badge="Explicit User Feedback"
                    counts={analytics.sentiment.humanProvided}
                    extra={`Thumbs: 👍 ${analytics.sentiment.humanProvided.thumbsUp} / 👎 ${analytics.sentiment.humanProvided.thumbsDown} · Avg star rating: ${
                      analytics.sentiment.humanProvided.avgRating ?? "—"
                    } (${analytics.sentiment.humanProvided.ratedCount} rated)`}
                  />
                  <SentimentBreakdownCard
                    title="AI Evaluated"
                    badge="1 Batched Call / Finished Chat"
                    counts={analytics.sentiment.aiEvaluated}
                    extra={`Evaluated conversations: ${analytics.sentiment.aiEvaluated.total} · Avg confidence: ${
                      analytics.sentiment.aiEvaluated.avgConfidence ?? "—"
                    }`}
                  />
                </div>
              </Tabs.Panel>

              <Tabs.Panel id="costs" className="mt-4 space-y-5">
                <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
                  <StageTokenCostChart tokensByStage={analytics.tokensByStage} />
                  <QueryLatencyCostTrend recentQueries={analytics.recentQueries} />
                </div>

                {/* Stage breakdown */}
                <section className="rounded-2xl border border-[var(--cairn-border)] bg-[var(--cairn-surface)] p-5">
                  <h2 className="text-sm font-semibold text-white">Tokens &amp; Cost by Stage</h2>
                  <div className="mt-3 overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-[var(--cairn-border)] text-[var(--cairn-text-muted)]">
                        <tr>
                          <th className="py-2 pr-4">Stage</th>
                          <th className="py-2 pr-4">Calls</th>
                          <th className="py-2 pr-4">Input</th>
                          <th className="py-2 pr-4">Output</th>
                          <th className="py-2 pr-4">Thoughts</th>
                          <th className="py-2 pr-4">Total</th>
                          <th className="py-2 pr-4">Avg Latency</th>
                          <th className="py-2">Est. Cost</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--cairn-border)]">
                        {analytics.tokensByStage.length === 0 ? (
                          <tr>
                            <td colSpan={8} className="py-4 text-[var(--cairn-text-muted)]">
                              No model calls logged yet.
                            </td>
                          </tr>
                        ) : (
                          analytics.tokensByStage.map((row) => (
                            <tr key={row.stage}>
                              <td className="py-2 pr-4 font-medium text-[#e9edef]">{row.stage}</td>
                              <td className="py-2 pr-4">{row.calls}</td>
                              <td className="py-2 pr-4">{row.inputTokens}</td>
                              <td className="py-2 pr-4">{row.outputTokens}</td>
                              <td className="py-2 pr-4">{row.thoughtsTokens}</td>
                              <td className="py-2 pr-4 font-semibold text-white">{row.totalTokens}</td>
                              <td className="py-2 pr-4">{row.avgLatencyMs} ms</td>
                              <td className="py-2 font-mono">{formatUsd(row.estimatedCostUsd)}</td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </section>

                {/* Per-Query Trace Log */}
                <section className="rounded-2xl border border-[var(--cairn-border)] bg-[var(--cairn-surface)] p-5">
                  <h2 className="text-sm font-semibold text-white">
                    Per-Question / Query Traces (Latest 30)
                  </h2>
                  <div className="mt-3 overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-[var(--cairn-border)] text-[var(--cairn-text-muted)]">
                        <tr>
                          <th className="py-2 pr-4">Time</th>
                          <th className="py-2 pr-4">Stage</th>
                          <th className="py-2 pr-4">Model</th>
                          <th className="py-2 pr-4">Tokens (In/Out)</th>
                          <th className="py-2 pr-4">Latency</th>
                          <th className="py-2 pr-4">Status</th>
                          <th className="py-2">Est. Cost</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--cairn-border)]">
                        {analytics.recentQueries.length === 0 ? (
                          <tr>
                            <td colSpan={7} className="py-4 text-[var(--cairn-text-muted)]">
                              No query traces yet.
                            </td>
                          </tr>
                        ) : (
                          analytics.recentQueries.map((q) => (
                            <tr key={q.id}>
                              <td className="py-2 pr-4 text-[var(--cairn-text-muted)]">
                                {new Date(q.createdAt).toLocaleTimeString()}
                              </td>
                              <td className="py-2 pr-4 font-medium text-[#e9edef]">{q.stage}</td>
                              <td className="py-2 pr-4">{q.model}</td>
                              <td className="py-2 pr-4">
                                {q.totalTokens} ({q.inputTokens}/{q.outputTokens})
                              </td>
                              <td className="py-2 pr-4">{q.latencyMs} ms</td>
                              <td className="py-2 pr-4">
                                <span
                                  className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${
                                    q.status === "ok"
                                      ? "bg-emerald-500/15 text-emerald-300"
                                      : "bg-red-500/15 text-red-300"
                                  }`}
                                >
                                  {q.status}
                                </span>
                              </td>
                              <td className="py-2 font-mono">{formatUsd(q.estimatedCostUsd)}</td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </section>
              </Tabs.Panel>

              <Tabs.Panel id="conversations" className="mt-4">
                <section className="rounded-2xl border border-[var(--cairn-border)] bg-[var(--cairn-surface)] p-5">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h2 className="text-sm font-semibold text-white">
                        Conversation-Level Analytics
                      </h2>
                      <p className="mt-0.5 text-xs text-[var(--cairn-text-muted)]">
                        Click any row to inspect the redacted message transcript &amp; verifier trace
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        type="search"
                        value={convSearch}
                        onChange={(e) => setConvSearch(e.target.value)}
                        placeholder="Filter redacted titles..."
                        className="rounded-lg border border-[var(--cairn-border)] bg-[var(--cairn-canvas)] px-3 py-1.5 text-xs text-[#e9edef] outline-none focus:border-[var(--cairn-accent)]"
                      />
                      <select
                        aria-label="Filter by category"
                        value={convCategoryFilter}
                        onChange={(e) => setConvCategoryFilter(e.target.value)}
                        className="rounded-lg border border-[var(--cairn-border)] bg-[var(--cairn-canvas)] px-2.5 py-1.5 text-xs text-[#e9edef] outline-none focus:border-[var(--cairn-accent)]"
                      >
                        <option value="all">All categories</option>
                        {conversationCategories.map((cat) => (
                          <option key={cat} value={cat}>
                            {cat.replace(/_/g, " ")}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div className="mt-3 overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-[var(--cairn-border)] text-[var(--cairn-text-muted)]">
                        <tr>
                          <th className="py-2 pr-4">Title (Redacted)</th>
                          <th className="py-2 pr-4">Category</th>
                          <th className="py-2 pr-4">Msgs</th>
                          <th className="py-2 pr-4">Human Provided</th>
                          <th className="py-2 pr-4">AI Evaluated</th>
                          <th className="py-2 pr-4">Tokens</th>
                          <th className="py-2 pr-4">Est. Cost</th>
                          <th className="py-2">Inspect</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--cairn-border)]">
                        {filteredConversations.length === 0 ? (
                          <tr>
                            <td colSpan={8} className="py-4 text-[var(--cairn-text-muted)]">
                              No matching conversations.
                            </td>
                          </tr>
                        ) : (
                          filteredConversations.map((c) => (
                            <tr
                              key={c.id}
                              className="transition-colors hover:bg-white/5"
                            >
                              <td className="max-w-[220px] truncate py-2 pr-4 font-medium text-[#e9edef]">
                                {c.title}
                              </td>
                              <td className="py-2 pr-4 capitalize">
                                {c.questionCategory.replace(/_/g, " ")}
                              </td>
                              <td className="py-2 pr-4">{c.messageCount}</td>
                              <td className="py-2 pr-4 capitalize">
                                {c.userSentiment?.replace("_", " ") ?? "—"}
                              </td>
                              <td className="py-2 pr-4 capitalize">
                                {c.aiSentiment
                                  ? `${c.aiSentiment.replace("_", " ")}${
                                      c.aiConfidence !== null
                                        ? ` (${Math.round(c.aiConfidence * 100)}%)`
                                        : ""
                                    }`
                                  : "—"}
                              </td>
                              <td className="py-2 pr-4">{c.totalTokens}</td>
                              <td className="py-2 pr-4 font-mono">
                                {formatUsd(c.estimatedCostUsd)}
                              </td>
                              <td className="py-2">
                                <button
                                  type="button"
                                  onClick={() => void handleInspectConversation(c.id)}
                                  className="rounded-md bg-[var(--cairn-elevated)] px-2.5 py-1 text-[11px] font-medium text-[#25d366] hover:bg-[#2a3942]"
                                >
                                  View Transcript
                                </button>
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </section>
              </Tabs.Panel>

              <Tabs.Panel id="gaps" className="mt-4 space-y-5">
                {lastGoldenResult && (
                  <div className="rounded-2xl border border-emerald-500/40 bg-emerald-500/10 p-4 text-xs">
                    <p className="font-semibold text-emerald-300">
                      Addendum approved ({lastGoldenResult.label}) — Golden tests rerun complete
                    </p>
                    <p className="mt-1">
                      Golden retrieval passed: {lastGoldenResult.golden.retrievalPassed}/
                      {lastGoldenResult.golden.totalCases} · New addendum retrieved:{" "}
                      {lastGoldenResult.golden.addendumRetrieved ? "Yes" : "No"}
                    </p>
                  </div>
                )}

                {/* KB Audit Conflicts */}
                <section className="rounded-2xl border border-[var(--cairn-border)] bg-[var(--cairn-surface)] p-5">
                  <h2 className="text-sm font-semibold text-white">
                    KB Audit Conflicts (Dates, Fees, Durations)
                  </h2>
                  <p className="mt-0.5 text-xs text-[var(--cairn-text-muted)]">
                    Scanned {gapDesk?.audit.facts.length ?? 0} facts across kb/alumnx-overview.md and kb/overview.md. Conflicts are surfaced explicitly and never silently resolved.
                  </p>
                  {!gapDesk || gapDesk.audit.conflicts.length === 0 ? (
                    <p className="mt-3 text-xs text-[var(--cairn-text-muted)]">
                      No conflicting values flagged.
                    </p>
                  ) : (
                    <div className="mt-3 space-y-3">
                      {gapDesk.audit.conflicts.map((conflict, idx) => (
                        <div
                          key={`${conflict.topic}-${idx}`}
                          className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs"
                        >
                          <p className="font-semibold text-amber-200">
                            [{conflict.topic} · {conflict.kind}] {conflict.description}
                          </p>
                          <ul className="mt-1.5 space-y-1 text-[11px]">
                            {conflict.values.slice(0, 6).map((v, vi) => (
                              <li key={vi}>
                                <span className="font-semibold uppercase">({v.source})</span>{" "}
                                <span className="font-medium text-white">{v.value}</span> —{" "}
                                <span className="text-[var(--cairn-text-muted)]">
                                  {v.context}
                                </span>
                              </li>
                            ))}
                          </ul>
                        </div>
                      ))}
                    </div>
                  )}
                </section>

                {/* Grouped Gaps & Admin Approval */}
                <section className="rounded-2xl border border-[var(--cairn-border)] bg-[var(--cairn-surface)] p-5">
                  <h2 className="text-sm font-semibold text-white">
                    Grouped Unanswered &amp; Thumbs-Down Questions
                  </h2>
                  {!gapDesk || gapDesk.groups.length === 0 ? (
                    <p className="mt-3 text-xs text-[var(--cairn-text-muted)]">
                      No unanswered or thumbs-down questions yet.
                    </p>
                  ) : (
                    <div className="mt-3 space-y-3">
                      {gapDesk.groups.map((group) => (
                        <div
                          key={group.groupKey}
                          className="rounded-xl border border-[var(--cairn-border)] bg-[var(--cairn-canvas)] p-3 text-xs"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <p className="font-semibold text-white">{group.sampleQuestion}</p>
                            <span className="rounded-full bg-[var(--cairn-surface)] px-2 py-0.5 text-[10px] font-medium">
                              {group.count}× · {group.sources.join(", ")} · {group.status}
                            </span>
                          </div>
                          {group.status === "open" ? (
                            <div className="mt-2 flex flex-col gap-2 sm:flex-row">
                              <input
                                type="text"
                                value={gapDrafts[group.groupKey] ?? ""}
                                onChange={(e) =>
                                  setGapDrafts((prev) => ({
                                    ...prev,
                                    [group.groupKey]: e.target.value,
                                  }))
                                }
                                placeholder="Write verified admin answer to publish as addendum..."
                                className="flex-1 rounded-lg border border-[var(--cairn-border)] bg-[var(--cairn-surface)] px-3 py-1.5 text-xs text-white outline-none focus:border-[var(--cairn-accent)]"
                              />
                              <Button
                                size="sm"
                                variant="primary"
                                isDisabled={
                                  approvingKey === group.groupKey ||
                                  !(gapDrafts[group.groupKey] ?? "").trim()
                                }
                                onPress={() => void handleApproveGap(group)}
                              >
                                {approvingKey === group.groupKey
                                  ? "Approving..."
                                  : "Approve & Rerun Tests"}
                              </Button>
                            </div>
                          ) : (
                            <p className="mt-1.5 text-[11px] text-emerald-300">
                              Approved: {group.approvedAnswer}
                            </p>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </section>

                {/* Approved Addenda */}
                {gapDesk && gapDesk.addenda.length > 0 && (
                  <section className="rounded-2xl border border-[var(--cairn-border)] bg-[var(--cairn-surface)] p-5">
                    <h2 className="text-sm font-semibold text-white">Published Admin Addenda</h2>
                    <ul className="mt-3 space-y-2 text-xs">
                      {gapDesk.addenda.map((add) => (
                        <li
                          key={add.id}
                          className="rounded-xl border border-[var(--cairn-border)] p-3"
                        >
                          <p className="text-[10px] font-semibold uppercase text-[#25d366]">
                            {add.label} · [{add.chunkId}]
                          </p>
                          <p className="mt-0.5 font-medium text-white">{add.question}</p>
                          <p className="mt-1 text-[var(--cairn-text-muted)]">
                            {add.answer}
                          </p>
                        </li>
                      ))}
                    </ul>
                  </section>
                )}
              </Tabs.Panel>
            </Tabs>
          </>
        ) : null}
      </main>

      {/* Redacted Conversation Drilldown Modal */}
      <Modal.Backdrop
        isOpen={Boolean(inspectingId)}
        onOpenChange={(open) => {
          if (!open) {
            setInspectingId(null);
            setConvDetail(null);
          }
        }}
        isDismissable
      >
        <Modal.Container placement="center" size="lg" scroll="inside">
          <Modal.Dialog className="border border-[#222e35] bg-[#111b21] text-[#e9edef] shadow-2xl">
            <Modal.Header className="border-b border-[#222e35] pb-3">
              <div>
                <Modal.Heading className="text-base font-semibold text-white">
                  {convDetail?.title ?? "Redacted Transcript Inspector"}
                </Modal.Heading>
                <p className="text-[11px] text-[#8696a0]">
                  Personal identifiers redacted before dashboard rendering
                </p>
              </div>
            </Modal.Header>
            <Modal.Body className="space-y-3 py-4 text-xs">
              {convDetailLoading ? (
                <p className="text-[var(--cairn-text-muted)]">Loading transcript...</p>
              ) : convDetail ? (
                <>
                  <div className="flex flex-wrap gap-2 rounded-xl border border-[#222e35] bg-[#0b141a] p-3">
                    <span>
                      Category:{" "}
                      <strong className="capitalize text-white">
                        {convDetail.questionCategory.replace(/_/g, " ")}
                      </strong>
                    </span>
                    <span>·</span>
                    <span>
                      Human:{" "}
                      <strong className="capitalize text-white">
                        {convDetail.userSentiment?.replace("_", " ") ?? "—"}
                      </strong>
                    </span>
                    <span>·</span>
                    <span>
                      AI:{" "}
                      <strong className="capitalize text-[#25d366]">
                        {convDetail.aiSentiment?.replace("_", " ") ?? "—"}
                        {convDetail.aiConfidence !== null
                          ? ` (${Math.round(convDetail.aiConfidence * 100)}%)`
                          : ""}
                      </strong>
                    </span>
                    {convDetail.aiReason && (
                      <p className="w-full text-[11px] text-[#a8b6be]">
                        AI rationale: {convDetail.aiReason}
                      </p>
                    )}
                  </div>

                  <div className="space-y-2">
                    {convDetail.messages.map((m) => (
                      <div
                        key={m.id}
                        className={`rounded-xl p-3 ${
                          m.role === "user"
                            ? "border border-[#00a884]/30 bg-[#005c4b]/35"
                            : "border border-[#222e35] bg-[#202c33]"
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] text-[#8696a0]">
                          <span className="font-semibold uppercase text-white">
                            {m.role}
                          </span>
                          <span>
                            {m.routeTaken ? `route: ${m.routeTaken} · ` : ""}
                            {m.verifierStatus ? `verifier: ${m.verifierStatus} · ` : ""}
                            {m.totalTokens > 0 ? `${m.totalTokens} tok · ` : ""}
                            {m.latencyMs ? `${m.latencyMs}ms · ` : ""}
                            {new Date(m.createdAt).toLocaleTimeString()}
                          </span>
                        </div>
                        <p className="mt-1.5 whitespace-pre-wrap text-xs text-[#e9edef]">
                          {m.content}
                        </p>
                      </div>
                    ))}
                  </div>
                </>
              ) : null}
            </Modal.Body>
            <Modal.Footer className="border-t border-[#222e35] pt-3">
              <Button
                size="sm"
                variant="secondary"
                onPress={() => {
                  setInspectingId(null);
                  setConvDetail(null);
                }}
                className="rounded-full bg-[#202c33] text-[#e9edef] hover:bg-[#2a3942]"
              >
                Close
              </Button>
            </Modal.Footer>
          </Modal.Dialog>
        </Modal.Container>
      </Modal.Backdrop>
    </div>
  );
}
