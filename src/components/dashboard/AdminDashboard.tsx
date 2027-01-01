"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Button, Modal } from "@heroui/react";
import { CairnLogo } from "@/components/brand/CairnLogo";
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
  ConversionFunnelChart,
  FeedbackSourceCard,
  QueryLatencyCostTrend,
  QuestionTypesCard,
  SentimentComparisonChart,
  SentimentDistributionDonut,
  StageTokenCostChart,
  TokenCostComboChart,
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

type AdminSection = "overview" | "sentiment" | "costs" | "conversations" | "gaps";

const NAV_GROUPS: Array<{
  heading: string;
  items: Array<{ id: AdminSection; label: string; subtitle: string }>;
}> = [
  {
    heading: "Analytics",
    items: [
      {
        id: "overview",
        label: "Overview & Behaviour",
        subtitle: "Question types, sentiment split, token trend & recent chats",
      },
      {
        id: "sentiment",
        label: "Sentiment & Feedback",
        subtitle: "Human Provided vs. AI Evaluated columns & agreement",
      },
      {
        id: "costs",
        label: "Tokens & Cost",
        subtitle: "Stage breakdown, latency trajectory & query traces",
      },
    ],
  },
  {
    heading: "Operations & KB",
    items: [
      {
        id: "conversations",
        label: "Conversations",
        subtitle: "Searchable anonymized chats & redacted transcript inspector",
      },
      {
        id: "gaps",
        label: "Gap & Conflict Desk",
        subtitle: "KB date/fee conflicts, unanswered queries & addendum approvals",
      },
    ],
  },
];

function formatUsd(val: number): string {
  return `$${val.toFixed(5)}`;
}

function formatCompactTokens(tokens: number): string {
  if (tokens >= 1_000_000) return `${(tokens / 1_000_000).toFixed(2)}M`;
  if (tokens >= 10_000) return `${(tokens / 1_000).toFixed(1)}K`;
  return tokens.toLocaleString();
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

function renderSentimentBadge(
  userSentiment: string | null,
  aiSentiment: string | null,
) {
  const label = userSentiment ?? aiSentiment;
  if (!label) {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-[#f3f4f6] px-2.5 py-0.5 text-[11px] font-medium text-[#6b7280]">
        Pending
      </span>
    );
  }
  if (label === "happy") {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700">
        <span className="h-2 w-2 rounded-full bg-[#16a34a]" />
        Happy
      </span>
    );
  }
  if (label === "neutral") {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-2.5 py-0.5 text-[11px] font-semibold text-amber-700">
        <span className="h-2 w-2 rounded-full bg-[#eab308]" />
        Neutral
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-red-50 px-2.5 py-0.5 text-[11px] font-semibold text-red-700">
      <span className="h-2 w-2 rounded-full bg-[#ef4444]" />
      Not happy
    </span>
  );
}

function NavIcon({ id }: { id: AdminSection }) {
  if (id === "overview") {
    return (
      <svg className="h-4 w-4 shrink-0" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.8">
        <rect x="3" y="3" width="6" height="6" rx="1.5" />
        <rect x="11" y="3" width="6" height="6" rx="1.5" />
        <rect x="3" y="11" width="6" height="6" rx="1.5" />
        <rect x="11" y="11" width="6" height="6" rx="1.5" />
      </svg>
    );
  }
  if (id === "sentiment") {
    return (
      <svg className="h-4 w-4 shrink-0" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.8">
        <circle cx="10" cy="10" r="7" />
        <path d="M7.5 11.5c.8 1.2 1.7 1.7 2.5 1.7s1.7-.5 2.5-1.7" strokeLinecap="round" />
        <circle cx="7.5" cy="8" r="0.8" fill="currentColor" stroke="none" />
        <circle cx="12.5" cy="8" r="0.8" fill="currentColor" stroke="none" />
      </svg>
    );
  }
  if (id === "costs") {
    return (
      <svg className="h-4 w-4 shrink-0" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.8">
        <path d="M3.5 15.5h13M6 12V8.5M10 12V5M14 12v-2" strokeLinecap="round" />
      </svg>
    );
  }
  if (id === "conversations") {
    return (
      <svg className="h-4 w-4 shrink-0" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.8">
        <path d="M4 5.5a2 2 0 012-2h8a2 2 0 012 2v6a2 2 0 01-2 2H8.5L5 16.5V13.5H6a2 2 0 01-2-2v-6z" strokeLinejoin="round" />
      </svg>
    );
  }
  return (
    <svg className="h-4 w-4 shrink-0" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.8">
      <path d="M10 3.5l7 12.5H3L10 3.5z" strokeLinejoin="round" />
      <path d="M10 8.5v3.2M10 13.8v.4" strokeLinecap="round" />
    </svg>
  );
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
    { label: "Happy", count: counts.happy, color: "bg-[#16a34a]" },
    { label: "Neutral", count: counts.neutral, color: "bg-[#eab308]" },
    { label: "Not happy", count: counts.not_happy, color: "bg-[#ef4444]" },
  ];

  return (
    <section className="rounded-2xl border border-[#e5e7eb] bg-white p-5 shadow-[0_2px_10px_rgba(17,24,39,0.04)]">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-sm font-bold text-[#111827]">{title}</h3>
        <span className="rounded-full bg-[#f3e8ff] px-2.5 py-0.5 text-[11px] font-semibold text-[#6d28d9]">
          {badge}
        </span>
      </div>
      <p className="mt-1 text-xs text-[#6b7280]">{extra}</p>

      {counts.total === 0 ? (
        <p className="mt-4 rounded-xl bg-[#f8f9fc] p-3 text-xs text-[#6b7280]">
          No {title.toLowerCase()} records yet.
        </p>
      ) : (
        <div className="mt-4 space-y-3">
          {items.map((item) => {
            const pct = Math.round((item.count / total) * 100);
            return (
              <div key={item.label} className="space-y-1">
                <div className="flex justify-between text-xs">
                  <span className="font-medium text-[#374151]">{item.label}</span>
                  <span className="text-[#6b7280]">
                    {item.count} ({pct}%)
                  </span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-[#f3f4f6]">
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

  const [activeSection, setActiveSection] = useState<AdminSection>("overview");
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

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
      "input_tokens",
      "output_tokens",
      "total_tokens",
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
        c.inputTokens,
        c.outputTokens,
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

  const activeNavMeta =
    NAV_GROUPS.flatMap((g) => g.items).find((i) => i.id === activeSection) ??
    NAV_GROUPS[0]!.items[0]!;

  if (!authenticated) {
    return (
      <main className="relative flex min-h-screen items-center justify-center overflow-hidden bg-gradient-to-br from-[#0e0b1f] via-[#171132] to-[#0a131c] px-4 py-12 text-white">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-24 h-80 w-[40rem] rounded-full bg-[#7c3aed]/25 blur-3xl"
        />

        <div className="relative w-full max-w-md overflow-hidden rounded-3xl border border-white/12 bg-[#141126]/92 p-7 shadow-2xl backdrop-blur-md">
          <div
            aria-hidden="true"
            className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-[#5b21b6] via-[#a78bfa] to-[#00a884]"
          />

          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[#a78bfa]/35 bg-[#7c3aed]/20 px-3 py-1 text-[11px] font-semibold text-[#ddd6fe]">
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

            <div className="flex items-center gap-3 text-xs text-[#a8b6be]">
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
            <CairnLogo size="lg" surface="white" />
            <div>
              <h1 className="text-xl font-bold tracking-tight text-white">
                Cairn Analytics Dashboard
              </h1>
              <p className="text-xs text-[#a8b6be]">
                Alumnx AI Labs · Observability &amp; Cost Control
              </p>
            </div>
          </div>

          <p className="mt-3 text-xs leading-relaxed text-[#cbd5e1]">
            Sign in to inspect Question Types, Human Provided vs. AI Evaluated sentiment, Token &amp; Cost trends, live MCP diagnostics, and KB Gap resolution.
          </p>

          <form onSubmit={(e) => void handleLogin(e)} className="mt-5 space-y-4">
            <div>
              <label
                htmlFor="admin-password"
                className="block text-xs font-semibold text-[#e2e8f0]"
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
                  className="w-full rounded-xl border border-white/15 bg-[#0c0a18] py-2.5 pl-3.5 pr-11 text-sm text-white outline-none transition-colors placeholder:text-[#64748b] focus:border-[#8b5cf6] focus:ring-2 focus:ring-[#8b5cf6]/30"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-[#94a3b8] transition-colors hover:bg-white/10 hover:text-white"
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
                className="rounded-xl border border-red-500/35 bg-red-500/15 px-3 py-2 text-xs text-red-200"
              >
                {loginError}
              </div>
            )}

            <Button
              type="submit"
              variant="primary"
              fullWidth
              isDisabled={loggingIn || !password}
              className="h-11 rounded-xl bg-[#7c3aed] font-semibold text-white shadow-lg shadow-violet-700/30 hover:bg-[#6d28d9]"
            >
              {loggingIn ? "Verifying credentials..." : "Sign in to Dashboard"}
            </Button>
          </form>

          <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-4 text-[11px] text-[#94a3b8]">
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

  const sidebarContent = (
    <div className="flex h-full flex-col justify-between bg-white">
      <div>
        {/* Brand Header inside Left Sidebar */}
        <div className="bg-gradient-to-br from-[#4c1d95] via-[#6d28d9] to-[#7c3aed] px-5 py-5 text-white">
          <div className="flex items-center gap-3">
            <CairnLogo size="md" surface="white" />
            <div className="min-w-0">
              <p className="truncate text-sm font-bold tracking-tight">Cairn</p>
              <p className="truncate text-[11px] text-violet-100/90">
                Alumnx AI Labs Admin
              </p>
            </div>
          </div>
        </div>

        {/* Categorized Vertical Navigation Tabs */}
        <div
          role="tablist"
          aria-orientation="vertical"
          aria-label="Dashboard sections"
          className="space-y-5 px-3 py-4"
        >
          {NAV_GROUPS.map((group) => (
            <div key={group.heading} className="space-y-1">
              <p className="px-3 text-[10px] font-bold uppercase tracking-wider text-[#9ca3af]">
                {group.heading}
              </p>
              {group.items.map((item) => {
                const selected = activeSection === item.id;
                const badgeCount =
                  item.id === "gaps" && analytics
                    ? analytics.summary.openKbGaps
                    : item.id === "conversations" && analytics
                      ? analytics.summary.totalConversations
                      : null;

                return (
                  <button
                    key={item.id}
                    type="button"
                    role="tab"
                    aria-selected={selected}
                    onClick={() => {
                      setActiveSection(item.id);
                      setMobileNavOpen(false);
                    }}
                    className={`flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2.5 text-left text-xs transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-[#7c3aed] ${
                      selected
                        ? "bg-[#f3e8ff] font-bold text-[#5b21b6] shadow-2xs"
                        : "font-medium text-[#4b5563] hover:bg-[#f4f6fb] hover:text-[#111827]"
                    }`}
                  >
                    <span className="flex min-w-0 items-center gap-2.5">
                      <NavIcon id={item.id} />
                      <span className="truncate">{item.label}</span>
                    </span>
                    {badgeCount !== null && (
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                          selected
                            ? "bg-[#7c3aed] text-white"
                            : "bg-[#f3f4f6] text-[#6b7280]"
                        }`}
                      >
                        {badgeCount}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          ))}

          {/* Workspace Shortcuts */}
          <div className="space-y-1 border-t border-[#f1f5f9] pt-4">
            <p className="px-3 text-[10px] font-bold uppercase tracking-wider text-[#9ca3af]">
              Workspace
            </p>
            <Link
              href="/"
              className="flex items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-medium text-[#4b5563] transition-colors hover:bg-[#f4f6fb] hover:text-[#111827]"
            >
              <svg className="h-4 w-4 shrink-0" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.8">
                <path d="M3 9.5L10 3.5l7 6V17a1 1 0 01-1 1h-4v-4.5H8V18H4a1 1 0 01-1-1V9.5z" strokeLinejoin="round" />
              </svg>
              <span>Project Home</span>
            </Link>
            <Link
              href="/chat"
              className="flex items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-medium text-[#008f72] transition-colors hover:bg-emerald-50"
            >
              <svg className="h-4 w-4 shrink-0" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.8">
                <path d="M4 5.5a2 2 0 012-2h8a2 2 0 012 2v6a2 2 0 01-2 2H8.5L5 16.5V13.5H6a2 2 0 01-2-2v-6z" strokeLinejoin="round" />
              </svg>
              <span>Open WhatsApp Chat</span>
            </Link>
          </div>
        </div>
      </div>

      {/* Sidebar Footer: Environment Status + Sign out */}
      <div className="space-y-3 border-t border-[#e5e7eb] p-4">
        {analytics && (
          <div className="rounded-xl bg-[#f8f9fc] p-3 text-[11px] text-[#4b5563]">
            <div className="flex items-center justify-between font-semibold text-[#111827]">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-[#16a34a]" />
                {analytics.readiness.dbMode === "postgres" ? "Neon Postgres" : "Memory"}
              </span>
              <span className="uppercase text-[#6d28d9]">
                {analytics.budgetGovernor.mode}
              </span>
            </div>
            <p className="mt-1 truncate text-[10px] text-[#6b7280]">
              {analytics.readiness.model}
            </p>
          </div>
        )}
        <Button
          size="sm"
          variant="secondary"
          fullWidth
          onPress={() => void handleLogout()}
          className="rounded-xl border border-[#e5e7eb] bg-white font-semibold text-[#374151] hover:bg-[#f3f4f6]"
        >
          Sign out
        </Button>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-[#f4f6fb] text-[#111827]">
      {/* Desktop Left Navigation Rail */}
      <aside className="hidden w-[264px] shrink-0 border-r border-[#e5e7eb] bg-white lg:sticky lg:top-0 lg:block lg:h-screen lg:overflow-y-auto">
        {sidebarContent}
      </aside>

      {/* Mobile Slide-over Left Navigation */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-black/40 backdrop-blur-xs"
            onClick={() => setMobileNavOpen(false)}
          />
          <aside className="relative z-10 h-full w-[264px] max-w-[85vw] overflow-y-auto bg-white shadow-2xl">
            {sidebarContent}
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top Workspace Action Header */}
        <header className="sticky top-0 z-20 border-b border-[#e5e7eb] bg-white/95 px-4 py-3.5 backdrop-blur-xs sm:px-7">
          <div className="mx-auto flex max-w-[1360px] flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setMobileNavOpen(true)}
                aria-label="Open navigation menu"
                className="rounded-lg border border-[#e5e7eb] p-2 text-[#374151] hover:bg-[#f3f4f6] lg:hidden"
              >
                <svg className="h-5 w-5" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.8">
                  <path d="M3.5 5.5h13M3.5 10h13M3.5 14.5h13" strokeLinecap="round" />
                </svg>
              </button>
              <div>
                <h1 className="text-base font-bold tracking-tight text-[#111827] sm:text-lg">
                  Cairn Analytics &amp; Cost Dashboard
                </h1>
                <p className="text-xs text-[#6b7280]">
                  <span className="font-semibold text-[#5b21b6]">
                    {activeNavMeta.label}
                  </span>{" "}
                  — {activeNavMeta.subtitle}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {analytics && (
                <>
                  <Button
                    size="sm"
                    variant="secondary"
                    isDisabled={mcpChecking || !analytics.readiness.mcpConfigured}
                    onPress={() => void handlePingMcp()}
                    className="rounded-lg border border-[#e5e7eb] bg-[#f8f9fc] text-xs font-medium text-[#111827] hover:bg-[#eef2f6]"
                  >
                    {mcpChecking ? "Testing MCP..." : "Ping Live MCP"}
                  </Button>
                  <Button
                    size="sm"
                    variant="secondary"
                    onPress={handleExportCsv}
                    className="rounded-lg border border-[#e5e7eb] bg-white text-xs font-medium text-[#374151] hover:bg-[#f3f4f6]"
                  >
                    Export CSV
                  </Button>
                  <Button
                    size="sm"
                    variant="secondary"
                    onPress={handleExportJson}
                    className="rounded-lg border border-[#e5e7eb] bg-white text-xs font-medium text-[#374151] hover:bg-[#f3f4f6]"
                  >
                    Export JSON
                  </Button>
                </>
              )}
              <Button
                size="sm"
                variant="primary"
                onPress={() => void fetchAnalytics()}
                isDisabled={loading}
                className="rounded-lg bg-[#7c3aed] text-xs font-semibold text-white hover:bg-[#6d28d9]"
              >
                {loading ? "Refreshing..." : "Refresh"}
              </Button>
            </div>
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1360px] flex-1 space-y-5 px-4 py-6 sm:px-7">
          {loadError && (
            <div
              role="alert"
              className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-700"
            >
              {loadError}
            </div>
          )}

          {mcpStatus && (
            <div
              className={`flex items-center justify-between rounded-xl border px-4 py-2.5 text-xs font-medium ${
                mcpStatus.ok
                  ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                  : "border-red-200 bg-red-50 text-red-700"
              }`}
            >
              <span>
                {mcpStatus.ok
                  ? `Live Alumnx MCP Connected (${mcpStatus.latencyMs}ms) · Allowlisted: ${mcpStatus.discoveredTools?.join(", ")} · Blocked unsafe tools: ${mcpStatus.blockedCount ?? 0} (post_job enforced blocked)`
                  : `MCP Check Error: ${mcpStatus.error}`}
              </span>
              <button
                type="button"
                onClick={() => setMcpStatus(null)}
                className="ml-3 underline"
              >
                Dismiss
              </button>
            </div>
          )}

          {loading && !analytics ? (
            <div className="rounded-2xl border border-[#e5e7eb] bg-white p-10 text-center text-sm text-[#6b7280] shadow-xs">
              Loading live analytics from Neon Postgres...
            </div>
          ) : analytics ? (
            <>
              {/* Top Executive KPI Cards */}
              <section
                aria-label="Key metrics"
                className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4"
              >
                <div className="flex items-center gap-4 rounded-2xl border border-[#e5e7eb] bg-white p-5 shadow-[0_2px_10px_rgba(17,24,39,0.04)]">
                  <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-[#f3e8ff] text-[#7c3aed]">
                    <svg className="h-6 w-6" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
                      <path d="M21 11.5a8.38 8.38 0 01-.9 3.8 8.5 8.5 0 01-7.6 4.7 8.38 8.38 0 01-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 01-.9-3.8 8.5 8.5 0 014.7-7.6 8.38 8.38 0 013.8-.9h.5a8.48 8.48 0 018 8v.5z" />
                    </svg>
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-[#6b7280]">Total Conversations</p>
                    <div className="mt-1 flex items-baseline gap-2">
                      <span className="text-2xl font-bold tracking-tight text-[#111827]">
                        {analytics.summary.totalConversations.toLocaleString()}
                      </span>
                      <span className="text-xs font-semibold text-[#16a34a]">
                        {analytics.summary.humanFeedbackRatePct}% rated
                      </span>
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-4 rounded-2xl border border-[#e5e7eb] bg-white p-5 shadow-[0_2px_10px_rgba(17,24,39,0.04)]">
                  <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-[#f3e8ff] text-[#7c3aed]">
                    <svg className="h-6 w-6" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
                      <path d="M17 8h2a2 2 0 012 2v6a2 2 0 01-2 2h-2v4l-4-4H9a2 2 0 01-2-2v-1" />
                      <path d="M3 6a2 2 0 012-2h10a2 2 0 012 2v6a2 2 0 01-2 2H9l-4 4v-4H5a2 2 0 01-2-2V6z" />
                    </svg>
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-[#6b7280]">Total Messages</p>
                    <div className="mt-1 flex items-baseline gap-2">
                      <span className="text-2xl font-bold tracking-tight text-[#111827]">
                        {analytics.summary.totalMessages.toLocaleString()}
                      </span>
                      <span className="text-xs font-semibold text-[#7c3aed]">
                        {analytics.behaviour.avgMessagesPerConversation}/chat avg
                      </span>
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-4 rounded-2xl border border-[#e5e7eb] bg-white p-5 shadow-[0_2px_10px_rgba(17,24,39,0.04)]">
                  <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-[#f3e8ff] text-[#7c3aed]">
                    <svg className="h-6 w-6" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
                      <path d="M12 2L2 7l10 5 10-5-10-5zM2 17l10 5 10-5M2 12l10 5 10-5" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-[#6b7280]">Total Tokens</p>
                    <div className="mt-1 flex items-baseline gap-2">
                      <span className="text-2xl font-bold tracking-tight text-[#111827]">
                        {formatCompactTokens(analytics.summary.totalTokens)}
                      </span>
                      <span className="text-xs font-semibold text-[#16a34a]">
                        {analytics.summary.totalModelCalls} LLM calls
                      </span>
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-4 rounded-2xl border border-[#e5e7eb] bg-white p-5 shadow-[0_2px_10px_rgba(17,24,39,0.04)]">
                  <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-[#f3e8ff] text-[#7c3aed]">
                    <svg className="h-6 w-6" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
                      <path d="M12 2v20M17 5H9.5a3.5 3.5 0 000 7h5a3.5 3.5 0 010 7H6" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-[#6b7280]">Estimated Cost</p>
                    <div className="mt-1 flex items-baseline gap-2">
                      <span className="text-2xl font-bold tracking-tight text-[#111827]">
                        ${analytics.summary.totalEstimatedCostUsd.toFixed(4)}
                      </span>
                      <span className="truncate text-[11px] font-semibold text-[#6d28d9]">
                        {analytics.relayUsage?.remainingUsd !== null &&
                        analytics.relayUsage?.remainingUsd !== undefined
                          ? `$${analytics.relayUsage.remainingUsd.toFixed(3)} left`
                          : analytics.readiness.llmMode === "google_ai_studio"
                            ? "AI Studio Dev"
                            : "Pending key"}
                      </span>
                    </div>
                  </div>
                </div>
              </section>

              {/* SECTION 1: OVERVIEW & BEHAVIOUR */}
              {activeSection === "overview" && (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
                    <QuestionTypesCard questionTypes={analytics.questionTypes} />
                    <SentimentDistributionDonut
                      humanProvided={analytics.sentiment.humanProvided}
                      aiEvaluated={analytics.sentiment.aiEvaluated}
                    />
                    <FeedbackSourceCard
                      humanTotal={analytics.sentiment.humanProvided.total}
                      aiTotal={analytics.sentiment.aiEvaluated.total}
                      agreementPct={analytics.sentiment.comparison.agreementPct}
                    />
                  </div>

                  <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
                    <div className="lg:col-span-5">
                      <TokenCostComboChart recentQueries={analytics.recentQueries} />
                    </div>

                    <section className="rounded-2xl border border-[#e5e7eb] bg-white p-5 shadow-[0_2px_10px_rgba(17,24,39,0.04)] lg:col-span-7">
                      <div className="flex items-center justify-between gap-2">
                        <div>
                          <h2 className="text-[15px] font-bold text-[#111827]">
                            Recent Conversations
                          </h2>
                          <p className="text-[11px] text-[#6b7280]">
                            Click any row to inspect the PII-redacted transcript
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => setActiveSection("conversations")}
                          className="rounded-full bg-[#f3e8ff] px-3 py-1 text-[11px] font-semibold text-[#6d28d9] hover:bg-[#e9d5ff]"
                        >
                          View all ({analytics.conversations.length})
                        </button>
                      </div>

                      <div className="mt-3 overflow-x-auto">
                        <table className="w-full text-left text-xs">
                          <thead className="border-b border-[#e5e7eb] text-[11px] font-semibold text-[#6b7280]">
                            <tr>
                              <th className="py-2 pr-3">#</th>
                              <th className="py-2 pr-3">User Question (Redacted)</th>
                              <th className="py-2 pr-3">Feedback</th>
                              <th className="py-2 pr-3">Sentiment Source</th>
                              <th className="py-2 pr-3">Tokens (In / Out)</th>
                              <th className="py-2">Cost</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-[#f1f5f9]">
                            {analytics.conversations.length === 0 ? (
                              <tr>
                                <td colSpan={6} className="py-6 text-center text-[#6b7280]">
                                  No conversations recorded yet.
                                </td>
                              </tr>
                            ) : (
                              analytics.conversations.slice(0, 6).map((c, idx) => {
                                const sourceLabel =
                                  c.userSentiment && c.aiSentiment
                                    ? "Human + AI"
                                    : c.userSentiment
                                      ? "Human Provided"
                                      : c.aiSentiment
                                        ? "AI Evaluated"
                                        : "Pending";
                                return (
                                  <tr
                                    key={c.id}
                                    onClick={() => void handleInspectConversation(c.id)}
                                    className="cursor-pointer transition-colors hover:bg-[#f8f9fc]"
                                  >
                                    <td className="py-2.5 pr-3 font-medium text-[#6b7280]">
                                      {idx + 1}
                                    </td>
                                    <td className="max-w-[210px] truncate py-2.5 pr-3 font-medium text-[#111827]">
                                      {c.title}
                                    </td>
                                    <td className="py-2.5 pr-3">
                                      {renderSentimentBadge(c.userSentiment, c.aiSentiment)}
                                    </td>
                                    <td className="py-2.5 pr-3 text-[#4b5563]">
                                      {sourceLabel}
                                    </td>
                                    <td className="py-2.5 pr-3 font-mono text-[11px] text-[#374151]">
                                      {c.inputTokens.toLocaleString()} /{" "}
                                      {c.outputTokens.toLocaleString()}
                                    </td>
                                    <td className="py-2.5 font-mono text-[11px] font-semibold text-[#111827]">
                                      {formatUsd(c.estimatedCostUsd)}
                                    </td>
                                  </tr>
                                );
                              })
                            )}
                          </tbody>
                        </table>
                      </div>
                    </section>
                  </div>

                  <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
                    <section className="rounded-2xl border border-[#e5e7eb] bg-white p-5 shadow-[0_2px_10px_rgba(17,24,39,0.04)]">
                      <div className="flex items-center justify-between gap-2">
                        <h2 className="text-[15px] font-bold text-[#111827]">
                          Budget &amp; Guardrails
                        </h2>
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold uppercase ${
                            analytics.budgetGovernor.mode === "normal"
                              ? "bg-emerald-50 text-emerald-700"
                              : analytics.budgetGovernor.mode === "conserve"
                                ? "bg-amber-50 text-amber-700"
                                : "bg-red-50 text-red-700"
                          }`}
                        >
                          {analytics.budgetGovernor.mode}
                        </span>
                      </div>
                      <p className="mt-1.5 text-xs text-[#6b7280]">
                        {analytics.budgetGovernor.reason}
                      </p>
                      <div className="mt-3 space-y-1.5">
                        <div className="flex justify-between text-xs">
                          <span className="text-[#6b7280]">Remaining Capacity</span>
                          <span className="font-semibold text-[#111827]">
                            {analytics.budgetGovernor.remainingUsd !== null
                              ? `$${analytics.budgetGovernor.remainingUsd.toFixed(4)} (${budgetUsagePct}%)`
                              : "—"}
                          </span>
                        </div>
                        <div className="h-2.5 w-full overflow-hidden rounded-full bg-[#f3f4f6]">
                          <div
                            className={`h-full rounded-full transition-all ${
                              analytics.budgetGovernor.mode === "normal"
                                ? "bg-[#16a34a]"
                                : analytics.budgetGovernor.mode === "conserve"
                                  ? "bg-amber-500"
                                  : "bg-red-500"
                            }`}
                            style={{ width: `${budgetUsagePct}%` }}
                          />
                        </div>
                      </div>
                      <div className="mt-3 flex flex-wrap gap-2 text-[11px] text-[#4b5563]">
                        <span className="rounded-lg bg-[#f8f9fc] px-2.5 py-1">
                          Verifier:{" "}
                          <strong className="text-[#16a34a]">
                            {analytics.guardrails.verifierPassRatePct !== null
                              ? `${analytics.guardrails.verifierPassRatePct}%`
                              : "—"}
                          </strong>
                        </span>
                        <span className="rounded-lg bg-[#f8f9fc] px-2.5 py-1">
                          Zero-LLM:{" "}
                          <strong className="text-[#6d28d9]">
                            {analytics.guardrails.zeroLlmReplies}
                          </strong>
                        </span>
                      </div>
                    </section>

                    <section className="rounded-2xl border border-[#e5e7eb] bg-white p-5 shadow-[0_2px_10px_rgba(17,24,39,0.04)]">
                      <h2 className="text-[15px] font-bold text-[#111827]">
                        Resume &amp; Skill-Gap Funnel
                      </h2>
                      <p className="mt-0.5 mb-3 text-xs text-[#6b7280]">
                        Resume upload to Alumnx programme discovery
                      </p>
                      <ConversionFunnelChart funnel={analytics.funnel} />
                    </section>

                    <section className="rounded-2xl border border-[#e5e7eb] bg-white p-5 shadow-[0_2px_10px_rgba(17,24,39,0.04)]">
                      <h2 className="text-[15px] font-bold text-[#111827]">
                        Agent Routes &amp; Actions
                      </h2>
                      <p className="mt-0.5 text-xs text-[#6b7280]">
                        Orchestration paths and user event counts
                      </p>
                      <div className="mt-3 grid grid-cols-2 gap-3 text-xs">
                        <div className="space-y-1.5">
                          <p className="text-[11px] font-semibold uppercase tracking-wide text-[#6b7280]">
                            Actions
                          </p>
                          {analytics.behaviour.events.length === 0 ? (
                            <p className="text-[#6b7280]">None yet</p>
                          ) : (
                            analytics.behaviour.events.slice(0, 5).map((ev) => (
                              <div
                                key={ev.eventType}
                                className="flex justify-between rounded-lg bg-[#f8f9fc] px-2.5 py-1.5"
                              >
                                <span className="truncate capitalize text-[#374151]">
                                  {ev.eventType.replace(/_/g, " ")}
                                </span>
                                <span className="font-semibold text-[#111827]">
                                  {ev.count}
                                </span>
                              </div>
                            ))
                          )}
                        </div>
                        <div className="space-y-1.5">
                          <p className="text-[11px] font-semibold uppercase tracking-wide text-[#6b7280]">
                            Routes
                          </p>
                          {analytics.behaviour.routes.length === 0 ? (
                            <p className="text-[#6b7280]">None yet</p>
                          ) : (
                            analytics.behaviour.routes.slice(0, 5).map((r) => (
                              <div
                                key={r.route}
                                className="flex justify-between rounded-lg bg-[#f8f9fc] px-2.5 py-1.5"
                              >
                                <span className="truncate text-[#374151]">{r.route}</span>
                                <span className="font-semibold text-[#111827]">
                                  {r.count}
                                </span>
                              </div>
                            ))
                          )}
                        </div>
                      </div>
                    </section>
                  </div>
                </div>
              )}

              {/* SECTION 2: SENTIMENT & FEEDBACK */}
              {activeSection === "sentiment" && (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#e5e7eb] bg-white p-4 shadow-[0_2px_10px_rgba(17,24,39,0.04)]">
                    <div className="text-xs">
                      <p className="font-bold text-[#111827]">
                        Human Provided vs AI Evaluated Sentiment (Separate Columns, Never Overwritten)
                      </p>
                      <p className="text-[#6b7280]">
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
                      className="rounded-lg bg-[#7c3aed] font-semibold text-white hover:bg-[#6d28d9]"
                    >
                      {batchEvaluating
                        ? "Evaluating..."
                        : "Batch-evaluate finished chats"}
                    </Button>
                  </div>

                  {batchNotice && (
                    <p className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2 text-xs font-medium text-emerald-700">
                      {batchNotice}
                    </p>
                  )}

                  <SentimentComparisonChart
                    humanProvided={analytics.sentiment.humanProvided}
                    aiEvaluated={analytics.sentiment.aiEvaluated}
                    comparison={analytics.sentiment.comparison}
                  />

                  <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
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
                </div>
              )}

              {/* SECTION 3: TOKENS & COST */}
              {activeSection === "costs" && (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                    <StageTokenCostChart tokensByStage={analytics.tokensByStage} />
                    <QueryLatencyCostTrend recentQueries={analytics.recentQueries} />
                  </div>

                  <section className="rounded-2xl border border-[#e5e7eb] bg-white p-5 shadow-[0_2px_10px_rgba(17,24,39,0.04)]">
                    <h2 className="text-[15px] font-bold text-[#111827]">
                      Tokens &amp; Cost by Stage
                    </h2>
                    <div className="mt-3 overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead className="border-b border-[#e5e7eb] text-[#6b7280]">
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
                        <tbody className="divide-y divide-[#f1f5f9]">
                          {analytics.tokensByStage.length === 0 ? (
                            <tr>
                              <td colSpan={8} className="py-4 text-[#6b7280]">
                                No model calls logged yet.
                              </td>
                            </tr>
                          ) : (
                            analytics.tokensByStage.map((row) => (
                              <tr key={row.stage}>
                                <td className="py-2 pr-4 font-semibold text-[#111827]">{row.stage}</td>
                                <td className="py-2 pr-4">{row.calls}</td>
                                <td className="py-2 pr-4">{row.inputTokens.toLocaleString()}</td>
                                <td className="py-2 pr-4">{row.outputTokens.toLocaleString()}</td>
                                <td className="py-2 pr-4">{row.thoughtsTokens.toLocaleString()}</td>
                                <td className="py-2 pr-4 font-semibold text-[#111827]">
                                  {row.totalTokens.toLocaleString()}
                                </td>
                                <td className="py-2 pr-4">{row.avgLatencyMs} ms</td>
                                <td className="py-2 font-mono">{formatUsd(row.estimatedCostUsd)}</td>
                              </tr>
                            ))
                          )}
                        </tbody>
                      </table>
                    </div>
                  </section>

                  <section className="rounded-2xl border border-[#e5e7eb] bg-white p-5 shadow-[0_2px_10px_rgba(17,24,39,0.04)]">
                    <h2 className="text-[15px] font-bold text-[#111827]">
                      Per-Question / Query Traces (Latest 30)
                    </h2>
                    <div className="mt-3 overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead className="border-b border-[#e5e7eb] text-[#6b7280]">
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
                        <tbody className="divide-y divide-[#f1f5f9]">
                          {analytics.recentQueries.length === 0 ? (
                            <tr>
                              <td colSpan={7} className="py-4 text-[#6b7280]">
                                No query traces yet.
                              </td>
                            </tr>
                          ) : (
                            analytics.recentQueries.map((q) => (
                              <tr key={q.id}>
                                <td className="py-2 pr-4 text-[#6b7280]">
                                  {new Date(q.createdAt).toLocaleTimeString()}
                                </td>
                                <td className="py-2 pr-4 font-medium text-[#111827]">{q.stage}</td>
                                <td className="py-2 pr-4">{q.model}</td>
                                <td className="py-2 pr-4 font-mono">
                                  {q.totalTokens} ({q.inputTokens}/{q.outputTokens})
                                </td>
                                <td className="py-2 pr-4">{q.latencyMs} ms</td>
                                <td className="py-2 pr-4">
                                  <span
                                    className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                                      q.status === "ok"
                                        ? "bg-emerald-50 text-emerald-700"
                                        : "bg-red-50 text-red-700"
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
                </div>
              )}

              {/* SECTION 4: CONVERSATIONS EXPLORER */}
              {activeSection === "conversations" && (
                <section className="rounded-2xl border border-[#e5e7eb] bg-white p-5 shadow-[0_2px_10px_rgba(17,24,39,0.04)]">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h2 className="text-[15px] font-bold text-[#111827]">
                        Conversation-Level Analytics
                      </h2>
                      <p className="mt-0.5 text-xs text-[#6b7280]">
                        Inspect redacted transcripts, verifier status, separated sentiment, and token costs
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        type="search"
                        value={convSearch}
                        onChange={(e) => setConvSearch(e.target.value)}
                        placeholder="Filter redacted titles..."
                        className="rounded-lg border border-[#e5e7eb] bg-[#f8f9fc] px-3 py-1.5 text-xs text-[#111827] outline-none focus:border-[#7c3aed]"
                      />
                      <select
                        aria-label="Filter by category"
                        value={convCategoryFilter}
                        onChange={(e) => setConvCategoryFilter(e.target.value)}
                        className="rounded-lg border border-[#e5e7eb] bg-[#f8f9fc] px-2.5 py-1.5 text-xs text-[#111827] outline-none focus:border-[#7c3aed]"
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
                      <thead className="border-b border-[#e5e7eb] text-[#6b7280]">
                        <tr>
                          <th className="py-2 pr-4">Title (Redacted)</th>
                          <th className="py-2 pr-4">Category</th>
                          <th className="py-2 pr-4">Msgs</th>
                          <th className="py-2 pr-4">Human Provided</th>
                          <th className="py-2 pr-4">AI Evaluated</th>
                          <th className="py-2 pr-4">Tokens (In/Out)</th>
                          <th className="py-2 pr-4">Est. Cost</th>
                          <th className="py-2">Inspect</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#f1f5f9]">
                        {filteredConversations.length === 0 ? (
                          <tr>
                            <td colSpan={8} className="py-4 text-[#6b7280]">
                              No matching conversations.
                            </td>
                          </tr>
                        ) : (
                          filteredConversations.map((c) => (
                            <tr
                              key={c.id}
                              className="transition-colors hover:bg-[#f8f9fc]"
                            >
                              <td className="max-w-[220px] truncate py-2.5 pr-4 font-medium text-[#111827]">
                                {c.title}
                              </td>
                              <td className="py-2.5 pr-4 capitalize text-[#4b5563]">
                                {c.questionCategory.replace(/_/g, " ")}
                              </td>
                              <td className="py-2.5 pr-4">{c.messageCount}</td>
                              <td className="py-2.5 pr-4 capitalize">
                                {c.userSentiment?.replace("_", " ") ?? "—"}
                              </td>
                              <td className="py-2.5 pr-4 capitalize">
                                {c.aiSentiment
                                  ? `${c.aiSentiment.replace("_", " ")}${
                                      c.aiConfidence !== null
                                        ? ` (${Math.round(c.aiConfidence * 100)}%)`
                                        : ""
                                    }`
                                  : "—"}
                              </td>
                              <td className="py-2.5 pr-4 font-mono">
                                {c.inputTokens}/{c.outputTokens}
                              </td>
                              <td className="py-2.5 pr-4 font-mono">
                                {formatUsd(c.estimatedCostUsd)}
                              </td>
                              <td className="py-2.5">
                                <button
                                  type="button"
                                  onClick={() => void handleInspectConversation(c.id)}
                                  className="rounded-md bg-[#f3e8ff] px-2.5 py-1 text-[11px] font-semibold text-[#6d28d9] hover:bg-[#e9d5ff]"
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
              )}

              {/* SECTION 5: GAP & CONFLICT DESK */}
              {activeSection === "gaps" && (
                <div className="space-y-4">
                  {lastGoldenResult && (
                    <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-xs">
                      <p className="font-semibold text-emerald-800">
                        Addendum approved ({lastGoldenResult.label}) — Golden tests rerun complete
                      </p>
                      <p className="mt-1 text-emerald-700">
                        Golden retrieval passed: {lastGoldenResult.golden.retrievalPassed}/
                        {lastGoldenResult.golden.totalCases} · New addendum retrieved:{" "}
                        {lastGoldenResult.golden.addendumRetrieved ? "Yes" : "No"}
                      </p>
                    </div>
                  )}

                  <section className="rounded-2xl border border-[#e5e7eb] bg-white p-5 shadow-[0_2px_10px_rgba(17,24,39,0.04)]">
                    <h2 className="text-[15px] font-bold text-[#111827]">
                      KB Audit Conflicts (Dates, Fees, Durations)
                    </h2>
                    <p className="mt-0.5 text-xs text-[#6b7280]">
                      Scanned {gapDesk?.audit.facts.length ?? 0} facts across kb/alumnx-overview.md and kb/overview.md. Conflicts are surfaced explicitly and never silently resolved.
                    </p>
                    {!gapDesk || gapDesk.audit.conflicts.length === 0 ? (
                      <p className="mt-3 text-xs text-[#6b7280]">
                        No conflicting values flagged.
                      </p>
                    ) : (
                      <div className="mt-3 space-y-3">
                        {gapDesk.audit.conflicts.map((conflict, idx) => (
                          <div
                            key={`${conflict.topic}-${idx}`}
                            className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs"
                          >
                            <p className="font-semibold text-amber-900">
                              [{conflict.topic} · {conflict.kind}] {conflict.description}
                            </p>
                            <ul className="mt-1.5 space-y-1 text-[11px] text-amber-800">
                              {conflict.values.slice(0, 6).map((v, vi) => (
                                <li key={vi}>
                                  <span className="font-semibold uppercase">({v.source})</span>{" "}
                                  <span className="font-semibold text-[#111827]">{v.value}</span> —{" "}
                                  <span>{v.context}</span>
                                </li>
                              ))}
                            </ul>
                          </div>
                        ))}
                      </div>
                    )}
                  </section>

                  <section className="rounded-2xl border border-[#e5e7eb] bg-white p-5 shadow-[0_2px_10px_rgba(17,24,39,0.04)]">
                    <h2 className="text-[15px] font-bold text-[#111827]">
                      Grouped Unanswered &amp; Thumbs-Down Questions
                    </h2>
                    {!gapDesk || gapDesk.groups.length === 0 ? (
                      <p className="mt-3 text-xs text-[#6b7280]">
                        No unanswered or thumbs-down questions yet.
                      </p>
                    ) : (
                      <div className="mt-3 space-y-3">
                        {gapDesk.groups.map((group) => (
                          <div
                            key={group.groupKey}
                            className="rounded-xl border border-[#e5e7eb] bg-[#f8f9fc] p-3 text-xs"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <p className="font-semibold text-[#111827]">{group.sampleQuestion}</p>
                              <span className="rounded-full bg-white px-2.5 py-0.5 text-[10px] font-semibold text-[#4b5563] ring-1 ring-[#e5e7eb]">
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
                                  className="flex-1 rounded-lg border border-[#e5e7eb] bg-white px-3 py-1.5 text-xs text-[#111827] outline-none focus:border-[#7c3aed]"
                                />
                                <Button
                                  size="sm"
                                  variant="primary"
                                  isDisabled={
                                    approvingKey === group.groupKey ||
                                    !(gapDrafts[group.groupKey] ?? "").trim()
                                  }
                                  onPress={() => void handleApproveGap(group)}
                                  className="bg-[#7c3aed] text-white hover:bg-[#6d28d9]"
                                >
                                  {approvingKey === group.groupKey
                                    ? "Approving..."
                                    : "Approve & Rerun Tests"}
                                </Button>
                              </div>
                            ) : (
                              <p className="mt-1.5 text-[11px] font-medium text-emerald-700">
                                Approved: {group.approvedAnswer}
                              </p>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </section>

                  {gapDesk && gapDesk.addenda.length > 0 && (
                    <section className="rounded-2xl border border-[#e5e7eb] bg-white p-5 shadow-[0_2px_10px_rgba(17,24,39,0.04)]">
                      <h2 className="text-[15px] font-bold text-[#111827]">
                        Published Admin Addenda
                      </h2>
                      <ul className="mt-3 space-y-2 text-xs">
                        {gapDesk.addenda.map((add) => (
                          <li
                            key={add.id}
                            className="rounded-xl border border-[#e5e7eb] bg-[#f8f9fc] p-3"
                          >
                            <p className="text-[10px] font-semibold uppercase text-[#7c3aed]">
                              {add.label} · [{add.chunkId}]
                            </p>
                            <p className="mt-0.5 font-semibold text-[#111827]">{add.question}</p>
                            <p className="mt-1 text-[#4b5563]">{add.answer}</p>
                          </li>
                        ))}
                      </ul>
                    </section>
                  )}
                </div>
              )}
            </>
          ) : null}
        </main>
      </div>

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
          <Modal.Dialog className="border border-[#e5e7eb] bg-white text-[#111827] shadow-2xl">
            <Modal.Header className="border-b border-[#e5e7eb] pb-3">
              <div>
                <Modal.Heading className="text-base font-bold text-[#111827]">
                  {convDetail?.title ?? "Redacted Transcript Inspector"}
                </Modal.Heading>
                <p className="text-[11px] text-[#6b7280]">
                  Personal identifiers redacted before dashboard rendering
                </p>
              </div>
            </Modal.Header>
            <Modal.Body className="space-y-3 py-4 text-xs">
              {convDetailLoading ? (
                <p className="text-[#6b7280]">Loading transcript...</p>
              ) : convDetail ? (
                <>
                  <div className="flex flex-wrap gap-2 rounded-xl border border-[#e5e7eb] bg-[#f8f9fc] p-3 text-[#4b5563]">
                    <span>
                      Category:{" "}
                      <strong className="capitalize text-[#111827]">
                        {convDetail.questionCategory.replace(/_/g, " ")}
                      </strong>
                    </span>
                    <span>·</span>
                    <span>
                      Human:{" "}
                      <strong className="capitalize text-[#111827]">
                        {convDetail.userSentiment?.replace("_", " ") ?? "—"}
                      </strong>
                    </span>
                    <span>·</span>
                    <span>
                      AI:{" "}
                      <strong className="capitalize text-[#7c3aed]">
                        {convDetail.aiSentiment?.replace("_", " ") ?? "—"}
                        {convDetail.aiConfidence !== null
                          ? ` (${Math.round(convDetail.aiConfidence * 100)}%)`
                          : ""}
                      </strong>
                    </span>
                    {convDetail.aiReason && (
                      <p className="w-full text-[11px] text-[#6b7280]">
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
                            ? "border border-violet-200 bg-violet-50"
                            : "border border-[#e5e7eb] bg-[#f8f9fc]"
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] text-[#6b7280]">
                          <span className="font-bold uppercase text-[#111827]">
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
                        <p className="mt-1.5 whitespace-pre-wrap text-xs text-[#111827]">
                          {m.content}
                        </p>
                      </div>
                    ))}
                  </div>
                </>
              ) : null}
            </Modal.Body>
            <Modal.Footer className="border-t border-[#e5e7eb] pt-3">
              <Button
                size="sm"
                variant="secondary"
                onPress={() => {
                  setInspectingId(null);
                  setConvDetail(null);
                }}
                className="rounded-full bg-[#f3f4f6] font-medium text-[#111827] hover:bg-[#e5e7eb]"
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
