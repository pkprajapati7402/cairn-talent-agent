"use client";

import { useState } from "react";
import type { DashboardAnalytics, SentimentCounts } from "@/server/db/analyticsRepo";

const QUESTION_BAR_CLASSES = [
  "bg-[#7c3aed]",
  "bg-[#9f67ff]",
  "bg-[#b794f4]",
  "bg-[#c4b5fd]",
  "bg-[#ddd6fe]",
];

export function formatCategoryLabel(cat: string): string {
  return cat.replace(/_/g, " ");
}

export function QuestionTypesCard({
  questionTypes,
}: {
  questionTypes: DashboardAnalytics["questionTypes"];
}) {
  return (
    <section className="rounded-2xl border border-[#e5e7eb] bg-white p-5 shadow-[0_2px_10px_rgba(17,24,39,0.04)]">
      <div className="flex items-center justify-between">
        <h2 className="text-[15px] font-bold text-[#111827]">Question Types</h2>
        <span className="text-[11px] font-medium text-[#6b7280]">
          {questionTypes.reduce((s, q) => s + q.conversations, 0)} chats
        </span>
      </div>

      {questionTypes.length === 0 ? (
        <p className="mt-6 text-xs text-[#6b7280]">
          No conversations recorded yet.
        </p>
      ) : (
        <div className="mt-4 space-y-3.5">
          {questionTypes.slice(0, 5).map((qt, idx) => (
            <div key={qt.category} className="grid grid-cols-[120px_1fr_36px] items-center gap-3 text-xs">
              <span className="truncate font-medium capitalize text-[#374151]" title={formatCategoryLabel(qt.category)}>
                {formatCategoryLabel(qt.category)}
              </span>
              <div className="h-3 w-full overflow-hidden rounded-full bg-[#f3f4f6]">
                <div
                  className={`h-full rounded-full transition-all duration-300 ${
                    QUESTION_BAR_CLASSES[idx % QUESTION_BAR_CLASSES.length]
                  }`}
                  style={{ width: `${Math.max(8, qt.sharePct)}%` }}
                />
              </div>
              <span className="text-right font-semibold tabular-nums text-[#111827]">
                {qt.sharePct}%
              </span>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

export function SentimentDistributionDonut({
  humanProvided,
  aiEvaluated,
}: {
  humanProvided: SentimentCounts;
  aiEvaluated: SentimentCounts;
}) {
  // Combine labeled sentiments for overview ring (prefer Human when present, else AI)
  const happy = humanProvided.happy + aiEvaluated.happy;
  const neutral = humanProvided.neutral + aiEvaluated.neutral;
  const notHappy = humanProvided.not_happy + aiEvaluated.not_happy;
  const total = happy + neutral + notHappy;

  const radius = 44;
  const circumference = 2 * Math.PI * radius;
  const safeTotal = Math.max(1, total);

  const slices = [
    { label: "Happy", count: happy, color: "#16a34a" },
    { label: "Neutral", count: neutral, color: "#facc15" },
    { label: "Not happy", count: notHappy, color: "#ef4444" },
  ];

  const arcs = slices.reduce<
    Array<{
      label: string;
      count: number;
      pct: number;
      color: string;
      dash: number;
      offset: number;
    }>
  >((acc, s) => {
    const used = acc.reduce((sum, item) => sum + item.dash, 0);
    const dash = total > 0 ? (s.count / safeTotal) * circumference : 0;
    acc.push({
      label: s.label,
      count: s.count,
      pct: total > 0 ? Math.round((s.count / safeTotal) * 100) : 0,
      color: s.color,
      dash,
      offset: -used,
    });
    return acc;
  }, []);

  return (
    <section className="rounded-2xl border border-[#e5e7eb] bg-white p-5 shadow-[0_2px_10px_rgba(17,24,39,0.04)]">
      <div className="flex items-center justify-between">
        <h2 className="text-[15px] font-bold text-[#111827]">
          Sentiment Distribution
        </h2>
        <span className="text-[11px] font-medium text-[#6b7280]">
          Human + AI labels
        </span>
      </div>

      <div className="mt-4 flex flex-col items-center gap-5 sm:flex-row">
        <div className="relative h-32 w-32 shrink-0">
          <svg viewBox="0 0 120 120" className="h-full w-full -rotate-90">
            <circle
              cx="60"
              cy="60"
              r={radius}
              fill="none"
              stroke="#eef2f6"
              strokeWidth="16"
            />
            {total > 0 &&
              arcs.map((arc) => (
                <circle
                  key={arc.label}
                  cx="60"
                  cy="60"
                  r={radius}
                  fill="none"
                  stroke={arc.color}
                  strokeWidth="16"
                  strokeDasharray={`${arc.dash} ${circumference}`}
                  strokeDashoffset={arc.offset}
                />
              ))}
          </svg>
          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
            <span className="text-xl font-bold leading-none text-[#111827]">
              {total}
            </span>
            <span className="mt-1 text-[10px] font-medium text-[#6b7280]">
              Responses
            </span>
          </div>
        </div>

        <div className="w-full flex-1 space-y-2.5">
          {arcs.map((arc) => (
            <div
              key={arc.label}
              className="flex items-center justify-between text-xs"
            >
              <span className="inline-flex items-center gap-2 font-medium text-[#374151]">
                <span
                  className="h-2.5 w-2.5 rounded-full"
                  style={{ backgroundColor: arc.color }}
                />
                {arc.label}
              </span>
              <span className="font-semibold tabular-nums text-[#111827]">
                {total > 0 ? `${arc.pct}%` : "0%"}{" "}
                <span className="font-normal text-[#6b7280]">({arc.count})</span>
              </span>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

export function FeedbackSourceCard({
  humanTotal,
  aiTotal,
  agreementPct,
}: {
  humanTotal: number;
  aiTotal: number;
  agreementPct: number | null;
}) {
  const combined = humanTotal + aiTotal;
  const humanPct = combined > 0 ? Math.round((humanTotal / combined) * 100) : 0;
  const aiPct = combined > 0 ? Math.max(0, 100 - humanPct) : 0;

  return (
    <section className="rounded-2xl border border-[#e5e7eb] bg-white p-5 shadow-[0_2px_10px_rgba(17,24,39,0.04)]">
      <div className="flex items-center justify-between">
        <h2 className="text-[15px] font-bold text-[#111827]">Feedback Source</h2>
        <span className="rounded-full bg-[#f3e8ff] px-2.5 py-0.5 text-[10px] font-semibold text-[#6d28d9]">
          Never overwritten
        </span>
      </div>

      <div className="mt-4 space-y-4">
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-[#374151]">Human Provided</span>
            <span className="font-bold tabular-nums text-[#111827]">
              {humanPct}%{" "}
              <span className="font-normal text-[#6b7280]">({humanTotal})</span>
            </span>
          </div>
          <div className="h-3 w-full overflow-hidden rounded-full bg-[#f3f4f6]">
            <div
              className="h-full rounded-full bg-[#7c3aed] transition-all duration-300"
              style={{ width: `${humanTotal > 0 ? Math.max(6, humanPct) : 0}%` }}
            />
          </div>
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-[#374151]">AI Evaluated</span>
            <span className="font-bold tabular-nums text-[#111827]">
              {aiPct}%{" "}
              <span className="font-normal text-[#6b7280]">({aiTotal})</span>
            </span>
          </div>
          <div className="h-3 w-full overflow-hidden rounded-full bg-[#f3f4f6]">
            <div
              className="h-full rounded-full bg-[#a78bfa] transition-all duration-300"
              style={{ width: `${aiTotal > 0 ? Math.max(6, aiPct) : 0}%` }}
            />
          </div>
        </div>

        <div className="flex items-center justify-between rounded-xl bg-[#f8f9fc] px-3 py-2 text-[11px] text-[#6b7280]">
          <span>Human–AI Agreement</span>
          <span className="font-bold text-[#111827]">
            {agreementPct !== null ? `${agreementPct}%` : "Pending dual labels"}
          </span>
        </div>
      </div>
    </section>
  );
}

export function TokenCostComboChart({
  recentQueries,
}: {
  recentQueries: DashboardAnalytics["recentQueries"];
}) {
  const ordered = [...recentQueries].reverse().slice(-14);
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  const width = 460;
  const height = 165;
  const padX = 28;
  const padTop = 18;
  const padBottom = 26;
  const plotH = height - padTop - padBottom;

  const maxTokens = Math.max(100, ...ordered.map((q) => q.totalTokens));
  const maxCost = Math.max(0.0001, ...ordered.map((q) => q.estimatedCostUsd));

  const slotW = ordered.length > 0 ? (width - padX * 2) / ordered.length : width - padX * 2;
  const xCenter = (i: number) => padX + slotW * i + slotW / 2;
  const yToken = (tok: number) => padTop + plotH - (tok / maxTokens) * plotH;
  const yCost = (cost: number) => padTop + plotH - (cost / maxCost) * plotH;

  const linePoints = ordered
    .map((q, i) => `${xCenter(i).toFixed(1)},${yToken(q.totalTokens).toFixed(1)}`)
    .join(" ");

  const active =
    hoveredIdx !== null
      ? ordered[hoveredIdx] ?? null
      : ordered[ordered.length - 1] ?? null;

  return (
    <section className="rounded-2xl border border-[#e5e7eb] bg-white p-5 shadow-[0_2px_10px_rgba(17,24,39,0.04)]">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-[15px] font-bold text-[#111827]">
            Token Usage &amp; Cost Trend
          </h2>
          <p className="text-[11px] text-[#6b7280]">
            {active
              ? `${active.stage} · ${active.totalTokens.toLocaleString()} tokens · $${active.estimatedCostUsd.toFixed(6)} · ${active.latencyMs}ms`
              : "No model queries logged yet"}
          </p>
        </div>

        <div className="flex items-center gap-4 text-[11px] font-medium text-[#374151]">
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-2.5 w-2.5 rounded-full border-2 border-[#7c3aed] bg-white" />
            Tokens
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-2.5 w-2.5 rounded-xs bg-[#ddd6fe]" />
            Est. Cost (USD)
          </span>
        </div>
      </div>

      {ordered.length === 0 ? (
        <div className="mt-6 flex h-36 items-center justify-center rounded-xl bg-[#f8f9fc] text-xs text-[#6b7280]">
          Run a grounded chat or sentiment evaluation to populate the combo trend.
        </div>
      ) : (
        <div className="mt-3 overflow-x-auto">
          <svg viewBox={`0 0 ${width} ${height}`} className="h-44 w-full min-w-[320px]">
            {[0, 0.33, 0.66, 1].map((ratio) => {
              const y = padTop + ratio * plotH;
              const tokLabel = Math.round(maxTokens * (1 - ratio));
              return (
                <g key={ratio}>
                  <line
                    x1={padX}
                    y1={y}
                    x2={width - padX}
                    y2={y}
                    stroke="#eef2f6"
                    strokeWidth="1"
                  />
                  <text
                    x={padX - 4}
                    y={y + 3}
                    textAnchor="end"
                    fontSize="8"
                    fill="#9ca3af"
                  >
                    {tokLabel >= 1000 ? `${(tokLabel / 1000).toFixed(1)}k` : tokLabel}
                  </text>
                </g>
              );
            })}

            {/* Cost vertical bars */}
            {ordered.map((q, i) => {
              const barW = Math.max(8, Math.min(20, slotW * 0.56));
              const yTop = yCost(q.estimatedCostUsd);
              const barH = Math.max(3, padTop + plotH - yTop);
              return (
                <rect
                  key={`bar-${q.id}`}
                  x={xCenter(i) - barW / 2}
                  y={yTop}
                  width={barW}
                  height={barH}
                  rx="3"
                  fill={hoveredIdx === i ? "#c4b5fd" : "#e9d5ff"}
                />
              );
            })}

            {/* Token line */}
            {ordered.length > 1 && (
              <polyline
                fill="none"
                stroke="#7c3aed"
                strokeWidth="2.4"
                strokeLinecap="round"
                strokeLinejoin="round"
                points={linePoints}
              />
            )}

            {/* Nodes & hover targets */}
            {ordered.map((q, i) => (
              <g
                key={`pt-${q.id}`}
                className="cursor-pointer"
                onMouseEnter={() => setHoveredIdx(i)}
                onMouseLeave={() => setHoveredIdx(null)}
              >
                <circle
                  cx={xCenter(i)}
                  cy={yToken(q.totalTokens)}
                  r={hoveredIdx === i ? 4.8 : 3.6}
                  fill="#ffffff"
                  stroke="#7c3aed"
                  strokeWidth="2.2"
                />
                {(i === 0 || i === ordered.length - 1 || i % 3 === 0) && (
                  <text
                    x={xCenter(i)}
                    y={height - 8}
                    textAnchor="middle"
                    fontSize="8"
                    fill="#6b7280"
                  >
                    #{i + 1}
                  </text>
                )}
              </g>
            ))}
          </svg>
        </div>
      )}
    </section>
  );
}

export function ConversionFunnelChart({
  funnel,
}: {
  funnel: DashboardAnalytics["funnel"];
}) {
  const steps = [
    { label: "Resume Loaded", val: funnel.resumeLoaded, color: "bg-[#7c3aed]" },
    { label: "Jobs Matched", val: funnel.jobsShown, color: "bg-[#00a884]" },
    { label: "Skill Gap Viewed", val: funnel.gapViewed, color: "bg-[#2563eb]" },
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
              <span className="font-medium text-[#374151]">{step.label}</span>
              <span className="font-mono text-[11px] text-[#6b7280]">
                {step.val}
                {stepRate ? ` (${stepRate})` : ""}
              </span>
            </div>
            <div className="h-2.5 w-full overflow-hidden rounded-full bg-[#f3f4f6]">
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
      barColorHuman: "bg-[#16a34a]",
      barColorAi: "bg-[#86efac]",
    },
    {
      label: "Neutral",
      human: humanProvided.neutral,
      ai: aiEvaluated.neutral,
      barColorHuman: "bg-[#eab308]",
      barColorAi: "bg-[#fde047]",
    },
    {
      label: "Not happy",
      human: humanProvided.not_happy,
      ai: aiEvaluated.not_happy,
      barColorHuman: "bg-[#ef4444]",
      barColorAi: "bg-[#fca5a5]",
    },
  ];
  const maxVal = Math.max(1, ...rows.flatMap((r) => [r.human, r.ai]));

  const agreement = comparison.agreementPct ?? 0;
  const ringR = 32;
  const ringC = 2 * Math.PI * ringR;
  const ringDash = (agreement / 100) * ringC;

  return (
    <div className="grid grid-cols-1 gap-5 rounded-2xl border border-[#e5e7eb] bg-white p-5 shadow-[0_2px_10px_rgba(17,24,39,0.04)] lg:grid-cols-[1fr_200px]">
      <div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-[#111827]">
              Human vs. AI Sentiment Distribution
            </h3>
            <p className="text-[11px] text-[#6b7280]">
              Side-by-side comparison across separate database columns
            </p>
          </div>
          <div className="flex items-center gap-3 text-[11px]">
            <span className="inline-flex items-center gap-1.5 font-medium text-[#111827]">
              <span className="h-2.5 w-2.5 rounded-xs bg-[#16a34a]" />
              Human Provided
            </span>
            <span className="inline-flex items-center gap-1.5 text-[#6b7280]">
              <span className="h-2.5 w-2.5 rounded-xs bg-[#86efac]" />
              AI Evaluated
            </span>
          </div>
        </div>

        <div className="mt-4 space-y-3">
          {rows.map((row) => (
            <div key={row.label} className="space-y-1">
              <div className="flex justify-between text-xs">
                <span className="font-medium text-[#374151]">{row.label}</span>
                <span className="font-mono text-[11px] text-[#6b7280]">
                  Human {row.human} · AI {row.ai}
                </span>
              </div>
              <div className="space-y-1">
                <div className="h-2 w-full overflow-hidden rounded-full bg-[#f3f4f6]">
                  <div
                    className={`h-full rounded-full ${row.barColorHuman}`}
                    style={{
                      width: `${row.human > 0 ? Math.max(6, Math.round((row.human / maxVal) * 100)) : 0}%`,
                    }}
                  />
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-[#f3f4f6]">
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

      <div className="flex flex-col items-center justify-center rounded-xl border border-[#e5e7eb] bg-[#f8f9fc] p-4 text-center">
        <div className="relative h-24 w-24">
          <svg viewBox="0 0 84 84" className="h-full w-full -rotate-90">
            <circle cx="42" cy="42" r={ringR} fill="none" stroke="#e5e7eb" strokeWidth="8" />
            <circle
              cx="42"
              cy="42"
              r={ringR}
              fill="none"
              stroke="#7c3aed"
              strokeWidth="8"
              strokeLinecap="round"
              strokeDasharray={`${comparison.agreementPct !== null ? ringDash : 0} ${ringC}`}
            />
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center">
            <span className="text-base font-bold text-[#111827]">
              {comparison.agreementPct !== null ? `${comparison.agreementPct}%` : "—"}
            </span>
          </div>
        </div>
        <p className="mt-2 text-xs font-semibold text-[#111827]">Human–AI Agreement</p>
        <p className="mt-0.5 text-[11px] text-[#6b7280]">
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
    <div className="rounded-2xl border border-[#e5e7eb] bg-white p-5 shadow-[0_2px_10px_rgba(17,24,39,0.04)]">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-bold text-[#111827]">
            Token Mix by Pipeline Stage
          </h3>
          <p className="text-[11px] text-[#6b7280]">
            Stacked input, output, and thoughts tokens with average latency
          </p>
        </div>
        <div className="flex items-center gap-3 text-[11px] text-[#6b7280]">
          <span className="inline-flex items-center gap-1">
            <span className="h-2 w-2 rounded-xs bg-[#7c3aed]" /> Input
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2 w-2 rounded-xs bg-[#00a884]" /> Output
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2 w-2 rounded-xs bg-[#f59e0b]" /> Thoughts
          </span>
        </div>
      </div>

      {tokensByStage.length === 0 ? (
        <p className="mt-4 text-xs text-[#6b7280]">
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
                  <span className="font-medium text-[#111827]">{stage.stage}</span>
                  <span className="font-mono text-[11px] text-[#6b7280]">
                    {stage.totalTokens.toLocaleString()} tok · {stage.avgLatencyMs} ms · $
                    {stage.estimatedCostUsd.toFixed(5)}
                  </span>
                </div>
                <div className="h-3 w-full overflow-hidden rounded-full bg-[#f3f4f6]">
                  <div className="flex h-full overflow-hidden rounded-full" style={{ width: `${barWidth}%` }}>
                    <div className="h-full bg-[#7c3aed]" style={{ width: `${inPct}%` }} />
                    <div className="h-full bg-[#00a884]" style={{ width: `${outPct}%` }} />
                    <div className="h-full bg-[#f59e0b]" style={{ width: `${thPct}%` }} />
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
      <div className="rounded-2xl border border-[#e5e7eb] bg-white p-5 shadow-[0_2px_10px_rgba(17,24,39,0.04)]">
        <h3 className="text-sm font-bold text-[#111827]">
          Query Latency &amp; Token Trajectory
        </h3>
        <p className="mt-3 text-xs text-[#6b7280]">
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
    <div className="rounded-2xl border border-[#e5e7eb] bg-white p-5 shadow-[0_2px_10px_rgba(17,24,39,0.04)]">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-bold text-[#111827]">
            Query Latency &amp; Token Trajectory (Latest {ordered.length})
          </h3>
          <p className="text-[11px] text-[#6b7280]">
            {activePoint
              ? `${activePoint.stage} · ${activePoint.totalTokens} tok · ${activePoint.latencyMs} ms · ${activePoint.status}`
              : "Hover any point to inspect"}
          </p>
        </div>
        <div className="flex items-center gap-3 text-[11px] text-[#6b7280]">
          <span className="inline-flex items-center gap-1">
            <span className="h-2 w-2 rounded-full bg-[#7c3aed]" /> Tokens
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2 w-2 rounded-full bg-[#00a884]" /> Latency (ms)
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
                stroke="#eef2f6"
                strokeDasharray="3 3"
              />
            );
          })}
          {ordered.length > 1 && (
            <>
              <polyline
                fill="none"
                stroke="#00a884"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                points={latencyPoints}
              />
              <polyline
                fill="none"
                stroke="#7c3aed"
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
                fill="#7c3aed"
              />
              <circle
                cx={xFor(idx)}
                cy={yLatency(q.latencyMs)}
                r={selectedIdx === idx ? 4.5 : 3}
                fill="#00a884"
              />
            </g>
          ))}
        </svg>
      </div>
    </div>
  );
}
