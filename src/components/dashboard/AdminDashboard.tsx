"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Button, Tabs } from "@heroui/react";
import type { DashboardAnalytics, SentimentCounts } from "@/server/db/analyticsRepo";
import type { KbAuditReport } from "@/server/kb/audit";
import type {
  GoldenEvalResult,
  GroupedGapItem,
  KbAddendumRecord,
} from "@/server/kb/gaps";

interface GapDeskData {
  groups: GroupedGapItem[];
  addenda: KbAddendumRecord[];
  audit: KbAuditReport;
}

function formatUsd(val: number): string {
  return `$${val.toFixed(6)}`;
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
        <h3 className="text-sm font-semibold">{title}</h3>
        <span className="rounded-full bg-[var(--cairn-accent)]/15 px-2.5 py-0.5 text-[11px] font-medium text-[var(--cairn-header)] dark:text-[var(--cairn-accent)]">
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
                  <span className="font-medium">{item.label}</span>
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

  if (!authenticated) {
    return (
      <main className="relative flex min-h-screen items-center justify-center overflow-hidden bg-[var(--cairn-canvas)] px-4 py-12">
        {/* Subtle Aceternity-inspired radial spotlight aura (pure CSS, zero Pro deps) */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top,rgba(0,168,132,0.18),transparent_60%)]"
        />

        <div className="relative w-full max-w-md rounded-2xl border border-[var(--cairn-border)] bg-[var(--cairn-surface)] p-6 shadow-md">
          <div className="flex items-center justify-between">
            <span className="rounded-full bg-[var(--cairn-accent)]/15 px-2.5 py-0.5 text-[11px] font-semibold text-[#25d366]">
              Admin Only
            </span>
            <div className="flex items-center gap-3 text-xs text-[var(--cairn-text-muted)]">
              <Link href="/" className="underline hover:text-white">
                Home
              </Link>
              <Link href="/chat" className="underline hover:text-white">
                Back to Chat
              </Link>
            </div>
          </div>
          <h1 className="mt-3 text-xl font-semibold">Cairn Analytics Dashboard</h1>
          <p className="mt-1 text-xs text-[var(--cairn-text-muted)]">
            Sign in with the judge/admin password to inspect question types, Human Provided vs AI Evaluated sentiment, token/cost telemetry, and user behaviour.
          </p>

          <form onSubmit={(e) => void handleLogin(e)} className="mt-5 space-y-3">
            <div>
              <label htmlFor="admin-password" className="text-xs font-medium">
                Admin Password
              </label>
              <input
                id="admin-password"
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter ADMIN_PASSWORD"
                className="mt-1 w-full rounded-lg border border-[var(--cairn-border)] bg-[var(--cairn-canvas)] px-3 py-2 text-sm outline-none focus:border-[var(--cairn-accent)] focus-visible:ring-2 focus-visible:ring-[var(--cairn-accent)]"
              />
            </div>

            {loginError && (
              <p role="alert" className="text-xs text-red-600">
                {loginError}
              </p>
            )}

            <Button
              type="submit"
              variant="primary"
              fullWidth
              isDisabled={loggingIn || !password}
            >
              {loggingIn ? "Signing in..." : "Sign in to Dashboard"}
            </Button>
          </form>
        </div>
      </main>
    );
  }

  return (
    <div className="min-h-screen bg-[var(--cairn-canvas)] text-[var(--cairn-text)]">
      <header className="border-b border-[var(--cairn-border)] bg-[var(--cairn-header)] px-4 py-3 text-white sm:px-6">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-base font-semibold">Cairn Analytics &amp; Cost Dashboard</h1>
            <p className="text-[11px] opacity-85">
              Personal data stays redacted · Human Provided and AI Evaluated sentiment stored separately
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Link
              href="/"
              className="rounded-lg bg-white/10 px-3 py-1.5 text-xs font-medium hover:bg-white/20"
            >
              Home
            </Link>
            <Link
              href="/chat"
              className="rounded-lg bg-white/15 px-3 py-1.5 text-xs font-medium hover:bg-white/25"
            >
              Chat App
            </Link>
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
            className="rounded-xl bg-red-500/15 px-4 py-3 text-xs text-red-900 dark:text-red-200"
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
            {/* Top KPI Cards */}
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
              <div className="rounded-2xl border border-[var(--cairn-border)] bg-[var(--cairn-surface)] p-4">
                <p className="text-[11px] text-[var(--cairn-text-muted)]">Conversations</p>
                <p className="mt-1 text-xl font-semibold">
                  {analytics.summary.totalConversations}
                </p>
              </div>
              <div className="rounded-2xl border border-[var(--cairn-border)] bg-[var(--cairn-surface)] p-4">
                <p className="text-[11px] text-[var(--cairn-text-muted)]">Messages</p>
                <p className="mt-1 text-xl font-semibold">
                  {analytics.summary.totalMessages}
                </p>
              </div>
              <div className="rounded-2xl border border-[var(--cairn-border)] bg-[var(--cairn-surface)] p-4">
                <p className="text-[11px] text-[var(--cairn-text-muted)]">Total Tokens</p>
                <p className="mt-1 text-xl font-semibold">
                  {analytics.summary.totalTokens.toLocaleString()}
                </p>
              </div>
              <div className="rounded-2xl border border-[var(--cairn-border)] bg-[var(--cairn-surface)] p-4">
                <p className="text-[11px] text-[var(--cairn-text-muted)]">Est. Cost (USD)</p>
                <p className="mt-1 text-xl font-semibold">
                  ${analytics.summary.totalEstimatedCostUsd.toFixed(5)}
                </p>
              </div>
              <div className="rounded-2xl border border-[var(--cairn-border)] bg-[var(--cairn-surface)] p-4">
                <p className="text-[11px] text-[var(--cairn-text-muted)]">Relay Budget Left</p>
                <p className="mt-1 text-xl font-semibold">
                  {analytics.relayUsage?.remainingUsd !== null &&
                  analytics.relayUsage?.remainingUsd !== undefined
                    ? `$${analytics.relayUsage.remainingUsd.toFixed(4)}`
                    : "Pending key"}
                </p>
              </div>
              <div className="rounded-2xl border border-[var(--cairn-border)] bg-[var(--cairn-surface)] p-4">
                <p className="text-[11px] text-[var(--cairn-text-muted)]">Open KB Gaps</p>
                <p className="mt-1 text-xl font-semibold">
                  {analytics.summary.openKbGaps}
                </p>
              </div>
            </div>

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
                      <h2 className="text-sm font-semibold">Budget Governor</h2>
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold uppercase ${
                          analytics.budgetGovernor.mode === "normal"
                            ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                            : analytics.budgetGovernor.mode === "conserve"
                              ? "bg-amber-500/15 text-amber-800 dark:text-amber-300"
                              : "bg-red-500/15 text-red-700 dark:text-red-300"
                        }`}
                      >
                        {analytics.budgetGovernor.mode}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-[var(--cairn-text-muted)]">
                      {analytics.budgetGovernor.reason}
                    </p>
                    <p className="mt-2 text-xs">
                      Remaining:{" "}
                      <span className="font-semibold">
                        {analytics.budgetGovernor.remainingUsd !== null
                          ? `$${analytics.budgetGovernor.remainingUsd.toFixed(4)} (${analytics.budgetGovernor.remainingPct ?? 0}%)`
                          : "—"}
                      </span>{" "}
                      of ${analytics.budgetGovernor.limitUsd.toFixed(2)}
                    </p>
                  </section>

                  <section className="rounded-2xl border border-[var(--cairn-border)] bg-[var(--cairn-surface)] p-5">
                    <h2 className="text-sm font-semibold">Resume &amp; Skill-Gap Funnel</h2>
                    <p className="mt-0.5 text-xs text-[var(--cairn-text-muted)]">
                      Tracks progression from resume upload through Alumnx programme discovery
                    </p>
                    <div className="mt-3 grid grid-cols-4 gap-2 text-center">
                      {[
                        { label: "Resume", val: analytics.funnel.resumeLoaded },
                        { label: "Jobs shown", val: analytics.funnel.jobsShown },
                        { label: "Gap viewed", val: analytics.funnel.gapViewed },
                        { label: "Programme", val: analytics.funnel.programmeViewed },
                      ].map((step) => (
                        <div
                          key={step.label}
                          className="rounded-xl bg-[var(--cairn-canvas)] p-2.5"
                        >
                          <p className="text-base font-semibold">{step.val}</p>
                          <p className="text-[10px] text-[var(--cairn-text-muted)]">
                            {step.label}
                          </p>
                        </div>
                      ))}
                    </div>
                  </section>
                </div>

                <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
                  {/* Question Types */}
                  <section className="rounded-2xl border border-[var(--cairn-border)] bg-[var(--cairn-surface)] p-5">
                    <h2 className="text-sm font-semibold">Question Types</h2>
                    <p className="mt-0.5 text-xs text-[var(--cairn-text-muted)]">
                      Topic distribution, token load, and cost per category
                    </p>
                    {analytics.questionTypes.length === 0 ? (
                      <p className="mt-4 text-xs text-[var(--cairn-text-muted)]">
                        No conversations recorded yet.
                      </p>
                    ) : (
                      <div className="mt-4 space-y-3">
                        {analytics.questionTypes.map((qt) => (
                          <div key={qt.category} className="space-y-1">
                            <div className="flex items-center justify-between text-xs">
                              <span className="font-medium capitalize">
                                {qt.category.replace(/_/g, " ")}
                              </span>
                              <span className="text-[var(--cairn-text-muted)]">
                                {qt.conversations} ({qt.sharePct}%) · {qt.totalTokens} tok
                              </span>
                            </div>
                            <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--cairn-canvas)]">
                              <div
                                className="h-full rounded-full bg-[var(--cairn-accent)]"
                                style={{ width: `${Math.max(4, qt.sharePct)}%` }}
                              />
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </section>

                  {/* User Behaviour & Routes */}
                  <section className="rounded-2xl border border-[var(--cairn-border)] bg-[var(--cairn-surface)] p-5">
                    <h2 className="text-sm font-semibold">User Behaviour &amp; Agent Routes</h2>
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
                                <span className="capitalize">
                                  {ev.eventType.replace(/_/g, " ")}
                                </span>
                                <span className="font-semibold">{ev.count}</span>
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
                                <span>{r.route}</span>
                                <span className="font-semibold">{r.count}</span>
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
                    <p className="font-semibold">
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
                  >
                    {batchEvaluating
                      ? "Evaluating..."
                      : "Batch-evaluate finished chats"}
                  </Button>
                </div>

                {batchNotice && (
                  <p className="rounded-xl bg-[var(--cairn-accent)]/15 px-4 py-2 text-xs font-medium">
                    {batchNotice}
                  </p>
                )}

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
                {/* Stage breakdown */}
                <section className="rounded-2xl border border-[var(--cairn-border)] bg-[var(--cairn-surface)] p-5">
                  <h2 className="text-sm font-semibold">Tokens &amp; Cost by Stage</h2>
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
                              <td className="py-2 pr-4 font-medium">{row.stage}</td>
                              <td className="py-2 pr-4">{row.calls}</td>
                              <td className="py-2 pr-4">{row.inputTokens}</td>
                              <td className="py-2 pr-4">{row.outputTokens}</td>
                              <td className="py-2 pr-4">{row.thoughtsTokens}</td>
                              <td className="py-2 pr-4 font-semibold">{row.totalTokens}</td>
                              <td className="py-2 pr-4">{row.avgLatencyMs} ms</td>
                              <td className="py-2">{formatUsd(row.estimatedCostUsd)}</td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </section>

                {/* Per-Query Trace Log */}
                <section className="rounded-2xl border border-[var(--cairn-border)] bg-[var(--cairn-surface)] p-5">
                  <h2 className="text-sm font-semibold">Per-Question / Query Traces (Latest 30)</h2>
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
                              <td className="py-2 pr-4 font-medium">{q.stage}</td>
                              <td className="py-2 pr-4">{q.model}</td>
                              <td className="py-2 pr-4">
                                {q.totalTokens} ({q.inputTokens}/{q.outputTokens})
                              </td>
                              <td className="py-2 pr-4">{q.latencyMs} ms</td>
                              <td className="py-2 pr-4">{q.status}</td>
                              <td className="py-2">{formatUsd(q.estimatedCostUsd)}</td>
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
                  <h2 className="text-sm font-semibold">Conversation-Level Analytics</h2>
                  <p className="mt-0.5 text-xs text-[var(--cairn-text-muted)]">
                    Redacted conversation titles, categories, separate Human Provided &amp; AI Evaluated sentiment, tokens, and cost
                  </p>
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
                          <th className="py-2">Est. Cost</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--cairn-border)]">
                        {analytics.conversations.length === 0 ? (
                          <tr>
                            <td colSpan={7} className="py-4 text-[var(--cairn-text-muted)]">
                              No conversations yet.
                            </td>
                          </tr>
                        ) : (
                          analytics.conversations.map((c) => (
                            <tr key={c.id}>
                              <td className="max-w-[220px] truncate py-2 pr-4 font-medium">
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
                              <td className="py-2">{formatUsd(c.estimatedCostUsd)}</td>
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
                    <p className="font-semibold">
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
                  <h2 className="text-sm font-semibold">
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
                          <p className="font-semibold">
                            [{conflict.topic} · {conflict.kind}] {conflict.description}
                          </p>
                          <ul className="mt-1.5 space-y-1 text-[11px]">
                            {conflict.values.slice(0, 6).map((v, vi) => (
                              <li key={vi}>
                                <span className="font-semibold uppercase">({v.source})</span>{" "}
                                <span className="font-medium">{v.value}</span> —{" "}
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
                  <h2 className="text-sm font-semibold">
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
                            <p className="font-semibold">{group.sampleQuestion}</p>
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
                                className="flex-1 rounded-lg border border-[var(--cairn-border)] bg-[var(--cairn-surface)] px-3 py-1.5 text-xs outline-none focus:border-[var(--cairn-accent)]"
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
                            <p className="mt-1.5 text-[11px] text-emerald-700 dark:text-emerald-300">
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
                    <h2 className="text-sm font-semibold">Published Admin Addenda</h2>
                    <ul className="mt-3 space-y-2 text-xs">
                      {gapDesk.addenda.map((add) => (
                        <li
                          key={add.id}
                          className="rounded-xl border border-[var(--cairn-border)] p-3"
                        >
                          <p className="text-[10px] font-semibold uppercase text-[var(--cairn-accent)]">
                            {add.label} · [{add.chunkId}]
                          </p>
                          <p className="mt-0.5 font-medium">{add.question}</p>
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
    </div>
  );
}
