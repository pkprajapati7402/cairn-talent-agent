"use client";

import { useState } from "react";
import type { DashboardAnalytics, SentimentCounts } from "@/server/db/analyticsRepo";

const CATEGORY_COLORS = [
  "#00a884",
  "#53bdeb",
  "#8b5cf6",
  "#f59e0b",
  "#ec4899",
  "#14b8a6",
];

function formatCategoryLabel(cat: string): string {
  return cat.replace(/_/g, " ");
}

export function CategoryMixDonut({
  questionTypes,
  totalConversations,
}: {
  questionTypes: DashboardAnalytics["questionTypes"];
  totalConversations: number;
}) {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const total = Math.max(
    1,
    questionTypes.reduce((sum, q) => sum + q.conversations, 0),
  );
  const radius = 52;
  const circumference = 2 * Math.PI * radius;

  const segments = questionTypes.reduce<
    Array<{
      category: string;
      conversations: number;
      sharePct: number;
      totalTokens: number;
      color: string;
      dashLength: number;
      offset: number;
    }>
  >((acc, qt, idx) => {
    const prevUsed = acc.reduce((s, item) => s + item.dashLength, 0);
    const dashLength = (qt.conversations / total) * circumference;
    acc.push({
      category: qt.category,
      conversations: qt.conversations,
      sharePct: qt.sharePct,
      totalTokens: qt.totalTokens,
      color: CATEGORY_COLORS[idx % CATEGORY_COLORS.length]!,
      dashLength,
      offset: -prevUsed,
    });
    return acc;
  }, []);

  const activeSeg = hoveredIdx !== null ? segments[hoveredIdx] ?? null : null;

  return (
    <div className="flex flex-col items-center gap-5 sm:flex-row">
      <div className="relative h-36 w-36 shrink-0">
        <svg viewBox="0 0 140 140" className="h-full w-full -rotate-90">
          <circle
            cx="70"
            cy="70"
            r={radius}
            fill="none"
            stroke="#222e35"
            strokeWidth="18"
          />
          {questionTypes.length > 0 &&
            segments.map((seg, idx) => (
              <circle
                key={seg.category}
                cx="70"
                cy="70"
                r={radius}
                fill="none"
                stroke={seg.color}
                strokeWidth={hoveredIdx === idx ? 21 : 18}
                strokeDasharray={`${seg.dashLength} ${circumference}`}
                strokeDashoffset={seg.offset}
                className="cursor-pointer transition-all duration-150"
                onMouseEnter={() => setHoveredIdx(idx)}
                onMouseLeave={() => setHoveredIdx(null)}
              />
            ))}
        </svg>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
          <span className="text-lg font-bold text-white">
            {activeSeg ? activeSeg.conversations : totalConversations}
          </span>
          <span className="max-w-[82px] truncate text-[10px] capitalize text-[var(--cairn-text-muted)]">
            {activeSeg ? formatCategoryLabel(activeSeg.category) : "Total chats"}
          </span>
        </div>
      </div>

      <div className="w-full flex-1 space-y-2">
        {questionTypes.length === 0 ? (
          <p className="text-xs text-[var(--cairn-text-muted)]">
            No conversations recorded yet.
          </p>
        ) : (
          segments.map((seg, idx) => (
            <div
              key={seg.category}
              onMouseEnter={() => setHoveredIdx(idx)}
              onMouseLeave={() => setHoveredIdx(null)}
              className={`flex items-center justify-between rounded-lg px-2.5 py-1.5 text-xs transition-colors ${
                hoveredIdx === idx ? "bg-white/10" : "bg-[var(--cairn-canvas)]"
              }`}
            >
              <div className="flex items-center gap-2 min-w-0">
                <span
                  className="h-2.5 w-2.5 shrink-0 rounded-full"
                  style={{ backgroundColor: seg.color }}
                />
                <span className="truncate font-medium capitalize text-[#e9edef]">
                  {formatCategoryLabel(seg.category)}
                </span>
              </div>
              <span className="shrink-0 font-mono text-[11px] text-[var(--cairn-text-muted)]">
                {seg.sharePct}% · {seg.totalTokens.toLocaleString()} tok
              </span>
            </div>
          ))
        )}
      </div>
    </div>
  );
}

export function ConversionFunnelChart({
  funnel,
}: {
  funnel: DashboardAnalytics["funnel"];
}) {
  const steps = [
    { label: "Resume Loaded", val: funnel.resumeLoaded, color: "bg-[#00a884]" },
    { label: "Jobs Matched", val: funnel.jobsShown, color: "bg-[#53bdeb]" },
    { label: "Skill Gap Viewed", val: funnel.gapViewed, color: "bg-[#8b5cf6]" },
    { label: "Programme Viewed", val: funnel.programmeViewed, color: "bg-[#f59e0b]" },
  ];
  const maxVal = Math.max(1, ...steps.map((s) => s.val));

  return (
    <div className="space-y-2.5">
      {steps.map((step, idx) => {
        const widthPct = step.val > 0 ? Math.max(8, Math.round((step.val / maxVal) * 100)) : 4;
        const prev = idx > 0 ? steps[idx - 1]!.val : null;
        const stepRate =
          prev && prev > 0 ? `${Math.round((step.val / prev) * 100)}% step` : null;
        return (
          <div key={step.label} className="space-y-1">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-[#e9edef]">{step.label}</span>
              <span className="font-mono text-[11px] text-[var(--cairn-text-muted)]">
                {step.val}
                {stepRate ? ` (${stepRate})` : ""}
              </span>
            </div>
            <div className="h-2.5 w-full overflow-hidden rounded-full bg-[var(--cairn-canvas)]">
              <div
                className={`h-full rounded-full ${step.color} transition-all duration-300`}
                style={{ width: `${widthPct}%` }}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
}

export function SentimentComparisonChart({
  humanProvided,
  aiEvaluated,
  comparison,
}: {
  humanProvided: SentimentCounts;
  aiEvaluated: SentimentCounts;
  comparison: DashboardAnalytics["sentiment"]["comparison"];
}) {
  const rows = [
    {
      label: "Happy",
      human: humanProvided.happy,
      ai: aiEvaluated.happy,
      barColorHuman: "bg-emerald-400",
      barColorAi: "bg-emerald-600/80",
    },
    {
      label: "Neutral",
      human: humanProvided.neutral,
      ai: aiEvaluated.neutral,
      barColorHuman: "bg-amber-400",
      barColorAi: "bg-amber-600/80",
    },
    {
      label: "Not happy",
      human: humanProvided.not_happy,
      ai: aiEvaluated.not_happy,
      barColorHuman: "bg-red-400",
      barColorAi: "bg-red-600/80",
    },
  ];
  const maxVal = Math.max(
    1,
    ...rows.flatMap((r) => [r.human, r.ai]),
  );

  const agreement = comparison.agreementPct ?? 0;
  const ringR = 32;
  const ringC = 2 * Math.PI * ringR;
  const ringDash = (agreement / 100) * ringC;

  return (
    <div className="grid grid-cols-1 gap-5 rounded-2xl border border-[var(--cairn-border)] bg-[var(--cairn-surface)] p-5 lg:grid-cols-[1fr_200px]">
      <div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-white">
              Human vs. AI Sentiment Distribution
            </h3>
            <p className="text-[11px] text-[var(--cairn-text-muted)]">
              Side-by-side comparison across separate database columns
            </p>
          </div>
          <div className="flex items-center gap-3 text-[11px]">
            <span className="inline-flex items-center gap-1.5 text-[#e9edef]">
              <span className="h-2.5 w-2.5 rounded-xs bg-emerald-400" />
              Human Provided
            </span>
            <span className="inline-flex items-center gap-1.5 text-[#8696a0]">
              <span className="h-2.5 w-2.5 rounded-xs bg-emerald-600/80" />
              AI Evaluated
            </span>
          </div>
        </div>

        <div className="mt-4 space-y-3">
          {rows.map((row) => (
            <div key={row.label} className="space-y-1">
              <div className="flex justify-between text-xs">
                <span className="font-medium text-[#e9edef]">{row.label}</span>
                <span className="font-mono text-[11px] text-[var(--cairn-text-muted)]">
                  Human {row.human} · AI {row.ai}
                </span>
              </div>
              <div className="space-y-1">
                <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--cairn-canvas)]">
                  <div
                    className={`h-full rounded-full ${row.barColorHuman}`}
                    style={{
                      width: `${row.human > 0 ? Math.max(6, Math.round((row.human / maxVal) * 100)) : 0}%`,
                    }}
                  />
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--cairn-canvas)]">
                  <div
                    className={`h-full rounded-full ${row.barColorAi}`}
                    style={{
                      width: `${row.ai > 0 ? Math.max(6, Math.round((row.ai / maxVal) * 100)) : 0}%`,
                    }}
                  />
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="flex flex-col items-center justify-center rounded-xl border border-[var(--cairn-border)] bg-[var(--cairn-canvas)] p-4 text-center">
        <div className="relative h-24 w-24">
          <svg viewBox="0 0 84 84" className="h-full w-full -rotate-90">
            <circle cx="42" cy="42" r={ringR} fill="none" stroke="#222e35" strokeWidth="8" />
            <circle
              cx="42"
              cy="42"
              r={ringR}
              fill="none"
              stroke="#00a884"
              strokeWidth="8"
              strokeLinecap="round"
              strokeDasharray={`${comparison.agreementPct !== null ? ringDash : 0} ${ringC}`}
            />
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center">
            <span className="text-base font-bold text-white">
              {comparison.agreementPct !== null ? `${comparison.agreementPct}%` : "—"}
            </span>
          </div>
        </div>
        <p className="mt-2 text-xs font-semibold text-[#e9edef]">Human–AI Agreement</p>
        <p className="mt-0.5 text-[11px] text-[var(--cairn-text-muted)]">
          {comparison.agreeCount}/{comparison.bothCount} dual-labeled chats
        </p>
      </div>
    </div>
  );
}

export function StageTokenCostChart({
  tokensByStage,
}: {
  tokensByStage: DashboardAnalytics["tokensByStage"];
}) {
  const maxTotal = Math.max(1, ...tokensByStage.map((s) => s.totalTokens));

  return (
    <div className="rounded-2xl border border-[var(--cairn-border)] bg-[var(--cairn-surface)] p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold text-white">
            Token Mix by Pipeline Stage
          </h3>
          <p className="text-[11px] text-[var(--cairn-text-muted)]">
            Stacked input, output, and thoughts tokens with average latency
          </p>
        </div>
        <div className="flex items-center gap-3 text-[11px] text-[var(--cairn-text-muted)]">
          <span className="inline-flex items-center gap-1">
            <span className="h-2 w-2 rounded-xs bg-[#00a884]" /> Input
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2 w-2 rounded-xs bg-[#53bdeb]" /> Output
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2 w-2 rounded-xs bg-[#8b5cf6]" /> Thoughts
          </span>
        </div>
      </div>

      {tokensByStage.length === 0 ? (
        <p className="mt-4 text-xs text-[var(--cairn-text-muted)]">
          No model calls logged yet.
        </p>
      ) : (
        <div className="mt-4 space-y-3">
          {tokensByStage.map((stage) => {
            const total = Math.max(1, stage.totalTokens);
            const barWidth = Math.max(8, Math.round((stage.totalTokens / maxTotal) * 100));
            const inPct = Math.round((stage.inputTokens / total) * 100);
            const outPct = Math.round((stage.outputTokens / total) * 100);
            const thPct = Math.max(0, 100 - inPct - outPct);
            return (
              <div key={stage.stage} className="space-y-1">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-medium text-[#e9edef]">{stage.stage}</span>
                  <span className="font-mono text-[11px] text-[var(--cairn-text-muted)]">
                    {stage.totalTokens.toLocaleString()} tok · {stage.avgLatencyMs} ms · $
                    {stage.estimatedCostUsd.toFixed(5)}
                  </span>
                </div>
                <div className="h-3 w-full overflow-hidden rounded-full bg-[var(--cairn-canvas)]">
                  <div className="flex h-full overflow-hidden rounded-full" style={{ width: `${barWidth}%` }}>
                    <div className="h-full bg-[#00a884]" style={{ width: `${inPct}%` }} />
                    <div className="h-full bg-[#53bdeb]" style={{ width: `${outPct}%` }} />
                    <div className="h-full bg-[#8b5cf6]" style={{ width: `${thPct}%` }} />
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

export function QueryLatencyCostTrend({
  recentQueries,
}: {
  recentQueries: DashboardAnalytics["recentQueries"];
}) {
  const ordered = [...recentQueries].reverse();
  const [selectedIdx, setSelectedIdx] = useState<number | null>(null);

  if (ordered.length === 0) {
    return (
      <div className="rounded-2xl border border-[var(--cairn-border)] bg-[var(--cairn-surface)] p-5">
        <h3 className="text-sm font-semibold text-white">Query Latency &amp; Token Trend</h3>
        <p className="mt-3 text-xs text-[var(--cairn-text-muted)]">
          No recent queries logged yet.
        </p>
      </div>
    );
  }

  const width = 520;
  const height = 140;
  const padX = 16;
  const padY = 16;
  const maxLatency = Math.max(100, ...ordered.map((q) => q.latencyMs));
  const maxTokens = Math.max(50, ...ordered.map((q) => q.totalTokens));

  const xFor = (i: number) =>
    ordered.length === 1
      ? width / 2
      : padX + (i / (ordered.length - 1)) * (width - padX * 2);
  const yLatency = (ms: number) =>
    height - padY - (ms / maxLatency) * (height - padY * 2);
  const yToken = (tok: number) =>
    height - padY - (tok / maxTokens) * (height - padY * 2);

  const latencyPoints = ordered
    .map((q, i) => `${xFor(i).toFixed(1)},${yLatency(q.latencyMs).toFixed(1)}`)
    .join(" ");
  const tokenPoints = ordered
    .map((q, i) => `${xFor(i).toFixed(1)},${yToken(q.totalTokens).toFixed(1)}`)
    .join(" ");

  const activePoint =
    selectedIdx !== null ? ordered[selectedIdx] ?? null : ordered[ordered.length - 1] ?? null;

  return (
    <div className="rounded-2xl border border-[var(--cairn-border)] bg-[var(--cairn-surface)] p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold text-white">
            Query Latency &amp; Token Trajectory (Latest {ordered.length})
          </h3>
          <p className="text-[11px] text-[var(--cairn-text-muted)]">
            {activePoint
              ? `${activePoint.stage} · ${activePoint.totalTokens} tok · ${activePoint.latencyMs} ms · ${activePoint.status}`
              : "Hover any point to inspect"}
          </p>
        </div>
        <div className="flex items-center gap-3 text-[11px] text-[var(--cairn-text-muted)]">
          <span className="inline-flex items-center gap-1">
            <span className="h-2 w-2 rounded-full bg-[#00a884]" /> Tokens
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2 w-2 rounded-full bg-[#53bdeb]" /> Latency (ms)
          </span>
        </div>
      </div>

      <div className="mt-3 overflow-x-auto">
        <svg viewBox={`0 0 ${width} ${height}`} className="h-36 w-full min-w-[320px]">
          {[0.25, 0.5, 0.75].map((ratio) => {
            const y = padY + ratio * (height - padY * 2);
            return (
              <line
                key={ratio}
                x1={padX}
                y1={y}
                x2={width - padX}
                y2={y}
                stroke="#222e35"
                strokeDasharray="3 3"
              />
            );
          })}
          {ordered.length > 1 && (
            <>
              <polyline
                fill="none"
                stroke="#53bdeb"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                points={latencyPoints}
              />
              <polyline
                fill="none"
                stroke="#00a884"
                strokeWidth="2.5"
                strokeLinecap="round"
                strokeLinejoin="round"
                points={tokenPoints}
              />
            </>
          )}
          {ordered.map((q, idx) => (
            <g
              key={q.id}
              className="cursor-pointer"
              onMouseEnter={() => setSelectedIdx(idx)}
              onMouseLeave={() => setSelectedIdx(null)}
            >
              <circle
                cx={xFor(idx)}
                cy={yToken(q.totalTokens)}
                r={selectedIdx === idx ? 5 : 3.5}
                fill="#00a884"
              />
              <circle
                cx={xFor(idx)}
                cy={yLatency(q.latencyMs)}
                r={selectedIdx === idx ? 4.5 : 3}
                fill="#53bdeb"
              />
            </g>
          ))}
        </svg>
      </div>
    </div>
  );
}
